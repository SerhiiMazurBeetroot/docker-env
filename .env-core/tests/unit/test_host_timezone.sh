#!/bin/bash

unit_source "system/nginx/nginx_docker.sh"

tz_unit_dir="$(mktemp -d "${TMPDIR:-/tmp}/tz-unit.XXXXXX")"
tz_saved="${TZ-__unset__}"
unset TZ

assert_true "region/city is a zone name" is_timezone_name "Europe/Kyiv"
assert_true "three parts is a zone name" is_timezone_name "America/Argentina/Buenos_Aires"
assert_true "UTC is a zone name" is_timezone_name "UTC"
assert_true "Etc/GMT+2 is a zone name" is_timezone_name "Etc/GMT+2"
assert_false "empty is not a zone name" is_timezone_name ""
assert_false "a path is not a zone name" is_timezone_name "/etc/localtime"
assert_false "spaces are not a zone name" is_timezone_name "Europe/Kyiv extra"
assert_false "shell text is not a zone name" is_timezone_name 'Europe/$(id)'

# macOS: /etc/localtime -> /var/db/timezone/zoneinfo/Europe/Kiev
ln -s /var/db/timezone/zoneinfo/Europe/Kiev "$tz_unit_dir/mac-localtime"
assert_eq "Europe/Kiev" "$(HOST_LOCALTIME_FILE="$tz_unit_dir/mac-localtime" HOST_TIMEZONE_FILE="$tz_unit_dir/none" host_timezone)" "macOS localtime link gives the zone"

# Linux: relative link into /usr/share/zoneinfo
ln -s ../usr/share/zoneinfo/America/New_York "$tz_unit_dir/linux-localtime"
assert_eq "America/New_York" "$(HOST_LOCALTIME_FILE="$tz_unit_dir/linux-localtime" HOST_TIMEZONE_FILE="$tz_unit_dir/none" host_timezone)" "Linux localtime link gives the zone"

# Debian-style /etc/timezone when localtime is a plain file
: >"$tz_unit_dir/plain-localtime"
printf 'Europe/Berlin\n' >"$tz_unit_dir/timezone"
assert_eq "Europe/Berlin" "$(HOST_LOCALTIME_FILE="$tz_unit_dir/plain-localtime" HOST_TIMEZONE_FILE="$tz_unit_dir/timezone" host_timezone)" "/etc/timezone is used next"

# $TZ wins when it is a zone name; an odd TZ value is ignored
assert_eq "Asia/Tokyo" "$(TZ=Asia/Tokyo HOST_LOCALTIME_FILE="$tz_unit_dir/mac-localtime" host_timezone)" "TZ wins"
assert_eq "Europe/Kiev" "$(TZ=':/etc/localtime' HOST_LOCALTIME_FILE="$tz_unit_dir/mac-localtime" HOST_TIMEZONE_FILE="$tz_unit_dir/none" host_timezone)" "a TZ path is skipped"

# A bad /etc/timezone value is not passed on
printf 'not a zone; rm -rf\n' >"$tz_unit_dir/bad-timezone"
assert_eq "" "$(HOST_LOCALTIME_FILE="$tz_unit_dir/plain-localtime" HOST_TIMEZONE_FILE="$tz_unit_dir/bad-timezone" host_timezone)" "bad zone text gives nothing"

# docker_nginx_timezone writes WEBUI_TZ into the nginx .env
DIR_NGINX="$tz_unit_dir/nginx"
mkdir -p "$DIR_NGINX"
printf 'ENV_DIR=/x\n' >"$DIR_NGINX/.env"
HOST_LOCALTIME_FILE="$tz_unit_dir/mac-localtime" HOST_TIMEZONE_FILE="$tz_unit_dir/none" docker_nginx_timezone
assert_true "WEBUI_TZ is written" grep -qx 'WEBUI_TZ=Europe/Kiev' "$DIR_NGINX/.env"
HOST_LOCALTIME_FILE="$tz_unit_dir/linux-localtime" HOST_TIMEZONE_FILE="$tz_unit_dir/none" docker_nginx_timezone
assert_eq "1" "$(grep -c '^WEBUI_TZ=' "$DIR_NGINX/.env")" "WEBUI_TZ is updated, not added twice"
assert_true "new zone replaces the old one" grep -qx 'WEBUI_TZ=America/New_York' "$DIR_NGINX/.env"

rm -rf "$tz_unit_dir"
if [[ "$tz_saved" == "__unset__" ]]; then unset TZ; else export TZ="$tz_saved"; fi
unset tz_unit_dir tz_saved DIR_NGINX
