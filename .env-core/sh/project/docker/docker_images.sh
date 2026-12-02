#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Check, before `docker compose up`, that every image a site needs can be pulled:
# the image of each service, and the FROM images of each service that is built.
# A tag that is listed somewhere but not published yet (node:27 before its release,
# a WordPress/PHP pair Docker Hub never built) then fails in a second with a clear
# message, instead of halfway through the create.

# Base images named in a Dockerfile, one per line. ARG values come from the
# Dockerfile defaults, overridden by the build args given as KEY=VALUE arguments.
# Build stages (FROM x AS build ... FROM build) and scratch are left out, and so is
# an image that still has an unresolved variable.
docker_dockerfile_bases() {
	local file="$1"
	shift
	[[ -f "$file" ]] || return 0

	DOCKERFILE_BUILD_ARGS="$(printf '%s\n' "$@")" awk '
		BEGIN {
			n = split(ENVIRON["DOCKERFILE_BUILD_ARGS"], lines, "\n")
			for (i = 1; i <= n; i++) {
				eq = index(lines[i], "=")
				if (eq > 1) { given[substr(lines[i], 1, eq - 1)] = substr(lines[i], eq + 1) }
			}
		}
		function expand(text,    out, name, rest, m) {
			out = ""
			while (match(text, /\$\{[A-Za-z_][A-Za-z0-9_]*(:?-[^}]*)?\}|\$[A-Za-z_][A-Za-z0-9_]*/)) {
				m = substr(text, RSTART, RLENGTH)
				out = out substr(text, 1, RSTART - 1)
				text = substr(text, RSTART + RLENGTH)
				if (substr(m, 2, 1) == "{") {
					name = substr(m, 3, length(m) - 3)
					rest = m
					if (index(name, ":-")) { rest = substr(name, index(name, ":-") + 2); name = substr(name, 1, index(name, ":-") - 1) }
					else if (index(name, "-")) { rest = substr(name, index(name, "-") + 1); name = substr(name, 1, index(name, "-") - 1) }
					# No value and no default: left as it is, so the image counts as unresolved.
					out = out ((name in value && value[name] != "") ? value[name] : rest)
				} else {
					name = substr(m, 2)
					out = out ((name in value && value[name] != "") ? value[name] : m)
				}
			}
			return out text
		}
		{ sub(/\r$/, "") }
		toupper($1) == "ARG" {
			for (i = 2; i <= NF; i++) {
				eq = index($i, "=")
				if (eq) { key = substr($i, 1, eq - 1); def = substr($i, eq + 1) } else { key = $i; def = "" }
				gsub(/^["\x27]|["\x27]$/, "", def)
				if (key in given) value[key] = given[key]
				else if (eq) value[key] = expand(def)
			}
			next
		}
		toupper($1) == "FROM" {
			i = 2
			while (i <= NF && substr($i, 1, 2) == "--") i++
			image = expand($i)
			if (toupper($(i + 1)) == "AS") stage[tolower($(i + 2))] = 1
			if (image == "" || tolower(image) == "scratch" || (tolower(image) in stage) || index(image, "$")) next
			print image
		}
	' "$file"
}

