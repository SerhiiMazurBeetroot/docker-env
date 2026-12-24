#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# A site's own commands, from "commands" in its .docker-env.yml (read by core/cli_config.sh):
#   docker-env run [name] [arguments]   in the site's folder
#   3 Sites, the site, Commands         site_commands_menu (menus/site_menu.sh)
#   ⌘K in the Web UI                    system/webui/webui_commands.sh
#
# They run as hooks do (tools/hooks/hooks.sh): each line in the site's containers, never on
# this computer, starting in the folder of the file. Unlike hooks they can ask questions.

# The selected site's .docker-env.yml, when it has commands.
site_commands_file() {
	local file

	load_system_modules
	file=$(site_hooks_file) || return 1
	grep -q '^commands:' "$file" || return 1
	printf '%s' "$file"
}

# The selected site's commands as {"name": ["line", ...]}, {} when it has none. 1 when its file
# can not be read (cli_config_parse says why).
site_commands_json() {
	local file json

	if ! file=$(site_commands_file); then
		printf '{}'
		return 0
	fi
	json=$(cli_config_parse "$file") || return 1
	jq -c '(.commands // {}) | with_entries(select(.value | length > 0))' <<<"$json"
}

# site_commands_rows JSON: "name<TAB>what it runs" per command, in the file's order.
site_commands_rows() {
	jq -r 'to_entries[] | "\(.key)\t\(.value[0])\(if (.value | length) > 1 then " (+\((.value | length) - 1) more)" else "" end)"' <<<"$1"
}

# site_command_run NAME [ARGS...]: the lines of NAME in order, each with ARGS as "$@". The first
# that fails ends it, and its exit code is returned. Only the lines' own output goes to stdout.
site_command_run() {
	local name="$1" json file line status=0 takes_args=0
	local uses_args='\$\{?[@*#1-9]'
	local -a lines=()
	shift

	json=$(site_commands_json) || return 1
	while IFS= read -r line; do
		[[ -n "$line" ]] || continue
		lines+=("$line")
		[[ "$line" =~ $uses_args ]] && takes_args=1
	done < <(jq -r --arg name "$name" '.[$name][]?' <<<"$json")
	if [[ ${#lines[@]} -eq 0 ]]; then
		_cli_site_error "${DOMAIN_NAME} has no command \"${name//\\/\\\\}\" in its ${CLI_CONFIG_FILE}."
		return 1
	fi
	if [[ $# -gt 0 && $takes_args -eq 0 ]]; then
		_cli_site_error "\"${name}\" takes no arguments. Put \"\$@\" in its line in ${CLI_CONFIG_FILE}, where they should go."
		return 1
	fi

	file=$(site_commands_file) || return 1
	for line in "${lines[@]}"; do
		printf '> %s\n' "$line" >&2
		(cd "${file%/*}" && _site_hook_exec "$line" "$@") || status=$?
		if [[ $status -ne 0 ]]; then
			# Doubled: ECHO_ERROR reads backslashes.
			_cli_site_error "\"${name}\" stopped (exit code ${status}) at: ${line//\\/\\\\}"
			return "$status"
		fi
	done
}
