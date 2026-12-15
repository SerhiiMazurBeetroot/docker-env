---
name: check-template-images
description: Checks the Docker images that docker-env's site templates use (the docker-env-template-<type> repos) for staleness and publish problems - ARG version defaults in Dockerfiles against the version catalog (.env-core/data/catalog.json), fixed compose images (mariadb, postgres, pgadmin, phpmyadmin, mailhog …) against Docker Hub and end-of-life dates, untagged images, missing arm64 builds, and docker-env's own hard-coded version fallbacks in .env-core/sh/project/setup/versions/. Triggers on "check template images", "are our templates up to date", "check image drift", "which template images are outdated", "is mariadb/node/php in the templates still supported". Discovers every tag and date via API - never assumes. Applies only safe default bumps to local template checkouts with no uncommitted changes; never commits, pushes, rebuilds, or touches the user's sites.
---

# Check template images — keep `docker-env-template-<type>` images current and publishable

Each site type is created from its own template repo, `docker-env-template-<type>`
(`TEMPLATES_REPO` in `sh/core/const.sh`; see `docs/dev/catalog.md`). Those repos are **separate
git repositories** — not part of docker-env — and nothing checks their images automatically.
The version catalog (`.env-core/data/catalog.json`) is refreshed daily, but the templates'
Dockerfile defaults and fixed compose images are not. This skill is the on-demand check.

Changing a template affects **new sites only**. Every existing site has its own copy under
`<stack>/<domain>/` — never edit those.

**Discover, don't guess.** Every tag, version and date in the report comes from an API response or
a file you read in this run. If a lookup fails, returns an unexpected shape, or 404s, say so for
that image and move on — never fill the gap from memory or a nearby version.

## Step 1 — Find the templates

1. Read the type list: `PROJECT_IDS` (and `PROJECT_TIERS`) in `.env-core/sh/core/available_projects.sh`.
2. For each type, find its source in the order `docker_create_local_template_dir` uses
   (`.env-core/sh/project/docker/docker_create.sh` — re-read it, the order can change):
   - `../docker-env-templates/docker-env-template-<type>` (a local clone)
   - `.env-core/templates/<type>` (local WIP, gitignored)
   - otherwise the GitHub repo `${TEMPLATES_REPO}-<type>.git`: confirm it with
     `git ls-remote --exit-code <url> HEAD`, then `git clone --depth 1` it into the scratchpad
     (read-only; never into the project). If it doesn't answer, report the type as "no template
     found" and continue.
3. For a local clone, record its branch and `git status --short`. A file with uncommitted changes
   is **report-only** in Step 5 — don't mix your edits into someone's work in progress.
4. In each template, find the Docker files with `find` (don't assume `docker/` — WordPress uses
   `wp-docker/`): `Dockerfile*`, `docker-compose*.yml`, `.env.example`.

## Step 2 — Collect what each template pins

Per template, list every image in a table — source file and line, image, tag, kind:

- **Versioned base** — `FROM` lines built from a user-picked version, e.g.
  `wordpress:${WP_VERSION}-php${PHP_VERSION}-apache`, `php:${PHP_VERSION}-apache`,
  `node:${NODE_VERSION}-alpine`, `directus/directus:${DIRECTUS_VERSION}`. Record the `ARG`
  default next to it. Skip internal stages (`FROM base AS …`).
- **Fixed service image** — `image:` lines in compose files (`mariadb:10.11`,
  `postgres:14-alpine`, `dpage/pgadmin4:8.2` …).
- **Untagged** — an `image:` with no tag (means `latest`, not reproducible).

`.env.example` placeholders (`{PHP_VERSION}` …) tell you which ARGs the create flow fills.

Then read docker-env's own fallbacks for the same families:
`grep -n '="[0-9]' .env-core/sh/project/setup/versions/*.sh` (e.g. a hard-coded Directus or PHP
default) — these live in this repo, not in a template.

## Step 3 — Check versioned bases against the catalog

Read `.env-core/data/catalog.json` and note its `updated` date (older than a few days → say so;
the refresh may have failed, see `.env-core/data/catalog-refresh.log`).

For each versioned base:

1. **Is the ARG default still offered?** Compare it with the catalog family (`php`, `wordpress`,
   `node`, `directus`, …). A default the catalog no longer lists is **stale**.
