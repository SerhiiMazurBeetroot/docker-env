#!/bin/bash

# SC2329: the git / create-step stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "core/available_projects.sh"
unit_source "project/docker/docker_create.sh"

# --- catalog ----------------------------------------------------------------

assert_false "nodejs type is gone" project_field id nodejs
assert_eq "nodejs_api" "$(project_field id nodejs_api)" "nodejs_api stays"
assert_eq "" "$(project_field flags directus_nextjs)" "directus_nextjs clones its GitHub template"
assert_false "no catalog row sets CREATE_TEMPLATE" grep -q 'CREATE_TEMPLATE=' <<<"${PROJECT_CREATE_FLAGS[*]}"

# --- local template lookup --------------------------------------------------

saved_env_dir="$ENV_DIR"
root="$UNIT_TMP/create_template"
ENV_DIR="$root/docker-env"
sibling="$root/docker-env-templates/docker-env-template-demo"
bundled="$ENV_DIR/.env-core/templates/demo"
mkdir -p "$sibling/.git" "$bundled"
printf 'x\n' >"$sibling/.git/HEAD"

assert_false "empty folders are not a template" docker_create_local_template_dir demo
printf 'services: {}\n' >"$bundled/docker-compose.yml"
assert_eq "$bundled" "$(docker_create_local_template_dir demo)" "bundled copy when the sibling has only .git"
printf 'services: {}\n' >"$sibling/docker-compose.yml"
assert_eq "$(cd "$sibling" && pwd)" "$(cd "$(docker_create_local_template_dir demo)" && pwd)" "sibling checkout wins"

CREATE_TEMPLATE_SOURCE=local
assert_true "local check passes with a template" docker_create_template_check demo
assert_false "local check fails without one" docker_create_template_check missing
unset CREATE_TEMPLATE_SOURCE

# --- GitHub check (git stubbed, no network) ---------------------------------

TEMPLATES_REPO="https://github.com/example/docker-env-template"
assert_eq "https://github.com/example/docker-env-template-demo.git" "$(docker_create_template_url demo)" "template URL"

git() {
	[[ "$1" == "ls-remote" ]] || return 1
	[[ "$*" == *"docker-env-template-demo.git"* ]]
}
assert_true "reachable repo passes" docker_create_template_check demo
assert_false "missing repo fails before any question" docker_create_template_check nodejs
unset -f git

# --- a failed template step rolls the site back ------------------------------

rolled_back=0
get_all_ports() { PORT=3000; }
get_project_dir() { :; }
print_to_file_instances() { :; }
instances_set_create_choices() { :; }
install_state=""
instances_set_install() { install_state="$1"; }
docker_create_rollback() { rolled_back=1; }
docker_create_clone_template() { return 128; }

PROJECT_TYPE="demo"
DOMAIN_FULL="demo.local"
PROJECT_ROOT_DIR="$root/site"
assert_false "create stops when the clone fails" docker_create_project
assert_eq "1" "$rolled_back" "failed clone removes the half-made site"

rolled_back=0
CREATE_TEMPLATE_SOURCE=local
PROJECT_TYPE="missing"
assert_false "create stops when the local copy fails" docker_create_project
assert_eq "1" "$rolled_back" "failed local copy removes the half-made site"
unset CREATE_TEMPLATE_SOURCE

# --- a failed install step fails the create, the site is kept ---------------

docker_create_clone_template() { :; }
replace_templates_files() { :; }
replace_variables() { :; }
env_create() { :; }
instances_set_versions() { :; }
docker_images_require() { :; }
docker_compose_runner() { :; }
instances_set_status() { :; }
setup_hosts_file() { :; }
notice_windows_host() { :; }
notice_project_vars() { noticed=1; }
site_check_result=0
site_check_calls=0
site_check() { site_check_calls=$((site_check_calls + 1)); return "$site_check_result"; }
create_after_ok() { :; }
create_after_fails() { return 3; }

PROJECT_TYPE="demo"
rolled_back=0
noticed=0
CREATE_SKIP_PERMISSIONS=1
CREATE_SKIP_DOCKER_RESTART=1
docker_create_project create_after_ok >/dev/null
assert_eq "0" "$?" "create succeeds when the install step does"
assert_eq "1" "$noticed" "a good create shows the site info"
assert_eq "ok" "$install_state" "a good create clears the install state"

rolled_back=0
noticed=0
CREATE_SKIP_PERMISSIONS=1
CREATE_SKIP_DOCKER_RESTART=1
create_output=$(docker_create_project create_after_fails 2>&1)
assert_eq "3" "$?" "a failed install step fails the create"
assert_contains "$create_output" "installing the demo site failed" "the failure is named"
docker_create_project create_after_fails >/dev/null 2>&1
assert_eq "0" "$noticed" "a failed create does not show the site as ready"
assert_eq "0" "$rolled_back" "a failed install step keeps the site"
assert_eq "failed" "$install_state" "a failed install step marks the install failed (Retry install)"
assert_eq "" "${CREATE_SKIP_PERMISSIONS:-}" "create flags are cleared after a failed install step"
assert_eq "1" "$site_check_calls" "the site is not checked after a failed install step"

# --- the site answers with an error: the create fails the same way -------------

noticed=0
site_check_result=1
CREATE_SKIP_PERMISSIONS=1
CREATE_SKIP_DOCKER_RESTART=1
create_output=$(docker_create_project create_after_ok 2>&1)
assert_eq "1" "$?" "a site that answers with an error fails the create"
assert_contains "$create_output" "was installed, but it answers with an error" "the failure names the check, not the install"
docker_create_project create_after_ok >/dev/null 2>&1
assert_eq "0" "$noticed" "a site that answers with an error is not shown as ready"
assert_eq "0" "$rolled_back" "a site that answers with an error is kept"
assert_eq "failed" "$install_state" "a site that answers with an error can retry its install"
site_check_result=0

unset -f replace_templates_files replace_variables env_create instances_set_versions docker_images_require
unset -f docker_compose_runner instances_set_status setup_hosts_file notice_windows_host notice_project_vars site_check
unset -f create_after_ok create_after_fails
unset noticed create_output site_check_result site_check_calls

unset -f get_all_ports get_project_dir print_to_file_instances docker_create_rollback docker_create_clone_template
unset -f instances_set_create_choices instances_set_install
unset install_state
unset TEMPLATES_REPO PROJECT_TYPE DOMAIN_FULL PROJECT_ROOT_DIR
ENV_DIR="$saved_env_dir"
