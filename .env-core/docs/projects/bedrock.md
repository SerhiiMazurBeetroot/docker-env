# Bedrock

[Roots Bedrock](https://roots.io/bedrock/) WordPress in Docker. Disk path: `bedrock/{DOMAIN_FULL}/`.

![Create Bedrock](../gifs/bedrock.gif)

## Create

CLI: **2 New site → BEDROCK**. Same **default / custom / beetroot** flow as [WordPress](wordpress.md).

Nginx must be running. Confirm the summary, then optional Git clone.

## URLs

Admin is under `/wp/`, not `/wp-admin` on the site root.

| What | Example |
| --- | --- |
| Site | `https://dev.bedrock.local` |
| wp-admin | `https://dev.bedrock.local/wp/wp-admin` |
| phpMyAdmin | `https://dev.bedrock.local.phpmyadmin` |
| Mail | `https://dev.bedrock.local.mail` |

Default admin: `developer` and a password generated for the site, unless you set custom values. Both are shown when the site is created and are kept in the site's Docker `.env` as `WP_USER` and `WP_PASSWORD`. **Admin** in the Web UI signs you in without the form (see [One-click WP Admin](../web-ui.md#one-click-wp-admin)).

## Layout

- `docker/` — Compose
- `docker/.env` — the site's settings, also the WordPress salts (`AUTH_KEY` … `NONCE_SALT`): random values made when the site is created, read by Bedrock from the container
- `app/web/app` — Bedrock web root (`wp-content` equivalent)

App container: `{shortname}-bedrock`.

A site created before docker-env added the salts has none, and on PHP 8.5 its pages show `Deprecated: Using null as an array offset` from `pluggable.php`. Add the eight keys to `docker/.env` and recreate the containers (**Rebuild**); a restart is not enough, because Docker reads the file only when it creates a container.

Composer and WP tools: **3 Sites → pick the site → WordPress** (same menu as [WordPress](wordpress.md#after-install)).

## Debugging

Turn Xdebug on in **At a glance** on the site's Overview (or **More → Xdebug** in the terminal), then listen on port 9003 in your IDE. See [Debug with Xdebug](../web-ui.md#debug-with-xdebug).

[Getting started](../getting-started.md) · [WordPress](wordpress.md)
