#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# PRO license: .env-core/data/license.json, checked offline.
#
#   { "payload": "<base64 of the license JSON>", "signature": "<base64 ECDSA P-256 / SHA-256>" }
#
# The license JSON is flat: {"v":1,"id":"lic_…","email":"…","plan":"pro","issued":"YYYY-MM-DD",
# "expires":"YYYY-MM-DD" or null,"features":["*"]}. The signature is over the payload's exact
# bytes, made with the maintainer's private key (.env-core/license/issue.sh); only the public
# key, .env-core/license/public.pem, ships with docker-env. The Web UI checks the same file
# the same way (webui/lib/license.js).
#
# license_status prints one of:
#   none          no license file
#   unconfigured  this copy has no public key yet, so no license can be checked
#   invalid       not a license, or the signature does not match
#   unverifiable  neither openssl nor node is here to check the signature
#   expired       a good license past its expiry date
#   active        a good license

license_file() {
	printf '%s' "${FILE_LICENSE:-${DIR_DATA:-$ENV_DIR/.env-core/data}/license.json}"
}

license_public_key_file() {
	printf '%s' "${LICENSE_PUBLIC_KEY:-$ENV_DIR/.env-core/license/public.pem}"
}

license_public_key_ready() {
	local key
	key=$(license_public_key_file)
	[[ -f "$key" ]] && grep -q 'BEGIN PUBLIC KEY' "$key"
}

# The value of a string field in one-level JSON ("" when missing or null).
_license_json_string() {
	local json="$1" key="$2"
	tr -d '\n' <<<"$json" | sed -n "s/.*\"$key\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p"
}

# The license file's payload or signature field, still base64.
_license_file_field() {
	local file
	file=$(license_file)
	[[ -f "$file" ]] || return 1
	_license_json_string "$(cat "$file")" "$1"
}

# Reads base64 on stdin, writes the bytes to stdout.
_license_base64_decode() {
	if command -v openssl >/dev/null 2>&1; then
		openssl base64 -d -A 2>/dev/null
	elif command -v node >/dev/null 2>&1; then
		node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(Buffer.from(s.trim(),"base64")))'
	else
		base64 -d 2>/dev/null
	fi
}

# The license JSON (decoded payload), or nothing.
license_payload() {
	local payload
	payload=$(_license_file_field payload) || return 1
	[[ -n "$payload" ]] || return 1
	printf '%s' "$payload" | _license_base64_decode
}

# One string field of the license: email, plan, issued, expires, id.
license_field() {
	_license_json_string "$(license_payload 2>/dev/null)" "$1"
}

# 0: the signature matches the payload. 1: it does not. 2: nothing here can check it.
_license_signature_ok() {
	local payload signature dir result=1
	payload=$(_license_file_field payload) || return 1
	signature=$(_license_file_field signature) || return 1
	[[ -n "$payload" && -n "$signature" ]] || return 1

	dir=$(mktemp -d "${TMPDIR:-/tmp}/docker-env-license.XXXXXX") || return 2
	if command -v openssl >/dev/null 2>&1; then
		printf '%s' "$payload" | openssl base64 -d -A >"$dir/payload" 2>/dev/null
		printf '%s' "$signature" | openssl base64 -d -A >"$dir/signature" 2>/dev/null
		if openssl dgst -sha256 -verify "$(license_public_key_file)" -signature "$dir/signature" "$dir/payload" >/dev/null 2>&1; then
			result=0
		fi
	elif command -v node >/dev/null 2>&1; then
		# The Web UI image has node but no openssl command.
		if node -e '
			const fs = require("fs"), crypto = require("crypto");
			const [payload, signature, keyFile] = process.argv.slice(1);
			const ok = crypto.verify("sha256", Buffer.from(payload, "base64"), fs.readFileSync(keyFile, "utf8"), Buffer.from(signature, "base64"));
			process.exit(ok ? 0 : 1);
		' "$payload" "$signature" "$(license_public_key_file)" 2>/dev/null; then
			result=0
		fi
	else
		result=2
	fi
	rm -rf "$dir"
	return "$result"
}

