#!/bin/bash

unit_source "core/core_helpers.sh"
unit_source "project/database/database_helpers.sh"

PROJECT_DATABASE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/db-fix.XXXXXX")"

printf '%s\n' 'CREATE TABLE t (a text) COLLATE=utf8mb4_0900_ai_ci;' >"$PROJECT_DATABASE_DIR/mysql8.sql"
printf '%s\n' 'CREATE TABLE t (a text) COLLATE=utf8mb4_unicode_ci;' >"$PROJECT_DATABASE_DIR/plain.sql"
touch -t 202601011200 "$PROJECT_DATABASE_DIR/mysql8.sql" "$PROJECT_DATABASE_DIR/plain.sql"
db_fix_before=$(ls -l "$PROJECT_DATABASE_DIR/mysql8.sql" | awk '{print $6, $7, $8}')

DB_FILE=mysql8.sql
db_file_find_and_replace
assert_true "MySQL 8 collation is rewritten" grep -q 'utf8mb4_unicode_520_ci' "$PROJECT_DATABASE_DIR/mysql8.sql"
assert_false "old collation is gone" grep -q 'utf8mb4_0900_ai_ci' "$PROJECT_DATABASE_DIR/mysql8.sql"
assert_eq "$db_fix_before" "$(ls -l "$PROJECT_DATABASE_DIR/mysql8.sql" | awk '{print $6, $7, $8}')" "rewritten file keeps its modified time"

db_fix_plain=$(ls -l "$PROJECT_DATABASE_DIR/plain.sql" | awk '{print $6, $7, $8}')
DB_FILE=plain.sql
db_file_find_and_replace
assert_eq "$db_fix_plain" "$(ls -l "$PROJECT_DATABASE_DIR/plain.sql" | awk '{print $6, $7, $8}')" "file without the collation keeps its modified time"
assert_true "its content is unchanged" grep -q 'utf8mb4_unicode_ci;' "$PROJECT_DATABASE_DIR/plain.sql"

DB_FILE=missing.sql
assert_true "missing file is ignored" db_file_find_and_replace

rm -rf "$PROJECT_DATABASE_DIR"
unset PROJECT_DATABASE_DIR DB_FILE db_fix_before db_fix_plain
