#!/bin/bash

# docker-env wp | composer | artisan | npm | shell | logs | start | stop (sh/core/cli_site.sh).
# In subshells where Docker is stubbed: the stubs must not reach the tests after this one.
# SC2329: the stubs are called by the code under test. SC2030/SC2031: the subshells are meant.
# shellcheck disable=SC2329,SC2030,SC2031

unit_source "core/core_helpers.sh"
unit_source "core/core_security.sh"
unit_source "core/available_projects.sh"
unit_source "core/cli.sh"
unit_source "core/cli_site.sh"
unit_source "project/instances/instances.sh"
unit_source "project/setup/setup_helpers.sh"
unit_source "project/setup/project_context.sh"
unit_source "project/setup/args_methods.sh"
unit_source "project/setup/set_vars.sh"
unit_source "project/setup/nextjs_local.sh"

clis_saved_env="$ENV_DIR"
clis_env="$UNIT_TMP/cli site env"
clis_wp="$clis_env/wordpress/dev.blog.local"
mkdir -p "$clis_wp/wp-content/themes/my theme" "$clis_wp/wp-docker" "$clis_env/wordpress/dev.blog.local2" \
	"$clis_env/laravel/dev.shop.local/src/app" "$clis_env/php/dev.old.local/app/lib" \
	"$clis_env/wordpress_nextjs/dev.both.local/frontend/src" "$clis_env/nextjs/dev.gone.local"
ln -s "$clis_env" "$UNIT_TMP/cli-site-link"

clis_saved_instances="$FILE_INSTANCES"
FILE_INSTANCES="$UNIT_TMP/cli-site-instances.json"
cat >"$FILE_INSTANCES" <<'JSON'
{"sites":[
	{"status":"active","domain_name":"blog","domain_full":"dev.blog.local","project_type":"wordpress"},
	{"status":"inactive","domain_name":"shop","domain_full":"dev.shop.local","project_type":"laravel"},
	{"status":"active","domain_name":"old","domain_full":"dev.old.local","project_type":"php"},
	{"status":"active","domain_name":"both","domain_full":"dev.both.local","project_type":"wordpress_nextjs"},
	{"status":"archive","domain_name":"gone","domain_full":"dev.gone.local","project_type":"nextjs"}]}
JSON

# clis_in <folder> <command>...: what the command prints (docker calls as [word][word]…),
# then its exit code. CLIS_RUNNING=0 is a stopped site.
clis_in() (
	ENV_DIR="$clis_env"
	# shellcheck disable=SC2034 # read by load_project_modules
	ENV_PROJECT_LOADED=1
	cd "$1" || exit 1
	shift
	container_is_running() { [[ "${CLIS_RUNNING:-1}" == 1 ]]; }
	id() { echo 501; }
	detect_os() { :; }
	# Only there once the system scripts are loaded, as in the real CLI.
	load_system_modules() {
		webui_cli_boot() { :; }
		webui_stop_backup() { echo "backup ${DOMAIN_NAME}"; }
	}
	docker_stop() { echo "stop ${DOMAIN_NAME}"; }
	docker_start_project() { echo "start ${DOMAIN_NAME}"; }
	docker() {
		case "$1" in
		inspect)
			case "$4" in
			*-wordpress) printf '/var/www/html/\n/host_mnt%s\t/var/www/html/wp-content\n%s\t/var/log/wordpress\n' "$clis_wp/wp-content" "$clis_wp/wp-docker" ;;
			*-nextjs) printf '/app\n%s\t/app\n' "$clis_env/wordpress_nextjs/dev.both.local/frontend" ;;
			*) printf '/var/www/html\n%s\t/var/www/html\n' "$clis_env/laravel/dev.shop.local/src" ;;
			esac
			;;
		container) [[ "${CLIS_RUNNING:-1}" == 1 ]] ;;
		*)
			printf '[%s]' "$@"
			return "${CLIS_CODE:-0}"
			;;
		esac
	}
	cli_dispatch "$@" 2>/dev/null </dev/null
	printf ' exit %s' "$?"
)
clis_name() (
	ENV_DIR="$clis_env"
	cd "$1" && cli_site_name
)

# --- Which site ---
assert_eq "blog" "$(clis_name "$clis_wp")" "the site's own folder"
assert_eq "blog" "$(clis_name "$clis_wp/wp-content/themes/my theme")" "a folder inside, with a space"
assert_eq "blog" "$(clis_name "$UNIT_TMP/cli-site-link/wordpress/dev.blog.local")" "through a symlink"
assert_eq "shop" "$(clis_name "$clis_env/laravel/dev.shop.local")" "an inactive site counts"
assert_false "a longer name is another folder" clis_name "$clis_env/wordpress/dev.blog.local2"
assert_false "an archived site does not count" clis_name "$clis_env/nextjs/dev.gone.local"
assert_false "the docker-env folder is no site" clis_name "$clis_env"
assert_false "outside docker-env" clis_name "/"
assert_eq " exit 1" "$(clis_in "$clis_env" wp plugin list)" "no site: nothing on stdout, exit 1"

