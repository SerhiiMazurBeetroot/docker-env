#!/bin/bash

# docker-env describe [--json] (sh/core/cli_describe.sh).
# In subshells where Docker is stubbed: the stubs must not reach other tests.
# SC2329: the stubs are called by the code under test. SC2030/SC2031: the subshells are meant.
# shellcheck disable=SC2329,SC2030,SC2031

unit_source "core/core_helpers.sh"
unit_source "core/core_loader.sh"
unit_source "core/core_security.sh"
unit_source "core/available_projects.sh"
unit_source "core/cli.sh"
unit_source "core/cli_site.sh"
unit_source "core/cli_describe.sh"
unit_source "project/instances/instances.sh"
unit_source "project/docker/docker_helpers.sh"
unit_source "project/tools/limits/limits.sh"
unit_source "project/tools/services/services.sh"
unit_source "project/setup/env_file.sh"
unit_source "project/setup/setup_helpers.sh"
unit_source "project/setup/project_context.sh"
unit_source "project/setup/args_methods.sh"
unit_source "project/setup/set_vars.sh"
unit_source "project/setup/nextjs_local.sh"
unit_source "system/webui/webui_common.sh"

desc_env="$UNIT_TMP/describe env"
mkdir -p "$desc_env/wordpress/dev.blog.local/wp-docker" "$desc_env/directus/dev.cms.local/docker" "$desc_env/nextjs/dev.front.local/docker"
for desc_dir in wordpress/dev.blog.local/wp-docker directus/dev.cms.local/docker nextjs/dev.front.local/docker; do
	: >"$desc_env/$desc_dir/docker-compose.yml"
done
cat >"$desc_env/wordpress/dev.blog.local/wp-docker/.env" <<'ENV'
MYSQL_ROOT_USER='root'
MYSQL_ROOT_PASSWORD='p"w $x'
MYSQL_DATABASE='shop'
DB_USER="${MYSQL_ROOT_USER}"
ENV
printf 'DB_NAME=directus\nDB_USER=cms\nDB_PASSWORD=pgpw\nMYSQL_ROOT_PASSWORD=other\n' >"$desc_env/directus/dev.cms.local/docker/.env"
desc_saved_instances="$FILE_INSTANCES"
FILE_INSTANCES="$UNIT_TMP/describe-instances.json"
cat >"$FILE_INSTANCES" <<'JSON'
{"sites":[
	{"status":"active","domain_name":"blog","domain_full":"dev.blog.local","project_type":"wordpress","db_name":"db","db_type":"MYSQL","versions":{"PHP_VERSION":"8.3","WP_VERSION":"7.0"}},
	{"status":"active","domain_name":"cms","domain_full":"dev.cms.local","project_type":"directus","db_name":"directus","db_type":"POSTGRES"},
	{"status":"active","domain_name":"front","domain_full":"dev.front.local","project_type":"nextjs","db_type":"0"}]}
JSON

# desc_in <type/host> [--json]: DESC_CONFIG is the compose config, DESC_PS the containers.
desc_in() (
	# shellcheck disable=SC2034 # read by the loaders
	ENV_PROJECT_LOADED=1 ENV_SYSTEM_LOADED=1
	ENV_DIR="$desc_env"
	DB_PASSWORD="from the terminal"
	cd "$desc_env/$1" || exit 1
	shift
	docker_compose_version() { :; }
	docker_compose_output() {
		case "$1" in
		"config --format json") [[ -n "${DESC_CONFIG:-}" ]] && printf '%s' "$DESC_CONFIG" ;;
		"config --services") [[ -n "${DESC_CONFIG:-}" ]] && jq -r '.services | keys[]' <<<"$DESC_CONFIG" ;;
		ps*) printf '%s' "${DESC_PS:-}" ;;
		esac
	}
	cli_dispatch describe "$@" 2>/dev/null
)
desc_wp='{"services":{
	"blog-mysql":{"container_name":"blog-mysql","ports":[{"target":3306,"published":"3310","host_ip":"127.0.0.1"}]},
	"blog-wordpress":{"container_name":"blog-wordpress","environment":{"VIRTUAL_HOST":"dev.blog.local"}},
	"blog-mail":{"environment":{"VIRTUAL_HOST":"dev.blog.local.mail"}}}}'