license_status() {
	local file payload expires today
	file=$(license_file)

	if [[ ! -f "$file" ]]; then
		printf 'none'
		return 0
	fi
	if ! license_public_key_ready; then
		printf 'unconfigured'
		return 0
	fi

	_license_signature_ok
	case $? in
	0) ;;
	2)
		printf 'unverifiable'
		return 0
		;;
	*)
		printf 'invalid'
		return 0
		;;
	esac

	payload=$(license_payload 2>/dev/null)
	if [[ -z "$(_license_json_string "$payload" id)" ]]; then
		printf 'invalid'
		return 0
	fi

	expires=$(_license_json_string "$payload" expires)
	today=$(date -u +%F)
	if [[ -n "$expires" && "$today" > "$expires" ]]; then
		printf 'expired'
		return 0
	fi
	printf 'active'
}

license_active() {
	[[ "$(license_status)" == "active" ]]
}

# license_has_feature <id>: an active license that lists <id> or "*".
license_has_feature() {
	local id="${1:-}" features
	[[ "$id" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || return 1
	license_active || return 1
	features=$(license_payload 2>/dev/null | tr -d '\n' | sed -n 's/.*"features"[[:space:]]*:[[:space:]]*\[\([^]]*\)\].*/\1/p')
	grep -Eq "\"(\\*|$id)\"" <<<"$features"
}

# Developer mode needs an active license that lists "dev" by name: "*" does not count, so a
# customer's PRO license never turns it on. The answer is kept for this shell (checking the
# signature starts openssl); adding or removing a license forgets it.
license_allows_dev() {
	local features
	if [[ -z "${ENV_DEV_LICENSE:-}" ]]; then
		ENV_DEV_LICENSE=0
		if license_active; then
			features=$(license_payload 2>/dev/null | tr -d '\n' | sed -n 's/.*"features"[[:space:]]*:[[:space:]]*\[\([^]]*\)\].*/\1/p')
			[[ "$features" == *'"dev"'* ]] && ENV_DEV_LICENSE=1
		fi
	fi
	[[ "$ENV_DEV_LICENSE" == "1" ]]
}

# One line for menus: "PRO · until 2027-12-12", "free", "expired 2026-01-01" …
license_summary() {
	local status expires
	status=$(license_status)
	case "$status" in
	active)
		expires=$(license_field expires)
		if [[ -n "$expires" ]]; then
			printf 'PRO · until %s' "$expires"
		else
			printf 'PRO'
		fi
		;;
	expired) printf 'expired %s' "$(license_field expires)" ;;
	invalid) printf 'license not valid' ;;
	unverifiable) printf 'license not checked (needs openssl)' ;;
	unconfigured) printf 'licenses not set up in this copy' ;;
	*) printf 'free' ;;
	esac
}

# license_install <file>: checks the file and, when it is a good license, saves it as
# data/license.json (readable by you only). Prints why it was refused.
license_install() {
	local source="${1:-}" target status
	target=$(license_file)

	if [[ -z "$source" || ! -f "$source" ]]; then
		ECHO_ERROR "No such file: $source"
		return 1
	fi
	if ! license_public_key_ready; then
		ECHO_ERROR "This copy of docker-env has no license key set up, so it can not check licenses"
		return 1
	fi

	status=$(FILE_LICENSE="$source" license_status)
	case "$status" in
	active) ;;
	expired)
		ECHO_ERROR "This license expired on $(FILE_LICENSE="$source" license_field expires)"
		return 1
		;;
	unverifiable)
		ECHO_ERROR "Can not check the license: install openssl"
		return 1
		;;
	*)
		ECHO_ERROR "This is not a valid docker-env license"
		return 1
		;;
	esac

	mkdir -p "$(dirname "$target")"
	(umask 077 && cp "$source" "$target.tmp.$$") && mv "$target.tmp.$$" "$target"
	unset ENV_DEV_LICENSE
}

license_remove() {
	rm -f "$(license_file)"
	unset ENV_DEV_LICENSE
}
