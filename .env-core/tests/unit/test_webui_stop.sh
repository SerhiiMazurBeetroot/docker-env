#!/bin/bash

# Stop in the Web UI backs up the database first, as the terminal's Stop does. A site
# without a database skips it; a failed backup still stops the site.

# SC2329: stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "system/webui/webui_projects.sh"

ws_calls=""
webui_cli_boot() { :; }
webui_select_project() { DOMAIN_NAME="$1"; }
database_auto_backup() { ws_calls+="backup "; return "${ws_backup_status:-0}"; }
docker_stop() { ws_calls+="stop "; }

DOCKER_CONTAINER_DB="blog-mysql"
webui_stop_project blog >/dev/null
assert_eq "backup stop " "$ws_calls" "a site with a database is backed up, then stopped"

ws_calls=""
ws_backup_status=1
ws_out=$(webui_stop_project blog 2>&1)
assert_eq "backup stop " "$(webui_stop_project blog >/dev/null 2>&1; printf '%s' "$ws_calls")" "a failed backup still stops the site"
assert_contains "$ws_out" "stopping anyway" "and says the backup failed"
ws_backup_status=0

ws_calls=""
DOCKER_CONTAINER_DB=""
webui_stop_project app >/dev/null
assert_eq "stop " "$ws_calls" "a site without a database is only stopped"

unset -f webui_cli_boot webui_select_project database_auto_backup docker_stop
