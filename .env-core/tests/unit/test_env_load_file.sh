#!/bin/bash

unit_source "core/core_security.sh"

env_unit_file="$(mktemp "${TMPDIR:-/tmp}/env-load.XXXXXX")"
cat >"$env_unit_file" <<'ENVFILE'
MYSQL_DATABASE='db'
DB_NAME="${MYSQL_DATABASE}"
DB_PLAIN=${MYSQL_DATABASE}
DB_LITERAL='${MYSQL_DATABASE}'
DB_MISSING="${ENV_UNIT_NOT_SET}"
DB_MIXED="pre-${MYSQL_DATABASE}"
DB_CMD="$(echo hacked)"
ENVFILE

unset ENV_UNIT_NOT_SET
env_load_file "$env_unit_file"

assert_eq "db" "$DB_NAME" "double-quoted \${NAME} takes NAME's value"
assert_eq "db" "$DB_PLAIN" "unquoted \${NAME} takes NAME's value"
assert_eq '${MYSQL_DATABASE}' "$DB_LITERAL" "single-quoted value stays literal"
assert_eq "" "$DB_MISSING" "unknown name expands to empty"
assert_eq 'pre-${MYSQL_DATABASE}' "$DB_MIXED" "only a whole \${NAME} value is expanded"
assert_eq '$(echo hacked)' "$DB_CMD" "command text is never run"

rm -f "$env_unit_file"
unset env_unit_file MYSQL_DATABASE DB_NAME DB_PLAIN DB_LITERAL DB_MISSING DB_MIXED DB_CMD
