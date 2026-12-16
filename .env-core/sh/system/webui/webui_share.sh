#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Share link (Web UI site page → Share, terminal site menu → More → Share link):
#   share start  <domain>   a temporary public https://<random>.trycloudflare.com address
#   share stop   <domain>
#   share status <domain>   JSON
#
# A Cloudflare quick tunnel: no account, no sign-in. It runs as one container,
# <domain>-share, on the sites' Docker network, and connects to the site's web container
# straight (the one whose VIRTUAL_HOST is the site's address), not through nginx-proxy.
# Anyone with the link can open the site while it runs. It stops with Stop sharing, and
# when the site stops or is deleted.
#
# Off until turned on in Settings → Share links (data/share.json {"enabled": true}): it sends
# the site's traffic through a third party.
#
# WordPress keeps its own address in its links, so a WordPress or Bedrock site gets a small
# must-use plugin while it is shared: requests that come in through the public address
# use that address. It is removed again when sharing stops.

SHARE_IMAGE="${SHARE_CLOUDFLARED_IMAGE:-cloudflare/cloudflared:2026.11.2}"
SHARE_NETWORK="${SHARE_NETWORK:-dockerwp}"
SHARE_WAIT="${SHARE_WAIT:-45}"
SHARE_URL_RE='https://[a-z0-9-]+\.trycloudflare\.com'
SHARE_PLUGIN_FILE="docker-env-share.php"

share_settings_file() {
	printf '%s/share.json' "$DIR_DATA"
}

share_state_file() {
	printf '%s/shares/%s.json' "$DIR_DATA" "$1"
}

share_container() {
	printf '%s-share' "$1"
}

share_enabled() {
	[[ "$(jq -r '.enabled == true' "$(share_settings_file)" 2>/dev/null)" == "true" ]]
}

# The site's web container and port: the container on the sites' network whose
# VIRTUAL_HOST is the site's address, and its VIRTUAL_PORT (or its one exposed port, or 80).
# Prints "name port".
share_upstream() {
	local domain="$1" full="$2" name env host port
	while IFS= read -r name; do
		[[ "$name" == "$domain" || "$name" == "$domain"-* ]] || continue
		[[ "$name" == "$(share_container "$domain")" ]] && continue
		env=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$name" 2>/dev/null) || continue
		host=$(sed -n 's/^VIRTUAL_HOST=//p' <<<"$env" | head -n 1)
		[[ ",${host// /}," == *",${full},"* ]] || continue
		port=$(sed -n 's/^VIRTUAL_PORT=//p' <<<"$env" | head -n 1)
		if [[ -z "$port" ]]; then
			port=$(docker inspect -f '{{range $p, $_ := .Config.ExposedPorts}}{{println $p}}{{end}}' "$name" 2>/dev/null | sed -n 's|/tcp$||p' | head -n 1)
		fi
		printf '%s %s\n' "$name" "${port:-80}"
		return 0
	done < <(docker ps --filter "network=${SHARE_NETWORK}" --format '{{.Names}}' 2>/dev/null)
	return 1
}

# The public address from the tunnel's log, once Cloudflare has given one.
share_url_from_logs() {
	# No address yet is not an error: the CLI runs with errexit.
	docker logs "$1" 2>&1 | grep -oE "$SHARE_URL_RE" | head -n 1 || true
}

# Where the must-use plugin goes, for the WordPress types; empty for the others.
share_plugin_dir() {
	case "${PROJECT_TYPE:-}" in
	wordpress | projects) printf '%s/wp-content/mu-plugins' "$PROJECT_ROOT_DIR" ;;
	bedrock) [[ -d "$PROJECT_ROOT_DIR/app/web/app" ]] && printf '%s/app/web/app/mu-plugins' "$PROJECT_ROOT_DIR" ;;
	esac
	return 0
}

# The plugin for HOST (the public host) and FULL (the site's own address): pages opened
# through HOST link to HOST, including addresses saved in posts. Others are not touched.
share_plugin_php() {
	local host="$1" full="$2"
	cat <<PHP
<?php
/**
 * docker-env share link. docker-env adds this file while the site is shared and removes
 * it when sharing stops. Requests through the public address use that address in links;
 * requests to https://${full} are not changed.
 */
if ( isset( \$_SERVER['HTTP_HOST'] ) && strtolower( \$_SERVER['HTTP_HOST'] ) === '${host}' ) {
	\$_SERVER['HTTPS'] = 'on';
	\$docker_env_share = 'https://${host}';
	foreach ( array( 'option_home', 'option_siteurl', 'home_url', 'site_url', 'content_url', 'plugins_url' ) as \$docker_env_filter ) {
		add_filter( \$docker_env_filter, function ( \$value ) use ( \$docker_env_share ) {
			return preg_replace( '#^https?://${full//./\\.}#i', \$docker_env_share, (string) \$value );
		}, 99 );
	}
	ob_start( function ( \$html ) use ( \$docker_env_share ) {
		return str_ireplace(
			array( 'https://${full}', 'http://${full}', 'https:\\/\\/${full}', 'http:\\/\\/${full}' ),
			array( \$docker_env_share, \$docker_env_share, str_replace( '/', '\\/', \$docker_env_share ), str_replace( '/', '\\/', \$docker_env_share ) ),
			\$html
		);
	} );
}
PHP
}

