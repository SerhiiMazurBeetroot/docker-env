#!/bin/bash

# SC2329: the git stub is called by the code under test.
# shellcheck disable=SC2329

unit_source "project/docker/docker_create.sh"

clone_unit_root="$(mktemp -d "${TMPDIR:-/tmp}/clone-history.XXXXXX")"
clone_unit_status=0

# Stands in for "git clone --depth 1 URL DEST": a template with its own history.
git() {
	local dest="${*: -1}"
	[[ $clone_unit_status -eq 0 ]] || return "$clone_unit_status"
	mkdir -p "$dest/.git" "$dest/docker"
	printf 'ref: refs/heads/master\n' >"$dest/.git/HEAD"
	printf 'FROM php\n' >"$dest/docker/Dockerfile"
}

PROJECT_TYPE="bedrock"
PROJECT_ROOT_DIR="$clone_unit_root/site"
docker_create_clone_template
assert_eq "0" "$?" "the clone succeeds"
assert_false "the template's history is not kept" test -e "$PROJECT_ROOT_DIR/.git"
assert_true "the template's files are kept" test -f "$PROJECT_ROOT_DIR/docker/Dockerfile"

clone_unit_status=128
PROJECT_ROOT_DIR="$clone_unit_root/failed"
docker_create_clone_template
assert_eq "128" "$?" "a failed clone keeps git's exit code"

unset -f git
rm -rf "$clone_unit_root"
unset clone_unit_root clone_unit_status PROJECT_TYPE PROJECT_ROOT_DIR
