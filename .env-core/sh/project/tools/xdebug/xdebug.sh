#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Xdebug on/off per site (PHP site types).
#
# Xdebug is a PHP extension: it has to be compiled into the site's image once (a marked
# block in the site's Dockerfile, the same block the templates carry). The image loads it
# with xdebug.mode=off, which costs next to nothing. Xdebug 3 lets the XDEBUG_MODE
# environment variable override that ini value, and every PHP template passes the site's
# .env into the app container (env_file: .env). So turning it on or off is one line in
# .env and a recreate of the app container: seconds, no rebuild.
#
# docker-env's own PHP commands in the container (wp-cli, artisan during setup, search &
# replace, one-click login) pass -e XDEBUG_MODE=off, so they never stop at a breakpoint.

XDEBUG_TYPES="wordpress projects bedrock php laravel wordpress_nextjs"
XDEBUG_ON_MODE="debug"
XDEBUG_BLOCK_BEGIN="# docker-env: xdebug (begin)"
XDEBUG_BLOCK_END="# docker-env: xdebug (end)"

xdebug_supported_type() {
	[[ " $XDEBUG_TYPES " == *" ${1:-${PROJECT_TYPE:-}} "* ]]
}

xdebug_env_file() {
	printf '%s/.env' "${PROJECT_DOCKER_DIR:-}"
}

# XDEBUG_MODE from the site's .env: "debug" (or any other mode a user set by hand), or
# "off" when the line is missing or empty.
xdebug_mode_saved() {
	local file="${1:-$(xdebug_env_file)}"
	local value=""
	[[ -f "$file" ]] && value=$(awk -F= '/^XDEBUG_MODE=/{sub(/^XDEBUG_MODE=/, ""); print; exit}' "$file")
	value="${value%$'\r'}"
	value="${value#[\"\']}"
	value="${value%[\"\']}"
	printf '%s' "${value:-off}"
}

# xdebug_env_set <file> <mode>: sets XDEBUG_MODE=<mode> (adds the line when missing).
xdebug_env_set() {
	local file="$1" mode="$2" tmp
	tmp="${file}.tmp.$$"
	awk -v v="$mode" '
		/^XDEBUG_MODE=/ { if (!done) print "XDEBUG_MODE=" v; done = 1; next }
		{ print }
		END { if (!done) print "XDEBUG_MODE=" v }
	' "$file" >"$tmp" && cat "$tmp" >"$file" && rm -f "$tmp"
}

# The lines the Dockerfile gets. Xdebug 3.5 supports PHP 8.0-8.5 and 3.1.6 is the last for
# 7.2-7.4 (PECL release data); older PHP gets no Xdebug and the build still succeeds.
# client_host: Docker Desktop names the computer host.docker.internal; Linux needs
# extra_hosts: host.docker.internal:host-gateway in the compose file.
xdebug_dockerfile_block() {
	cat <<'BLOCK'
# docker-env: xdebug (begin) - installed off; XDEBUG_MODE=debug in .env turns it on
RUN if php -r 'exit(PHP_VERSION_ID >= 80000 ? 0 : 1);'; then pecl install xdebug; \
	elif php -r 'exit(PHP_VERSION_ID >= 70200 ? 0 : 1);'; then pecl install xdebug-3.1.6; \
	else echo "Xdebug 3 needs PHP 7.2 or newer: not installed"; exit 0; fi \
	&& docker-php-ext-enable xdebug \
	&& printf '%s\n' 'xdebug.mode=off' 'xdebug.start_with_request=yes' 'xdebug.client_host=host.docker.internal' 'xdebug.client_port=9003' 'xdebug.log_level=0' \
		>>"$(php -r 'echo PHP_CONFIG_FILE_SCAN_DIR;')/docker-php-ext-xdebug.ini" \
	&& rm -rf /tmp/pear
# docker-env: xdebug (end)
BLOCK
}

xdebug_dockerfile_has_block() {
	[[ -f "${1:-}" ]] && grep -qF "$XDEBUG_BLOCK_BEGIN" "$1"
}

