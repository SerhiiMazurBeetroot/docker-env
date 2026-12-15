#!/usr/bin/env bash

# Maintainer only: makes a signed PRO license file for one customer.
#
#   .env-core/license/issue.sh --email you@example.com [--plan pro] [--expires 2027-12-31|never]
#                              [--features '*' | --features snapshots-cloud,share-domains]
#                              [--key ~/.docker-env-license/private.pem] [--out license.json]
#
# The customer saves the file in Settings → License (Web UI) or System → License (terminal).

set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
KEY="$HOME/.docker-env-license/private.pem"
EMAIL=""
PLAN="pro"
EXPIRES=""
FEATURES="*"
OUT=""

while [[ $# -gt 0 ]]; do
	case "$1" in
	--email) EMAIL="${2:-}" ;;
	--plan) PLAN="${2:-}" ;;
	--expires) EXPIRES="${2:-}" ;;
	--features) FEATURES="${2:-}" ;;
	--key) KEY="${2:-}" ;;
	--out) OUT="${2:-}" ;;
	*)
		echo "Unknown option: $1" >&2
		exit 1
		;;
	esac
	shift 2
done

fail() {
	echo "$1" >&2
	exit 1
}

[[ "$EMAIL" =~ ^[^[:space:]\"\\@]+@[^[:space:]\"\\@]+$ ]] || fail "--email: an email address"
[[ "$PLAN" =~ ^[a-z0-9_-]+$ ]] || fail "--plan: letters, digits, - and _"
if [[ -z "$EXPIRES" ]]; then
	# A year from today.
	EXPIRES=$(date -u -v+1y +%F 2>/dev/null || date -u -d '+1 year' +%F)
fi
if [[ "$EXPIRES" == "never" ]]; then
	EXPIRES_JSON="null"
else
	[[ "$EXPIRES" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || fail "--expires: YYYY-MM-DD or never"
	EXPIRES_JSON="\"$EXPIRES\""
fi
[[ "$FEATURES" =~ ^(\*|[a-z0-9][a-z0-9_-]*(,[a-z0-9][a-z0-9_-]*)*)$ ]] || fail "--features: * or ids separated by commas"
[[ -f "$KEY" ]] || fail "No private key at $KEY (make one with keygen.sh)"

ID="lic_$(openssl rand -hex 8)"
ISSUED=$(date -u +%F)
FEATURES_JSON="[\"${FEATURES//,/\",\"}\"]"
PAYLOAD="{\"v\":1,\"id\":\"$ID\",\"email\":\"$EMAIL\",\"plan\":\"$PLAN\",\"issued\":\"$ISSUED\",\"expires\":$EXPIRES_JSON,\"features\":$FEATURES_JSON}"

DIR=$(mktemp -d)
trap 'rm -rf "$DIR"' EXIT
printf '%s' "$PAYLOAD" >"$DIR/payload"
openssl dgst -sha256 -sign "$KEY" -out "$DIR/signature" "$DIR/payload"

if [[ -f "$HERE/public.pem" ]] && ! openssl dgst -sha256 -verify "$HERE/public.pem" -signature "$DIR/signature" "$DIR/payload" >/dev/null 2>&1; then
	fail "The key does not match .env-core/license/public.pem: this license would not be accepted"
fi

OUT="${OUT:-docker-env-license-${EMAIL%%@*}-$ID.json}"
printf '{\n  "payload": "%s",\n  "signature": "%s"\n}\n' \
	"$(openssl base64 -A -in "$DIR/payload")" \
	"$(openssl base64 -A -in "$DIR/signature")" >"$OUT"

echo "$OUT"
echo "  $PAYLOAD"
