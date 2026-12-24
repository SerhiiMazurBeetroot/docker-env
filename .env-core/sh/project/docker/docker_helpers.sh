#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

replace_variables() {
	local compose_files=(
		"${PROJECT_DOCKER_DIR:-}/docker-compose.yml"
		"${PROJECT_DOCKER_DIR:-}/docker-compose.override.yml"
		"${PROJECT_DOCKER_DIR:-}/servers.json"
		"${PROJECT_ROOT_DIR:-}/docker-compose.yml"
	)
	local file

	for file in "${compose_files[@]}"; do
		if [[ -n "$file" && -f "$file" ]]; then
			sed_inplace "s|{DOMAIN_NAME}|${DOMAIN_NAME}|g" "$file"
		fi
	done
}

# Copy bundled Dockerfiles over a cloned site. Used only in development
# (ENV_MODE=development) so GitHub templates stay the source for real creates.
docker_overlay_bundled_dockerfiles() {
	local src="${ENV_DIR}/.env-core/templates/${PROJECT_TYPE}/docker"
	local dest="${PROJECT_DOCKER_DIR:-$PROJECT_ROOT_DIR/docker}"
	local file

	[[ -d "$src" && -d "$dest" ]] || return 0

	for file in "$src"/Dockerfile "$src"/Dockerfile.*; do
		[[ -f "$file" ]] || continue
		cp "$file" "$dest/"
	done
}

# Compose interpolates ${VAR} from the shell before the project .env file.
# const.sh exports many keys as empty strings — those override project .env and
# break MariaDB passwords, Directus build args (directus/directus:), etc.
# Session vars (DOMAIN_NAME, paths, …) must NOT be unset here — rebuild/restart
# runs compose then docker_restart in the same shell.
docker_compose_unset_interpolation_env() {
	unset \
		COMPOSE_PROJECT_NAME PORT PORT_FRONT \
		WP_VERSION TABLE_PREFIX WP_USER WP_PASSWORD PHP_VERSION \
		WP_DOMAIN VIRTUAL_HOST PMA_VIRTUAL_HOST SMTP_VIRTUAL_HOST \
		MONGODB_LOCAL_PORT MONGO_EXPRESS_PORT NODE_VERSION NEXTJS_VERSION \
		DIRECTUS_VERSION ELASTIC_VERSION ELASTIC_PORT KIBANA_PORT LOGSTASH_PORT \
		LARAVEL_VERSION \
		MYSQL_ROOT_PASSWORD MYSQL_DATABASE MARIADB_ROOT_PASSWORD MARIADB_DATABASE \
		DB_NAME \
		2>/dev/null || true
}