# Adds the block after the last FROM line (the final stage of a multi-stage file), so
# it runs as root before any USER line and in the image that is kept.
xdebug_dockerfile_add() {
	local file="$1" tmp
	xdebug_dockerfile_has_block "$file" && return 0
	grep -qiE '^[[:space:]]*FROM[[:space:]]' "$file" || return 1
	tmp="${file}.tmp.$$"
	# ENVIRON, not awk -v: -v would read the backslashes in the block as escapes.
	XDEBUG_BLOCK="$(xdebug_dockerfile_block)" awk '
		{ lines[NR] = $0; if (toupper($0) ~ /^[ \t]*FROM[ \t]/) last = NR }
		END {
			for (i = 1; i <= NR; i++) {
				print lines[i]
				if (i == last) { print ""; print ENVIRON["XDEBUG_BLOCK"] }
			}
		}
	' "$file" >"$tmp" && cat "$tmp" >"$file" && rm -f "$tmp"
}

# Removes the block again: the marked lines and the blank line xdebug_dockerfile_add put before them.
xdebug_dockerfile_remove() {
	local file="$1" tmp
	xdebug_dockerfile_has_block "$file" || return 0
	tmp="${file}.tmp.$$"
	awk -v b="$XDEBUG_BLOCK_BEGIN" -v e="$XDEBUG_BLOCK_END" '
		{ lines[NR] = $0 }
		END {
			for (i = 1; i <= NR; i++) {
				if (index(lines[i], b) == 1) {
					if (n > 0 && out[n] == "") n--
					while (i <= NR && index(lines[i], e) != 1) i++
					continue
				}
				out[++n] = lines[i]
			}
			for (i = 1; i <= n; i++) print out[i]
		}
	' "$file" >"$tmp" && cat "$tmp" >"$file" && rm -f "$tmp"
}

# The site's compose config as JSON (docker compose config --format json).
xdebug_compose_json() {
	docker_compose_runner "config --format json" 2>/dev/null
}

