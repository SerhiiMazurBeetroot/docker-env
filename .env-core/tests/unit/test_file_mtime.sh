#!/bin/bash

# file_mtime: a file's modified time on both stats. GNU stat (Linux, where the Web UI
# container runs the CLI) answers `stat -f` with a file system report instead of an
# error; reading that report as a time broke Web UI actions ("File: unbound variable")
# and scrambled the order of database backups to rotate.

unit_source "core/core_helpers.sh"
unit_source "project/database/database_create_dump.sh"

fm_dir="$UNIT_TMP/file-mtime"
mkdir -p "$fm_dir"
printf 'x' >"$fm_dir/a"
fm_real=$(command stat -c %Y "$fm_dir/a" 2>/dev/null || command stat -f %m "$fm_dir/a")

assert_eq "$fm_real" "$(file_mtime "$fm_dir/a")" "this machine's stat"
assert_false "a missing file has no time" file_mtime "$fm_dir/none"

# GNU stat: -c works; -f is the file system report (and succeeds).
fm_true_mtime() { command stat -c %Y "$1" 2>/dev/null || command stat -f %m "$1"; }
fm_gnu_stat() {
	if [[ "$1" == "-c" && "$2" == "%Y" ]]; then
		[[ -e "$3" ]] || return 1
		fm_true_mtime "$3"
		return 0
	fi
	if [[ "$1" == "-f" ]]; then
		printf '  File: "%s"\n    ID: 0        Namelen: 255     Type: overlayfs\n' "$3"
		return 0
	fi
	return 1
}
# BSD stat: -c is an illegal option; -f %m is the time.
fm_bsd_stat() {
	if [[ "$1" == "-f" && "$2" == "%m" ]]; then
		[[ -e "$3" ]] || return 1
		fm_true_mtime "$3"
		return 0
	fi
	printf 'stat: illegal option -- c\n' >&2
	return 1
}

stat() { fm_gnu_stat "$@"; }
assert_eq "$fm_real" "$(file_mtime "$fm_dir/a")" "GNU stat: the time, not the file system report"
assert_false "GNU stat: a missing file has no time" file_mtime "$fm_dir/none"

stat() { fm_bsd_stat "$@"; }
assert_eq "$fm_real" "$(file_mtime "$fm_dir/a")" "BSD stat"

# The diagnostics lock check: no "File: unbound variable" with GNU stat.
unit_source "core/diagnostics.sh"
stat() { fm_gnu_stat "$@"; }
mkdir -p "$fm_dir/lock"
assert_false "a fresh lock is not stale (GNU stat)" _diagnostic_lock_stale "$fm_dir/lock"
touch -t 202001010000 "$fm_dir/lock" 2>/dev/null || touch -d "2020-01-01 00:00" "$fm_dir/lock"
assert_true "an old lock is stale (GNU stat)" _diagnostic_lock_stale "$fm_dir/lock"

# Backup rotation with GNU stat keeps the newest ones.
fm_rot="$UNIT_TMP/file-mtime-rotate"
mkdir -p "$fm_rot"
for fm_month in 01 02 03 04; do
	fm_file="$fm_rot/dump-db-2024-${fm_month}-01-000000.sql"
	printf '%s\n' "$fm_month" >"$fm_file"
	touch -t "2024${fm_month}010000" "$fm_file" 2>/dev/null || touch -d "2024-${fm_month}-01 00:00" "$fm_file"
done
BACKUP_KEEP=2
database_backup_rotate "$fm_rot"
assert_eq "dump-db-2024-03-01-000000.sql dump-db-2024-04-01-000000.sql" "$(cd "$fm_rot" && echo *)" "GNU stat: the two newest backups are kept"

unset -f stat fm_gnu_stat fm_bsd_stat fm_true_mtime
unset BACKUP_KEEP
