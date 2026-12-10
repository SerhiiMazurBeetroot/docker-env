#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Disk sizes, for the Helpers → Disk Usage and Mac cleanup menus, snapshots, exports and
# log cleanup. Bash 3.2 compatible, BSD and GNU tools alike (du -sk and df -h are on both).

# Size of a file or folder in KB; 0 when it is missing or unreadable.
disk_size_kb() {
	local kb
	if [[ ! -e "$1" ]]; then
		printf '0'
		return 0
	fi
	kb=$(du -sk "$1" 2>/dev/null | awk '{print $1}' || true)
	printf '%s' "${kb:-0}"
}

# A byte count as people write it: "512 B", "4.0 KB", "1.5 MB", "2.3 GB".
disk_human_bytes() {
	awk -v b="${1:-0}" 'BEGIN { split("B KB MB GB TB", u, " "); i = 1; while (b >= 1024 && i < 5) { b /= 1024; i++ } printf (i == 1 ? "%d %s" : "%.1f %s"), b, u[i] }'
}

# The same, from a size in KB (what disk_size_kb gives).
disk_human_kb() {
	disk_human_bytes "$((${1:-0} * 1024))"
}

# "120Gi free of 460Gi" for the disk that holds PATH (default: home).
disk_free_space() {
	df -h "${1:-$HOME}" 2>/dev/null | awk 'NR==2 {print $4 " free of " $2}' || true
}

# Build output folders under ROOT that can be regenerated (node_modules, .next, .pio,
# build, target …), NUL separated. Each counts only next to the file that makes it
# (package.json, platformio.ini, CMakeLists.txt, Cargo.toml …), so a folder that merely
# shares the name is left alone.
disk_find_build_artifacts() {
	local root="$1" path parent name
	find "$root" -xdev -type d \( \
		-name node_modules -o -name .pio -o -name build -o -name Debug \
		-o -name Release -o -name .next -o -name .nuxt -o -name target \
		-o -name .gradle -o -name __pycache__ \
		\) -prune -print0 2>/dev/null | while IFS= read -r -d '' path; do
		parent=$(dirname "$path")
		name=$(basename "$path")
		case "$name" in
		node_modules | .next | .nuxt) [[ -f "$parent/package.json" ]] || continue ;;
		.pio) [[ -f "$parent/platformio.ini" ]] || continue ;;
		build) [[ -f "$parent/CMakeLists.txt" || -f "$parent/sdkconfig" || -f "$parent/Makefile" || -f "$parent/build.gradle" ]] || continue ;;
		Debug | Release) [[ -f "$parent/.cproject" ]] || continue ;;
		target) [[ -f "$parent/Cargo.toml" || -f "$parent/pom.xml" ]] || continue ;;
		.gradle) [[ -f "$parent/build.gradle" || -f "$parent/settings.gradle" ]] || continue ;;
		esac
		printf '%s\0' "$path"
	done || true
}
