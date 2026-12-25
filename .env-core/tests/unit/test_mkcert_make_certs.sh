#!/bin/bash

# The certificate script of the nginx-mkcert image, with mkcert stubbed.

mc_dir="$UNIT_TMP/mkcert"
mkdir -p "$mc_dir/bin" "$mc_dir/certs"
cat >"$mc_dir/bin/mkcert" <<'STUB'
#!/bin/bash
[[ "$*" != *broken.local* ]] || exit 1
echo "cert $5 $6" >"$2"
echo "key" >"$4"
echo "MKCERT ${*:5}"
STUB
chmod +x "$mc_dir/bin/mkcert"

mc_run() {
	printf '%s\n' "$@" >"$mc_dir/hosts"
	PATH="$mc_dir/bin:$PATH" bash "$ENV_DIR/.env-core/mkcert/app/make-certs.sh" "$mc_dir/hosts" "$mc_dir/certs"
}

assert_eq "MKCERT blog.local
MKCERT shop.local www.shop.local" "$(mc_run "" "blog.local" "shop.local, www.shop.local,")" "one certificate per line"
assert_eq "cert shop.local www.shop.local" "$(cat "$mc_dir/certs/shop.local.crt")" "<host>.crt leads to the certificate"
assert_eq "key" "$(cat "$mc_dir/certs/shop.local.key")" "<host>.key leads to the key"
assert_eq "" "$(mc_run "blog.local")" "an existing certificate is kept"
assert_eq "" "$(mc_run "../evil" "a/b")" "a value that is not a host name is skipped"
assert_contains "$(mc_run "broken.local" "next.local")" "MKCERT next.local" "a failed host does not stop the others"
assert_false "a failed host gets no certificate" test -e "$mc_dir/certs/broken.local.crt"

unset -f mc_run
unset mc_dir
