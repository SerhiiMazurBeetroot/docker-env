#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# After a create, ask the new site's address and say what it answers, so a site that
# is up but broken (a Laravel error page, a WordPress database error) fails the create
# instead of passing as "ok".
#
# The request goes to nginx-proxy directly (curl --connect-to), so it needs neither a
# hosts entry nor a name the Web UI container can resolve: from the terminal through
# 127.0.0.1:443, from the Web UI container through nginx-proxy:443 on the dockerwp network.

# host:port that the request is sent to.
site_check_target() {
	if [[ -n "${SITE_CHECK_CONNECT:-}" ]]; then
		printf '%s' "$SITE_CHECK_CONNECT"
	elif [[ -e /.dockerenv ]]; then
		printf 'nginx-proxy:443'
	else
		printf '127.0.0.1:443'
	fi
}

# One request. Prints the HTTP status ("000" when nothing answered); the page goes to FILE.
site_check_fetch() {
	local url="$1"
	local file="$2"

	curl -k -s --max-time 10 --connect-to "::$(site_check_target)" \
		-o "$file" -w '%{http_code}' "$url" 2>/dev/null || true
}

# What a status means right after a create:
#   ok    — the site answers (below 500: 404 or 401 is an app that runs)
#   wait  — not up yet: no answer, or 502/503/504 from the proxy while the app starts
#   error — the app answers with a server error
site_check_verdict() {
	local code="${1:-000}"

	case "$code" in
	000 | 502 | 503 | 504) printf 'wait' ;;
	[1-4][0-9][0-9]) printf 'ok' ;;
	5[0-9][0-9]) printf 'error' ;;
	*) printf 'wait' ;;
	esac
}

# The page's <title>, on one line, at most 200 characters. Error pages name the
# problem there (Laravel: the exception; WordPress: "Database Error").
site_check_page_title() {
	local file="$1"
	local title

	[[ -s "$file" ]] || return 0
	title=$(tr '\r\n\t' '   ' <"$file" | grep -o -i '<title[^>]*>[^<]*' | head -n 1 | sed 's/^<[^>]*>//')
	title=$(printf '%s' "$title" | sed \
		-e 's/&quot;/"/g' -e "s/&#0*39;/'/g" -e "s/&apos;/'/g" \
		-e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&amp;/\&/g' \
		-e 's/  */ /g' -e 's/^ //' -e 's/ $//')
	printf '%s' "${title:0:200}"
}

# Ask https://HOST/ until it answers. Returns 1 only when the site answers with a
# server error for SITE_CHECK_ERROR_ATTEMPTS requests in a row (a short error while the
# app starts is waited out). A site that is still not up when the attempts run out is a
# warning, not a failure: Next.js and Directus can take a while on the first start.
site_check() {
	local host="${1:-${DOMAIN_FULL:-}}"
	local attempts="${SITE_CHECK_ATTEMPTS:-45}"
	local error_attempts="${SITE_CHECK_ERROR_ATTEMPTS:-10}"
	local interval="${SITE_CHECK_INTERVAL:-2}"
	local url="https://${host}/"
	local file code verdict title
	local i errors=0 said=0

	[[ -n "$host" ]] || return 0

	file=$(mktemp "${TMPDIR:-/tmp}/docker-env-site-check.XXXXXX") || return 0

	for ((i = 1; i <= attempts; i++)); do
		code=$(site_check_fetch "$url" "$file")
		verdict=$(site_check_verdict "$code")

		case "$verdict" in
		ok)
			rm -f "$file"
			ECHO_SUCCESS "$url answers (HTTP $code)"
			return 0
			;;
		error)
			errors=$((errors + 1))
			if ((errors >= error_attempts)); then
				title=$(site_check_page_title "$file")
				rm -f "$file"
				ECHO_ERROR "$url answers with an error (HTTP ${code}${title:+: $title})"
				return 1
			fi
			;;
		*)
			errors=0
			;;
		esac

		if ((!said)); then
			ECHO_TEXT "Checking that $url answers..."
			said=1
		fi
		if ((i < attempts)); then
			sleep "$interval"
		fi
	done

	rm -f "$file"
	ECHO_WARN_YELLOW "$url does not answer yet (last: HTTP $code). It may still be starting: open it in a minute."
	return 0
}
