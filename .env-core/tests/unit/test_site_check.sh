#!/bin/bash

# SC2329: the fetch stub is called by the code under test.
# shellcheck disable=SC2329

unit_source "project/docker/docker_site_check.sh"

# --- what a status means -------------------------------------------------------

assert_eq "ok" "$(site_check_verdict 200)" "200 is up"
assert_eq "ok" "$(site_check_verdict 302)" "a redirect is up (Directus → /admin)"
assert_eq "ok" "$(site_check_verdict 401)" "401 is an app that runs (Elasticsearch with security)"
assert_eq "ok" "$(site_check_verdict 404)" "404 is an app that runs (an API without /)"
assert_eq "error" "$(site_check_verdict 500)" "500 is a server error"
assert_eq "wait" "$(site_check_verdict 502)" "502 from the proxy: the app is not up yet"
assert_eq "wait" "$(site_check_verdict 503)" "503 from the proxy: the app is not up yet"
assert_eq "wait" "$(site_check_verdict 000)" "no answer: not up yet"
assert_eq "wait" "$(site_check_verdict "")" "nothing at all: not up yet"

# --- where the request goes ------------------------------------------------------

SITE_CHECK_CONNECT="proxy.test:8443"
assert_eq "proxy.test:8443" "$(site_check_target)" "an explicit target wins"
unset SITE_CHECK_CONNECT
if [[ -e /.dockerenv ]]; then
	assert_eq "nginx-proxy:443" "$(site_check_target)" "in a container: nginx-proxy on the Docker network"
else
	assert_eq "127.0.0.1:443" "$(site_check_target)" "on the machine: the proxy's published port"
fi

# --- the title of an error page --------------------------------------------------

page="$UNIT_TMP/site_check_page.html"
cat >"$page" <<'HTML'
<!DOCTYPE html>
<html><head>
<TITLE>
  Base table or view not found: 1146 Table &#039;db.sessions&#039; doesn&#039;t exist &amp; more
</TITLE></head><body>Internal Server Error</body></html>
HTML
assert_eq "Base table or view not found: 1146 Table 'db.sessions' doesn't exist & more" \
	"$(site_check_page_title "$page")" "the title is on one line, entities decoded"

printf '<p>no title here</p>' >"$page"
assert_eq "" "$(site_check_page_title "$page")" "a page without a title gives nothing"

printf '<title>%s</title>' "$(printf 'x%.0s' $(seq 1 300))" >"$page"
assert_eq "200" "$(site_check_page_title "$page" | wc -c | tr -d ' ')" "a long title is cut to 200 characters"

assert_eq "" "$(site_check_page_title "$UNIT_TMP/missing.html")" "no page gives nothing"

# --- the check, with the request stubbed ------------------------------------------

# Each request takes the next status from $SITE_CHECK_ANSWERS (the last one repeats).
# The answers live in a file: site_check calls the fetch in a subshell.
SITE_CHECK_ANSWERS="$UNIT_TMP/site_check_answers"
SITE_CHECK_CALLS="$UNIT_TMP/site_check_calls"
site_check_answers() {
	printf '%s\n' "$@" >"$SITE_CHECK_ANSWERS"
	: >"$SITE_CHECK_CALLS"
}
site_check_fetch() {
	local code
	code=$(head -n 1 "$SITE_CHECK_ANSWERS")
	if [[ $(wc -l <"$SITE_CHECK_ANSWERS") -gt 1 ]]; then
		tail -n +2 "$SITE_CHECK_ANSWERS" >"$SITE_CHECK_ANSWERS.next"
		mv "$SITE_CHECK_ANSWERS.next" "$SITE_CHECK_ANSWERS"
	fi
	printf '%s\n' "$1" >>"$SITE_CHECK_CALLS"
	if [[ "$code" == 5* ]]; then
		printf '<title>Database Error</title>' >"$2"
	else
		printf '<title>Welcome</title>' >"$2"
	fi
	printf '%s' "$code"
}

site_check_tmp_count() {
	find "${TMPDIR:-/tmp}" -maxdepth 1 -name "docker-env-site-check.*" 2>/dev/null | wc -l | tr -d " "
}
site_check_tmp_before=$(site_check_tmp_count)

SITE_CHECK_INTERVAL=0
SITE_CHECK_ATTEMPTS=6
SITE_CHECK_ERROR_ATTEMPTS=3

site_check_answers 200
out=$(site_check dev.app.local 2>&1)
assert_eq "0" "$?" "a site that answers passes"
assert_contains "$out" "https://dev.app.local/ answers (HTTP 200)" "the answer is shown"
assert_eq "https://dev.app.local/" "$(cat "$SITE_CHECK_CALLS")" "one request to the site address"

site_check_answers 000 503 502 200
site_check dev.app.local >/dev/null 2>&1
assert_eq "0" "$?" "a site that starts slowly passes once it answers"
assert_eq "4" "$(wc -l <"$SITE_CHECK_CALLS" | tr -d ' ')" "it is asked until it answers"

site_check_answers 500 200
site_check dev.app.local >/dev/null 2>&1
assert_eq "0" "$?" "one error while the app starts is waited out"

site_check_answers 500
out=$(site_check dev.app.local 2>&1)
assert_eq "1" "$?" "a site that keeps answering with an error fails"
assert_contains "$out" "answers with an error (HTTP 500: Database Error)" "the error and the page title are shown"
assert_eq "3" "$(wc -l <"$SITE_CHECK_CALLS" | tr -d ' ')" "it fails after the error attempts, not after all of them"

site_check_answers 500 500 503 500 500 200
site_check dev.app.local >/dev/null 2>&1
assert_eq "0" "$?" "errors must be in a row to fail"

site_check_answers 503
out=$(site_check dev.app.local 2>&1)
assert_eq "0" "$?" "a site that is not up yet is a warning, not a failure"
assert_contains "$out" "does not answer yet (last: HTTP 503)" "the warning says so"
assert_eq "6" "$(wc -l <"$SITE_CHECK_CALLS" | tr -d ' ')" "it is asked until the attempts run out"

site_check_answers 200
DOMAIN_FULL=""
site_check "" >/dev/null 2>&1
assert_eq "0" "$?" "no host: nothing to check"
assert_eq "" "$(cat "$SITE_CHECK_CALLS")" "no host: no request"

assert_eq "$site_check_tmp_before" "$(site_check_tmp_count)" "no page file is left behind"

unset -f site_check_fetch site_check_answers site_check_tmp_count
unset SITE_CHECK_INTERVAL SITE_CHECK_ATTEMPTS SITE_CHECK_ERROR_ATTEMPTS SITE_CHECK_ANSWERS SITE_CHECK_CALLS page out site_check_tmp_before
unit_source "project/docker/docker_site_check.sh"
