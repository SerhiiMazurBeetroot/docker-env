#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Name of every automatic backup: dump-<db>-<YYYY-MM-DD-HHMMSS>.sql (Web UI, stop, before delete).
DATABASE_BACKUP_GLOB='dump-*-[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9].sql'
# Scheduled backups (Web UI server, sh/core/backup_schedule.sh): dump-<db>-<stamp>-scheduled.sql.
# DATABASE_BACKUP_GLOB does not match them, so they rotate on their own and never push out
# the backups made by Stop or Back up now.
DATABASE_SCHEDULED_GLOB='dump-*-[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]-scheduled.sql'

# Files in dir matching glob, newest first by modified time.
database_backups_newest_first() {
	local dir="$1"
	local glob="$2"
	local file stamp

	[[ -d "$dir" ]] || return 0
	find "$dir" -maxdepth 1 -type f -name "$glob" -print | while IFS= read -r file; do
		# Unreadable time: 0, so the file sorts as oldest instead of breaking the list.
		stamp=$(file_mtime "$file") || stamp=0
		printf '%s %s\n' "$stamp" "$file"
	done | sort -nr | sed 's/^[0-9]* //'
}

# database_backup_rotate <dir> [glob] [keep]
# Keep the newest <keep> (default BACKUP_KEEP) backups in a directory and remove older ones.
# Only files named like a backup (default DATABASE_BACKUP_GLOB) are counted or removed:
# uploads, terminal exports with a name of their own (db.sql) and anything else in the
# folder are never touched.
database_backup_rotate() {
	local dir="$1"
	local glob="${2:-$DATABASE_BACKUP_GLOB}"
	local keep="${3:-${BACKUP_KEEP:-5}}"
	local file
	local i=0

	[[ -d "$dir" ]] || return 0
	[[ "$keep" =~ ^[0-9]+$ ]] || keep=5
	# The backup just written is always kept.
	((keep >= 1)) || keep=1

	while IFS= read -r file; do
		[[ -n "$file" ]] || continue
		i=$((i + 1))
		if [[ "$i" -gt "$keep" ]]; then
			rm -f "$file"
		fi
	done < <(database_backups_newest_first "$dir" "$glob")
}

# The two dumps hold the same data. mysqldump and mariadb-dump end with a
# "-- Dump completed on <date>" line, which is left out. A PostgreSQL tar dump carries
# times in its headers, so two of those never count as the same.
database_dumps_same() {
	cmp -s <(grep -v '^-- Dump completed' "$1") <(grep -v '^-- Dump completed' "$2")
}

# One scheduled backup of the selected site's running database. Prints, as its last line,
#   SCHEDULED_BACKUP:saved <file>      a new copy
#   SCHEDULED_BACKUP:unchanged <file>  the data is the same as the newest scheduled copy:
#                                      no new file, that copy's time moves to now, so the
#                                      next one is due one interval later
# Keeps the newest `keep` (Settings → Scheduled backups) scheduled copies.
database_scheduled_backup() {
	local keep latest new

	keep=$(backup_schedule_get keep)
	mkdir -p "$PROJECT_DATABASE_DIR"
	latest=$(database_backups_newest_first "$PROJECT_DATABASE_DIR" "$DATABASE_SCHEDULED_GLOB" | head -n 1)

	TIMESTAMP=$(date +"%Y-%m-%d-%H%M%S")
	DUMP_FILE="dump-${DB_NAME}-${TIMESTAMP}-scheduled.sql"
	database_create_dump || return 1
	new="$PROJECT_DATABASE_DIR/$DUMP_FILE"

	if [[ -n "$latest" && "$latest" != "$new" ]] && database_dumps_same "$latest" "$new"; then
		rm -f "$new"
		touch "$latest"
		printf 'SCHEDULED_BACKUP:unchanged %s\n' "$(basename "$latest")"
		return 0
	fi

	database_backup_rotate "$PROJECT_DATABASE_DIR" "$DATABASE_SCHEDULED_GLOB" "$keep"
	printf 'SCHEDULED_BACKUP:saved %s\n' "$DUMP_FILE"
}

