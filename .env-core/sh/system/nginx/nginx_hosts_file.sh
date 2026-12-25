#!/bin/bash

# Add or remove a vhost ex. dev.example.local. This will modify /etc/hosts

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# A name counts only as its own token. dev.site.local.pgadmin must not hide dev.site.local.
_hosts_has_token() {
	local file="$1"
	local name="$2"

	awk -v name="$name" '
		{
			sub(/#.*/, "")
			sub(/\r$/, "")
			for (i = 2; i <= NF; i++) if ($i == name) found = 1
		}
		END { exit found ? 0 : 1 }
	' "$file"
}

_hosts_append_line() {
	local file="$1"
	local line="$2"
	local privileged="$3"

	if [[ "$privileged" -eq 1 ]]; then
		printf '%s\n' "$line" | sudo tee -a "$file" >/dev/null
		return $?
	fi

	printf '%s\n' "$line" >>"$file"
}

# Print FILE without the lines that list NAME as a host (same token match as _hosts_has_token).
# dev.blog.local must not remove the line for blog.local, and comments never count.
_hosts_without_token() {
	local file="$1"
	local name="$2"

	awk -v name="$name" '
		{
			line = $0
			sub(/#.*/, "")
			sub(/\r$/, "")
			keep = 1
			for (i = 2; i <= NF; i++) if ($i == name) keep = 0
			if (keep) print line
		}
	' "$file"
}

_hosts_remove_line() {
	local file="$1"
	local site="$2"
	local privileged="$3"
	local tmp rc=0

	tmp=$(mktemp)
	if ! _hosts_without_token "$file" "$site" >"$tmp"; then
		rm -f "$tmp"
		return 1
	fi

	# Write back in place: keeps the file's owner and mode, and leaves no .bak behind.
	if [[ "$privileged" -eq 1 ]]; then
		sudo tee "$file" <"$tmp" >/dev/null || rc=$?
	else
		cat "$tmp" >"$file" || rc=$?
	fi

	rm -f "$tmp"
	return "$rc"
}

setup_hosts_file() {
	local question="${1:-}"
	local file=""
	local privileged=0
	local IP="127.0.0.1"

	# On Windows the browser reads the Windows hosts file. WSL has a file of its own as well,
	# for commands inside it.
	if [[ ! -e /host-etc-hosts ]] && is_windows_computer; then
		if ! is_wsl; then
			windows_hosts_site "$question"
			return
		fi
		windows_hosts_site "$question" || true
	fi

	# The Web UI container mounts the computer's hosts file here. Its own /etc/hosts is not the one the browser uses.
	# test -w on that mount can be true while macOS still rejects the write, so the append result is what counts.
	if [[ -e /host-etc-hosts ]]; then
		file="/host-etc-hosts"
	else
		detect_os
		case "${OSTYPE:-}" in
		linux* | darwin*)
			file="/etc/hosts"
			# Group-writable hosts (root:staff) can be updated without sudo.
			# sudo from the Web UI has no password prompt, so that path was skipped.
			if [[ ! -w "$file" ]]; then
				privileged=1
			fi
			;;
		*)
			ECHO_ERROR "Cannot update the hosts file on this system (${OSTYPE:-unknown})."
			return 1
			;;
		esac
	fi

	ETC_HOSTS="$file"

	if ! is_safe_hostname "${DOMAIN_FULL:-}"; then
		ECHO_ERROR "Refusing to edit hosts: invalid DOMAIN_FULL"
		return 1
	fi

	if [[ $question == "add" ]]; then
		HOSTS_LINE="${IP} ${DOMAIN_FULL} ${HOST_EXTRA:-}"

		if _hosts_has_token "$ETC_HOSTS" "$DOMAIN_FULL"; then
			ECHO_WARN_RED "$DOMAIN_FULL already exists: $(grep -F -- "$DOMAIN_FULL" "$ETC_HOSTS")"
		else
			ECHO_GREEN "Adding $DOMAIN_FULL to your $ETC_HOSTS"
			EMPTY_LINE
			_hosts_append_line "$ETC_HOSTS" "$HOSTS_LINE" "$privileged" || {
				ECHO_ERROR "Failed to add $DOMAIN_FULL to $ETC_HOSTS."
				ECHO_YELLOW "The Web UI writes that file as your user, but only an administrator can change it. Add this line yourself:"
				ECHO_TEXT "$HOSTS_LINE"
				return 1
			}

			if _hosts_has_token "$ETC_HOSTS" "$DOMAIN_FULL"; then
				ECHO_SUCCESS "$DOMAIN_FULL was added succesfully \n $(grep -F -- "$DOMAIN_FULL" "$ETC_HOSTS")"
			else
				ECHO_ERROR "Failed to add $DOMAIN_FULL to $ETC_HOSTS."
				ECHO_YELLOW "The Web UI writes that file as your user, but only an administrator can change it. Add this line yourself:"
				ECHO_TEXT "$HOSTS_LINE"
				return 1
			fi
		fi
	fi

	if [[ $question == "rem" ]]; then
		if _hosts_has_token "$ETC_HOSTS" "$DOMAIN_FULL"; then
			ECHO_GREEN "$DOMAIN_FULL Found in your $ETC_HOSTS, Removing now..."
			_hosts_remove_line "$ETC_HOSTS" "$DOMAIN_FULL" "$privileged" || return 1
			EMPTY_LINE
		else
			# Nothing to remove is a normal outcome (rollback of a create that never added the line),
			# not an error: ECHO_ERROR would log a diagnostic and could become the card's reason.
			ECHO_YELLOW "$DOMAIN_FULL is not in $ETC_HOSTS, nothing to remove"
		fi
	fi

	sleep 1
}
