#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

docker_nginx_setup() {
	if [ ! -d "$DIR_NGINX" ]; then
		ECHO_ERROR "Nginx folder does not exist"
		ECHO_ERROR "Make sure folder was not deleted"
	else
		if [ -f "$DIR_NGINX/docker-compose.yml" ]; then
			if [[ "${NGINX_EXISTS:-0}" -eq 1 ]]; then
				ECHO_ATTENTION "Nginx already setup and running"
			else
				ECHO_YELLOW "Container is not running"

				[ ! "$(docker volume ls | grep ssl-certs)" ] && docker volume create --name ssl-certs
				if [ ! "$(docker network ls | grep dockerwp)" ]; then
					docker network create dockerwp
					docker_nginx_start
				else
					docker_nginx_start
				fi

				# mkcert writes certs-root as root. Give it to the current user so the CA can be
				# trusted and Re-Setup can delete it, without making rootCA-key.pem world-readable.
				if [[ $OSTYPE != "windows" ]]; then
					sudo chown -R "$(id -u):$(id -g)" "$DIR_NGINX"/certs-root/
				fi

				if [[ $OSTYPE == "linux" ]]; then
					docker_nghost_setup
				fi
				ECHO_SUCCESS "Container started"
			fi
		else
			ECHO_ERROR "Docker compose file for nginx-proxy not here"
			echo "Make sure file is not deleted"
			if [ "$(git status | grep nginx/docker-compose.yml)" ]; then
				ECHO_WARN_RED "File has been deleted"
				git checkout -- nginx/docker-compose.yml
				ECHO_SUCCESS "File has been restored"
				if [ ! "$(docker network ls | grep dockerwp)" ]; then
					docker network create dockerwp
					docker_nginx_start
				else
					docker_nginx_start
					if [[ "${NGINX_EXISTS:-0}" -eq 1 ]]; then
						ECHO_SUCCESS "Container started"
					else
						ECHO_ERROR "Problem starting container"
					fi
				fi
			else
				ECHO_ERROR "Recheck why docker-compose is not in folder"
			fi
		fi
	fi
}

# `up` keeps using an image that is already on this computer, so security fixes published
# under the same tag (nginx-proxy:1.11) would never arrive. mkcert is built on this computer.
# Offline, the images on this computer are used.
docker_nginx_pull() {
	ECHO_YELLOW "Checking for newer Nginx and Dozzle images..."
	docker_compose_runner "pull --quiet nginx dozzle" "$DIR_NGINX" ||
		ECHO_WARN_YELLOW "Could not check for newer images. Using the ones on this computer."
}

docker_nginx_start() {
	if [[ "${NGINX_EXISTS:-0}" -eq 0 ]]; then
		docker_nginx_env
		docker_nginx_pull
		# Bring the proxy up first so an mkcert or Web UI image build cannot block Nginx.
		docker_compose_runner "up -d nginx dozzle" "$DIR_NGINX"
		docker_compose_runner "up -d mkcert" "$DIR_NGINX" ||
			ECHO_WARN_RED "mkcert did not start, so new sites get no HTTPS certificate. Run Nginx proxy → Rebuild when you are online."
		docker_nginx_container
		docker_nginx_ensure_webui || true

		if [[ $OSTYPE == "linux" ]]; then
			docker_nghost_start
		fi
		ECHO_SUCCESS "Nginx started"
	else
		ECHO_ATTENTION "Nginx already setup and running"
		docker_nginx_ensure_webui || true
	fi
}

docker_nginx_stop() {
	if [[ "${NGINX_EXISTS:-0}" -eq 1 ]]; then
		docker_compose_runner "down" "$DIR_NGINX"

		if [[ $OSTYPE == "linux" ]]; then
			docker_nghost_stop
		fi
		ECHO_SUCCESS "Nginx container stopped"
	else
		ECHO_ERROR "Nginx container not running"
	fi
}

# Hosts (VIRTUAL_HOST) of the current site's running containers, one per line.
# Site containers are named <DOMAIN_NAME> or <DOMAIN_NAME>-<service>.
docker_nginx_site_hosts() {
	local name="${DOMAIN_NAME:-}" container
	[[ -n "$name" ]] || return 0

	docker ps --format '{{.Names}}' 2>/dev/null | while IFS= read -r container; do
		[[ "$container" == "$name" || "$container" == "$name-"* ]] || continue
		docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$container" 2>/dev/null | sed -n 's/^VIRTUAL_HOST=//p'
	done | tr ',' '\n' | tr -d ' \r' | grep -E '^[A-Za-z0-9][A-Za-z0-9.-]*$' | sort -u
}

