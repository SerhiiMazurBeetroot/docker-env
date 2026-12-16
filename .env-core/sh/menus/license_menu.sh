#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# System → License: shows the PRO license and the PRO plugin, adds a license file or
# removes it. The Web UI's Settings → License does the same (webui/lib/license.js).

license_menu_show() {
	local status plugin
	status=$(license_status)
	plugin=$(pro_status)

	EMPTY_LINE
	menu_header "License · $(license_summary)"
	if [[ "$status" == "active" || "$status" == "expired" ]]; then
		ECHO_TEXT "Email:    $(license_field email)"
		ECHO_TEXT "Plan:     $(license_field plan)"
		ECHO_TEXT "Expires:  $(license_field expires | sed 's/^$/never/')"
	fi
	case "$plugin" in
	none) ECHO_TEXT "PRO plugin: not installed" ;;
	locked) ECHO_TEXT "PRO plugin: $(pro_manifest_field version), needs an active license" ;;
	incompatible) ECHO_WARN_RED "PRO plugin: $(pro_manifest_field version) does not fit this docker-env (plugin API $(pro_manifest_field api), docker-env $ENV_PRO_API). Update both." ;;
	ready) ECHO_TEXT "PRO plugin: $(pro_manifest_field version) · starts with docker-env next time" ;;
	*) ECHO_TEXT "PRO plugin: $(pro_manifest_field version) · on" ;;
	esac
}

license_menu_add() {
	local file
	ECHO_TEXT "Drag the license file (.json) here, or type its path."
	file=$(GET_USER_INPUT "enter" "File: " "")
	# A file dropped from Finder comes quoted, or with its spaces escaped.
	file="${file#"${file%%[![:space:]]*}"}"
	file="${file%"${file##*[![:space:]]}"}"
	file="${file#[\"\']}"
	file="${file%[\"\']}"
	file="${file//\\ / }"
	file="${file/#\~/$HOME}"
	[[ -n "$file" ]] || return 0
	if license_install "$file"; then
		ECHO_SUCCESS "License saved: $(license_summary)"
		if [[ ${ENV_MODE:-} != "development" ]] && env_mode_requested && license_allows_dev; then
			ECHO_TEXT "Developer mode turns on the next time docker-env starts."
		fi
		# Loads the PRO plugin now, when it is installed; the Web UI picks the license up by itself.
		pro_load
	fi
}

license_menu() {
	while true; do
		local choice
		license_menu_show
		ECHO_YELLOW "[0] Back"
		ECHO_GREEN "[1] Add a license file"
		if [[ -f "$(license_file)" ]]; then
			ECHO_GREEN "[2] Remove the license"
		fi

		choice=$(GET_USER_INPUT "select_one_of")
		case "${choice//[[:space:]]/}" in
		0) return 0 ;;
		1) license_menu_add ;;
		2)
			if [[ -f "$(license_file)" ]] && ask_yes_no "Remove the license from this computer?"; then
				license_remove
				ECHO_SUCCESS "License removed"
			fi
			;;
		*) ECHO_WARN_RED "Invalid selection. Please try again." ;;
		esac
	done
}
