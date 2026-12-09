#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Site snapshots (Web UI site page → Snapshots, terminal site menu → More → Snapshots):
#   snapshot list    <domain>                    JSON, newest first
#   snapshot create  <domain> [name]             the site's files and database, as they are now
#   snapshot restore <domain> <id> [--no-backup] put them back; first saves the current state
#   snapshot delete  <domain> <id>
#
# A snapshot is a folder in .env-core/data/snapshots/<domain>/<id>/ (outside the site's
# files, so git, Clone and ZIP archives never pick it up):
#   files.tar.gz      the type's content folders, as Clone copies them (webui_clone_paths)
#   database.sql.gz   a dump of the site's database, when it has one
#   snapshot.json     name, date, type, address, versions and size
# The site's docker settings and versions are not part of it: a restore keeps them, and
# warns when they differ from the ones the snapshot was taken with.
# Deleting a site keeps its snapshots, so a new site with the same name can restore them.

WEBUI_SNAPSHOT_ID_RE='^[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}(-[0-9]{1,3})?$'

webui_snapshot_dir() {
	printf '%s/snapshots/%s' "$DIR_DATA" "$1"
}

webui_snapshot_id_is_safe() {
	[[ "${1:-}" =~ $WEBUI_SNAPSHOT_ID_RE ]]
}

# A name is one line of up to 80 characters; control characters are removed.
webui_snapshot_clean_name() {
	printf '%s' "${1:-}" | tr -d '\000-\037\177' | cut -c1-80 | sed 's/^[[:space:]]*//; s/[[:space:]]*$//'
}

# A new id in DIR: the time, then -2, -3, ... when two are taken in the same second.
webui_snapshot_new_id() {
	local dir="$1" stamp id i=2
	stamp=$(date +"%Y-%m-%d-%H%M%S")
	id="$stamp"
	while [[ -e "$dir/$id" || -e "$dir/.tmp-$id" ]]; do
		id="${stamp}-${i}"
		i=$((i + 1))
	done
	printf '%s' "$id"
}

# Archives are made on macOS (terminal) and in the Web UI container (GNU tar) alike.
# macOS tar would store Finder metadata and extended attributes, which GNU tar warns
# about on restore: they are left out, and GNU tar skips the warning for older archives.
webui_snapshot_tar_flags() {
	case "$1:$(tar --version 2>/dev/null | head -n 1)" in
	create:*bsdtar*) printf '%s\n' --no-xattrs --no-mac-metadata ;;
	extract:*GNU*) printf '%s\n' --warning=no-unknown-keyword ;;
	esac
	return 0
}

# The type's content folder (relative to the site folder) packed into OUT. One folder per type.
webui_snapshot_pack() {
	local root="$1" type="$2" out="$3" rel item
	local -a excludes=() flags=()
	rel=$(webui_clone_paths "$type" | head -n 1)
	[[ -n "$rel" ]] || return 1
	while IFS= read -r item; do
		excludes+=("--exclude=$item")
	done < <(webui_clone_excludes "$type")
	while IFS= read -r item; do
		[[ -n "$item" ]] && flags+=("$item")
	done < <(webui_snapshot_tar_flags create)
	mkdir -p "$root/$rel"
	COPYFILE_DISABLE=1 tar -C "$root/$rel" ${flags[@]+"${flags[@]}"} "${excludes[@]}" -czf "$out" .
}

# Replaces the content folder with the archive's, so files made after the snapshot go
# too. What webui_clone_excludes names (docker settings, generated folders) is kept.
webui_snapshot_unpack() {
	local archive="$1" root="$2" type="$3" rel to item
	local -a keep=() flags=()
	rel=$(webui_clone_paths "$type" | head -n 1)
	[[ -n "$rel" && -f "$archive" ]] || return 1
	# Checked before anything is removed: a damaged archive leaves the files as they are.
	if ! gzip -t "$archive" 2>/dev/null; then
		ECHO_ERROR "The snapshot's files are damaged: ${archive}"
		return 1
	fi
	to="$root/$rel"
	mkdir -p "$to"
	while IFS= read -r item; do
		keep+=(! -name "${item#./}")
	done < <(webui_clone_excludes "$type")
	while IFS= read -r item; do
		[[ -n "$item" ]] && flags+=("$item")
	done < <(webui_snapshot_tar_flags extract)
	find "$to" -mindepth 1 -maxdepth 1 "${keep[@]}" -exec rm -rf {} + || return 1
	tar -C "$to" ${flags[@]+"${flags[@]}"} -xzf "$archive"
}

