#!/bin/bash

# Windows: Git Bash, and WSL2 (Linux beside a Windows browser). On macOS, Linux and in the
# Web UI container nothing here changes anything.

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

is_git_bash() {
	case "$(uname -s)" in
	MINGW* | MSYS* | CYGWIN*) return 0 ;;
	esac
	return 1
}

# Containers of Docker Desktop also have a Microsoft kernel, so the kernel name is no help.
# Only a WSL shell has WSL_DISTRO_NAME.
is_wsl() {
	[[ -n "${WSL_DISTRO_NAME:-}" && ! -e /.dockerenv ]]
}

is_windows_computer() {
	is_wsl || is_git_bash
}

# The hosts file the Windows browser uses, as this shell sees it.
windows_hosts_path() {
	local root=""

	if is_wsl; then
		root=$(wslpath -u 'C:\Windows' 2>/dev/null) || root=""
		printf '%s/System32/drivers/etc/hosts' "${root:-/mnt/c/Windows}"
	else
		root=$(cygpath -u "${SYSTEMROOT:-C:\\Windows}" 2>/dev/null) || root=""
		printf '%s/System32/drivers/etc/hosts' "${root:-/c/Windows}"
	fi
}

# PowerShell that removes the lines with host NAME from the hosts file, then adds LINE (when
# given). Latin-1 keeps every byte of the other lines as it is.
_windows_hosts_script() {
	local name="$1" line="${2:-}"

	cat <<POWERSHELL
\$ErrorActionPreference = 'Stop'
\$path = Join-Path \$env:SystemRoot 'System32\\drivers\\etc\\hosts'
\$latin1 = [Text.Encoding]::GetEncoding(28591)
\$lines = @([IO.File]::ReadAllLines(\$path, \$latin1) | Where-Object {
	\$names = @((\$_ -replace '#.*', '').Trim() -split '\\s+' | Select-Object -Skip 1)
	\$names -cnotcontains '${name}'
})
if ('${line}') { \$lines += '${line}' }
[IO.File]::WriteAllLines(\$path, [string[]]\$lines, \$latin1)
POWERSHELL
}

# Runs a PowerShell script as administrator. Windows asks for permission first.
_windows_run_as_admin() {
	local encoded
	encoded=$(printf '%s' "$1" | iconv -f UTF-8 -t UTF-16LE | base64 | tr -d '\r\n') || return 1
	powershell.exe -NoProfile -NonInteractive -Command \
		"\$ErrorActionPreference = 'Stop'; Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${encoded}'" \
		</dev/null >/dev/null 2>&1
}

# windows_hosts_update NAME [LINE]: the Windows hosts file without the lines of host NAME,
# and with LINE at the end when given. Fails when the file did not change as asked, for
# example when the permission was refused.
windows_hosts_update() {
	local name="$1" line="${2:-}" file tmp

	# Both end up in a script that runs as administrator.
	[[ "$name" =~ ^[A-Za-z0-9.-]+$ && "$line" =~ ^[A-Za-z0-9.\ -]*$ ]] || return 1
	file=$(windows_hosts_path)
	[[ -f "$file" ]] || return 1

	# A terminal opened as administrator can write the file itself.
	tmp=$(mktemp) || return 1
	if _hosts_without_token "$file" "$name" >"$tmp" && { [[ -z "$line" ]] || printf '%s\r\n' "$line" >>"$tmp"; } &&
		{ cat "$tmp" >"$file"; } 2>/dev/null; then
		:
	else
		ECHO_YELLOW "Windows asks for permission to change its hosts file..."
		_windows_run_as_admin "$(_windows_hosts_script "$name" "$line")" || true
	fi
	rm -f "$tmp"

	if [[ -n "$line" ]]; then
		_hosts_has_token "$file" "$name"
	else
		! _hosts_has_token "$file" "$name"
	fi
}