# Dump the running database, then copy that file outside the project tree.
database_snapshot_before_delete() {
	local dest name

	if [[ "${DB_TYPE:-0}" == "0" || -z "${DOCKER_CONTAINER_DB:-}" ]]; then
		return 0
	fi

	name=$(instances_get db_name 2>/dev/null || true)
	if [[ -n "$name" ]]; then
		DB_NAME="$name"
	fi

	if [[ -z "${DB_NAME:-}" ]]; then
		ECHO_YELLOW "No database name. Snapshot skipped."
		return 0
	fi

	if ! container_is_running "$DOCKER_CONTAINER_DB"; then
		ECHO_YELLOW "Starting containers to snapshot the database..."
		if [[ ! -f "${PROJECT_DOCKER_DIR:-}/docker-compose.yml" ]]; then
			ECHO_ERROR "Cannot snapshot: database is stopped and the compose file is missing."
			return 1
		fi
		docker_compose_runner "up -d" || return 1
		wait_for_docker_container "$DOCKER_CONTAINER_DB" || return 1
		database_wait_mysql_ready || return 1
	fi

	TIMESTAMP=$(date +"%Y-%m-%d-%H%M%S")
	DUMP_FILE="dump-${DB_NAME}-${TIMESTAMP}.sql"
	database_create_dump || return 1

	dest="${DIR_DATA}/backups/${DOMAIN_NAME}"
	mkdir -p "$dest"
	cp "$PROJECT_DATABASE_DIR/$DUMP_FILE" "$dest/"
	database_backup_rotate "$dest"
	ECHO_SUCCESS "Snapshot saved: $dest/$DUMP_FILE"
}

# Saves the running database before an import replaces it, as dump-<db>-<stamp>.sql in the
# dump folder. Sets DATABASE_SAVED_FILE to that name. Older backups stay for now, because the
# import may be reading one of them: call database_backup_rotate after the import.
database_backup_before_import() {
	local name

	DATABASE_SAVED_FILE=""
	if ! container_is_running "$DOCKER_CONTAINER_DB"; then
		ECHO_ERROR "Database container is not running: ${DOCKER_CONTAINER_DB}. Start the site first."
		return 1
	fi

	name=$(instances_get db_name 2>/dev/null || true)
	DB_NAME="${name:-${DB_NAME:-}}"
	if [[ -z "$DB_NAME" ]]; then
		ECHO_ERROR "No database name for ${DOMAIN_NAME}"
		return 1
	fi

	TIMESTAMP=$(date +"%Y-%m-%d-%H%M%S")
	DUMP_FILE="dump-${DB_NAME}-${TIMESTAMP}.sql"
	ECHO_YELLOW "Saving the current database as ${DUMP_FILE}..."
	DATABASE_SKIP_ROTATE=1 database_create_dump || return 1
	DATABASE_SAVED_FILE="$DUMP_FILE"
}

# database_dump_stdout sql|tar|custom
# Writes the selected site's database to stdout. The site's .env has to be loaded
# (env_file_load). The format is PostgreSQL's (pg_dump -F); MySQL dumps are always SQL text.
database_dump_stdout() {
	local format="${1:-sql}" db_target letter="p"

	case "${DB_TYPE:-}" in
	"MYSQL")
		get_mysql_cmd
		db_target="${MYSQL_DATABASE:-${DB_NAME:-}}"
		if [[ -z "$db_target" ]]; then
			ECHO_ERROR "No database name for dump" >&2
			return 1
		fi

		# mariadb-dump/mysqldump without -h uses the socket, which is often absent.
		docker exec -e MYSQL_PWD="${MYSQL_ROOT_PASSWORD:-}" -i "$DOCKER_CONTAINER_DB" \
			sh -c "$MYSQL_DUMP_CMD -h 127.0.0.1 -uroot -- \"$db_target\"" </dev/null
		;;
	"POSTGRES")
		case "$format" in
		tar) letter="t" ;;
		custom) letter="c" ;;
		esac
		docker exec -i "$DOCKER_CONTAINER_DB" pg_dump -U "$DB_USER" -d "$DB_NAME" -F "$letter" </dev/null
		;;
	*)
		ECHO_ERROR "Unsupported database type: ${DB_TYPE:-}" >&2
		return 1
		;;
	esac
}

database_create_dump() {
	local file partial status

	env_file_load

	mkdir -p "$PROJECT_DATABASE_DIR/temp"

	file="$PROJECT_DATABASE_DIR/$DUMP_FILE"
	partial="$PROJECT_DATABASE_DIR/temp/.dump-partial.sql"
	status=0

	database_dump_stdout tar >"$partial" || status=$?

	# A failed dump still creates an empty file through the redirect.
	if [[ "$status" -ne 0 || ! -s "$partial" ]]; then
		rm -f "$partial"
		ECHO_ERROR "DB dump not created"
		return 1
	fi

	mv "$partial" "$file"
	# database_backup_before_import rotates later, after the import.
	[[ "${DATABASE_SKIP_ROTATE:-0}" == 1 ]] || database_backup_rotate "$PROJECT_DATABASE_DIR"
	rm -rf "$PROJECT_DATABASE_DIR/temp"
	ECHO_SUCCESS "Backup done $(date +%Y'-'%m'-'%d' '%H':'%M)"
}