# "<service>\t<Dockerfile path>" of the app container's service, from the compose config.
# The Dockerfile is empty when the service uses a ready-made image (nothing to build).
xdebug_app_build() {
	local json="${1:-}"
	[[ -n "$json" ]] || json=$(xdebug_compose_json) || return 1
	printf '%s' "$json" | jq -r --arg c "${DOCKER_CONTAINER_APP:-}" '
		.services | to_entries[] | select(.value.container_name == $c) |
		[.key, (if .value.build then
			(.value.build.dockerfile // "Dockerfile") as $f
			| (if ($f | startswith("/")) then $f else ((.value.build.context // ".") + "/" + $f) end)
			else "" end)] | @tsv' | head -n 1
}

# The folders an IDE maps for this site: JSON [{"container": "/var/www/html/wp-content", "local": "/…/wp-content"}].
xdebug_path_mappings() {
	local json="${1:-}"
	[[ -n "$json" ]] || json=$(xdebug_compose_json) || {
		printf '[]'
		return 0
	}
	printf '%s' "$json" | jq -c --arg c "${DOCKER_CONTAINER_APP:-}" '
		[.services | to_entries[] | select(.value.container_name == $c) | .value.volumes // [] | .[]
			| select(.type == "bind" and ((.target // "") | startswith("/var/www")))
			| {container: .target, local: .source}]' 2>/dev/null || printf '[]'
}

xdebug_installed() {
	grep -qix 'xdebug' < <(docker exec -e XDEBUG_MODE=off "$DOCKER_CONTAINER_APP" php -m 2>/dev/null)
}

# Recreates only the app container, so it reads the new .env. No rebuild.
xdebug_recreate_app() {
	local service="$1"
	docker_compose_runner "up -d --no-deps ${service}"
}

# xdebug_set on|off for the selected site. Turning it on in a site whose image has no
# Xdebug adds the block to its Dockerfile and rebuilds it once; a failed rebuild puts the
# Dockerfile and .env back and rebuilds the site as it was.
xdebug_set() {
	local state="${1:-}"
	local env_file json build service dockerfile saved_env saved_docker running=0

	if ! xdebug_supported_type; then
		ECHO_ERROR "Xdebug is for PHP sites; ${DOMAIN_NAME:-this site} is ${PROJECT_TYPE:-another type}."
		return 1
	fi
	if [[ "$state" != "on" && "$state" != "off" ]]; then
		ECHO_ERROR "Use: xdebug on | off"
		return 1
	fi

	env_file=$(xdebug_env_file)
	if [[ ! -f "$env_file" ]]; then
		ECHO_ERROR "No .env file: ${env_file}"
		return 1
	fi
	container_is_running "$DOCKER_CONTAINER_APP" && running=1

	json=$(xdebug_compose_json) || json=""
	build=$(xdebug_app_build "$json") || build=""
	service="${build%%$'\t'*}"
	dockerfile=""
	[[ "$build" == *$'\t'* ]] && dockerfile="${build#*$'\t'}"
	if [[ -z "$service" ]]; then
		ECHO_ERROR "No service for ${DOCKER_CONTAINER_APP:-the app container} in the site's compose file."
		return 1
	fi

	if [[ "$state" == "off" ]]; then
		xdebug_env_set "$env_file" off || return 1
		if ((running)); then
			xdebug_recreate_app "$service" || return 1
		fi
		ECHO_SUCCESS "Xdebug is off for ${DOMAIN_NAME}."
		return 0
	fi

	if ((!running)); then
		ECHO_ERROR "Start the site first: docker-env checks its PHP for Xdebug."
		return 1
	fi

	if xdebug_installed; then
		xdebug_env_set "$env_file" "$XDEBUG_ON_MODE" || return 1
		xdebug_recreate_app "$service" || return 1
		ECHO_SUCCESS "Xdebug is on for ${DOMAIN_NAME}: start listening in your IDE (port 9003)."
		return 0
	fi

	if [[ -z "$dockerfile" || ! -f "$dockerfile" ]]; then
		ECHO_ERROR "This site's app container uses a ready-made image, so Xdebug can not be added to it."
		return 1
	fi

	ECHO_YELLOW "Xdebug is not in this site's image yet: adding it to ${dockerfile} and rebuilding once."
	saved_env=$(cat "$env_file")
	saved_docker=$(cat "$dockerfile")
	if ! xdebug_dockerfile_add "$dockerfile"; then
		ECHO_ERROR "Could not add Xdebug to ${dockerfile}: no FROM line."
		return 1
	fi
	xdebug_env_set "$env_file" "$XDEBUG_ON_MODE"

	if docker_rebuild && docker_restart && xdebug_installed; then
		ECHO_SUCCESS "Xdebug is on for ${DOMAIN_NAME}: start listening in your IDE (port 9003)."
		return 0
	fi

	ECHO_ERROR "Xdebug could not be installed. Putting the site back as it was..."
	printf '%s\n' "$saved_env" >"$env_file"
	printf '%s\n' "$saved_docker" >"$dockerfile"
	if docker_rebuild && docker_restart; then
		ECHO_WARN_YELLOW "The site runs as before, without Xdebug."
	else
		ECHO_ERROR "The site did not start again. Check its logs in Dozzle."
	fi
	return 1
}

# JSON for the Web UI.
xdebug_info() {
	local supported=false running=false installed=null has_block=false mode json build dockerfile mappings='[]'

	xdebug_supported_type && supported=true
	mode=$(xdebug_mode_saved)
	if [[ "$supported" == true ]]; then
		json=$(xdebug_compose_json) || json=""
		build=$(xdebug_app_build "$json") || build=""
		dockerfile=""
		if [[ "$build" == *$'\t'* ]]; then dockerfile="${build#*$'\t'}"; fi
		xdebug_dockerfile_has_block "$dockerfile" && has_block=true
		mappings=$(xdebug_path_mappings "$json")
		if container_is_running "$DOCKER_CONTAINER_APP"; then
			running=true
			if xdebug_installed; then installed=true; else installed=false; fi
		fi
	fi

	jq -nc \
		--argjson supported "$supported" \
		--argjson running "$running" \
		--argjson installed "$installed" \
		--argjson inDockerfile "$has_block" \
		--arg mode "$mode" \
		--argjson mappings "${mappings:-[]}" \
		'{ok: true, supported: $supported, running: $running, installed: $installed, inDockerfile: $inDockerfile,
		  mode: $mode, on: ($mode != "off"), port: 9003, mappings: $mappings}'
}
