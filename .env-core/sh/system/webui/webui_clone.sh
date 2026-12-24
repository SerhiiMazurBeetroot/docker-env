#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Clone a site (Web UI, site page → Clone):  clone <source> <new name>
# The new site is made by the normal create step (ports, certificate, hosts entry, site
# list), with the source's versions, table prefix and multisite setting. Then the source's own content is
# copied in:
#   files     the type's content folders (webui_clone_paths), with tar
#   database  a fresh backup of the source, restored into the new site, with the old
#             address replaced by the new one
# A failure after the new site exists deletes it again, so no half-made site is left.

WEBUI_CLONE_CREATE_KEYS="PHP_VERSION WP_VERSION NODE_VERSION NEXTJS_VERSION DIRECTUS_VERSION"

# Folders (relative to the site folder) that hold the site's own content, per type.
webui_clone_paths() {
	case "${1:-}" in
	wordpress | projects) printf '%s\n' wp-content ;;
	bedrock | php) printf '%s\n' app ;;
	nextjs) printf '%s\n' . ;;
	directus) printf '%s\n' backend ;;
	esac
}

# Left out of the copy: generated folders, and what the new site's create step wrote for
# its own name (docker settings, Bedrock's app/.env).
webui_clone_excludes() {
	printf '%s\n' ./node_modules ./.next ./cache ./docker ./wp-docker ./logs ./database ./wp-database
	[[ "${1:-}" == "bedrock" ]] && printf '%s\n' ./.env
	return 0
}

# Replaces the content of TO with FROM's, so the clone matches the source exactly (files
# the new site's create step made, such as a starter page, would otherwise stay). What
# webui_clone_excludes names is kept in TO and not copied from FROM.
webui_clone_copy() {
	local from="$1" to="$2" type="$3"
	local -a excludes=() keep=()
	local item
	[[ -d "$from" ]] || return 0
	mkdir -p "$to"
	while IFS= read -r item; do
		excludes+=("--exclude=$item")
		keep+=(! -name "${item#./}")
	done < <(webui_clone_excludes "$type")
	find "$to" -mindepth 1 -maxdepth 1 "${keep[@]}" -exec rm -rf {} + || return 1
	tar -C "$from" "${excludes[@]}" -cf - . | tar -C "$to" -xf -
}

# The source's versions as KEY=VALUE create options. Versions the catalog no longer
# offers are left out (the clone takes the default) with a warning.
webui_clone_version_options() {
	local env_file="$1" json
	json=$(jq -c --arg d "$DOMAIN_NAME" '.sites[]? | select(.domain_name == $d) | .versions // empty' "$FILE_INSTANCES" 2>/dev/null)
	[[ -n "$json" && "$json" != "{}" ]] || json=$(instances_versions_from_env "$env_file")
	webui_version_options_from_json "$json" clone
}

# Versions JSON ({"PHP_VERSION": "8.4", ...}) as KEY=VALUE create options, the same way:
# versions the catalog no longer offers are left out with a warning. WHAT names the new
# site in that warning ("clone", "imported site").
webui_version_options_from_json() {
	local json="${1:-}" what="${2:-new site}" key value
	[[ -n "$json" ]] || return 0
	for key in $WEBUI_CLONE_CREATE_KEYS; do
		value=$(jq -r --arg k "$key" '.[$k] // empty' <<<"$json")
		[[ -n "$value" ]] || continue
		if version_catalog_has "$(webui_version_family "$key")" "$value"; then
			printf '%s=%s\n' "$key" "$value"
		else
			ECHO_WARN_YELLOW "$(webui_version_label "$key") ${value} is no longer offered: the ${what} uses the default version." >&2
		fi
	done
}

# Types whose database tables have a WordPress prefix. The create step writes it into the
# site's docker/.env as TABLE_PREFIX; Compose hands it to the container as
# WORDPRESS_TABLE_PREFIX, or as DB_PREFIX on Bedrock, where it wins over app/.env.
webui_clone_has_prefix() {
	case "${1:-}" in
	wordpress | projects | bedrock) return 0 ;;
	*) return 1 ;;
	esac
}

# The source's table prefix: TABLE_PREFIX from its docker .env, else read from its DUMP.
# Prints nothing when neither has a usable one (the new site then gets the default, wp_).
webui_clone_table_prefix() {
	local type="$1" env_file="$2" dump="${3:-}" prefix
	webui_clone_has_prefix "$type" || return 0
	prefix=$(env_file_value TABLE_PREFIX "$env_file" 2>/dev/null || true)
	if ! database_table_prefix_is_safe "$prefix"; then
		prefix=""
		[[ -n "$dump" ]] && prefix=$(database_dump_table_prefix "$dump")
	fi
	printf '%s' "$prefix"
}

# Types whose multisite setting is in the docker .env (WP_ALLOW_MULTISITE). A Bedrock
# network is set up in app/config, which is copied with the app folder.
webui_clone_has_multisite() {
	case "${1:-}" in
	wordpress | projects) return 0 ;;
	*) return 1 ;;
	esac
}

# The site is a WordPress network (multisite), by its docker .env.
webui_clone_is_multisite() {
	webui_clone_has_multisite "$1" || return 1
	[[ "$(env_file_value WP_ALLOW_MULTISITE "$2" 2>/dev/null || true)" == "1" ]]
}

