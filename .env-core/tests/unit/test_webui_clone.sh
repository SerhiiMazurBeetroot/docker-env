#!/bin/bash

# SC2329: the catalog stub is called by the code under test.
# shellcheck disable=SC2329

unit_source "project/instances/instances.sh"
unit_source "project/setup/env_file.sh"
unit_source "project/database/database_helpers.sh"
unit_source "project/setup/versions/catalog.sh"
unit_source "system/webui/webui_versions.sh"
unit_source "system/webui/webui_clone.sh"

assert_eq "wp-content" "$(webui_clone_paths wordpress)" "WordPress copies wp-content"
assert_eq "." "$(webui_clone_paths nextjs)" "Next.js copies the project"
assert_eq "" "$(webui_clone_paths elasticsearch)" "Elasticsearch can not be cloned"

# --- copy: exact replacement, generated folders left out, new site's settings kept ---
cl="$UNIT_TMP/clone"
mkdir -p "$cl/src/src/app" "$cl/src/node_modules/x" "$cl/src/docker" "$cl/src/.next" "$cl/dst/docker" "$cl/dst/src/app"
printf 'source page\n' >"$cl/src/src/app/page.js"
printf '{"name":"blog"}\n' >"$cl/src/package.json"
printf 'source compose\n' >"$cl/src/docker/docker-compose.yml"
printf 'x\n' >"$cl/src/node_modules/x/index.js"
printf 'new compose\n' >"$cl/dst/docker/docker-compose.yml"
printf 'starter page\n' >"$cl/dst/src/app/page.js"
printf 'starter\n' >"$cl/dst/AGENTS.md"

assert_true "copy works" webui_clone_copy "$cl/src" "$cl/dst" nextjs
assert_eq "source page" "$(cat "$cl/dst/src/app/page.js")" "source files replace the starter's"
assert_false "starter-only files are removed" test -e "$cl/dst/AGENTS.md"
assert_eq "new compose" "$(cat "$cl/dst/docker/docker-compose.yml")" "the new site's docker settings are kept"
assert_false "node_modules is not copied" test -e "$cl/dst/node_modules"
assert_false ".next is not copied" test -e "$cl/dst/.next"

mkdir -p "$cl/bsrc" "$cl/bdst"
printf 'WP_HOME=https://dev.old.local\n' >"$cl/bsrc/.env"
printf 'theme\n' >"$cl/bsrc/style.css"
printf 'WP_HOME=https://dev.new.local\n' >"$cl/bdst/.env"
webui_clone_copy "$cl/bsrc" "$cl/bdst" bedrock
assert_eq "WP_HOME=https://dev.new.local" "$(cat "$cl/bdst/.env")" "Bedrock keeps the new site's app/.env"
assert_eq "theme" "$(cat "$cl/bdst/style.css")" "Bedrock app files copied"

# --- versions for the create step ---
cl_saved_instances="$FILE_INSTANCES"
export FILE_INSTANCES="$cl/instances.json"
printf '%s\n' '{"sites":[{"domain_name":"blog","versions":{"PHP_VERSION":"8.1","WP_VERSION":"7.0.4"}}]}' >"$FILE_INSTANCES"
version_catalog_has() { [[ "$1:$2" == "wordpress:7.0.4" || "$1:$2" == "php:8.3" ]]; }
DOMAIN_NAME=blog
cl_out=$(webui_clone_version_options "$cl/none.env" 2>"$cl/warn")
assert_eq "WP_VERSION=7.0.4" "$cl_out" "offered versions are kept"
assert_true "a version no longer offered is reported" grep -q "PHP 8.1 is no longer offered" "$cl/warn"