# --- A running site ---
DESC_CONFIG="$desc_wp"
DESC_PS='{"Service":"blog-wordpress","Name":"blog-wordpress","State":"running"}
{"Service":"blog-mysql","Name":"blog-mysql","State":"running","Health":"healthy"}'
desc_out=$(desc_in wordpress/dev.blog.local --json)
desc_get() { jq -c "$1" <<<"$desc_out"; }
assert_eq '["blog","wordpress",true]' "$(desc_get '[.name,.type,.running]')" "name, type, running"
assert_eq '{"site":"https://dev.blog.local","admin":"https://dev.blog.local/wp-admin","mail":"https://dev.blog.local.mail"}' \
	"$(desc_get .urls)" "addresses, without the phpMyAdmin this site does not have"
assert_eq '["mysql","shop","root","127.0.0.1",3310,"blog-mysql",3306]' \
	"$(desc_get '.database | [.type,.name,.user,.host,.port,.containerHost,.containerPort]')" "database"
assert_true "the password as it is in .env, not the terminal's" \
	test "$(jq -r .database.password <<<"$desc_out")" = 'p"w $x'
assert_eq '["running","healthy",[{"host":"127.0.0.1","published":3310,"container":3306}]]' \
	"$(desc_get '.containers[] | select(.name == "blog-mysql") | [.state,.health,.ports]')" "container with its port"
assert_eq '"stopped"' "$(desc_get '.containers[] | select(.service == "blog-mail") | .state')" "a container that is not there"
assert_eq '{"PHP_VERSION":"8.3","WP_VERSION":"7.0"}' "$(desc_get .versions)" "versions"

desc_text=$(desc_in wordpress/dev.blog.local)
assert_contains "$desc_text" "blog · WordPress · running" "text: the title"
assert_contains "$desc_text" "PHP 8.3, WordPress 7.0" "text: versions"
assert_contains "$desc_text" "127.0.0.1:3310 → 3306" "text: ports"
assert_eq "0" "$(printf '%s' "$desc_text" | tr -cd '\033' | wc -c | tr -d ' ')" "text: no colors in a pipe"

# --- An extra service ---
assert_eq "[]" "$(desc_get .services)" "no extra services"
(DOMAIN_NAME=blog DOMAIN_FULL=dev.blog.local DB_TYPE=MYSQL DOCKER_CONTAINER_DB=blog-mysql site_services_write minio on)
DESC_CONFIG=$(jq -c '.services["blog-minio"] = {environment: {VIRTUAL_HOST: "dev.blog.local.minio"}}' <<<"$desc_wp")
desc_out=$(desc_in wordpress/dev.blog.local --json)
assert_eq '["https://dev.blog.local.minio/minio/ui/","minio","http://blog-minio:9000"]' \
	"$(desc_get '[.urls.minio, .services[0].id, .services[0].connect[0].value]')" "an extra service: its address and how to connect"
assert_contains "$(desc_in wordpress/dev.blog.local)" "http://blog-minio:9000" "text: how to connect"
site_services_remove_file blog

# --- Stopped, PostgreSQL, no database ---
DESC_PS=""
desc_out=$(desc_in wordpress/dev.blog.local --json)
assert_eq '[false,3310,"stopped"]' "$(desc_get '[.running,.database.port,.containers[0].state]')" "stopped: the port is still known"
DESC_CONFIG=""
desc_out=$(desc_in directus/dev.cms.local --json)
assert_eq '["postgres","directus","cms",null,5432]' \
	"$(desc_get '.database | [.type,.name,.user,.port,.containerPort]')" "PostgreSQL, and no compose config"
assert_true "PostgreSQL's own password" test "$(jq -r .database.password <<<"$desc_out")" = "pgpw"
assert_eq '"https://dev.cms.local.pgadmin"' "$(desc_get .urls.database)" "no config: every address is listed"
assert_contains "$(desc_in directus/dev.cms.local)" "pgAdmin" "text: pgAdmin"
desc_out=$(desc_in nextjs/dev.front.local --json)
assert_eq '[null,[]]' "$(desc_get '[.database,.containers]')" "no database"
desc_text=$(desc_in nextjs/dev.front.local)
assert_contains "$desc_text" "front · Next.js · stopped" "text without a database"
assert_eq "" "$(grep -E '^(Database|Containers)' <<<"$desc_text")" "text: no empty sections"

assert_false "an unknown option" desc_in wordpress/dev.blog.local --yaml
assert_eq "" "$(desc_in wordpress --json)" "not in a site: nothing on stdout"

unset -f desc_in desc_get
FILE_INSTANCES="$desc_saved_instances"
unset desc_env desc_dir desc_saved_instances desc_wp desc_out desc_text DESC_CONFIG DESC_PS
