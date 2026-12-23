#!/bin/bash

# Export files: what import accepts before it makes anything.

# SC2329: the stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "core/disk_helpers.sh"
unit_source "core/core_security.sh"
unit_source "project/instances/instances.sh"
unit_source "project/setup/env_file.sh"
unit_source "project/database/database_helpers.sh"
unit_source "system/webui/webui_versions.sh"
unit_source "system/webui/webui_clone.sh"
unit_source "system/webui/webui_snapshots.sh"
unit_source "system/webui/webui_export.sh"

ex_tmp="$UNIT_TMP/export"
mkdir -p "$ex_tmp/parts" "$ex_tmp/out"
ex_saved_data="$DIR_DATA"
DIR_DATA="$ex_tmp/data"

# --- members: only the three known names ---
assert_true "site.json is a member" webui_export_member_ok "site.json"
assert_true "./files.tar.gz is a member" webui_export_member_ok "./files.tar.gz"
assert_true "database.sql.gz is a member" webui_export_member_ok "database.sql.gz"
assert_false "a path is refused" webui_export_member_ok "../site.json"
assert_false "a folder is refused" webui_export_member_ok "wp-content/"
assert_false "another file is refused" webui_export_member_ok "run.sh"

# --- where a file is looked for ---
assert_eq "$DIR_DATA/imports/blog.docker-env.tar" "$(webui_import_path blog.docker-env.tar)" "a bare name is in the imports folder"
assert_eq "/tmp/x/blog.docker-env.tar" "$(webui_import_path /tmp/x/blog.docker-env.tar)" "a path stays a path"

# A small valid export: site.json, files.tar.gz, database.sql.gz.
ex_make() {
	local out="$1" meta="$2"
	rm -rf "$ex_tmp/parts" && mkdir -p "$ex_tmp/parts/src/themes"
	printf 'hello' >"$ex_tmp/parts/src/themes/style.css"
	tar -C "$ex_tmp/parts/src" -czf "$ex_tmp/parts/files.tar.gz" .
	printf '%s\n' "${EX_SQL:-SELECT 1;}" | gzip -c >"$ex_tmp/parts/database.sql.gz"
	printf '%s\n' "$meta" >"$ex_tmp/parts/site.json"
	tar -C "$ex_tmp/parts" -cf "$out" site.json files.tar.gz database.sql.gz
}
ex_meta='{"format":"docker-env-site","formatVersion":1,"name":"blog","type":"wordpress","domainFull":"dev.blog.local","database":"MYSQL","versions":{"PHP_VERSION":"8.4"}}'

ex_make "$ex_tmp/good.tar" "$ex_meta"
meta=$(webui_import_open "$ex_tmp/good.tar" "$ex_tmp/out/good" 2>/dev/null)
assert_eq "blog" "$(jq -r .name <<<"$meta")" "a valid export opens and gives its site.json"
assert_true "its files are unpacked" test -f "$ex_tmp/out/good/files.tar.gz"

ex_make "$ex_tmp/newer.tar" '{"format":"docker-env-site","formatVersion":2,"name":"blog","type":"wordpress"}'
assert_false "a newer format is refused" webui_import_open "$ex_tmp/newer.tar" "$ex_tmp/out/newer"

ex_make "$ex_tmp/other.tar" '{"format":"something-else","formatVersion":1}'
assert_false "another format is refused" webui_import_open "$ex_tmp/other.tar" "$ex_tmp/out/other"

# An archive with a path that climbs out: refused before anything is unpacked.
mkdir -p "$ex_tmp/evil/inner"
printf 'x' >"$ex_tmp/evil/escape.txt"
cp "$ex_tmp/parts/site.json" "$ex_tmp/evil/inner/site.json"
tar -C "$ex_tmp/evil/inner" -cf "$ex_tmp/evil.tar" site.json ../escape.txt 2>/dev/null
assert_false "a member outside the archive is refused" webui_import_open "$ex_tmp/evil.tar" "$ex_tmp/out/evil"
assert_false "and nothing is unpacked" test -e "$ex_tmp/out/evil/site.json"

