#!/bin/bash

# SC2329: the docker stub is called by the code under test.
# shellcheck disable=SC2329

unit_source "system/nginx/nginx_docker.sh"

# Fake Docker: running containers with their VIRTUAL_HOST, and certificate files
# that exist, or appear after a number of checks.
CERTS_DIR="$UNIT_TMP/nginx-certs"
mkdir -p "$CERTS_DIR"
CERT_CHECKS=0
docker() {
	case "$1" in
	ps) printf '%s\n' nginx-proxy nginx-mkcert blog-wordpress blog-phpmyadmin blogger-wordpress other-db ;;
	inspect)
		case "${*: -1}" in
		blog-wordpress) printf 'PATH=/usr/bin\nVIRTUAL_HOST=dev.blog.local\n' ;;
		blog-phpmyadmin) printf 'VIRTUAL_HOST=dev.blog.local.phpmyadmin, ${WP_DOMAIN}\n' ;;
		blogger-wordpress) printf 'VIRTUAL_HOST=dev.blogger.local\n' ;;
		esac
		;;
	exec)
		# docker exec nginx-proxy test -s /etc/nginx/certs/<host>.crt
		CERT_CHECKS=$((CERT_CHECKS + 1))
		[[ -f "$CERTS_DIR/$(basename "${*: -1}")" ]]
		;;
	esac
}
sleep() { touch "$CERTS_DIR/dev.blog.local.crt" "$CERTS_DIR/dev.blog.local.phpmyadmin.crt"; }

DOMAIN_NAME=blog
assert_eq "dev.blog.local dev.blog.local.phpmyadmin" "$(docker_nginx_site_hosts | tr '\n' ' ' | sed 's/ $//')" \
	"hosts of this site only, broken values skipped"

out=$(docker_nginx_wait_certs 10 2>&1)
assert_true "waits until the certificates exist" test -f "$CERTS_DIR/dev.blog.local.crt"
assert_true "says what it waits for" grep -q "Waiting for the HTTPS certificate of dev.blog.local, dev.blog.local.phpmyadmin" <<<"$out"

CERT_CHECKS=0
out=$(docker_nginx_wait_certs 10 2>&1)
assert_eq "" "$out" "instant and quiet when every certificate is there"

sleep() { :; }
DOMAIN_NAME=blogger
out=$(docker_nginx_wait_certs 4 2>&1)
assert_true "gives up with a hint after the timeout" grep -q "No HTTPS certificate yet for dev.blogger.local" <<<"$out"

# Ready: the proxy config uses each certificate that exists.
CONF="$UNIT_TMP/nginx-default.conf"
: >"$CONF"
docker() {
	case "$1" in
	ps) printf '%s\n' nginx-proxy nginx-mkcert blog-wordpress ;;
	inspect) printf 'VIRTUAL_HOST=dev.blog.local\n' ;;
	exec)
		shift 2
		case "$1" in
		test) [[ -f "$CERTS_DIR/$(basename "${*: -1}")" ]] ;;
		grep) grep -qF "$3" "$CONF" ;;
		esac
		;;
	esac
}
sleep() { printf 'ssl_certificate /etc/nginx/certs/dev.blog.local.crt;\n' >"$CONF"; }
DOMAIN_NAME=blog
assert_true "ready check returns" docker_nginx_wait_ready
assert_true "waited until the config used the certificate" grep -q "dev.blog.local.crt" "$CONF"

DOMAIN_NAME=""
assert_eq "" "$(docker_nginx_site_hosts)" "no site, no hosts"

unset -f docker sleep
unset DOMAIN_NAME CERTS_DIR CERT_CHECKS CONF