# Images to check for the compose project in DIR, one per line, without duplicates.
docker_compose_images() {
	local dir="$1" config line kind context dockerfile
	local -a args

	config=$(docker_compose_output "config --format json" "$dir" 2>/dev/null) || return 1

	while IFS=$'\t' read -r kind context dockerfile line; do
		if [[ "$kind" == "image" ]]; then
			printf '%s\n' "$context"
			continue
		fi
		args=()
		if [[ -n "$line" ]]; then
			while IFS= read -r arg; do
				[[ -n "$arg" ]] && args+=("$arg")
			done < <(printf '%s' "$line" | jq -r '.[]')
		fi
		[[ "$dockerfile" == /* ]] || dockerfile="${context}/${dockerfile}"
		docker_dockerfile_bases "$dockerfile" "${args[@]}"
	done < <(printf '%s' "$config" | jq -r '
		.services // {} | to_entries[] | .value |
		if .build then
			["build", (.build.context // "."), (.build.dockerfile // "Dockerfile"),
				((.build.args // {}) | to_entries | map("\(.key)=\(.value // "")") | tojson)]
		elif .image then ["image", .image, "", ""]
		else empty end
		| @tsv') | awk 'NF && !seen[$0]++'
}

# The Docker server CPU type in image terms: amd64, arm64, ...
docker_host_arch() {
	docker version --format '{{.Server.Arch}}' 2>/dev/null || true
}

# 0 the image can be used; 1 it is not published; 3 it has no build for this CPU;
# 2 the registry gave no clear answer (offline, rate limit, private image).
docker_image_check() {
	local image="$1" arch="${2:-}" out archs

	# Already on this machine: nothing to pull.
	docker image inspect "$image" >/dev/null 2>&1 && return 0

	# Docker Hub answers its own API in well under a second; the registry call below
	# can take half a minute per image there.
	if docker_hub_ref "$image"; then
		docker_hub_tag_check "$DOCKER_HUB_REPO" "$DOCKER_HUB_TAG" "$arch"
		return $?
	fi

	if ! out=$(docker manifest inspect "$image" 2>&1); then
		case "$(printf '%s' "$out" | tr '[:upper:]' '[:lower:]')" in
		*"no such manifest"* | *"manifest unknown"* | *"not found"* | *"repository does not exist"* | *"pull access denied"*)
			return 1
			;;
		*) return 2 ;;
		esac
	fi

	[[ -n "$arch" ]] || return 0
	# A multi-arch image lists its builds (Linux ones count; Docker Desktop runs Linux
# containers); a single manifest says nothing about the CPU.
	printf '%s' "$out" | jq -e '(.manifests // []) | length > 0' >/dev/null 2>&1 || return 0
	archs=$(printf '%s' "$out" | jq -r '.manifests[]?.platform | select((.os // "linux") == "linux") | .architecture // empty' 2>/dev/null | grep -v '^unknown$' || true)
	docker_arch_usable "$arch" "${archs:-none}"
}

# True when one of the image's Linux builds (ARCHS, one per line; "none" when it has
# none) runs here. Docker Desktop on
# Apple Silicon (arm64) runs amd64 images through emulation, so those count too.
docker_arch_usable() {
	local arch="$1" archs="$2"
	[[ -z "$archs" ]] && return 0
	grep -qx "$arch" <<<"$archs" && return 0
	if [[ "$arch" == "arm64" ]] && grep -qx "amd64" <<<"$archs"; then
		return 0
	fi
	return 3
}

# Sets DOCKER_HUB_REPO (library/node) and DOCKER_HUB_TAG (27-alpine) for an image on
# Docker Hub. Fails for another registry, or an image pinned by digest.
docker_hub_ref() {
	local image="$1" first name

	DOCKER_HUB_REPO=""
	DOCKER_HUB_TAG=""
	[[ "$image" != *@* ]] || return 1
	image="${image#docker.io/}"
	image="${image#index.docker.io/}"
	first="${image%%/*}"
	if [[ "$image" == */* && ( "$first" == *.* || "$first" == *:* || "$first" == "localhost" ) ]]; then
		return 1
	fi

	name="$image"
	DOCKER_HUB_TAG="latest"
	if [[ "${image##*/}" == *:* ]]; then
		name="${image%:*}"
		DOCKER_HUB_TAG="${image##*:}"
	fi
	[[ "$name" == */* ]] || name="library/${name}"
	DOCKER_HUB_REPO="$name"
}

# Same answers as docker_image_check, from the Docker Hub API.
docker_hub_tag_check() {
	local repo="$1" tag="$2" arch="${3:-}" body code archs

	body=$(curl -sS --max-time 15 -w '\n%{http_code}' \
		"https://hub.docker.com/v2/repositories/${repo}/tags/${tag}" 2>/dev/null) || return 2
	code="${body##*$'\n'}"
	body="${body%$'\n'*}"
	case "$code" in
	200) ;;
	404) return 1 ;;
	*) return 2 ;;
	esac

	[[ -n "$arch" ]] || return 0
	printf '%s' "$body" | jq -e '(.images // []) | length > 0' >/dev/null 2>&1 || return 0
	archs=$(printf '%s' "$body" | jq -r '.images[]? | select((.os // "linux") == "linux") | .architecture // empty' 2>/dev/null | grep -v '^unknown$' || true)
	docker_arch_usable "$arch" "${archs:-none}"
}

# Stop when an image of the compose project in DIR can not be pulled.
# Offline or an unclear registry answer only warns: compose may still have it cached.
docker_images_require() {
	local dir="${1:-${PROJECT_DOCKER_DIR:-}}" images image arch rc failed=0

	command -v jq >/dev/null 2>&1 || return 0
	if ! images=$(docker_compose_images "$dir") || [[ -z "$images" ]]; then
		return 0
	fi

	arch=$(docker_host_arch)
	ECHO_TEXT "Checking images..."
	while IFS= read -r image; do
		rc=0
		docker_image_check "$image" "$arch" || rc=$?
		case "$rc" in
		0) ;;
		1)
			ECHO_ERROR "Image ${image} is not published. $(docker_image_hint "$image")"
			failed=1
			;;
		3)
			ECHO_ERROR "Image ${image} has no build for this computer (${arch}). $(docker_image_hint "$image")"
			failed=1
			;;
		*)
			ECHO_WARN_YELLOW "Could not check image ${image} (no answer from the registry). Trying anyway."
			;;
		esac
	done <<<"$images"

	return "$failed"
}

# What to change for an image that can not be used.
docker_image_hint() {
	local repo="${1%%:*}"
	repo="${repo##*/}"
	case "$repo" in
	node) printf 'Pick another Node.js version.' ;;
	php) printf 'Pick another PHP version.' ;;
	wordpress) printf 'Pick another WordPress or PHP version.' ;;
	directus) printf 'Pick another Directus version.' ;;
	elasticsearch | kibana | logstash) printf 'Pick another Elasticsearch version.' ;;
	*) printf 'Pick another version, or check the image name in the docker folder.' ;;
	esac
}
