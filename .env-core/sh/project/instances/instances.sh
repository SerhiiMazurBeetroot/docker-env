#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# instances.json:
# { "sites": [ { "port", "status", "domain_name", "domain_full",
#                "db_name", "db_type", "project_type", "port_front",
#                "versions": { "PHP_VERSION": "8.3", "WP_VERSION": "7.0.4", ... },
#                "create": { "SETUP_TYPE": "1", "EMPTY_CONTENT": "yes" },
#                "install": "failed" } ] }
# versions mirrors the version keys of the site's docker .env, so the Web UI can show
# them without reading each site's files. docker-env writes it on create, adopt and
# version change; instances_backfill_versions fills it in for older rows.
# create keeps the create choices an install step needs and the .env does not; install is
# there only while a create's install failed (Retry install, docker_retry_install.sh).

_instances_field() {
	case "$1" in
	port | status | domain_name | domain_full | db_name | db_type | project_type | port_front)
		printf '%s' "$1"
		;;
	*)
		return 1
		;;
	esac
}

instances_prepare() {
	if declare -F migrate_instances_log_to_json >/dev/null 2>&1; then
		migrate_instances_log_to_json
	fi

	mkdir -p "$DIR_DATA"
	if [[ ! -f "$FILE_INSTANCES" ]]; then
		printf '%s\n' '{"sites":[]}' >"$FILE_INSTANCES"
	fi
}

_instances_write() {
	local filter="$1"
	shift
	local tmp lock="${FILE_INSTANCES}.lock"
	local i

	instances_prepare || return 1

	for ((i = 0; i < 50; i++)); do
		if mkdir "$lock" 2>/dev/null; then
			break
		fi
		sleep 0.05
	done
	if [[ ! -d "$lock" ]]; then
		ECHO_ERROR "Could not lock $FILE_INSTANCES"
		return 1
	fi

	tmp=$(mktemp "${DIR_DATA}/instances.json.XXXXXX")
	if jq "$@" "$filter" "$FILE_INSTANCES" >"$tmp"; then
		mv "$tmp" "$FILE_INSTANCES"
		cp "$FILE_INSTANCES" "${FILE_INSTANCES}.bak" || true
		rmdir "$lock" 2>/dev/null || true
		return 0
	fi

	rm -f "$tmp"
	rmdir "$lock" 2>/dev/null || true
	ECHO_ERROR "Could not update $FILE_INSTANCES"
	return 1
}

# instances_get FIELD [VALUE] [MATCH_FIELD]
# MATCH_FIELD defaults to domain_name; VALUE defaults to $DOMAIN_NAME.
instances_get() {
	local field value match_field

	field=$(_instances_field "${1:-}") || return 1
	value="${2:-$DOMAIN_NAME}"
	match_field=$(_instances_field "${3:-domain_name}") || return 1

	instances_prepare || return 1
	[[ -f "$FILE_INSTANCES" ]] || return 1

	jq -r --arg field "$field" --arg match "$match_field" --arg val "$value" '
		first(.sites[]? | select((.[$match] | tostring) == $val) | (.[$field] | tostring)) // empty
	' "$FILE_INSTANCES"
}

instances_line() {
	local value match_field

	value="${1:-$DOMAIN_NAME}"
	match_field=$(_instances_field "${2:-domain_name}") || return 1

	instances_prepare || return 1
	[[ -f "$FILE_INSTANCES" ]] || return 1

	jq -c --arg match "$match_field" --arg val "$value" '
		first(.sites[]? | select((.[$match] | tostring) == $val)) // empty
	' "$FILE_INSTANCES"
}

instances_domains() {
	local status_filter="${1:-}"

	instances_prepare || return 0
	[[ -f "$FILE_INSTANCES" ]] || return 0

	jq -r --arg want "$status_filter" '
		.sites[]?
		| select(.domain_name != null and .domain_name != "" and .domain_name != "DOMAIN_NAME")
		| select(
			if ($want == "" or $want == "all") then
				(.status == "active" or .status == "inactive")
			else
				.status == $want
			end
		)
		| "\(.status)|\(.domain_name)"
	' "$FILE_INSTANCES"
}

