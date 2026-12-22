#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

database_replace_project_from_db() {
	if [[ -d "$PROJECT_DATABASE_DIR" ]]; then
		EMPTY_LINE
		ECHO_YELLOW "Replace project from DB..."

		DOMAIN_FULL=$(instances_get domain_full)

		PREV_INSTANCES=$(instances_line)

		# The dump to read: the newest one put into the folder, never docker-env's own
		# backups. Importing a backup here would replace the site with older data.
		get_db_file imported
		if [[ -z "$DB_FILE" ]]; then
			ECHO_ERROR "No dump to read in $PROJECT_DATABASE_DIR"
			ECHO_TEXT "Put the project's *.sql dump there. docker-env's own backups (dump-<db>-<date>.sql) are not used."
			return 1
		fi

		# DB_NAME from the dump's header. Without one, the site keeps its current name:
		# a database is never named after the dump file.
		NEW_DB_NAME=$(database_dump_db_name "$PROJECT_DATABASE_DIR/$DB_FILE")
		if [[ -z "$NEW_DB_NAME" ]]; then
			NEW_DB_NAME=$(instances_get db_name 2>/dev/null || true)
			if [[ -z "$NEW_DB_NAME" ]]; then
				ECHO_ERROR "No database name in $DB_FILE and none set for the site"
				return 1
			fi
			ECHO_YELLOW "No database name in $DB_FILE, keeping '$NEW_DB_NAME'"
		fi

		# TABLE_PREFIX
		NEW_TABLE_PREFIX=$(grep 'CREATE TABLE' "$PROJECT_DATABASE_DIR/$DB_FILE" | grep -o '[`][A-Za-z0-9_]\+[_comments]\+[`]' | awk '/'_comments'/{print}' | head -n 1 | sed 's/comments//g' | tr -d \`)

		# Replace the site row in instances.json
		instances_set_field db_name "$NEW_DB_NAME"

		# Replace .env
		sed_inplace "s|^MYSQL_DATABASE=.*$|MYSQL_DATABASE='$NEW_DB_NAME'|" "$PROJECT_DOCKER_DIR/.env"
		sed_inplace "s|^TABLE_PREFIX=.*$|TABLE_PREFIX='$NEW_TABLE_PREFIX'|" "$PROJECT_DOCKER_DIR/.env"

		ECHO_KEY_VALUE "PREV_INSTANCES:" "$PREV_INSTANCES"
		ECHO_KEY_VALUE "NEW_INSTANCES:" "$(instances_line)"
	else
		ECHO_ERROR "DB DIR doesn't exists"
		return 1
	fi
}
