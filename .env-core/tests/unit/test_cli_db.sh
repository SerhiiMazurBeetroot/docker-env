#!/bin/bash

# docker-env db import | export | snapshot (sh/core/cli_db.sh).
# In subshells where Docker and the site are stubbed: the stubs must not reach other tests.
# SC2329: the stubs are called by the code under test. SC2030/SC2031: the subshells are meant.
# shellcheck disable=SC2329,SC2030,SC2031

unit_source "core/core_helpers.sh"
unit_source "core/core_loader.sh"
unit_source "core/cli.sh"
unit_source "core/cli_site.sh"
unit_source "core/cli_db.sh"
unit_source "project/database/database_create_dump.sh"
unit_source "system/webui/webui_database.sh"

clid_dir="$UNIT_TMP/cli db"
clid_dumps="$clid_dir/wp-database"
mkdir -p "$clid_dumps" "$clid_dir/work" "$clid_dir/modules"
echo ":" >"$clid_dir/modules/module.sh"
echo "here" >"$clid_dir/work/my dump.sql"
echo "saved" >"$clid_dumps/dump-db-1.sql"
echo "zipped" | gzip -c >"$clid_dir/work/z.sql.gz"
echo "not gzip" >"$clid_dir/work/bad.sql.gz"
echo "PGDMP" >"$clid_dir/work/a.dump"
: >"$clid_dir/work/empty.sql"

# clid_run <db args>...: what reached the database, then the exit code. CLID_TYPE is the
# database type, CLID_BACKUP and CLID_DUMP the exit codes of the backup and of the dump.
clid_run() (
	cd "$clid_dir/work" || exit 1
	cli_site_select() {
		DOMAIN_NAME="blog"
		DB_TYPE="${CLID_TYPE:-MYSQL}"
		DB_NAME="db"
		DOCKER_CONTAINER_DB="blog-mysql"
		PROJECT_DATABASE_DIR="$clid_dumps"
	}
	container_is_running() { [[ "${CLID_RUNNING:-1}" == 1 ]]; }
	# The real loader, on a small folder: it must not change the variables of its caller.
	load_system_modules() { source_files_in "$clid_dir/modules"; }
	instances_get() { echo "db"; }
	database_wait_mysql_ready() { :; }
	env_file_load() { DB_USER="me"; }
	get_mysql_cmd() { MYSQL_DUMP_CMD="mysqldump"; }
	docker() {
		[[ "$*" == *pg_isready* ]] && return 0
		echo "data ${*: -1}"
		return "${CLID_DUMP:-0}"
	}
	webui_db_backup() {
		DUMP_FILE="dump-db-2.sql"
		echo "backup" >&3
		# The oldest saved copy is rotated away, as with five of them.
		rm -f "$clid_dumps/dump-db-old.sql"
		return "${CLID_BACKUP:-0}"
	}
	database_import() {
		echo "import $(cat "$PROJECT_DATABASE_DIR/$DB_IMPORT_FILE")" >&3
		return "${CLID_IMPORT:-0}"
	}
	cli_dispatch db "$@" 3>&1 >/dev/null 2>&1 </dev/null
	echo "exit $?"
)
clid_nl=$'\n'

