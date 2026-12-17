# PHP

A PHP app container behind Nginx. No WordPress install and no phpMyAdmin host. Disk path: `php/{DOMAIN_FULL}/`.

![Create PHP](../gifs/php.gif)

## Create

CLI: **2 New site → PHP-Server**.

1. Short name, e.g. `api`
2. Host (default `dev.api.local`)
3. PHP version (Enter for the listed default)
4. Confirm with `y`

Nginx must be running.

## URLs

| What | Example |
| --- | --- |
| Site | `https://dev.api.local` |

App files: `php/{DOMAIN_FULL}/app/`. Container: `{shortname}-php`.

## Debugging

Turn Xdebug on in **At a glance** on the site's Overview (or **More → Xdebug** in the terminal), then listen on port 9003 in your IDE. See [Debug with Xdebug](../web-ui.md#debug-with-xdebug).

[Getting started](../getting-started.md)
