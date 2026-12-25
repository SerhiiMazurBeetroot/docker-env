#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Database tools for the Web UI project drawer.
#   db info    <domain>                    JSON: database type, name, dump folder, container state
#   db backup  <domain>                    dump-<db>-<timestamp>.sql into the dump folder
#   db scheduled-backup <domain>           dump-<db>-<timestamp>-scheduled.sql, run by the Web UI's
#                                          backup schedule (database_scheduled_backup)
#   db import  <domain> <file>             save the current database, then restore one dump file (.sql, .sql.gz, or a PostgreSQL .dump) from the dump folder
#   db replace <domain> <search> <replace> one search-replace pass, no prompts
# Dumps live in PROJECT_DATABASE_DIR, the same folder the terminal menu uses.

# A plain file name in the dump folder: no path parts, ends in .sql, .sql.gz or .dump
# (pg_dump custom or tar format, PostgreSQL only).
webui_db_file_is_safe() {
	[[ "${1:-}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,200}\.(sql(\.gz)?|dump)$ && "${1:-}" != *..* ]]
}

# Folder (inside the dump folder) for a .sql.gz unpacked for one restore. Removed afterwards.
WEBUI_DB_UNPACK_DIR=".restore-tmp"

# Sets WEBUI_DB_RESTORE_FILE to the file database_import should load, relative to the
# dump folder. A .sql is used as it is; a .sql.gz is checked and unpacked first.
webui_db_unpack_dump() {
	local file="${1:-}"
	local dir="${PROJECT_DATABASE_DIR:-}"
	local out

	WEBUI_DB_RESTORE_FILE=""
	if [[ "$file" != *.sql.gz ]]; then
		WEBUI_DB_RESTORE_FILE="$file"
		return 0
	fi

	if ! gzip -t "$dir/$file" 2>/dev/null; then
		ECHO_ERROR "$file is damaged or is not gzip-compressed"
		return 1
	fi

	mkdir -p "$dir/$WEBUI_DB_UNPACK_DIR"
	out="$WEBUI_DB_UNPACK_DIR/${file%.gz}"
	ECHO_YELLOW "Unpacking $file..."
	if ! gzip -dc "$dir/$file" >"$dir/$out"; then
		rm -rf "${dir:?}/$WEBUI_DB_UNPACK_DIR"
		ECHO_ERROR "Could not unpack $file. Check that there is enough free disk space."
		return 1
	fi
	WEBUI_DB_RESTORE_FILE="$out"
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

webui_db_scheduled_backup() {
	local name

	webui_db_require_running || return 1

	name=$(instances_get db_name 2>/dev/null || true)
	DB_NAME="${name:-${DB_NAME:-}}"
	if [[ -z "$DB_NAME" ]]; then
		ECHO_ERROR "No database name for ${DOMAIN_NAME}"
		return 1
	fi

	ECHO_YELLOW "Scheduled backup of ${DOMAIN_NAME}..."
	database_scheduled_backup
}

# webui_db_import <file> [backup]: backup 0 when the caller has saved the current state itself.
webui_db_import() {
	local file="${1:-}" backup="${2:-1}" saved=""

	if ! webui_db_file_is_safe "$file"; then
		ECHO_ERROR "Invalid dump file name"
		return 1
	fi

	webui_db_require_running || return 1

	if [[ "$file" == *.dump && "${DB_TYPE:-}" != "POSTGRES" ]]; then
		ECHO_ERROR "A .dump file can only be restored into a PostgreSQL database"
		return 1
	fi

	if [[ ! -f "$PROJECT_DATABASE_DIR/$file" ]]; then
		ECHO_ERROR "Dump not found: $PROJECT_DATABASE_DIR/$file"
		return 1
	fi

	ECHO_YELLOW "Restoring ${file} into ${DOMAIN_NAME}..."
	webui_db_unpack_dump "$file" || return 1

	local status=0
	if [[ "$backup" != "1" ]] || database_backup_before_import; then
		[[ "$backup" != "1" ]] || saved="$DATABASE_SAVED_FILE"
		DB_IMPORT_FILE="$WEBUI_DB_RESTORE_FILE" database_import || status=$?
		if [[ -n "$saved" ]]; then
			database_backup_rotate "$PROJECT_DATABASE_DIR"
			ECHO_TEXT "The database as it was before: ${saved}"
		fi
	else
		ECHO_ERROR "The current database could not be saved, so nothing was restored. To restore without saving it, run in the site's folder: docker-env db import --no-backup ${file}"
		status=1
	fi

	# The unpacked copy is only for this restore, whether it worked or not.
	if [[ "$WEBUI_DB_RESTORE_FILE" != "$file" ]]; then
		rm -rf "${PROJECT_DATABASE_DIR:?}/$WEBUI_DB_UNPACK_DIR"
	fi
	return "$status"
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
	scheduled-backup)
		webui_db_scheduled_backup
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
