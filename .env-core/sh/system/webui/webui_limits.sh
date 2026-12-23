#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# CPU and memory limits for the Web UI site page (sh/project/tools/limits/limits.sh).
#   limits info <domain>                       JSON: the saved limits, Docker's CPUs and memory, the choices
#   limits set  <domain> [cpus=N] [memory=2g]  change them ("none" removes one) and apply them
webui_limits() {
	local action="${1:-}"
	local domain="${2:-}"

	webui_cli_boot
	webui_select_project "$domain" || return 1

	# Never wait on a terminal prompt: there is no terminal behind the Web UI.
	CLI_NONINTERACTIVE=1
	shift 2 || true

	case "$action" in
	info)
		site_limits_info
		;;
	set)
		site_limits_set "$@"
		;;
	*)
		ECHO_ERROR "Unknown limits action: ${action}"
		return 1
		;;
	esac
}
