#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Export a site into one file, and import it on another machine (or under another name):
#   export <domain>            writes .env-core/data/exports/<domain>-<time>.docker-env.tar
#   import <file> [name]       makes a new site from an export file; name defaults to the
#                              exported site's. FILE is a path, or a file name in
#                              .env-core/data/imports/ (where the Web UI puts uploads).
#
# An export file is a plain tar (its parts are compressed already) with exactly:
#   site.json         format, docker-env version, name, type, address, versions, database type,
#                     and for WordPress types tablePrefix and multisite (older files have none)
#   files.tar.gz      the type's content folder, as Clone copies it (webui_clone_paths)
#   database.sql.gz   a dump of the database, when the site has one
# The site's docker settings are not in it: import makes the site with the normal create
# step (ports, certificate, hosts entry), with the exported versions, table prefix
# and multisite setting, then fills it in like Clone does, replacing the old address in the database with the new one.

WEBUI_EXPORT_FORMAT="docker-env-site"
WEBUI_EXPORT_FORMAT_VERSION=1
WEBUI_EXPORT_SUFFIX=".docker-env.tar"
WEBUI_EXPORT_NAME_RE='^[a-z0-9][a-z0-9-]*-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}(-[0-9]{1,3})?\.docker-env\.tar$'

webui_export_dir() {
	printf '%s/exports' "$DIR_DATA"
}

webui_import_dir() {
	printf '%s/imports' "$DIR_DATA"
}

# The members an export file may have; anything else (a path, a link, a folder) is refused.
webui_export_member_ok() {
	case "${1#./}" in
	site.json | files.tar.gz | database.sql.gz) return 0 ;;
	*) return 1 ;;
	esac
}

webui_export_site() {
	local domain="${1:-}" dir id tmp file full size prefix multisite="" dump=""
	webui_cli_boot
	webui_select_project "$domain" || return 1
	CLI_NONINTERACTIVE=1

	dir=$(webui_export_dir)
	mkdir -p "$dir"
	id=$(webui_snapshot_new_id "$dir")
	tmp="$dir/.tmp-$id"
	file="$dir/${DOMAIN_NAME}-${id}${WEBUI_EXPORT_SUFFIX}"

	ECHO_YELLOW "Exporting ${DOMAIN_NAME}..."
	if ! webui_snapshot_build "$tmp" export; then
		rm -rf "$tmp"
		return 1
	fi

	full=$(instances_get domain_full "$DOMAIN_NAME" 2>/dev/null || true)
	[[ -f "$tmp/database.sql.gz" ]] && dump="$tmp/database.sql.gz"
	prefix=$(webui_clone_table_prefix "$PROJECT_TYPE" "${PROJECT_DOCKER_DIR}/.env" "$dump")
	if webui_clone_has_multisite "$PROJECT_TYPE"; then
		multisite=false
		webui_clone_is_multisite "$PROJECT_TYPE" "${PROJECT_DOCKER_DIR}/.env" && multisite=true
	fi
	jq -n \
		--arg format "$WEBUI_EXPORT_FORMAT" \
		--argjson formatVersion "$WEBUI_EXPORT_FORMAT_VERSION" \
		--arg envVersion "${ENV_VERSION:-}" \
		--arg exported "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \
		--arg name "$DOMAIN_NAME" \
		--arg type "$PROJECT_TYPE" \
		--arg domainFull "${full:-${DOMAIN_FULL:-}}" \
		--arg files "$(webui_clone_paths "$PROJECT_TYPE" | head -n 1)" \
		--arg database "$WEBUI_PACK_DB" \
		--arg tablePrefix "$prefix" \
		--arg multisite "$multisite" \
		--argjson versions "$(webui_snapshot_versions)" \
		'{format: $format, formatVersion: $formatVersion, envVersion: $envVersion, exported: $exported,
		  name: $name, type: $type, domainFull: $domainFull, files: $files, database: $database,
		  versions: $versions}
		  + (if $tablePrefix == "" then {} else {tablePrefix: $tablePrefix} end)
		  + (if $multisite == "" then {} else {multisite: ($multisite == "true")} end)' >"$tmp/site.json" || {
		rm -rf "$tmp"
		ECHO_ERROR "Could not write the export's details."
		return 1
	}

	local -a members=(site.json files.tar.gz)
	[[ -f "$tmp/database.sql.gz" ]] && members+=(database.sql.gz)
	# Written under a hidden name and renamed at the end: a listed export is complete.
	if ! COPYFILE_DISABLE=1 tar -C "$tmp" -cf "$dir/.tmp-$id.tar" "${members[@]}"; then
		rm -rf "$tmp" "$dir/.tmp-$id.tar"
		ECHO_ERROR "Could not write the export file. Check the free disk space."
		return 1
	fi
	rm -rf "$tmp"
	mv "$dir/.tmp-$id.tar" "$file" || return 1
	size=$(wc -c <"$file" | tr -d ' ')
	ECHO_SUCCESS "Exported ${DOMAIN_NAME}: $(basename "$file") ($(disk_human_bytes "$size"))"
	ECHO_TEXT "Saved in ${file}"
}

