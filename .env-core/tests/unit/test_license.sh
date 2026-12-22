#!/bin/bash

# PRO license (core/license.sh) and the PRO plugin hook (core/pro.sh), with a throwaway key.

unit_source "core/core_loader.sh"
unit_source "core/core_system_check.sh"
unit_source "core/license.sh"
unit_source "core/wip_features.sh"
unit_source "core/pro.sh"

lic_saved_mode="${ENV_MODE-}"
lic_saved_key="${LICENSE_PUBLIC_KEY-}" lic_saved_file="${FILE_LICENSE-}" lic_saved_pro="${ENV_PRO_DIR-}"
lic_dir="$UNIT_TMP/license"
mkdir -p "$lic_dir"
export LICENSE_PUBLIC_KEY="$lic_dir/public.pem"
export FILE_LICENSE="$lic_dir/license.json"
export ENV_PRO_DIR="$lic_dir/pro"
unset ENV_PRO_LOADED

# lic_make <file> <expires|null> <features json> [private key]: a license signed with the test key.
lic_make() {
	local out="$1" expires="$2" features="$3" key="${4:-$lic_dir/private.pem}"
	printf '{"v":1,"id":"lic_test","email":"a@example.com","plan":"pro","issued":"2026-01-01","expires":%s,"features":%s}' "$expires" "$features" >"$lic_dir/payload"
	openssl dgst -sha256 -sign "$key" -out "$lic_dir/signature" "$lic_dir/payload"
	printf '{\n  "payload": "%s",\n  "signature": "%s"\n}\n' \
		"$(openssl base64 -A -in "$lic_dir/payload")" "$(openssl base64 -A -in "$lic_dir/signature")" >"$out"
}

