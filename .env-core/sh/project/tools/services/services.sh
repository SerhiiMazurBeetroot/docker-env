#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Extra services per site: containers a site can get next to the ones its template has.
#
#   data/services/<domain>.compose.yml   the ones that are on (JSON, which is valid YAML)
#
# Every Compose command of the site reads that file after the site's own ones
# (site_services_compose_args), so the services start, stop, rebuild and get limits with it.
# The site's own files are never changed. A service's part is written once, when it is turned
# on: its password and image version stay the same until it is turned off and on again.
#
# "x-docker-env" in the file (Compose skips x- keys) keeps each service's address, for the
# hosts file, the site's links and the Web UI (webui/lib/siteServices.js).

SITE_SERVICES="memcached meilisearch minio adminer"

# MinIO's own images are gone from Docker Hub (2026): Silo is its maintained fork, with the
# same settings and file format. It has no short tags, so the release is named here.
SITE_SERVICES_IMAGE_MEMCACHED="memcached:1.6-alpine"
SITE_SERVICES_IMAGE_MEILISEARCH="getmeili/meilisearch:v1.60"
SITE_SERVICES_IMAGE_MINIO="pgsty/silo:RELEASE.2026-12-16T00-00-00Z"
SITE_SERVICES_IMAGE_ADMINER="adminer:6-standalone"

site_services_known() {
	[[ -n "${1:-}" && " $SITE_SERVICES " == *" $1 "* ]]
}

site_services_label() {
	case "${1:-}" in
	memcached) printf 'Memcached' ;;
	meilisearch) printf 'Meilisearch' ;;
	minio) printf 'MinIO (Silo)' ;;
	adminer) printf 'Adminer' ;;
	*) return 1 ;;
	esac
}

site_services_about() {
	case "${1:-}" in
	memcached) printf 'Cache in memory' ;;
	meilisearch) printf 'Search engine' ;;
	minio) printf 'S3 file storage' ;;
	adminer) printf 'Database page, for MySQL and PostgreSQL' ;;
	esac
}

# Why the selected site can not have the service; nothing when it can.
site_services_blocked() {
	if [[ "${1:-}" == "adminer" && ("${DB_TYPE:-0}" == "0" || -z "${DOCKER_CONTAINER_DB:-}") ]]; then
		printf 'This site has no database.'
	fi
}

# What the site's code still needs before it can use the service.
site_services_note() {
	[[ "${1:-}" == "memcached" ]] || return 0
	case "${PROJECT_TYPE:-}" in
	wordpress | projects | bedrock | php | laravel | wordpress_nextjs)
		printf 'PHP needs its memcached extension, which docker-env images do not have: add it to the Dockerfile of the site.'
		;;
	esac
}

site_services_file() {
	local domain="${1:-${DOMAIN_NAME:-}}"
	[[ "$domain" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ && -n "${DIR_DATA:-}" ]] || return 1
	printf '%s/services/%s.compose.yml' "$DIR_DATA" "$domain"
}

# The services that are on, one per line.
site_services_on() {
	local file
	file=$(site_services_file "${1:-}") || return 0
	[[ -f "$file" ]] || return 0
	jq -r '."x-docker-env" // {} | keys[]' "$file" 2>/dev/null || true
}

site_services_is_on() {
	grep -qxF -- "$1" < <(site_services_on)
}

# "Adminer, Memcached" or "none", for the terminal.
site_services_summary() {
	local id out=""
	while IFS= read -r id; do
		[[ -n "$id" ]] && out="${out:+${out}, }$(site_services_label "$id")"
	done < <(site_services_on)
	printf '%s' "${out:-none}"
}

# The host names of the services that are on, one per line.
site_services_hosts() {
	local file
	file=$(site_services_file) || return 0
	[[ -f "$file" ]] || return 0
	jq -r '."x-docker-env" // {} | .[] | .host // empty' "$file" 2>/dev/null || true
}

# Their addresses as "<key><tab><url>" lines, for webui_collect_urls.
site_services_urls() {
	local file
	file=$(site_services_file) || return 0
	[[ -f "$file" ]] || return 0
	jq -r '."x-docker-env" // {} | .[] | select(.url) | [.key, .url] | @tsv' "$file" 2>/dev/null || true
}

# Every volume a service of this site may have, also one that is off now.
site_services_volumes() {
	[[ -n "${DOMAIN_NAME:-}" ]] || return 0
	printf '%s\n' "${DOMAIN_NAME}_meilisearch_data" "${DOMAIN_NAME}_minio_data"
}

_site_services_secret() {
	LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24 || true
}

