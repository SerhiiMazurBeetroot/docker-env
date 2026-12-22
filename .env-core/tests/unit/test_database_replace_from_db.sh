#!/bin/bash

unit_source "core/core_helpers.sh"
unit_source "project/database/database_create_dump.sh"
unit_source "project/database/database_helpers.sh"
unit_source "project/database/database_replace_project_from_db.sh"

rdb_dir="$UNIT_TMP/replace-db"
mkdir -p "$rdb_dir"

# --- Database name from the dump's header ---

printf '%s\n' \
	'-- MariaDB dump 10.19-11.4.4-MariaDB, for debian-linux-gnu (aarch64)' \
	'--' \
	'-- Host: 127.0.0.1    Database: db' \
	'-- ------------------------------------------------------' \
	'-- Server version	11.4.4-MariaDB-ubu2404' >"$rdb_dir/mariadb.sql"
assert_eq "db" "$(database_dump_db_name "$rdb_dir/mariadb.sql")" "MariaDB header without backticks"

printf '%s\n' \
	'-- MySQL dump 10.13  Distrib 5.7.44, for Linux (x86_64)' \
	'--' \
	'-- Host: localhost    Database: `wp_prod`' >"$rdb_dir/old.sql"
assert_eq "wp_prod" "$(database_dump_db_name "$rdb_dir/old.sql")" "old header with backticks"

printf '%s\n' \
	'-- phpMyAdmin SQL Dump' \
	'-- Host: localhost:3306' \
	'-- Database: `shop-live.v2`' >"$rdb_dir/pma.sql"
assert_eq "shop-live.v2" "$(database_dump_db_name "$rdb_dir/pma.sql")" "phpMyAdmin header, name with - and ."

printf '%s\n' \
	'-- phpMyAdmin SQL Dump' \
	'-- Хост: 127.0.0.1:3306' \
	'-- Версия сервера: 8.0.30' \
	'-- База данных: `site_ru`' >"$rdb_dir/cyrillic.sql"
assert_eq "site_ru" "$(database_dump_db_name "$rdb_dir/cyrillic.sql")" "Cyrillic header"

printf '%s\n' \
	'DROP TABLE IF EXISTS `wp_options`;' \
	'CREATE TABLE `wp_comments` (`id` int);' >"$rdb_dir/noheader.sql"
assert_eq "" "$(database_dump_db_name "$rdb_dir/noheader.sql")" "no header: no name"

printf '%s\r\n' '-- Host: localhost    Database: crlf_db' >"$rdb_dir/crlf.sql"
assert_eq "crlf_db" "$(database_dump_db_name "$rdb_dir/crlf.sql")" "Windows line endings"

printf '%s\n' '-- Host: localhost    Database: ' >"$rdb_dir/all.sql"
assert_eq "" "$(database_dump_db_name "$rdb_dir/all.sql")" "empty Database: (all databases) gives no name"

printf '%s\n' "-- Host: localhost    Database: \`a'b|c\`" >"$rdb_dir/unsafe.sql"
assert_eq "" "$(database_dump_db_name "$rdb_dir/unsafe.sql")" "name with quote or | is refused"

assert_eq "" "$(database_dump_db_name "$rdb_dir/missing.sql")" "missing file: no name"

# --- Which dump is read: never docker-env's own backups when an imported one is there ---

rdb_pick="$rdb_dir/pick"
mkdir -p "$rdb_pick"
PROJECT_DATABASE_DIR="$rdb_pick"

printf 'prod\n' >"$rdb_pick/production.sql"
printf 'backup\n' >"$rdb_pick/dump-db-2026-12-17-192524.sql"
printf 'scheduled\n' >"$rdb_pick/dump-db-2026-12-17-193000-scheduled.sql"
touch -t 202612100000 "$rdb_pick/production.sql"
touch -t 202612170000 "$rdb_pick/dump-db-2026-12-17-192524.sql"
touch -t 202612170100 "$rdb_pick/dump-db-2026-12-17-193000-scheduled.sql"