# --- table prefix for the create step ---
# A dump with the tables of one WordPress site per given prefix.
cl_dump() {
	local p t
	for p in "$@"; do
		for t in commentmeta options posts users; do
			printf 'CREATE TABLE `%s%s` (\n  `id` bigint(20)\n);\nINSERT INTO `%s%s` VALUES (1);\n' "$p" "$t" "$p" "$t"
		done
	done
}
cl_dump shop_ >"$cl/shop.sql"
assert_eq "shop_" "$(database_dump_table_prefix "$cl/shop.sql")" "prefix read from a dump"
gzip -c "$cl/shop.sql" >"$cl/shop.sql.gz"
assert_eq "shop_" "$(database_dump_table_prefix "$cl/shop.sql.gz")" "prefix read from a gzipped dump"
{
	printf 'CREATE TABLE IF NOT EXISTS `a_options` (\n);\n'
	printf 'CREATE TABLE `x_2_%s` (\n);\n' options posts
	cl_dump x_
} >"$cl/multi.sql"
assert_eq "x_" "$(database_dump_table_prefix "$cl/multi.sql")" "sub-sites and plugin tables are not taken for the prefix"
cl_dump a_ wp_ >"$cl/two.sql"
assert_eq "wp_" "$(database_dump_table_prefix "$cl/two.sql")" "wp_ is taken when several sites share the database"
printf 'CREATE TABLE `directus_users` (\n);\n' >"$cl/other.sql"
assert_eq "" "$(database_dump_table_prefix "$cl/other.sql")" "no prefix in a dump without WordPress"
assert_eq "" "$(database_dump_table_prefix "$cl/none.sql")" "no prefix without a dump"

assert_true "letters, digits and _ are a prefix" database_table_prefix_is_safe "Shop_2_"
assert_false "an empty prefix is refused" database_table_prefix_is_safe ""
assert_false "a sed separator is refused" database_table_prefix_is_safe 'wp_|e id|'
assert_false "a quote is refused" database_table_prefix_is_safe "wp_'"
assert_false "a second line is refused" database_table_prefix_is_safe $'wp_\nX=1'

printf "TABLE_PREFIX='blog_'\n" >"$cl/prefix.env"
printf "TABLE_PREFIX='bad-prefix'\n" >"$cl/bad.env"
assert_eq "blog_" "$(webui_clone_table_prefix wordpress "$cl/prefix.env" "$cl/shop.sql")" "WordPress: the site's own setting comes first"
assert_eq "blog_" "$(webui_clone_table_prefix bedrock "$cl/prefix.env")" "Bedrock: the same setting"
assert_eq "shop_" "$(webui_clone_table_prefix wordpress "$cl/none.env" "$cl/shop.sql")" "without the setting, the dump's"
assert_eq "shop_" "$(webui_clone_table_prefix wordpress "$cl/bad.env" "$cl/shop.sql")" "an unusable setting falls back to the dump"
assert_eq "" "$(webui_clone_table_prefix directus "$cl/prefix.env" "$cl/shop.sql")" "other types have no prefix"

# The whole Clone, with its steps stubbed: what the create step is given.
cl_site_create() (
	webui_cli_boot() { :; }
	webui_select_project() {
		PROJECT_TYPE="$CL_TYPE" PROJECT_ROOT_DIR="$cl/site" PROJECT_DOCKER_DIR="$cl/site/docker"
		PROJECT_DATABASE_DIR="$cl/site/database" DB_TYPE=MYSQL DOCKER_CONTAINER_DB=blog-mysql
	}
	container_is_running() { return 0; }
	webui_db_backup() { DUMP_FILE=dump.sql; }
	webui_clone_fill() { return 0; }
	_webui_clone_cli() { [[ "$1" == "create" ]] && echo "$*" >"$cl/create-args"; }
	webui_clone_site blog copy >/dev/null 2>&1
)
mkdir -p "$cl/site/docker" "$cl/site/database"
cp "$cl/prefix.env" "$cl/site/docker/.env"
for CL_TYPE in wordpress bedrock; do
	: >"$cl/create-args"
	cl_site_create
	assert_eq "create ${CL_TYPE} copy WP_VERSION=7.0.4 TABLE_PREFIX=blog_" "$(cat "$cl/create-args")" "${CL_TYPE}: the new site is made with the source's prefix"
done