# site_services_part ID: the service's part of the compose file.
#
# One host name per container: the certificate container names the certificate after the first
# one only. So MinIO's console is under /minio/ui/ of its S3 address, a path no bucket can have.
site_services_part() {
	local id="$1" image="" secret="" user=""

	case "$id" in
	memcached) image="$SITE_SERVICES_IMAGE_MEMCACHED" ;;
	meilisearch) image="$SITE_SERVICES_IMAGE_MEILISEARCH" ;;
	minio) image="$SITE_SERVICES_IMAGE_MINIO" ;;
	adminer)
		image="$SITE_SERVICES_IMAGE_ADMINER"
		user="root"
		[[ "${DB_TYPE:-}" == "POSTGRES" ]] && user=$(env_file_value DB_USER "${PROJECT_DOCKER_DIR:-}/.env" 2>/dev/null || true)
		;;
	*) return 1 ;;
	esac
	case "$id" in
	meilisearch | minio) secret=$(_site_services_secret) ;;
	esac

	# The secret goes through the environment: arguments show in the process list.
	S_SECRET="$secret" jq -nc --arg id "$id" --arg image "$image" --arg name "$DOMAIN_NAME" --arg full "$DOMAIN_FULL" \
		--arg db "${DOCKER_CONTAINER_DB:-}" --arg dbtype "${DB_TYPE:-0}" --arg user "$user" '
		($name + "-" + $id) as $service
		| ($full + "." + $id) as $host
		| ("https://" + $host) as $url
		| ($name + "_" + $id + "_data") as $volume
		| {container_name: $service, image: $image, restart: "always"} as $base
		| if $id == "memcached" then
			{part: $base, meta: {}}
		elif $id == "meilisearch" then
			{part: ($base + {
				environment: {
					MEILI_ENV: "development", MEILI_MASTER_KEY: env.S_SECRET, MEILI_NO_ANALYTICS: "true",
					# Turned on again later, a newer image opens the data of an older one.
					MEILI_UPGRADE_DB: "true",
					VIRTUAL_HOST: $host, VIRTUAL_PORT: "7700"
				},
				volumes: [$volume + ":/meili_data"]}),
			meta: {key: "DOMAIN_MEILISEARCH", host: $host, url: $url}, volume: $volume}
		elif $id == "minio" then
			{part: ($base + {
				# A folder in /data is a bucket: the site starts with one of its own name.
				entrypoint: ["sh", "-c", ("mkdir -p /data/" + ($name | ascii_downcase)
					+ " && exec /usr/bin/docker-entrypoint.sh silo server /data --console-address :9001")],
				environment: {
					MINIO_ROOT_USER: "docker-env", MINIO_ROOT_PASSWORD: env.S_SECRET,
					MINIO_BROWSER_REDIRECT_URL: ($url + "/minio/ui"),
					VIRTUAL_HOST: $host,
					VIRTUAL_HOST_MULTIPORTS: ({($host): {"/": {port: 9000}, "/minio/ui/": {port: 9001, dest: "/"}}} | tojson)
				},
				volumes: [$volume + ":/data"]}),
			meta: {key: "DOMAIN_MINIO", host: $host, url: ($url + "/minio/ui/")}, volume: $volume}
		else
			{part: ($base + {environment: {ADMINER_DEFAULT_SERVER: $db, VIRTUAL_HOST: $host, VIRTUAL_PORT: "8080"}}),
			meta: {key: "DOMAIN_ADMINER", host: $host,
				url: ($url + (if $dbtype == "POSTGRES" then "/?pgsql=" else "/?server=" end) + ($db | @uri)
					+ (if $user != "" then "&username=" + ($user | @uri) else "" end))}}
		end
		| {services: {($service): .part}, "x-docker-env": {($id): .meta}}
			+ (if .volume then {volumes: {(.volume): {name: .volume}}} else {} end)'
}