# mkcert makes a certificate for a new host a few seconds after its container starts,
# but does not tell nginx-proxy, which only rebuilds its config when containers change. Reloading before the certificate exists
# leaves the host without HTTPS until the next reload, so wait for it first.
# Instant when every certificate is there. NGINX_CERT_WAIT: seconds, default 60.
docker_nginx_wait_certs() {
	local timeout="${1:-${NGINX_CERT_WAIT:-60}}" hosts host missing waited=0 said=0

	grep -qx 'nginx-mkcert' < <(docker ps --format '{{.Names}}' 2>/dev/null) || return 0
	hosts=$(docker_nginx_site_hosts)
	[[ -n "$hosts" ]] || return 0

	while true; do
		missing=""
		while IFS= read -r host; do
			docker exec nginx-proxy test -s "/etc/nginx/certs/${host}.crt" 2>/dev/null || missing+="${missing:+, }${host}"
		done <<<"$hosts"
		[[ -z "$missing" ]] && return 0

		if ((waited >= timeout)); then
			ECHO_WARN_YELLOW "No HTTPS certificate yet for ${missing}. Restart Nginx once it is made (Nginx → Restart)."
			return 0
		fi
		if ((!said)); then
			ECHO_TEXT "Waiting for the HTTPS certificate of ${missing}..."
			said=1
		fi
		sleep 2
		waited=$((waited + 2))
	done
}

# After a restart nginx-proxy needs a moment to write its config. Wait (up to 20s) until
# the config uses the certificate of each site host that has one, so the site answers
# on HTTPS when this returns.
docker_nginx_wait_ready() {
	local hosts host waited=0 pending

	hosts=$(docker_nginx_site_hosts)
	[[ -n "$hosts" ]] || return 0

	while ((waited < 20)); do
		pending=0
		while IFS= read -r host; do
			docker exec nginx-proxy test -s "/etc/nginx/certs/${host}.crt" 2>/dev/null || continue
			docker exec nginx-proxy grep -qF "/etc/nginx/certs/${host}.crt" /etc/nginx/conf.d/default.conf 2>/dev/null || pending=1
		done <<<"$hosts"
		((pending)) || return 0
		sleep 1
		waited=$((waited + 1))
	done
}

docker_nginx_restart() {
	if [[ ! -d "${DIR_NGINX:-}" ]]; then
		ECHO_WARN_YELLOW "Nginx compose directory not found: ${DIR_NGINX:-}"
		return 0
	fi

	if [[ "${NGINX_EXISTS:-0}" -eq 1 ]]; then
		docker_nginx_wait_certs
		docker_compose_runner "restart nginx" "$DIR_NGINX" || return 0
		docker_nginx_wait_ready

		if [[ $OSTYPE == "linux" ]]; then
			docker_nghost_restart
		fi

		ECHO_SUCCESS "Nginx restarted"

	else
		ECHO_ERROR "Nginx container not running"
	fi
}

docker_nginx_rebuild() {
	docker_nginx_env
	docker_nginx_pull
	docker_compose_runner "up -d --force-recreate --no-deps --build nginx mkcert dozzle" "$DIR_NGINX"
	docker_nginx_ensure_webui || true

	if [[ $OSTYPE == "linux" ]]; then
		docker_nghost_rebuild
	fi
}

docker_nginx_container() {
	if grep -qE '(^)nginx-proxy($)' < <(docker ps --format '{{.Names}}'); then
		NGINX_EXISTS=1
	else
		NGINX_EXISTS=0
	fi
}

docker_nginx_resetup() {
	if [[ "${NGINX_EXISTS:-0}" -eq 1 ]]; then
		docker_nginx_stop

		[ "$(docker volume ls | grep ssl-certs)" ] && docker volume rm "ssl-certs" && ECHO_YELLOW "Deleting Volume ssl-certs" || echo "Volume ssl-certs not found"

		rm -rf "$DIR_NGINX/certs-root"

		docker_nginx_container
		docker_nginx_setup
	else
		ECHO_ERROR "Nginx container not running"
	fi
}

docker_nginx_env() {
	if [[ ! -f "$DIR_SYSTEM/.env" && -f "$DIR_SYSTEM/.env.example" ]]; then
		EMPTY_LINE
		ECHO_YELLOW "creating NGINX .env file..."
		cp -Rf "$DIR_SYSTEM/.env.example" "$DIR_SYSTEM/.env"
	fi

	docker_nginx_set_env_key "${FILE_ENV:-$DIR_SYSTEM/.env}" "ENV_DIR" "${ENV_DIR:-}"
	docker_nginx_set_env_key "$DIR_NGINX/.env" "ENV_DIR" "${ENV_DIR:-}"
	docker_nginx_set_env_key "$DIR_NGINX/.env" "DOCKER_ENV_DIR" "${ENV_DIR:-}"
	docker_nginx_hosts_mount
	docker_nginx_timezone
	webui_sync_auth_env || true
}

