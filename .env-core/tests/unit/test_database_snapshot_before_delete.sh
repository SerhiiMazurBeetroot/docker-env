#!/bin/bash

# Deleting a stopped site starts its database and saves it first. The wait before the save
# fits the site's database: MySQL or PostgreSQL (Directus).
# SC2329: the stubs are called by the code under test. SC2030/SC2031: the subshells are meant.
# shellcheck disable=SC2329,SC2030,SC2031

unit_source "core/core_helpers.sh"
unit_source "core/utils/echo.sh"
unit_source "project/database/database_create_dump.sh"
unit_source "project/database/database_helpers.sh"

# sbd_run <db type>: the steps in order, then the exit code.
sbd_run() (
	DOMAIN_NAME="blog" DB_TYPE="$1" DB_NAME="db" DOCKER_CONTAINER_DB="blog-db"
	PROJECT_DOCKER_DIR="$UNIT_TMP/snapshot" PROJECT_DATABASE_DIR="$UNIT_TMP/snapshot/db" DIR_DATA="$UNIT_TMP/snapshot/data"
	mkdir -p "$PROJECT_DATABASE_DIR"
	touch "$PROJECT_DOCKER_DIR/docker-compose.yml"
	instances_get() { echo "db"; }
	container_is_running() { return 1; }
	docker_compose_runner() { echo "STEP compose $1"; }
	wait_for_docker_container() { :; }
	database_wait_mysql_ready() { echo "STEP wait mysql"; }
	docker() { [[ "$*" == *pg_isready* ]] && echo "STEP wait postgres" >&3; }
	sleep() { :; }
	database_create_dump() {
		echo "STEP save"
		echo data >"$PROJECT_DATABASE_DIR/$DUMP_FILE"
	}
	exec 3>&1
	database_snapshot_before_delete 2>&1
	echo "STEP exit $?"
)
sbd_steps() { sbd_run "$1" | grep '^STEP' | sed 's/^STEP //' | tr '\n' ','; }

assert_eq "compose up -d,wait postgres,save,exit 0," "$(sbd_steps POSTGRES)" "a stopped PostgreSQL site is started, awaited and saved"
assert_eq "compose up -d,wait mysql,save,exit 0," "$(sbd_steps MYSQL)" "a stopped MySQL site is started, awaited and saved"

unset -f sbd_run sbd_steps
