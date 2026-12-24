#!/bin/bash

# A site's own commands from its .docker-env.yml (sh/project/tools/commands/commands.sh): what
# runs, with which arguments and exit code, in docker-env run, the site menu and the Web UI.
# In subshells where Docker is stubbed: the stubs must not reach other tests.
# SC2329: the stubs are called by the code under test. SC2030/SC2031: the subshells are meant.
# SC2016: the "$@" in the lines is for the container's shell.
# shellcheck disable=SC2329,SC2030,SC2031,SC2016

unit_source "core/core_helpers.sh"
unit_source "core/core_loader.sh"
unit_source "core/core_security.sh"
unit_source "core/available_projects.sh"
unit_source "core/utils/menu.sh"
unit_source "core/cli.sh"
unit_source "core/cli_site.sh"
unit_source "core/cli_config.sh"
unit_source "menus/site_menu.sh"
unit_source "project/instances/instances.sh"
unit_source "project/tools/hooks/hooks.sh"
unit_source "project/tools/commands/commands.sh"
unit_source "system/webui/webui_clone.sh"
unit_source "system/webui/webui_commands.sh"

cmd_env="$UNIT_TMP/commands env"
cmd_wp="$cmd_env/wordpress/dev.blog.local"
cmd_nl=$'\n'
mkdir -p "$cmd_wp/wp-content/themes/shop" "$cmd_env/laravel/dev.shop.local/src" "$cmd_env/php/dev.old.local" "$cmd_env/php/dev.bad.local" "$cmd_env/bin"
cmd_instances="$UNIT_TMP/commands-instances.json"
cat >"$cmd_instances" <<'JSON'
{"sites":[
	{"status":"active","domain_name":"blog","domain_full":"dev.blog.local","project_type":"wordpress"},
	{"status":"active","domain_name":"shop","domain_full":"dev.shop.local","project_type":"laravel"},
	{"status":"active","domain_name":"old","domain_full":"dev.old.local","project_type":"php"},
	{"status":"active","domain_name":"bad","domain_full":"dev.bad.local","project_type":"php"}]}
JSON
cat >"$cmd_wp/wp-content/.docker-env.yml" <<'YAML'
type: wordpress
commands:
  flush: wp cache flush
  steps:
    - echo one
    - sh -c "exit 7"
    - echo three
  args: printf '[%s]' "$@"
  read: cat
  nothing:
YAML
printf 'commands:\n  reset: artisan migrate:fresh\n' >"$cmd_env/laravel/dev.shop.local/.docker-env.yml"
printf 'commands: oops\n' >"$cmd_env/php/dev.bad.local/.docker-env.yml"
printf '#!/bin/sh\necho "wp $*"\n' >"$cmd_env/bin/wp"
chmod +x "$cmd_env/bin/wp"

# cmd_do COMMAND...: from the site's theme folder. Lines really run, in this computer's sh in
# place of the container's; CMD_CALLS=1 prints the docker call instead.
cmd_do() (
	ENV_DIR="$cmd_env" FILE_INSTANCES="$cmd_instances" ENV_SYSTEM_LOADED=1 ENV_PROJECT_LOADED=1
	cd "$cmd_wp/wp-content/themes/shop" || exit 1
	get_project_dir() {
		PROJECT_TYPE=wordpress PROJECT_ROOT_DIR="$cmd_wp" DOCKER_CONTAINER_APP="blog-wordpress"
	}
	container_is_running() { [[ "${CMD_RUNNING:-1}" == 1 ]]; }
	docker() {
		if [[ "$1" == "inspect" ]]; then
			printf '/var/www/html\n%s\t/var/www/html/wp-content\n' "$cmd_wp/wp-content"
			return
		fi
		if [[ "${CMD_CALLS:-0}" == 1 ]]; then
			printf '[%s]' "$@"
			return
		fi
		while [[ "$1" != "sh" ]]; do shift; done
		PATH="$cmd_env/bin:$PATH" "$@"
	}
	"$@"
)
cmd_run() { cmd_do cli_dispatch run "$@" 2>/dev/null; }
cmd_errors() { { cmd_do cli_dispatch run "$@" >/dev/null; } 2>&1; }