# The site's versions from its row in instances.json, as JSON ({} when none).
webui_snapshot_versions() {
	local json
	json=$(jq -c --arg d "$DOMAIN_NAME" '.sites[]? | select(.domain_name == $d) | .versions // empty' "$FILE_INSTANCES" 2>/dev/null)
	[[ -n "$json" ]] || json='{}'
	printf '%s' "$json"
}

# Size of a folder in bytes.
webui_snapshot_size() {
	local kb
	kb=$(du -sk "$1" 2>/dev/null | awk '{print $1}')
	printf '%s' "$(( ${kb:-0} * 1024 ))"
}

webui_snapshot_meta() {
	local dir="$1" id
	id=$(basename "$dir")
	webui_snapshot_id_is_safe "$id" && [[ -f "$dir/snapshot.json" ]] || return 1
	jq -c --arg id "$id" '. + {id: $id}' "$dir/snapshot.json" 2>/dev/null
}

# Packs the site already selected (webui_select_project) into the folder OUT:
#   database.sql.gz   when the site has a database (it must be running)
#   files.tar.gz      the type's content folder
# Used by snapshots and by exports (webui_export.sh). WHAT names the result in messages
# ("snapshot", "export"). Sets WEBUI_PACK_DB to the database type, or "" without one.
# On failure OUT may hold a part: the caller removes it.
webui_snapshot_build() {
	local out="$1" what="${2:-snapshot}" tag name_db
	WEBUI_PACK_DB=""

	if [[ -z "$(webui_clone_paths "${PROJECT_TYPE:-}")" ]]; then
		ECHO_ERROR "${PROJECT_TYPE:-This} sites have no ${what}s: their data is not in the site's files."
		return 1
	fi

	if [[ "${DB_TYPE:-0}" != "0" && -n "${DOCKER_CONTAINER_DB:-}" ]]; then
		if ! container_is_running "$DOCKER_CONTAINER_DB"; then
			ECHO_ERROR "Start ${DOMAIN_NAME} first: the ${what} includes its database."
			return 1
		fi
		name_db=$(instances_get db_name 2>/dev/null || true)
		DB_NAME="${name_db:-${DB_NAME:-}}"
		if [[ -z "$DB_NAME" ]]; then
			ECHO_ERROR "No database name for ${DOMAIN_NAME}"
			return 1
		fi
		ECHO_YELLOW "Saving the database..."
		mkdir -p "$PROJECT_DATABASE_DIR" "$out"
		# Not named dump-*: the dump folder's rotation keeps its hands off it.
		tag=$(basename "$out")
		DUMP_FILE="${what}-${tag#.tmp-}.sql"
		if ! database_create_dump; then
			rm -f "${PROJECT_DATABASE_DIR:?}/${DUMP_FILE}"
			ECHO_ERROR "The database could not be saved, so no ${what} was made."
			return 1
		fi
		if ! gzip -c "$PROJECT_DATABASE_DIR/$DUMP_FILE" >"$out/database.sql.gz"; then
			rm -f "${PROJECT_DATABASE_DIR:?}/${DUMP_FILE}"
			ECHO_ERROR "The database could not be saved, so no ${what} was made. Check the free disk space."
			return 1
		fi
		rm -f "${PROJECT_DATABASE_DIR:?}/${DUMP_FILE}"
		WEBUI_PACK_DB="$DB_TYPE"
	fi

	ECHO_YELLOW "Saving the files..."
	mkdir -p "$out"
	if ! webui_snapshot_pack "$PROJECT_ROOT_DIR" "$PROJECT_TYPE" "$out/files.tar.gz"; then
		ECHO_ERROR "The files could not be saved, so no ${what} was made. Check the free disk space."
		return 1
	fi
}

