#!/bin/bash

unit_source "core/available_projects.sh"
unit_source "core/core_security.sh"
unit_source "project/instances/instances.sh"
unit_source "system/webui/webui_adopt.sh"

adopt_saved_env_dir="$ENV_DIR"
adopt_saved_instances="$FILE_INSTANCES"
export ENV_DIR="$UNIT_TMP/adopt-env"
export FILE_INSTANCES="$UNIT_TMP/adopt-instances.json"
printf '%s\n' '{"sites":[{"port":3310,"status":"active","domain_name":"blog","domain_full":"dev.blog.local","db_name":"db","db_type":"MYSQL","project_type":"wordpress","port_front":5010}]}' >"$FILE_INSTANCES"

ADOPT_RUNNING=""
webui_cli_boot() { :; }
docker() { [[ "$1" == "ps" ]] && printf '%s\n' $ADOPT_RUNNING; }

adopt_site() {
	local type="$1" folder="$2" rel="$3"
	mkdir -p "$ENV_DIR/$type/$folder/$rel"
	printf 'services: {}\n' >"$ENV_DIR/$type/$folder/$rel/docker-compose.yml"
	cat >"$ENV_DIR/$type/$folder/$rel/.env"
}

# A Directus site whose row was removed.
adopt_site directus dev.pre-bit.local docker <<'ENV'
COMPOSE_PROJECT_NAME='dev_pre_bit_local'
PORT=3320
PORT_FRONT=5020
DOMAIN_NAME='pre-bit'
POSTGRES_DB="directus"
ENV
assert_true "adds the site" webui_adopt_site directus dev.pre-bit.local
assert_eq '{"port":3320,"status":"inactive","domain_name":"pre-bit","domain_full":"dev.pre-bit.local","db_name":"directus","db_type":"POSTGRES","project_type":"directus","port_front":5020,"versions":{}}' \
	"$(jq -c '.sites[1]' "$FILE_INSTANCES")" "row from the site's .env"
assert_false "not added twice" webui_adopt_site directus dev.pre-bit.local
assert_eq "2" "$(jq '.sites | length' "$FILE_INSTANCES")" "still two rows"

# A local Next.js site: only PORT_FRONT, running.
adopt_site nextjs dev.shop.local docker <<'ENV'
VIRTUAL_HOST='dev.shop.local'
PORT_FRONT=3313
ENV
ADOPT_RUNNING="shop-nextjs"
assert_true "adds a local Next.js site" webui_adopt_site nextjs dev.shop.local
assert_eq "shop 3313 3313 active 0" "$(jq -r '.sites[2] | "\(.domain_name) \(.port) \(.port_front) \(.status) \(.db_type)"' "$FILE_INSTANCES")" \
	"name from the folder, port from PORT_FRONT, running"
ADOPT_RUNNING=""

# Refused.
adopt_site wordpress dev.copy.local wp-docker <<'ENV'
PORT=3310
DOMAIN_NAME='copy'
MYSQL_DATABASE='db'
ENV
assert_false "port of another site is refused" webui_adopt_site wordpress dev.copy.local
mkdir -p "$ENV_DIR/php/dev.bare.local/docker"
assert_false "folder without .env is refused" webui_adopt_site php dev.bare.local
assert_false "unknown type is refused" webui_adopt_site signal-desk docker
assert_false "path in folder name is refused" webui_adopt_site directus "../dev.pre-bit.local"
assert_eq "3" "$(jq '.sites | length' "$FILE_INSTANCES")" "refused ones write nothing"

# .env values that point at other variables are not used.
assert_eq "" "$(printf 'DB_NAME="${MYSQL_DATABASE}"\n' >"$UNIT_TMP/adopt.env"; webui_adopt_env_value "$UNIT_TMP/adopt.env" DB_NAME)" "variable reference is empty"

unset -f webui_cli_boot docker adopt_site
export ENV_DIR="$adopt_saved_env_dir"
export FILE_INSTANCES="$adopt_saved_instances"
unset adopt_saved_env_dir adopt_saved_instances ADOPT_RUNNING