# Where FILE is: a path as given, or a name in the imports folder.
webui_import_path() {
	local file="${1:-}"
	if [[ "$file" == */* ]]; then
		printf '%s' "$file"
	else
		printf '%s/%s' "$(webui_import_dir)" "$file"
	fi
}

# Unpacks an export file into DIR after checking it, and prints its site.json. On failure
# it prints the error instead: a caller that captures the output has to show it.
webui_import_open() {
	local file="$1" dir="$2" member list format version
	if [[ ! -f "$file" ]]; then
		ECHO_ERROR "File not found: ${file}"
		return 1
	fi
	if ! list=$(tar -tf "$file" 2>/dev/null); then
		ECHO_ERROR "This is not a docker-env export file (not a tar archive)."
		return 1
	fi
	while IFS= read -r member; do
		[[ -n "$member" ]] || continue
		if ! webui_export_member_ok "$member"; then
			ECHO_ERROR "This is not a docker-env export file (it holds ${member})."
			return 1
		fi
	done <<<"$list"
	mkdir -p "$dir"
	tar -C "$dir" -xf "$file" || {
		ECHO_ERROR "Could not unpack the export file."
		return 1
	}
	# Only regular files: a member that is a link was refused above by name, but check.
	for member in site.json files.tar.gz database.sql.gz; do
		if [[ -e "$dir/$member" && (-L "$dir/$member" || ! -f "$dir/$member") ]]; then
			ECHO_ERROR "This export file is damaged (${member})."
			return 1
		fi
	done
	if [[ ! -f "$dir/site.json" || ! -f "$dir/files.tar.gz" ]]; then
		ECHO_ERROR "This export file is incomplete: it needs site.json and files.tar.gz."
		return 1
	fi
	format=$(jq -r '.format // ""' "$dir/site.json" 2>/dev/null)
	version=$(jq -r '.formatVersion // 0' "$dir/site.json" 2>/dev/null)
	if [[ "$format" != "$WEBUI_EXPORT_FORMAT" ]]; then
		ECHO_ERROR "This is not a docker-env export file (site.json)."
		return 1
	fi
	if [[ "$version" != "$WEBUI_EXPORT_FORMAT_VERSION" ]]; then
		ECHO_ERROR "This export file is from a newer docker-env (format ${version}). Update docker-env and try again."
		return 1
	fi
	for member in files.tar.gz database.sql.gz; do
		if [[ -f "$dir/$member" ]] && ! gzip -t "$dir/$member" 2>/dev/null; then
			ECHO_ERROR "This export file is damaged (${member})."
			return 1
		fi
	done
	cat "$dir/site.json"
}

# The table prefix for an unpacked export in DIR (META is its site.json): the tablePrefix
# field, or for a file made before that field, the prefix of the tables in its dump. Prints
# nothing when there is none. A prefix WordPress would not accept is refused.
webui_import_table_prefix() {
	local dir="$1" type="$2" meta="$3" prefix
	webui_clone_has_prefix "$type" || return 0
	prefix=$(jq -r '.tablePrefix // ""' <<<"$meta")
	if [[ -z "$prefix" ]]; then
		database_dump_table_prefix "$dir/database.sql.gz"
		return 0
	fi
	if ! database_table_prefix_is_safe "$prefix"; then
		ECHO_ERROR "This export file is damaged (its table prefix may only have letters, digits and _)." >&2
		return 1
	fi
	printf '%s' "$prefix"
}

# The unpacked export in DIR is of a WordPress network (multisite): the multisite field, or
# for a file made before that field, the network's tables in its dump.
webui_import_is_multisite() {
	local dir="$1" type="$2" meta="$3" prefix="$4" tables
	webui_clone_has_multisite "$type" || return 1
	case "$(jq -r 'if has("multisite") then .multisite == true else "unknown" end' <<<"$meta")" in
	true) return 0 ;;
	false) return 1 ;;
	esac
	[[ -n "$prefix" ]] || return 1
	tables=$(database_dump_tables "$dir/database.sql.gz")
	grep -qxF "${prefix}blogs" <<<"$tables" && grep -qxF "${prefix}site" <<<"$tables"
}

webui_import_site() {
	local given="${1:-}" name="${2:-}" file tmp meta type old_full db prefix options_line rel status=0
	local -a options=()

	webui_cli_boot
	env_mode
	build_visible_projects
	CLI_NONINTERACTIVE=1

	file=$(webui_import_path "$given")
	tmp="$(webui_import_dir)/.tmp-$(date +%s)-$$"
	if ! meta=$(webui_import_open "$file" "$tmp"); then
		# What it printed is then the reason, not a site.json.
		printf '%s\n' "$meta"
		rm -rf "$tmp"
		return 1
	fi

	type=$(jq -r '.type // ""' <<<"$meta")
	old_full=$(jq -r '.domainFull // ""' <<<"$meta")
	db=$(jq -r '.database // ""' <<<"$meta")
	name="${name:-$(jq -r '.name // ""' <<<"$meta")}"
	name=$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]' | tr '_' '-' | cut -d . -f 1)

	if ! grep -qx "$type" < <(printf '%s\n' "${AVAILABLE_PROJECTS[@]}") || [[ -z "$(webui_clone_paths "$type")" ]]; then
		rm -rf "$tmp"
		ECHO_ERROR "This export is of a ${type:-unknown} site, which this docker-env can not make."
		return 1
	fi
	if ! is_safe_hostname "$name"; then
		rm -rf "$tmp"
		ECHO_ERROR "Invalid name for the new site"
		return 1
	fi
	if [[ -n "$(instances_line "$name")" ]]; then
		rm -rf "$tmp"
		ECHO_ERROR "A site named ${name} already exists. Pick another name."
		return 1
	fi

	while IFS= read -r options_line; do
		[[ -n "$options_line" ]] && options+=("$options_line")
	done < <(webui_version_options_from_json "$(jq -c '.versions // {}' <<<"$meta")" "imported site")
	if ! prefix=$(webui_import_table_prefix "$tmp" "$type" "$meta"); then
		rm -rf "$tmp"
		return 1
	fi
	[[ -n "$prefix" ]] && options+=("TABLE_PREFIX=${prefix}")
	# 2 is "yes" in the create options (set_project_args).
	webui_import_is_multisite "$tmp" "$type" "$meta" "$prefix" && options+=("MULTISITE=2")

	ECHO_YELLOW "Creating ${name} (${type}) with ${options[*]:-default versions}..."
	if ! _webui_clone_cli create "$type" "$name" "${options[@]}"; then
		rm -rf "$tmp"
		ECHO_ERROR "Could not create ${name}."
		return 1
	fi

	webui_import_fill "$tmp" "$name" "$type" "$old_full" "$db" || status=$?
	rm -rf "$tmp"
	if ((status != 0)); then
		ECHO_ERROR "Importing failed. Removing the unfinished ${name}..."
		_webui_clone_cli delete "$name" >/dev/null 2>&1 || ECHO_WARN_YELLOW "Remove ${name} by hand: it is only partly imported."
		return 1
	fi
	rel=$(instances_get domain_full "$name")
	ECHO_SUCCESS "Imported ${name}: https://${rel}"
}

# Fills the new site NAME from the unpacked export in DIR.
webui_import_fill() {
	local dir="$1" name="$2" type="$3" old_full="$4" db="$5"
	local new_root new_full new_db file dump_dir

	new_full=$(instances_get domain_full "$name")
	new_root="${ENV_DIR}/${type}/${new_full}"
	[[ -n "$new_full" && -d "$new_root" ]] || {
		ECHO_ERROR "The new site's folder is missing: ${new_root}"
		return 1
	}

	ECHO_YELLOW "Unpacking the files..."
	webui_snapshot_unpack "$dir/files.tar.gz" "$new_root" "$type" || return 1

	if [[ "$type" == "nextjs" && -n "$old_full" ]]; then
		# The old address in next.config (allowedDevOrigins) becomes the new one.
		for file in "$new_root"/next.config.*; do
			[[ -f "$file" ]] && sed_inplace "s|${old_full//./\\.}|${new_full}|g" "$file"
		done
	fi

	if [[ -n "$db" && -f "$dir/database.sql.gz" ]]; then
		new_db=$(jq -r --arg d "$name" '.sites[]? | select(.domain_name == $d) | .db_type // "0"' "$FILE_INSTANCES" 2>/dev/null)
		if [[ "${new_db:-0}" != "$db" ]]; then
			ECHO_ERROR "The export has a ${db} database; a new ${type} site here uses ${new_db:-none}."
			return 1
		fi
		dump_dir="${new_root}/$([[ "$type" == "wordpress" || "$type" == "projects" ]] && echo wp-database || echo database)"
		mkdir -p "$dump_dir"
		file="import-$(date +%Y-%m-%d-%H%M%S).sql.gz"
		cp "$dir/database.sql.gz" "$dump_dir/$file" || return 1
		ECHO_YELLOW "Restoring the database..."
		# Without post-import-db hooks: they already ran on the exported data.
		if ! DOCKER_ENV_HOOKS=0 _webui_clone_cli db import "$name" "$file"; then
			rm -f "${dump_dir:?}/${file}"
			return 1
		fi
		rm -f "${dump_dir:?}/${file}"
		if [[ -n "$old_full" && "$old_full" != "$new_full" ]]; then
			ECHO_YELLOW "Replacing ${old_full} with ${new_full} in the database..."
			_webui_clone_cli db replace "$name" "$old_full" "$new_full" || return 1
		fi
	fi

	case "$type" in
	nextjs)
		# The packages are installed in the image: build it again from the imported package.json.
		_webui_clone_cli rebuild "$name" || return 1
		;;
	directus)
		_webui_clone_cli restart "$name" || return 1
		;;
	esac
}
