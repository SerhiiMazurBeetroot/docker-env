#!/bin/bash

# Makes the missing certificates for the VIRTUAL_HOST values in the list, one value (one or
# more hosts, comma separated) per line. nginx-proxy looks for <host>.crt and <host>.key.
# Existing certificates are kept.
# make-certs.sh [list] [certificate folder]
hosts_file="${1:-/tmp/hosts}"
cd "${2:-/app/certs}" || exit 1

while IFS= read -r line; do
	IFS=', ' read -r -a names <<<"$line"
	hosts=()
	for name in ${names[@]+"${names[@]}"}; do
		# Only real host names: the first one becomes a file name.
		[[ "$name" =~ ^[*A-Za-z0-9][A-Za-z0-9.-]*$ ]] && hosts+=("$name")
	done
	[[ ${#hosts[@]} -gt 0 ]] || continue

	main="${hosts[0]}"
	if [[ ! -f "$main.crt" ]]; then
		mkdir -p "$main"
		if mkcert -cert-file "./$main/fullchain.pem" -key-file "./$main/key.pem" "${hosts[@]}"; then
			ln -sf "./$main/key.pem" "$main.key"
			ln -sf "./$main/fullchain.pem" "$main.crt"
		else
			echo "Could not make a certificate for $main."
		fi
	fi
	if [[ -f dhparam.pem && ! -f "$main.dhparam.pem" ]]; then
		ln -s ./dhparam.pem "$main.dhparam.pem"
	fi
done <"$hosts_file"
