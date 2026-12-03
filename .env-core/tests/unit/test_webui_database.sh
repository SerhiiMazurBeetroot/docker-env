#!/bin/bash

unit_source "system/webui/webui_database.sh"

assert_true "plain dump name is accepted" webui_db_file_is_safe "dump-blog-2026-12-01-101500.sql"
assert_true "upload with dots and dashes is accepted" webui_db_file_is_safe "prod.blog_v2-final.sql"
assert_false "empty name is refused" webui_db_file_is_safe ""
assert_false "path in the name is refused" webui_db_file_is_safe "../blog.sql"
assert_false "nested path is refused" webui_db_file_is_safe "sub/blog.sql"
assert_false "hidden file is refused" webui_db_file_is_safe ".upload-abc.sql"
assert_true "gzip-compressed dump is accepted" webui_db_file_is_safe "blog.sql.gz"
assert_false "plain .gz is refused" webui_db_file_is_safe "blog.gz"
assert_false "tar.gz is refused" webui_db_file_is_safe "blog.tar.gz"
assert_false "double .gz is refused" webui_db_file_is_safe "blog.sql.gz.gz"
assert_false "dots in a row are refused" webui_db_file_is_safe "a..b.sql.gz"
assert_false "space in the name is refused" webui_db_file_is_safe "my dump.sql"
assert_true "PostgreSQL .dump is accepted" webui_db_file_is_safe "stage-wf_dev-2026-01-14.dump"
assert_false "compressed .dump is refused" webui_db_file_is_safe "stage.dump.gz"

DOMAIN_NAME=blog
DB_TYPE=0
DOCKER_CONTAINER_DB=""
assert_false "site without a database is refused" webui_db_require
DB_TYPE=MYSQL
DOCKER_CONTAINER_DB=blog-mysql
assert_true "site with a database passes" webui_db_require

# A .dump is for PostgreSQL only; refused before anything touches the database.
container_is_running() { return 0; }
PROJECT_DATABASE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/db-dump.XXXXXX")"
printf 'PGDMP' >"$PROJECT_DATABASE_DIR/stage.dump"
assert_false "a .dump is refused for MySQL" webui_db_import stage.dump
assert_true "the MySQL refusal names the reason" bash -c "$(declare -f webui_db_import webui_db_file_is_safe webui_db_require webui_db_require_running container_is_running ECHO_ERROR ECHO_YELLOW 2>/dev/null); DB_TYPE=MYSQL DOCKER_CONTAINER_DB=x PROJECT_DATABASE_DIR='$PROJECT_DATABASE_DIR' webui_db_import stage.dump 2>&1 | grep -q 'only be restored into a PostgreSQL'"
rm -rf "$PROJECT_DATABASE_DIR"
unset -f container_is_running
unset PROJECT_DATABASE_DIR

PROJECT_TYPE=nextjs
assert_false "search-replace refuses an empty search" webui_db_replace "" "x"
assert_false "search-replace refuses types without a database" webui_db_replace "a" "b"

# Unpacking before a restore
PROJECT_DATABASE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/db-unpack.XXXXXX")"
printf 'CREATE TABLE t (a int);\n' >"$PROJECT_DATABASE_DIR/plain.sql"
printf 'CREATE TABLE z (b int);\n' | gzip -c >"$PROJECT_DATABASE_DIR/zipped.sql.gz"
printf 'not really gzip\n' >"$PROJECT_DATABASE_DIR/fake.sql.gz"

webui_db_unpack_dump plain.sql
assert_eq "plain.sql" "$WEBUI_DB_RESTORE_FILE" "a .sql is restored as it is"
assert_false "nothing is unpacked for a .sql" test -d "$PROJECT_DATABASE_DIR/$WEBUI_DB_UNPACK_DIR"

webui_db_unpack_dump zipped.sql.gz >/dev/null
assert_eq "$WEBUI_DB_UNPACK_DIR/zipped.sql" "$WEBUI_DB_RESTORE_FILE" "a .sql.gz is unpacked next to the dumps"
assert_true "the unpacked file has the dump inside" grep -q 'CREATE TABLE z' "$PROJECT_DATABASE_DIR/$WEBUI_DB_RESTORE_FILE"
assert_true "the .sql.gz itself is kept" test -f "$PROJECT_DATABASE_DIR/zipped.sql.gz"
rm -rf "${PROJECT_DATABASE_DIR:?}/$WEBUI_DB_UNPACK_DIR"

assert_false "a fake .sql.gz is refused" webui_db_unpack_dump fake.sql.gz
assert_eq "" "$WEBUI_DB_RESTORE_FILE" "nothing to restore after a refused file"
assert_false "a refused file leaves no unpack folder" test -d "$PROJECT_DATABASE_DIR/$WEBUI_DB_UNPACK_DIR"

rm -rf "$PROJECT_DATABASE_DIR"
unset PROJECT_DATABASE_DIR WEBUI_DB_RESTORE_FILE

unset DOMAIN_NAME DB_TYPE DOCKER_CONTAINER_DB PROJECT_TYPE
