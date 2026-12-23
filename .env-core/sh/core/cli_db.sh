#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# docker-env db import | export | snapshot, for the database of the site you are in
# (cli_site_select, core/cli_site.sh). No menus and no questions, so they work in scripts:
# import saves the current database first, export does not replace a file without --force.

cli_db_usage() {
	echo "Usage, in a site's folder:"
	echo "  docker-env db import <file> [--no-backup]   replace the database with a dump (.sql, .sql.gz; PostgreSQL also .dump)"
	echo "  docker-env db export [file] [--force]       save the database to a file (.sql, .sql.gz; PostgreSQL also .dump; - is standard output)"
	echo "  docker-env db snapshot                      save a copy in the site's dump folder"
}

# Selects the site and waits until its database answers: right after "docker-env start" the
# container runs before the database does.
_cli_db_select() {
	local name i

	cli_site_select || return 1
	if [[ "${DB_TYPE:-0}" == "0" || -z "${DOCKER_CONTAINER_DB:-}" ]]; then
		_cli_site_error "${DOMAIN_NAME} has no database."
		return 1
	fi
	if ! container_is_running "$DOCKER_CONTAINER_DB"; then
		_cli_site_error "${DOMAIN_NAME}'s database is not running. Start the site first: docker-env start"
		return 1
	fi

	load_system_modules
	CLI_NONINTERACTIVE=1
	name=$(instances_get db_name) || name=""
	DB_NAME="${name:-${DB_NAME:-}}"

	if [[ "$DB_TYPE" == "MYSQL" ]]; then
		database_wait_mysql_ready >&2
		return
	fi
	for ((i = 0; i < 30; i++)); do
		docker exec "$DOCKER_CONTAINER_DB" pg_isready -q -h 127.0.0.1 >/dev/null 2>&1 && return 0
		sleep 1
	done
	_cli_site_error "The database in ${DOCKER_CONTAINER_DB} does not answer."
	return 1
}

# _cli_db_file_type FILE: sql, sql.gz or dump, from the name; 1 for a name the site's
# database can not use (.dump is a pg_dump archive, so PostgreSQL only).
_cli_db_file_type() {
	case "$1" in
	*.sql.gz) printf 'sql.gz' ;;
	*.sql) printf 'sql' ;;
	*.dump)
		[[ "${DB_TYPE:-}" == "POSTGRES" ]] || return 1
		printf 'dump'
		;;
	*) return 1 ;;
	esac
}

_cli_db_type_error() {
	local types=".sql or .sql.gz"
	[[ "${DB_TYPE:-}" == "POSTGRES" ]] && types=".sql, .sql.gz or .dump"
	_cli_site_error "$1: the file name has to end in ${types}."
}

