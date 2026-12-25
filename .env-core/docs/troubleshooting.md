# Troubleshooting

## `docker-env` not found

The alias is added on first `./setup.sh`. Restart the terminal, or:

```bash
source ~/.zshrc    # zsh
source ~/.bashrc   # bash
```

Or run `./setup.sh` from the clone. The alias is `docker-env`; `DOCKER_ENV_DIR` must point at that clone.

## Windows line ends

`$'\r': command not found` or `bad interpreter` on Windows means Git gave the scripts Windows line ends. New clones are fine. In an older clone, update docker-env, then run this in its folder. It puts docker-env's own files back as they are in Git, so save any changes you made to them first; your sites are not touched:

```bash
git rm -r --cached --quiet . && git reset --hard
```

## Docker / jq / Node missing

The CLI exits if `docker`, `jq`, or `node` is not on `PATH`. Install them on the host, then open a new terminal.

## Please install docker compose V2

You are on Compose v1. The CLI still falls back to `docker-compose`, but that path is not tested. Install the Compose **plugin** so `docker compose version` works.

- [Docker Compose install](https://docs.docker.com/compose/install/)

## Nginx container not running

Create and Docker actions require `nginx-proxy`. Start it with **System → Nginx proxy → Start**.

## Port already allocated

| Port | Who |
| --- | --- |
| 443 | nginx-proxy HTTPS |
| 8080 | nginx-proxy HTTP |
| 7007 | Dozzle |
| 7777 | Web UI |

Stop the other process, or change that tool’s port. docker-env expects these defaults.

To see who holds a port, and stop it:

```bash
docker-env port list
docker-env port kill 3001
```

A port held by a container docker-env does not manage also shows in the Web UI under **Status → More → Not managed**, with a **Stop** button (see [Web UI](web-ui.md#containers-docker-env-does-not-manage)).

`docker-env port kill` with no port shows a picker for ports 3000–3999 (dev servers). The same tools are in **4 Helpers → 6 Ports**. Needs `lsof`.

## Image is not published

Before `docker compose up`, creating a site (and starting a local Next.js site) checks that every image it needs can be pulled: each service image, and the `FROM` images of each Dockerfile, with the build arguments filled in. It stops with, for example:

```text
Image node:27-alpine is not published. Pick another Node.js version.
Image some/tool:1 has no build for this computer (arm64).
```

Pick another version and create the site again; nothing is left behind. Images already on your machine are not checked. On Apple Silicon, images with only an Intel (amd64) build pass, because Docker Desktop runs them through emulation. When Docker Hub or another registry gives no answer (offline, rate limit, private image), the check only warns and the create goes on.

## Create failed after the containers started

Once the containers run, creating a site installs the app in them (WordPress core, the Laravel app and its login, `npm i` for Next.js …). If that step fails, the create ends with an error, in the Web UI and in the terminal:

```text
The containers of dev.app.local run, but installing the laravel site failed (see the errors above).
```

Then the create opens the site's address, the way a browser would, and says what it got: `https://dev.app.local/ answers (HTTP 200)`. It goes to the Nginx proxy directly, so a missing hosts entry does not matter. A site that is still starting (no answer yet, or 502/503 from the proxy) is asked again every 2 seconds for about 90 seconds; if it is still not up, the create ends with a warning and you can open it a minute later. A site that keeps answering with a server error (500) for about 20 seconds fails the create, with the page's title, which for Laravel names the exception:

```text
https://dev.app.local/ answers with an error (HTTP 500: Base table or view not found: 1146 Table 'db.sessions' doesn't exist …)
```

Either way the site is kept so you can read what went wrong: the lines above the message name the failed step. Fix the cause, then run **Retry install**: **3 Sites → pick the site → More → 11 Retry install**, or on the site page in the Web UI, **At a glance → Retry install** (also in the ⋯ menu and ⌘K). The site must be running. Retry install backs up the database first, runs the type's install step again with the choices the create was given, and skips what is done already: an installed WordPress is not installed again or emptied, an existing Laravel app is kept and only the steps after it run (configuration, Breeze if it is missing, the front-end build if there is none, migrations). Then it checks the address the way a create does. Retry install shows only while the create's install has failed; it goes away once a retry works. If it keeps failing, delete the site (**3 Sites → pick the site → More → 10 Remove site**, or Delete in the Web UI) and create it again.

## Browser says the certificate is invalid

The site cert is fine only after the **root CA** is trusted. See [Trust the local CA](system.md#trust-the-local-ca). Restart the browser. After Nginx **Reset SSL**, install the new root.

## New site has no HTTPS ("unrecognized name", connection reset)

mkcert makes a certificate for each new host a few seconds after the site starts. Create, Start and Restart wait for it (up to 60 seconds, `NGINX_CERT_WAIT` to change) before Nginx reloads, then wait until Nginx serves it. If the wait ran out ("No HTTPS certificate yet for …"), mkcert was slow or not running: check `docker logs nginx-mkcert`, then **Nginx → Restart**.

## Site does not resolve

`DOMAIN_FULL` must be in the hosts file. macOS/Linux: re-run create or add the line with sudo. Windows: edit `C:\Windows\System32\drivers\etc\hosts` as Administrator, also when you use WSL2: its own `/etc/hosts` is not the one the browser reads. Include extras (`phpmyadmin`, `mail`, …) from the CLI success message.

## Web UI will not start

1. Confirm Nginx is up (`docker ps` → `nginx-proxy`).
2. **System → Web UI → Start**.
3. Open [http://127.0.0.1:7777](http://127.0.0.1:7777), not a `*.local` host.
4. If port 7777 is taken, stop the other listener.

## Web UI login fails

Show the token with **System → Web UI → Sign-in token** and paste that value with no extra spaces. Restart the Web UI after the token changes so `nginx-webui` reloads `.env-core/system/nginx/.env`.

Stopping the Web UI does not stop Nginx. Stopping Nginx (**System → Nginx proxy → Stop**) also stops the Web UI, because both are in the same Compose stack.

## Web UI is slow on the first load

If **System → Web UI** shows `(dev)`, the UI runs `next dev`. That mode compiles each page the first time you open it, which can add 5–10 seconds after a start. Later loads are fast.

If you are not changing the Web UI code, switch to the production image with **System → Web UI → Rebuild image**. That menu item shows only in [development mode](getting-started.md#development-mode).

## Project already exists

The short domain is unique. Pick another name, or delete the old site (**3 Sites → pick the site → More → 10 Remove site**, or Delete in the Web UI).

## Commits have the wrong name or email

Git uses the default author from your home folder unless a repository says otherwise. **4 Helpers → 3 Git Tools → 5 Commit author** in the terminal sets another one. Start `docker-env` inside the repository: the menu shows that repository, the author its commits get, and where that is set.

- **Set for an account**: every repository under, say, `github.com/owner` gets that name and email, new clones too. Needs Git 2.36 or newer. A new repository needs its remote before the first commit.
- **Set for this repository**: only the one you are in. This wins over the account's rule. Outside a repository, it asks for the folder.
- **Remove an account's rule**: its repositories use the default again.

Commits you already made keep their author. Which GitHub account a push uses is a separate thing: your SSH key or token.

## Helpers that destroy Docker data

**4 Helpers → 1 Docker** can stop all containers or prune volumes/images. That is machine-wide, not only docker-env. Do not use it to “fix one site”.
