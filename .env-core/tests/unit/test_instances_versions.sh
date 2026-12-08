#!/bin/bash

unit_source "core/available_projects.sh"
unit_source "project/instances/instances.sh"

iv_saved_env_dir="$ENV_DIR"
iv_saved_instances="$FILE_INSTANCES"
iv_saved_data="$DIR_DATA"
export ENV_DIR="$UNIT_TMP/iv-env"
export DIR_DATA="$UNIT_TMP/iv-data"
export FILE_INSTANCES="$DIR_DATA/instances.json"
mkdir -p "$ENV_DIR/wordpress/dev.blog.local/wp-docker" "$ENV_DIR/nextjs/dev.app.local/docker" "$DIR_DATA"

printf "WP_VERSION='7.0.4'\nPHP_VERSION=\"8.3\"\nCOMPOSE_PROJECT_NAME='blog'\nNODE_VERSION=\${NODE}\n" >"$ENV_DIR/wordpress/dev.blog.local/wp-docker/.env"
printf "NODE_VERSION=22\nNEXTJS_VERSION=16.5.0\n" >"$ENV_DIR/nextjs/dev.app.local/docker/.env"
printf '%s\n' '{"sites":[{"domain_name":"blog","domain_full":"dev.blog.local","project_type":"wordpress"},{"domain_name":"app","domain_full":"dev.app.local","project_type":"nextjs","versions":{"NODE_VERSION":"20"}}]}' >"$FILE_INSTANCES"

assert_eq '{"PHP_VERSION":"8.3","WP_VERSION":"7.0.4"}' \
	"$(instances_versions_from_env "$ENV_DIR/wordpress/dev.blog.local/wp-docker/.env")" "quotes stripped, unset and \${} values skipped"
assert_eq "{}" "$(instances_versions_from_env "$UNIT_TMP/missing.env")" "no file, no versions"

instances_backfill_versions
assert_eq '{"PHP_VERSION":"8.3","WP_VERSION":"7.0.4"}' "$(jq -c '.sites[0].versions' "$FILE_INSTANCES")" "row without versions filled from its .env"
assert_eq '{"NODE_VERSION":"20"}' "$(jq -c '.sites[1].versions' "$FILE_INSTANCES")" "rows that have versions are left alone"

instances_set_versions "$ENV_DIR/nextjs/dev.app.local/docker/.env" app
assert_eq '{"NODE_VERSION":"22","NEXTJS_VERSION":"16.5.0"}' "$(jq -c '.sites[1].versions' "$FILE_INSTANCES")" "set replaces a row's versions"
assert_eq "dev.app.local" "$(jq -r '.sites[1].domain_full' "$FILE_INSTANCES")" "other fields kept"

export ENV_DIR="$iv_saved_env_dir" FILE_INSTANCES="$iv_saved_instances" DIR_DATA="$iv_saved_data"
