#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Scheduled database backups: on by default. The Web UI server runs them (it is the
# process that is always up while Docker runs); the terminal and Settings only change
# this file. webui/lib/backupSchedule.js reads the same file with the same defaults.
#   data/backup-schedule.json   {"enabled": true, "everyHours": 6, "keep": 8}

BACKUP_SCHEDULE_DEFAULT_ENABLED=true
BACKUP_SCHEDULE_DEFAULT_HOURS=6
BACKUP_SCHEDULE_DEFAULT_KEEP=8
# The intervals the menus offer; anything else falls back to the default.
BACKUP_SCHEDULE_HOURS="1 3 6 12 24"
BACKUP_SCHEDULE_KEEP_MAX=50

backup_schedule_file() {
	printf '%s' "${BACKUP_SCHEDULE_FILE:-${DIR_DATA:-${ENV_DIR}/.env-core/data}/backup-schedule.json}"
}

_backup_schedule_raw() {
	local file
	file=$(backup_schedule_file)
	[[ -f "$file" ]] || return 0
	jq -r --arg key "$1" '.[$key] | if . == null then empty else tostring end' "$file" 2>/dev/null || true
}

# backup_schedule_get enabled|everyHours|keep: the saved value, or the default when it is
# missing or not valid.
backup_schedule_get() {
	local key="${1:-}"
	local value
	value=$(_backup_schedule_raw "$key")

	case "$key" in
	enabled)
		if [[ "$value" == "true" || "$value" == "false" ]]; then
			printf '%s' "$value"
		else
			printf '%s' "$BACKUP_SCHEDULE_DEFAULT_ENABLED"
		fi
		;;
	everyHours)
		if [[ -n "$value" && " $BACKUP_SCHEDULE_HOURS " == *" $value "* ]]; then
			printf '%s' "$value"
		else
			printf '%s' "$BACKUP_SCHEDULE_DEFAULT_HOURS"
		fi
		;;
	keep)
		if [[ "$value" =~ ^[0-9]+$ ]] && ((value >= 1 && value <= BACKUP_SCHEDULE_KEEP_MAX)); then
			printf '%s' "$value"
		else
			printf '%s' "$BACKUP_SCHEDULE_DEFAULT_KEEP"
		fi
		;;
	*)
		return 1
		;;
	esac
}

# backup_schedule_set enabled|everyHours|keep <value>. Refuses a value backup_schedule_get
# would not accept, so the file never holds one the two sides read differently.
backup_schedule_set() {
	local key="${1:-}"
	local value="${2:-}"
	local file tmp current='{}'

	case "$key" in
	enabled)
		[[ "$value" == "true" || "$value" == "false" ]] || return 1
		;;
	everyHours)
		[[ -n "$value" && " $BACKUP_SCHEDULE_HOURS " == *" $value "* ]] || return 1
		;;
	keep)
		[[ "$value" =~ ^[0-9]+$ ]] && ((value >= 1 && value <= BACKUP_SCHEDULE_KEEP_MAX)) || return 1
		;;
	*)
		return 1
		;;
	esac

	file=$(backup_schedule_file)
	mkdir -p "$(dirname "$file")"
	if [[ -f "$file" ]] && jq -e 'type == "object"' "$file" >/dev/null 2>&1; then
		current=$(cat "$file")
	fi
	tmp="${file}.tmp.$$"
	if printf '%s' "$current" | jq --arg key "$key" --argjson value "$value" '.[$key] = $value' >"$tmp" 2>/dev/null; then
		mv "$tmp" "$file"
	else
		rm -f "$tmp"
		return 1
	fi
}

# One line for menus: "every 6 h, keep 8" or "off".
backup_schedule_summary() {
	if [[ "$(backup_schedule_get enabled)" != "true" ]]; then
		printf 'off'
		return 0
	fi
	printf 'every %s h, keep %s' "$(backup_schedule_get everyHours)" "$(backup_schedule_get keep)"
}

# Settings → Scheduled backups in the terminal. The same settings as the Web UI's
# Settings → Scheduled backups; the backups themselves run in the Web UI server.
backup_schedule_menu() {
	local choice value

	while true; do
		EMPTY_LINE
		ECHO_CYAN "===== Scheduled backups ===="
		ECHO_TEXT "Backs up the database of every running site on a schedule, while the Web UI runs."
		ECHO_TEXT "Kept apart from the backups Stop makes: dump-<db>-<date>-scheduled.sql in the site's dump folder."
		if ! grep -qx "${WEBUI_CONTAINER:-nginx-webui}" < <(docker ps --format '{{.Names}}' 2>/dev/null); then
			ECHO_YELLOW "The Web UI is not running, so no scheduled backups are made. Start it in System → Web UI."
		fi
		ECHO_YELLOW "[0] Return"
		ECHO_KEY_VALUE "[1] On:" "$(backup_schedule_get enabled)"
		ECHO_KEY_VALUE "[2] Every (hours):" "$(backup_schedule_get everyHours)"
		ECHO_KEY_VALUE "[3] Keep (copies per site):" "$(backup_schedule_get keep)"

		choice=$(GET_USER_INPUT "select_one_of")
		case "${choice//[[:space:]]/}" in
		0)
			return 0
			;;
		1)
			if [[ "$(backup_schedule_get enabled)" == "true" ]]; then
				backup_schedule_set enabled false && ECHO_SUCCESS "Scheduled backups turned off."
			else
				backup_schedule_set enabled true && ECHO_SUCCESS "Scheduled backups turned on."
			fi
			;;
		2)
			value=$(GET_USER_INPUT "enter" "Every how many hours (${BACKUP_SCHEDULE_HOURS// /, }): ")
			if backup_schedule_set everyHours "${value//[[:space:]]/}"; then
				ECHO_SUCCESS "A backup every ${value//[[:space:]]/} h."
			else
				ECHO_WARN_RED "Choose one of ${BACKUP_SCHEDULE_HOURS// /, }."
			fi
			;;
		3)
			value=$(GET_USER_INPUT "enter" "Copies to keep per site (1-${BACKUP_SCHEDULE_KEEP_MAX}): ")
			if backup_schedule_set keep "${value//[[:space:]]/}"; then
				ECHO_SUCCESS "Keeping the newest ${value//[[:space:]]/} scheduled copies per site."
			else
				ECHO_WARN_RED "Enter a number from 1 to ${BACKUP_SCHEDULE_KEEP_MAX}."
			fi
			;;
		*)
			ECHO_WARN_RED "Wrong option"
			;;
		esac
	done
}
