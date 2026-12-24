#!/bin/bash

# .docker-env.yml: docker-env config and docker-env create --from (sh/core/cli_config.sh), and
# the extra services it names (sh/project/docker/docker_services.sh).
# In subshells where Docker is stubbed: the stubs must not reach other tests.
# SC2329: the stubs are called by the code under test. SC2030/SC2031: the subshells are meant.
# shellcheck disable=SC2329,SC2030,SC2031

unit_source "core/core_helpers.sh"
unit_source "core/core_loader.sh"
unit_source "core/core_security.sh"
unit_source "core/available_projects.sh"
unit_source "core/cli.sh"
unit_source "core/cli_site.sh"
unit_source "core/cli_config.sh"
unit_source "project/instances/instances.sh"
unit_source "project/database/database_helpers.sh"
unit_source "project/docker/docker_helpers.sh"
unit_source "project/docker/docker_services.sh"
unit_source "project/tools/limits/limits.sh"
unit_source "project/tools/services/services.sh"
unit_source "project/setup/env_file.sh"
unit_source "project/setup/setup_helpers.sh"
unit_source "project/setup/project_context.sh"
unit_source "project/setup/args_methods.sh"
unit_source "project/setup/set_vars.sh"
unit_source "project/setup/nextjs_local.sh"
unit_source "project/setup/versions/catalog.sh"
unit_source "system/webui/webui_common.sh"
unit_source "system/webui/webui_clone.sh"
unit_source "system/webui/webui_git.sh"
unit_source "system/webui/webui_projects.sh"

cfg_tmp="$UNIT_TMP/config test"
mkdir -p "$cfg_tmp"
cfg_tmp=$(cd "$cfg_tmp" && pwd)
cfg_file="$cfg_tmp/.docker-env.yml"
cfg_saved_projects=("${AVAILABLE_PROJECTS[@]+"${AVAILABLE_PROJECTS[@]}"}")
AVAILABLE_PROJECTS=(wordpress bedrock php nextjs directus elasticsearch)

# --- Reading ---
cfg_parse() {
	printf '%s\n' "$1" >"$cfg_file"
	cli_config_parse "$cfg_file" 2>&1
}
cat >"$cfg_file" <<'YAML'
---
# a comment
type: wordpress   # with a comment
name: 'blog'
folder: wp-content
versions:
  php: "8.3"
  # the site's
  wordpress: 7.0.4
table_prefix: shop_
multisite: false
services:
  - phpmyadmin
  - "mail"
YAML
cfg_full='{"folder":"wp-content","multisite":"false","name":"blog","services":["phpmyadmin","mail"],"table_prefix":"shop_","type":"wordpress","versions":{"php":"8.3","wordpress":"7.0.4"}}'
assert_eq "$cfg_full" "$(cli_config_parse "$cfg_file" | jq -cS .)" "a full file"
assert_eq '["a","b"]' "$(cfg_parse 'services: [a, "b"] # two' | jq -c .services)" "services on one line"
assert_eq '[]' "$(cfg_parse 'services: []' | jq -c .services)" "no services"
assert_eq '["a"]' "$(cfg_parse $'services:\n- a' | jq -c .services)" "a list that is not indented"
assert_eq 'null' "$(cfg_parse 'type: php' | jq -c .services)" "services not named"
assert_eq '"php"' "$(cfg_parse $'type: php\r' | jq -c .type)" "Windows line ends"
printf 'type: php' >"$cfg_file"
assert_eq '"php"' "$(cli_config_parse "$cfg_file" | jq -c .type)" "no line end at the end"
printf 'type: php\ntasks:\n  one:\n    - exec: "a: b"\nname: x\n' >"$cfg_file"
assert_eq '["php","x"]' "$(cli_config_parse "$cfg_file" 2>/dev/null | jq -c '[.type,.name]')" "an unknown part is skipped"
assert_contains "$(cli_config_parse "$cfg_file" 2>&1 >/dev/null)" '"tasks" is not known' "and said"
cat >"$cfg_file" <<'YAML'
type: php
hooks:
  post-start:
    # one
    - wp cache flush   # with a comment
    - 'wp option update blogname "My: site"'
    - test -f a && echo "b #c"
  post-import-db: []
  post-create:
  - npm install
  post-party:
    - echo no