# windows_hosts_site add|rem: the selected site's line in the Windows hosts file.
windows_hosts_site() {
	local action="${1:-}" file
	file=$(windows_hosts_path)

	if ! is_safe_hostname "${DOMAIN_FULL:-}"; then
		ECHO_ERROR "Refusing to edit hosts: invalid DOMAIN_FULL"
		return 1
	fi

	case "$action" in
	add)
		if _hosts_has_token "$file" "$DOMAIN_FULL"; then
			ECHO_INFO "$DOMAIN_FULL is already in the Windows hosts file"
		elif windows_hosts_update "$DOMAIN_FULL" "127.0.0.1 ${DOMAIN_FULL}${HOST_EXTRA:+ $HOST_EXTRA}"; then
			ECHO_SUCCESS "$DOMAIN_FULL was added to the Windows hosts file"
		else
			ECHO_WARN_YELLOW "Could not change the Windows hosts file."
			return 1
		fi
		;;
	rem)
		_hosts_has_token "$file" "$DOMAIN_FULL" || return 0
		if windows_hosts_update "$DOMAIN_FULL"; then
			ECHO_SUCCESS "$DOMAIN_FULL was removed from the Windows hosts file"
		else
			ECHO_WARN_YELLOW "Could not change the Windows hosts file."
			return 1
		fi
		;;
	esac
}

# Opens a web address in the computer's browser. Nothing happens when there is none.
open_url() {
	local url="$1"

	if [[ "$(uname -s)" == "Darwin" ]]; then
		open "$url" >/dev/null 2>&1 || true
	elif is_windows_computer && command -v explorer.exe >/dev/null 2>&1; then
		# explorer.exe reports a failure even when it opened the page.
		explorer.exe "$url" >/dev/null 2>&1 || true
	elif command -v xdg-open >/dev/null 2>&1; then
		xdg-open "$url" >/dev/null 2>&1 || true
	fi
}

# Git Bash rewrites every argument that looks like a Linux path before it starts a Windows
# program: /var/www/html would reach docker.exe as C:/Program Files/Git/var/www/html.
# These wrappers keep paths inside containers as they are, and turn only paths on this
# computer into Windows ones.
_windows_docker() {
	local arg
	local -a args=() run=(docker)

	# ENV_DIR is also a path inside the Web UI container, so it keeps its /c/... form.
	export MSYS2_ENV_CONV_EXCL="ENV_DIR;DOCKER_ENV_DIR"

	# Compose gets only paths on this computer (--project-directory, -f).
	if [[ "${1:-}" == "compose" ]]; then
		command docker "$@"
		return
	fi

	for arg in "$@"; do
		# docker cp: a path without "container:" in front is on this computer.
		if [[ "${1:-}" == "cp" && "$arg" == /* ]]; then
			arg=$(cygpath -m "$arg")
		fi
		args+=("$arg")
		# The Git Bash window is no Windows console, which docker -t needs. winpty gives it one.
		if [[ "$arg" == "-it" && -t 0 && -t 1 ]] && command -v winpty >/dev/null 2>&1; then
			run=(winpty docker)
		fi
	done
	MSYS_NO_PATHCONV=1 command "${run[@]}" ${args[@]+"${args[@]}"}
}

# jq.exe also ends lines with CRLF, which would stay at the end of every value read.
_windows_jq() {
	local -a args=()
	local positional=0

	while [[ $# -gt 0 ]]; do
		case "$1" in
		--arg | --argjson)
			args+=("$1" "${2:-}" "${3:-}")
			shift $(($# < 3 ? $# : 3))
			continue
			;;
		--slurpfile | --rawfile)
			args+=("$1" "${2:-}" "$(cygpath -m "${3:-}")")
			shift $(($# < 3 ? $# : 3))
			continue
			;;
		--args | --jsonargs) positional=1 ;;
		/*)
			if [[ "$positional" -eq 0 && -e "$1" ]]; then
				args+=("$(cygpath -m "$1")")
				shift
				continue
			fi
			;;
		esac
		args+=("$1")
		shift
	done
	MSYS_NO_PATHCONV=1 command jq ${args[@]+"${args[@]}"} | tr -d '\r'
	return "${PIPESTATUS[0]}"
}

# Only for programs that are installed, or the check for missing ones would find the wrapper.
if is_git_bash; then
	if command -v docker >/dev/null 2>&1; then
		docker() { _windows_docker "$@"; }
	fi
	if command -v jq >/dev/null 2>&1; then
		jq() { _windows_jq "$@"; }
	fi
fi
