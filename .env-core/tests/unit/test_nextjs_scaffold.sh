#!/bin/bash

# SC2329: the docker / scaffold stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "core/available_projects.sh"
unit_source "project/docker/docker_create.sh"
unit_source "project/setup/create_nextjs.sh"
unit_source "project/docker/docker_create/docker_create_nextjs.sh"

assert_eq "CREATE_SYNC_PORT_FRONT=1 CREATE_SCAFFOLD=docker_create_nextjs_scaffold" "$(project_field flags nextjs)" \
	"Next.js in Docker is generated, not cloned"

# --- create-next-app arguments ------------------------------------------------

scaffold_args() { nextjs_create_args "$1" | tr '\n' ' ' | sed 's/ $//'; }
assert_eq "create-next-app@16.5.0 . --js --eslint --src-dir --import-alias=@/* --tailwind --app --turbopack" \
	"$(scaffold_args 16.5.0)" "16: app router and Turbopack"
assert_eq "create-next-app@14.2.35 . --js --eslint --src-dir --import-alias=@/* --tailwind --app" \
	"$(scaffold_args 14.2.35)" "14: app router"
assert_eq "create-next-app@13.5.0 . --js --eslint --src-dir --import-alias=@/* --tailwind" \
	"$(scaffold_args 13.5.0)" "13: pages router"

# --- allowedDevOrigins --------------------------------------------------------

app="$UNIT_TMP/nextjs-scaffold/app"
mkdir -p "$app"
cat >"$app/next.config.mjs" <<'JS'
/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
};

export default nextConfig;
JS
nextjs_allow_dev_origin "$app" dev.blog.local 16.5.0
assert_true "host added to the generated config" grep -q 'allowedDevOrigins: \["dev.blog.local"\],' "$app/next.config.mjs"
assert_true "the rest of the config is kept" grep -q 'export default nextConfig;' "$app/next.config.mjs"
nextjs_allow_dev_origin "$app" dev.blog.local 16.5.0
assert_eq "1" "$(grep -c 'allowedDevOrigins' "$app/next.config.mjs")" "added once"

# 15 writes the empty config on one line.
printf '%s\n' "/** @type {import('next').NextConfig} */" 'const nextConfig = {};' '' 'export default nextConfig;' >"$app/next.config.mjs"
nextjs_allow_dev_origin "$app" dev.blog.local 15.5.31
assert_eq "/** @type {import('next').NextConfig} */
const nextConfig = {
  // Opened at https://dev.blog.local through the docker-env proxy: dev needs it listed.
  allowedDevOrigins: [\"dev.blog.local\"],
};

export default nextConfig;" "$(cat "$app/next.config.mjs")" "a one-line config is opened up"
printf 'const nextConfig = { a: 1 };\n' >"$app/next.config.mjs"
nextjs_allow_dev_origin "$app" dev.blog.local 15.5.31 >/dev/null 2>&1
assert_eq "const nextConfig = { a: 1 };" "$(cat "$app/next.config.mjs")" "a one-line config with options is left alone"

printf 'module.exports = {}\n' >"$app/next.config.js"
rm "$app/next.config.mjs"
nextjs_allow_dev_origin "$app" dev.blog.local 16.5.0 >/dev/null 2>&1
assert_eq "module.exports = {}" "$(cat "$app/next.config.js")" "an unknown config shape is left alone"
nextjs_allow_dev_origin "$app" dev.blog.local 14.2.35
assert_false "14 has no allowedDevOrigins" grep -q allowedDevOrigins "$app/next.config.js"

# --- the scaffold runs create-next-app in a Node container --------------------

PROJECT_ROOT_DIR="$UNIT_TMP/nextjs-scaffold/site"
mkdir -p "$PROJECT_ROOT_DIR"
DOMAIN_FULL=dev.blog.local
NEXTJS_VERSION=16.5.0
NODE_VERSION=24
docker() {
	printf '%s\n' "$@" >"$UNIT_TMP/nextjs-scaffold/docker.args"
	printf '{"name":"dev.blog.local"}\n' >"$PROJECT_ROOT_DIR/package.json"
	printf 'const nextConfig = {\n};\n' >"$PROJECT_ROOT_DIR/next.config.mjs"
}
assert_true "scaffold succeeds" docker_create_nextjs_scaffold
docker_args=$(tr '\n' ' ' <"$UNIT_TMP/nextjs-scaffold/docker.args")
assert_true "uses the picked Node image" grep -q "node:24-alpine sh -c" <<<"$docker_args"
assert_true "runs create-next-app at the picked version" grep -q "create-next-app create-next-app@16.5.0 \\." <<<"$docker_args"
assert_true "files go to the folder owner" grep -q "SITE_OWNER=" <<<"$docker_args"
assert_true "no install into the site folder" grep -q -- "--use-npm --skip-install" <<<"$docker_args"
assert_true "site folder mounted under its own name" grep -q -- "-v $PROJECT_ROOT_DIR:/work/site -w /work/site" <<<"$docker_args"
assert_true "prompts take the defaults" grep -q -- "-e CI=1" <<<"$docker_args"
assert_true "dev origin added after create" grep -q 'dev.blog.local' "$PROJECT_ROOT_DIR/next.config.mjs"

NEXTJS_VERSION=""
assert_false "no version, no scaffold" docker_create_nextjs_scaffold
NEXTJS_VERSION=16.5.0
docker() { return 1; }
assert_false "a failed create-next-app fails the step" docker_create_nextjs_scaffold
unset -f docker

# --- only docker/ comes from the template -------------------------------------

saved_env_dir="$ENV_DIR"
ENV_DIR="$UNIT_TMP/nextjs-scaffold/docker-env"
template="$ENV_DIR/.env-core/templates/nextjs"
mkdir -p "$template/docker" "$template/src/app"
printf 'services: {}\n' >"$template/docker/docker-compose.yml"
printf 'PORT_FRONT=\n' >"$template/docker/.env.example"
printf '{"next":"13.4.19"}\n' >"$template/package.json"
printf 'old\n' >"$template/src/app/page.js"

PROJECT_TYPE=nextjs
PROJECT_ROOT_DIR="$UNIT_TMP/nextjs-scaffold/site2"
mkdir -p "$PROJECT_ROOT_DIR"
fake_scaffold() { printf '{"next":"16.5.0"}\n' >"$PROJECT_ROOT_DIR/package.json"; }
CREATE_SCAFFOLD=fake_scaffold
assert_true "scaffold plus docker files" docker_create_scaffold_with_docker_files local
assert_eq '{"next":"16.5.0"}' "$(cat "$PROJECT_ROOT_DIR/package.json")" "the generated app is kept"
assert_true "compose file copied" test -f "$PROJECT_ROOT_DIR/docker/docker-compose.yml"
assert_true "hidden files in docker/ copied" test -f "$PROJECT_ROOT_DIR/docker/.env.example"
assert_false "template app code not copied" test -e "$PROJECT_ROOT_DIR/src/app/page.js"

CREATE_SCAFFOLD=missing_function
assert_false "a missing scaffold function fails" docker_create_scaffold_with_docker_files local
CREATE_SCAFFOLD=fake_scaffold
rm -rf "$template/docker"
assert_false "a template without docker/ fails" docker_create_scaffold_with_docker_files local

unset CREATE_SCAFFOLD PROJECT_TYPE PROJECT_ROOT_DIR DOMAIN_FULL NEXTJS_VERSION NODE_VERSION
unset -f fake_scaffold scaffold_args
ENV_DIR="$saved_env_dir"
