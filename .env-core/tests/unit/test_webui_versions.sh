#!/bin/bash

# SC2329: the docker / catalog stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "project/setup/versions/catalog.sh"
unit_source "core/migration/core_migration.sh"
unit_source "system/webui/webui_adopt.sh"
unit_source "system/webui/webui_versions.sh"

assert_eq "PHP_VERSION WP_VERSION" "$(webui_version_keys wordpress | tr '\n' ' ' | sed 's/ $//')" "WordPress: PHP and WordPress"
assert_eq "NODE_VERSION" "$(webui_version_keys nextjs)" "Next.js: Node"
assert_eq "" "$(webui_version_keys laravel)" "work-in-progress types have none yet"
assert_true "Directus only moves forward" webui_version_forward_only DIRECTUS_VERSION
assert_false "PHP can go back" webui_version_forward_only PHP_VERSION

# --- writing keeps the quotes ---------------------------------------------------

env_file="$UNIT_TMP/versions/.env"
mkdir -p "$(dirname "$env_file")"
printf "COMPOSE_PROJECT_NAME='blog'\nWP_VERSION='6.8.3'\nPHP_VERSION=8.2\n" >"$env_file"
webui_version_write "$env_file" WP_VERSION 7.1.5
webui_version_write "$env_file" PHP_VERSION 8.4
assert_eq "WP_VERSION='7.1.5'" "$(grep '^WP_VERSION=' "$env_file")" "single quotes kept"
assert_eq "PHP_VERSION=8.4" "$(grep '^PHP_VERSION=' "$env_file")" "unquoted stays unquoted"
assert_eq "COMPOSE_PROJECT_NAME='blog'" "$(head -n 1 "$env_file")" "other lines untouched"

# --- set: checks, backup, rebuild, rollback --------------------------------------

PROJECT_TYPE=wordpress
PROJECT_DOCKER_DIR="$(dirname "$env_file")"
DOMAIN_NAME=blog
DOCKER_CONTAINER_APP=blog-wordpress
DOCKER_CONTAINER_DB=blog-mysql
printf "WP_VERSION='6.8.3'\nPHP_VERSION='8.2'\n" >"$env_file"
CALLS="$UNIT_TMP/versions/calls"

version_catalog_has() {
	case "$1:$2" in
	php:8.2 | php:8.3 | php:8.4 | wordpress:6.8.3 | wordpress:7.1.5 | directus:11.17.4 | directus:12.7.0) return 0 ;;
	*) return 1 ;;
	esac
}
version_catalog_wordpress_php() { [[ "$1:$2" != "6.8.3:8.4" ]]; }
container_is_running() { return 0; }
webui_db_backup() { echo backup >>"$CALLS"; }
docker_images_require() { echo images >>"$CALLS"; }
docker_rebuild() { echo "rebuild $(grep -h '^PHP_VERSION=' "$env_file")" >>"$CALLS"; }
docker_restart() { echo restart >>"$CALLS"; }
wait_for_wp_core() { return 0; }
docker() { echo "docker $*" >>"$CALLS"; }

: >"$CALLS"
assert_false "unknown version is refused" webui_version_set PHP_VERSION=7.0
assert_false "a key of another type is refused" webui_version_set NODE_VERSION=22
assert_false "a WordPress/PHP pair without an image is refused" webui_version_set PHP_VERSION=8.4
assert_false "no change is refused" webui_version_set PHP_VERSION=8.2
assert_false "a broken value is refused" webui_version_set 'PHP_VERSION=8.2;rm'
assert_eq "" "$(cat "$CALLS")" "refusals touch nothing"
assert_eq "PHP_VERSION='8.2'" "$(grep '^PHP_VERSION=' "$env_file")" "file unchanged after refusals"

assert_true "PHP change" webui_version_set PHP_VERSION=8.3
assert_eq "images rebuild PHP_VERSION='8.3' restart" "$(tr '\n' ' ' <"$CALLS" | sed 's/ $//')" "PHP: no backup, check images, rebuild"
assert_false "no leftover copy" test -f "${env_file}.before-version-change"

: >"$CALLS"
assert_true "WordPress change" webui_version_set WP_VERSION=7.1.5 PHP_VERSION=8.4
assert_true "backed up first" grep -qx backup "$CALLS"
assert_eq "backup" "$(head -n 1 "$CALLS")" "backup before anything else"
assert_true "database schema updated" grep -q "docker exec -i -e XDEBUG_MODE=off blog-wordpress wp core update-db --allow-root" "$CALLS"
assert_eq "WP_VERSION='7.1.5'" "$(grep '^WP_VERSION=' "$env_file")" "new WordPress saved"

: >"$CALLS"
docker_rebuild() {
	echo "rebuild $(grep -h '^PHP_VERSION=' "$env_file")" >>"$CALLS"
	grep -q "8.4" "$env_file"   # the new version (8.3) fails to build, the old one (8.4) works
}
assert_false "a failed build is reported" webui_version_set PHP_VERSION=8.3
assert_eq "rebuild PHP_VERSION='8.4'" "$(grep '^rebuild' "$CALLS" | tail -n 1)" "rolled back and rebuilt with the old version"
assert_eq "PHP_VERSION='8.4'" "$(grep '^PHP_VERSION=' "$env_file")" "previous version back in the file"
assert_eq "2" "$(grep -c '^rebuild' "$CALLS")" "new version, then the old one again"

: >"$CALLS"
docker_images_require() { echo images >>"$CALLS"; return 1; }
assert_false "a missing image stops it" webui_version_set PHP_VERSION=8.3
assert_false "nothing rebuilt" grep -q rebuild "$CALLS"
assert_eq "PHP_VERSION='8.4'" "$(grep '^PHP_VERSION=' "$env_file")" "file put back"

PROJECT_TYPE=directus
printf "DIRECTUS_VERSION='12.7.0'\n" >"$env_file"
assert_false "Directus can not go back" webui_version_set DIRECTUS_VERSION=11.17.4
container_is_running() { return 1; }
printf "DIRECTUS_VERSION='11.17.4'\n" >"$env_file"
assert_false "a database change needs the site running" webui_version_set DIRECTUS_VERSION=12.7.0

unset -f version_catalog_has version_catalog_wordpress_php container_is_running webui_db_backup \
	docker_images_require docker_rebuild docker_restart wait_for_wp_core docker
unset PROJECT_TYPE PROJECT_DOCKER_DIR DOMAIN_NAME DOCKER_CONTAINER_APP DOCKER_CONTAINER_DB CALLS env_file