# --- docker-env run ---
assert_eq "flush            wp cache flush${cmd_nl}steps            echo one (+2 more)" "$(cmd_run | head -n 2)" "without a name: the list"
assert_eq "4" "$(cmd_run | wc -l | tr -d ' ')" "an empty command is not listed"
assert_eq "wp --allow-root cache flush" "$(cmd_run flush)" "only the command's own output on stdout"
assert_contains "$(CMD_CALLS=1 cmd_run flush)" "[exec][-i][-w][/var/www/html/wp-content][blog-wordpress][sh][-c]" "in the file's folder, not the current one"
assert_eq "[a b][*][\$x]" "$(cmd_run args "a b" "*" '$x')" "arguments arrive as they are"
assert_eq "[]" "$(cmd_run args)" "and can be left out"
assert_eq "typed" "$(cmd_run read <<<"typed")" "it can read input"
assert_eq "one" "$(cmd_run steps)" "a failure ends it"
cmd_status=0
cmd_run steps >/dev/null || cmd_status=$?
assert_eq "7" "$cmd_status" "with its exit code"
assert_contains "$(cmd_errors steps)" '"steps" stopped (exit code 7) at: sh -c "exit 7"' "and says where"
assert_contains "$(cmd_errors flush now)" '"flush" takes no arguments' "arguments with no place to go"
assert_eq "" "$(cmd_run flush now)" "then nothing runs"
assert_contains "$(cmd_errors nope)" 'blog has no command "nope"' "a name that is not there"
assert_contains "$(cmd_errors nothing)" 'has no command "nothing"' "an empty command"
assert_contains "$(CMD_RUNNING=0 cmd_errors flush)" "Start the site first" "a stopped site"

# --- The site menu ---
cmd_menu() (
	cmd_answers="$1"
	GET_USER_INPUT() {
		local n
		n=$(cat "$UNIT_TMP/cmd-n")
		echo $((n + 1)) >"$UNIT_TMP/cmd-n"
		cut -d , -f "$n" <<<"$cmd_answers"
	}
	echo 1 >"$UNIT_TMP/cmd-n"
	cmd_menu_go() { get_project_dir && DOMAIN_NAME=blog site_commands_menu; }
	cmd_do cmd_menu_go 2>&1
)
cmd_out=$(cmd_menu "1,9,2,0")
assert_contains "$cmd_out" "wp --allow-root cache flush" "the menu runs the picked one"
assert_contains "$cmd_out" "flush is done." "and says so"
assert_contains "$cmd_out" "Wrong option" "a number that is not there"
assert_contains "$cmd_out" '"steps" stopped' "a failed one: the menu goes on"

# --- The Web UI's list ---
assert_eq '{"ok":true,"sites":{"blog":["flush","steps","args","read"],"shop":["reset"]}}' \
	"$(cmd_do webui_commands list | jq -c '.sites |= map_values(map(.name))')" "sites with commands; one with a mistake does not hide the others"
assert_eq '{"name":"reset","run":"artisan migrate:fresh"}' "$(cmd_do webui_commands list | jq -c '.sites.shop[0]')" "with what they run"
cmd_webui() {
	webui_cli_boot() { :; }
	webui_select_project() { DOMAIN_NAME="$1" && get_project_dir; }
	webui_commands run "$@"
}
assert_eq "> echo one${cmd_nl}one${cmd_nl}> sh -c \"exit 7\"" "$(cmd_do cmd_webui blog steps 2>/dev/null | head -n 3)" "one stream, in order"
cmd_status=0
cmd_do cmd_webui blog steps >/dev/null 2>&1 || cmd_status=$?
assert_eq "7" "$cmd_status" "the Web UI sees a failure"

unset -f cmd_do cmd_run cmd_errors cmd_menu cmd_webui
unset cmd_env cmd_wp cmd_nl cmd_instances cmd_status cmd_out
