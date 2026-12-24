#!/bin/bash

# Extra services per site (sh/project/tools/services/services.sh).
# In a subshell where Docker is stubbed: the stubs must not reach the tests after this one.
# SC2329: the stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "project/docker/docker_helpers.sh"
unit_source "project/setup/env_file.sh"
unit_source "project/tools/limits/limits.sh"
unit_source "project/tools/services/services.sh"

svc_saved_data="$DIR_DATA"
DIR_DATA="$UNIT_TMP/services data"
DOMAIN_NAME="blog"
DOMAIN_FULL="dev.blog.local"
PROJECT_TYPE="wordpress"
DB_TYPE="MYSQL"
DOCKER_CONTAINER_DB="blog-mysql"
PROJECT_ROOT_DIR="$UNIT_TMP/services site"
PROJECT_DOCKER_DIR="$PROJECT_ROOT_DIR/docker"
mkdir -p "$PROJECT_DOCKER_DIR"
: >"$PROJECT_DOCKER_DIR/docker-compose.yml"
printf 'DB_USER=cms\n' >"$PROJECT_DOCKER_DIR/.env"
svc_file=$(site_services_file)
svc_get() { jq -c "$1" "$svc_file"; }

# --- The file ---
assert_eq "none" "$(site_services_summary)" "no file: none"
assert_eq "" "$(site_services_hosts)" "no file: no hosts"
site_services_write minio on
site_services_write adminer on
assert_eq "Adminer, MinIO (Silo)" "$(site_services_summary)" "two on"
assert_eq '["blog-adminer","blog-minio"]' "$(svc_get '.services | keys')" "their containers"
assert_eq '{"blog_minio_data":{"name":"blog_minio_data"}}' "$(svc_get '.volumes')" "a volume only for the one with data"
assert_eq "dev.blog.local.adminer dev.blog.local.minio" "$(site_services_hosts | sort | tr '\n' ' ' | sed 's/ $//')" "host names"
assert_contains "$(site_services_urls)" "DOMAIN_ADMINER"$'\t'"https://dev.blog.local.adminer/?server=blog-mysql&username=root" "Adminer opens on the site's database"
assert_eq '{"dev.blog.local.minio":{"/":{"port":9000},"/minio/ui/":{"port":9001,"dest":"/"}}}' \
	"$(jq -r '.services["blog-minio"].environment.VIRTUAL_HOST_MULTIPORTS' "$svc_file")" "S3 and its console on one address"
svc_key=$(svc_get '.services["blog-minio"].environment.MINIO_ROOT_PASSWORD')
assert_eq "26" "${#svc_key}" "a password of 24 characters"
site_services_write memcached on
assert_eq "$svc_key" "$(svc_get '.services["blog-minio"].environment.MINIO_ROOT_PASSWORD')" "another service does not change it"
site_services_write minio off
assert_eq "null" "$(svc_get '.volumes')" "off: its volume is no longer named"
assert_eq '["adminer","memcached"]' "$(svc_get '."x-docker-env" | keys')" "the others stay"
site_services_write adminer off
site_services_write memcached off
assert_false "none left: no file" test -e "$svc_file"
assert_eq "https://dev.blog.local.adminer/?pgsql=blog-postgres&username=cms" \
	"$(DB_TYPE=POSTGRES DOCKER_CONTAINER_DB=blog-postgres site_services_part adminer | jq -r '."x-docker-env".adminer.url')" "Adminer for PostgreSQL"
assert_false "a name with a slash is refused" site_services_file "../blog"
assert_eq "blog_meilisearch_data blog_minio_data " "$(site_services_volumes | tr '\n' ' ')" "volumes to delete with the site"

# --- Info ---
site_services_write meilisearch on
svc_info=$(site_services_info)
assert_eq '["meilisearch"]' "$(jq -c '[.services[] | select(.on) | .id]' <<<"$svc_info")" "info: which are on"
assert_eq '["Host","Browser","Master key"]' "$(jq -c '.services[] | select(.on) | [.connect[].name]' <<<"$svc_info")" "info: how to connect"
assert_eq "[]" "$(jq -c '[.services[] | select(.on | not) | .connect[]]' <<<"$svc_info")" "info: nothing for one that is off"
assert_contains "$(jq -r '.services[] | select(.id == "memcached") | .note' <<<"$svc_info")" "memcached extension" "PHP needs an extension"
assert_eq '"This site has no database."' "$(DB_TYPE=0 site_services_info | jq -c '.services[] | select(.id == "adminer") | .blocked')" "no database, no Adminer"

