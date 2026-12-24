#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# The file is one docker-env wrote itself: a Stop / Back up now backup
# (DATABASE_BACKUP_GLOB) or a scheduled one (DATABASE_SCHEDULED_GLOB, when that exists).
db_file_is_backup() {
	local name
	name="$(basename "$1")"

	# shellcheck disable=SC2053 # the globs are patterns on purpose
	if [[ -n "${DATABASE_BACKUP_GLOB:-}" && "$name" == ${DATABASE_BACKUP_GLOB} ]]; then
		return 0
	fi
	# shellcheck disable=SC2053
	if [[ -n "${DATABASE_SCHEDULED_GLOB:-}" && "$name" == ${DATABASE_SCHEDULED_GLOB} ]]; then
		return 0
	fi
	return 1
}

# get_db_file [imported]
# Sets DB_FILE to the dump the terminal actions read (Import, Replace project from DB,
# the WordPress theme lookup): the newest *.sql someone put into the dump folder, such as
# a production dump. docker-env's own backups (dump-<db>-<stamp>.sql, …-scheduled.sql) are
# used only when there is nothing else, and never with "imported".
# DB_FILE is empty when no file fits.
get_db_file() {
	local mode="${1:-}"
	local file newest_backup=""

	DB_FILE=""
	while IFS= read -r file; do
		[[ -n "$file" ]] || continue
		if db_file_is_backup "$file"; then
			[[ -n "$newest_backup" ]] || newest_backup="$file"
			continue
		fi
		DB_FILE="$(basename "$file")"
		break
	done < <(database_backups_newest_first "$PROJECT_DATABASE_DIR" '*.sql')

	if [[ -z "$DB_FILE" && -n "$newest_backup" && "$mode" != "imported" ]]; then
		DB_FILE="$(basename "$newest_backup")"
	fi

	if [[ -n "$DB_FILE" ]]; then
		ECHO_KEY_VALUE "Dump file:" "$DB_FILE"
		db_file_find_and_replace
	fi
}

# database_dump_db_name <file>
# Prints the database name from a dump's header, or nothing. Reads:
#   -- Host: 127.0.0.1    Database: db        (mariadb-dump, mysqldump)
#   -- Database: `db`                          (phpMyAdmin, older dumps)
#   -- Current Database: `db`                  (mysqldump --databases)
#   -- База данных: `db`                       (phpMyAdmin in Russian)
# Only names made of letters, digits, _ . $ - are accepted: the name goes into .env and
# instances.json as it is.
database_dump_db_name() {
	local file="$1"
	local line name
	local valid='^[A-Za-z0-9_.$-]+$'

	[[ -f "$file" ]] || return 0
	line=$(grep -E -m 1 '^-- .*(Database|База данных):' < <(head -n 100 "$file") || true)
	[[ -n "$line" ]] || return 0

	line="${line//$'\r'/}"
	case "$line" in
	*Database:*) line="${line##*Database:}" ;;
	*) line="${line##*данных:}" ;;
	esac
	line="${line//\`/}"
	read -r name _ <<<"$line" || true

	if [[ "${name:-}" =~ $valid ]]; then
		printf '%s' "$name"
	fi
}

# A table prefix WordPress accepts: letters, digits and underscore only. It goes into .env
# and into sed as it is, and may come from an import file.
database_table_prefix_is_safe() {
	local LC_ALL=C
	[[ "${1:-}" =~ ^[A-Za-z0-9_]+$ ]]
}

# A database name for a new site: letters, digits, _ and -, not starting with -, up to 63
# characters (the PostgreSQL limit; MySQL takes 64). It goes into .env through sed, and into
# commands run in the database container, where $ or a quote would be read by the shell.
database_name_is_safe() {
	local LC_ALL=C
	[[ "${1:-}" =~ ^[A-Za-z0-9_][A-Za-z0-9_-]{0,62}$ ]]
}

