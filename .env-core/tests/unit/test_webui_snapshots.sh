#!/bin/bash

# SC2329: stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "core/disk_helpers.sh"
unit_source "project/instances/instances.sh"
unit_source "system/webui/webui_clone.sh"
unit_source "system/webui/webui_snapshots.sh"

sn="$UNIT_TMP/snapshots"
mkdir -p "$sn"

# --- names and ids ---
assert_true "a timestamp id is safe" webui_snapshot_id_is_safe "2026-12-09-143012"
assert_true "a second one in the same second is safe" webui_snapshot_id_is_safe "2026-12-09-143012-2"
assert_false "a path is not an id" webui_snapshot_id_is_safe "../2026-12-09-143012"
assert_false "an empty id is refused" webui_snapshot_id_is_safe ""
assert_eq "before update" "$(webui_snapshot_clean_name $'  before\001 update  ')" "names lose control characters and outer spaces"
sn_long=$(webui_snapshot_clean_name "$(printf 'a%.0s' {1..120})")
assert_eq 80 "${#sn_long}" "names are cut at 80 characters"

mkdir -p "$sn/ids"
sn_first=$(webui_snapshot_new_id "$sn/ids")
mkdir -p "$sn/ids/$sn_first"
sn_second=$(webui_snapshot_new_id "$sn/ids")
assert_true "a new id is safe" webui_snapshot_id_is_safe "$sn_first"
assert_true "the next id differs when the time is taken" test "$sn_first" != "$sn_second"

assert_eq "1.5 MB" "$(disk_human_bytes 1572864)" "sizes read as people write them"
assert_eq "512 B" "$(disk_human_bytes 512)" "small sizes in bytes"

# --- files: packed without generated folders, restored exactly ---
site="$sn/site"
mkdir -p "$site/wp-content/themes/t" "$site/wp-content/cache" "$site/wp-content/node_modules/x"
printf 'theme v1\n' >"$site/wp-content/themes/t/style.css"
printf 'cached\n' >"$site/wp-content/cache/page.html"
printf 'x\n' >"$site/wp-content/node_modules/x/index.js"

assert_true "files are packed" webui_snapshot_pack "$site" wordpress "$sn/files.tar.gz"
assert_false "cache is not packed" bash -c "tar -tzf '$sn/files.tar.gz' | grep -q cache/page.html"
assert_false "node_modules is not packed" bash -c "tar -tzf '$sn/files.tar.gz' | grep -q node_modules"

printf 'theme v2\n' >"$site/wp-content/themes/t/style.css"
printf 'new\n' >"$site/wp-content/themes/t/added.php"
assert_true "files are restored" webui_snapshot_unpack "$sn/files.tar.gz" "$site" wordpress
assert_eq "theme v1" "$(cat "$site/wp-content/themes/t/style.css")" "a changed file goes back"
assert_false "a file made after the snapshot is removed" test -e "$site/wp-content/themes/t/added.php"
assert_true "generated folders are kept" test -e "$site/wp-content/node_modules/x/index.js"

printf 'not gzip\n' >"$sn/broken.tar.gz"
assert_false "a damaged archive is refused" webui_snapshot_unpack "$sn/broken.tar.gz" "$site" wordpress >/dev/null 2>&1
assert_eq "theme v1" "$(cat "$site/wp-content/themes/t/style.css")" "a damaged archive leaves the files alone"

# --- version differences, for the warning after a restore ---
assert_eq "PHP_VERSION: 8.2 in the snapshot, 8.4 now" \
	"$(webui_snapshot_version_changes '{"PHP_VERSION":"8.2","WP_VERSION":"7.0"}' '{"PHP_VERSION":"8.4","WP_VERSION":"7.0"}')" \
	"a changed version is reported"
assert_eq "" "$(webui_snapshot_version_changes '{}' '{"PHP_VERSION":"8.4"}')" "a snapshot without versions reports nothing"

# --- take, list, restore and delete on a site without a database ---
sn_saved_instances="$FILE_INSTANCES"
export FILE_INSTANCES="$sn/instances.json"
printf '%s\n' '{"sites":[{"domain_name":"blog","domain_full":"dev.blog.local","versions":{"PHP_VERSION":"8.3"}}]}' >"$FILE_INSTANCES"
DOMAIN_NAME=blog
PROJECT_TYPE=wordpress
PROJECT_ROOT_DIR="$site"
DB_TYPE=0
DOCKER_CONTAINER_DB=""

