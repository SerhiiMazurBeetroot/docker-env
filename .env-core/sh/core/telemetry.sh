#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Anonymous usage statistics, on by default (like Directus), at most one report a day
# from the terminal and one from the Web UI. A report is a random install id, the
# docker-env version, OS and CPU type, and how many sites of each type exist. Never
# site names, domains, paths, IP addresses or anything from inside a site.
#
# Off with any of:
#   DOCKER_ENV_TELEMETRY=false   (environment)
#   DO_NOT_TRACK=1               (environment, the common convention)
#   Settings → TELEMETRY in the terminal menu, or Settings in the Web UI
# CI runs never send. See .env-core/docs/telemetry.md.

# Where reports go. Empty sends nothing. DOCKER_ENV_TELEMETRY_URL overrides it.
TELEMETRY_ENDPOINT_DEFAULT=""

telemetry_endpoint() {
	printf '%s' "${DOCKER_ENV_TELEMETRY_URL:-$TELEMETRY_ENDPOINT_DEFAULT}"
}

# State: enabled, install id, notice shown, last day sent per source, last report.
telemetry_file() {
	printf '%s' "${TELEMETRY_FILE:-${ENV_DIR}/.env-core/data/telemetry.json}"
}

telemetry_get() {
	local file
	file=$(telemetry_file)
	[[ -f "$file" ]] || return 0
	jq -r --arg key "$1" 'getpath($key | split(".")) | if . == null then empty else tostring end' "$file" 2>/dev/null || true
}

# telemetry_set_json <jq path> <json value>
telemetry_set_json() {
	local file tmp current='{}'
	file=$(telemetry_file)
	mkdir -p "$(dirname "$file")"
	if [[ -f "$file" ]] && jq -e 'type == "object"' "$file" >/dev/null 2>&1; then
		current=$(cat "$file")
	fi
	tmp="${file}.tmp.$$"
	if printf '%s' "$current" | jq --arg key "$1" --argjson value "$2" 'setpath($key | split("."); $value)' >"$tmp" 2>/dev/null; then
		mv "$tmp" "$file"
		chmod 600 "$file" 2>/dev/null || true
	else
		rm -f "$tmp"
		return 1
	fi
}

_telemetry_falsy() {
	case "$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]')" in
	0 | false | off | no) return 0 ;;
	*) return 1 ;;
	esac
}

# Why reports are off, empty when they are on.
telemetry_off_reason() {
	if _telemetry_falsy "${DOCKER_ENV_TELEMETRY:-}"; then
		printf 'DOCKER_ENV_TELEMETRY=%s' "$DOCKER_ENV_TELEMETRY"
	elif [[ -n "${DO_NOT_TRACK:-}" ]] && ! _telemetry_falsy "${DO_NOT_TRACK}"; then
		printf 'DO_NOT_TRACK=%s' "$DO_NOT_TRACK"
	elif [[ -n "${CI:-}" ]] && ! _telemetry_falsy "${CI}"; then
		printf 'CI run'
	elif [[ "${TEST_RUNNING:-0}" == "1" ]]; then
		printf 'test run'
	elif [[ "$(telemetry_get enabled)" == "false" ]]; then
		printf 'turned off in Settings'
	elif [[ -z "$(telemetry_endpoint)" ]]; then
		printf 'no report address in this copy'
	elif ! command -v curl >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
		printf 'curl or jq missing'
	fi
}

telemetry_enabled() {
	[[ -z "$(telemetry_off_reason)" ]]
}

# telemetry_toggle on|off
telemetry_toggle() {
	case "${1:-}" in
	on) telemetry_set_json enabled true ;;
	off) telemetry_set_json enabled false ;;
	*) return 1 ;;
	esac
}

_telemetry_new_id() {
	local id=""
	if command -v uuidgen >/dev/null 2>&1; then
		id=$(uuidgen 2>/dev/null || true)
	elif [[ -r /proc/sys/kernel/random/uuid ]]; then
		id=$(cat /proc/sys/kernel/random/uuid)
	fi
	if [[ -z "$id" ]]; then
		id=$(od -An -tx1 -N16 /dev/urandom | tr -d ' \n' |
			sed -E 's/^(.{8})(.{4})(.{4})(.{4})(.{12})$/\1-\2-\3-\4-\5/')
	fi
	printf '%s' "$id" | tr '[:upper:]' '[:lower:]'
}

# Random id made on first use. It says nothing about the machine or the person.
telemetry_install_id() {
	local id
	id=$(telemetry_get id)
	if [[ ! "$id" =~ ^[0-9a-f-]{36}$ ]]; then
		id=$(_telemetry_new_id)
		telemetry_set_json id "\"$id\"" || return 1
	fi
	printf '%s' "$id"
}