# Names of the tables a dump creates (.sql or .sql.gz), one per line.
database_dump_tables() {
	local file="$1"
	local -a reader=(cat)

	[[ -f "$file" ]] || return 0
	[[ "$file" == *.gz ]] && reader=(gzip -dc)
	{
		"${reader[@]}" "$file" 2>/dev/null |
			LC_ALL=C grep -aoE '^CREATE TABLE (IF NOT EXISTS )?`[A-Za-z0-9_]+`' || true
	} | cut -d '`' -f 2
}

# database_dump_table_prefix <file.sql | file.sql.gz>
# Prints the WordPress table prefix of a dump, or nothing. A prefix counts when the dump
# has its options, posts and users tables: plugins and multisite sub-sites (wp_2_options)
# lack at least one. With several WordPress sites in one database, wp_ is taken when it is
# one of them (the default of a new site), else the shortest.
database_dump_table_prefix() {
	database_dump_tables "$1" | LC_ALL=C awk '
		{ table[$0] = 1 }
		END {
			best = ""
			for (name in table) {
				if (name !~ /options$/) continue
				prefix = substr(name, 1, length(name) - 7)
				if (prefix == "" || !((prefix "posts") in table) || !((prefix "users") in table)) continue
				if (prefix == "wp_") { best = prefix; break }
				if (best == "" || length(prefix) < length(best) || (length(prefix) == length(best) && prefix < best)) best = prefix
			}
			printf "%s", best
		}'
}

get_db_name() {
	DB_NAME=$(instances_get db_name)

	if [ "$DB_NAME" ]; then
		DOMAIN_NAME=$(instances_get domain_name)
	else
		ECHO_ERROR "Site not exists"
	fi
}

get_db_info() {
	DB_NAME=$(instances_get db_name)
	DB_TYPE=$(instances_get db_type)

	if [ "$DB_NAME" ]; then
		DOMAIN_NAME=$(instances_get domain_name)
	else
		ECHO_ERROR "Site not exists"
	fi
}

_db_shell_mysql_password() {
	MYSQL_ROOT_PASSWORD="$(env_file_value MYSQL_ROOT_PASSWORD 2>/dev/null || true)"
	if [[ -z "${MYSQL_ROOT_PASSWORD:-}" ]]; then
		MYSQL_ROOT_PASSWORD="$(env_file_value MARIADB_ROOT_PASSWORD 2>/dev/null || true)"
	fi
}

check_db_exists() {
	case $DB_TYPE in
	"MYSQL")
		_db_shell_mysql_password
		get_mysql_cmd

		DB_EXISTS=$(docker exec -e MYSQL_PWD="${MYSQL_ROOT_PASSWORD:-}" -i "$DOCKER_CONTAINER_DB" \
			sh -c "$MYSQL_CMD -h 127.0.0.1 -uroot --silent --execute 'SHOW DATABASES'" | grep -Eo "$DB_NAME" || true)
		;;
	"POSTGRES")
		DB_EXISTS=$(grep -q "1" < <(docker exec -i "$DOCKER_CONTAINER_DB" psql -U "$DB_USER" -d "$DB_NAME" -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'") && echo true || echo false)
		;;
	esac
}

get_mysql_cmd() {
	# mariadb v.11.0 (mysql is deprecated)
	# https://mariadb.com/kb/en/mariadb-dump/
	# https://i.imgur.com/4ElZqbd.png

	MYSQL_EXISTS=$(docker exec -i "$DOCKER_CONTAINER_DB" sh -c "command -v mysql || true")

	if [ -n "$MYSQL_EXISTS" ]; then
		export MYSQL_CMD="mysql"
		export MYSQL_DUMP_CMD="mysqldump"
		export MYSQL_ADMIN_CMD="mysqladmin"
	else
		export MYSQL_CMD="mariadb"
		export MYSQL_DUMP_CMD="mariadb-dump"
		export MYSQL_ADMIN_CMD="mariadb-admin"
	fi
}

# MySQL 8 dumps use a collation MariaDB lacks. Rewrite it only when present, and keep
# the file's modified time, so the Web UI's newest-first list still shows when the copy was made.
db_file_find_and_replace() {
	local file="$PROJECT_DATABASE_DIR/$DB_FILE"
	local stamp

	[[ -f "$file" ]] || return 0
	grep -q 'utf8mb4_0900_ai_ci' "$file" 2>/dev/null || return 0

	stamp=$(mktemp "${TMPDIR:-/tmp}/db-stamp.XXXXXX")
	touch -r "$file" "$stamp"
	sed_inplace 's/utf8mb4_0900_ai_ci/utf8mb4_unicode_520_ci/g' "$file"
	touch -r "$stamp" "$file"
	rm -f "$stamp"
}

wait_for_docker_container() {
	local container="${1:-}"
	local attempts="${2:-90}"
	local i status

	[[ -n "$container" ]] || return 1

	for ((i = 1; i <= attempts; i++)); do
		status=$(docker inspect -f '{{.State.Status}}' "$container" 2>/dev/null || echo "")

		case "$status" in
		running)
			return 0
			;;
		exited | dead)
			ECHO_ERROR "Container $container is $status"
			docker logs "$container" 2>&1 | tail -40 || true
			return 1
			;;
		*)
			sleep 2
			;;
		esac
	done

	ECHO_ERROR "Timeout waiting for container $container (last status: ${status:-missing})"
	docker logs "$container" 2>&1 | tail -40 || true
	return 1
}

