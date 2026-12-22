#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# PRO plugin hook (shell side). The plugin is installed into .env-core/pro/ (git-ignored):
#
#   .env-core/pro/manifest.json   {"name":"docker-env-pro","version":"1.0.0","api":1}
#   .env-core/pro/sh/*.sh         sourced after the core, only with an active license
#
# What a plugin may define (the contract, version ENV_PRO_API):
#   pro_menu            main menu item "[5] PRO" opens it
#   pro_menu_hint       optional one line shown next to that item
#   pro_webui           optional: commands of its Web UI part, "webui_cli.sh pro <command> ..."
#
# While "pro" is listed in wip_features.ids, PRO is developer-only: outside developer mode
# there is no PRO menu, no license check and no plugin. Take "pro" out of that file to ship
# PRO to every user; the license alone then decides whether the plugin loads.
#
# A plugin whose "api" is not ENV_PRO_API is not loaded: the core changed in a way it does
# not know. The Web UI side is webui/lib/pro.js, with the same version number.

export ENV_PRO_API=1

# PRO is on: for everyone once "pro" is not a WIP feature, else only in developer mode.
# Read from settings.log when ENV_MODE is not loaded yet (the autoloader runs before it is).
pro_enabled() {
	wip_feature_registered "pro" || return 0
	[[ "$(_env_boot_mode)" == "development" ]]
}

pro_dir() {
	printf '%s' "${ENV_PRO_DIR:-$ENV_DIR/.env-core/pro}"
}

pro_installed() {
	[[ -f "$(pro_dir)/manifest.json" ]]
}

# A string or number field of the manifest.
pro_manifest_field() {
	local file
	file="$(pro_dir)/manifest.json"
	[[ -f "$file" ]] || return 1
	tr -d '\n' <"$file" | sed -n "s/.*\"$1\"[[:space:]]*:[[:space:]]*\"\{0,1\}\([^\",}]*\)\"\{0,1\}.*/\1/p" | tr -d '[:space:]'
}

# off (not a developer) | none | locked (no active license) | incompatible | ready | loaded
pro_status() {
	if ! pro_enabled; then
		printf 'off'
		return 0
	fi
	if [[ ${ENV_PRO_LOADED:-0} -eq 1 ]]; then
		printf 'loaded'
		return 0
	fi
	if ! pro_installed; then
		printf 'none'
		return 0
	fi
	if [[ "$(pro_manifest_field api)" != "$ENV_PRO_API" ]]; then
		printf 'incompatible'
		return 0
	fi
	if ! license_active; then
		printf 'locked'
		return 0
	fi
	printf 'ready'
}

# Called by the autoloader. Quiet: menus say why PRO is not there.
pro_load() {
	[[ ${ENV_PRO_LOADED:-0} -eq 1 ]] && return 0
	[[ "$(pro_status)" == "ready" ]] || return 0
	source_files_in "$(pro_dir)/sh"
	ENV_PRO_LOADED=1
}

pro_menu_available() {
	[[ ${ENV_PRO_LOADED:-0} -eq 1 ]] && declare -F pro_menu >/dev/null
}

# webui_cli.sh pro <command> ...: only a loaded plugin (so with an active license) answers.
pro_webui_dispatch() {
	if [[ ${ENV_PRO_LOADED:-0} -ne 1 ]] || ! declare -F pro_webui >/dev/null; then
		ECHO_ERROR "The PRO plugin is not available"
		return 1
	fi
	pro_webui "$@"
}
