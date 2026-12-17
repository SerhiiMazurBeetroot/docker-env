#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Xdebug for the Web UI site page (sh/project/tools/xdebug/xdebug.sh).
#   xdebug info <domain>          JSON: supported, running, installed, mode, IDE path mappings
#   xdebug set  <domain> on|off   turn it on (a one-time rebuild when the image has no Xdebug) or off
webui_xdebug() {
	local action="${1:-}"
	local domain="${2:-}"

	webui_cli_boot
	webui_select_project "$domain" || return 1

	# Never wait on a terminal prompt: there is no terminal behind the Web UI.
	CLI_NONINTERACTIVE=1

	case "$action" in
	info)
		xdebug_info
		;;
	set)
		xdebug_set "${3:-}"
		;;
	*)
		ECHO_ERROR "Unknown xdebug action: ${action}"
		return 1
		;;
	esac
}