printf 'not a tar' >"$ex_tmp/plain.tar"
assert_false "a file that is not a tar is refused" webui_import_open "$ex_tmp/plain.tar" "$ex_tmp/out/plain"
assert_false "a missing file is refused" webui_import_open "$ex_tmp/none.tar" "$ex_tmp/out/none"

# Damaged parts: refused after the checks, before the site is made.
ex_make "$ex_tmp/broken.tar" "$ex_meta"
mkdir -p "$ex_tmp/b" && tar -C "$ex_tmp/b" -xf "$ex_tmp/broken.tar"
printf 'not gzip' >"$ex_tmp/b/files.tar.gz"
tar -C "$ex_tmp/b" -cf "$ex_tmp/broken.tar" site.json files.tar.gz database.sql.gz
assert_false "damaged files are refused" webui_import_open "$ex_tmp/broken.tar" "$ex_tmp/out/broken"

# --- table prefix ---
ex_saved_instances="$FILE_INSTANCES"
export FILE_INSTANCES="$ex_tmp/instances.json"
printf '%s\n' '{"sites":[]}' >"$FILE_INSTANCES"
ex_shop_sql=$(printf 'CREATE TABLE `shop_%s` (\n);\n' options posts users)

# The whole Import, with its steps stubbed: what the create step is given, or nothing.
ex_import() (
	webui_cli_boot() { :; }
	env_mode() { :; }
	build_visible_projects() { AVAILABLE_PROJECTS=(wordpress bedrock php); }
	version_catalog_has() { return 0; }
	webui_import_fill() { return 0; }
	_webui_clone_cli() { [[ "$1" == "create" ]] && echo "$*" >"$ex_tmp/create-args"; }
	: >"$ex_tmp/create-args"
	webui_import_site "$1" copy >"$ex_tmp/import-out" 2>&1
	local status=$?
	cat "$ex_tmp/create-args"
	return "$status"
)
ex_with() { jq -c "$1" <<<"$ex_meta"; }

EX_SQL="$ex_shop_sql" ex_make "$ex_tmp/prefix.tar" "$(ex_with '.tablePrefix = "blog_"')"
assert_eq "create wordpress copy PHP_VERSION=8.4 TABLE_PREFIX=blog_" "$(ex_import "$ex_tmp/prefix.tar")" "the exported prefix is used"
EX_SQL="$ex_shop_sql" ex_make "$ex_tmp/bedrock.tar" "$(ex_with '.tablePrefix = "blog_" | .type = "bedrock"')"
assert_eq "create bedrock copy PHP_VERSION=8.4 TABLE_PREFIX=blog_" "$(ex_import "$ex_tmp/bedrock.tar")" "Bedrock too"
EX_SQL="$ex_shop_sql" ex_make "$ex_tmp/older.tar" "$ex_meta"
assert_eq "create wordpress copy PHP_VERSION=8.4 TABLE_PREFIX=shop_" "$(ex_import "$ex_tmp/older.tar")" "an older export: the prefix is read from its dump"
assert_eq "create wordpress copy PHP_VERSION=8.4" "$(ex_import "$ex_tmp/good.tar")" "no prefix found: the import still works, with the default"
ex_make "$ex_tmp/php.tar" "$(ex_with '.tablePrefix = "blog_" | .type = "php"')"
assert_eq "create php copy PHP_VERSION=8.4" "$(ex_import "$ex_tmp/php.tar")" "a type without a prefix gets none"

