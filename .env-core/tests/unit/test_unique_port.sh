#!/bin/bash

unit_source "project/setup/ports.sh"

# Stubs: recorded sites, container ports and host listeners are set per case.
port_unit_sites=""
port_unit_docker=""
port_unit_listening=""
instances_port_taken() { grep -qx "$1" <<<"$port_unit_sites"; }
docker() { [[ "$1" == "ps" ]] && printf '%s\n' "$port_unit_docker"; }
host_port_listening() { grep -qx "$1" <<<"$port_unit_listening"; }

port_unit_sites=$'3310\n3311'
get_unique_port
assert_eq "3312" "$PORT" "the first port after the recorded sites"

# The case from the report: a container that is not a site publishes 3313.
port_unit_sites=$'3310\n3311\n3312'
port_unit_docker='0.0.0.0:3313->3000/tcp, [::]:3313->3000/tcp
127.0.0.1:3332->5432/tcp'
get_unique_port
assert_eq "3314" "$PORT" "a port published by another container is skipped"

# A derived port in use (front end = base + 1700) also rules the base out:
# 3313 is taken, and 3314 is free itself but its front-end port 5014 is not.
port_unit_docker='0.0.0.0:3313->3000/tcp, 0.0.0.0:5014->80/tcp'
get_unique_port
assert_eq "3315" "$PORT" "a base whose front-end port is taken is skipped"

# A port range published by a container.
port_unit_docker='0.0.0.0:3313-3316->8000-8003/tcp'
get_unique_port
assert_eq "3317" "$PORT" "every port of a published range is skipped"

# A program on the host that is not in Docker.
port_unit_docker=""
port_unit_listening=$'3313'
get_unique_port
assert_eq "3314" "$PORT" "a port another program listens on is skipped"

port_unit_docker='0.0.0.0:3313->3000/tcp, [::]:3313->3000/tcp
127.0.0.1:3332->5432/tcp
0.0.0.0:8000-8002->8000-8002/tcp
5432/tcp'
assert_eq "3313 3332 8000 8001 8002" "$(docker_published_ports | sort -u | tr '\n' ' ' | sed 's/ $//')" "published ports are read from docker ps; unpublished ones are ignored"

# Nothing free: an error, not an endless loop.
port_unit_listening=""
port_unit_sites=$(seq 3310 "$SITE_PORT_LAST")
assert_false "no free port returns an error" get_unique_port
assert_false "get_all_ports passes the failure on" get_all_ports

unset -f instances_port_taken docker host_port_listening
unset port_unit_sites port_unit_docker port_unit_listening PORT PORT_FRONT ELASTIC_PORT KIBANA_PORT LOGSTASH_PORT MAIL_PORT
