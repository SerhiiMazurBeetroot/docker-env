#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# docker-env describe [--json]: the site you are in at a glance (cli_site_select,
# core/cli_site.sh). The plain text is made from the same JSON, so both always agree.
# It works for a stopped site too: ports come from the compose file, not from containers.

# The database login from the site's .env as JSON. In a subshell and with the names cleared
# first: neither the caller's variables nor the terminal's own may mix with the site's.
_cli_describe_login() (
	unset MYSQL_ROOT_USER MYSQL_ROOT_PASSWORD MARIADB_ROOT_PASSWORD MYSQL_DATABASE DB_USER DB_PASSWORD
	local type="${DB_TYPE:-0}" name user password

	name=$(instances_get db_name) || name=""
	unset DB_NAME
	env_load_file "${PROJECT_DOCKER_DIR:-}/.env" || true
	if [[ "$type" == "MYSQL" ]]; then
		name="${MYSQL_DATABASE:-$name}"
		user="${MYSQL_ROOT_USER:-root}"
		password="${MYSQL_ROOT_PASSWORD:-${MARIADB_ROOT_PASSWORD:-}}"
	else
		name="${DB_NAME:-$name}"
		user="${DB_USER:-}"
		password="${DB_PASSWORD:-}"
	fi
	# Through the environment: a password in jq's arguments would show in the process list.
	D_NAME="$name" D_USER="$user" D_PASSWORD="$password" \
		jq -nc '{name: env.D_NAME, user: env.D_USER, password: env.D_PASSWORD}'
)