cli_db_import() {
	local file="" backup=1 path type stage status=0 saved=""

	while [[ $# -gt 0 ]]; do
		case "$1" in
		--no-backup) backup=0 ;;
		-*)
			_cli_site_error "Unknown option: $1"
			return 1
			;;
		*)
			if [[ -n "$file" ]]; then
				_cli_site_error "db import takes one file. Put a name with spaces in quotes."
				return 1
			fi
			file="$1"
			;;
		esac
		shift
	done
	if [[ -z "$file" ]]; then
		_cli_site_error "Which file? docker-env db import <file>"
		return 1
	fi

	_cli_db_select || return 1

	# A file from here, or a name from the site's dump folder, where the saved copies are.
	path="$file"
	if [[ ! -f "$path" && "$file" != */* ]]; then
		path="$PROJECT_DATABASE_DIR/$file"
	fi
	if [[ ! -f "$path" ]]; then
		_cli_site_error "Dump not found: ${file} (looked here and in ${PROJECT_DATABASE_DIR})"
		return 1
	fi
	if [[ ! -s "$path" ]]; then
		_cli_site_error "The dump is empty: ${path}"
		return 1
	fi
	if ! type=$(_cli_db_file_type "$path"); then
		_cli_db_type_error "$file"
		return 1
	fi

	# Always a copy: the import may edit the file (the collation fix), and the backup below
	# may rotate an old saved copy away while it is the one being imported.
	stage="$PROJECT_DATABASE_DIR/$WEBUI_DB_UNPACK_DIR"
	rm -rf "${stage:?}"
	mkdir -p "$stage" || return 1
	if [[ "$type" == "sql.gz" ]]; then
		gzip -dc "$path" >"$stage/import.sql" || status=$?
	else
		cp "$path" "$stage/import.sql" || status=$?
	fi
	if [[ $status -ne 0 ]]; then
		rm -rf "${stage:?}"
		_cli_site_error "Could not read ${path}: it is damaged, or the disk is full."
		return 1
	fi

	if [[ $backup -eq 1 ]]; then
		if ! webui_db_backup; then
			rm -rf "${stage:?}"
			_cli_site_error "The current database could not be saved, so nothing was imported. To import without saving it: --no-backup"
			return 1
		fi
		saved="$DUMP_FILE"
	fi

	ECHO_YELLOW "Importing ${file} into ${DOMAIN_NAME}..."
	DB_IMPORT_FILE="$WEBUI_DB_UNPACK_DIR/import.sql" database_import || status=$?
	rm -rf "${stage:?}"

	[[ -n "$saved" ]] && ECHO_TEXT "The database as it was before: docker-env db import ${saved}"
	return "$status"
}

# Writes to a temporary file next to the chosen one first, so a failed export leaves no half
# file and does not harm the one that is there.
cli_db_export() {
	local file="" force=0 type partial status=0 format="sql"

	while [[ $# -gt 0 ]]; do
		case "$1" in
		--force) force=1 ;;
		-?*)
			_cli_site_error "Unknown option: $1"
			return 1
			;;
		*)
			if [[ -n "$file" ]]; then
				_cli_site_error "db export takes one file. Put a name with spaces in quotes."
				return 1
			fi
			file="$1"
			;;
		esac
		shift
	done

	_cli_db_select || return 1
	env_file_load >&2

	if [[ "$file" == "-" ]]; then
		database_dump_stdout sql
		return
	fi

	[[ -n "$file" ]] || file="${DOMAIN_NAME}-$(date +"%Y-%m-%d-%H%M%S").sql"
	if ! type=$(_cli_db_file_type "$file"); then
		_cli_db_type_error "$file"
		return 1
	fi
	if [[ -d "$file" || ! -d "$(dirname "$file")" ]]; then
		_cli_site_error "Not a file in an existing folder: ${file}"
		return 1
	fi
	if [[ -e "$file" && $force -ne 1 ]]; then
		_cli_site_error "${file} exists already. To replace it: --force"
		return 1
	fi

	partial="${file}.partial.$$"
	[[ "$type" == "dump" ]] && format="custom"
	if [[ "$type" == "sql.gz" ]]; then
		database_dump_stdout "$format" | gzip -c >"$partial" || status=$?
	else
		database_dump_stdout "$format" >"$partial" || status=$?
	fi
	if [[ $status -ne 0 || ! -s "$partial" ]]; then
		rm -f "$partial"
		_cli_site_error "The export failed; no file was saved."
		return 1
	fi
	mv -f "$partial" "$file" || return 1
	ECHO_SUCCESS "Saved ${file}"
}

# The same copy as Back up now in the Web UI: dump-<db>-<date>.sql, the newest 5 are kept.
cli_db_snapshot() {
	if [[ $# -gt 0 ]]; then
		_cli_site_error "db snapshot takes no arguments. To choose the file: docker-env db export <file>"
		return 1
	fi
	_cli_db_select || return 1
	webui_db_backup || return 1
	ECHO_TEXT "To go back to it: docker-env db import ${DUMP_FILE}"
}

cli_db() {
	local sub="${1:-}"
	[[ $# -gt 0 ]] && shift

	case "$sub" in
	import) cli_db_import "$@" ;;
	export) cli_db_export "$@" ;;
	snapshot) cli_db_snapshot "$@" ;;
	help | -h | --help) cli_db_usage ;;
	*)
		cli_db_usage >&2
		return 1
		;;
	esac
}