name: x
YAML
assert_eq '{"post-create":["npm install"],"post-start":["wp cache flush","wp option update blogname \"My: site\"","test -f a && echo \"b"]}' \
	"$(cli_config_parse "$cfg_file" 2>/dev/null | jq -cS .hooks)" "hooks, read as YAML reads them"
assert_eq "x" "$(cli_config_parse "$cfg_file" 2>/dev/null | jq -r .name)" "what follows the hooks"
assert_contains "$(cli_config_parse "$cfg_file" 2>&1 >/dev/null)" '"post-party" is not known' "a hook with another name is said"
for cfg_bad in $'hooks:\n  - a' $'hooks:\n  post-start: a' $'hooks:\n  post-start:\n    - |' $'hooks:\n  post-start:\n    -  ' 'hooks: a'; do
	assert_false "not readable hooks: ${cfg_bad}" cfg_parse "$cfg_bad" >/dev/null
done
cat >"$cfg_file" <<'YAML'
type: php
commands:
  # one
  test: npm test   # with a comment
  reset:
    - artisan migrate:fresh
    - 'artisan db:seed --class="My: seed"'
  empty:
  lint_all:
  - composer lint "$@"
hooks:
  post-start:
    - one
name: x
YAML
assert_eq '{"test":["npm test"],"reset":["artisan migrate:fresh","artisan db:seed --class=\"My: seed\""],"empty":[],"lint_all":["composer lint \"$@\""]}' \
	"$(cli_config_parse "$cfg_file" | jq -c .commands)" "commands: a line or a list each, in the file's order"
assert_eq '["x","one"]' "$(cli_config_parse "$cfg_file" | jq -c '[.name, .hooks["post-start"][0]]')" "what follows the commands"
for cfg_bad in 'commands: a' $'commands:\n  - a' $'commands:\n  a: |' $'commands:\n  a: [b, c]' $'commands:\n  a: b\n    - c' $'commands:\n  a:\n    - ' $'commands:\n  a b: c' $'commands:\n  a:\n    run: c'; do
	assert_false "not readable commands: ${cfg_bad}" cfg_parse "$cfg_bad" >/dev/null
done
for cfg_bad in 'type php' $'type: php\n  php: 8' $'versions:\n\tphp: 8' 'name: "x' 'name: "x" y' 'services: a' 'versions: 8'; do
	assert_false "not readable: ${cfg_bad}" cfg_parse "$cfg_bad" >/dev/null
done
assert_contains "$(cfg_parse $'type: php\n\noops')" "line 3" "says which line"

# --- Checking ---
cfg_check() { cli_config_check "$1" 2>/dev/null; }
assert_true "a good file" cfg_check '{"type":"wordpress","folder":"wp-content/themes/shop","table_prefix":"wp_","multisite":"true","services":["mail"]}'
assert_true "the site's folder" cfg_check '{"type":"nextjs","folder":"."}'
for cfg_bad in '{}' '{"type":"elasticsearch"}' '{"type":"other"}' '{"type":"../x"}' '{"type":"wordpress","folder":"wp-docker"}' \
	'{"type":"wordpress","folder":"wp-content/../.."}' '{"type":"wordpress","folder":"/etc"}' '{"type":"wordpress","folder":"wp-content/.git"}' \
	'{"type":"nextjs","folder":"app"}' '{"type":"wordpress","domain":"a b"}' '{"type":"wordpress","table_prefix":"x|y"}' \
	'{"type":"wordpress","multisite":"yes"}' '{"type":"wordpress","services":["a,b"]}'; do
	assert_false "refused: ${cfg_bad}" cfg_check "$cfg_bad"
done