# Takes a snapshot of the site already selected (webui_select_project). AUTO=1 marks the
# ones docker-env makes by itself, before a restore. Sets WEBUI_SNAPSHOT_ID.
webui_snapshot_take() {
	local name="${1:-}" auto="${2:-0}" root dir id tmp full created
	WEBUI_SNAPSHOT_ID=""

	root=$(webui_snapshot_dir "$DOMAIN_NAME")
	mkdir -p "$root"
	id=$(webui_snapshot_new_id "$root")
	# Built in a hidden folder and moved into place at the end: a snapshot that is listed
	# is always complete.
	tmp="$root/.tmp-$id"
	dir="$root/$id"
	if ! webui_snapshot_build "$tmp" snapshot; then
		rm -rf "$tmp"
		return 1
	fi

	full=$(instances_get domain_full "$DOMAIN_NAME" 2>/dev/null || true)
	created=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
	jq -n \
		--arg name "$(webui_snapshot_clean_name "$name")" \
		--arg created "$created" \
		--arg type "$PROJECT_TYPE" \
		--arg domainFull "${full:-${DOMAIN_FULL:-}}" \
		--arg path "$(webui_clone_paths "$PROJECT_TYPE" | head -n 1)" \
		--arg dbType "$WEBUI_PACK_DB" \
		--argjson versions "$(webui_snapshot_versions)" \
		--argjson auto "$([[ "$auto" == "1" ]] && echo true || echo false)" \
		--argjson size "$(webui_snapshot_size "$tmp")" \
		'{name: $name, created: $created, type: $type, domainFull: $domainFull, files: $path,
		  database: $dbType, versions: $versions, auto: $auto, size: $size}' >"$tmp/snapshot.json" || {
		rm -rf "$tmp"
		ECHO_ERROR "Could not write the snapshot's details."
		return 1
	}

	mv "$tmp" "$dir" || {
		rm -rf "$tmp"
		return 1
	}
	WEBUI_SNAPSHOT_ID="$id"
	ECHO_SUCCESS "Snapshot saved: ${name:-$id} ($(webui_snapshot_human "$(jq -r '.size' "$dir/snapshot.json")"))"
}

webui_snapshot_human() {
	awk -v b="${1:-0}" 'BEGIN { split("B KB MB GB TB", u, " "); i = 1; while (b >= 1024 && i < 5) { b /= 1024; i++ } printf (i == 1 ? "%d %s" : "%.1f %s"), b, u[i] }'
}

# One line per difference between the snapshot's versions and the site's, for a warning.
webui_snapshot_version_changes() {
	local then_json="$1" now_json="$2"
	jq -rn --argjson a "$then_json" --argjson b "$now_json" '
		[($a | keys[]), ($b | keys[])] | unique[] as $k
		| select(($a[$k] // "") != ($b[$k] // "") and ($a[$k] // "") != "")
		| "\($k): \($a[$k]) in the snapshot, \($b[$k] // "none") now"'
}

webui_snapshot_restore_selected() {
	local id="$1" backup="${2:-1}" root dir meta label type db old_full new_full changes file
	local sum_before="" sum_after=""

	if ! webui_snapshot_id_is_safe "$id"; then
		ECHO_ERROR "Invalid snapshot"
		return 1
	fi
	root=$(webui_snapshot_dir "$DOMAIN_NAME")
	dir="$root/$id"
	if ! meta=$(webui_snapshot_meta "$dir"); then
		ECHO_ERROR "Snapshot not found: ${id}"
		return 1
	fi
	label=$(jq -r '.name // "" | if . == "" then empty else . end' <<<"$meta")
	label="${label:-$id}"
	type=$(jq -r '.type // ""' <<<"$meta")
	db=$(jq -r '.database // ""' <<<"$meta")

	if [[ "$type" != "$PROJECT_TYPE" ]]; then
		ECHO_ERROR "This snapshot is of a ${type} site; ${DOMAIN_NAME} is ${PROJECT_TYPE}."
		return 1
	fi
	if [[ -n "$db" ]]; then
		if [[ "${DB_TYPE:-0}" != "$db" ]]; then
			ECHO_ERROR "This snapshot has a ${db} database; ${DOMAIN_NAME} uses ${DB_TYPE:-none}."
			return 1
		fi
		if ! container_is_running "${DOCKER_CONTAINER_DB:-}"; then
			ECHO_ERROR "Start ${DOMAIN_NAME} first: the snapshot's database is restored into it."
			return 1
		fi
	fi

	if [[ "$backup" == "1" ]]; then
		ECHO_YELLOW "Saving the current state first..."
		webui_snapshot_take "Before restoring ${label}" 1 || {
			ECHO_ERROR "Could not save the current state, so nothing was restored."
			return 1
		}
	fi

	if [[ -n "$db" ]]; then
		file="snapshot-${id}.sql.gz"
		mkdir -p "$PROJECT_DATABASE_DIR"
		cp "$dir/database.sql.gz" "$PROJECT_DATABASE_DIR/$file" || return 1
		local status=0
		webui_db_import "$file" || status=$?
		rm -f "${PROJECT_DATABASE_DIR:?}/${file}"
		if ((status != 0)); then
			ECHO_ERROR "The database restore failed. The files were not changed."
			[[ "$backup" == "1" ]] && ECHO_TEXT "The state before this restore is saved as \"Before restoring ${label}\"."
			return 1
		fi
		# Taken when the site had another address (a site deleted and made again).
		old_full=$(jq -r '.domainFull // ""' <<<"$meta")
		new_full=$(instances_get domain_full "$DOMAIN_NAME" 2>/dev/null || true)
		if [[ -n "$old_full" && -n "$new_full" && "$old_full" != "$new_full" ]]; then
			ECHO_YELLOW "Replacing ${old_full} with ${new_full} in the database..."
			webui_db_replace "$old_full" "$new_full" || ECHO_WARN_YELLOW "The address in the database is still ${old_full}."
		fi
	fi

	if [[ "$PROJECT_TYPE" == "nextjs" ]]; then
		sum_before=$(webui_snapshot_package_sum "$PROJECT_ROOT_DIR")
	fi
	ECHO_YELLOW "Restoring the files..."
	if ! webui_snapshot_unpack "$dir/files.tar.gz" "$PROJECT_ROOT_DIR" "$PROJECT_TYPE"; then
		ECHO_ERROR "The files could not be restored."
		[[ "$backup" == "1" ]] && ECHO_TEXT "The state before this restore is saved as \"Before restoring ${label}\"."
		return 1
	fi

	case "$PROJECT_TYPE" in
	nextjs)
		# The packages are installed in the image: build it again only when they changed.
		sum_after=$(webui_snapshot_package_sum "$PROJECT_ROOT_DIR")
		if [[ "$sum_before" != "$sum_after" ]]; then
			ECHO_YELLOW "package.json changed: rebuilding..."
			_webui_clone_cli rebuild "$DOMAIN_NAME" || return 1
		fi
		;;
	directus)
		_webui_clone_cli restart "$DOMAIN_NAME" || return 1
		;;
	esac

	changes=$(webui_snapshot_version_changes "$(jq -c '.versions // {}' <<<"$meta")" "$(webui_snapshot_versions)")
	if [[ -n "$changes" ]]; then
		ECHO_WARN_YELLOW "The site's versions changed since this snapshot (the restore keeps the current ones):"
		while IFS= read -r file; do
			ECHO_TEXT "  ${file}"
		done <<<"$changes"
	fi
	ECHO_SUCCESS "Restored ${DOMAIN_NAME} to ${label}"
}

