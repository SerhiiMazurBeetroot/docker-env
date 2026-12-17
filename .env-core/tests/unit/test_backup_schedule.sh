#!/bin/bash

unit_source "core/core_helpers.sh"
unit_source "core/backup_schedule.sh"
unit_source "project/database/database_create_dump.sh"

# --- Settings: defaults, saved values, values that are refused ---

BACKUP_SCHEDULE_FILE="$UNIT_TMP/backup-schedule.json"
export BACKUP_SCHEDULE_FILE

assert_eq "true" "$(backup_schedule_get enabled)" "on by default when nothing is saved"
assert_eq "6" "$(backup_schedule_get everyHours)" "every 6 h by default"
assert_eq "8" "$(backup_schedule_get keep)" "keeps 8 by default"
assert_eq "every 6 h, keep 8" "$(backup_schedule_summary)" "summary with defaults"

assert_true "saves enabled=false" backup_schedule_set enabled false
assert_true "saves everyHours=12" backup_schedule_set everyHours 12
assert_true "saves keep=3" backup_schedule_set keep 3
assert_eq "false" "$(backup_schedule_get enabled)" "reads enabled back"
assert_eq "12" "$(backup_schedule_get everyHours)" "reads everyHours back"
assert_eq "3" "$(backup_schedule_get keep)" "reads keep back"
assert_eq "off" "$(backup_schedule_summary)" "summary when off"

assert_false "refuses an interval the menus do not offer" backup_schedule_set everyHours 5
assert_false "refuses keep 0" backup_schedule_set keep 0
assert_false "refuses keep over the maximum" backup_schedule_set keep 51
assert_false "refuses a word for keep" backup_schedule_set keep many
assert_false "refuses enabled=yes" backup_schedule_set enabled yes
assert_false "refuses an unknown key" backup_schedule_set colour blue
assert_eq "12" "$(backup_schedule_get everyHours)" "a refused value leaves the saved one"

printf '{"enabled": "yes", "everyHours": 7, "keep": 500}' >"$BACKUP_SCHEDULE_FILE"
assert_eq "true" "$(backup_schedule_get enabled)" "a hand-edited bad enabled falls back to the default"
assert_eq "6" "$(backup_schedule_get everyHours)" "a hand-edited bad interval falls back to the default"
assert_eq "8" "$(backup_schedule_get keep)" "a hand-edited bad keep falls back to the default"

printf 'not json' >"$BACKUP_SCHEDULE_FILE"
assert_eq "true" "$(backup_schedule_get enabled)" "a broken file reads as the defaults"
assert_true "a broken file is replaced on save" backup_schedule_set keep 4
assert_eq "4" "$(backup_schedule_get keep)" "value saved over a broken file"

# --- Scheduled rotation is separate from the other backups ---

sched_dir="$UNIT_TMP/scheduled"
mkdir -p "$sched_dir"
sched_stamp() {
	touch -t "$2" "$sched_dir/$1" 2>/dev/null || touch -d "${2:0:4}-${2:4:2}-${2:6:2} ${2:8:2}:${2:10:2}" "$sched_dir/$1"
}

for day in 01 02 03; do
	printf 'manual %s\n' "$day" >"$sched_dir/dump-db-2024-01-${day}-000000.sql"
	sched_stamp "dump-db-2024-01-${day}-000000.sql" "202401${day}0000"
done
for day in 04 05 06; do
	printf 'scheduled %s\n' "$day" >"$sched_dir/dump-db-2024-01-${day}-000000-scheduled.sql"
	sched_stamp "dump-db-2024-01-${day}-000000-scheduled.sql" "202401${day}0000"
done

database_backup_rotate "$sched_dir" "$DATABASE_SCHEDULED_GLOB" 2
assert_false "oldest scheduled copy removed" test -f "$sched_dir/dump-db-2024-01-04-000000-scheduled.sql"
assert_true "newest scheduled copy kept" test -f "$sched_dir/dump-db-2024-01-06-000000-scheduled.sql"
assert_true "second scheduled copy kept" test -f "$sched_dir/dump-db-2024-01-05-000000-scheduled.sql"
for day in 01 02 03; do
	assert_true "scheduled rotation keeps manual backup $day" test -f "$sched_dir/dump-db-2024-01-${day}-000000.sql"
