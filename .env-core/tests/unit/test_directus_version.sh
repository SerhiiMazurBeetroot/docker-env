#!/bin/bash

unit_source "project/setup/versions/catalog.sh"
unit_source "project/setup/versions/directus.sh"

# No network in unit tests: the GitHub fallback is replaced by a fixed answer.
DIRECTUS_FETCH_ANSWER=""
version_catalog_fetch_directus() {
	[[ -n "$DIRECTUS_FETCH_ANSWER" ]] && printf '%s\n' "$DIRECTUS_FETCH_ANSWER"
}

export VERSION_CATALOG_FILE="$UNIT_TMP/catalog_directus.json"
cat >"$VERSION_CATALOG_FILE" <<'JSON'
{
  "updated": "2026-01-01",
  "directus": ["12.7.0", "11.17.4"]
}
JSON

assert_eq "12.7.0
11.17.4" "$(version_catalog_list directus)" "catalog list keeps catalog order"
assert_eq "" "$(version_catalog_list ruby)" "unknown family lists nothing"

DIRECTUS_VERSION=""
get_directus_version "default"
assert_eq "12.7.0" "$DIRECTUS_VERSION" "default is the newest catalog release"

DIRECTUS_VERSION="11.17.4"
get_directus_version "default"
assert_eq "11.17.4" "$DIRECTUS_VERSION" "a preset is kept"

# No catalog yet (first run, refresh failed): newest per major from GitHub.
rm -f "$VERSION_CATALOG_FILE"
DIRECTUS_FETCH_ANSWER="12.6.1
11.17.4"
DIRECTUS_VERSION=""
get_directus_version "default"
assert_eq "12.6.1" "$DIRECTUS_VERSION" "without a catalog the GitHub list is used"

# Neither answers: an error, not an old hard-coded release.
DIRECTUS_FETCH_ANSWER=""
DIRECTUS_VERSION=""
assert_false "no catalog and no GitHub fails" get_directus_version "default"
assert_eq "" "$DIRECTUS_VERSION" "no version is made up"

unset VERSION_CATALOG_FILE DIRECTUS_VERSION DIRECTUS_FETCH_ANSWER
unset -f version_catalog_fetch_directus
