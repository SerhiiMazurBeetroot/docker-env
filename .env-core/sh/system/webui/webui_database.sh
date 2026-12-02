#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Database tools for the Web UI project drawer.
#   db info    <domain>                    JSON: database type, name, dump folder, container state
#   db backup  <domain>                    dump-<db>-<timestamp>.sql into the dump folder
#   db import  <domain> <file>             restore one dump file from the dump folder
#   db replace <domain> <search> <replace> one search-replace pass, no prompts
# Dumps live in PROJECT_DATABASE_DIR, the same folder the terminal menu uses.

# A plain file name in the dump folder: no path parts, ends in .sql.
webui_db_file_is_safe() {
	[[ "${1:-}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,200}\.sql$ ]]
}

webui_db_require() {
	if [[ "${DB_TYPE:-0}" == "0" || -z "${DOCKER_CONTAINER_DB:-}" ]]; then
		ECHO_ERROR "${DOMAIN_NAME} has no database"
		return 1
	fi
}

webui_db_require_running() {
	webui_db_require || return 1
	if ! container_is_running "$DOCKER_CONTAINER_DB"; then
		ECHO_ERROR "Database container is not running: ${DOCKER_CONTAINER_DB}. Start the site first."
		return 1
	fi
}

webui_db_info() {
	local running=false
	local name=""

	if [[ "${DB_TYPE:-0}" != "0" && -n "${DOCKER_CONTAINER_DB:-}" ]]; then
		container_is_running "$DOCKER_CONTAINER_DB" && running=true
		name=$(instances_get db_name 2>/dev/null || true)
		[[ -n "$name" ]] || name="${DB_NAME:-}"
	fi

	jq -nc \
		--arg type "${DB_TYPE:-0}" \
		--arg name "$name" \
		--arg dir "${PROJECT_DATABASE_DIR:-}" \
		--arg container "${DOCKER_CONTAINER_DB:-}" \
		--argjson running "$running" \
		'{
			ok: true,
			dbType: (if $type == "0" then "" else $type end),
			dbName: $name,
			dir: $dir,
			container: $container,
			running: $running
		}'
}

webui_db_backup() {
	local name

	webui_db_require_running || return 1

	name=$(instances_get db_name 2>/dev/null || true)
	DB_NAME="${name:-${DB_NAME:-}}"
	if [[ -z "$DB_NAME" ]]; then
		ECHO_ERROR "No database name for ${DOMAIN_NAME}"
		return 1
	fi

	mkdir -p "$PROJECT_DATABASE_DIR"
	TIMESTAMP=$(date +"%Y-%m-%d-%H%M%S")
	DUMP_FILE="dump-${DB_NAME}-${TIMESTAMP}.sql"
	ECHO_YELLOW "Creating ${DUMP_FILE}..."
	database_create_dump || return 1
	ECHO_SUCCESS "Saved ${PROJECT_DATABASE_DIR}/${DUMP_FILE}"
}

webui_db_import() {
	local file="${1:-}"

	if ! webui_db_file_is_safe "$file"; then
		ECHO_ERROR "Invalid dump file name"
		return 1
	fi

	webui_db_require_running || return 1

	if [[ ! -f "$PROJECT_DATABASE_DIR/$file" ]]; then
		ECHO_ERROR "Dump not found: $PROJECT_DATABASE_DIR/$file"
		return 1
	fi

	ECHO_YELLOW "Restoring ${file} into ${DOMAIN_NAME}..."
	DB_IMPORT_FILE="$file" database_import
}

webui_db_replace() {
	local search="${1:-}"
	local replace="${2:-}"

	if [[ -z "$search" ]]; then
		ECHO_ERROR "Search term is empty"
		return 1
	fi

	case "${PROJECT_TYPE:-}" in
	wordpress | projects | bedrock | wordpress_nextjs)
		search_replace_wordpress "$search" "$replace"
		;;
	laravel)
		search_replace_mysql_text "$search" "$replace"
		;;
	directus | directus_nextjs)
		search_replace_postgres_text "$search" "$replace"
		;;
	*)
		ECHO_ERROR "Search-replace is not available for ${PROJECT_TYPE:-this site}"
		return 1
		;;
	esac
}

webui_database() {
	local action="${1:-}"
	local domain="${2:-}"

	webui_cli_boot
	webui_select_project "$domain" || return 1

	# Never wait on a terminal prompt: there is no terminal behind the Web UI.
	CLI_NONINTERACTIVE=1

	case "$action" in
	info)
		webui_db_info
		;;
	backup)
		webui_db_backup
		;;
	import)
		webui_db_import "${3:-}"
		;;
	replace)
		webui_db_require_running || return 1
		webui_db_replace "${3:-}" "${4:-}"
		;;
	*)
		ECHO_ERROR "Unknown database action: ${action}"
		return 1
		;;
	esac
}
