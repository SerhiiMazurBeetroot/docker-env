#!/bin/bash

unit_source "project/tools/xdebug/xdebug.sh"

xd_dir="$UNIT_TMP/xdebug"
mkdir -p "$xd_dir"

# --- Site types ---
assert_true "WordPress has Xdebug" xdebug_supported_type wordpress
assert_true "Laravel has Xdebug" xdebug_supported_type laravel
assert_true "WordPress + Next.js has Xdebug" xdebug_supported_type wordpress_nextjs
assert_false "Next.js has no Xdebug" xdebug_supported_type nextjs
assert_false "Directus has no Xdebug" xdebug_supported_type directus
assert_false "an empty type has no Xdebug" xdebug_supported_type ""

# --- XDEBUG_MODE in .env ---
env_file="$xd_dir/.env"
printf "DOMAIN_NAME='blog'\nPHP_VERSION='8.4'\n" >"$env_file"
assert_eq "off" "$(xdebug_mode_saved "$env_file")" "no line reads as off"
xdebug_env_set "$env_file" debug
assert_eq "debug" "$(xdebug_mode_saved "$env_file")" "line added"
assert_eq "1" "$(grep -c '^XDEBUG_MODE=' "$env_file")" "added once"
xdebug_env_set "$env_file" off
assert_eq "off" "$(xdebug_mode_saved "$env_file")" "line replaced"
assert_eq "1" "$(grep -c '^XDEBUG_MODE=' "$env_file")" "still one line"
assert_eq "PHP_VERSION='8.4'" "$(grep '^PHP_VERSION' "$env_file")" "other lines kept"
printf "XDEBUG_MODE='debug,develop'\r\n" >"$env_file"
assert_eq "debug,develop" "$(xdebug_mode_saved "$env_file")" "quotes and a CR are stripped"
printf "XDEBUG_MODE=\n" >"$env_file"
assert_eq "off" "$(xdebug_mode_saved "$env_file")" "an empty value reads as off"
assert_eq "off" "$(xdebug_mode_saved "$xd_dir/missing.env")" "a missing file reads as off"

# --- The Dockerfile block ---
dockerfile="$xd_dir/Dockerfile"
printf 'ARG PHP_VERSION=8.3\n\nFROM php:${PHP_VERSION}-apache\n\nRUN echo app\nWORKDIR /var/www/html\n' >"$dockerfile"
cp "$dockerfile" "$xd_dir/Dockerfile.orig"
assert_false "no block yet" xdebug_dockerfile_has_block "$dockerfile"
assert_true "block added" xdebug_dockerfile_add "$dockerfile"
assert_true "block found" xdebug_dockerfile_has_block "$dockerfile"
xdebug_dockerfile_add "$dockerfile"
assert_eq "1" "$(grep -c 'xdebug (begin)' "$dockerfile")" "adding twice keeps one block"
assert_eq "5" "$(grep -n 'xdebug (begin)' "$dockerfile" | cut -d: -f1)" "block goes right after FROM (and a blank line)"
assert_true "the continuation backslashes survive" grep -q 'pecl install xdebug; \\$' "$dockerfile"
assert_true "block installs Xdebug 3.1.6 for PHP 7" grep -q 'xdebug-3.1.6' "$dockerfile"
assert_true "block loads it switched off" grep -q "'xdebug.mode=off'" "$dockerfile"
xdebug_dockerfile_remove "$dockerfile"
assert_true "removing gives back the original file" cmp -s "$dockerfile" "$xd_dir/Dockerfile.orig"

# Multi-stage: the block goes into the last stage, the one that is kept.
printf 'FROM composer:2 AS vendor\nRUN echo deps\nFROM php:8.3-fpm\nCOPY --from=vendor /app /app\n' >"$dockerfile"
xdebug_dockerfile_add "$dockerfile"
assert_eq "5" "$(grep -n 'xdebug (begin)' "$dockerfile" | cut -d: -f1)" "multi-stage: after the last FROM"

# A Dockerfile without FROM is left alone.
printf 'RUN echo nothing\n' >"$dockerfile"
assert_false "no FROM: refused" xdebug_dockerfile_add "$dockerfile"
assert_false "no FROM: unchanged" xdebug_dockerfile_has_block "$dockerfile"

# Windows line endings (some templates have them): FROM is still found.
printf 'FROM php:8.3-apache\r\nRUN echo app\r\n' >"$dockerfile"
assert_true "CRLF: block added" xdebug_dockerfile_add "$dockerfile"
assert_eq "3" "$(grep -n 'xdebug (begin)' "$dockerfile" | cut -d: -f1)" "CRLF: after FROM"

# --- The app service and IDE mappings from the compose config ---
compose_json='{"services":{
	"blog-wordpress":{"container_name":"blog-wordpress","build":{"context":"/sites/blog/wp-docker","dockerfile":"Dockerfile"},
		"volumes":[{"type":"bind","source":"/sites/blog/wp-content","target":"/var/www/html/wp-content"},
			{"type":"bind","source":"/sites/blog/wp-docker/php.conf.ini","target":"/usr/local/etc/php/conf.d/conf.ini"}]},
	"blog-mysql":{"container_name":"blog-mysql","image":"mariadb:10.11"}}}'
DOCKER_CONTAINER_APP="blog-wordpress"
assert_eq "blog-wordpress	/sites/blog/wp-docker/Dockerfile" "$(xdebug_app_build "$compose_json")" "service and Dockerfile path"
assert_eq '[{"container":"/var/www/html/wp-content","local":"/sites/blog/wp-content"}]' "$(xdebug_path_mappings "$compose_json")" "only the /var/www mounts are mapped"
DOCKER_CONTAINER_APP="blog-mysql"
assert_eq "blog-mysql	" "$(xdebug_app_build "$compose_json")" "a ready-made image has no Dockerfile"
compose_abs='{"services":{"a":{"container_name":"a","build":{"context":"/x","dockerfile":"/y/Dockerfile.app"}}}}'
DOCKER_CONTAINER_APP="a"
assert_eq "a	/y/Dockerfile.app" "$(xdebug_app_build "$compose_abs")" "an absolute dockerfile is used as it is"

unset DOCKER_CONTAINER_APP compose_json compose_abs env_file dockerfile xd_dir