# Each step runs as a fresh CLI with a clean environment. Selecting the source loaded its
# settings (MYSQL_HOST, DOMAIN_NAME, ...) into this shell, and Docker Compose prefers the
# environment over a site's .env: without the clean start, the new site's containers
# would be created pointing at the source's database.
_webui_clone_cli() {
	local -a keep=()
	local name
	for name in PATH HOME TZ LANG LC_ALL TERM DOCKER_HOST DOCKER_CONTEXT DOCKER_CONFIG ENV_MODE DOCKER_ENV_HOOKS; do
		[[ -n "${!name:-}" ]] && keep+=("${name}=${!name}")
	done
	env -i "${keep[@]}" ENV_DIR="$ENV_DIR" DOCKER_ENV_DIR="${DOCKER_ENV_DIR:-$ENV_DIR}" \
		bash "${ENV_DIR}/.env-core/webui/webui_cli.sh" "$@"
}

webui_clone_site() {
	local source="${1:-}" name="${2:-}"
	local type src_root src_full src_env db_type dump="" prefix new_full rel
	local -a options=()

	webui_cli_boot
	webui_select_project "$source" || return 1
	CLI_NONINTERACTIVE=1

	name=$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]' | tr '_' '-' | cut -d . -f 1)
	if ! is_safe_hostname "$name"; then
		ECHO_ERROR "Invalid name for the new site"
		return 1
	fi
	if [[ -n "$(instances_line "$name")" ]]; then
		ECHO_ERROR "A site named ${name} already exists"
		return 1
	fi

	type="$PROJECT_TYPE"
	if [[ -z "$(webui_clone_paths "$type")" ]]; then
		ECHO_ERROR "${type} sites can not be cloned yet"
		return 1
	fi
	src_root="$PROJECT_ROOT_DIR"
	src_full=$(instances_get domain_full "$source")
	src_env="${PROJECT_DOCKER_DIR}/.env"
	db_type="${DB_TYPE:-0}"

	# The database first: if the backup fails, nothing has been made yet.
	if [[ "$db_type" != "0" && -n "${DOCKER_CONTAINER_DB:-}" ]]; then
		if ! container_is_running "$DOCKER_CONTAINER_DB"; then
			ECHO_ERROR "Start ${source} first: its database is copied into the clone."
			return 1
		fi
		ECHO_YELLOW "Backing up ${source}'s database..."
		webui_db_backup || {
			ECHO_ERROR "The backup failed, so nothing was made."
			return 1
		}
		dump="${PROJECT_DATABASE_DIR}/${DUMP_FILE}"
	fi

	while IFS= read -r rel; do
		[[ -n "$rel" ]] && options+=("$rel")
	done < <(webui_clone_version_options "$src_env")
	# The restored tables keep the source's prefix, so the new site must look for it.
	prefix=$(webui_clone_table_prefix "$type" "$src_env" "$dump")
	[[ -n "$prefix" ]] && options+=("TABLE_PREFIX=${prefix}")
	# 2 is "yes" in the create options (set_project_args).
	webui_clone_is_multisite "$type" "$src_env" && options+=("MULTISITE=2")

	ECHO_YELLOW "Creating ${name} (${type}) with ${options[*]:-default versions}..."
	if ! _webui_clone_cli create "$type" "$name" "${options[@]}"; then
		ECHO_ERROR "Could not create ${name}."
		return 1
	fi

	if ! webui_clone_fill "$source" "$name" "$type" "$src_root" "$src_full" "$dump"; then
		ECHO_ERROR "Cloning failed. Removing the unfinished ${name}..."
		_webui_clone_cli delete "$name" >/dev/null 2>&1 || ECHO_WARN_YELLOW "Remove ${name} by hand: it is only partly cloned."
		return 1
	fi

	new_full=$(instances_get domain_full "$name")
	ECHO_SUCCESS "Cloned ${source} into ${name}: https://${new_full}"
}

# Copy the source's files and database into the new site NAME.
webui_clone_fill() {
	local source="$1" name="$2" type="$3" src_root="$4" src_full="$5" dump="$6"
	local new_root new_full new_dump_dir rel file

	new_full=$(instances_get domain_full "$name")
	new_root="${ENV_DIR}/${type}/${new_full}"
	[[ -n "$new_full" && -d "$new_root" ]] || {
		ECHO_ERROR "The new site's folder is missing: ${new_root}"
		return 1
	}

	ECHO_YELLOW "Copying ${source}'s files..."
	while IFS= read -r rel; do
		webui_clone_copy "${src_root}/${rel}" "${new_root}/${rel}" "$type" || return 1
	done < <(webui_clone_paths "$type")

	if [[ "$type" == "nextjs" ]]; then
		# The source's own address in next.config (allowedDevOrigins) becomes the new one.
		for file in "$new_root"/next.config.*; do
			[[ -f "$file" ]] && sed_inplace "s|${src_full//./\\.}|${new_full}|g" "$file"
		done
	fi

	if [[ -n "$dump" ]]; then
		new_dump_dir="${new_root}/$([[ "$type" == "wordpress" || "$type" == "projects" ]] && echo wp-database || echo database)"
		mkdir -p "$new_dump_dir"
		cp "$dump" "$new_dump_dir/" || return 1
		ECHO_YELLOW "Restoring the database into ${name}..."
		# Without post-import-db hooks: they already ran on the data that is copied.
		DOCKER_ENV_HOOKS=0 _webui_clone_cli db import "$name" "$(basename "$dump")" || return 1
		ECHO_YELLOW "Replacing ${src_full} with ${new_full} in the database..."
		_webui_clone_cli db replace "$name" "$src_full" "$new_full" || return 1
	fi

	case "$type" in
	nextjs)
		# The packages are installed in the image: build it again from the copied package.json.
		_webui_clone_cli rebuild "$name" || return 1
		;;
	directus)
		_webui_clone_cli restart "$name" || return 1
		;;
	esac
}
