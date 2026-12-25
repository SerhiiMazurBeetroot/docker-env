#!/bin/bash

# TABLE_PREFIX and DB_NAME in create: they go into the site's .env through sed, so only safe
# characters are taken, from the options (Web UI, default setup) and the custom questions.

# SC2329: the stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "core/core_security.sh"
unit_source "project/database/database_helpers.sh"
unit_source "project/setup/args_methods.sh"
unit_source "project/setup/setup_helpers.sh"
unit_source "project/docker/docker_create.sh"
unit_source "system/webui/webui_projects.sh"

# The prefix the create step goes on with, or nothing when it stops.
tp_options() (
	version_catalog_reject_unknown() { return 0; }
	get_project_args() { ARGS=(TABLE_PREFIX); }
	TABLE_PREFIX="$1"
	set_project_args >/dev/null 2>&1 && printf '%s' "$TABLE_PREFIX"
)
assert_eq "shop_" "$(tp_options shop_)" "options: a good prefix is used"
assert_eq "wp_" "$(tp_options "")" "options: the default"
for tp_bad in 'wp-' 'wp_|x' "wp_'" 'a b' $'wp_\nX=1'; do
	assert_false "options: create stops at '${tp_bad}'" tp_options "$tp_bad"
done

tp_custom() (
	get_project_args() { ARGS=(TABLE_PREFIX); }
	set_custom_args >/dev/null 2>&1
	printf '%s' "$TABLE_PREFIX"
)
assert_eq "shop_" "$(printf 'shop_\n' | tp_custom)" "custom: a good prefix is used"
assert_eq "wp_" "$(printf '\n' | tp_custom)" "custom: Enter takes the default"
assert_eq "shop_" "$(printf 'wp-|x\nshop;\nshop_\n' | tp_custom)" "custom: asks again after a bad one"
assert_eq "wp_" "$(printf 'wp-\n' | tp_custom)" "custom: the default when the input ends"

# --- DB_NAME ---
for tp_good in db shop_db shop-live 2024_shop "$(printf 'a%.0s' {1..63})"; do
	assert_true "'${tp_good}' is a database name" database_name_is_safe "$tp_good"
done
tp_bad_names=('' '-f' 'a b' 'db|x' "db'" 'db"' '$HOME' '`id`' 'db;x' 'a/b' $'db\nX=1' "$(printf 'a%.0s' {1..64})")
for tp_bad in "${tp_bad_names[@]}"; do
	assert_false "'${tp_bad}' is not a database name" database_name_is_safe "$tp_bad"
done

db_options() (
	version_catalog_reject_unknown() { return 0; }
	get_project_args() { ARGS=(DB_NAME); }
	PROJECT_TYPE="$1" DB_NAME="$2"
	set_project_args >/dev/null 2>&1 && printf '%s' "$DB_NAME"
)
assert_eq "shop-live" "$(db_options wordpress shop-live)" "options: a good name is used"
assert_eq "db" "$(db_options wordpress "")" "options: the default"
assert_eq "directus" "$(db_options directus "")" "options: the Directus default"
assert_false "options: create stops at a bad name" db_options wordpress 'db|x'

db_custom() (
	get_project_args() { ARGS=(DB_NAME TABLE_PREFIX); }
	PROJECT_TYPE=wordpress
	set_custom_args >/dev/null 2>&1
	printf '%s %s' "$DB_NAME" "$TABLE_PREFIX"
)
assert_eq "shop wp_" "$(printf 'db|x\n$HOME\nshop\n\n' | db_custom)" "custom: asks again after a bad name, then goes on"

# The Web UI's create stops before anything is made.
tp_create() (
	webui_cli_boot() { :; }
	env_mode() { :; }
	build_visible_projects() { AVAILABLE_PROJECTS=(wordpress); }
	get_domain_default_name() { DOMAIN_NAME_DEFAULT=dev.blog.local; }
	create_project_by_type() { echo "made"; }
	webui_create_project wordpress blog "$@" 2>&1
)
assert_contains "$(tp_create DB_NAME=shop TABLE_PREFIX=shop_)" "made" "Web UI: good options go on"
for tp_bad in 'DB_NAME=db|x' 'TABLE_PREFIX=wp-'; do
	assert_false "Web UI: '${tp_bad}' is refused" tp_create "$tp_bad" >/dev/null
	assert_contains "$(tp_create "$tp_bad")" "Invalid ${tp_bad%%=*}" "Web UI: '${tp_bad}' says why"
done

# A chosen name stays through the steps that find the site's folder, which set DB_NAME back
# to the default. Prints the name the site is registered with.
db_registered() (
	get_all_ports() { return 0; }
	get_project_dir() { DB_NAME=db; }
	print_to_file_instances() { printf '%s' "$DB_NAME" >"$UNIT_TMP/db-registered"; }
	instances_set_create_choices() { return 0; }
	docker_create_copy_local_template() { return 1; }
	docker_create_rollback() { return 0; }
	CREATE_TEMPLATE_SOURCE=local DOMAIN_FULL=dev.blog.local PROJECT_ROOT_DIR="$UNIT_TMP/db-site"
	DB_NAME="$1"
	docker_create_project >/dev/null 2>&1
	cat "$UNIT_TMP/db-registered"
)
assert_eq "shop" "$(db_registered shop)" "create registers the chosen database name"
assert_eq "db" "$(db_registered "")" "create registers the default without one"

# The create command's option, after get_project_dir has set the default.
db_create_option() (
	webui_cli_boot() { :; }
	env_mode() { :; }
	build_visible_projects() { AVAILABLE_PROJECTS=(wordpress directus); }
	get_domain_default_name() { DOMAIN_NAME_DEFAULT=dev.blog.local; }
	version_catalog_reject_unknown() { return 0; }
	get_project_args() { ARGS=(DB_NAME); }
	create_project_by_type() {
		DB_NAME="$db_default"
		set_project_args && echo "name=${DB_NAME}"
	}
	db_default="$2"
	webui_create_project "$1" blog ${3:+"$3"} 2>&1
)
assert_contains "$(db_create_option wordpress db DB_NAME=shop)" "name=shop" "the DB_NAME option is used"
assert_contains "$(db_create_option wordpress db)" "name=db" "without it, the default"
assert_contains "$(db_create_option directus directus DB_NAME=shop)" "name=directus" "Directus keeps its template's name"
assert_contains "$(db_create_option directus directus DB_NAME=shop)" "DB_NAME is not used" "and says so"

# --- WP_PASSWORD: generated for each site, by the default setup and by Enter in the custom one ---
pw_default() (
	version_catalog_reject_unknown() { return 0; }
	get_project_args() { ARGS=(WP_PASSWORD); }
	"$1" >/dev/null 2>&1
	printf '%s' "$WP_PASSWORD"
)
for pw_setup in set_project_args set_custom_args; do
	pw_one=$(printf '\n' | pw_default "$pw_setup")
	assert_true "${pw_setup}: a generated password" grep -qE '^[A-Za-z0-9]{20}$' <<<"$pw_one"
	assert_false "${pw_setup}: another one for the next site" test "$pw_one" = "$(printf '\n' | pw_default "$pw_setup")"
done
assert_eq "mine" "$(printf 'mine\n' | pw_default set_custom_args)" "custom: a typed password is used"
unset -f pw_default
unset pw_setup pw_one

unset -f tp_options tp_custom db_options db_custom tp_create db_registered db_create_option
unset tp_bad tp_good tp_bad_names
