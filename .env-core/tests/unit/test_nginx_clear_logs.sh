#!/bin/bash

# system/nginx/nginx_helpers.sh: clear_nginx_logs empties big logs (healthcheck) or,
# with 0, every log that has content (Clear logs in the terminal and the Web UI).

unit_source "core/disk_helpers.sh"
unit_source "system/nginx/nginx_helpers.sh"

ncl_saved_nginx="${DIR_NGINX:-}"
DIR_NGINX="$UNIT_TMP/nginx-clear"
mkdir -p "$DIR_NGINX/logs"

head -c 2097152 /dev/zero >"$DIR_NGINX/logs/access.log"
printf 'small\n' >"$DIR_NGINX/logs/error.log"
clear_nginx_logs >/dev/null
assert_eq "0" "$(wc -c <"$DIR_NGINX/logs/access.log" | tr -d ' ')" "a log over 1 MB is emptied"
assert_eq "6" "$(wc -c <"$DIR_NGINX/logs/error.log" | tr -d ' ')" "a small log is kept by default"

clear_nginx_logs 0 >/dev/null
assert_eq "0" "$(wc -c <"$DIR_NGINX/logs/error.log" | tr -d ' ')" "0 empties every log"
assert_true "the files stay for Nginx to write to" test -f "$DIR_NGINX/logs/error.log"

rm -rf "$DIR_NGINX/logs"
assert_true "no logs folder is fine" clear_nginx_logs 0

DIR_NGINX="$ncl_saved_nginx"