2. **Does the default ever take effect?** Read how an empty version is filled during create
   (`.env-core/sh/project/setup/args_methods.sh`, `versions/<family>.sh`, `setup/env_file.sh`) —
   if the create flow always passes a value, a stale default is low impact (it only matters for a
   manual `docker compose build`); if it can pass empty, it is what users get. Say which.
3. **Is every catalog version actually published for this template's tag pattern?** For each
   catalog version, build the real tag (e.g. `node:<v>-alpine`, `php:<v>-apache`) and query
   Docker Hub: `https://hub.docker.com/v2/repositories/<repo>/tags/<tag>` (official images are
   `library/<name>`; the same API `docker_hub_tag_check` in
   `.env-core/sh/project/docker/docker_images.sh` uses). For WordPress the catalog's
   `wordpressPhp` already lists published pairs — spot-check two, don't re-query all.
4. **Architectures** — from the same response's `images[].architecture`: missing `arm64` is a
   warning (Apple Silicon runs amd64 through emulation, slowly); missing `amd64` is an error.

## Step 4 — Check fixed service images

For each fixed image, query its tags on Docker Hub (`…/tags?page_size=100&name=<prefix>`) and its
support dates from `https://endoflife.date/api/<product>.json` where a product exists
(`mariadb`, `postgresql`, `nodejs`, `php`; check the product list at
`https://endoflife.date/api/all.json` instead of guessing a name). Record:

- the current tag, the newest tag **in the same line** (same major, same variant like `-alpine`),
  and the newest line overall
- whether the current line is past end-of-life, and when
- whether the upstream image itself looks abandoned (last push date of its newest tag, from the
  tags response) — e.g. an image not pushed in years

## Step 5 — Classify

**Safe — apply (local clone, file has no uncommitted changes):**
- An ARG default that the catalog no longer lists → the newest catalog version of the **same
  major line** that Step 3 confirmed is published for amd64 and arm64.
- A fixed tag pinned to a minor/patch → a newer tag in the same major line and variant, if the
  newer one is published for both architectures.

**Needs a human decision — report, never apply:**
- Any **major** change of a database image (`mariadb`, `postgres`, `mysql`). Existing site data
  stays in the old format; a new major can refuse to start on it or need a dump/restore. Only new
  sites get the template, but users clone and import sites between machines — flag the path.
- Replacing an abandoned image with another (e.g. a mail catcher), or pinning an untagged image
  (pick a tag the user agrees with).
- Changing a template's tag pattern (`-alpine` ↔ Debian, `-apache` ↔ `-fpm`) — it changes what
  the Dockerfile can rely on.
- docker-env's own fallbacks in `versions/*.sh` — propose the new value; it is a docker-env change
  with its own commit and maybe a unit test.
- Anything in a template you could only read from a scratch clone (no local checkout).

## Step 6 — Apply and verify

Apply only Step 5's safe changes, in the local template clones' working trees. Then for each
changed image confirm it resolves: `docker manifest inspect <image>` (or the Docker Hub tag API
if Docker isn't running). **Do not commit or push** in any repo, don't rebuild images, don't
create a test site — offer it instead: a test create with `CREATE_TEMPLATE_SOURCE=local` uses
the edited clone.

## Report

One section per template, then one for docker-env itself:

```
### docker-env-template-<type>  (local clone, branch master, clean | GitHub, read-only)
| Image | Where | Was | Now / latest in line | Status |
|---|---|---|---|---|
| node:${NODE_VERSION}-alpine | docker/Dockerfile:1 ARG | 18 | 24 | applied — 18 not in catalog |
| mariadb:10.11 | docker/docker-compose.yml:45 | 10.11 | 10.11 (11.8 newest) | review — LTS until <date from API> |
```

Then:
- **Published-image gaps** — catalog versions a template can't build (tag missing or no arm64).
- **Needs a decision** — each Step 5 review item, with the reason and the data behind it.
- **Per-repo commits** — the files changed in each template repo, with a suggested message per
  repo; each template repo is committed separately, by the user.
- **Catalog age** — `updated` date, and whether the refresh log shows errors.

## Out of scope

- No commits, pushes, PRs or tags — in docker-env or any template repo.
- Never edit an existing site under `<stack>/<domain>/`, `.env-core/data/catalog.json` (rewritten
  by `catalog_refresh.sh`), or a template file that has uncommitted changes.
- No image builds, no `docker compose up`, no test sites without the user's go-ahead.
