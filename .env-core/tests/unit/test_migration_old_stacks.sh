#!/bin/bash

# Before 3.0.0 the shared stacks lived in .env-core/<service>. update_system_2_0_8 removes
# those folders on upgrade, for every version below 3.0.0 (release 2.0.4 saved 2.0.3,
# releases 2.0.5-2.0.7 saved 2.0.4). It must be safe to repeat and must not move the shell.

unit_source "core/migration/core_migration.sh"
unit_source "core/migration/v.2.0.8.sh"

# Never let the test reach the real repo or Docker: point ENV_DIR at a temp install and
# stub docker (the old stack shares the compose project name "nginx" with the live one).
REAL_ENV_DIR="$ENV_DIR"
ENV_DIR="$UNIT_TMP/old-install"
DOCKER_CALLS="$UNIT_TMP/docker-calls.log"
docker() { printf '%s | %s\n' "$*" "$PWD" >>"$DOCKER_CALLS"; }
DOCKER_COMPOSE_CMD="docker compose"

mkdir -p "$ENV_DIR/.env-core/nginx/certs-root" "$ENV_DIR/.env-core/ngrok"
echo "root" >"$ENV_DIR/.env-core/nginx/certs-root/rootCA.pem"
printf 'services: {}\n' >"$ENV_DIR/.env-core/ngrok/docker-compose.yml"
start_dir="$PWD"
old_ngrok_dir=$(cd "$ENV_DIR/.env-core/ngrok" && pwd)

update_system_2_0_8 >/dev/null 2>&1
assert_false "old nginx folder is removed" test -d "$ENV_DIR/.env-core/nginx"
assert_false "old ngrok folder is removed" test -d "$ENV_DIR/.env-core/ngrok"
assert_eq "1" "$(grep -c 'compose down' "$DOCKER_CALLS")" "compose down runs only where a compose file is left"
assert_eq "$old_ngrok_dir" "$(cut -d'|' -f2 "$DOCKER_CALLS" | tr -d ' ')" "compose down runs inside the old folder"
assert_eq "$start_dir" "$PWD" "the shell stays in its directory"

: >"$DOCKER_CALLS"
assert_eq "" "$(update_system_2_0_8 2>&1)" "a second run does nothing"
assert_eq "" "$(cat "$DOCKER_CALLS")" "a second run calls no docker"

# The version gate in env_migration: every pre-3.0.0 version gets the cleanup.
for saved in 2.0.3 2.0.4 2.0.7; do
	assert_true "cleanup runs for saved version $saved" version_lt "$saved" "3.0.0"
done
assert_false "cleanup is skipped for 3.0.0" version_lt "3.0.0" "3.0.0"

unset -f docker
ENV_DIR="$REAL_ENV_DIR"
unset REAL_ENV_DIR DOCKER_CALLS start_dir old_ngrok_dir saved
