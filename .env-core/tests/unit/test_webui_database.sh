#!/bin/bash

unit_source "system/webui/webui_database.sh"

assert_true "plain dump name is accepted" webui_db_file_is_safe "dump-blog-2026-12-01-101500.sql"
assert_true "upload with dots and dashes is accepted" webui_db_file_is_safe "prod.blog_v2-final.sql"
assert_false "empty name is refused" webui_db_file_is_safe ""
assert_false "path in the name is refused" webui_db_file_is_safe "../blog.sql"
assert_false "nested path is refused" webui_db_file_is_safe "sub/blog.sql"
assert_false "hidden file is refused" webui_db_file_is_safe ".upload-abc.sql"
assert_false "other extension is refused" webui_db_file_is_safe "blog.sql.gz"
assert_false "space in the name is refused" webui_db_file_is_safe "my dump.sql"

DOMAIN_NAME=blog
DB_TYPE=0
DOCKER_CONTAINER_DB=""
assert_false "site without a database is refused" webui_db_require
DB_TYPE=MYSQL
DOCKER_CONTAINER_DB=blog-mysql
assert_true "site with a database passes" webui_db_require

PROJECT_TYPE=nextjs
assert_false "search-replace refuses an empty search" webui_db_replace "" "x"
assert_false "search-replace refuses types without a database" webui_db_replace "a" "b"

unset DOMAIN_NAME DB_TYPE DOCKER_CONTAINER_DB PROJECT_TYPE
