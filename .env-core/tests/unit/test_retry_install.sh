#!/bin/bash

# SC2329: the stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "core/available_projects.sh"
unit_source "project/instances/instances.sh"
unit_source "project/setup/project_context.sh"
unit_source "project/setup/env_file.sh"
unit_source "project/database/database_auto_backup.sh"
unit_source "project/setup/wp/wp_helpers.sh"
unit_source "project/docker/docker_site_check.sh"
unit_source "project/docker/docker_create/docker_create_laravel.sh"
unit_source "project/docker/docker_retry_install.sh"

ri_saved_instances="$FILE_INSTANCES"
ri_saved_data="$DIR_DATA"
export DIR_DATA="$UNIT_TMP/ri-data"
export FILE_INSTANCES="$DIR_DATA/instances.json"
mkdir -p "$DIR_DATA"
printf '%s\n' '{"sites":[{"domain_name":"shop","domain_full":"dev.shop.local","project_type":"laravel"},{"domain_name":"plain","domain_full":"dev.plain.local","project_type":"php"}]}' >"$FILE_INSTANCES"

# --- install state and create choices in instances.json -------------------------------

DOMAIN_NAME="shop"
assert_eq "" "$(instances_install_state)" "a new row has no install state"
instances_set_install failed
assert_eq "failed" "$(instances_install_state)" "a failed install is saved"
assert_eq "" "$(instances_install_state plain)" "other rows are left alone"
instances_set_install ok
assert_eq "" "$(instances_install_state)" "ok removes the state"
assert_eq "null" "$(jq -c '.sites[0].install' "$FILE_INSTANCES")" "no install key is left"

SETUP_TYPE="3"
EMPTY_CONTENT="yes"
instances_set_create_choices
assert_eq '{"SETUP_TYPE":"3","EMPTY_CONTENT":"yes"}' "$(jq -c '.sites[0].create' "$FILE_INSTANCES")" "the create choices are saved"
SETUP_TYPE="1"
EMPTY_CONTENT="no"
instances_load_create_choices
assert_eq "3" "$SETUP_TYPE" "SETUP_TYPE comes back"
assert_eq "yes" "$EMPTY_CONTENT" "EMPTY_CONTENT comes back"
instances_load_create_choices plain
assert_eq "3" "$SETUP_TYPE" "a row without choices changes nothing"

# --- when Retry install is offered ------------------------------------------------------

instances_set_install failed shop
instances_set_install failed plain
assert_true "a failed Laravel install can be retried" docker_retry_install_available laravel shop
assert_false "a PHP site has no install step" docker_retry_install_available php plain
instances_set_install ok shop
assert_false "an install that did not fail is not offered" docker_retry_install_available laravel shop

# --- the retry, with the site and Docker stubbed ----------------------------------------

ri_calls="$UNIT_TMP/ri_calls"
ri_running=0
ri_hook_status=0
ri_check_status=0
docker_require_project_context() { :; }
container_is_running() { [[ $ri_running -eq 1 ]]; }
env_load() { WP_ALLOW_MULTISITE=1; }
database_auto_backup() { echo "backup" >>"$ri_calls"; }
site_check() { echo "check $1" >>"$ri_calls"; return "$ri_check_status"; }
docker_create_laravel_after() {
	echo "hook retry=${INSTALL_RETRY:-0} setup=${SETUP_TYPE:-} multisite=${MULTISITE:-}" >>"$ri_calls"
	return "$ri_hook_status"
}

PROJECT_TYPE="laravel"
DOMAIN_NAME="shop"
DOMAIN_FULL="dev.shop.local"
MULTISITE=""

: >"$ri_calls"
out=$(docker_retry_install 2>&1)
assert_eq "1" "$?" "nothing to retry when the install did not fail"
assert_contains "$out" "did not fail: nothing to retry" "it says so"
assert_eq "" "$(cat "$ri_calls")" "nothing runs"

instances_set_install failed shop
out=$(docker_retry_install 2>&1)
assert_eq "1" "$?" "a stopped site can not retry"
assert_contains "$out" "is not running" "it asks to start the site"
assert_eq "" "$(cat "$ri_calls")" "nothing runs on a stopped site"

ri_running=1
SETUP_TYPE="1"
docker_retry_install >/dev/null 2>&1
assert_eq "0" "$?" "a retry that works passes"
assert_eq "backup
hook retry=1 setup=3 multisite=yes
check dev.shop.local" "$(cat "$ri_calls")" "backup first, the install step with the saved choices, then the check"
assert_eq "" "$(instances_install_state shop)" "a retry that works clears the state"
assert_eq "0" "${INSTALL_RETRY:-0}" "INSTALL_RETRY is reset"

instances_set_install failed shop
: >"$ri_calls"
ri_hook_status=4
out=$(docker_retry_install 2>&1)
assert_eq "4" "$?" "a step that fails again fails the retry"
assert_contains "$out" "failed again" "it says so"
assert_eq "failed" "$(instances_install_state shop)" "the install stays failed"
assert_false "the site is not checked after a failed step" grep -q "^check" "$ri_calls"

: >"$ri_calls"
ri_hook_status=0
ri_check_status=1
docker_retry_install >/dev/null 2>&1
assert_eq "1" "$?" "a site that still answers with an error fails the retry"
assert_eq "failed" "$(instances_install_state shop)" "the install stays failed after a failed check"