# --- Running in the container ---
assert_eq "[exec][-i][blog-wordpress][wp][--allow-root][post][create][--post_title=Two words] exit 0" \
	"$(clis_in "$clis_wp" wp post create "--post_title=Two words")" "wp: arguments kept as they are, no -t without a terminal"
assert_eq "[exec][-i][-w][/var/www/html/wp-content/themes/my theme][blog-wordpress][wp][--allow-root][--help] exit 0" \
	"$(clis_in "$clis_wp/wp-content/themes/my theme" wp --help)" "the same folder in the container; --help is for wp"
assert_eq "[exec][-i][blog-wordpress][sh][-c][ls] exit 0" \
	"$(clis_in "$clis_wp/wp-docker" shell -c ls)" "a mount outside the working folder is not used"
assert_eq "[exec][-i][-e][COMPOSER_ALLOW_SUPERUSER=1][-w][/var/www/html/wp-content][blog-wordpress][composer][install] exit 0" \
	"$(clis_in "$clis_wp/wp-content" composer install)" "composer in a WordPress container"
assert_eq "[exec][-i][-u][501:501][-e][HOME=/tmp][shop-laravel][php][artisan][migrate] exit 0" \
	"$(clis_in "$clis_env/laravel/dev.shop.local/src/app" artisan migrate)" "artisan always in the app's root"
assert_eq "[exec][-i][-w][/app/src][both-nextjs][npm][install] exit 0" \
	"$(clis_in "$clis_env/wordpress_nextjs/dev.both.local/frontend/src" npm install)" "npm in the Next.js half"
assert_eq "[exec][-i][blog-wordpress][wp][--allow-root][x] exit 3" "$(CLIS_CODE=3 clis_in "$clis_wp" wp x)" "the command's exit code"

# --- A real terminal gets -t (skipped where "script", which opens one, is missing) ---
clis_tty="$UNIT_TMP/cli-site-tty.sh"
{
	declare -f _cli_site_tty
	echo '_cli_site_tty; echo "tty=$CLI_SITE_TTY"'
} >"$clis_tty"
if command -v script >/dev/null 2>&1; then
	if [[ "$(uname)" == "Darwin" ]]; then
		clis_out=$(sleep 1 | script -q /dev/null bash "$clis_tty")
	else
		clis_out=$(sleep 1 | script -qc "bash '$clis_tty'" /dev/null)
	fi
	assert_contains "$clis_out" "tty=-it" "at a terminal: interactive"
fi
assert_eq "tty=-i" "$(bash "$clis_tty" </dev/null)" "in a pipe: not"

# --- Refused ---
assert_eq " exit 1" "$(CLIS_RUNNING=0 clis_in "$clis_wp" wp x)" "a stopped site"
assert_eq " exit 1" "$(clis_in "$clis_wp" artisan migrate)" "no artisan in WordPress"
assert_eq " exit 1" "$(clis_in "$clis_wp" npm install)" "no npm in WordPress"
assert_eq " exit 1" "$(clis_in "$clis_env/laravel/dev.shop.local" wp x)" "no wp in Laravel"

# --- Composer without the site's container ---
assert_eq "[run][--rm][-i][-u][501:501][-e][COMPOSER_HOME=/tmp/composer][-v][$clis_env/laravel/dev.shop.local/src:/app][-w][/app/app][composer:2][composer][install] exit 0" \
	"$(CLIS_RUNNING=0 clis_in "$clis_env/laravel/dev.shop.local/src/app" composer install)" "Laravel: src/, also when stopped"
assert_contains "$(clis_in "$clis_env/php/dev.old.local" composer install)" "[$clis_env/php/dev.old.local/app:/app][-w][/app]" "PHP: app/"
: >"$clis_env/php/dev.old.local/composer.json"
assert_contains "$(clis_in "$clis_env/php/dev.old.local" composer install)" "[$clis_env/php/dev.old.local:/app]" "PHP: composer.json in the root"

# --- Logs, start, stop ---
assert_eq "[logs][--tail][80][-f][blog-wordpress] exit 0" "$(clis_in "$clis_wp" logs -f)" "logs pass options on"
assert_eq " exit 1" "$(CLIS_RUNNING=0 clis_in "$clis_wp" logs)" "no container, no logs"
assert_eq "backup blog"$'\n'"stop blog"$'\n'" exit 0" "$(clis_in "$clis_wp" stop)" "stop backs the database up first"
assert_contains "$(clis_in "$clis_wp" start)" "start blog" "start"
assert_eq " exit 1" "$(clis_in "$clis_wp" stop shop)" "a site name is refused, not ignored"

unset -f clis_in clis_name
ENV_DIR="$clis_saved_env"
FILE_INSTANCES="$clis_saved_instances"
unset clis_saved_env clis_env clis_wp clis_saved_instances clis_tty clis_out
