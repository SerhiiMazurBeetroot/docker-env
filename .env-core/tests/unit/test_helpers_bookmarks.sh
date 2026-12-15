#!/bin/bash

# Helpers → Bookmarks: the terminal side of data/bookmarks.json (webui/lib/bookmarks.js).

unit_source "menus/env_helpers_bookmarks.sh"

hl_saved_file="${FILE_BOOKMARKS:-}"
FILE_BOOKMARKS="$UNIT_TMP/bookmarks/bookmarks.json"

assert_eq "http://localhost:8096" "$(bookmarks_clean_url " localhost:8096 ")" "a scheme is added"
assert_eq "https://x.dev/app" "$(bookmarks_clean_url "https://x.dev/app")" "https stays"
assert_eq "" "$(bookmarks_clean_url "javascript:alert(1)")" "not a web address"
assert_eq "" "$(bookmarks_clean_url "http://user:pw@host")" "no credentials"
assert_eq "" "$(bookmarks_rows)" "no file, no bookmarks"

if command -v jq >/dev/null 2>&1; then
	bookmarks_add "localhost:8096" "Jellyfin" "Media" >/dev/null
	bookmarks_add "http://localhost:8055" "" "" >/dev/null
	bookmarks_add "http://other" "Jellyfin" "" >/dev/null
	assert_false "a bad address is refused" bookmarks_add "ftp://x" >/dev/null 2>&1
	assert_eq "3" "$(bookmarks_rows | wc -l | tr -d ' ')" "three bookmarks"
	assert_eq "$(printf '0\tJellyfin\thttp://localhost:8096\tMedia')" "$(bookmarks_rows | sed -n 1p)" "pinned, name, url, group"
	assert_eq "localhost:8055" "$(bookmarks_rows | sed -n 2p | cut -f2)" "no name: the host"
	assert_eq "jellyfin" "$(jq -r '.bookmarks[0].id' "$FILE_BOOKMARKS")" "id from the name"
	assert_true "a second Jellyfin gets its own id" test "$(jq -r '.bookmarks[2].id' "$FILE_BOOKMARKS")" != "jellyfin"

	jq '.opens = {"jellyfin": {"count": 2, "at": "2026-12-01T00:00:00Z"}} | .favorites = ["site:blog", "bookmark:jellyfin"]' "$FILE_BOOKMARKS" >"$FILE_BOOKMARKS.t" && mv "$FILE_BOOKMARKS.t" "$FILE_BOOKMARKS"
	assert_eq "1" "$(bookmarks_rows | sed -n 1p | cut -f1)" "a favorite is marked"
	bookmarks_remove 1
	assert_eq '["site:blog"]' "$(jq -c '.favorites' "$FILE_BOOKMARKS")" "its star goes with it, a site's stays"
	assert_eq "localhost:8055" "$(bookmarks_rows | sed -n 1p | cut -f2)" "the first one is gone"
	assert_eq "null" "$(jq -c '.opens.jellyfin' "$FILE_BOOKMARKS")" "its count goes with it"
	assert_false "no bookmark at that place" bookmarks_remove 9
else
	echo "  (jq not installed: add/remove not tested)"
fi

FILE_BOOKMARKS="$hl_saved_file"
