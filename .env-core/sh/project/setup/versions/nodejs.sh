#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Node.js image variant a site runs on (see nextjs_local.sh).
NODE_IMAGE_VARIANT="bookworm-slim"

# Node.js majors listed by the docker-node repo, newest first. The repo lists a new
# major some time before Docker Hub publishes its images, so check node_image_published.
node_docker_majors() {
	curl -fsSL --max-time 30 'https://raw.githubusercontent.com/nodejs/docker-node/main/versions.json' |
		grep -o '"[0-9]\+": {' |
		cut -d'"' -f2 |
		sort -nr
}

# 0 when Docker Hub has node:<major>-bookworm-slim, 1 when it has not, 2 when Docker Hub
# gave no answer (network error, rate limit).
node_image_published() {
	local code
	code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 \
		"https://hub.docker.com/v2/repositories/library/node/tags/${1}-${NODE_IMAGE_VARIANT}" 2>/dev/null) || code=""
	case "$code" in
	200) return 0 ;;
	404) return 1 ;;
	*) return 2 ;;
	esac
}

# Newest Node.js majors that have a published image, at most $1 (default 3), newest first.
# Fails when the list or Docker Hub could not be read, so callers never offer a guess.
node_published_majors() {
	local count="${1:-3}"
	local majors major rc found=0

	majors=$(node_docker_majors) || return 1
	[[ -n "$majors" ]] || return 1
	while IFS= read -r major; do
		((found < count)) || break
		rc=0
		node_image_published "$major" || rc=$?
		case "$rc" in
		0)
			printf '%s\n' "$major"
			found=$((found + 1))
			;;
		1) ;;
		*) return 1 ;;
		esac
	done <<<"$majors"
	((found > 0))
}

get_nodejs_version() {
	QUESTION=${1:-}
	local version list
	NODE_VERSIONS=()
	# Without an answer from Docker Hub, fall back to the plain list rather than none.
	list=$(node_published_majors 3 || node_docker_majors || true)
	while IFS= read -r version; do
		[[ -n "$version" ]] && NODE_VERSIONS+=("$version")
	done <<<"$list"
	NODE_LATEST_VERSION="${NODE_VERSIONS[0]:-}"

	if [[ -z "${NODE_VERSION:-}" ]]; then
		if [[ ${QUESTION:-} == "default" ]]; then
			NODE_VERSION="${NODE_VERSIONS[1]:-${NODE_VERSIONS[0]:-}}"
			if [[ -z "${NODE_VERSION:-}" ]]; then
				ECHO_ERROR "Could not determine the Node.js version."
				return 1
			fi
		else
			ECHO_ENTER "Enter NODE_VERSION [default '$NODE_LATEST_VERSION']"

			print_list "${NODE_VERSIONS[@]}"

			choice=$(GET_USER_INPUT "select_one_of")
			choice=${choice%.*}

			if [ -z "$choice" ]; then
				choice=-1
				NODE_VERSION="$NODE_LATEST_VERSION"
			else
				if (("$choice" > 0 && "$choice" <= ${#NODE_VERSIONS[@]})); then
					NODE_VERSION="${NODE_VERSIONS[$(($choice - 1))]}"
				else
					EMPTY_LINE
					NODE_VERSION="${NODE_LATEST_VERSION}"
					ECHO_GREEN "Set default version: $NODE_VERSION"
					EMPTY_LINE
				fi
			fi
		fi
	fi
}
