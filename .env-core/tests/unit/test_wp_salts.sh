#!/bin/bash

unit_source "project/setup/env_file.sh"

salts_unit_file="$(mktemp "${TMPDIR:-/tmp}/wp-salts.XXXXXX")"
# No final newline, and one key already set: it must stay as it is.
printf "WP_ENV='development'\nNONCE_SALT='keep-me'" >"$salts_unit_file"

env_add_wp_salts "$salts_unit_file"
assert_eq "0" "$?" "salts are added"
assert_eq "WP_ENV='development'" "$(head -n 1 "$salts_unit_file")" "the last line is not glued to a new key"
assert_eq "NONCE_SALT='keep-me'" "$(grep '^NONCE_SALT=' "$salts_unit_file")" "a key already set is kept"
assert_eq "8" "$(grep -cE "^(AUTH|SECURE_AUTH|LOGGED_IN|NONCE)_(KEY|SALT)=" "$salts_unit_file")" "every salt key is present once"
assert_eq "7" "$(grep -cE "^[A-Z_]+='[A-Za-z0-9]{64}'$" "$salts_unit_file")" "new values are 64 letters and digits"
assert_eq "1" "$(env_file_value AUTH_KEY "$salts_unit_file" | grep -cE '^[A-Za-z0-9]{64}$')" "the value reads back unquoted"

salts_unit_before="$(cat "$salts_unit_file")"
env_add_wp_salts "$salts_unit_file"
assert_eq "$salts_unit_before" "$(cat "$salts_unit_file")" "a second run changes nothing"

env_add_wp_salts "${salts_unit_file}.missing"
assert_eq "0" "$?" "a missing file is skipped"

assert_eq "1" "$(project_field flags bedrock | grep -c 'CREATE_WP_SALTS=1')" "Bedrock creates turn the salts on"

rm -f "$salts_unit_file"
unset salts_unit_file salts_unit_before