# A network (multisite) stays one. Bedrock sets it up in app/config, which is copied.
printf "TABLE_PREFIX='blog_'\nWP_ALLOW_MULTISITE=1\n" >"$cl/site/docker/.env"
CL_TYPE=wordpress
cl_site_create
assert_eq "create wordpress copy WP_VERSION=7.0.4 TABLE_PREFIX=blog_ MULTISITE=2" "$(cat "$cl/create-args")" "the clone of a multisite is a multisite"
CL_TYPE=bedrock
cl_site_create
assert_eq "create bedrock copy WP_VERSION=7.0.4 TABLE_PREFIX=blog_" "$(cat "$cl/create-args")" "Bedrock gets no multisite option"
printf 'WP_ALLOW_MULTISITE=0\n' >"$cl/single.env"
assert_false "0 is a single site" webui_clone_is_multisite wordpress "$cl/single.env"
assert_false "no setting is a single site" webui_clone_is_multisite wordpress "$cl/none.env"
unset CL_TYPE
unset -f cl_dump cl_site_create

# --- each step starts with a clean environment ---
# The source's settings must not reach the new site's create step (Compose prefers the
# environment over a site's .env, which once pointed a clone at the source's database).
cl_saved_env_dir="$ENV_DIR"
export ENV_DIR="$cl/fake-env"
mkdir -p "$ENV_DIR/.env-core/webui"
printf '#!/bin/bash\necho "MYSQL_HOST=${MYSQL_HOST:-} ENV_DIR=$ENV_DIR ARGS=$*"\n' >"$ENV_DIR/.env-core/webui/webui_cli.sh"
export MYSQL_HOST=source-mysql
assert_eq "MYSQL_HOST= ENV_DIR=$ENV_DIR ARGS=create wordpress copy" "$(_webui_clone_cli create wordpress copy)" "source settings do not leak into a step"
unset MYSQL_HOST
export ENV_DIR="$cl_saved_env_dir"

unset -f version_catalog_has
unset DOMAIN_NAME
export FILE_INSTANCES="$cl_saved_instances"

# --- terminal: site menu → More → Clone site ---
unit_source "menus/site_menu.sh"
cl_saved_instances2="$FILE_INSTANCES"
export FILE_INSTANCES="$cl/instances-menu.json"
printf '%s\n' '{"sites":[{"domain_name":"blog"},{"domain_name":"blog-copy"}]}' >"$FILE_INSTANCES"
assert_eq "blog-copy-2" "$(site_clone_suggest blog)" "suggests the first free name"

CLONE_CALLS="$cl/clone-calls"
_webui_clone_cli() { echo "$*" >>"$CLONE_CALLS"; }
CLONE_ANSWERS=()
GET_USER_INPUT() {
	case "$1" in
	enter) printf '%s' "${CLONE_NAME:-}" ;;
	question) printf '%s' "${CLONE_YES:-n}" ;;
	esac
}
DOMAIN_NAME=blog
PROJECT_TYPE=wordpress
DB_TYPE=MYSQL

: >"$CLONE_CALLS"
CLONE_NAME="" CLONE_YES=y site_clone >"$cl/menu-out" 2>&1
assert_eq "clone blog blog-copy-2" "$(cat "$CLONE_CALLS")" "Enter takes the suggested name"
assert_true "says what is copied" grep -q "Copies wp-content and the database" "$cl/menu-out"

: >"$CLONE_CALLS"
CLONE_NAME="staging" CLONE_YES=y site_clone >/dev/null 2>&1
assert_eq "clone blog staging" "$(cat "$CLONE_CALLS")" "a typed name is used"

: >"$CLONE_CALLS"
CLONE_NAME="staging" CLONE_YES=n site_clone >/dev/null 2>&1
assert_eq "" "$(cat "$CLONE_CALLS")" "no clone without a yes"

PROJECT_TYPE=elasticsearch
assert_false "Elasticsearch is refused" site_clone
assert_eq "" "$(cat "$CLONE_CALLS")" "nothing run for a refused type"

unset -f _webui_clone_cli GET_USER_INPUT
unset DOMAIN_NAME PROJECT_TYPE DB_TYPE CLONE_NAME CLONE_YES CLONE_CALLS CLONE_ANSWERS
export FILE_INSTANCES="$cl_saved_instances2"