docker_compose_runner() {
	local COMMAND=${1:-}
	local DIR_DOCKER=${2:-}

	if [[ -z "$DIR_DOCKER" ]]; then
		DIR_DOCKER="${PROJECT_DOCKER_DIR:-}"
	fi

	if [[ -z "$DIR_DOCKER" || ! -d "$DIR_DOCKER" ]]; then
		ECHO_ERROR "Docker compose directory not found: ${DIR_DOCKER:-}"
		return 1
	fi

	# The site's CPU and memory limits, whenever its containers are made (tools/limits/limits.sh).
	# They bring the site's extra services along; other commands get only those.
	local -a limit_args=()
	local arg
	if [[ "${COMMAND%% *}" == "up" ]] && declare -F site_limits_compose_args >/dev/null; then
		while IFS= read -r arg; do
			limit_args+=("$arg")
		done < <(site_limits_compose_args "$DIR_DOCKER")
	fi
	if ((${#limit_args[@]} == 0)) && declare -F site_services_compose_args >/dev/null; then
		while IFS= read -r arg; do
			limit_args+=("$arg")
		done < <(site_services_compose_args "$DIR_DOCKER")
	fi

	# Subshell: unset empty session exports so Compose reads the project .env.
	# Parent keeps DOMAIN_NAME / paths for later docker_restart in the same shell.
	local rc=0
	# shellcheck disable=SC2086
	(
		docker_compose_unset_interpolation_env
		$DOCKER_COMPOSE_CMD --project-directory "$DIR_DOCKER" ${limit_args[@]+"${limit_args[@]}"} $COMMAND
	) || rc=$?

	# Starting or stopping a site counts as using it (the cards' "last used").
	case "${COMMAND%% *}" in
	up | down | start | stop | restart) site_mark_used ;;
	esac
	return "$rc"
}

# data/last-used/<domain>: the file's modified time is when the site last started or
# stopped, from the terminal or the Web UI. The Web UI shows it on the cards, and also
# refreshes it while it sees the site running (lib/lastUsed.js).
site_mark_used() {
	local domain="${1:-${DOMAIN_NAME:-}}"
	[[ "$domain" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ && -n "${DIR_DATA:-}" ]] || return 0
	# Emptied, not just touched: an estimate the Web UI wrote ("estimate") becomes a real time.
	mkdir -p "${DIR_DATA}/last-used" 2>/dev/null && : 2>/dev/null >"${DIR_DATA}/last-used/${domain}"
	return 0
}

# Run compose in a subshell (safe interpolation) and capture stdout — for tests/ps checks.
docker_compose_output() {
	local COMMAND=${1:-}
	local DIR_DOCKER=${2:-${PROJECT_DOCKER_DIR:-}}

	[[ -n "$DIR_DOCKER" && -d "$DIR_DOCKER" ]] || return 1

	# The site's extra services (tools/services/services.sh).
	local -a file_args=()
	local arg
	if declare -F site_services_compose_args >/dev/null; then
		while IFS= read -r arg; do
			file_args+=("$arg")
		done < <(site_services_compose_args "$DIR_DOCKER")
	fi

	# shellcheck disable=SC2086
	(
		docker_compose_unset_interpolation_env
		$DOCKER_COMPOSE_CMD --project-directory "$DIR_DOCKER" ${file_args[@]+"${file_args[@]}"} $COMMAND
	)
}

# docker_site_anonymous_volumes [MOUNT...]
# Names of the unnamed (anonymous) volumes of the site's containers, one per line; with
# MOUNTs, only those mounted at such a path in the container ("*/node_modules": in any
# folder). An image's VOLUME that the compose file does not map gets one: WordPress core
# lives in such a volume.
# Docker gives them a random 64-digit name with no link to the site, so they can only be
# found while the containers exist: read this before "down".
docker_site_anonymous_volumes() {
	local ids name path mount
	ids=$(docker_compose_output "ps -aq" 2>/dev/null) || return 0
	[[ -n "$ids" ]] || return 0
	# shellcheck disable=SC2086 # one id per word
	docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name .Destination}}{{end}}{{end}}' $ids 2>/dev/null |
		while read -r name path; do
			[[ "$name" =~ ^[0-9a-f]{64}$ ]] || continue
			(($#)) || printf '%s\n' "$name"
			for mount in "$@"; do
				# shellcheck disable=SC2053 # a pattern
				if [[ "$path" == $mount ]]; then
					printf '%s\n' "$name"
				fi
			done
		done | sort -u || true
}

# The unnamed volumes that new containers fill again from the image: WordPress core, and a
# Node site's packages and build. Another unnamed volume may hold data, such as a database
# image's, and is left for Delete.
docker_site_generated_volumes() {
	docker_site_anonymous_volumes /var/www/html '*/node_modules' '*/.next'
}

# docker_volumes_remove NAME...: removes the ones that still exist and says so.
docker_volumes_remove() {
	local item
	for item in "$@"; do
		docker volume inspect "$item" >/dev/null 2>&1 || continue
		if docker volume rm "$item" >/dev/null; then
			ECHO_YELLOW "Deleted volume $item"
		else
			ECHO_WARN_YELLOW "Could not delete volume $item"
		fi
	done
}

# Stops the site: "down", then its generated volumes, which nothing can use again (the next
# start gets new ones and fills them from the image).
docker_site_down() {
	local old
	old=$(docker_site_generated_volumes)
	docker_compose_runner "down" || return 1
	# shellcheck disable=SC2086 # one name per word
	docker_volumes_remove $old
}

# docker_names_matching NAME: read "name [id]" lines on stdin, print the last field of each match.
# A match is NAME itself or a Compose-prefixed name ending in _NAME or -NAME (blog_db_data, x-blog_db_data).
# Plain string compare, so dots in NAME are not regex wildcards. Each result is printed once.
docker_names_matching() {
	local name="${1:-}"

	[[ -n "$name" ]] || return 0

	awk -v n="$name" '
		NF == 0 { next }
		{
			r = $1
			lr = length(r)
			ln = length(n)
			hit = (r == n)
			if (!hit && lr > ln && substr(r, lr - ln + 1) == n) {
				sep = substr(r, lr - ln, 1)
				hit = (sep == "_" || sep == "-")
			}
			if (hit && !seen[$NF]++) print $NF
		}
	'
}

get_docker_ip() {
	local container=${1:-}
	if [ -n "$container" ]; then
		DOCKER_IP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$container")
		export DOCKER_IP
	fi
}