# cli_describe_json: the selected site as one JSON object.
cli_describe_json() {
	local config="" login="null" row extra

	extra=$(site_services_info) || extra=""
	config=$(docker_compose_output "config --format json" 2>/dev/null) || config=""
	[[ -n "$config" ]] || config="{}"
	[[ "${DB_TYPE:-0}" == "0" || -z "${DOCKER_CONTAINER_DB:-}" ]] || login=$(_cli_describe_login)
	row=$(instances_line "$DOMAIN_NAME") || row=""

	# These hold the site's passwords: stdin, not arguments.
	printf '%s\n%s\n%s\n' "$config" "$login" "${extra:-null}" | jq -s \
		--arg name "$DOMAIN_NAME" \
		--arg type "$PROJECT_TYPE" \
		--arg typename "$(project_field label)" \
		--arg path "$PROJECT_ROOT_DIR" \
		--arg docker "${PROJECT_DOCKER_DIR:-}" \
		--arg app "$DOCKER_CONTAINER_APP" \
		--arg db "${DOCKER_CONTAINER_DB:-}" \
		--arg dbtype "${DB_TYPE:-0}" \
		--arg dumps "${PROJECT_DATABASE_DIR:-}" \
		--argjson row "${row:-null}" \
		--argjson urls "$(webui_collect_urls)" \
		--argjson services "$(webui_collect_services)" '
		.[0] as $config | .[1] as $login | .[2] as $extra
		| ($config.services // {}) as $defs
		# Every address some service answers on. A tool the site does not have (a WordPress
		# without phpMyAdmin) is left out instead of listed as a dead link.
		| [$defs[] | .environment.VIRTUAL_HOST // empty | split(",")[] | gsub("^ +| +$"; "")] as $hosts
		| {DOMAIN_FULL: "site", DOMAIN_FRONT: "front", DOMAIN_ADMIN: "admin", DOMAIN_DB: "database",
			DOMAIN_MAIL: "mail", DOMAIN_KIBANA: "kibana", DOMAIN_LOGSTASH: "logstash",
			DOMAIN_ADMINER: "adminer", DOMAIN_MEILISEARCH: "meilisearch", DOMAIN_MINIO: "minio"} as $keys
		| [$services[] | . as $s | ($defs[$s.service] // {}) as $spec | {
				service: $s.service,
				name: (if $s.state == "missing" then ($spec.container_name // $s.name) else $s.name end),
				running: $s.running,
				state: (if $s.state == "missing" then "stopped" else $s.state end),
				health: $s.health,
				ports: [$spec.ports // [] | .[] | select((.published // "") != "") | {
					host: (if (.host_ip // "") == "" then "0.0.0.0" else .host_ip end),
					published: (.published | tonumber? // .),
					container: .target
				}]
			}] as $containers
		| ([$containers[] | select(.name == $db)][0]) as $dbc
		| {
			name: $name,
			type: $type,
			label: $typename,
			running: ([$containers[] | select(.name == $app and .running)] | length > 0),
			urls: ([$urls[]
				| (.url | sub("^https?://"; "") | split("/")[0]) as $host
				| select(($hosts | length) == 0 or ($hosts | index($host)))
				| {key: ($keys[.key] // .key), value: .url}] | from_entries),
			path: $path,
			composeFile: ($docker + "/docker-compose.yml"),
			envFile: ($docker + "/.env"),
			versions: ($row.versions // {}),
			database: (if $login == null then null else {
				type: (if $dbtype == "POSTGRES" then "postgres" else "mysql" end),
				name: $login.name,
				user: $login.user,
				password: $login.password,
				# From your computer, and from the other containers of the site.
				host: (if $dbc.ports[0] then "127.0.0.1" else null end),
				port: ($dbc.ports[0].published // null),
				containerHost: $db,
				containerPort: ($dbc.ports[0].container // (if $dbtype == "POSTGRES" then 5432 else 3306 end)),
				dumps: $dumps
			} end),
			services: [$extra.services // [] | .[] | select(.on) | {id: .id, label: .label, connect: (.connect | map({name, value}))}],
			containers: $containers
		}'
}

# Reads the JSON on stdin and prints it for a person. Colors only at a terminal.
_cli_describe_text() {
	local title="" key="" end=""

	if [[ -t 1 ]]; then
		title=$(printf '%b' "$CYAN")
		key=$(printf '%b' "$YELLOW")
		end=$(printf '%b' "$NC")
	fi

	jq -r --arg t "$title" --arg k "$key" --arg e "$end" '
		def pad($n): . + (" " * ([$n - length, 1] | max));
		def head: "", $t + . + $e;
		def line($name; $value): "  " + $k + ($name | pad(14)) + $e + ($value | tostring);
		{site: "Site", front: "Front end", admin: "Admin", mail: "Mail", kibana: "Kibana", logstash: "Logstash",
			adminer: "Adminer", meilisearch: "Meilisearch", minio: "MinIO",
			database: (if .database.type == "postgres" then "pgAdmin" else "phpMyAdmin" end)} as $labels
		| ([.containers[] | .name | length] | max // 0) as $width
		| $t + .name + " · " + .label + " · " + (if .running then "running" else "stopped" end) + $e,
			line("Folder"; .path),
			(select(.versions != {}) | line("Versions"; [.versions | to_entries[]
				| (.key | sub("_VERSION$"; "")
					| {WP: "WordPress", NODE: "Node.js", NEXTJS: "Next.js", DIRECTUS: "Directus", ELASTIC: "Elasticsearch", LARAVEL: "Laravel"}[.] // .)
					+ " " + .value] | join(", "))),
			("Addresses" | head),
			(.urls | to_entries[] | line($labels[.key] // .key; .value)),
			(select(.database) | .database |
				("Database" | head),
				line("Type"; if .type == "postgres" then "PostgreSQL" else "MySQL / MariaDB" end),
				line("Name"; .name),
				line("User"; .user),
				line("Password"; .password),
				(select(.port) | line("From here"; "\(.host):\(.port)")),
				line("In containers"; "\(.containerHost):\(.containerPort)"),
				line("Dumps"; .dumps)),
			(.services[] |
				(.label | head),
				(.connect[] | line(.name; .value))),
			(select(.containers != []) |
				("Containers" | head),
				(.containers[] | "  " + (.name | pad($width + 2))
					+ ((.state + (if .health != "" then " (" + .health + ")" else "" end)) | pad(20))
					+ ([.ports[] | "\(.host):\(.published) → \(.container)"] | join(", "))
					| sub(" +$"; "")))'
}

# describe [--json]
cli_describe() {
	local json=0 out

	case "${1:-}" in
	"") ;;
	--json) json=1 ;;
	*)
		_cli_site_error "Usage, in a site's folder: docker-env describe [--json]"
		return 1
		;;
	esac

	cli_site_select || return 1
	load_system_modules
	docker_compose_version
	out=$(cli_describe_json) || {
		_cli_site_error "Could not read ${DOMAIN_NAME}'s details."
		return 1
	}

	if [[ $json -eq 1 ]]; then
		printf '%s\n' "$out"
	else
		_cli_describe_text <<<"$out"
	fi
}
