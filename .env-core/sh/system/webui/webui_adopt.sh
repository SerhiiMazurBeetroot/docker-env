#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# webui adopt <type> <folder>
# Add a site folder that has containers but no row in instances.json (left over after
# its row was removed, or copied in by hand) back to the site list. Nothing in the
# folder or the containers changes; only the row is written. Values come from the
# site's own .env, the file docker-env wrote when it created the site.

# KEY's value in an .env file, without quotes. Empty when missing or when it only
# points at another variable (${MYSQL_DATABASE}).
webui_adopt_env_value() {
	local file="$1" key="$2" value
	value=$(awk -v k="$key" 'index($0, k "=") == 1 { print substr($0, length(k) + 2); exit }' "$file" | tr -d '\r')
	value="${value#\"}"
	value="${value%\"}"
	value="${value#\'}"
	value="${value%\'}"
	[[ "$value" == *'$'* ]] && value=""
	printf '%s' "$value"
}

webui_adopt_site() {
	local type="${1:-}" folder="${2:-}"
	local root rel compose_dir env_file port front domain status

	webui_cli_boot

	if ! project_index "$type" >/dev/null 2>&1 || [[ ! "$type" =~ ^[a-z_]+$ ]]; then
		ECHO_ERROR "Unknown site type: ${type}"
		return 1
	fi
	if ! is_safe_hostname "$folder"; then
		ECHO_ERROR "Invalid site folder name"
		return 1
	fi

	root="${ENV_DIR}/${type}/${folder}"
	rel=$(project_field compose "$type")
	compose_dir="$root"
	[[ "$rel" == "." ]] || compose_dir="${root}/${rel}"
	env_file="${compose_dir}/.env"
	if [[ ! -f "${compose_dir}/docker-compose.yml" || ! -f "$env_file" ]]; then
		ECHO_ERROR "${type}/${folder} is not a docker-env site folder: ${rel}/docker-compose.yml or ${rel}/.env is missing."
		return 1
	fi

	domain=$(webui_adopt_env_value "$env_file" DOMAIN_NAME)
	if [[ -z "$domain" ]]; then
		domain="$folder"
		if [[ "$folder" =~ ^dev\.(.+)\.local$ ]]; then
			domain="${BASH_REMATCH[1]}"
		fi
	fi
	if ! is_safe_hostname "$domain"; then
		ECHO_ERROR "Invalid site name: ${domain}"
		return 1
	fi
	if [[ -n "$(instances_line "$domain")" || -n "$(instances_line "$folder" domain_full)" ]]; then
		ECHO_ERROR "${domain} is already in your sites."
		return 1
	fi

	port=$(webui_adopt_env_value "$env_file" PORT)
	front=$(webui_adopt_env_value "$env_file" PORT_FRONT)
	[[ -n "$port" ]] || port="$front"
	if [[ ! "$port" =~ ^[0-9]+$ ]]; then
		ECHO_ERROR "No port in ${rel}/.env (PORT or PORT_FRONT)."
		return 1
	fi
	[[ "$front" =~ ^[0-9]+$ ]] || front=0
	if instances_port_taken "$port"; then
		ECHO_ERROR "Port ${port} of ${domain} is already used by another site in your list."
		return 1
	fi

	DOMAIN_NAME="$domain"
	DOMAIN_FULL="$folder"
	PROJECT_TYPE="$type"
	PORT="$port"
	PORT_FRONT="$front"
	DB_NAME=$(webui_adopt_env_value "$env_file" MYSQL_DATABASE)
	DB_TYPE="0"
	if [[ -n "$DB_NAME" ]]; then
		DB_TYPE="MYSQL"
	else
		DB_NAME=$(webui_adopt_env_value "$env_file" POSTGRES_DB)
		[[ -n "$DB_NAME" ]] && DB_TYPE="POSTGRES"
	fi
	[[ -n "$DB_NAME" ]] || DB_NAME="db"

	status="inactive"
	if grep -qE "^${domain//./\\.}(-|$)" < <(docker ps --format '{{.Names}}' 2>/dev/null); then
		status="active"
	fi

	instances_append "$status" || return 1
	instances_set_versions "$env_file" "$domain" || true
	ECHO_SUCCESS "Added ${domain} (${type}, ${folder}) to your sites."
}