share_plugin_install() {
	local host="$1" full="$2" dir
	dir=$(share_plugin_dir)
	[[ -n "$dir" ]] || return 0
	mkdir -p "$dir" && share_plugin_php "$host" "$full" >"$dir/$SHARE_PLUGIN_FILE"
}

share_plugin_remove() {
	local dir
	dir=$(share_plugin_dir)
	[[ -n "$dir" && -f "$dir/$SHARE_PLUGIN_FILE" ]] || return 0
	rm -f "${dir:?}/${SHARE_PLUGIN_FILE}"
	# The folder too, when the plugin was all that was in it.
	rmdir "$dir" 2>/dev/null || true
}

share_status_json() {
	local domain="$1" state running=false
	state=$(cat "$(share_state_file "$domain")" 2>/dev/null || echo '{}')
	[[ "$(docker inspect -f '{{.State.Running}}' "$(share_container "$domain")" 2>/dev/null)" == "true" ]] && running=true
	jq -nc --argjson s "$state" --argjson running "$running" --argjson enabled "$(share_enabled && echo true || echo false)" \
		'{ok: true, enabled: $enabled, active: ($running and (($s.url // "") != "")), url: ($s.url // ""), started: ($s.started // "")}'
}

share_start_selected() {
	local domain="$DOMAIN_NAME" full container upstream name port url i

	if ! share_enabled; then
		ECHO_ERROR "Share links are off. Turn them on in Settings → Share links first."
		return 1
	fi
	full=$(instances_get domain_full "$domain" 2>/dev/null || true)
	full="${full:-${DOMAIN_FULL:-}}"
	container=$(share_container "$domain")

	url=$(jq -r '.url // empty' "$(share_state_file "$domain")" 2>/dev/null || true)
	if [[ -n "$url" && "$(docker inspect -f '{{.State.Running}}' "$container" 2>/dev/null)" == "true" ]]; then
		ECHO_SUCCESS "Already shared: ${url}"
		return 0
	fi

	if ! upstream=$(share_upstream "$domain" "$full"); then
		ECHO_ERROR "Start ${domain} first: its web container is not running."
		return 1
	fi
	read -r name port <<<"$upstream"

	docker rm -f "$container" >/dev/null 2>&1 || true
	ECHO_YELLOW "Opening a Cloudflare quick tunnel to ${name}:${port}..."
	if ! docker run -d --name "$container" --network "$SHARE_NETWORK" \
		--label "docker-env.share=${domain}" --restart no \
		"$SHARE_IMAGE" tunnel --no-autoupdate --url "http://${name}:${port}" >/dev/null; then
		ECHO_ERROR "Could not start the tunnel container (${SHARE_IMAGE})."
		return 1
	fi

	url=""
	for ((i = 0; i < SHARE_WAIT; i++)); do
		url=$(share_url_from_logs "$container")
		[[ -n "$url" ]] && break
		[[ "$(docker inspect -f '{{.State.Running}}' "$container" 2>/dev/null)" == "true" ]] || break
		sleep 1
	done
	if [[ -z "$url" ]]; then
		ECHO_ERROR "Cloudflare gave no address. Check your internet connection and try again."
		docker logs --tail 5 "$container" 2>&1 | sed 's/^/  /'
		docker rm -f "$container" >/dev/null 2>&1 || true
		return 1
	fi

	mkdir -p "$DIR_DATA/shares"
	jq -n --arg url "$url" --arg started "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" --arg upstream "${name}:${port}" \
		'{url: $url, started: $started, upstream: $upstream}' >"$(share_state_file "$domain")"
	share_plugin_install "${url#https://}" "$full" || ECHO_WARN_YELLOW "Links on the shared pages may point to https://${full}."

	ECHO_SUCCESS "Shared: ${url}"
	ECHO_TEXT "Anyone with this link can open ${domain} until you stop sharing."
}

# QUIET: no message when nothing was shared (used by Stop and Delete).
share_stop_selected() {
	local quiet="${1:-}" domain="$DOMAIN_NAME" container had=0
	container=$(share_container "$domain")
	if docker inspect "$container" >/dev/null 2>&1; then
		docker rm -f "$container" >/dev/null 2>&1 || true
		had=1
	fi
	[[ -f "$(share_state_file "$domain")" ]] && had=1
	rm -f "$(share_state_file "$domain")"
	share_plugin_remove
	if ((had)); then
		ECHO_SUCCESS "Stopped sharing ${domain}"
	elif [[ "$quiet" != "quiet" ]]; then
		ECHO_YELLOW "${domain} is not shared"
	fi
}

webui_share() {
	local action="${1:-}" domain="${2:-}"
	case "$action" in
	start | stop | status) ;;
	*)
		ECHO_ERROR "Unknown share action: ${action}"
		return 1
		;;
	esac

	webui_cli_boot
	webui_select_project "$domain" || return 1
	CLI_NONINTERACTIVE=1

	case "$action" in
	start) share_start_selected ;;
	stop) share_stop_selected ;;
	status) share_status_json "$domain" ;;
	esac
}
