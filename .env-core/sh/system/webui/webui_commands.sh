#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# The sites' own commands for the Web UI's ⌘K (sh/project/tools/commands/commands.sh).
#   commands list                 JSON: {"ok":true,"sites":{"blog":[{"name":"reset","run":"artisan migrate:fresh"}]}}
#   commands run <domain> <name>  runs one
webui_commands() {
	case "${1:-}" in
	list)
		webui_commands_list
		;;
	run)
		webui_commands_run "${2:-}" "${3:-}"
		;;
	*)
		ECHO_ERROR "Unknown commands action: ${1:-}"
		return 1
		;;
	esac
}

# Reads files only (no Docker), so ⌘K gets it at once. A site whose file can not be read is
# left out: "docker-env run" and the site menu say what is wrong with it.
webui_commands_list() {
	local domain type full _status json rows=""

	while IFS=$'\t' read -r domain type full _status; do
		[[ -n "$domain" && -n "$full" ]] || continue
		json=$(
			DOMAIN_NAME="$domain" PROJECT_TYPE="$type" PROJECT_ROOT_DIR="${ENV_DIR}/${type}/${full}"
			site_commands_json 2>/dev/null
		) || continue
		[[ "$json" == "{}" ]] && continue
		rows+=$(jq -Rnc --arg domain "$domain" '{key: $domain, value: [inputs | split("\t") | {name: .[0], run: .[1]}]}' \
			< <(site_commands_rows "$json"))$'\n'
	done < <(instances_visible_sites)
	jq -sc '{ok: true, sites: from_entries}' <<<"$rows"
}

webui_commands_run() {
	local domain="$1" name="$2"

	webui_cli_boot
	webui_select_project "$domain" || return 1
	# One stream, so the console shows each line above its own output.
	site_command_run "$name" 2>&1 || return
	ECHO_GREEN "${name} is done."
}
