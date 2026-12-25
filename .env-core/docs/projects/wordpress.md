# WordPress

Classic WordPress in Docker behind [Nginx](../system.md). Disk path: `wordpress/{DOMAIN_FULL}/`.

![Create WordPress](../gifs/wordpress.gif)

## Create

CLI: **2 New site → Wordpress**. Web UI: **New site**, type WordPress.

Nginx must already be running.

Setup types:

| Key | Meaning |
| --- | --- |
| 1 default | Domain + host, rest of the values are filled for you |
| 2 custom | You set DB name, table prefix, WP version, user, password, empty content, multisite, PHP |
| 3 beetroot | Agency preset; default host is `{name}.local` instead of `dev.{name}.local` |

Prompts:

1. Short name, e.g. `blog` → default host `dev.blog.local`
2. Confirm the summary (`y`)
3. Optional clone of a Git repo or theme after install

Custom defaults if you press Enter: database `db`, prefix `wp_`, user `developer`, a generated password, latest WP, PHP from the list, not empty, single site.

After create, the hosts file is updated. On Windows you are [asked for permission](../system.md#hosts-file).

## URLs

Replace the host with yours:

| What | URL |
| --- | --- |
| Site | `https://dev.blog.local` |
| wp-admin | `https://dev.blog.local/wp-admin` |
| phpMyAdmin | `https://dev.blog.local.phpmyadmin` |
| Mail | `https://dev.blog.local.mail` |

Default admin: user `developer` and a password generated for the site (unless you changed them on custom). Both are shown when the site is created and are kept in `wp-docker/.env` as `WP_USER` and `WP_PASSWORD`.

## Layout

- `wp-docker/` — Compose
- `wp-content/` — themes, plugins, uploads
- `wp-database/` — SQL dumps

App container: `{shortname}-wordpress`.

## After install

**3 Sites → pick the site**, then:

- **Open site**, **Start** / **Stop**, **Shell**
- **Database** — import, export, search-replace, replace project from DB
  - Import and Replace project from DB read the newest `.sql` you put into `wp-database/`
    (for example a production dump). docker-env's own backups (`dump-<db>-<date>.sql` and
    `…-scheduled.sql`) are skipped. Import uses the newest of them only when there is no
    other dump. Replace project from DB never uses them.
  - Replace project from DB takes the database name from the dump's header. If the dump has
    no header, the site keeps its current database name.
  - Both save the current database in `wp-database/` first, as `dump-<db>-<date>.sql`. If it
    can not be saved, you are asked before anything is replaced.
- **WordPress** — Composer install (theme), Composer package, delete site data, convert to multisite
- **More** — restart, rebuild, Git, archive, remove

Without the menu, in the site's folder: `docker-env wp …`, `docker-env composer …`, `docker-env db import dump.sql`. See [Commands for the site you are in](../getting-started.md#commands-for-the-site-you-are-in).

## Debugging

Turn Xdebug on in **At a glance** on the site's Overview (or **More → Xdebug** in the terminal), then listen on port 9003 in your IDE. See [Debug with Xdebug](../web-ui.md#debug-with-xdebug).

[Getting started](../getting-started.md) · [Bedrock](bedrock.md)
