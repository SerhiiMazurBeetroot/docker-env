#!/usr/bin/env bash

# Maintainer only, once: makes the key pair PRO licenses are signed with.
#
#   .env-core/license/keygen.sh [private key file]
#
# The private key goes outside this repository (default ~/.docker-env-license/private.pem)
# and must never be committed or shared: anyone who has it can make licenses. The public key
# is written to .env-core/license/public.pem, which is committed and ships with docker-env.

set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
PRIVATE="${1:-$HOME/.docker-env-license/private.pem}"
PUBLIC="$HERE/public.pem"

[[ "$PRIVATE" == /* ]] || PRIVATE="$PWD/$PRIVATE"
case "$PRIVATE" in
"$REPO"/* | */.env-core/*)
	echo "The private key must be outside the repository ($REPO)." >&2
	exit 1
	;;
esac

if [[ -f "$PRIVATE" ]]; then
	echo "$PRIVATE exists already. Remove it first if you really want a new key: every license made with it stops working." >&2
	exit 1
fi

mkdir -p "$(dirname "$PRIVATE")"
chmod 700 "$(dirname "$PRIVATE")"
(umask 077 && openssl ecparam -name prime256v1 -genkey -noout -out "$PRIVATE")
openssl ec -in "$PRIVATE" -pubout -out "$PUBLIC" 2>/dev/null

echo "Private key: $PRIVATE  (keep it safe, back it up, never commit it)"
echo "Public key:  $PUBLIC   (commit this one)"