# --- WordPress: install and empty only when not installed --------------------------------

wait_for_wp_core() { :; }
ri_installed=0
ri_install_status=0
wp_core_is_installed() { [[ $ri_installed -eq 1 ]]; }
wp_core_install() { echo "install" >>"$ri_calls"; return "$ri_install_status"; }
wp_site_empty() { echo "empty" >>"$ri_calls"; }

: >"$ri_calls"
wp_install_once >/dev/null 2>&1
assert_eq "0" "$?" "a fresh WordPress installs"
assert_eq "install
empty" "$(cat "$ri_calls")" "core install, then the default content is emptied"

: >"$ri_calls"
ri_installed=1
wp_install_once >/dev/null 2>&1
assert_eq "0" "$?" "an installed WordPress passes"
assert_eq "" "$(cat "$ri_calls")" "an installed WordPress is neither installed again nor emptied"

: >"$ri_calls"
ri_installed=0
ri_install_status=1
wp_install_once >/dev/null 2>&1
assert_eq "1" "$?" "a failed core install fails the step"
assert_eq "install" "$(cat "$ri_calls")" "nothing is emptied after a failed install"

# --- Laravel: an existing app is finished only on a retry --------------------------------

PROJECT_ROOT_DIR="$UNIT_TMP/ri-laravel"
DOCKER_CONTAINER_APP="shop-laravel"
src="$PROJECT_ROOT_DIR/src"
mkdir -p "$src"
laravel_create_app() { echo "create" >>"$ri_calls"; touch "$1/artisan"; }
laravel_configure_env() { echo "env" >>"$ri_calls"; }
laravel_force_https() { echo "https" >>"$ri_calls"; }
laravel_install_login() { echo "login" >>"$ri_calls"; }
wait_for_db() { :; }
laravel_seed_user() { echo "seed" >>"$ri_calls"; }
docker() { echo "docker $*" >>"$ri_calls"; }

: >"$ri_calls"
install_laravel >/dev/null 2>&1
assert_eq "0" "$?" "a new Laravel app installs"
assert_eq "create" "$(head -n 1 "$ri_calls")" "a new app is created first"
assert_contains "$(cat "$ri_calls")" "php artisan migrate --force" "migrations run"

: >"$ri_calls"
INSTALL_RETRY=0
install_laravel >/dev/null 2>&1
assert_eq "" "$(cat "$ri_calls")" "on a create, an app that is there already is left alone"

: >"$ri_calls"
INSTALL_RETRY=1
install_laravel >/dev/null 2>&1
ri_status=$?
INSTALL_RETRY=0
assert_eq "0" "$ri_status" "a retry finishes an existing app"
assert_false "a retry does not create the app again" grep -q "^create" "$ri_calls"
assert_eq "env https login" "$(grep -v -E "^(docker|seed)" "$ri_calls" | tr '\n' ' ' | sed 's/ $//')" "a retry runs the steps after the app"
assert_true "a retry runs the migrations" grep -q "php artisan migrate --force" "$ri_calls"
assert_true "a retry makes the login user" grep -q "^seed" "$ri_calls"

# Breeze and the front-end build skip what is done already.
unit_source "project/docker/docker_create/docker_create_laravel.sh"
docker() { echo "docker $*" >>"$ri_calls"; }
ri_login_steps() {
	: >"$ri_calls"
	laravel_install_login "$src" >/dev/null 2>&1
	{
		grep -c "composer require laravel/breeze" "$ri_calls"
		grep -c "breeze:install" "$ri_calls"
		grep -c "npm run build" "$ri_calls"
	} | tr '\n' ' ' | sed 's/ $//'
}
assert_eq "1 1 1" "$(ri_login_steps)" "nothing done yet: require Breeze, install it, build"
mkdir -p "$src/vendor/laravel/breeze"
assert_eq "0 1 1" "$(ri_login_steps)" "Breeze downloaded: install it and build"
mkdir -p "$src/resources/views/auth" && touch "$src/resources/views/auth/login.blade.php"
assert_eq "0 0 1" "$(ri_login_steps)" "Breeze installed, no build yet: build"
mkdir -p "$src/public/build" && touch "$src/public/build/manifest.json"
assert_eq "0 0 0" "$(ri_login_steps)" "all done: nothing runs"

# --- back to the real functions for the next tests ----------------------------------------

unset -f docker ri_login_steps
unset ri_status ri_calls ri_running ri_hook_status ri_check_status ri_installed ri_install_status out src
unset PROJECT_TYPE DOMAIN_NAME DOMAIN_FULL PROJECT_ROOT_DIR DOCKER_CONTAINER_APP SETUP_TYPE EMPTY_CONTENT MULTISITE WP_ALLOW_MULTISITE
unit_source "project/setup/project_context.sh"
unit_source "project/setup/env_file.sh"
unit_source "project/database/database_auto_backup.sh"
unit_source "project/database/database_helpers.sh"
unit_source "project/setup/wp/wp_helpers.sh"
unit_source "project/docker/docker_site_check.sh"
unit_source "project/docker/docker_create/docker_create_laravel.sh"
export FILE_INSTANCES="$ri_saved_instances" DIR_DATA="$ri_saved_data"
unset ri_saved_instances ri_saved_data
