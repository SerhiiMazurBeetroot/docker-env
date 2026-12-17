#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

env_create() {
	local env_file="${1:-$PROJECT_DOCKER_DIR/.env}"

	if [[ ! -f "$env_file" ]]; then
		return 0
	fi

	ENV_MAP=(
		"COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-}"
		"DOMAIN_NAME=${DOMAIN_NAME:-}"
		"DOMAIN_FULL=${DOMAIN_FULL:-}"
		"PORT=${PORT:-}"
		# WP
		"WP_VERSION=${WP_VERSION:-}"
		"TABLE_PREFIX=${TABLE_PREFIX:-}"
		"WP_USER=${WP_USER:-}"
		"WP_PASSWORD=${WP_PASSWORD:-}"
		"PHP_VERSION=${PHP_VERSION:-}"
		"LARAVEL_VERSION=${LARAVEL_VERSION:-}"
		# Headless CMS
		"PORT_FRONT=${PORT_FRONT:-}"
		# Node.js
		"MONGODB_LOCAL_PORT=${MONGODB_LOCAL_PORT:-}"
		"MONGO_EXPRESS_PORT=${MONGO_EXPRESS_PORT:-}"
		"NODE_VERSION=${NODE_VERSION:-}"
		# Directus
		"DIRECTUS_VERSION=${DIRECTUS_VERSION:-}"
		"DB_NAME=${DB_NAME:-}"
		# Elasticsearch
		"ELASTIC_VERSION=${ELASTIC_VERSION:-}"
		"ELASTIC_PORT=${ELASTIC_PORT:-}"
		"KIBANA_PORT=${KIBANA_PORT:-}"
		"LOGSTASH_PORT=${LOGSTASH_PORT:-}"
	)

	for item in "${ENV_MAP[@]}"; do
		key=${item%%=*}
		value=${item#*=}
		value=${value//\\/\\\\}
		value=${value//&/\\&}
		sed_inplace "s|{$key}|${value}|g" "$env_file"
	done

	# Replace only first occurrence safely
	sed_inplace "s|^MYSQL_DATABASE='{MYSQL_DATABASE}'|MYSQL_DATABASE='$DB_NAME'|" "$env_file"
}

WP_SALT_KEYS="AUTH_KEY SECURE_AUTH_KEY LOGGED_IN_KEY NONCE_KEY AUTH_SALT SECURE_AUTH_SALT LOGGED_IN_SALT NONCE_SALT"

# Bedrock reads its salts with env(); docker/.env is the container's env_file, so the
# keys go there. Adds only the keys the file lacks, each a random 64-character value.
env_add_wp_salts() {
	local env_file="${1:-$PROJECT_DOCKER_DIR/.env}"
	local key value header=0

	[[ -f "$env_file" ]] || return 0

	for key in $WP_SALT_KEYS; do
		grep -q "^${key}=" "$env_file" && continue
		value=$(LC_CTYPE=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 64) || true
		[[ ${#value} -eq 64 ]] || return 1
		if [[ $header -eq 0 ]]; then
			# A file without a final newline would glue the first key to its last line.
			[[ -s "$env_file" && -n "$(tail -c 1 "$env_file")" ]] && printf '\n' >>"$env_file"
			printf '\n# WordPress salts (added by docker-env)\n' >>"$env_file"
			header=1
		fi
		printf "%s='%s'\n" "$key" "$value" >>"$env_file"
	done
}

env_load() {
	env_load_file "${PROJECT_DOCKER_DIR}/.env"
}

env_file_value() {
	local key="${1:-}"
	local file="${2:-$PROJECT_DOCKER_DIR/.env}"
	local value

	is_safe_ident "$key" || return 1
	[[ -f "$file" ]] || return 1

	value=$(awk -F= -v k="$key" '
		index($0, k "=") == 1 {
			sub("^" k "=", "")
			gsub(/\r$/, "")
			print
			exit
		}
	' "$file")

	value="${value#"${value%%[![:space:]]*}"}"
	case "$value" in
	\'*\')
		value="${value#\'}"
		value="${value%\'}"
		;;
	\"*\")
		value="${value#\"}"
		value="${value%\"}"
		;;
	esac

	printf '%s' "$value"
}

# Load existing .env, or create placeholders. Prefer env_create for new sites.
env_file_load() {
	local ACTION=${1:-}
	get_project_dir "skip_question"

	if [[ $ACTION == 'create' ]]; then
		env_create
		[[ "yes" == "${MULTISITE:-}" ]] && wp_multisite_env
		rm -f "$PROJECT_ROOT_DIR/.env.example"
	elif [[ -f "$PROJECT_DOCKER_DIR/.env" ]]; then
		env_load
	else
		ECHO_YELLOW ".env file not found, creating..."
		env_create
	fi
}
