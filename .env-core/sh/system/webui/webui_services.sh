#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Extra services for the Web UI site page (sh/project/tools/services/services.sh).
#   services info <domain>                JSON: every service, which are on, how to connect
#   services set  <domain> <id> on|off    add or remove one
webui_services() {
	local action="${1:-}"
	local domain="${2:-}"

	webui_cli_boot
	webui_select_project "$domain" || return 1

	# Never wait on a terminal prompt: there is no terminal behind the Web UI.
	CLI_NONINTERACTIVE=1

	case "$action" in
	info)
		site_services_info
		;;
	set)
		site_services_set "${3:-}" "${4:-}"
		;;
	*)
		ECHO_ERROR "Unknown services action: ${action}"
		return 1
		;;
	esac
}
