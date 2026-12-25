#!/bin/bash

# Creates the root CA in /app/ca when there is none, and adds it to the mounted trust
# stores (CA_STORE, Firefox, Chrome on Linux). Certificates are made even if that fails.
mkcert -install || echo "Could not add the root CA to every trust store."

# A fresh list, so docker-gen always makes missing certificates on start.
rm -f /tmp/hosts
exec docker-gen -watch -wait 3s:60s -notify "bash /app/make-certs.sh" -notify-output /app/hosts.tmpl /tmp/hosts
