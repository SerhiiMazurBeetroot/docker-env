#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# "<n> sites · <size>", the same words the menus use for a scope's backups.
backups_menu_hint() {
	local count="$1"
	local kb="$2"
	printf '%s site%s · %s' "$count" "$([[ "$count" -eq 1 ]] || printf 's')" "$(disk_human_kb "$kb")"
}

# System → Backups: clear the database copies in .env-core/data/backups, for deleted
# sites only or for all. The Web UI has the same on System → docker-env storage → Backups.
backups_menu() {
	load_project_modules

	while true; do
		local deleted_count deleted_kb all_count all_kb choice key index
		local -a labels=() keys=() hints=() colors=()

		read -r deleted_count deleted_kb < <(backups_summary deleted)
		read -r all_count all_kb < <(backups_summary all)

		labels+=("Clear backups of deleted sites") keys+=("deleted") hints+=("$(backups_menu_hint "$deleted_count" "$deleted_kb")") colors+=("$GREEN")
		labels+=("Clear all backups") keys+=("all") hints+=("$(backups_menu_hint "$all_count" "$all_kb") · current sites too") colors+=("$RED")

		EMPTY_LINE
		menu_header "Backups · $(backups_menu_hint "$all_count" "$all_kb")"
		ECHO_TEXT "Database copies made before a site is deleted, in .env-core/data/backups. Clearing them cannot be undone."
		ECHO_YELLOW "[0] System"
		for ((index = 0; index < ${#labels[@]}; index++)); do
			menu_row "$((index + 1))" "${labels[$index]}" "${hints[$index]}" "${colors[$index]}"
		done

		choice=$(GET_USER_INPUT "select_one_of")
		if [[ "${choice//[[:space:]]/}" == "0" ]]; then
			return 0
		fi
		key=$(menu_pick_key "$choice" "${keys[@]}")

		case "$key" in
		deleted)
			if ((deleted_count == 0)); then
				ECHO_TEXT "No backups of deleted sites"
			elif ask_yes_no "Delete the backups of ${deleted_count} deleted site(s)? This cannot be undone."; then
				backups_clear deleted
			else
				ECHO_INFO "Cancelled"
			fi
			;;
		all)
			if ((all_count == 0)); then
				ECHO_TEXT "No backups to clear"
			elif ask_yes_no "Delete ALL backups, your current sites' too (${all_count} site(s))? This cannot be undone."; then
				backups_clear all
			else
				ECHO_INFO "Cancelled"
			fi
			;;
		*)
			ECHO_WARN_RED "Invalid selection. Please try again."
			;;
		esac
	done
}