done

BACKUP_KEEP=1
database_backup_rotate "$sched_dir"
assert_true "manual rotation keeps scheduled copies" test -f "$sched_dir/dump-db-2024-01-05-000000-scheduled.sql"
assert_true "manual rotation still keeps the newest manual backup" test -f "$sched_dir/dump-db-2024-01-03-000000.sql"
assert_false "manual rotation removes older manual backups" test -f "$sched_dir/dump-db-2024-01-02-000000.sql"
unset BACKUP_KEEP

assert_eq "$sched_dir/dump-db-2024-01-06-000000-scheduled.sql" \
	"$(database_backups_newest_first "$sched_dir" "$DATABASE_SCHEDULED_GLOB" | head -n 1)" \
	"newest scheduled copy found by time"

# --- Two dumps that differ only in their end date are the same ---

printf 'CREATE TABLE t;\nINSERT 1;\n-- Dump completed on 2024-01-01 10:00:00\n' >"$UNIT_TMP/a.sql"
printf 'CREATE TABLE t;\nINSERT 1;\n-- Dump completed on 2024-01-02 11:00:00\n' >"$UNIT_TMP/b.sql"
printf 'CREATE TABLE t;\nINSERT 2;\n-- Dump completed on 2024-01-02 11:00:00\n' >"$UNIT_TMP/c.sql"
assert_true "only the completion date differs: same" database_dumps_same "$UNIT_TMP/a.sql" "$UNIT_TMP/b.sql"
assert_false "different data: not the same" database_dumps_same "$UNIT_TMP/a.sql" "$UNIT_TMP/c.sql"

# --- database_scheduled_backup with a stand-in dump ---

PROJECT_DATABASE_DIR="$UNIT_TMP/site-db"
DB_NAME="blog"
mkdir -p "$PROJECT_DATABASE_DIR"
backup_schedule_set keep 2
dump_body="row 1"
# The real one runs mariadb-dump in the container.
database_create_dump() {
	printf '%s\n-- Dump completed on %s\n' "$dump_body" "$TIMESTAMP" >"$PROJECT_DATABASE_DIR/$DUMP_FILE"
}

out=$(database_scheduled_backup)
assert_true "first run saves a copy" test "$(printf '%s' "$out" | grep -c 'SCHEDULED_BACKUP:saved dump-blog-.*-scheduled.sql')" -eq 1
first=$(database_backups_newest_first "$PROJECT_DATABASE_DIR" "$DATABASE_SCHEDULED_GLOB" | head -n 1)
touch -t 202401010000 "$first" 2>/dev/null || touch -d "2024-01-01 00:00" "$first"
sleep 1

out=$(database_scheduled_backup)
assert_true "same data: reported unchanged" test "$(printf '%s' "$out" | grep -c "SCHEDULED_BACKUP:unchanged $(basename "$first")")" -eq 1
assert_eq "1" "$(database_backups_newest_first "$PROJECT_DATABASE_DIR" "$DATABASE_SCHEDULED_GLOB" | grep -c .)" "unchanged: no second file"
assert_true "unchanged: the copy's time moves to now" test "$(file_mtime "$first")" -gt 1704067200

dump_body="row 2"
sleep 1
out=$(database_scheduled_backup)
assert_true "changed data: a new copy" test "$(printf '%s' "$out" | grep -c 'SCHEDULED_BACKUP:saved')" -eq 1
assert_eq "2" "$(database_backups_newest_first "$PROJECT_DATABASE_DIR" "$DATABASE_SCHEDULED_GLOB" | grep -c .)" "two scheduled copies"

dump_body="row 3"
sleep 1
database_scheduled_backup >/dev/null
assert_eq "2" "$(database_backups_newest_first "$PROJECT_DATABASE_DIR" "$DATABASE_SCHEDULED_GLOB" | grep -c .)" "keep=2 removes the oldest scheduled copy"
assert_false "the first copy is the one removed" test -f "$first"

unset -f database_create_dump sched_stamp
unset BACKUP_SCHEDULE_FILE PROJECT_DATABASE_DIR DB_NAME dump_body out first sched_dir
