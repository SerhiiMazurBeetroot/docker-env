#!/bin/bash

# Helpers → Links: the terminal side of data/links.json (webui/lib/links.js).

unit_source "menus/env_helpers_links.sh"

hl_saved_file="${FILE_LINKS:-}"
FILE_LINKS="$UNIT_TMP/links/links.json"

assert_eq "http://localhost:8096" "$(links_clean_url " localhost:8096 ")" "a scheme is added"
assert_eq "https://x.dev/app" "$(links_clean_url "https://x.dev/app")" "https stays"
assert_eq "" "$(links_clean_url "javascript:alert(1)")" "not a web address"
assert_eq "" "$(links_clean_url "http://user:pw@host")" "no credentials"
assert_eq "" "$(links_rows)" "no file, no links"

if command -v jq >/dev/null 2>&1; then
	links_add "localhost:8096" "Jellyfin" "Media" >/dev/null
	links_add "http://localhost:8055" "" "" >/dev/null
	links_add "http://other" "Jellyfin" "" >/dev/null
	assert_false "a bad address is refused" links_add "ftp://x" >/dev/null 2>&1
	assert_eq "3" "$(links_rows | wc -l | tr -d ' ')" "three links"
	assert_eq "$(printf '0\tJellyfin\thttp://localhost:8096\tMedia')" "$(links_rows | sed -n 1p)" "pinned, name, url, group"
	assert_eq "localhost:8055" "$(links_rows | sed -n 2p | cut -f2)" "no name: the host"
	assert_eq "jellyfin" "$(jq -r '.links[0].id' "$FILE_LINKS")" "id from the name"
	assert_true "a second Jellyfin gets its own id" test "$(jq -r '.links[2].id' "$FILE_LINKS")" != "jellyfin"

	jq '.opens = {"jellyfin": {"count": 2, "at": "2026-12-01T00:00:00Z"}} | .favorites = ["site:blog", "link:jellyfin"]' "$FILE_LINKS" >"$FILE_LINKS.t" && mv "$FILE_LINKS.t" "$FILE_LINKS"
	assert_eq "1" "$(links_rows | sed -n 1p | cut -f1)" "a favorite is marked"
	links_remove 1
	assert_eq '["site:blog"]' "$(jq -c '.favorites' "$FILE_LINKS")" "its star goes with it, a site's stays"
	assert_eq "localhost:8055" "$(links_rows | sed -n 1p | cut -f2)" "the first one is gone"
	assert_eq "null" "$(jq -c '.opens.jellyfin' "$FILE_LINKS")" "its count goes with it"
	assert_false "no link at that place" links_remove 9
else
	echo "  (jq not installed: add/remove not tested)"
fi

FILE_LINKS="$hl_saved_file"
