#!/bin/bash

# core/disk_helpers.sh: sizes for the Disk Usage and Mac cleanup menus, snapshots, exports
# and nginx log cleanup, and the build-artifact search of Disk Usage.

unit_source "core/disk_helpers.sh"

dh="$UNIT_TMP/disk-helpers"
mkdir -p "$dh"

# Sizes
assert_eq "0" "$(disk_size_kb "$dh/missing")" "a missing path is 0 KB"
head -c 204800 /dev/zero >"$dh/200k"
dh_kb=$(disk_size_kb "$dh/200k")
assert_true "a 200 KB file is about 200 KB" test "$dh_kb" -ge 196 -a "$dh_kb" -le 260

assert_eq "512 B" "$(disk_human_bytes 512)" "bytes"
assert_eq "1.5 MB" "$(disk_human_bytes 1572864)" "megabytes"
assert_eq "2.0 GB" "$(disk_human_bytes 2147483648)" "gigabytes"
assert_eq "0 B" "$(disk_human_bytes "")" "nothing is 0 B"
assert_eq "1.5 MB" "$(disk_human_kb 1536)" "from KB"
assert_true "free space names the disk size" eval '[[ "$(disk_free_space "$dh")" == *" free of "* ]]'

# Build artifacts: only next to the file that makes them.
mkdir -p "$dh/app/node_modules/x" "$dh/app/build" "$dh/notes/build" "$dh/rust/target" "$dh/plain/target"
touch "$dh/app/package.json" "$dh/app/Makefile" "$dh/rust/Cargo.toml"
dh_found=$(disk_find_build_artifacts "$dh" | tr '\0' '\n' | sed "s#^$dh/##" | sort | tr '\n' ' ')
assert_eq "app/build app/node_modules rust/target " "$dh_found" "artifacts next to their build files only"
