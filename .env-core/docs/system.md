# System services

Shared pieces every project uses: reverse proxy, local TLS, hosts entries, log viewer, and mail catcher.

## Nginx proxy

Containers:

| Name | Role |
| --- | --- |
| `nginx-proxy` | [nginxproxy/nginx-proxy](https://hub.docker.com/r/nginxproxy/nginx-proxy) — routes by `VIRTUAL_HOST` |
| `nginx-mkcert` | Issues certs into the `ssl-certs` volume. Its image is built on your computer the first time it starts (needs internet) |
| `nginx-dozzle` | Log UI |
| `nginx-webui` | Dashboard (started with Nginx, can be stopped alone) |

Published ports, all on `127.0.0.1` only, so other machines on your network cannot reach them:

| Port | Service |
| --- | --- |
| **443** | HTTPS for `*.local` sites |
| **8080** | HTTP on the proxy (container port 80) |
| **7007** | Dozzle |
| **7777** | Web UI |

After updating docker-env, **System → Nginx proxy → Rebuild** applies the change to a running proxy. Your certificates and the CA you trust stay the same. A local Next.js site's dev port (`PORT_FRONT`) is bound to `127.0.0.1` too, from its next start. A site's own database or app ports come from its template, in that site's `docker-compose.yml`.

Network: `dockerwp`. Volume: `ssl-certs`.

CLI: **System → Nginx proxy**. The header shows whether the proxy and Dozzle run, and the menu lists only what fits that state.

| Action | Shown when | What it does |
| --- | --- | --- |
| Start | stopped | Create the `dockerwp` network and `ssl-certs` volume if missing, download newer Nginx and Dozzle images if there are any, start proxy + mkcert + Dozzle, try the Web UI. The first start (no certificates yet) also hands `certs-root` to your user, which asks for `sudo` |
| Restart | running | Restart `nginx-proxy` only |
| Stop | running | `docker compose down` on the Nginx stack |
| Rebuild | always | Download newer Nginx and Dozzle images if there are any, then recreate nginx, mkcert, dozzle. Use it to get Nginx security fixes |
| Clear logs | always | Empty `access.log` and `error.log` in `.env-core/system/nginx/logs/` (each docker-env start already empties one over 1 MB) |
| Reset SSL | running | Asks first, then stops, deletes `ssl-certs` and `certs-root`, and sets up again |

After Reset SSL, [trust the CA](#trust-the-local-ca) again.

In the Web UI, **System** has the same actions on the Nginx row, apart from Reset SSL, which asks for `sudo` and stops the Web UI's own containers, so it stays in the terminal. See [System page](web-ui.md#system-page).

## Trust the local CA

mkcert writes the root CA to `.env-core/system/nginx/certs-root/` (`rootCA.pem`). Certificates for running hosts are created automatically. You install the **root** once per machine.

### Windows

In Git Bash or WSL2, from the docker-env folder (Windows asks you to confirm):

```bash
cd .env-core/system/nginx/certs-root && certutil.exe -user -addstore Root rootCA.pem
```

Or by hand:

1. Open `.env-core/system/nginx/certs-root/` (from WSL2, run `explorer.exe .` in that folder)
2. Copy `rootCA.pem` to `rootCA.crt` if the wizard needs a `.crt`
3. Open the file and install into **Trusted Root Certification Authorities**

Screenshots:

1. [Install](images/certs-1.jpg)
2. [Store location](images/certs-2.jpg)
3. [Select store](images/certs-3.jpg)
4. [Import](images/certs-4.jpg)
5. [Confirm](images/certs-5.jpg)

Microsoft: [Installing a trusted root certificate](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/installing-a-test-certificate-on-a-test-computer).

### macOS

Open `rootCA.pem` in Keychain Access, add it to the **login** or **System** keychain, then set Trust → **Always Trust** for SSL.

### Linux

Copy the PEM into the OS trust store (often `/usr/local/share/ca-certificates`) and update certificates (`update-ca-certificates` on Debian/Ubuntu). Firefox may need its own authority store.

Restart the browser after installing. If you reset SSL, replace the old root with the new one.

## Hosts file

Each site needs `127.0.0.1` → `DOMAIN_FULL` plus extras (`*.phpmyadmin`, `*.mail`, `*.pgadmin`, `*.kibana`, …).

macOS and Linux: create/delete updates `/etc/hosts` with sudo.

Windows (Git Bash and WSL2): create/delete updates `C:\Windows\System32\drivers\etc\hosts`, the file your browser uses, and Windows asks for permission. WSL2 updates its own `/etc/hosts` too. If you refuse, the CLI prints the line. Edit the file as Administrator:

```text
127.0.0.1 dev.blog.local dev.blog.local.phpmyadmin dev.blog.local.mail
```

The Web UI can add or remove extra names when `/etc/hosts` is mounted into `nginx-webui`. If that fails, use the CLI. On Windows it usually fails, because only an administrator can change that file.

## Dozzle

[http://127.0.0.1:7007](http://127.0.0.1:7007) — live logs for all Docker containers. The Web UI links a service to its Dozzle page.

## Backups

Before a site is deleted, docker-env copies its database to `.env-core/data/backups/<site>`, so the last copy outlives the site. **System → Backups** shows how much they take and clears them:

- **Clear backups of deleted sites**: the folders of sites that are no longer in your site list. Your current sites keep theirs.
- **Clear all backups**: every site's folder, current sites too.

Each asks for a yes first; deleted backups cannot be brought back. The Web UI has the same on **System → docker-env storage → Backups → Clear…**.

## Mail (WordPress / Bedrock)

Outgoing mail is caught by Mailhog at `https://{DOMAIN_FULL}.mail`. Add that name to hosts (the extra hosts line includes it).

## Database UIs

These are per-project virtual hosts, not ports on localhost:

| Stack | URL pattern |
| --- | --- |
| WordPress / Bedrock | `https://{DOMAIN_FULL}.phpmyadmin` |
| Directus | `https://{DOMAIN_FULL}.pgadmin` |
| Any site with a database, when [Adminer](web-ui.md#extra-services) is on | `https://{DOMAIN_FULL}.adminer` |

## Git tokens

**3 Sites → pick a site → More → 3 Git → 5 Repo access** stores GitHub/GitLab tokens in `.env-core/data/settings.log` (gitignored). Needed only to create remote repos from the CLI.

- [GitHub personal access token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
- [GitLab personal access token](https://docs.gitlab.com/user/profile/personal_access_tokens/)
