#!/bin/bash

# SC2329: stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "system/webui/webui_share.sh"

sh_tmp="$UNIT_TMP/share"
mkdir -p "$sh_tmp/data"
sh_saved_data="$DIR_DATA"
DIR_DATA="$sh_tmp/data"

# --- the setting: off unless turned on ---
assert_false "off when there is no setting" share_enabled
printf '{"enabled": false}\n' >"$DIR_DATA/share.json"
assert_false "off when turned off" share_enabled
printf '{"enabled": "yes"}\n' >"$DIR_DATA/share.json"
assert_false "only true turns it on" share_enabled
printf '{"enabled": true}\n' >"$DIR_DATA/share.json"
assert_true "on when turned on" share_enabled

# --- Docker stubs: one WordPress site with its web container on the sites' network ---
docker() {
	case "$1 $2" in
	"ps --filter") printf '%s\n' blog-share blog-mysql blog-wordpress blog-phpmyadmin other-wordpress ;;
	"inspect -f")
		case "$3 ${4:-}" in
		*ExposedPorts*" blog-wordpress") printf '80/tcp\n' ;;
		*Env*" blog-wordpress") printf 'VIRTUAL_HOST=dev.blog.local\nPMA_VIRTUAL_HOST=dev.blog.local.phpmyadmin\n' ;;
		*Env*" blog-phpmyadmin") printf 'VIRTUAL_HOST=dev.blog.local.phpmyadmin\n' ;;
		*Env*" other-wordpress") printf 'VIRTUAL_HOST=dev.blog.local\n' ;;
		*Env*) printf 'MYSQL_DATABASE=wp\n' ;;
		*State.Running*) return 1 ;;
		esac
		;;
	*) return 0 ;;
	esac
}

assert_eq "blog-wordpress 80" "$(share_upstream blog dev.blog.local)" "the web container is the one with the site's address"
assert_false "no web container, no tunnel" share_upstream shop dev.shop.local

docker() {
	case "$1 $2" in
	"ps --filter") printf '%s\n' app-nextjs ;;
	"inspect -f")
		case "$3" in
		*Env*) printf 'VIRTUAL_HOST=dev.app.local\nVIRTUAL_PORT=3000\n' ;;
		esac
		;;
	esac
}
assert_eq "app-nextjs 3000" "$(share_upstream app dev.app.local)" "VIRTUAL_PORT wins over the exposed port"

# --- the WordPress plugin ---
sh_php=$(share_plugin_php abc-1.trycloudflare.com dev.blog.local)
assert_contains "$sh_php" "=== 'abc-1.trycloudflare.com'" "only requests through the public address are changed"
assert_contains "$sh_php" "'https://abc-1.trycloudflare.com'" "links use the public address"
assert_contains "$sh_php" '#^https?://dev\.blog\.local#i' "the site's address is matched as text, dots escaped"
assert_contains "$sh_php" "'https:\/\/dev.blog.local'" "addresses in JSON (escaped slashes) are replaced too"

PROJECT_ROOT_DIR="$sh_tmp/wp"
PROJECT_TYPE=wordpress
mkdir -p "$PROJECT_ROOT_DIR/wp-content"
assert_eq "$PROJECT_ROOT_DIR/wp-content/mu-plugins" "$(share_plugin_dir)" "WordPress: wp-content/mu-plugins"
assert_true "the plugin is added" share_plugin_install abc-1.trycloudflare.com dev.blog.local
assert_true "it is in mu-plugins" test -f "$PROJECT_ROOT_DIR/wp-content/mu-plugins/docker-env-share.php"
share_plugin_remove
assert_false "it is removed" test -e "$PROJECT_ROOT_DIR/wp-content/mu-plugins/docker-env-share.php"
assert_false "an mu-plugins folder made for it goes too" test -e "$PROJECT_ROOT_DIR/wp-content/mu-plugins"

mkdir -p "$PROJECT_ROOT_DIR/wp-content/mu-plugins"
printf '<?php\n' >"$PROJECT_ROOT_DIR/wp-content/mu-plugins/own.php"
share_plugin_install abc-1.trycloudflare.com dev.blog.local
share_plugin_remove
assert_true "the site's own must-use plugins stay" test -f "$PROJECT_ROOT_DIR/wp-content/mu-plugins/own.php"

PROJECT_TYPE=bedrock
PROJECT_ROOT_DIR="$sh_tmp/bedrock"
mkdir -p "$PROJECT_ROOT_DIR/app/web/app"
assert_eq "$PROJECT_ROOT_DIR/app/web/app/mu-plugins" "$(share_plugin_dir)" "Bedrock: app/web/app/mu-plugins"
PROJECT_TYPE=nextjs
assert_eq "" "$(share_plugin_dir)" "other types get no plugin"
assert_true "and installing one does nothing" share_plugin_install abc-1.trycloudflare.com dev.app.local

# --- stop: cleans up even when the tunnel is already gone ---
docker() { return 1; }
PROJECT_TYPE=wordpress
PROJECT_ROOT_DIR="$sh_tmp/wp"
DOMAIN_NAME=blog
mkdir -p "$DIR_DATA/shares"
printf '{"url":"https://abc-1.trycloudflare.com"}\n' >"$DIR_DATA/shares/blog.json"
share_plugin_install abc-1.trycloudflare.com dev.blog.local
sh_out=$(share_stop_selected 2>&1)
assert_contains "$sh_out" "Stopped sharing blog" "a left-over link is reported as stopped"
assert_false "its state file is removed" test -e "$DIR_DATA/shares/blog.json"
assert_false "its plugin is removed" test -e "$PROJECT_ROOT_DIR/wp-content/mu-plugins/docker-env-share.php"
assert_eq "" "$(share_stop_selected quiet 2>&1)" "stopping a site that was not shared says nothing"

assert_eq "false" "$(share_status_json blog | jq -r .active)" "not active without a running tunnel"

# The CLI runs with errexit: reads that find nothing yet must not end the script.
(
	set -e
	docker() { printf 'starting tunnel\n'; }
	share_url_from_logs blog-share >/dev/null
	DOMAIN_NAME=nobody
	url=$(jq -r '.url // empty' "$(share_state_file nobody)" 2>/dev/null || true)
	printf 'survived'
) >"$sh_tmp/errexit.out" 2>&1
assert_eq "survived" "$(cat "$sh_tmp/errexit.out")" "no address yet and no saved link do not stop the CLI (errexit)"

unset -f docker
DIR_DATA="$sh_saved_data"
unset DOMAIN_NAME PROJECT_TYPE PROJECT_ROOT_DIR