# A zone name such as Europe/Kyiv, America/New_York or UTC. Nothing else is passed on.
is_timezone_name() {
	[[ "${1:-}" =~ ^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+){0,2}$ ]]
}

# The host's time zone name, or nothing when it cannot be found.
# Order: $TZ, the /etc/localtime link (macOS, most Linux), /etc/timezone, timedatectl.
# HOST_LOCALTIME_FILE and HOST_TIMEZONE_FILE exist for tests.
host_timezone() {
	local localtime="${HOST_LOCALTIME_FILE:-/etc/localtime}"
	local zonefile="${HOST_TIMEZONE_FILE:-/etc/timezone}"
	local zone="" target

	if is_timezone_name "${TZ:-}"; then
		zone="$TZ"
	elif target=$(readlink "$localtime" 2>/dev/null) && [[ "$target" == *zoneinfo/* ]]; then
		zone="${target##*zoneinfo/}"
	elif [[ -r "$zonefile" ]]; then
		zone=$(head -n 1 "$zonefile" | tr -d '[:space:]')
	elif command -v timedatectl >/dev/null 2>&1; then
		zone=$(timedatectl show -p Timezone --value 2>/dev/null || true)
	fi

	is_timezone_name "$zone" && printf '%s' "$zone"
}

# The Web UI runs scripts in its container, which is on UTC. Give it the host's zone,
# so backup names and log times match the terminal. Unknown zone: it stays on UTC.
docker_nginx_timezone() {
	local zone
	zone=$(host_timezone || true)
	[[ -n "$zone" ]] || return 0
	docker_nginx_set_env_key "$DIR_NGINX/.env" "WEBUI_TZ" "$zone"
}

# OrbStack's /etc/hosts mount is the Linux VM file. Point the Web UI at macOS /etc/hosts.
# On Windows, the browser reads the Windows hosts file.
docker_nginx_hosts_mount() {
	local context
	context=$(docker context show 2>/dev/null || true)
	if [[ "$context" == "orbstack" ]]; then
		docker_nginx_set_env_key "$DIR_NGINX/.env" "WEBUI_HOSTS_FILE" "/mnt/mac/private/etc/hosts"
	elif is_windows_computer; then
		docker_nginx_set_env_key "$DIR_NGINX/.env" "WEBUI_HOSTS_FILE" "$(windows_hosts_path)"
	fi
}

docker_nginx_set_env_key() {
	local file="${1:-}"
	local key="${2:-}"
	local value="${3:-}"

	[[ -n "$file" && -n "$key" ]] || return 0
	mkdir -p "$(dirname "$file")"
	touch "$file"

	if grep -qE "^${key}=" "$file"; then
		sed_inplace "s|^${key}=.*|${key}=${value}|" "$file"
	else
		printf '%s=%s\n' "$key" "$value" >>"$file"
	fi
}

docker_nginx_ensure_webui() {
	if [[ ! -f "${DIR_NGINX}/docker-compose.yml" ]]; then
		return 0
	fi

	if ! grep -qE '^[[:space:]]*webui:' "$DIR_NGINX/docker-compose.yml"; then
		return 0
	fi

	if [[ -z "${ENV_DIR:-}" ]]; then
		ECHO_WARN_YELLOW "ENV_DIR is not set; skipping Web UI"
		return 1
	fi

	webui_sync_auth_env || true

	if grep -qE "^${WEBUI_CONTAINER:-nginx-webui}$" < <(docker ps --format '{{.Names}}' 2>/dev/null); then
		ECHO_INFO "Web UI already running at http://${WEBUI_HOST:-127.0.0.1}:${WEBUI_PORT:-7777}"
		return 0
	fi

	ECHO_YELLOW "Starting Web UI with Nginx"
	docker_compose_runner "up -d webui" "$DIR_NGINX" || {
		ECHO_WARN_YELLOW "Web UI did not start (${WEBUI_CONTAINER:-nginx-webui})"
		return 1
	}

	sleep 0.4
	if grep -qE "^${WEBUI_CONTAINER:-nginx-webui}$" < <(docker ps --format '{{.Names}}' 2>/dev/null); then
		ECHO_SUCCESS "Web UI running at http://${WEBUI_HOST:-127.0.0.1}:${WEBUI_PORT:-7777}"
		return 0
	fi

	ECHO_WARN_YELLOW "Web UI container is not running"
	return 1
}