telemetry_version() {
	if [[ -n "${CORE_VERSION:-}" ]]; then
		printf '%s' "$CORE_VERSION"
		return 0
	fi
	grep -m1 '^export CORE_VERSION=' "${ENV_DIR}/setup.sh" 2>/dev/null | cut -d= -f2 | tr -d "\"' \r"
}

# The report, as one line of JSON. source is cli or webui.
telemetry_payload() {
	local source="$1"
	local instances="${FILE_INSTANCES:-${ENV_DIR}/.env-core/data/instances.json}"
	local os arch sites='{}'

	if [[ "$source" == "cli" ]]; then
		os=$(uname -s | tr '[:upper:]' '[:lower:]')
		arch=$(uname -m)
		# The Web UI runs in a Linux container, so it reports the OS the terminal saw.
		telemetry_set_json host "$(jq -nc --arg os "$os" --arg arch "$arch" '{os:$os, arch:$arch}')" || true
	else
		os=$(telemetry_get host.os)
		arch=$(telemetry_get host.arch)
	fi

	if [[ -f "$instances" ]]; then
		sites=$(jq -c '[.sites[]?.project_type // empty] | group_by(.) | map({(.[0]): length}) | add // {}' "$instances" 2>/dev/null || echo '{}')
	fi

	jq -nc \
		--arg id "$(telemetry_install_id)" \
		--arg version "$(telemetry_version)" \
		--arg source "$source" \
		--arg os "${os:-unknown}" \
		--arg arch "${arch:-unknown}" \
		--argjson sites "$sites" \
		'{id:$id, version:$version, source:$source, os:$os, arch:$arch, sites:$sites}'
}

# Send today's report for a source, once. Never fails and never prompts.
telemetry_daily() {
	local source="${1:-cli}"
	local today payload

	telemetry_enabled || return 0
	[[ "$source" == "cli" || "$source" == "webui" ]] || return 0

	today=$(date -u +%F)
	[[ "$(telemetry_get "sent.${source}")" != "$today" ]] || return 0

	payload=$(telemetry_payload "$source") || return 0
	if curl -fsS --max-time 5 -A 'docker-env-telemetry' \
		-H 'Content-Type: application/json' \
		--data "$payload" "$(telemetry_endpoint)" >/dev/null 2>&1; then
		telemetry_set_json "sent.${source}" "\"$today\"" || true
		telemetry_set_json lastReport "$payload" || true
	fi
	return 0
}

# The Web UI runs in a container that does not see the shell environment. When the
# shell says no, save that, so the Web UI stops sending too. Turn it back on in Settings.
telemetry_sync_env() {
	if _telemetry_falsy "${DOCKER_ENV_TELEMETRY:-}" ||
		{ [[ -n "${DO_NOT_TRACK:-}" ]] && ! _telemetry_falsy "${DO_NOT_TRACK}"; }; then
		[[ "$(telemetry_get enabled)" == "false" ]] || telemetry_toggle off || true
	fi
}

# Terminal: start today's report in the background, so the menu never waits.
telemetry_daily_background() {
	telemetry_sync_env
	telemetry_enabled || return 0
	(telemetry_daily cli) >/dev/null 2>&1 </dev/null &
	disown 2>/dev/null || true
}

# Shown once in the terminal, the first time a report would be sent.
telemetry_notice() {
	telemetry_enabled || return 0
	[[ "$(telemetry_get noticeShown)" != "true" ]] || return 0

	EMPTY_LINE
	ECHO_INFO "Anonymous usage statistics"
	ECHO_GREEN "docker-env sends one small report a day: a random install id, the version, OS,"
	ECHO_GREEN "and how many sites of each type you have. No names, domains, paths or site data."
	ECHO_GREEN "Turn it off in Settings, or set DOCKER_ENV_TELEMETRY=false. Details: .env-core/docs/telemetry.md"
	EMPTY_LINE
	telemetry_set_json noticeShown true || true
}

# For the terminal Settings menu.
telemetry_status_text() {
	local reason
	reason=$(telemetry_off_reason)
	if [[ -z "$reason" ]]; then
		printf 'on'
	else
		printf 'off (%s)' "$reason"
	fi
}

telemetry_settings_toggle() {
	if [[ "$(telemetry_get enabled)" == "false" ]]; then
		telemetry_toggle on
		ECHO_SUCCESS "Usage statistics turned on."
	else
		telemetry_toggle off
		ECHO_SUCCESS "Usage statistics turned off. Nothing more is sent."
	fi
	local reason
	reason=$(telemetry_off_reason)
	if [[ -n "$reason" && "$reason" != "turned off in Settings" ]]; then
		ECHO_YELLOW "Still off: ${reason}"
	fi
}
