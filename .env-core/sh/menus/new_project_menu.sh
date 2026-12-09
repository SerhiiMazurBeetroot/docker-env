#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# New site → Import a site from a file: makes a site from an export (site menu → More →
# Export site, or the Web UI's Export). The same command the Web UI runs (webui_export.sh).
new_project_import() {
	local file name
	ECHO_TEXT "Drag the .docker-env.tar file here, or type its path."
	file=$(GET_USER_INPUT "enter" "File: " "")
	# A file dropped from Finder comes quoted, or with its spaces escaped.
	file="${file#"${file%%[![:space:]]*}"}"
	file="${file%"${file##*[![:space:]]}"}"
	file="${file#[\"\']}"
	file="${file%[\"\']}"
	file="${file//\\ / }"
	file="${file/#\~/$HOME}"
	[[ -n "$file" ]] || return 0
	if [[ ! -f "$file" ]]; then
		ECHO_ERROR "File not found: ${file}"
		return 1
	fi
	# The import runs as a fresh CLI: give it the full path.
	file="$(cd "$(dirname "$file")" && pwd)/$(basename "$file")"
	name=$(GET_USER_INPUT "enter" "Site name [default: the exported site's name]: " "")
	_webui_clone_cli import "$file" "$name"
}

new_project_menu() {
	while true; do
		EMPTY_LINE
		ECHO_CYAN "===== Project type ===="
		ECHO_YELLOW "[0] Return to main menu"

		build_visible_projects

		for ((i = 0; i < ${#AVAILABLE_PROJECTS[@]}; i++)); do
			index=$((i + 1))
			option="${PROJECT_TITLES[index - 1]}"
			ECHO_KEY_VALUE "[$index]" "$option"
		done
		ECHO_GREEN "[$(( ${#AVAILABLE_PROJECTS[@]} + 1 ))] Import a site from a file (.docker-env.tar)"

		PROJECT_TYPE=$(GET_USER_INPUT "select_one_of")

		case ${PROJECT_TYPE:-} in
		0)
			return 0
			;;
		*)
			if [[ "$PROJECT_TYPE" == "$(( ${#AVAILABLE_PROJECTS[@]} + 1 ))" ]]; then
				new_project_import
				unset_variables "PROJECT_TYPE"
				continue
			fi
			if ((PROJECT_TYPE < 1 || PROJECT_TYPE > ${#AVAILABLE_PROJECTS[@]})); then
				ECHO_WARN_RED "Invalid selection. Please try again."
				continue
			fi

			PROJECT_TYPE="${AVAILABLE_PROJECTS[PROJECT_TYPE - 1]}"
			SETUP_ACTION="create"
			create_project_by_type
			unset_variables "PROJECT_TYPE"
			;;
		esac
	done
}
