#!/bin/bash

unit_source "project/docker/docker_images.sh"

img_dir="$UNIT_TMP/images"
mkdir -p "$img_dir"

# Dockerfile base images: ARG defaults, build-arg overrides, stages and scratch left out.
cat >"$img_dir/Dockerfile" <<'DOCKERFILE'
ARG PHP_VERSION=8.3
ARG WP_VERSION=6.9
ARG REGISTRY
FROM wordpress:${WP_VERSION}-php${PHP_VERSION}-apache AS base
RUN true
FROM --platform=linux/amd64 node:${NODE_VERSION:-22}-alpine AS assets
FROM base
FROM scratch
FROM ${REGISTRY}/private:1
DOCKERFILE
assert_eq "$(printf '%s\n' wordpress:6.9-php8.3-apache node:22-alpine)" \
	"$(docker_dockerfile_bases "$img_dir/Dockerfile")" "Dockerfile defaults"
assert_eq "$(printf '%s\n' wordpress:7.1.5-php8.5-apache node:22-alpine)" \
	"$(docker_dockerfile_bases "$img_dir/Dockerfile" WP_VERSION=7.1.5 PHP_VERSION=8.5)" "build args win over defaults"
assert_eq "" "$(docker_dockerfile_bases "$img_dir/missing")" "missing Dockerfile"

# Docker Hub references.
docker_hub_ref node:27-alpine
assert_eq "library/node 27-alpine" "$DOCKER_HUB_REPO $DOCKER_HUB_TAG" "official image"
docker_hub_ref mailhog/mailhog
assert_eq "mailhog/mailhog latest" "$DOCKER_HUB_REPO $DOCKER_HUB_TAG" "user image, default tag"
docker_hub_ref docker.io/library/php:8.5-apache
assert_eq "library/php 8.5-apache" "$DOCKER_HUB_REPO $DOCKER_HUB_TAG" "docker.io prefix"
assert_false "other registry" docker_hub_ref ghcr.io/org/app:1
assert_false "registry with port" docker_hub_ref localhost:5000/app:1
assert_false "pinned by digest" docker_hub_ref "node@sha256:abc"

# CPU types. Apple Silicon runs amd64 images through emulation.
assert_true "same CPU" docker_arch_usable amd64 "$(printf '%s\n' amd64 arm64)"
assert_true "amd64 image on arm64" docker_arch_usable arm64 amd64
assert_false "arm64-only image on amd64" docker_arch_usable amd64 arm64
assert_false "no Linux build" docker_arch_usable arm64 none
assert_true "builds unknown" docker_arch_usable arm64 ""

# docker_image_check with Docker and Docker Hub stubbed.
IMG_LOCAL=""
docker() {
	case "$1 $2" in
	"image inspect") [[ " $IMG_LOCAL " == *" $3 "* ]] ;;
	"manifest inspect")
		case "$3" in
		ghcr.io/org/missing:1) echo "manifest unknown" >&2; return 1 ;;
		ghcr.io/org/offline:1) echo "dial tcp: lookup ghcr.io: no such host" >&2; return 1 ;;
		ghcr.io/org/windows:1) printf '{"manifests":[{"platform":{"os":"windows","architecture":"amd64"}}]}' ;;
		*) printf '{"manifests":[{"platform":{"os":"linux","architecture":"arm64"}}]}' ;;
		esac
		;;
	esac
}
curl() {
	local url="${*: -1}"
	case "$url" in
	*/library/node/tags/27-alpine) printf '{"message":"not found"}\n404' ;;
	*/library/node/tags/26-alpine) printf '{"images":[{"os":"linux","architecture":"amd64"},{"os":"linux","architecture":"arm64"}]}\n200' ;;
	*/library/php/tags/x86-only) printf '{"images":[{"os":"linux","architecture":"amd64"}]}\n200' ;;
	*/library/arm/tags/only) printf '{"images":[{"os":"linux","architecture":"arm64"}]}\n200' ;;
	*/library/limited/tags/1) printf '{}\n429' ;;
	*) return 6 ;;
	esac
}

img_rc() {
	local rc=0
	docker_image_check "$@" || rc=$?
	printf '%s' "$rc"
}
assert_eq "0" "$(img_rc node:26-alpine arm64)" "published on Docker Hub"
assert_eq "1" "$(img_rc node:27-alpine arm64)" "not published on Docker Hub"
assert_eq "0" "$(img_rc php:x86-only arm64)" "amd64-only image on Apple Silicon"
assert_eq "3" "$(img_rc arm:only amd64)" "arm64-only image on an Intel machine"
assert_eq "2" "$(img_rc limited:1 arm64)" "Docker Hub rate limit is not a failure"
IMG_LOCAL="node:27-alpine"
assert_eq "0" "$(img_rc node:27-alpine arm64)" "image already on this machine"
IMG_LOCAL=""
assert_eq "1" "$(img_rc ghcr.io/org/missing:1 arm64)" "missing on another registry"
assert_eq "2" "$(img_rc ghcr.io/org/offline:1 arm64)" "offline is not a failure"
assert_eq "3" "$(img_rc ghcr.io/org/windows:1 arm64)" "Windows-only image"
assert_eq "0" "$(img_rc ghcr.io/org/app:1 arm64)" "found on another registry"

# docker_images_require stops on a missing image and only warns when offline.
docker_compose_images() { printf '%s\n' node:26-alpine node:27-alpine ghcr.io/org/offline:1; }
docker_host_arch() { printf 'arm64'; }
out=$(docker_images_require "$img_dir" 2>&1)
assert_eq "1" "$(docker_images_require "$img_dir" >/dev/null 2>&1; printf '%s' $?)" "missing image fails the check"
assert_true "names the missing image" grep -q "node:27-alpine is not published. Pick another Node.js version." <<<"$out"
assert_true "warns when it can not check" grep -q "Could not check image ghcr.io/org/offline:1" <<<"$out"
docker_compose_images() { printf '%s\n' node:26-alpine ghcr.io/org/offline:1; }
assert_true "offline image alone does not fail" docker_images_require "$img_dir"
docker_compose_images() { return 1; }
assert_true "no compose config: nothing to check" docker_images_require "$img_dir"

unset -f docker curl img_rc docker_compose_images docker_host_arch
unset IMG_LOCAL img_dir out DOCKER_HUB_REPO DOCKER_HUB_TAG
unit_source "project/docker/docker_images.sh"