# Multisite: the field, or for an older file the network's tables in its dump.
ex_network_sql=$(printf 'CREATE TABLE `shop_%s` (\n);\n' options posts users blogs site)
ex_ms="create wordpress copy PHP_VERSION=8.4 TABLE_PREFIX=shop_"
EX_SQL="$ex_network_sql" ex_make "$ex_tmp/ms-old.tar" "$ex_meta"
assert_eq "$ex_ms MULTISITE=2" "$(ex_import "$ex_tmp/ms-old.tar")" "an older export of a network is imported as one"
EX_SQL="$ex_network_sql" ex_make "$ex_tmp/ms-off.tar" "$(ex_with '.multisite = false')"
assert_eq "$ex_ms" "$(ex_import "$ex_tmp/ms-off.tar")" "the field wins over the dump"
EX_SQL="$ex_shop_sql" ex_make "$ex_tmp/ms-on.tar" "$(ex_with '.multisite = true')"
assert_eq "$ex_ms MULTISITE=2" "$(ex_import "$ex_tmp/ms-on.tar")" "an exported network is imported as one"
EX_SQL="$ex_shop_sql" ex_make "$ex_tmp/ms-odd.tar" "$(ex_with '.multisite = "x; id"')"
assert_eq "$ex_ms" "$(ex_import "$ex_tmp/ms-odd.tar")" "only true turns it on"

for ex_bad in '"wp_|e id|"' '"wp_'"'"'"' '"a b"' '"wp_\nX=1"' '["wp_"]'; do
	ex_make "$ex_tmp/bad-prefix.tar" "$(ex_with ".tablePrefix = ${ex_bad}")"
	assert_false "prefix ${ex_bad} is refused" ex_import "$ex_tmp/bad-prefix.tar"
	assert_eq "" "$(cat "$ex_tmp/create-args")" "and no site is made for ${ex_bad}"
	assert_true "and it says why" grep -q "table prefix" "$ex_tmp/import-out"
done

# A refused file: the reason is shown, not only a failure.
ex_refused() {
	assert_false "$1: refused" ex_import "$ex_tmp/$1.tar"
	assert_contains "$(cat "$ex_tmp/import-out")" "$2" "$1: says why"
}
ex_refused newer "from a newer docker-env (format 2)"
ex_refused other "not a docker-env export file (site.json)"
ex_refused plain "not a tar archive"
ex_refused broken "damaged (files.tar.gz)"
ex_refused none "File not found"

# Export writes the site's prefix, without a new format version.
ex_export() (
	ex_type="$1"
	webui_cli_boot() { :; }
	webui_select_project() { DOMAIN_NAME=blog PROJECT_TYPE="$ex_type" PROJECT_DOCKER_DIR="$ex_tmp/docker"; }
	webui_snapshot_build() {
		mkdir -p "$1"
		cp "$ex_tmp/parts/files.tar.gz" "$ex_tmp/parts/database.sql.gz" "$1/"
		WEBUI_PACK_DB=MYSQL
	}
	rm -rf "$DIR_DATA/exports"
	webui_export_site blog >/dev/null 2>&1
	tar -xOf "$DIR_DATA"/exports/blog-*.docker-env.tar site.json
)
mkdir -p "$ex_tmp/docker"
printf "TABLE_PREFIX='blog_'\n" >"$ex_tmp/docker/.env"
assert_eq "blog_ 1" "$(ex_export wordpress | jq -r '"\(.tablePrefix) \(.formatVersion)"')" "export writes the prefix, same format version"
assert_eq "false" "$(ex_export php | jq -r 'has("tablePrefix") or has("multisite")')" "a type that is not WordPress has neither field"
assert_eq "false" "$(ex_export wordpress | jq -r '.multisite')" "a single site is exported as one"
assert_eq "false" "$(ex_export bedrock | jq -r 'has("multisite")')" "Bedrock's network is in its app folder"
printf 'WP_ALLOW_MULTISITE=1\n' >>"$ex_tmp/docker/.env"
assert_eq "true" "$(ex_export wordpress | jq -r '.multisite')" "a network is exported as one"

unset -f ex_import ex_export ex_with ex_refused
unset EX_SQL
export FILE_INSTANCES="$ex_saved_instances"
DIR_DATA="$ex_saved_data"
