#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# The database copies docker-env keeps in .env-core/data/backups/<site>, one folder per
# site (database_snapshot_before_delete writes them, so a deleted site's last copy stays).
# Clear backups, in the terminal (System → Backups) and the Web UI (System → docker-env
# storage), removes them by scope:
#   deleted  only the folders of sites that are no longer in the site list
#   all      every site's folder, current sites too

backups_root() {
	printf '%s' "$DIR_DATA/backups"
}

# Site folder names in the backups folder, one per line. "deleted": only sites that are
# not in instances.json.
backups_site_dirs() {
	local scope="${1:-all}"
	local root dir name known=""

	root=$(backups_root)
	[[ -d "$root" ]] || return 0
	if [[ "$scope" == "deleted" ]]; then
		known=$(instances_domain_names)
	fi
	for dir in "$root"/*/; do
		[[ -d "$dir" ]] || continue
		name=$(basename "$dir")
		if [[ "$scope" == "deleted" ]] && grep -qxF -- "$name" <<<"$known"; then
			continue
		fi
		printf '%s\n' "$name"
	done
}

# "<folders> <kb>" for a scope, for the menu hints.
backups_summary() {
	local scope="${1:-all}"
	local root name count=0 kb=0

	root=$(backups_root)
	while IFS= read -r name; do
		[[ -n "$name" ]] || continue
		count=$((count + 1))
		kb=$((kb + $(disk_size_kb "$root/$name")))
	done < <(backups_site_dirs "$scope")
	printf '%s %s\n' "$count" "$kb"
}

# backups_clear deleted|all: removes the site folders of that scope. Only plain folder
# names right under the backups folder are removed, never a path.
backups_clear() {
	local scope="${1:-}"
	local root name count=0

	case "$scope" in
	deleted | all) ;;
	*)
		ECHO_ERROR "Unknown backups scope: ${scope}"
		return 1
		;;
	esac

	root=$(backups_root)
	while IFS= read -r name; do
		[[ -n "$name" && "$name" != */* && "$name" != "." && "$name" != ".." ]] || continue
		rm -rf -- "${root:?}/${name:?}"
		count=$((count + 1))
	done < <(backups_site_dirs "$scope")

	if ((count == 0)); then
		ECHO_TEXT "No backups to clear"
	elif [[ "$scope" == "deleted" ]]; then
		ECHO_SUCCESS "Backups cleared for ${count} deleted site(s)"
	else
		ECHO_SUCCESS "Backups cleared for ${count} site(s)"
	fi
}
