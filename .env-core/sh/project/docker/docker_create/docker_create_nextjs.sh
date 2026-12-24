#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Next.js in Docker. The app comes from create-next-app at the version picked
# (NEXTJS_VERSION); the template repo only gives the docker/ folder
# (CREATE_SCAFFOLD in core/available_projects.sh, see docker_create_project).

# uid:gid that owns the docker-env folder. The Web UI runs this as root in its
# container; the new site must still belong to the user.
_docker_create_nextjs_owner() {
	stat -c '%u:%g' "$ENV_DIR" 2>/dev/null || stat -f '%u:%g' "$ENV_DIR" 2>/dev/null || printf '%s:%s' "$(id -u)" "$(id -g)"
}

# Runs create-next-app in a Node container (NODE_VERSION picked for the site), so no Node
# is needed on this computer. Dependencies are not installed into the folder: the image
# installs its own Linux builds, and the after hook installs the ones for this computer.
docker_create_nextjs_scaffold() {
	local version="${NEXTJS_VERSION:-}" node="${NODE_VERSION:-}" image arg folder
	local -a args=()
	# Mounted under its own name: create-next-app names the package after the folder.
	folder=$(basename "$PROJECT_ROOT_DIR")

	if [[ -z "$version" ]]; then
		ECHO_ERROR "No Next.js version picked"
		return 1
	fi
	if [[ -z "$node" ]]; then
		ECHO_ERROR "No Node.js version picked"
		return 1
	fi
	image="node:${node}-alpine"

	while IFS= read -r arg; do
		args+=("$arg")
	done < <(nextjs_create_args "$version")
	args+=(--use-npm --skip-install)

	ECHO_YELLOW "Creating the Next.js ${version} app (create-next-app in ${image})..."
	# CI=1: create-next-app takes the defaults for anything not given, instead of asking.
	# It runs as root (it looks the user up, and the host uid has no account in the image),
	# then hands the files to the owner of the docker-env folder.
	if ! docker run --rm \
		-e CI=1 -e npm_config_update_notifier=false -e NEXT_TELEMETRY_DISABLED=1 \
		-e "SITE_OWNER=$(_docker_create_nextjs_owner)" \
		-v "${PROJECT_ROOT_DIR}:/work/${folder}" -w "/work/${folder}" \
		"$image" sh -c 'npx --yes "$@"; rc=$?; chown -R "$SITE_OWNER" .; exit $rc' create-next-app "${args[@]}"; then
		ECHO_ERROR "create-next-app ${version} failed"
		return 1
	fi

	if [[ ! -f "$PROJECT_ROOT_DIR/package.json" ]]; then
		ECHO_ERROR "create-next-app did not create package.json"
		return 1
	fi

	nextjs_allow_dev_origin "$PROJECT_ROOT_DIR" "${DOMAIN_FULL:-}" "$version"
}

# The site is opened at https://<host> through the proxy. Next.js 16 dev blocks its own
# scripts and live reload for any host but localhost unless the host is listed in
# allowedDevOrigins (15.2 added the option). Adds it to the generated next.config, where 15
# writes the empty config on one line ("= {};") and 16 on several.
nextjs_allow_dev_origin() {
	local dir="${1:-}" host="${2:-}" version="${3:-}" file major
	major="${version%%.*}"
	[[ -n "$host" && "$major" =~ ^[0-9]+$ ]] && ((major >= 15)) || return 0

	for file in "$dir/next.config.mjs" "$dir/next.config.js" "$dir/next.config.ts"; do
		[[ -f "$file" ]] || continue
		grep -q 'allowedDevOrigins' "$file" && return 0
		if grep -qE '^const nextConfig = [{](};?)?[[:space:]]*$' "$file"; then
			awk -v host="$host" '
				/^const nextConfig = \{/ && !done {
					oneline = ($0 ~ /\}/)
					print "const nextConfig = {"
					print "  // Opened at https://" host " through the docker-env proxy: dev needs it listed."
					print "  allowedDevOrigins: [\"" host "\"],"
					if (oneline) print "};"
					done = 1
					next
				}
				{ print }
			' "$file" >"$file.tmp" && cat "$file.tmp" >"$file" && rm -f "$file.tmp"
			return 0
		fi
		ECHO_WARN_YELLOW "Add allowedDevOrigins: [\"${host}\"] to $(basename "$file") so dev works at https://${host}."
		return 0
	done
}

# create-next-app's own .gitignore already covers node_modules and .env* (docker/.env).
docker_create_nextjs_after() {
	(cd "$PROJECT_ROOT_DIR" && npm i)
}
