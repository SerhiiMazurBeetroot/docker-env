#!/bin/bash

# The cards' "last used" time: data/last-used/<domain>, touched when compose starts or
# stops a site.

unit_source "project/docker/docker_helpers.sh"

lu_saved_data="$DIR_DATA"
DIR_DATA="$UNIT_TMP/last-used-data"
lu_dir="$UNIT_TMP/last-used-compose"
mkdir -p "$lu_dir"

site_mark_used "blog"
assert_true "marking makes the file" test -f "$DIR_DATA/last-used/blog"
printf 'estimate' >"$DIR_DATA/last-used/blog"
site_mark_used "blog"
assert_eq "0" "$(wc -c <"$DIR_DATA/last-used/blog" | tr -d ' ')" "a real use clears the estimate mark"
site_mark_used "../escape"
assert_false "a name with a slash is ignored" test -e "$DIR_DATA/escape"
assert_false "no file for the bad name" test -e "$DIR_DATA/last-used/../escape"
DOMAIN_NAME="" site_mark_used
assert_eq "blog" "$(ls "$DIR_DATA/last-used")" "no name, no file"

# compose: up/down/restart mark the site, other commands (ps, config) do not; the
# command's own exit code is kept.
lu_compose_rc=0
lu_saved_compose="${DOCKER_COMPOSE_CMD:-}"
DOCKER_COMPOSE_CMD="lu_fake_compose"
lu_fake_compose() { return "$lu_compose_rc"; }
DOMAIN_NAME="shop"
docker_compose_runner "ps" "$lu_dir"
assert_false "ps does not count as use" test -e "$DIR_DATA/last-used/shop"
docker_compose_runner "up -d" "$lu_dir"
assert_true "up counts as use" test -f "$DIR_DATA/last-used/shop"
rm -f "$DIR_DATA/last-used/shop"
lu_compose_rc=3
lu_rc=0
docker_compose_runner "down" "$lu_dir" || lu_rc=$?
assert_eq "3" "$lu_rc" "compose's exit code is returned"
assert_true "down counts as use" test -f "$DIR_DATA/last-used/shop"

unset -f lu_fake_compose
DOCKER_COMPOSE_CMD="$lu_saved_compose"
unset DOMAIN_NAME
DIR_DATA="$lu_saved_data"
