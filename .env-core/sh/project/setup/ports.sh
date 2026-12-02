#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Every host port a site can publish, as offsets from its base PORT (see get_all_ports):
# PORT, PORT_FRONT, ELASTIC_PORT, KIBANA_PORT, LOGSTASH_PORT, MAIL_PORT.
SITE_PORT_OFFSETS=(0 1700 5900 2300 6300 4700)
# Base ports are tried from 3310 up to this one.
SITE_PORT_LAST=3999

# Host ports published by running containers, one per line (a range 8000-8002 gives each port).
# Covers containers that are not docker-env sites, such as a project started by hand.
docker_published_ports() {
	docker ps --format '{{.Ports}}' 2>/dev/null |
		tr ',' '\n' |
		sed -nE 's/.*:([0-9]+)(-([0-9]+))?->.*/\1 \3/p' |
		while read -r first last; do
			if [[ -n "$last" ]]; then
				seq "$first" "$last"
			else
				printf '%s\n' "$first"
			fi
		done
}

# True when something listens on the port on this machine. From the Web UI the scripts
# run in a container, where this only sees the container itself; docker_published_ports
# still covers containers there.
host_port_listening() {
	(exec 3<>"/dev/tcp/127.0.0.1/${1:-0}") 2>/dev/null
}

# True when a base port and all the ports derived from it are free.
site_ports_free() {
	local base="$1"
	local used="${2:-}"
	local offset port

	for offset in "${SITE_PORT_OFFSETS[@]}"; do
		port=$((base + offset))
		if grep -qx "$port" <<<"$used" || host_port_listening "$port"; then
			return 1
		fi
	done
}

get_unique_port() {
	local used

	# Asked once: the same container list serves every candidate.
	used=$(docker_published_ports | sort -u)

	# First site port. 3309 was only the header row of the old instances.log.
	PORT=3310
	while ((PORT <= SITE_PORT_LAST)); do
		# Free in the site records, and not in use by a container or another program.
		if ! instances_port_taken "$PORT" && site_ports_free "$PORT" "$used"; then
			return 0
		fi
		((PORT++))
	done

	ECHO_ERROR "No free port between 3310 and ${SITE_PORT_LAST}. Stop unused containers, or remove sites you no longer need."
	return 1
}

get_all_ports() {
	get_unique_port || return 1

	# [ count port from 5510 ]
	PORT_FRONT=$(($PORT + 1700))

	# [ count port from 9210 ]
	ELASTIC_PORT=$(($PORT + 5900))

	# [ count port from 5610 ]
	KIBANA_PORT=$(($PORT + 2300))

	# [ count port from 9610 ]
	LOGSTASH_PORT=$(($PORT + 6300))

	# [ count port from 8010 ]
	MAIL_PORT=$(($PORT + 4700))
}
