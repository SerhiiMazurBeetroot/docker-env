#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Name of every automatic backup: dump-<db>-<YYYY-MM-DD-HHMMSS>.sql (Web UI, stop, before delete).
DATABASE_BACKUP_GLOB='dump-*-[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9].sql'

# Keep the newest BACKUP_KEEP automatic backups in a directory and remove older ones.
# Only files named like a backup are counted or removed: uploads, terminal exports with
# a name of their own (db.sql) and anything else in the folder are never touched.
database_backup_rotate() {
	local dir="$1"
	local keep="${BACKUP_KEEP:-5}"
	local file
	local i=0
	local stamp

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
	done < <(
		find "$dir" -maxdepth 1 -type f -name "$DATABASE_BACKUP_GLOB" -print | while IFS= read -r file; do
			# Unreadable time: 0, so the file sorts as oldest instead of breaking the list.
			stamp=$(file_mtime "$file") || stamp=0
			printf '%s %s\n' "$stamp" "$file"
		done | sort -nr | sed 's/^[0-9]* //'
	)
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

database_create_dump() {
	local file partial status db_target

	env_file_load
	get_mysql_cmd

	mkdir -p "$PROJECT_DATABASE_DIR/temp"

	file="$PROJECT_DATABASE_DIR/$DUMP_FILE"
	partial="$PROJECT_DATABASE_DIR/temp/.dump-partial.sql"
	status=0

	case "${DB_TYPE:-}" in
	"MYSQL")
		db_target="${MYSQL_DATABASE:-${DB_NAME:-}}"
		if [[ -z "$db_target" ]]; then
			rm -f "$partial"
			ECHO_ERROR "No database name for dump"
			return 1
		fi

		# mariadb-dump/mysqldump without -h uses the socket, which is often absent.
		docker exec -e MYSQL_PWD="${MYSQL_ROOT_PASSWORD:-}" -i "$DOCKER_CONTAINER_DB" \
			sh -c "$MYSQL_DUMP_CMD -h 127.0.0.1 -uroot -- \"$db_target\"" >"$partial" </dev/null || status=$?
		;;
	"POSTGRES")
		docker exec -i "$DOCKER_CONTAINER_DB" pg_dump -U "$DB_USER" -d "$DB_NAME" -F t >"$partial" </dev/null || status=$?
		;;
	*)
		rm -f "$partial"
		ECHO_ERROR "Unsupported database type: ${DB_TYPE:-}"
		return 1
		;;
	esac

	# A failed dump still creates an empty file through the redirect.
	if [[ "$status" -ne 0 || ! -s "$partial" ]]; then
		rm -f "$partial"
		ECHO_ERROR "DB dump not created"
		return 1
	fi

	mv "$partial" "$file"
	database_backup_rotate "$PROJECT_DATABASE_DIR"
	rm -rf "$PROJECT_DATABASE_DIR/temp"
	ECHO_SUCCESS "Backup done $(date +%Y'-'%m'-'%d' '%H':'%M)"
}