# --- Versions ---
cfg_saved_catalog="${VERSION_CATALOG_FILE:-}"
VERSION_CATALOG_FILE="$cfg_tmp/catalog.json"
printf '%s\n' '{"php":["8.6","8.4"],"wordpress":["7.1.5","7.0.6"],"node":["26","24"],"directus":["12.8.0","11.17.4"]}' >"$VERSION_CATALOG_FILE"
assert_eq "7.0.6" "$(cli_config_version wordpress 7.0.6)" "an offered version"
assert_eq "7.0.6" "$(cli_config_version wordpress 7.0.4)" "a patch that is gone: the newest of its series"
assert_eq "7.0.6" "$(cli_config_version wordpress 7.0)" "a series"
assert_eq "11.17.4" "$(cli_config_version directus 11.2.0)" "the newest of the major version"
assert_eq "24" "$(cli_config_version node 24.1.0)" "Node.js by its major version"
assert_eq "" "$(cli_config_version php 8.3)" "PHP does not move to another version by itself"
assert_eq "" "$(cli_config_version wordpress 5.9)" "none fits"

cfg_options() { cli_config_options "$1" 2>/dev/null | tr '\n' ' '; }
assert_eq "PHP_VERSION=8.4 WP_VERSION=7.0.6 TABLE_PREFIX=shop_ MULTISITE=2 SERVICES=mail,phpmyadmin " \
	"$(cfg_options '{"type":"wordpress","versions":{"php":"8.4","wordpress":"7.0"},"table_prefix":"shop_","multisite":"true","services":["mail","phpmyadmin"]}')" "create options"
assert_eq "SERVICES=none " "$(cfg_options '{"type":"php","versions":{"php":"8.1"},"table_prefix":"x_","multisite":"true","services":[]}')" "only what the type has"
assert_eq "" "$(cfg_options '{"type":"php","versions":{}}')" "nothing named, nothing passed"
assert_contains "$(cli_config_options '{"type":"php","versions":{"php":"8.1"}}' 2>&1)" "php 8.1 is not offered" "a missing version is said"
VERSION_CATALOG_FILE="$cfg_saved_catalog"

# --- Services ---
cfg_dir="$cfg_tmp/compose"
mkdir -p "$cfg_dir"
# The config Compose would print, from the service names left in the files.
cfg_compose() {
	awk '/^[^ #]/ { s = ($0 ~ /^services:/) } s && /^  [^ #]/ { sub(/:.*/, ""); print $1 }' "$cfg_dir"/docker-compose*.yml |
		jq -Rnc '{services: ([inputs | {key: ., value: (if . == "blog-wordpress" then {depends_on: {"blog-mysql": {}, "blog-redis": {}}} else {} end)}] | from_entries)}'
}
cfg_services() (
	DOMAIN_NAME=blog DOCKER_CONTAINER_APP=blog-wordpress DOCKER_CONTAINER_DB=blog-mysql PROJECT_TYPE=wordpress
	docker_compose_output() { cfg_compose; }
	"$@" 2>&1
)
cfg_files() {
	cat >"$cfg_dir/docker-compose.yml" <<'YAML'
services:
  # App
  blog-wordpress:
    build: .
  blog-mysql:
    image: mariadb
  blog-redis:
    image: redis
volumes:
  blog-mail:
YAML
	cat >"$cfg_dir/docker-compose.override.yml" <<'YAML'
services:
  ####
  # phpMyAdmin
  ####
  blog-phpmyadmin:
    image: pma
    # inside

    restart: always

  ####
  # Mailhog
  ####
  blog-mail:
    image: mailhog

networks:
  default:
    external: true
YAML
}
cfg_files
assert_eq '[["mail",true],["mysql",false],["phpmyadmin",true],["redis",false],["wordpress",false]]' \
	"$(cfg_services docker_services_json "$cfg_dir" | jq -c '[.[] | [.name,.extra]] | sort')" \
	"extra: not the app, the database or what another service needs"