# site_services_write ID on|off: only the file, no containers.
site_services_write() {
	local id="$1" state="$2" file part="{}" old="{}" new
	file=$(site_services_file) || return 1
	if [[ -f "$file" ]]; then
		old=$(jq -c . "$file" 2>/dev/null) || {
			ECHO_ERROR "Could not read ${file}"
			return 1
		}
	fi
	if [[ "$state" == "on" ]]; then
		part=$(site_services_part "$id") || return 1
	fi
	new=$(printf '%s\n%s\n' "$old" "$part" | jq -s --arg id "$id" --arg service "${DOMAIN_NAME}-${id}" --arg volume "${DOMAIN_NAME}_${id}_data" '
		(.[0] | del(.services[$service], ."x-docker-env"[$id], .volumes[$volume])) * .[1]
		| if (.volumes // {}) == {} then del(.volumes) else . end') || return 1
	if [[ "$(jq '."x-docker-env" // {} | length' <<<"$new")" == "0" ]]; then
		rm -f "$file"
		return 0
	fi
	mkdir -p "${file%/*}" && printf '%s\n' "$new" >"$file"
}

site_services_remove_file() {
	local file
	file=$(site_services_file "${1:-}") || return 0
	rm -f "$file"
}

# The compose file with the services to add in DIR, or nothing: for a site without any, for
# another folder (the Nginx stack) while a site is selected, and for a site that picks its
# compose files itself (COMPOSE_FILE in .env).
site_services_compose_file() {
	local dir="${1:-}" file
	[[ -n "${PROJECT_ROOT_DIR:-}" && "${dir}/" == "${PROJECT_ROOT_DIR}/"* ]] || return 0
	file=$(site_services_file) || return 0
	[[ -f "$file" ]] || return 0
	site_limits_own_compose_file "$dir" && return 0
	printf '%s' "$file"
}

# The -f arguments for Docker Compose in DIR, one per line. Naming a file turns off Compose's
# own search, so the site's files are named too.
site_services_compose_args() {
	local dir="${1:-}" file base
	file=$(site_services_compose_file "$dir")
	[[ -n "$file" ]] || return 0
	base=$(site_limits_base_files "$dir") || return 0
	printf '%s\n' "$base" "$file" | while IFS= read -r file; do
		printf '%s\n' -f "$file"
	done
}

# Adds the services' host names to the hosts file, from the terminal (sudo asks for the
# password when it has to). In the Web UI's container the Web UI does it itself
# (webui/lib/hostsFile.js): what is mounted there is not always the computer's file.
site_services_hosts_add() {
	local file=/etc/hosts tmp host missing=0 windows=0
	local -a hosts=()

	[[ -e /.dockerenv ]] && return 0
	while IFS= read -r host; do
		[[ -n "$host" ]] || continue
		hosts+=("$host")
		_hosts_has_token "$file" "$host" || missing=1
	done < <(site_services_hosts)
	if is_windows_computer; then
		site_services_hosts_add_windows ${hosts[@]+"${hosts[@]}"} || windows=1
		# Git Bash has no other hosts file.
		is_wsl || return "$windows"
	fi
	((missing)) || return "$windows"

	tmp=$(mktemp) || return 1
	if cat "$file" >"$tmp" && webui_hosts_rewrite "$tmp" add "$DOMAIN_FULL" "${hosts[@]}"; then
		if [[ -w "$file" ]]; then
			cat "$tmp" >"$file" && rm -f "$tmp" && return "$windows"
		else
			ECHO_YELLOW "Adding ${hosts[*]} to ${file}"
			sudo tee "$file" <"$tmp" >/dev/null && rm -f "$tmp" && return "$windows"
		fi
	fi
	rm -f "$tmp"
	ECHO_WARN_YELLOW "Could not change ${file}. Add this line yourself: 127.0.0.1 ${hosts[*]}"
	return 1
}

# The same in the Windows hosts file, which the browser uses. Args: the services' host names.
site_services_hosts_add_windows() {
	local file tmp host line missing=0
	file=$(windows_hosts_path)

	for host in "$@"; do
		_hosts_has_token "$file" "$host" || missing=1
	done
	((missing)) || return 0

	tmp=$(mktemp) || return 1
	if cat "$file" >"$tmp" && webui_hosts_rewrite "$tmp" add "$DOMAIN_FULL" "$@"; then
		line=$(awk -v name="$DOMAIN_FULL" '{ for (i = 2; i <= NF; i++) if ($i == name) { print; exit } }' "$tmp")
		if [[ -n "$line" ]] && windows_hosts_update "$DOMAIN_FULL" "$line"; then
			rm -f "$tmp"
			return 0
		fi
	fi
	rm -f "$tmp"
	ECHO_WARN_YELLOW "Could not change the Windows hosts file. Add this line yourself: 127.0.0.1 $*"
	return 1
}

# site_services_set ID on|off for the selected site. A running site gets or loses only that
# container; the others keep running. When it does not start, it is turned off again.
site_services_set() {
	local id="${1:-}" state="${2:-}" label blocked service config note

	if ! site_services_known "$id"; then
		ECHO_ERROR "Unknown service: ${id:-none}. Use one of: ${SITE_SERVICES// /, }"
		return 1
	fi
	if [[ "$state" != "on" && "$state" != "off" ]]; then
		ECHO_ERROR "Use: ${id} on | off"
		return 1
	fi
	label=$(site_services_label "$id")
	service="${DOMAIN_NAME}-${id}"

	if [[ "$state" == "off" ]]; then
		if ! site_services_is_on "$id"; then
			ECHO_YELLOW "${label} is already off for ${DOMAIN_NAME}."
			return 0
		fi
		# While the file still names it: Compose does not touch a service it does not know.
		docker_compose_runner "rm -s -f ${service}" || return 1
		site_services_write "$id" off || return 1
		ECHO_SUCCESS "${label} is off for ${DOMAIN_NAME}."
		case "$id" in
		meilisearch | minio) ECHO_TEXT "Its data is kept in the volume ${DOMAIN_NAME}_${id}_data until the site is deleted." ;;
		esac
		return 0
	fi

	if site_services_is_on "$id"; then
		ECHO_YELLOW "${label} is already on for ${DOMAIN_NAME}."
		return 0
	fi
	blocked=$(site_services_blocked "$id")
	if [[ -n "$blocked" ]]; then
		ECHO_ERROR "${label} can not be added. ${blocked}"
		return 1
	fi
	if site_limits_own_compose_file "${PROJECT_DOCKER_DIR:-}"; then
		ECHO_ERROR "This site's .env sets COMPOSE_FILE: add the service in the site's own compose files."
		return 1
	fi
	if ! config=$(docker_compose_output "config --format json" 2>/dev/null) || [[ -z "$config" ]]; then
		ECHO_ERROR "Could not read the compose file of ${DOMAIN_NAME}."
		return 1
	fi
	if jq -e --arg s "$service" '.services // {} | has($s) or any(.[]; .container_name == $s)' <<<"$config" >/dev/null; then
		ECHO_ERROR "The compose file of ${DOMAIN_NAME} already has ${service}."
		return 1
	fi

	site_services_write "$id" on || {
		ECHO_ERROR "Could not save the service"
		return 1
	}
	if ! container_is_running; then
		ECHO_SUCCESS "${label} is on for ${DOMAIN_NAME}. It starts with the site."
	else
		ECHO_YELLOW "Starting ${service}..."
		if ! docker_compose_runner "up -d --no-deps ${service}"; then
			ECHO_ERROR "${label} did not start, so it is off again."
			docker_compose_runner "rm -s -f ${service}" || true
			site_services_write "$id" off || true
			return 1
		fi
	fi
	site_services_hosts_add || true
	if container_is_running; then
		if grep -q . < <(jq -r --arg id "$id" '."x-docker-env"[$id].host // empty' "$(site_services_file)"); then
			docker_nginx_restart || true
		fi
		ECHO_SUCCESS "${label} is on for ${DOMAIN_NAME}."
	fi
	note=$(site_services_note "$id")
	[[ -z "$note" ]] || ECHO_WARN_YELLOW "$note"
	return 0
}

# JSON for the Web UI, the terminal menu and docker-env describe. "connect" is what the site's
# code needs; it has the services' passwords, so it is never written to a log.
site_services_info() {
	local id file saved="{}" rows=""
	file=$(site_services_file) && [[ -f "$file" ]] && saved=$(jq -c . "$file" 2>/dev/null || printf '{}')
	for id in $SITE_SERVICES; do
		rows+="${id}"$'\t'"$(site_services_label "$id")"$'\t'"$(site_services_about "$id")"$'\t'"$(site_services_blocked "$id")"$'\t'"$(site_services_note "$id")"$'\n'
	done
	printf '%s' "$saved" | jq -c --arg rows "$rows" --arg name "${DOMAIN_NAME:-}" --arg db "${DOCKER_CONTAINER_DB:-}" '
		. as $saved
		| {ok: true, services: [$rows | split("\n")[] | select(length > 0) | split("\t")
			| .[0] as $id
			| ($name + "-" + $id) as $service
			| ($saved."x-docker-env"[$id]) as $meta
			| ($saved.services[$service] // {}) as $spec
			| {id: $id, label: .[1], about: .[2], blocked: .[3], note: .[4], service: $service,
				on: ($meta != null), url: ($meta.url // ""), image: ($spec.image // ""),
				connect: (if $meta == null then []
					elif $id == "memcached" then [{name: "Host", value: ($service + ":11211")}]
					elif $id == "meilisearch" then [
						{name: "Host", value: ("http://" + $service + ":7700")},
						{name: "Browser", value: $meta.url},
						{name: "Master key", value: $spec.environment.MEILI_MASTER_KEY, secret: true}]
					elif $id == "minio" then [
						{name: "Endpoint", value: ("http://" + $service + ":9000")},
						{name: "Browser", value: ("https://" + $meta.host)},
						{name: "Bucket", value: ($name | ascii_downcase)},
						{name: "Access key", value: $spec.environment.MINIO_ROOT_USER},
						{name: "Secret key", value: $spec.environment.MINIO_ROOT_PASSWORD, secret: true}]
					else [{name: "Server", value: $db}] end)}]}'
}
