#!/bin/bash

# The current database is saved before an import replaces it: the menu's Import and Replace
# project from DB, and the Web UI's restore.
# In subshells with Docker stubbed. SC2329: the stubs are called by the code under test.
# SC2030/SC2031: the subshells are meant.
# shellcheck disable=SC2329,SC2030,SC2031

unit_source "core/core_helpers.sh"
unit_source "core/utils/echo.sh"
unit_source "project/database/database_create_dump.sh"
unit_source "project/database/database_helpers.sh"
unit_source "menus/site_menu.sh"
unit_source "system/webui/webui_database.sh"

bbi_dir="$UNIT_TMP/before-import"

# bbi_run <command>...: the steps in order, then the exit code. BBI_RUNNING=0 stops the
# container, BBI_DUMP is the dump's exit code, BBI_YES=1 agrees to go on without a backup.
bbi_run() (
	DOMAIN_NAME="blog" DB_TYPE="MYSQL" DB_NAME="db" DOCKER_CONTAINER_DB="blog-mysql" PROJECT_TYPE="php"
	PROJECT_DATABASE_DIR="$bbi_dir" BACKUP_KEEP=2
	container_is_running() { [[ "${BBI_RUNNING:-1}" == 1 ]]; }
	instances_get() { echo "db"; }
	env_file_load() { :; }
	database_dump_stdout() {
		echo "STEP save" >&2
		echo "current data"
		return "${BBI_DUMP:-0}"
	}
	ask_yes_no() { [[ "${BBI_YES:-0}" == 1 ]]; }
	database_import() {
		echo "STEP import ${DB_IMPORT_FILE:-} $(cat "$bbi_dir/${DB_IMPORT_FILE:-prod.sql}")"
	}
	database_replace_project_from_db() { echo "STEP replace"; }
	docker_rebuild() { :; }
	docker_restart() { :; }
	"$@" 2>&1
	echo "STEP exit $?"
)
bbi_steps() { bbi_run "$@" | grep '^STEP' | sed 's/^STEP //' | tr '\n' ','; }
bbi_reset() {
	rm -rf "$bbi_dir"
	mkdir -p "$bbi_dir"
	for bbi_day in 01 02; do
		echo "backup $bbi_day" >"$bbi_dir/dump-db-2024-01-$bbi_day-000000.sql"
		touch -t "202401${bbi_day}0000" "$bbi_dir/dump-db-2024-01-$bbi_day-000000.sql"
	done
}

# --- Menu: Import ---
bbi_reset
echo "prod" >"$bbi_dir/prod.sql"
assert_eq "save,import prod.sql prod,exit 0," "$(bbi_steps site_database_import)" "menu import saves first"
assert_eq "1" "$(grep -l 'current data' "$bbi_dir"/dump-db-*.sql | wc -l | tr -d ' ')" "the saved database is in the dump folder"
assert_eq "2" "$(find "$bbi_dir" -name 'dump-db-*.sql' | wc -l | tr -d ' ')" "old backups are rotated after the import"

bbi_reset
assert_eq "save,import dump-db-2024-01-02-000000.sql backup 02,exit 0," "$(bbi_steps site_database_import)" \
	"with only backups, the newest from before is imported, not the one just made"

bbi_reset
assert_eq "save,exit 1," "$(BBI_DUMP=1 bbi_steps site_database_import)" "no backup: nothing is imported"
assert_eq "save,import dump-db-2024-01-02-000000.sql backup 02,exit 0," "$(BBI_DUMP=1 BBI_YES=1 bbi_steps site_database_import)" \
	"no backup, but the user goes on"
assert_eq "exit 1," "$(BBI_RUNNING=0 bbi_steps site_database_import)" "a stopped database: nothing is imported"

rm -f "$bbi_dir"/*.sql
assert_eq "exit 1," "$(bbi_steps site_database_import)" "no dump: no backup either"

# --- Menu: Replace project from DB ---
bbi_reset
echo "prod" >"$bbi_dir/prod.sql"
assert_eq "save,replace,import  prod,exit 0," "$(bbi_steps site_replace_project_from_db)" "replace saves before it changes the site"
assert_eq "save,exit 1," "$(BBI_DUMP=1 bbi_steps site_replace_project_from_db)" "replace stops without a backup"

# --- Web UI: restore ---
bbi_reset
assert_eq "save,import dump-db-2024-01-01-000000.sql backup 01,exit 0," "$(bbi_steps webui_db_import dump-db-2024-01-01-000000.sql)" \
	"restoring the oldest backup: it is not rotated away before the import"
bbi_reset
assert_eq "save,exit 1," "$(BBI_DUMP=1 bbi_steps webui_db_import dump-db-2024-01-01-000000.sql)" "Web UI: no backup, no restore"
assert_eq "import dump-db-2024-01-01-000000.sql backup 01,exit 0," "$(bbi_steps webui_db_import dump-db-2024-01-01-000000.sql 0)" "a snapshot restore saves its own copy"
assert_contains "$(BBI_DUMP=1 bbi_run webui_db_import dump-db-2024-01-01-000000.sql)" "--no-backup" "and says how to go on"

unset -f bbi_run bbi_steps bbi_reset
unset bbi_dir bbi_day
