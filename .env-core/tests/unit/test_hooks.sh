#!/bin/bash

# Hooks from a site's .docker-env.yml (sh/project/tools/hooks/hooks.sh): which file, which
# container, and what a failure does.
# In subshells where Docker is stubbed: the stubs must not reach other tests.
# SC2329: the stubs are called by the code under test. SC2030/SC2031: the subshells are meant.
# shellcheck disable=SC2329,SC2030,SC2031

unit_source "core/core_helpers.sh"
unit_source "core/core_loader.sh"
unit_source "core/core_security.sh"
unit_source "core/available_projects.sh"
unit_source "core/cli_site.sh"
unit_source "core/cli_config.sh"
unit_source "project/database/database_helpers.sh"
unit_source "project/database/database_import.sh"
unit_source "project/docker/docker_start.sh"
unit_source "project/tools/hooks/hooks.sh"
unit_source "system/webui/webui_clone.sh"

hook_env="$UNIT_TMP/hooks env"
hook_nl=$'\n'

# hook_site TYPE: a new empty site folder in $hook_root.
hook_site() {
	hook_type="$1"
	hook_root="$hook_env/$1/dev.blog.local"
	rm -rf "$hook_env"
	mkdir -p "$hook_root/wp-content/themes/shop" "$hook_root/wp-content/plugins/a" "$hook_root/src" "$hook_root/app/web/app/themes/shop"
}

# hook_file FOLDER EVENT LINE...: a config file with those commands.
hook_file() {
	local path="$hook_root/$1/.docker-env.yml" line
	printf 'type: %s\nhooks:\n  %s:\n' "$hook_type" "$2" >"$path"
	shift 2
	for line in "$@"; do
		printf '    - %s\n' "$line" >>"$path"
	done
}

# hook_do COMMAND...: with the site selected. HOOK_FAIL: a line that fails in the container.
hook_do() (
	ENV_DIR="$hook_env" ENV_SYSTEM_LOADED=1
	PROJECT_TYPE="$hook_type" PROJECT_ROOT_DIR="$hook_root" DOMAIN_NAME="blog"
	DOCKER_CONTAINER_APP="blog-app" DOCKER_CONTAINER_DB="blog-db" DB_TYPE="MYSQL"
	container_is_running() { [[ "${HOOK_RUNNING:-1}" == 1 ]]; }
	docker_wait_wp_copied() { :; }
	database_wait_mysql_ready() { return "${HOOK_DB:-0}"; }
	id() { echo 501; }
	docker() {
		local arg last="${*: -2:1}" # then "sh", its $0
		if [[ "$1" == "inspect" ]]; then
			printf '/var/www/html\n%s\t/var/www/html/wp-content\n' "$hook_root/wp-content"
			return
		fi
		for arg in "${@:1:$#-2}"; do printf '%s ' "$arg"; done
		printf '%s\n' "${last##*\}; }"
		cat # stdin has to be empty, or this would eat the caller's
		[[ -z "${HOOK_FAIL:-}" || "$last" != *"$HOOK_FAIL" ]]
	}
	"$@" 2>&1
)
# Only the docker calls.
hook_calls() { hook_do site_hooks_run "$1" | grep -E '^(exec|run) '; }

# --- Which container ---
hook_site wordpress
hook_file wp-content post-start 'wp cache flush && echo "$HOME"' 'composer install' 'touch a b'
assert_eq "exec -i -w /var/www/html/wp-content blog-app sh -c wp cache flush && echo \"\$HOME\"${hook_nl}exec -i -e COMPOSER_ALLOW_SUPERUSER=1 -w /var/www/html/wp-content blog-app sh -c composer install${hook_nl}exec -i -w /var/www/html/wp-content blog-app sh -c touch a b" \
	"$(hook_calls post-start <<<"not for hooks")" "in the app container, in the file's folder, in order"
assert_eq "" "$(hook_do site_hooks_run post-create)" "another moment: nothing, not even a message"
assert_eq "" "$(DOCKER_ENV_HOOKS=0 hook_do site_hooks_run post-start)" "DOCKER_ENV_HOOKS=0 turns them off"

# The line is for the container's shell: this computer's never reads it.
hook_file wp-content post-start "echo \$(touch $UNIT_TMP/hook-ran) \`touch $UNIT_TMP/hook-ran\`; touch $UNIT_TMP/hook-ran"
hook_do site_hooks_run post-start >/dev/null
assert_false "a line is not run on this computer" test -e "$UNIT_TMP/hook-ran"

# The names defined for the container's shell.
hook_shell() (
	ENV_DIR="$hook_env" PROJECT_TYPE=wordpress DOCKER_CONTAINER_APP="blog-app"
	mkdir -p "$hook_env/bin"
	printf '#!/bin/sh\necho "wp $*"\n' >"$hook_env/bin/wp"
	printf '#!/bin/sh\necho "php $*"\n' >"$hook_env/bin/php"
	chmod +x "$hook_env/bin/wp" "$hook_env/bin/php"
	container_is_running() { :; }
	docker() { [[ "$1" == "exec" ]] && PATH="$hook_env/bin:$PATH" sh -c "${*: -2:1}"; }
	_site_hook_exec "$1"
)
assert_eq "wp --allow-root option get home${hook_nl}php artisan about" "$(hook_shell 'wp option get home && artisan about')" "wp and artisan in a line"

