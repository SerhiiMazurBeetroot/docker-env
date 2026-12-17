#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Change the versions of an existing site (Web UI, project details → Versions).
#   version info <domain>               JSON: type, running, current value of each version key
#   version set  <domain> KEY=VALUE...  change them, rebuild, roll back on failure
# The values live in the site's docker/.env (wp-docker/.env for WordPress), where the
# create step wrote them; compose passes them to the images as build args.

# Version keys a site type can change, in display order.
webui_version_keys() {
	case "${1:-}" in
	wordpress | projects) printf '%s\n' PHP_VERSION WP_VERSION ;;
	bedrock | php) printf '%s\n' PHP_VERSION ;;
	nextjs) printf '%s\n' NODE_VERSION ;;
	directus) printf '%s\n' DIRECTUS_VERSION ;;
	elasticsearch) printf '%s\n' ELASTIC_VERSION ;;
	esac
}

# Catalog family and label for a key.
webui_version_family() {
	case "${1:-}" in
	PHP_VERSION) printf 'php' ;;
	WP_VERSION) printf 'wordpress' ;;
	NODE_VERSION) printf 'node' ;;
	DIRECTUS_VERSION) printf 'directus' ;;
	ELASTIC_VERSION) printf 'elasticsearch' ;;
	esac
}

webui_version_label() {
	case "${1:-}" in
	PHP_VERSION) printf 'PHP' ;;
	WP_VERSION) printf 'WordPress' ;;
	NODE_VERSION) printf 'Node.js' ;;
	DIRECTUS_VERSION) printf 'Directus' ;;
	ELASTIC_VERSION) printf 'Elasticsearch' ;;
	esac
}

# Data written by the new version can not be read by an older one: Directus migrates the
# database on start, Elasticsearch upgrades its indices.
webui_version_forward_only() {
	[[ "${1:-}" == "DIRECTUS_VERSION" || "${1:-}" == "ELASTIC_VERSION" ]]
}

# Changes that touch the database get a backup first.
webui_version_backs_up() {
	[[ "${1:-}" == "WP_VERSION" || "${1:-}" == "DIRECTUS_VERSION" ]]
}

webui_version_env_file() {
	printf '%s/.env' "${PROJECT_DOCKER_DIR:-}"
}

# Writes KEY=value in FILE, keeping the quotes the line already had.
webui_version_write() {
	local file="$1" key="$2" value="$3" tmp
	tmp="${file}.tmp.$$"
	awk -v k="$key" -v v="$value" '
		index($0, k "=") == 1 && !done {
			rest = substr($0, length(k) + 2)
			q = substr(rest, 1, 1)
			if (q == "\x27" || q == "\"") print k "=" q v q
			else print k "=" v
			done = 1
			next
		}
		{ print }
		END { if (!done) print k "=" v }
	' "$file" >"$tmp" && cat "$tmp" >"$file" && rm -f "$tmp"
}

webui_version_info() {
	local env_file key running=false values='{}'

	env_file=$(webui_version_env_file)
	container_is_running "${DOCKER_CONTAINER_APP:-}" 2>/dev/null && running=true

	while IFS= read -r key; do
		[[ -n "$key" ]] || continue
		values=$(jq -c --arg k "$key" --arg v "$( [[ -f "$env_file" ]] && webui_adopt_env_value "$env_file" "$key")" '. + {($k): $v}' <<<"$values")
	done < <(webui_version_keys "${PROJECT_TYPE:-}")

	jq -nc --arg type "${PROJECT_TYPE:-}" --argjson running "$running" --argjson values "$values" \
		--argjson db "$([[ "${DB_TYPE:-0}" != "0" && -n "${DOCKER_CONTAINER_DB:-}" ]] && echo true || echo false)" \
		'{ok: true, type: $type, running: $running, hasDatabase: $db, values: $values}'
}

# Puts the saved .env back and rebuilds, so the site runs the old versions again.
webui_version_rollback() {
	local env_file="$1" saved="$2"
	ECHO_WARN_YELLOW "Putting the previous versions back..."
	cat "$saved" >"$env_file" && rm -f "$saved"
	if docker_rebuild && docker_restart; then
		ECHO_WARN_YELLOW "The site runs its previous versions again."
	else
		ECHO_ERROR "The previous versions did not start either. See the log above, then Rebuild the site."
	fi
}

