#!/bin/bash

# Export files: what import accepts before it makes anything.

unit_source "core/disk_helpers.sh"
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
	printf 'SELECT 1;\n' | gzip -c >"$ex_tmp/parts/database.sql.gz"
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

DIR_DATA="$ex_saved_data"