# MariaDB clients default to /run/mysqld/mysqld.sock; use TCP like wait_for_db.
database_wait_mysql_ready() {
	local attempts="${1:-45}"
	local i

	_db_shell_mysql_password
	get_mysql_cmd

	for ((i = 1; i <= attempts; i++)); do
		if docker exec -e MYSQL_PWD="${MYSQL_ROOT_PASSWORD:-}" -i "$DOCKER_CONTAINER_DB" \
			sh -c "$MYSQL_ADMIN_CMD ping -h 127.0.0.1 -uroot --silent" >/dev/null 2>&1; then
			return 0
		fi
		sleep 2
	done

	ECHO_ERROR "Timeout waiting for database in ${DOCKER_CONTAINER_DB:-}"
	return 1
}

# Waits until the selected site's database answers, MySQL or PostgreSQL.
database_wait_ready() {
	local i

	if [[ "${DB_TYPE:-}" == "MYSQL" ]]; then
		database_wait_mysql_ready
		return
	fi
	for ((i = 0; i < 30; i++)); do
		docker exec "$DOCKER_CONTAINER_DB" pg_isready -q -h 127.0.0.1 >/dev/null 2>&1 && return 0
		sleep 1
	done
	DOMAIN_NAME="" ECHO_ERROR "The database in ${DOCKER_CONTAINER_DB} does not answer."
	return 1
}

wait_for_db() {
	local db_name

	EMPTY_LINE
	get_project_dir "skip_question"

	MYSQL_ROOT_PASSWORD="$(env_file_value MYSQL_ROOT_PASSWORD || true)"
	db_name="$(env_file_value MYSQL_DATABASE || true)"
	[[ -n "$db_name" ]] && DB_NAME="$db_name"

	wait_for_docker_container "$DOCKER_CONTAINER_DB" || return 1
	get_mysql_cmd

	# TCP to 127.0.0.1 — socket /run/mysqld/mysqld.sock is missing until mysqld is up.
	docker exec -e MYSQL_PWD="${MYSQL_ROOT_PASSWORD:-}" -i "$DOCKER_CONTAINER_DB" sh -c "
		until $MYSQL_ADMIN_CMD ping -h 127.0.0.1 -uroot --silent; do
			>&2 echo '$MYSQL_CMD is unavailable - waiting...'
			sleep 2
		done
		until $MYSQL_CMD -h 127.0.0.1 -uroot -D $DB_NAME -e 'SELECT 1' >/dev/null 2>&1; do
			>&2 echo 'database $DB_NAME is unavailable - waiting...'
			sleep 2
		done
	"
}