webui_version_set() {
	local env_file saved pair key value current label backup=0 wp_changed=0
	local -a keys=() values=()
	local allowed

	env_file=$(webui_version_env_file)
	if [[ ! -f "$env_file" ]]; then
		ECHO_ERROR "Settings file not found: ${env_file}"
		return 1
	fi
	allowed=$(webui_version_keys "${PROJECT_TYPE:-}")
	if [[ -z "$allowed" ]]; then
		ECHO_ERROR "Versions can not be changed for ${PROJECT_TYPE:-this site type} yet"
		return 1
	fi

	for pair in "$@"; do
		[[ "$pair" == *=* ]] || continue
		key="${pair%%=*}"
		value="${pair#*=}"
		if ! grep -qx "$key" <<<"$allowed"; then
			ECHO_ERROR "${key} can not be changed for ${PROJECT_TYPE} sites"
			return 1
		fi
		if [[ ! "$value" =~ ^[0-9][0-9A-Za-z.-]{0,30}$ ]]; then
			ECHO_ERROR "Invalid version for ${key}: ${value}"
			return 1
		fi
		current=$(webui_adopt_env_value "$env_file" "$key")
		[[ "$value" == "$current" ]] && continue
		label=$(webui_version_label "$key")

		version_catalog_require "$(webui_version_family "$key")" "$value" "$label" || return 1
		if webui_version_forward_only "$key" && [[ -n "$current" ]] && version_lt "$value" "$current"; then
			ECHO_ERROR "${label} can not go back from ${current} to ${value}: the newer version has already changed the site's data. Restore a backup made before the upgrade instead."
			return 1
		fi
		webui_version_backs_up "$key" && backup=1
		[[ "$key" == "WP_VERSION" ]] && wp_changed=1
		keys+=("$key")
		values+=("$value")
	done

	if ((${#keys[@]} == 0)); then
		ECHO_ERROR "Nothing to change: the site already uses these versions"
		return 1
	fi

	# WordPress images exist per WordPress and PHP pair.
	if [[ "${PROJECT_TYPE}" == "wordpress" || "${PROJECT_TYPE}" == "projects" ]]; then
		local wp php i
		wp=$(webui_adopt_env_value "$env_file" WP_VERSION)
		php=$(webui_adopt_env_value "$env_file" PHP_VERSION)
		for i in "${!keys[@]}"; do
			[[ "${keys[$i]}" == "WP_VERSION" ]] && wp="${values[$i]}"
			[[ "${keys[$i]}" == "PHP_VERSION" ]] && php="${values[$i]}"
		done
		if [[ -n "$wp" && -n "$php" ]] && ! version_catalog_wordpress_php "$wp" "$php"; then
			ECHO_ERROR "WordPress ${wp} has no published image for PHP ${php}."
			return 1
		fi
	fi

	if ((backup)); then
		if ! container_is_running "${DOCKER_CONTAINER_DB:-}"; then
			ECHO_ERROR "Start the site first: its database is backed up before this change."
			return 1
		fi
		ECHO_YELLOW "Backing up the database first..."
		webui_db_backup || {
			ECHO_ERROR "The backup failed, so nothing was changed."
			return 1
		}
	fi

	saved="${env_file}.before-version-change"
	cp "$env_file" "$saved" || return 1
	for i in "${!keys[@]}"; do
		ECHO_TEXT "$(webui_version_label "${keys[$i]}"): $(webui_adopt_env_value "$env_file" "${keys[$i]}") → ${values[$i]}"
		webui_version_write "$env_file" "${keys[$i]}" "${values[$i]}"
	done

	# Fails in seconds when an image does not exist, before anything is rebuilt.
	if ! docker_images_require "$PROJECT_DOCKER_DIR"; then
		cat "$saved" >"$env_file" && rm -f "$saved"
		ECHO_ERROR "Nothing was changed."
		return 1
	fi

	if ! docker_rebuild || ! docker_restart; then
		ECHO_ERROR "The site did not build or start with the new versions."
		webui_version_rollback "$env_file" "$saved"
		return 1
	fi

	if ((wp_changed)); then
		# The rebuild brings the new core files; the database schema follows here.
		if wait_for_wp_core; then
			docker exec -i -e XDEBUG_MODE=off "$DOCKER_CONTAINER_APP" wp core update-db --allow-root ||
				ECHO_WARN_YELLOW "WordPress could not update its database. Open wp-admin: it offers the update there."
		fi
	fi

	rm -f "$saved"
	instances_set_versions "$env_file" || true
	ECHO_SUCCESS "Versions changed for ${DOMAIN_NAME}"
}

webui_versions() {
	local action="${1:-}" domain="${2:-}"

	webui_cli_boot
	webui_select_project "$domain" || return 1
	# Never wait on a terminal prompt: there is no terminal behind the Web UI.
	CLI_NONINTERACTIVE=1
	shift 2 || true

	case "$action" in
	info) webui_version_info ;;
	set) webui_version_set "$@" ;;
	*)
		ECHO_ERROR "Unknown version action: ${action}"
		return 1
		;;
	esac
}