instances_domain_names() {
	instances_prepare || return 0
	[[ -f "$FILE_INSTANCES" ]] || return 0

	jq -r '
		.sites[]?
		| select(.domain_name != null and .domain_name != "" and .domain_name != "DOMAIN_NAME")
		| .domain_name
	' "$FILE_INSTANCES"
}

# True when at least one catalog row is status "archive" (ZIP restore target).
instances_has_archived_sites() {
	instances_prepare || return 1
	[[ -f "$FILE_INSTANCES" ]] || return 1

	jq -e '
		any(.sites[]?
			; .status == "archive"
			and (.domain_name != null and .domain_name != "" and .domain_name != "DOMAIN_NAME")
		)
	' "$FILE_INSTANCES" >/dev/null 2>&1
}

# domain, project_type, domain_full, status — one TSV row per visible site.
instances_visible_sites() {
	instances_prepare || return 0
	[[ -f "$FILE_INSTANCES" ]] || return 0

	jq -r '
		.sites[]?
		| select(.status == "active" or .status == "inactive")
		| select(.domain_name != null and .domain_name != "" and .domain_name != "DOMAIN_NAME")
		| [.domain_name, (.project_type // ""), (.domain_full // ""), .status]
		| @tsv
	' "$FILE_INSTANCES"
}

instances_port_taken() {
	local port="$1"

	instances_prepare || return 1
	[[ -f "$FILE_INSTANCES" ]] || return 1

	jq -e --argjson p "$port" '
		any(.sites[]?; (.port | tonumber? // -1) == $p)
	' "$FILE_INSTANCES" >/dev/null
}

# Append the current session site. Status is the first argument.
instances_append() {
	local status="${1:-active}"
	local port_front="${PORT_FRONT:-0}"

	[[ -n "$port_front" ]] || port_front=0

	_instances_write '
		.sites += [{
			port: $port,
			status: $status,
			domain_name: $domain,
			domain_full: $full,
			db_name: $db,
			db_type: $dbtype,
			project_type: $type,
			port_front: $front
		}]
	' \
		--arg status "$status" \
		--arg domain "${DOMAIN_NAME:-}" \
		--arg full "${DOMAIN_FULL:-}" \
		--arg db "${DB_NAME:-}" \
		--arg dbtype "${DB_TYPE:-}" \
		--arg type "${PROJECT_TYPE:-}" \
		--argjson port "${PORT:-0}" \
		--argjson front "$port_front"
}

# Version keys kept in a site's row.
INSTANCES_VERSION_KEYS=(PHP_VERSION WP_VERSION NODE_VERSION NEXTJS_VERSION DIRECTUS_VERSION ELASTIC_VERSION LARAVEL_VERSION)

# The version keys set in a site's .env, as a JSON object ({} when none).
instances_versions_from_env() {
	local file="$1" key value json='{}'
	if [[ ! -f "$file" ]]; then
		printf '{}'
		return 0
	fi
	for key in "${INSTANCES_VERSION_KEYS[@]}"; do
		value=$(awk -v k="$key" 'index($0, k "=") == 1 { print substr($0, length(k) + 2); exit }' "$file" | tr -d "\r\"'")
		[[ -n "$value" && "$value" != *'$'* ]] || continue
		json=$(jq -c --arg k "$key" --arg v "$value" '. + {($k): $v}' <<<"$json")
	done
	printf '%s' "$json"
}

# instances_set_versions [ENV_FILE] [DOMAIN]: save the site's versions into its row.
instances_set_versions() {
	local file="${1:-${PROJECT_DOCKER_DIR:-}/.env}" value="${2:-$DOMAIN_NAME}" json
	json=$(instances_versions_from_env "$file")
	_instances_write '
		.sites |= map(if .domain_name == $val then .versions = $v else . end)
	' --arg val "$value" --argjson v "$json"
}

# Rows saved before they had versions get them from the site's .env. Quick when none is missing.
instances_backfill_versions() {
	local domain type full rel dir
	[[ -f "${FILE_INSTANCES:-}" ]] || return 0
	while IFS=$'\t' read -r domain type full; do
		[[ -n "$domain" && -n "$type" && -n "$full" ]] || continue
		rel=$(project_field compose "$type" 2>/dev/null) || rel=""
		dir="${ENV_DIR}/${type}/${full}"
		[[ -n "$rel" && "$rel" != "." ]] && dir="${dir}/${rel}"
		[[ -f "$dir/.env" ]] || continue
		instances_set_versions "$dir/.env" "$domain" >/dev/null 2>&1 || true
	done < <(jq -r '.sites[]? | select(.versions == null) | [.domain_name, .project_type, .domain_full] | @tsv' "$FILE_INSTANCES" 2>/dev/null)
}

instances_remove() {
	local value="${1:-$DOMAIN_NAME}"

	_instances_write '
		.sites |= map(select(.domain_name != $val))
	' --arg val "$value"
}

instances_set_status() {
	local status="$1"
	local value="${2:-$DOMAIN_NAME}"

	_instances_write '
		.sites |= map(if .domain_name == $val then .status = $st else . end)
	' --arg val "$value" --arg st "$status"
}

# instances_set_install failed|ok [DOMAIN]: "install": "failed" while a create's install
# step (or the check after it) failed, so both front ends offer Retry install. ok drops it.
instances_set_install() {
	local state="${1:-ok}"
	local value="${2:-$DOMAIN_NAME}"

	if [[ "$state" == "failed" ]]; then
		_instances_write '
			.sites |= map(if .domain_name == $val then .install = "failed" else . end)
		' --arg val "$value"
	else
		_instances_write '
			.sites |= map(if .domain_name == $val then del(.install) else . end)
		' --arg val "$value"
	fi
}

# "failed" while the site's install has to be retried, else nothing.
instances_install_state() {
	local value="${1:-$DOMAIN_NAME}"

	instances_prepare || return 1
	jq -r --arg val "$value" '
		first(.sites[]? | select(.domain_name == $val) | .install // empty) // empty
	' "$FILE_INSTANCES"
}

# The create choices an install step reads that the site's .env does not keep, so Retry
# install repeats them: "create": { "SETUP_TYPE": "3", "EMPTY_CONTENT": "yes" }.
INSTANCES_CREATE_KEYS=(SETUP_TYPE EMPTY_CONTENT)

instances_set_create_choices() {
	local value="${1:-$DOMAIN_NAME}" key json='{}'

	for key in "${INSTANCES_CREATE_KEYS[@]}"; do
		[[ -n "${!key:-}" ]] || continue
		json=$(jq -c --arg k "$key" --arg v "${!key}" '. + {($k): $v}' <<<"$json")
	done
	_instances_write '
		.sites |= map(if .domain_name == $val then .create = $c else . end)
	' --arg val "$value" --argjson c "$json"
}

# Sets the saved create choices back as shell variables (nothing for older rows).
instances_load_create_choices() {
	local value="${1:-$DOMAIN_NAME}" key saved

	instances_prepare || return 1
	for key in "${INSTANCES_CREATE_KEYS[@]}"; do
		saved=$(jq -r --arg val "$value" --arg k "$key" '
			first(.sites[]? | select(.domain_name == $val) | .create[$k] // empty) // empty
		' "$FILE_INSTANCES")
		[[ -n "$saved" ]] && printf -v "$key" '%s' "$saved"
	done
	return 0
}

instances_set_field() {
	local field value new_val

	field=$(_instances_field "${1:-}") || return 1
	new_val="${2:-}"
	value="${3:-$DOMAIN_NAME}"

	if [[ "$field" == "port" || "$field" == "port_front" ]]; then
		_instances_write '
			.sites |= map(if .domain_name == $val then .[$field] = $nv else . end)
		' --arg field "$field" --arg val "$value" --argjson nv "${new_val:-0}"
	else
		_instances_write '
			.sites |= map(if .domain_name == $val then .[$field] = $nv else . end)
		' --arg field "$field" --arg val "$value" --arg nv "$new_val"
	fi
}

instances_domain_for_container() {
	local container="$1"

	instances_prepare || return 1
	[[ -f "$FILE_INSTANCES" ]] || return 1

	jq -r --arg cont "$container" '
		first(.sites[]? | select(.domain_name == $cont) | .domain_name) // empty
	' "$FILE_INSTANCES"
}