cfg_before=$(cat "$cfg_dir"/*)
cfg_services docker_services_pick "mail,phpmyadmin" "$cfg_dir" >/dev/null
assert_eq "$cfg_before" "$(cat "$cfg_dir"/*)" "all wanted: nothing changes"
cfg_services docker_services_pick "mail" "$cfg_dir" >/dev/null
assert_eq "$(printf 'services:\n\n  ####\n  # Mailhog\n  ####\n  blog-mail:\n    image: mailhog\n\nnetworks:\n  default:\n    external: true')" \
	"$(cat "$cfg_dir/docker-compose.override.yml")" "one is cut out with its comment, the rest stays"
cfg_files
cfg_services docker_services_pick none "$cfg_dir" >/dev/null
assert_false "none: an empty override is removed" test -f "$cfg_dir/docker-compose.override.yml"
assert_contains "$(cat "$cfg_dir/docker-compose.yml")" "blog-redis:" "a needed service stays"
assert_contains "$(cat "$cfg_dir/docker-compose.yml")" $'volumes:\n  blog-mail:' "a volume of the same name stays"
cfg_files
assert_contains "$(cfg_services docker_services_pick "mail,phpmyadmin,mongo" "$cfg_dir")" "has no mongo service" "one the template does not have is said"
cfg_services docker_services_pick "mail,phpmyadmin,memcached" "$cfg_dir" >/dev/null
assert_eq "memcached" "$(site_services_on blog)" "one docker-env can add is turned on"
site_services_remove_file blog

# --- Copying the repository ---
# cfg_copy "repo files" "site files" TYPE FOLDER, each time in new folders.
cfg_count=0
cfg_copy() {
	cfg_count=$((cfg_count + 1))
	cfg_at="$cfg_tmp/copy-$cfg_count"
	mkdir -p "$cfg_at/repo/.git" "$cfg_at/site"
	(cd "$cfg_at/repo" && for f in $1; do mkdir -p "$(dirname "$f")" && printf 'repo' >"$f"; done)
	(cd "$cfg_at/site" && for f in $2; do mkdir -p "$(dirname "$f")" && printf 'site' >"$f"; done)
	cli_config_copy "$cfg_at/repo" "$cfg_at/site" "$3" "$4" >/dev/null 2>&1
}
cfg_is() { cat "$cfg_at/site/$1" 2>/dev/null; }

cfg_copy "themes/a/style.css" "wp-content/themes/default/style.css wp-docker/.env" wordpress wp-content
assert_eq "repo|site|site" "$(cfg_is wp-content/themes/a/style.css)|$(cfg_is wp-content/themes/default/style.css)|$(cfg_is wp-docker/.env)" "wp-content: added to the new site's"
assert_true "the history comes along" test -d "$cfg_at/site/wp-content/.git"
cfg_copy "wp-content/a.php wp-docker/.env readme.md" "wp-content/b.php wp-docker/.env" wordpress .
assert_eq "repo|site|site|repo" "$(cfg_is wp-content/a.php)|$(cfg_is wp-content/b.php)|$(cfg_is wp-docker/.env)|$(cfg_is readme.md)" "the site's folder: without its docker folder"
assert_true "with the history" test -d "$cfg_at/site/.git"
cfg_copy "style.css database/x.php" "wp-content/themes/shop/old.css wp-content/themes/other/a" wordpress wp-content/themes/shop
assert_eq "repo|repo||site" "$(cfg_is wp-content/themes/shop/style.css)|$(cfg_is wp-content/themes/shop/database/x.php)|$(cfg_is wp-content/themes/shop/old.css)|$(cfg_is wp-content/themes/other/a)" "a theme"
cfg_copy "composer.json .env web/app/themes/a" "app/.env app/composer.lock app/vendor/x docker/.env" bedrock app
assert_eq "site|site|repo" "$(cfg_is app/.env)|$(cfg_is app/vendor/x)|$(cfg_is app/composer.json)" "Bedrock: the new site's .env and packages stay"
assert_false "Bedrock: without the starter's lock file" test -f "$cfg_at/site/app/composer.lock"
cfg_copy "src/app/page.js docker/x node_modules/x" "app/page.tsx docker/.env" nextjs .
assert_eq "repo||site||" "$(cfg_is src/app/page.js)|$(cfg_is app/page.tsx)|$(cfg_is docker/.env)|$(cfg_is docker/x)|$(cfg_is node_modules/x)" "Next.js: the starter app is replaced"
cfg_copy "public/index.php logs/x docker/y" "app/index.php docker/.env" php app
assert_eq "repo||repo|repo|site" "$(cfg_is app/public/index.php)|$(cfg_is app/index.php)|$(cfg_is app/logs/x)|$(cfg_is app/docker/y)|$(cfg_is docker/.env)" "PHP: the starter is replaced, the app's own folders are copied"

# --- docker-env config ---
cfg_env="$cfg_tmp/env"
cfg_site="$cfg_env/wordpress/dev.blog.local"
mkdir -p "$cfg_site/wp-docker" "$cfg_site/wp-content/themes/shop" "$cfg_env/elasticsearch/dev.es.elastic/docker"
printf "WP_VERSION='7.0.4'\nPHP_VERSION='8.3'\nTABLE_PREFIX='shop_'\nWP_ALLOW_MULTISITE=0\nMYSQL_ROOT_PASSWORD='secretpw'\n" >"$cfg_site/wp-docker/.env"
cfg_saved_instances="$FILE_INSTANCES"
FILE_INSTANCES="$cfg_tmp/instances.json"
printf '%s\n' '{"sites":[{"status":"active","domain_name":"blog","domain_full":"dev.blog.local","project_type":"wordpress","db_type":"MYSQL"},
	{"status":"active","domain_name":"es","domain_full":"dev.es.elastic","project_type":"elasticsearch"}]}' >"$FILE_INSTANCES"
cfg_files
cfg_run() (
	ENV_DIR="$cfg_env" ENV_PROJECT_LOADED=1 ENV_SYSTEM_LOADED=1
	cd "$cfg_env/$1" || exit 1
	shift
	docker_compose_version() { :; }
	docker_compose_output() { cfg_compose; }
	cli_dispatch "$@" 2>&1
)
cfg_git() { git -c init.defaultBranch=main init -q "$1" 2>/dev/null; }
assert_contains "$(cfg_run wordpress/dev.blog.local config)" "has no Git repository yet" "a site without a repository"
cfg_git "$cfg_site/wp-content"
assert_true "config saves the file" cfg_run wordpress/dev.blog.local config >/dev/null
assert_eq "$(jq -cS '.services |= sort' <<<"$cfg_full")" \
	"$(cli_config_parse "$cfg_site/wp-content/.docker-env.yml" | jq -cS '.services |= sort')" "what it wrote reads back as the site"
assert_eq "0" "$(grep -c secretpw "$cfg_site/wp-content/.docker-env.yml")" "no password in it"
assert_contains "$(cfg_run wordpress/dev.blog.local config)" "up to date" "again: nothing to do"
printf '# mine\n' >>"$cfg_site/wp-content/.docker-env.yml"
assert_false "a changed file is not replaced" cfg_run wordpress/dev.blog.local config >/dev/null
assert_contains "$(cat "$cfg_site/wp-content/.docker-env.yml")" "# mine" "and stays as it was"
assert_true "--force replaces it" cfg_run wordpress/dev.blog.local config --force >/dev/null
assert_eq "" "$(grep '# mine' "$cfg_site/wp-content/.docker-env.yml")" "replaced"
printf '\n# mine\nhooks:\n  post-start:\n    # why\n    - wp cache flush\n# also mine\ncommands:\n  seed: wp eval 1\n' >>"$cfg_site/wp-content/.docker-env.yml"
cfg_before=$(cat "$cfg_site/wp-content/.docker-env.yml")
assert_contains "$(cfg_run wordpress/dev.blog.local config)" "up to date" "hooks and commands are not a difference from the site"
sed_inplace 's/8\.3/8.1/' "$cfg_site/wp-content/.docker-env.yml"
cfg_run wordpress/dev.blog.local config --force >/dev/null
assert_eq "$cfg_before" "$(cat "$cfg_site/wp-content/.docker-env.yml")" "--force keeps the hooks, the commands and their comments"
printf '  # off: wp eval 2\n\n# the end\n' >>"$cfg_site/wp-content/.docker-env.yml"
cfg_before=$(cat "$cfg_site/wp-content/.docker-env.yml")
assert_contains "$(cfg_run wordpress/dev.blog.local config)" "up to date" "comments after the last command are not a difference"
sed_inplace 's/8\.3/8.1/' "$cfg_site/wp-content/.docker-env.yml"
cfg_run wordpress/dev.blog.local config --force >/dev/null
assert_eq "$cfg_before" "$(cat "$cfg_site/wp-content/.docker-env.yml")" "--force keeps them too"
printf 'hooks:\n  post-start:\n    - a\n    # off\n\n# the type\ntype: php\n# the end\n' >"$cfg_file"
assert_eq $'hooks:\n  post-start:\n    - a\n    # off' "$(_cli_config_own_text "$cfg_file")" "a comment above the next key is not the hooks'"
rm "$cfg_site/wp-content/.docker-env.yml"
cfg_git "$cfg_site/wp-content/themes/shop"
cfg_run wordpress/dev.blog.local/wp-content/themes/shop config >/dev/null
assert_contains "$(cat "$cfg_site/wp-content/themes/shop/.docker-env.yml" 2>/dev/null)" "folder: wp-content/themes/shop" "in a theme's repository"
assert_contains "$(cfg_run elasticsearch/dev.es.elastic config)" "does not work for Elastic sites" "a type without files"

# --- docker-env create --from ---
cfg_repo="$cfg_tmp/my repo"
mkdir -p "$cfg_repo/sub"
printf 'type: wordpress\nname: shop\ndomain: shop.test\nservices: [mail]\n' >"$cfg_repo/.docker-env.yml"
printf 'x' >"$cfg_repo/style.css"
cfg_out=$(cd "$cfg_repo/sub" && ENV_DIR="$cfg_env" ENV_PROJECT_LOADED=1 && cli_dispatch start 2>&1)
assert_contains "$cfg_out" "create --from \"$cfg_repo\"" "start in a cloned repository says what to do"

# Prints the CLI calls instead of making them; create makes the row and the folder.
cfg_from() (
	ENV_DIR="$cfg_env"
	FILE_INSTANCES="$cfg_tmp/instances-from.json"
	cp "$cfg_tmp/instances.json" "$FILE_INSTANCES"
	healthcheck() { :; }
	build_visible_projects() { :; }
	_cli_config_finish() { [[ "${CFG_FINISH:-ok}" == ok ]]; }
	webui_select_project() { :; }
	site_hooks_run() {
		echo "HOOKS $1"
		[[ "${CFG_HOOKS:-ok}" == ok ]]
	}
	_webui_clone_cli() {
		printf 'CLI %s\n' "$*"
		[[ "$1" == "create" ]] || return 0
		mkdir -p "$cfg_env/$2/dev.$3.local/wp-content"
		jq --arg n "$3" --arg t "$2" '.sites += [{status:"active",domain_name:$n,domain_full:"dev.\($n).local",project_type:$t}]' "$FILE_INSTANCES" >"$FILE_INSTANCES.new" &&
			mv "$FILE_INSTANCES.new" "$FILE_INSTANCES"
	}
	git() {
		[[ "$1" == "clone" ]] || return 1
		printf 'GIT %s\n' "$3"
		mkdir -p "$4" && cp -R "$cfg_repo/." "$4/"
	}
	export TMPDIR="$cfg_tmp"
	cli_dispatch create "$@" 2>&1
)
cfg_out=$(cfg_from --from "$cfg_repo")
assert_contains "$cfg_out" "CLI create wordpress shop SERVICES=mail DOMAIN=shop.test" "from a folder: the file's values"
assert_contains "$cfg_out" "Created shop" "made"
assert_eq "x" "$(cat "$cfg_env/wordpress/dev.shop.local/wp-content/style.css" 2>/dev/null)" "with the repository's files"
assert_eq "HOOKS post-create,HOOKS post-start," "$(grep HOOKS <<<"$cfg_out" | tr '\n' ',')" "then its hooks, in this order"
cfg_out=$(CFG_HOOKS=no cfg_from --from "$cfg_repo" || echo "failed")
assert_contains "$cfg_out" "Created shop" "a failed post-create hook keeps the site"
assert_contains "$cfg_out" "post-create hooks did not finish" "says so"
assert_contains "$cfg_out" "failed" "and is a failure for a script"
cfg_out=$(cfg_from --from "$cfg_repo" --name other)
assert_contains "$cfg_out" "CLI create wordpress other SERVICES=mail" "another name"
assert_eq "" "$(grep 'DOMAIN=' <<<"$cfg_out")" "gets its own address"
assert_contains "$(cfg_from --from "$cfg_repo" --domain my.test)" "DOMAIN=my.test" "--domain wins"
cfg_out=$(cfg_from --from "https://user:pw123@example.com/shop.git")
assert_contains "$cfg_out" "Created shop" "from an address"
assert_eq "" "$(grep -v '^GIT' <<<"$cfg_out" | grep pw123)" "a password in it is not shown"
assert_eq "" "$(find "$cfg_tmp" -maxdepth 1 -name 'docker-env-repo.*')" "the temporary clone is removed"
assert_contains "$(CFG_FINISH=no cfg_from --from "$cfg_repo")" "packages did not install" "a failed install keeps the site and says so"
assert_contains "$(cfg_from --from "$cfg_repo" --name blog)" "already exists" "a taken name"
assert_contains "$(cfg_from --from "$cfg_repo" --type php)" "leave --type out" "not with --type"
assert_contains "$(cfg_from --from "$cfg_repo/sub")" "There is no .docker-env.yml" "a folder without the file"
for cfg_bad in "ext::sh -c id" "--upload-pack=x" "/no/such/folder" "file:///etc"; do
	assert_contains "$(cfg_from --from "$cfg_bad")" "is not a folder" "refused: ${cfg_bad}"
done
printf 'gitdir: /x\n' >"$cfg_repo/sub/.git"
assert_contains "$(cfg_from --from "$cfg_repo/sub")" "worktree or submodule" "a worktree"

# --- The create command's options ---
cfg_create() (
	webui_cli_boot() { :; }
	env_mode() { :; }
	build_visible_projects() { :; }
	create_project_by_type() { printf 'made %s|%s|%s\n' "${CREATE_SERVICES:-}" "${CLI_DOMAIN:-}" "$DOMAIN_FULL"; }
	DOMAIN_FULL="" CLI_DOMAIN="" CREATE_SERVICES=""
	webui_create_project wordpress blog "$@" 2>&1
)
assert_contains "$(cfg_create SERVICES=mail DOMAIN=shop.test)" "made mail|shop.test|shop.test" "SERVICES and DOMAIN"
assert_contains "$(cfg_create)" "made ||dev.blog.local" "without them"
for cfg_bad in 'SERVICES=a b' 'DOMAIN=a|b' 'DOMAIN='; do
	assert_false "refused: ${cfg_bad}" cfg_create "$cfg_bad" >/dev/null
done

FILE_INSTANCES="$cfg_saved_instances"
AVAILABLE_PROJECTS=("${cfg_saved_projects[@]+"${cfg_saved_projects[@]}"}")
unset -f cfg_parse cfg_check cfg_options cfg_compose cfg_services cfg_files cfg_copy cfg_is cfg_run cfg_git cfg_from cfg_create
unset cfg_tmp cfg_file cfg_full cfg_bad cfg_saved_catalog cfg_saved_projects cfg_dir cfg_before cfg_count cfg_at cfg_env cfg_site cfg_saved_instances cfg_repo cfg_out
