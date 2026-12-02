#!/bin/bash

unit_source "project/database/database_create_dump.sh"

rotate_dir="$UNIT_TMP/backups"
mkdir -p "$rotate_dir"

# Set a file's modified time (BSD touch -t, GNU touch -d fallback).
rotate_stamp() {
	touch -t "$2" "$rotate_dir/$1" 2>/dev/null || touch -d "${2:0:4}-${2:4:2}-${2:6:2} ${2:8:2}:${2:10:2}" "$rotate_dir/$1"
}

# Three automatic backups.
printf 'old\n' >"$rotate_dir/dump-db-2024-01-01-000000.sql"
printf 'mid\n' >"$rotate_dir/dump-db-2024-02-01-000000.sql"
printf 'new\n' >"$rotate_dir/dump-db-2024-03-01-000000.sql"
rotate_stamp dump-db-2024-01-01-000000.sql 202401010000
rotate_stamp dump-db-2024-02-01-000000.sql 202402010000
rotate_stamp dump-db-2024-03-01-000000.sql 202403010000

# Files the user put there. They are older than every backup, so a rotation that
# counted them would remove them first.
for name in db.sql prod-upload.sql dump-db.sql dump-db-latest.sql notes.txt; do
	printf 'keep\n' >"$rotate_dir/$name"
	rotate_stamp "$name" 202301010000
done

BACKUP_KEEP=2
database_backup_rotate "$rotate_dir"

assert_false "oldest backup removed" test -f "$rotate_dir/dump-db-2024-01-01-000000.sql"
assert_true "newest backup kept" test -f "$rotate_dir/dump-db-2024-03-01-000000.sql"
assert_true "second newest backup kept" test -f "$rotate_dir/dump-db-2024-02-01-000000.sql"
assert_true "terminal export with its own name is kept" test -f "$rotate_dir/db.sql"
assert_true "uploaded dump is kept" test -f "$rotate_dir/prod-upload.sql"
assert_true "dump name without a timestamp is kept" test -f "$rotate_dir/dump-db.sql"
assert_true "dump name with other text is kept" test -f "$rotate_dir/dump-db-latest.sql"
assert_true "non-sql file is kept" test -f "$rotate_dir/notes.txt"

# BACKUP_KEEP=0 still keeps the backup that was just written.
BACKUP_KEEP=0
database_backup_rotate "$rotate_dir"
assert_true "BACKUP_KEEP=0 keeps the newest backup" test -f "$rotate_dir/dump-db-2024-03-01-000000.sql"
assert_false "BACKUP_KEEP=0 removes older backups" test -f "$rotate_dir/dump-db-2024-02-01-000000.sql"
assert_true "BACKUP_KEEP=0 never touches other files" test -f "$rotate_dir/db.sql"

unset BACKUP_KEEP rotate_dir
unset -f rotate_stamp