if command -v openssl >/dev/null 2>&1; then
	openssl ecparam -name prime256v1 -genkey -noout -out "$lic_dir/private.pem" 2>/dev/null
	openssl ecparam -name prime256v1 -genkey -noout -out "$lic_dir/other.pem" 2>/dev/null

	assert_eq "none" "$(license_status)" "no file"
	lic_make "$FILE_LICENSE" '"2999-12-31"' '["*"]'
	assert_eq "unconfigured" "$(license_status)" "no public key: nothing can be checked"
	openssl ec -in "$lic_dir/private.pem" -pubout -out "$LICENSE_PUBLIC_KEY" 2>/dev/null

	assert_eq "active" "$(license_status)" "a good license"
	assert_eq "a@example.com" "$(license_field email)" "fields are read"
	assert_eq "PRO · until 2999-12-31" "$(license_summary)" "menu line"
	assert_true "every feature with *" license_has_feature cloud-backups
	assert_false "a feature id is checked" license_has_feature 'x"|.*'

	lic_make "$FILE_LICENSE" null '["snapshots-cloud","share-domains"]'
	assert_eq "active" "$(license_status)" "no expiry"
	assert_eq "" "$(license_field expires)" "null expiry reads empty"
	assert_true "a listed feature" license_has_feature share-domains
	assert_false "a feature not listed" license_has_feature teams

	lic_make "$FILE_LICENSE" '"2020-01-01"' '["*"]'
	assert_eq "expired" "$(license_status)" "past its date"
	assert_false "an expired license unlocks nothing" license_has_feature anything

	lic_make "$FILE_LICENSE" '"2999-12-31"' '["*"]' "$lic_dir/other.pem"
	assert_eq "invalid" "$(license_status)" "signed with another key"

	lic_make "$FILE_LICENSE" '"2999-12-31"' '["*"]'
	sed -i.bak 's/"payload": "e/"payload": "f/' "$FILE_LICENSE"
	assert_eq "invalid" "$(license_status)" "a changed payload"
	printf 'not json' >"$FILE_LICENSE"
	assert_eq "invalid" "$(license_status)" "not a license"

	# license_install refuses bad files and keeps the saved one.
	rm -f "$FILE_LICENSE"
	lic_make "$lic_dir/expired.json" '"2020-01-01"' '["*"]'
	assert_false "an expired file is refused" license_install "$lic_dir/expired.json" >/dev/null 2>&1
	assert_false "no file there" test -f "$FILE_LICENSE"
	lic_make "$lic_dir/good.json" '"2999-12-31"' '["*"]'
	assert_true "a good file is saved" license_install "$lic_dir/good.json" >/dev/null 2>&1
	assert_eq "active" "$(license_status)" "saved and active"
	# GNU stat first: on Linux `stat -f` is filesystem status, not a format, and succeeds.
	assert_eq "600" "$(stat -c %a "$FILE_LICENSE" 2>/dev/null || stat -f %Lp "$FILE_LICENSE")" "readable by the owner only"

	# Developer mode: ENV_MODE=development and a license that lists "dev" by name.
	lic_saved_settings="${FILE_SETTINGS-}"
	FILE_SETTINGS="$lic_dir/settings.log"
	printf 'ENV_MODE=development\n' >"$FILE_SETTINGS"
	ENV_MODE=""
	unset ENV_DEV_LICENSE
	assert_true "developer mode is asked for" env_mode_requested
	assert_false "a * license is not a developer license" license_allows_dev
	assert_eq "" "$(_env_boot_mode)" "the settings line alone turns nothing on"
	env_mode
	assert_eq "" "$ENV_MODE" "env_mode drops development without a developer license"
	lic_make "$lic_dir/dev.json" '"2999-12-31"' '["dev","*"]'
	assert_true "a developer license is saved" license_install "$lic_dir/dev.json" >/dev/null 2>&1
	assert_true "a license that lists dev" license_allows_dev
	assert_eq "development" "$(_env_boot_mode)" "settings line and developer license"
	ENV_MODE=""
	env_mode
	assert_eq "development" "$ENV_MODE" "env_mode keeps development with a developer license"
	ENV_MODE=""
	printf 'ENV_MODE=\n' >"$FILE_SETTINGS"
	assert_eq "" "$(_env_boot_mode)" "a developer license alone turns nothing on"
	lic_make "$FILE_LICENSE" '"2020-01-01"' '["dev"]'
	unset ENV_DEV_LICENSE
	assert_false "an expired developer license" license_allows_dev
	unset ENV_DEV_LICENSE
	FILE_SETTINGS="$lic_saved_settings"
	license_install "$lic_dir/good.json" >/dev/null 2>&1

	# The plugin hook: developer-only for now ("pro" in wip_features.ids).
	assert_true "pro is a WIP feature" wip_feature_registered "pro"
	ENV_MODE="production"
	assert_false "off for users" pro_enabled
	assert_eq "off" "$(pro_status)" "users get no PRO"
	ENV_MODE="development"
	assert_true "on for developers" pro_enabled
	assert_eq "none" "$(pro_status)" "no plugin"
	mkdir -p "$ENV_PRO_DIR/sh"
	printf '{\n  "name": "docker-env-pro",\n  "version": "1.2.0",\n  "api": 99\n}\n' >"$ENV_PRO_DIR/manifest.json"
	printf 'pro_menu() { echo pro; }\n' >"$ENV_PRO_DIR/sh/menu.sh"
	assert_eq "incompatible" "$(pro_status)" "another plugin API"
	printf '{"name":"docker-env-pro","version":"1.2.0","api":1}' >"$ENV_PRO_DIR/manifest.json"
	assert_eq "1.2.0" "$(pro_manifest_field version)" "manifest version"
	license_remove
	assert_eq "locked" "$(pro_status)" "no license"
	pro_load
	assert_false "a locked plugin is not loaded" pro_menu_available
	license_install "$lic_dir/good.json" >/dev/null 2>&1
	assert_eq "ready" "$(pro_status)" "licensed"
	pro_load
	assert_eq "loaded" "$(pro_status)" "loaded"
	assert_true "its menu is there" pro_menu_available
	assert_false "a plugin without Web UI commands answers none" pro_webui_dispatch hello
	pro_webui() { printf 'ran %s' "$*"; }
	assert_eq "ran hello blog" "$(pro_webui_dispatch hello blog)" "Web UI commands reach the plugin"
	unset ENV_PRO_LOADED
	ENV_MODE="production"
	pro_load
	assert_false "not loaded for users, even with a license" pro_menu_available
	assert_false "no Web UI commands without the plugin" pro_webui_dispatch hello blog

	unset -f pro_menu pro_webui
	unset ENV_PRO_LOADED ENV_DEV_LICENSE
	rm -f "$lic_dir/payload" "$lic_dir/signature" "$FILE_LICENSE.bak"
else
	echo "  (openssl not installed: license not tested)"
fi

ENV_MODE="$lic_saved_mode"
LICENSE_PUBLIC_KEY="$lic_saved_key" FILE_LICENSE="$lic_saved_file" ENV_PRO_DIR="$lic_saved_pro"
[[ -n "$LICENSE_PUBLIC_KEY" ]] || unset LICENSE_PUBLIC_KEY
[[ -n "$FILE_LICENSE" ]] || unset FILE_LICENSE
[[ -n "$ENV_PRO_DIR" ]] || unset ENV_PRO_DIR
