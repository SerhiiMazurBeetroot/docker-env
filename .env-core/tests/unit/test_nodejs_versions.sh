#!/bin/bash

unit_source "project/setup/versions/nodejs.sh"

# docker-node lists 27 before Docker Hub has it; 23 is published but older than the top three.
NODE_TEST_HUB_TAGS="26-bookworm-slim 24-bookworm-slim 23-bookworm-slim 22-bookworm-slim"
NODE_TEST_HUB_DOWN=0
curl() {
	local url="${*: -1}"
	case "$url" in
	*docker-node*)
		printf '{\n  "22": {\n  },\n  "27": {\n  },\n  "24": {\n  },\n  "26": {\n  },\n  "23": {\n  }\n}\n'
		;;
	*hub.docker.com*)
		if [[ "$NODE_TEST_HUB_DOWN" == "1" ]]; then
			printf '000'
			return 7
		fi
		if [[ " $NODE_TEST_HUB_TAGS " == *" ${url##*/} "* ]]; then printf '200'; else printf '404'; fi
		;;
	esac
}

assert_eq "$(printf '%s\n' 27 26 24 23 22)" "$(node_docker_majors)" "docker-node majors, newest first"
assert_true "published image" node_image_published 26
assert_false "unpublished image" node_image_published 27
assert_eq "$(printf '%s\n' 26 24 23)" "$(node_published_majors 3)" "skips a major without an image"
assert_eq "26" "$(node_published_majors 1)" "count limits the list"

NODE_VERSION=""
get_nodejs_version default
assert_eq "24" "$NODE_VERSION" "default is the second published major"
assert_eq "26" "$NODE_LATEST_VERSION" "latest is the newest published major"

NODE_TEST_HUB_DOWN=1
node_image_published 26
assert_eq "2" "$?" "no answer from Docker Hub"
assert_false "no list without Docker Hub" node_published_majors 3
NODE_VERSION=""
get_nodejs_version default
assert_eq "26" "$NODE_VERSION" "falls back to the plain list without Docker Hub"

unset -f curl
unset NODE_TEST_HUB_TAGS NODE_TEST_HUB_DOWN NODE_VERSION NODE_VERSIONS NODE_LATEST_VERSION