# --- Every compose command gets the file ---
svc_saved_compose="${DOCKER_COMPOSE_CMD:-}"
DOCKER_COMPOSE_CMD="svc_compose"
svc_args() (
	docker() { [[ "$1" == "info" ]] && echo "8 8392994816"; }
	svc_compose() {
		[[ "$*" == *"config --format json" && "$1" != "show" ]] && { printf '{"services":{"app":{},"blog-meilisearch":{}}}'; return 0; }
		shift 2
		printf '[%s]' "$@"
	}
	"$@"
)
svc_base="[-f][$PROJECT_DOCKER_DIR/docker-compose.yml]"
svc_extra="[-f][$svc_file]"
assert_eq "${svc_base}${svc_extra}[up][-d]" "$(svc_args docker_compose_runner "up -d")" "up"
assert_eq "${svc_base}${svc_extra}[down]" "$(svc_args docker_compose_runner "down")" "down removes them too"
assert_eq "${svc_base}${svc_extra}[ps][-aq]" "$(svc_args docker_compose_output "ps -aq")" "ps"
site_limits_save 2 ""
assert_eq "${svc_base}${svc_extra}[-f][$DIR_DATA/limits/blog.compose.yml][up][-d]" "$(svc_args docker_compose_runner "up -d")" "with limits: both"
assert_eq "2" "$(jq '.services["blog-meilisearch"].cpus' "$DIR_DATA/limits/blog.compose.yml")" "limits are for them too"
site_limits_remove
mkdir -p "$UNIT_TMP/services nginx"
assert_eq "[up][-d]" "$(svc_args docker_compose_runner "up -d" "$UNIT_TMP/services nginx")" "another folder does not get them"
printf 'COMPOSE_FILE=a.yml\n' >"$PROJECT_DOCKER_DIR/.env"
assert_eq "[up][-d]" "$(svc_args docker_compose_runner "up -d")" "COMPOSE_FILE in .env: the site's own choice stays"
rm -f "$PROJECT_DOCKER_DIR/.env"
DOCKER_COMPOSE_CMD="$svc_saved_compose"
site_services_write meilisearch off

# --- Turning one on and off ---
# svc_set <running 0|1> <up exit code> <config> <args>...: what ran, then the exit code
SVC_CALLS="$UNIT_TMP/services-calls"
svc_set() (
	running="$1" code="$2" svc_config="$3"
	shift 3
	: >"$SVC_CALLS"
	container_is_running() { ((running)); }
	docker_compose_output() { printf '%s' "$svc_config"; }
	docker_compose_runner() {
		echo "$1" >>"$SVC_CALLS"
		[[ "$1" == up* ]] && return "$code"
		return 0
	}
	docker_nginx_restart() { echo nginx >>"$SVC_CALLS"; }
	site_services_hosts_add() { echo hosts >>"$SVC_CALLS"; }
	site_services_set "$@" >/dev/null 2>&1
	echo "exit $?" >>"$SVC_CALLS"
	tr '\n' '|' <"$SVC_CALLS"
)
svc_cfg='{"services":{"blog-wordpress":{}}}'
assert_eq "up -d --no-deps blog-minio|hosts|nginx|exit 0|" "$(svc_set 1 0 "$svc_cfg" minio on)" "running site: only that container starts"
assert_eq "exit 0|" "$(svc_set 1 0 "$svc_cfg" minio on)" "already on: nothing runs"
assert_eq "up -d --no-deps blog-memcached|hosts|exit 0|" "$(svc_set 1 0 "$svc_cfg" memcached on)" "no page: Nginx is left alone"
assert_eq "hosts|exit 0|" "$(svc_set 0 0 "$svc_cfg" adminer on)" "stopped site: it waits for the start"
assert_eq "rm -s -f blog-minio|exit 0|" "$(svc_set 1 0 "$svc_cfg" minio off)" "off: only that container goes"
assert_eq "up -d --no-deps blog-meilisearch|rm -s -f blog-meilisearch|exit 1|" "$(svc_set 1 1 "$svc_cfg" meilisearch on)" "a failed start is cleaned up"
assert_eq "Adminer, Memcached" "$(site_services_summary)" "and it is off again"
site_services_remove_file
assert_eq "exit 1|" "$(svc_set 1 0 '{"services":{"blog-minio":{}}}' minio on)" "the site has its own: refused"
assert_eq "exit 1|" "$(svc_set 1 0 '{"services":{"x":{"container_name":"blog-minio"}}}' minio on)" "also by container name"
assert_eq "exit 1|" "$(svc_set 1 0 "" minio on)" "no readable compose file: refused"
assert_eq "exit 1|" "$(svc_set 1 0 "$svc_cfg" mongo on)" "an unknown service"
assert_eq "exit 1|" "$(svc_set 1 0 "$svc_cfg" minio maybe)" "neither on nor off"
assert_false "nothing refused is saved" test -e "$svc_file"

DIR_DATA="$svc_saved_data"
unset -f svc_get svc_args svc_set
unset svc_saved_data svc_file svc_key svc_info svc_saved_compose svc_base svc_extra svc_cfg SVC_CALLS
unset DOMAIN_NAME DOMAIN_FULL PROJECT_TYPE DB_TYPE DOCKER_CONTAINER_DB PROJECT_ROOT_DIR PROJECT_DOCKER_DIR