hook_site laravel
hook_file . post-create 'artisan migrate' 'composer install' 'npm ci'
hook_out=$(hook_do site_hooks_run post-create)
assert_contains "$hook_out" "exec -i -u 501:501 -e HOME=/tmp blog-app sh -c artisan migrate" "artisan: as you"
assert_contains "$hook_out" "-w /app composer:2 sh -c composer install" "Laravel: Composer in its own container"
assert_contains "$hook_out" "npm does not work in Laravel sites" "a tool the type does not have"

# --- Failures ---
hook_site wordpress
hook_file . post-start 'one' 'two' 'three'
hook_out=$(HOOK_FAIL=two hook_do site_hooks_run post-start)
assert_contains "$hook_out" "A post-start hook failed (exit code 1), so the ones after it did not run: two" "says which"
assert_eq "" "$(grep three <<<"$hook_out")" "the next ones do not run"
hook_fails() { hook_do site_hooks_run post-start >/dev/null; }
assert_true "all fine" hook_fails
assert_false "a failure is returned" eval "HOOK_FAIL=two hook_fails"
assert_contains "$(HOOK_DB=1 hook_do site_hooks_run post-start)" "was not ready in time" "a database that does not answer"
printf 'type: wordpress\nhooks:\n  post-start: one\n' >"$hook_root/.docker-env.yml"
assert_contains "$(hook_do site_hooks_run post-start)" "could not be read" "a file with a mistake"

# --- Which file ---
hook_which() { hook_do site_hooks_file | sed "s|^$hook_root/||"; }
hook_site wordpress
assert_false "no file" hook_do site_hooks_file
hook_file wp-content/themes/shop post-start one
assert_eq "wp-content/themes/shop/.docker-env.yml" "$(hook_which)" "a theme's"
hook_file wp-content/plugins/a post-start one
assert_contains "$(hook_which)" "Several folders" "two: none is picked"
hook_file wp-content post-start one
assert_eq "wp-content/.docker-env.yml" "$(hook_which)" "the content folder's wins"
hook_file . post-start one
assert_eq ".docker-env.yml" "$(hook_which)" "the site folder's first"
hook_site bedrock
mkdir -p "$hook_root/app/vendor/x"
hook_file app/vendor/x post-start one
assert_false "a Composer package's file is not the site's" hook_do site_hooks_file
hook_file app/web/app/themes/shop post-start one
assert_eq "app/web/app/themes/shop/.docker-env.yml" "$(hook_which)" "a Bedrock theme's"
hook_site php
ln -s /etc/hosts "$hook_root/.docker-env.yml"
assert_false "a link is not followed" hook_do site_hooks_file

# --- When: Start, and an import ---
hook_site wordpress
mkdir -p "$hook_root/wp-docker" "$hook_root/wp-database"
: >"$hook_root/wp-docker/docker-compose.yml"
hook_start() (
	PROJECT_DOCKER_DIR="$hook_root/wp-docker" DOCKER_CONTAINER_APP="blog-app"
	docker_require_project_context() { :; }
	nextjs_is_local() { return 1; }
	docker() { :; }
	docker_compose_runner() { return "${HOOK_COMPOSE:-0}"; }
	docker_nginx_restart() { :; }
	site_hooks_run() { echo "HOOKS $1"; return 1; }
	hook_up="$1"
	container_is_running() { [[ "$hook_up" == 1 ]]; }
	docker_start_project 2>&1
	echo "exit $?"
)
assert_eq "HOOKS post-start,exit 0," "$(hook_start 0 | grep -E '^(HOOKS|exit)' | tr '\n' ',')" "Start runs them; a failed hook is not a failed start"
assert_eq "exit 0," "$(hook_start 1 | grep -E '^(HOOKS|exit)' | tr '\n' ',')" "a site that runs already: no hooks"
assert_eq "exit 1," "$(HOOK_COMPOSE=1 hook_start 0 | grep -E '^(HOOKS|exit)' | tr '\n' ',')" "a failed start: no hooks"

echo "sql" >"$hook_root/wp-database/a.sql"
hook_import() (
	PROJECT_ROOT_DIR="$hook_root" PROJECT_DATABASE_DIR="$hook_root/wp-database" DOCKER_CONTAINER_DB="blog-db" DB_TYPE="MYSQL" DB_NAME="db" DB_IMPORT_FILE="a.sql" CLI_NONINTERACTIVE=1
	docker() {
		[[ "$1" == "ps" ]] && echo "blog-db"
		[[ "$*" != *"dump.sql"* || "$1" == "cp" ]] || return "${HOOK_SQL:-0}"
	}
	get_db_info() { :; }
	env_file_load() { :; }
	_db_shell_mysql_password() { :; }
	get_mysql_cmd() { MYSQL_CMD="mysql" MYSQL_ADMIN_CMD="mysqladmin"; }
	database_wait_mysql_ready() { :; }
	check_db_exists() { DB_EXISTS=1; }
	site_hooks_run() { echo "HOOKS $1"; return 1; }
	database_import 2>&1
	echo "exit $?"
)
assert_eq "HOOKS post-import-db,exit 0," "$(hook_import | grep -E '^(HOOKS|exit)' | tr '\n' ',')" "an import runs its hooks"
assert_eq "exit 1," "$(HOOK_SQL=1 hook_import | grep -E '^(HOOKS|exit)' | tr '\n' ',')" "a failed import does not"

unset -f hook_site hook_file hook_do hook_calls hook_shell hook_fails hook_which hook_start hook_import
unset hook_env hook_nl hook_type hook_root hook_out