# --- Import ---
assert_eq "backup${clid_nl}import here${clid_nl}exit 0" "$(clid_run import "my dump.sql")" "a file from here; the database is saved first"
assert_eq "backup${clid_nl}import saved${clid_nl}exit 0" "$(clid_run import dump-db-1.sql)" "a name from the dump folder"
assert_eq "backup${clid_nl}import zipped${clid_nl}exit 0" "$(clid_run import z.sql.gz)" "gzip is unpacked"
echo "old" >"$clid_dumps/dump-db-old.sql"
assert_eq "backup${clid_nl}import old${clid_nl}exit 0" "$(clid_run import dump-db-old.sql)" "a copy the backup rotates away is still imported"
assert_eq "import here${clid_nl}exit 0" "$(clid_run import --no-backup "my dump.sql")" "--no-backup"
assert_eq "backup${clid_nl}exit 1" "$(CLID_BACKUP=1 clid_run import "my dump.sql")" "no backup, no import"
assert_eq "backup${clid_nl}import here${clid_nl}exit 1" "$(CLID_IMPORT=1 clid_run import "my dump.sql")" "a failed import is a failure"
assert_eq "backup${clid_nl}import PGDMP${clid_nl}exit 0" "$(CLID_TYPE=POSTGRES clid_run import a.dump)" ".dump in PostgreSQL"
for clid_bad in a.dump bad.sql.gz empty.sql missing.sql ../wp-database "" --force; do
	assert_eq "exit 1" "$(clid_run import "$clid_bad")" "import refused before anything runs: '${clid_bad}'"
done
assert_eq "exit 1" "$(clid_run import my dump.sql)" "a name with a space without quotes"
assert_eq "exit 1" "$(CLID_RUNNING=0 clid_run import "my dump.sql")" "a stopped site"
assert_eq "exit 1" "$(CLID_TYPE=0 clid_run import "my dump.sql")" "a site without a database"
assert_false "the unpacked copy is removed" test -e "$clid_dumps/$WEBUI_DB_UNPACK_DIR"
assert_eq "here" "$(cat "$clid_dir/work/my dump.sql")" "the user's file stays as it was"

# --- Export ---
clid_out="$clid_dir/work/out"
assert_eq "exit 0" "$(clid_run export out.sql)" "export to a file"
assert_contains "$(cat "$clid_out.sql")" "mysqldump" "the dump is in it"
echo "mine" >"$clid_out.sql"
assert_eq "exit 1" "$(clid_run export out.sql)" "an existing file is not replaced"
assert_eq "exit 1" "$(CLID_DUMP=1 clid_run export out.sql --force)" "a failed dump"
assert_eq "mine" "$(cat "$clid_out.sql")" "a failed export keeps the old file"
assert_eq "exit 0" "$(clid_run export out.sql --force)" "--force replaces it"
assert_contains "$(cat "$clid_out.sql")" "mysqldump" "replaced"
assert_eq "exit 0" "$(clid_run export out.sql.gz)" "export with gzip"
assert_contains "$(gzip -dc "$clid_out.sql.gz")" "mysqldump" "the gzip file unpacks"
assert_eq "exit 1" "$(CLID_DUMP=1 clid_run export out2.sql.gz)" "a failed dump into gzip is a failure"
assert_eq "exit 0" "$(CLID_TYPE=POSTGRES clid_run export out.dump)" ".dump for PostgreSQL"
assert_eq "data c" "$(cat "$clid_out.dump")" "PostgreSQL .dump is the custom format"
CLID_TYPE=POSTGRES clid_run export pg.sql >/dev/null
assert_eq "data p" "$(cat "$clid_dir/work/pg.sql")" "PostgreSQL .sql is SQL text"
assert_eq "exit 1" "$(clid_run export out.zip)" "another file type"
assert_eq "exit 1" "$(clid_run export nowhere/out.sql)" "a folder that does not exist"
assert_eq "exit 0" "$(clid_run export)" "without a name"
assert_eq "1" "$(find "$clid_dir/work" -name 'blog-20*.sql' | wc -l | tr -d ' ')" "a dated file in this folder"
assert_eq "" "$(find "$clid_dir" -name '*.partial.*')" "no partial files are left"

# --- Snapshot ---
assert_eq "backup${clid_nl}exit 0" "$(clid_run snapshot)" "snapshot"
assert_eq "exit 1" "$(clid_run snapshot name)" "snapshot takes no arguments"
assert_eq "exit 1" "$(clid_run)" "db alone shows the usage"

unset -f clid_run
unset clid_dir clid_dumps clid_out clid_bad clid_nl
