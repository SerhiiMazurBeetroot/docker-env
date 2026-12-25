# Getting started

Install Docker, clone this repo, start Nginx, then create a project. After that you can use `docker-env` from any directory or the [Web UI](web-ui.md).

## Requirements

Install these on the host (not inside a container):

1. [Docker Engine](https://docs.docker.com/engine/install/) **20.10+** with **Compose v2** (`docker compose`). Docker Desktop includes Compose v2.
2. [jq](https://jqlang.github.io/jq/download/)
3. [Node.js](https://nodejs.org/) (needed to run the CLI healthcheck)

Linux: install the Compose plugin if `docker compose version` fails. Compose v1 (`docker-compose`) is not tested. The CLI falls back to it, but prints a warning on start.

### Windows

Use one of these terminals. Docker Desktop is needed for both:

| Terminal | Setup |
| --- | --- |
| **WSL2** (recommended, sites run faster) | Install a Linux distribution with `wsl --install`, turn it on in Docker Desktop → **Settings → Resources → WSL integration**, then clone docker-env inside Linux (`~/projects`, not `/mnt/c`). Install `jq` and Node.js there |
| **Git Bash** | Install [Git for Windows](https://git-scm.com/download/win), then run `winget install jqlang.jq OpenJS.NodeJS.LTS` |

Command Prompt and PowerShell can not run docker-env. In Git Bash, archiving a site also needs the `zip` command, and freeing a busy port needs `lsof`; Git for Windows has neither, WSL2 can install both.

A copy cloned with Git for Windows before docker-env had `.gitattributes` can still have Windows line ends (`$'\r': command not found`). See [Troubleshooting](troubleshooting.md#windows-line-ends).

## Install

From the repository root:

```bash
./setup.sh
```

The first run adds a `docker-env` alias and `DOCKER_ENV_DIR` to your shell rc file (`.zshrc`, `.bashrc`, or `.profile`). Restart the terminal, or `source` that file.

Then, from any directory:

```bash
docker-env
```

Same as `./setup.sh` from the repo.

![First setup](gifs/setup.gif)

## Start Nginx

Projects need the shared proxy. In the CLI:

1. **1 — System**
2. **1 — Nginx**
3. **1 — Setup**

That creates the `dockerwp` network and `ssl-certs` volume, then starts `nginx-proxy`, `nginx-mkcert`, and `nginx-dozzle`. It also tries to start the Web UI at [http://127.0.0.1:7777](http://127.0.0.1:7777).

The first time the Web UI starts, the CLI creates a sign-in token. Show it with **System → Web UI → Sign-in token**, then paste it on `/login`. See [Web UI](web-ui.md).

![Nginx setup](gifs/nginx.gif)

Trust the local CA once: [System: certificates](system.md#trust-the-local-ca).

## Create a project

1. **2 — New site**
2. Pick a type (see [projects](README.md#projects))
3. Enter a short domain name (example: `blog`)
4. Confirm `DOMAIN_FULL` (default is usually `dev.blog.local`)
5. Confirm the summary with `y`

On macOS and Linux the CLI appends `127.0.0.1` lines to `/etc/hosts` (sudo). On Windows it changes the Windows hosts file, and Windows asks for permission: [hosts](system.md#hosts-file).

Open `https://dev.blog.local` (HTTPS on port **443**).

### Without the menu

The same create runs from one command. Prompts take their defaults, so it also works from scripts:

```bash
docker-env create --type wordpress --name blog
docker-env create --type wordpress --name blog --domain dev.blog.local
```

`docker-env help` lists the types you can create. `--domain` is optional and defaults to `dev.{name}.local` (`dev.{name}.elastic` for Elastic Stack).

![CLI overview](gifs/docker-env.gif)

## Everyday commands

| Goal | CLI | Web UI |
| --- | --- | --- |
| Start or stop a site | **3 Sites** → pick the site, or `docker-env start` / `stop` in its folder | Card actions |
| Restart or rebuild | Site → **More** | Card actions |
| Import / export / search-replace DB | Site → **Database**, or `docker-env db import` / `export` in its folder | — |
| Shell in the app container | Site → **Shell**, or `docker-env shell` in its folder | — |
| Zip a site | Site → **More → Archive** | — |
| Restore a zip | **3 Sites → [r]** when an archive exists | — |
| Container logs | Dozzle, or `docker-env logs` in the site's folder | Card → logs |
| See or free a busy port | `docker-env port list`, `docker-env port kill 3001` | — |

Dozzle: [http://127.0.0.1:7007](http://127.0.0.1:7007)

### Commands for the site you are in

In a site's folder, or any folder inside it, these work on that site without the menu:

```bash
cd wordpress/dev.blog.local
docker-env start
docker-env wp plugin list
```

| Command | What it does | Site types |
| --- | --- | --- |
| `docker-env describe` | The site at a glance: folder, versions, addresses, database login, containers and ports. See [below](#site-details) | all |
| `docker-env config` | Saves the site's type, versions and services in its repository, to make the same site elsewhere. See [below](#the-same-site-on-another-computer) | WordPress, Bedrock, PHP, Next.js, Directus |
| `docker-env start`, `docker-env stop` | Start or stop the site. Stop backs up the database first, as in the menu | all |
| `docker-env shell` | Shell in the app container. `docker-env shell -c "ls -la"` runs one command | all |
| `docker-env logs` | Last 80 lines of the app container. Takes `docker logs` options: `-f`, `--tail 200`, `--since 10m` | all |
| `docker-env wp …` | WP-CLI | WordPress, Bedrock |
| `docker-env composer …` | Composer | WordPress, Bedrock, PHP, Laravel |
| `docker-env artisan …` | Artisan | Laravel |
| `docker-env npm …` | npm in the app container | Next.js, Node.js API |
| `docker-env run …` | The site's own commands. See [below](#your-own-commands) | all |

- Everything after the command goes to it unchanged, so `docker-env wp --help` is WP-CLI's help.
- `wp`, `composer`, `npm` and `shell` start in the folder you are in, when the container has that folder. For example, run `docker-env composer install` in a theme's folder to install that theme's packages.
- The site has to be running for `wp`, `artisan`, `npm` and `shell`, and for `composer` in WordPress and Bedrock. In PHP and Laravel sites Composer runs in its own container (`composer:2`), so it also works while the site is stopped.
- `docker-env npm install` installs into the container's own `node_modules`, which the site uses. Your editor uses the `node_modules` in the project folder: run plain `npm install` for that one.

#### Database

The site has to be running. These work for sites with a database (WordPress, Bedrock, Laravel, Directus).

| Command | What it does |
| --- | --- |
| `docker-env db import dump.sql` | Replaces the site's database with the dump. The current database is saved first, as with `db snapshot`; skip that with `--no-backup` |
| `docker-env db export` | Saves the database in the folder you are in, as `<site>-<date>.sql` |
| `docker-env db export prod.sql.gz` | The same with your file name; `.gz` compresses it. An existing file is only replaced with `--force` |
| `docker-env db export -` | Writes the SQL to standard output, for example `docker-env db export - \| grep siteurl` |
| `docker-env db snapshot` | Saves a copy in the site's dump folder as `dump-<db>-<date>.sql`, the same as **Back up now** in the Web UI. The newest 5 are kept |

- Files can be `.sql` or `.sql.gz`, and for PostgreSQL (Directus) also `.dump`, the `pg_dump` custom format.
- `db import` looks for the file in the folder you are in, then in the site's dump folder. So `docker-env db import dump-db-2026-12-24-101500.sql` goes back to a saved copy from any folder of the site.
- `db import` does not change addresses in the data. After importing a live WordPress site's dump, run `docker-env wp search-replace https://example.com https://dev.blog.local`.
- `db snapshot` saves only the database. A site's [Snapshots](web-ui.md#snapshots) in the Web UI and the menu save its files too.

#### Site details

`docker-env describe` shows what you need to connect to the site, also while it is stopped:

```text
blog · WordPress · running
  Folder        /path/to/docker-env/wordpress/dev.blog.local
  Versions      PHP 8.3, WordPress 7.0

Addresses
  Site          https://dev.blog.local
  Admin         https://dev.blog.local/wp-admin
  phpMyAdmin    https://dev.blog.local.phpmyadmin
  Mail          https://dev.blog.local.mail

Database
  Type          MySQL / MariaDB
  Name          db
  User          root
  Password      …
  From here     127.0.0.1:3310
  In containers blog-mysql:3306
  Dumps         /path/to/docker-env/wordpress/dev.blog.local/wp-database

Containers
  blog-mail        running
  blog-mysql       running             127.0.0.1:3310 → 3306
  blog-phpmyadmin  running
  blog-wordpress   running
```

- **From here** is for programs on your computer (TablePlus, DBeaver). **In containers** is for code that runs in the site. When **From here** is missing, the site does not publish its database port.
- `docker-env describe --json` prints the same as JSON, for example `docker-env describe --json | jq -r .database.port`.
- A site with [extra services](web-ui.md#extra-services) has a section for each, with how to connect.
- The output has the database password and the services' keys in plain text. They are only for this local site; remove them before you share the output.

#### The same site on another computer

A `.docker-env.yml` in your project's Git repository tells docker-env how to make its site. Save it once, in the site's folder:

```bash
docker-env config
```

Commit the file. Then a teammate, or you on another computer, makes the same site with one command, from any folder:

```bash
docker-env create --from https://github.com/you/blog.git
```

It clones the repository, creates the site with the versions and services from the file, and puts the repository, with its history, into the new site. Already cloned it? Give the folder instead: `docker-env create --from .` copies it, and your own clone stays as it is. Work in the new site's folder from then on.

```yaml
type: wordpress
name: blog
# Where this repository is in the site's folder
folder: wp-content
versions:
  php: "8.4"
  wordpress: "7.0.4"
table_prefix: wp_
multisite: false
services:
  - mail
  - phpmyadmin
hooks:
  post-start:
    - wp cache flush
```

| Key | Meaning |
| --- | --- |
| `type` | `wordpress`, `bedrock`, `php`, `nextjs` or `directus`. The only required key |
| `name` | The site's name. `--name` picks another one |
| `domain` | The address, when it is not `dev.<name>.local`. `--domain` picks another one |
| `folder` | What the repository holds: `.` is the site's whole folder, `wp-content` that folder, `wp-content/themes/shop` one theme |
| `versions` | `php`, `wordpress`, `node`, `nextjs`, `directus`. `"7.0"` means the newest 7.0. When a version is no longer offered, the nearest one is used, or the default, with a warning |
| `table_prefix`, `multisite` | WordPress only |
| `services` | The extra containers to keep, such as `mail` and `phpmyadmin`, and the [extra services](web-ui.md#extra-services) to add: `memcached`, `meilisearch`, `minio`, `adminer`. `[]` means none; without this key the site gets all of its type's |
| `hooks` | Commands that run by themselves after a start, a database import or the site's creation. See [below](#hooks) |
| `commands` | Commands of your own, to run by name. See [below](#your-own-commands) |

- **The database is not in the file**, and neither are passwords. The new site starts with a new database; bring yours with `docker-env db import`.
- The site's `docker` folder (`wp-docker` in WordPress) is always made new, because it has this computer's ports and passwords. Changes you made there do not travel, and neither do services you added yourself: docker-env names them in a warning.
- In Bedrock and PHP sites the repository's Composer packages are installed; a Next.js site is built from its `package.json`. Packages of a theme or plugin are yours to install.
- A private repository on GitHub or GitLab uses the token saved in docker-env, or the way git signs in in your terminal.
- `docker-env config` does not overwrite a file that differs from the site: it shows the difference. `--force` replaces it, but keeps your `hooks` and `commands`.
- Use `--from` only with repositories you trust: their code runs on your computer.

#### Hooks

Steps you repeat by hand can run by themselves. List them under `hooks` in the site's `.docker-env.yml`:

```yaml
hooks:
  post-create:
    - wp plugin activate woocommerce
  post-start:
    - wp cache flush
  post-import-db:
    - wp search-replace https://example.com https://dev.blog.local
    - wp plugin deactivate wp-rocket
```

| Hook | When it runs |
| --- | --- |
| `post-create` | Once, after `docker-env create --from` made the site. A new, cloned or imported site does not run it |
| `post-start` | After the site starts, restarts or is rebuilt, also as part of another change such as new versions. After `post-create` for a site made with `--from` |
| `post-import-db` | After a dump is imported: `docker-env db import`, **Database → Import** in the menu, or a restore in the Web UI's Database tab. Not when a site is cloned or imported from a file, or a snapshot is restored |

They run the same way from the terminal and the Web UI, where their output is in the console.

- **Commands run inside the site's containers, never directly on your computer.** The first word picks the container: `wp`, `composer`, `artisan` and `npm` work as in `docker-env wp` and the others, for the same site types. Anything else runs in the app container's shell, for example `rm -rf cache`.
- They start in the folder of the `.docker-env.yml`, when the container has that folder, else in the container's working folder. `artisan` always starts in the app's folder.
- They run in order, and nobody can answer a question: add options such as `--yes` or `--no-interaction`. A command has to end by itself, so not `npm run dev`.
- When one fails, the ones after it do not run and you see an error. The start or the import itself still counts as done. `create --from` keeps the site, but ends with an error.
- The file can be in the site's folder, in its content folder (`wp-content`, `app`, `backend`), or in one theme or plugin. The first one found in that order is used. Any site type can have one with only `hooks` or `commands` in it.
- Put a command that starts with a quote, or has a `#` after a space, in single quotes: `- 'wp option update blogname "Shop #1"'`.
- To skip the hooks once: `DOCKER_ENV_HOOKS=0 docker-env start`.

#### Your own commands

Give the tasks of your project a name, and everyone who has its repository can run them. List them under `commands` in the site's `.docker-env.yml`:

```yaml
commands:
  flush: wp cache flush
  reset:
    - wp db reset --yes
    - wp core install --url=https://dev.blog.local --title=Blog --admin_user=admin --admin_password=admin --admin_email=admin@example.com
  post: wp post create --post_status=publish --post_title="$1"
```

A command is one line, or a list of lines that run in order. Names have letters, digits, `-` and `_`, and start with a letter or `_`.

| Where | How |
| --- | --- |
| Terminal, in the site's folder | `docker-env run` lists them, `docker-env run flush` runs one |
| Menu | **3 Sites** → pick the site → **Commands**. It is there when the site has any |
| Web UI | **⌘K**, then type the name, for example `flush blog`. Only for running sites; the output is in the console |

- **They run inside the site's containers, never directly on your computer**, and start in the folder of the `.docker-env.yml`. The first word picks the container, and the same file is used, as for [hooks](#hooks).
- **Arguments** go where the line has `"$1"`, `"$2"` or `"$@"` (all of them): `docker-env run post "Hello world"`. A command without one of these takes no arguments. The menu and the Web UI pass none.
- When a line fails, the ones after it do not run, and `docker-env run` ends with that line's exit code.
- In the terminal and the menu a command can ask questions. In the Web UI nobody can answer, so add options such as `--yes`. There a command also has to end within 30 minutes, and other actions on the site wait for it.
- They run at once, with no "are you sure?", also the ones that delete data.

#### In scripts

All of these also work in scripts, IDE tasks and AI agents: only the command's own output goes to standard output, and its exit code is kept. The `docker-env` alias does not exist there, so use the full path, with the site's folder as the working folder:

```bash
/path/to/docker-env/setup.sh wp option get home
```

## What you should see

```mermaid
flowchart LR
  browser[Browser]
  proxy[nginx-proxy :443]
  mkcert[mkcert]
  dozzle[Dozzle :7007]
  webui[Web UI :7777]
  site[Project containers]

  browser --> proxy
  browser --> webui
  browser --> dozzle
  mkcert --> proxy
  proxy --> site
  webui --> site
```

## Development mode

Some things stay hidden until you turn on development mode: work-in-progress project types, the Web UI **Rebuild image** / **Develop mode** items, the **Updates** page, and **System → Run tests**. In the Web UI they carry a **dev** badge.

Development mode is for docker-env's maintainers. It needs two things:

1. This line in `.env-core/data/settings.log`:

   ```text
   ENV_MODE=development
   ```

2. A license that lists the `dev` feature, signed with the maintainer's key (see
   `.env-core/license/README.md`). A PRO license (`"features": ["*"]`) does not count.

With the line but no such license, development mode stays off. **System → License** (terminal)
and **Settings → License** (Web UI) are still there, to add the license. Restart `docker-env`
after adding it. Remove the line to go back.

Next: [system services](system.md) or a [project type](README.md#projects).