# Checksum of the files that decide a Next.js site's packages.
webui_snapshot_package_sum() {
	local root="$1" file
	for file in package.json package-lock.json yarn.lock pnpm-lock.yaml bun.lockb; do
		[[ -f "$root/$file" ]] && cksum <"$root/$file"
	done | cksum
}

webui_snapshot_list_json() {
	local root dir meta
	root=$(webui_snapshot_dir "$DOMAIN_NAME")
	{
		if [[ -d "$root" ]]; then
			for dir in "$root"/*/; do
				meta=$(webui_snapshot_meta "${dir%/}") && printf '%s\n' "$meta"
			done
		fi
	} | jq -sc --arg dir "$root" '{ok: true, dir: $dir, snapshots: (sort_by(.id) | reverse)}'
}

webui_snapshot_delete_selected() {
	local id="$1" dir
	if ! webui_snapshot_id_is_safe "$id"; then
		ECHO_ERROR "Invalid snapshot"
		return 1
	fi
	dir="$(webui_snapshot_dir "$DOMAIN_NAME")/$id"
	if [[ ! -d "$dir" ]]; then
		ECHO_ERROR "Snapshot not found: ${id}"
		return 1
	fi
	rm -rf "${dir:?}"
	ECHO_SUCCESS "Snapshot deleted"
}

webui_snapshots() {
	local action="${1:-}" domain="${2:-}"

	case "$action" in
	list | create | restore | delete) ;;
	*)
		ECHO_ERROR "Unknown snapshot action: ${action}"
		return 1
		;;
	esac

	webui_cli_boot
	webui_select_project "$domain" || return 1
	CLI_NONINTERACTIVE=1

	case "$action" in
	list) webui_snapshot_list_json ;;
	create) webui_snapshot_take "${3:-}" 0 ;;
	restore) webui_snapshot_restore_selected "${3:-}" "$([[ "${4:-}" == "--no-backup" ]] && echo 0 || echo 1)" ;;
	delete) webui_snapshot_delete_selected "${3:-}" ;;
	esac
}