assert_true "Stop / Back up now file is a backup" db_file_is_backup "dump-db-2026-12-17-192524.sql"
assert_true "scheduled file is a backup" db_file_is_backup "$rdb_pick/dump-db-2026-12-17-193000-scheduled.sql"
assert_false "production dump is not a backup" db_file_is_backup "production.sql"
assert_false "dump named by hand is not a backup" db_file_is_backup "dump-db.sql"

get_db_file >/dev/null
assert_eq "production.sql" "$DB_FILE" "imported dump wins over newer backups"
get_db_file imported >/dev/null
assert_eq "production.sql" "$DB_FILE" "imported mode: the imported dump"

printf 'prod2\n' >"$rdb_pick/production-new.sql"
touch -t 202612150000 "$rdb_pick/production-new.sql"
get_db_file >/dev/null
assert_eq "production-new.sql" "$DB_FILE" "newest of two imported dumps"

rm -f "$rdb_pick/production.sql" "$rdb_pick/production-new.sql"
get_db_file >/dev/null
assert_eq "dump-db-2026-12-17-193000-scheduled.sql" "$DB_FILE" "only backups: Import takes the newest"
get_db_file imported >/dev/null
assert_eq "" "$DB_FILE" "only backups: imported mode finds nothing"

# --- Replace project from DB: never names the database after the dump file ---

# Run in a subshell: the instances_* stubs must not reach later tests.
rdb_site="$rdb_dir/site"
mkdir -p "$rdb_site/db" "$rdb_site/docker"
rdb_replace() {
	(
		PROJECT_DATABASE_DIR="$rdb_site/db"
		PROJECT_DOCKER_DIR="$rdb_site/docker"
		instances_get() { [[ "$1" == "db_name" ]] && printf 'current_db'; }
		instances_line() { printf 'row'; }
		instances_set_field() { printf '%s' "$2" >"$rdb_site/db_name"; }
		database_replace_project_from_db >/dev/null 2>&1
	)
}
rdb_env() {
	printf '%s\n' "MYSQL_DATABASE='current_db'" "TABLE_PREFIX='wp_'" >"$rdb_site/docker/.env"
	rm -f "$rdb_site/db_name" "$rdb_site/db/"*.sql
}

rdb_env
printf '%s\n' '-- Host: 127.0.0.1    Database: db' 'CREATE TABLE `wp_comments` (`id` int);' \
	>"$rdb_site/db/dump-db-2026-12-17-192524-scheduled.sql"
printf '%s\n' '-- Host: 127.0.0.1    Database: prod_db' 'CREATE TABLE `wp_comments` (`id` int);' \
	>"$rdb_site/db/prod.sql"
touch -t 202612010000 "$rdb_site/db/prod.sql"
rdb_replace
assert_eq "prod_db" "$(cat "$rdb_site/db_name" 2>/dev/null)" "name read from the imported dump, not the newer backup"
assert_true ".env gets the header name" grep -q "^MYSQL_DATABASE='prod_db'$" "$rdb_site/docker/.env"

rdb_env
printf '%s\n' 'CREATE TABLE `wp_comments` (`id` int);' >"$rdb_site/db/no-header.sql"
rdb_replace
assert_eq "current_db" "$(cat "$rdb_site/db_name" 2>/dev/null)" "no header: keeps the current name"
assert_true ".env keeps the current name" grep -q "^MYSQL_DATABASE='current_db'$" "$rdb_site/docker/.env"

rdb_env
printf '%s\n' '-- Host: 127.0.0.1    Database: db' >"$rdb_site/db/dump-db-2026-12-17-192524-scheduled.sql"
assert_false "only backups: refuses" rdb_replace
assert_false "only backups: nothing renamed" test -f "$rdb_site/db_name"
assert_true "only backups: .env untouched" grep -q "^MYSQL_DATABASE='current_db'$" "$rdb_site/docker/.env"

unset -f rdb_replace rdb_env
unset rdb_dir rdb_pick rdb_site PROJECT_DATABASE_DIR DB_FILE
