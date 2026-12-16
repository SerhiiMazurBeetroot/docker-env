#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Empties each Nginx log over max_kb (default 1000, about 1 MB). The healthcheck clears only
# big logs; Clear logs (terminal Nginx menu, Web UI System) passes 0 to empty them all.
clear_nginx_logs() {
	local max_size="${1:-1000}"
	local filename file_size

	if [ -d "$DIR_NGINX/logs" ]; then
		for filename in "$DIR_NGINX/logs"/*; do
			[ -f "$filename" ] || continue
			# Check the size of each file
			file_size=$(disk_size_kb "$filename")

			if [ "$file_size" -gt "$max_size" ] || { [ "$max_size" -eq 0 ] && [ -s "$filename" ]; }; then
				echo -n >"$filename"
				ECHO_TEXT "File $filename cleared."
			fi
		done
	fi

}
