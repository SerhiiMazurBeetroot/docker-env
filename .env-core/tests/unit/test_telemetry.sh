#!/bin/bash

unit_source "core/telemetry.sh"

# Run as on a user's machine, whatever the test runner's own environment is.
tel_saved_running="${TEST_RUNNING-}" tel_saved_ci="${CI-}" tel_saved_dnt="${DO_NOT_TRACK-}" tel_saved_off="${DOCKER_ENV_TELEMETRY-}"
unset CI DO_NOT_TRACK DOCKER_ENV_TELEMETRY
TEST_RUNNING=0
export TELEMETRY_FILE="$UNIT_TMP/telemetry.json"
export FILE_INSTANCES="$UNIT_TMP/telemetry-instances.json"
rm -f "$TELEMETRY_FILE"
printf '%s\n' '{"sites":[{"project_type":"wordpress","domain_name":"secret-client"},{"project_type":"wordpress"},{"project_type":"nextjs"}]}' >"$FILE_INSTANCES"

TEL_SENT=""
TEL_CURL_FAIL=0
curl() {
	if [[ "$TEL_CURL_FAIL" == "1" ]]; then return 7; fi
	local prev="" arg
	for arg in "$@"; do
		[[ "$prev" == "--data" ]] && TEL_SENT="$arg"
		prev="$arg"
	done
}

# No address: nothing is sent, even when on.
DOCKER_ENV_TELEMETRY_URL=""
assert_false "off without a report address" telemetry_enabled
telemetry_daily cli
assert_eq "" "$TEL_SENT" "nothing sent without a report address"

export DOCKER_ENV_TELEMETRY_URL="https://telemetry.example.test/v1/report"
assert_true "on by default" telemetry_enabled
assert_eq "on" "$(telemetry_status_text)" "status says on"

# Each way to turn it off.
DOCKER_ENV_TELEMETRY=false
assert_false "DOCKER_ENV_TELEMETRY=false turns it off" telemetry_enabled
DOCKER_ENV_TELEMETRY=0
assert_false "DOCKER_ENV_TELEMETRY=0 turns it off" telemetry_enabled
unset DOCKER_ENV_TELEMETRY
DO_NOT_TRACK=1
assert_false "DO_NOT_TRACK=1 turns it off" telemetry_enabled
unset DO_NOT_TRACK
CI=true
assert_false "CI runs never send" telemetry_enabled
unset CI
TEST_RUNNING=1
assert_false "test runs never send" telemetry_enabled
TEST_RUNNING=0
telemetry_toggle off
assert_false "Settings toggle turns it off" telemetry_enabled
assert_eq "off (turned off in Settings)" "$(telemetry_status_text)" "status gives the reason"
telemetry_daily cli
assert_eq "" "$TEL_SENT" "nothing sent when off"
telemetry_toggle on
assert_true "Settings toggle turns it back on" telemetry_enabled

# The report.
telemetry_daily cli
assert_true "report sent" test -n "$TEL_SENT"
assert_eq "cli" "$(jq -r .source <<<"$TEL_SENT")" "source"
assert_eq '{"nextjs":1,"wordpress":2}' "$(jq -c '.sites' <<<"$TEL_SENT")" "site counts per type"
assert_true "random install id" grep -Eq '^[0-9a-f-]{36}$' <<<"$(jq -r .id <<<"$TEL_SENT")"
assert_eq "id,version,source,os,arch,sites" "$(jq -r 'keys_unsorted | join(",")' <<<"$TEL_SENT")" "only the documented fields"
assert_false "no site names in the report" grep -q "secret-client" <<<"$TEL_SENT"
assert_eq "$(date -u +%F)" "$(telemetry_get sent.cli)" "day recorded"
assert_eq "$TEL_SENT" "$(jq -c .lastReport "$TELEMETRY_FILE")" "last report kept for the user to see"

first_id=$(jq -r .id <<<"$TEL_SENT")
TEL_SENT=""
telemetry_daily cli
assert_eq "" "$TEL_SENT" "once a day per source"

telemetry_daily webui
assert_eq "webui" "$(jq -r .source <<<"$TEL_SENT")" "Web UI sends its own daily report"
assert_eq "$first_id" "$(jq -r .id <<<"$TEL_SENT")" "same install id"
assert_eq "$(uname -s | tr '[:upper:]' '[:lower:]')" "$(jq -r .os <<<"$TEL_SENT")" "Web UI reports the OS the terminal saw"

# A failed send is tried again later and never fails the caller.
rm -f "$TELEMETRY_FILE"
TEL_SENT=""
TEL_CURL_FAIL=1
assert_true "failed send does not fail" telemetry_daily cli
assert_eq "" "$(telemetry_get sent.cli)" "failed send is not recorded"

# A shell opt-out is saved, so the Web UI container stops too.
DO_NOT_TRACK=1
telemetry_sync_env
unset DO_NOT_TRACK
assert_eq "false" "$(telemetry_get enabled)" "DO_NOT_TRACK is saved for the Web UI"
telemetry_toggle on
DOCKER_ENV_TELEMETRY=false
telemetry_sync_env
unset DOCKER_ENV_TELEMETRY
assert_eq "false" "$(telemetry_get enabled)" "DOCKER_ENV_TELEMETRY=false is saved for the Web UI"
telemetry_toggle on
telemetry_sync_env
assert_eq "true" "$(telemetry_get enabled)" "no opt-out in the shell leaves the setting alone"

# The notice shows once.
TEL_CURL_FAIL=0
assert_true "notice shown the first time" test -n "$(telemetry_notice)"
assert_eq "" "$(telemetry_notice)" "notice not shown again"

unset -f curl
unset TEL_SENT TEL_CURL_FAIL first_id TELEMETRY_FILE DOCKER_ENV_TELEMETRY_URL
export FILE_INSTANCES="$DIR_DATA/instances.json"
[[ -n "$tel_saved_ci" ]] && export CI="$tel_saved_ci"
[[ -n "$tel_saved_dnt" ]] && export DO_NOT_TRACK="$tel_saved_dnt"
[[ -n "$tel_saved_off" ]] && export DOCKER_ENV_TELEMETRY="$tel_saved_off"
TEST_RUNNING="$tel_saved_running"
unset tel_saved_running tel_saved_ci tel_saved_dnt tel_saved_off