assert_true "a snapshot is taken" webui_snapshot_take "before update" >/dev/null
sn_id="$WEBUI_SNAPSHOT_ID"
sn_dir="$(webui_snapshot_dir blog)/$sn_id"
assert_true "it has the files" test -s "$sn_dir/files.tar.gz"
assert_false "no database without one" test -e "$sn_dir/database.sql.gz"
assert_eq "before update|wordpress|dev.blog.local|8.3|false" \
	"$(jq -r '[.name, .type, .domainFull, .versions.PHP_VERSION, .auto] | join("|")' "$sn_dir/snapshot.json")" \
	"its details are saved"
assert_false "no half-made folder is left" bash -c "ls -A '$(webui_snapshot_dir blog)' | grep -q '^.tmp-'"

sleep 1
webui_snapshot_take "" 1 >/dev/null
sn_auto="$WEBUI_SNAPSHOT_ID"
assert_eq "$sn_auto $sn_id" "$(webui_snapshot_list_json | jq -r '[.snapshots[].id] | join(" ")')" "the list is newest first"
assert_eq "true" "$(webui_snapshot_list_json | jq -r --arg id "$sn_auto" '.snapshots[] | select(.id == $id) | .auto')" "automatic snapshots are marked"

printf 'theme v3\n' >"$site/wp-content/themes/t/style.css"
printf '%s\n' '{"sites":[{"domain_name":"blog","domain_full":"dev.blog.local","versions":{"PHP_VERSION":"8.4"}}]}' >"$FILE_INSTANCES"
sn_out=$(webui_snapshot_restore_selected "$sn_id" 1 2>&1)
assert_eq "theme v1" "$(cat "$site/wp-content/themes/t/style.css")" "a restore puts the files back"
assert_true "the restore warns about changed versions" grep -q "PHP_VERSION: 8.3 in the snapshot, 8.4 now" <<<"$sn_out"
assert_eq 3 "$(webui_snapshot_list_json | jq '.snapshots | length')" "the state before the restore is saved first"
assert_eq "Before restoring before update" "$(webui_snapshot_list_json | jq -r '.snapshots[0].name')" "and named after the restored one"

webui_snapshot_restore_selected "$sn_id" 0 >/dev/null 2>&1
assert_eq 3 "$(webui_snapshot_list_json | jq '.snapshots | length')" "--no-backup saves nothing first"

PROJECT_TYPE=bedrock
assert_false "a snapshot of another type is refused" webui_snapshot_restore_selected "$sn_id" 0 >/dev/null 2>&1
PROJECT_TYPE=wordpress
assert_false "an unsafe id is refused" webui_snapshot_restore_selected "../x" 0 >/dev/null 2>&1

assert_true "a snapshot is deleted" webui_snapshot_delete_selected "$sn_auto" >/dev/null
assert_false "its folder is gone" test -e "$(webui_snapshot_dir blog)/$sn_auto"
assert_false "deleting a missing one fails" webui_snapshot_delete_selected "$sn_auto" >/dev/null 2>&1

PROJECT_TYPE=elasticsearch
assert_false "Elasticsearch has no snapshots" webui_snapshot_take "" >/dev/null 2>&1

DB_TYPE=MYSQL
DOCKER_CONTAINER_DB=blog-mysql
PROJECT_TYPE=wordpress
container_is_running() { return 1; }
assert_false "a stopped database is refused" webui_snapshot_take "" >/dev/null 2>&1

# --- the database comes back before the files, so the site's hooks do not run then ---
container_is_running() { return 0; }
PROJECT_DATABASE_DIR="$sn/database"
webui_db_import() { printf '%s %s' "${DOCKER_ENV_HOOKS:-1}" "$(cat "$site/wp-content/themes/t/style.css")" >"$sn/import"; }
printf 'dump' | gzip >"$sn_dir/database.sql.gz"
jq '.database = "MYSQL"' "$sn_dir/snapshot.json" >"$sn/meta.json" && mv "$sn/meta.json" "$sn_dir/snapshot.json"
printf 'theme v4\n' >"$site/wp-content/themes/t/style.css"
assert_true "a snapshot with a database is restored" webui_snapshot_restore_selected "$sn_id" 0 >/dev/null 2>&1
assert_eq "0 theme v4" "$(cat "$sn/import")" "its database is imported with the hooks off, before the files"
assert_eq "theme v1" "$(cat "$site/wp-content/themes/t/style.css")" "and the files follow"
assert_eq "1" "${DOCKER_ENV_HOOKS:-1}" "the hooks are on again after it"

unset -f container_is_running webui_db_import
unset DOMAIN_NAME PROJECT_TYPE PROJECT_ROOT_DIR PROJECT_DATABASE_DIR DB_TYPE DOCKER_CONTAINER_DB WEBUI_SNAPSHOT_ID
export FILE_INSTANCES="$sn_saved_instances"
