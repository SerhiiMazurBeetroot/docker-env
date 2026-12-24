#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# The extra containers of a site: the ones it also runs without, such as phpMyAdmin and
# Mailhog. The app, the database and anything another container depends on are not extra.
# Their short names (without the site's name: "phpmyadmin") go into .docker-env.yml
# (core/cli_config.sh), and create can leave out the ones a site does not want.

# docker_services_json [COMPOSE_DIR]: every service of the site as
# [{"service": "blog-mail", "name": "mail", "extra": true}, ...].
docker_services_json() {
	local config
	config=$(docker_compose_output "config --format json" "${1:-${PROJECT_DOCKER_DIR:-}}" 2>/dev/null) || return 1
	[[ -n "$config" ]] || return 1
	# On stdin: the config holds the site's passwords.
	jq -c --arg site "${DOMAIN_NAME}-" --arg app "${DOCKER_CONTAINER_APP:-}" --arg db "${DOCKER_CONTAINER_DB:-}" '
		(.services // {}) as $all
		| [$all[] | .depends_on // {} | if type == "object" then keys[] else .[] end] as $needed
		| [$all | to_entries[] | .key as $service | (.value.container_name // $service) as $container | {
			service: $service,
			name: ($service | ltrimstr($site)),
			extra: ($service != $app and $container != $app and $service != $db and $container != $db
				and ($needed | index($service)) == null)
		}]' <<<"$config"
}

# Takes SERVICE out of a compose FILE, with the comment above it. Text, not a YAML tool:
# the rest of the file keeps its comments and layout. Services are indented by two spaces,
# as in every template; docker_services_pick checks the result.
_docker_services_cut() {
	local file="$1" service="$2" tmp="${1}.tmp.$$"
	awk -v service="$service" '
		function flush() { printf "%s", held; held = "" }
		/^[^ \t#\r]/ { flush(); inside = ($0 ~ /^services:/); cut = 0; print; next }
		!inside { print; next }
		# A comment or an empty line belongs to the service after it.
		/^( ? ?#|[ \t\r]*$)/ { held = held $0 "\n"; next }
		/^  [^ \t#]/ {
			key = $0
			sub(/^  /, "", key)
			sub(/:.*/, "", key)
			gsub(/["\047]/, "", key)
			cut = (key == service)
			if (cut) held = ""
		}
		cut { held = ""; next }
		{ flush(); print }
		END { flush() }
	' "$file" >"$tmp" && cat "$tmp" >"$file" && rm -f "$tmp"
}

_docker_services_file_is_empty() {
	awk '/^[^ \t#\r]/ { inside = ($0 ~ /^services:/) } inside && /^  [^ \t#]/ { found = 1 } END { exit found }' "$1"
}

# docker_services_pick WANTED [COMPOSE_DIR]: keeps only the extra services in WANTED (short
# names with commas, or "none"). One the template does not have but docker-env can add
# (tools/services/services.sh) is turned on. Before the first "up" of a new site: nothing runs yet.
docker_services_pick() {
	local wanted="$1" dir="${2:-${PROJECT_DOCKER_DIR:-}}" services name service file host
	local -a files=()

	[[ -n "$wanted" ]] || return 0
	[[ "$wanted" == "none" ]] && wanted=""
	if ! services=$(docker_services_json "$dir"); then
		ECHO_ERROR "Could not read the site's services from ${dir}."
		return 1
	fi

	while IFS= read -r name; do
		[[ -n "$name" ]] || continue
		if site_services_known "$name" && [[ -z "$(site_services_blocked "$name")" ]]; then
			ECHO_TEXT "With $(site_services_label "$name")"
			site_services_write "$name" on || return 1
			# For the new site's line in the hosts file.
			host=$(site_services_hosts | grep -F -- ".${name}" || true)
			[[ -z "$host" ]] || HOST_EXTRA="${HOST_EXTRA:+${HOST_EXTRA} }${host}"
			continue
		fi
		ECHO_WARN_YELLOW "The ${PROJECT_TYPE:-} template has no ${name} service: add it to the site yourself if you need it."
	done < <(jq -r --arg wanted "$wanted" '($wanted | split(",")) - [.[].name] | .[]' <<<"$services")

	for file in "$dir/docker-compose.yml" "$dir/docker-compose.override.yml"; do
		[[ -f "$file" ]] && files+=("$file")
	done
	while IFS= read -r service; do
		[[ -n "$service" ]] || continue
		ECHO_TEXT "Without ${service}"
		for file in "${files[@]}"; do
			_docker_services_cut "$file" "$service" || return 1
		done
	done < <(jq -r --arg wanted "$wanted" '($wanted | split(",")) as $w
		| .[] | select(.extra) | select(.name as $n | $w | index($n) | not) | .service' <<<"$services")

	# An override without services is not valid for every Compose version.
	file="$dir/docker-compose.override.yml"
	if [[ -f "$file" ]] && _docker_services_file_is_empty "$file"; then
		rm -f "$file"
	fi
	if ! docker_services_json "$dir" >/dev/null; then
		ECHO_ERROR "The compose files of ${DOMAIN_NAME} are not valid without the services it leaves out."
		return 1
	fi
}
