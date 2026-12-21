#!/bin/bash

# project/database/database_backups_clear.sh: Clear backups (terminal System → Backups,
# Web UI System → docker-env storage) removes the backup folders of deleted sites, or all.

unit_source "core/disk_helpers.sh"
unit_source "project/instances/instances.sh"
unit_source "project/database/database_backups_clear.sh"

bc_saved_data="$DIR_DATA"
bc_saved_instances="$FILE_INSTANCES"
export DIR_DATA="$UNIT_TMP/bc-data"
export FILE_INSTANCES="$DIR_DATA/instances.json"
mkdir -p "$DIR_DATA/backups/blog" "$DIR_DATA/backups/old-shop" "$DIR_DATA/backups/gone"
printf 'x\n' >"$DIR_DATA/backups/blog/dump-db-2026-01-01-000000.sql"
printf 'x\n' >"$DIR_DATA/backups/old-shop/dump-db-2026-01-01-000000.sql"
printf 'keep\n' >"$DIR_DATA/other.json"
printf '%s\n' '{"sites":[{"domain_name":"blog","status":"active"}]}' >"$FILE_INSTANCES"

assert_eq "gone old-shop" "$(backups_site_dirs deleted | sort | tr '\n' ' ' | sed 's/ $//')" "deleted: folders of sites not in the list"
assert_eq "3" "$(backups_summary all | awk '{print $1}')" "all: every site folder counts"

backups_clear deleted >/dev/null
assert_true "a current site's backups stay" test -f "$DIR_DATA/backups/blog/dump-db-2026-01-01-000000.sql"
assert_false "a deleted site's backups go" test -e "$DIR_DATA/backups/old-shop"
assert_false "an empty folder of a deleted site goes" test -e "$DIR_DATA/backups/gone"

assert_false "an unknown scope is refused" backups_clear everything
assert_true "the refused call removed nothing" test -d "$DIR_DATA/backups/blog"

backups_clear all >/dev/null
assert_false "all: current sites' backups go too" test -e "$DIR_DATA/backups/blog"
assert_true "the backups folder itself stays" test -d "$DIR_DATA/backups"
assert_true "nothing outside the backups folder is touched" test -f "$DIR_DATA/other.json"

rm -rf "$DIR_DATA/backups"
assert_true "no backups folder is fine" backups_clear all

export DIR_DATA="$bc_saved_data" FILE_INSTANCES="$bc_saved_instances"
