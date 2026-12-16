# docker-env

Local multi-site Docker environment: WordPress, Bedrock, PHP, Next.js, Directus, Elasticsearch,
each site in its own containers behind one shared `nginx-proxy` with mkcert HTTPS.

Two front ends drive the **same shell scripts**:

- **Terminal menu** — the `docker-env` command (installed by `./setup.sh`), bash under
  `.env-core/sh/`
- **Web UI** — Next.js app in `.env-core/webui/`, served at http://127.0.0.1:7777 from the
  `nginx-webui` container; its API routes call the shell scripts (`.env-core/sh/system/webui/`)

A feature that exists in both must behave the same in both. User docs live in `.env-core/docs/`
and are shown inside the Web UI — a user-visible change updates them in the same change.

<!-- This file is always loaded. Topic detail lives in path-scoped rules — see the table below. -->

## Where AI rules live

`.claude/rules/`, loaded by path (`/memory` shows what is loaded):

| Rule                     | Loads when                                                        |
| ------------------------ | ----------------------------------------------------------------- |
| `workflow.md`            | always — how to work on this project, checks before a change ends |
| `debug.md`               | always — where to look first, what never ships, pointer to troubleshooting.md    |
| `design-verification.md` | editing `.env-core/webui/app/**` or CSS — measure UI, don't eyeball |
| `webui-design.md`        | editing `.env-core/webui/app/**` or CSS — themes, tokens, shared components, states |

## Skills

- `check-template-images` (`.claude/skills/`) — on request: checks the images in the
  `docker-env-template-<type>` repos against the version catalog, Docker Hub and end-of-life
  dates; applies only safe default bumps to clean local template clones, never commits

## Layout

```
setup.sh                     # installs the docker-env alias
.env-core/sh/autoloader.sh   # sources sh/core + sh/menus; project/ and system/ load on demand
.env-core/sh/core/           # shared helpers, constants, checks (ECHO_INFO / ECHO_ERROR …)
.env-core/sh/menus/          # terminal menus
.env-core/sh/project/        # per-site actions: database, docker, setup, tools
.env-core/sh/system/         # nginx-proxy, updates, webui bridge scripts
.env-core/sh/dev/            # local scratch — NOT sourced, NOT tracked (except README)
.env-core/webui/             # Next.js Web UI (app/, lib/, tests/, e2e/)
.env-core/tests/unit/        # shell unit tests (no Docker)
.env-core/docs/              # user docs (also rendered in the Web UI)
.env-core/data/              # runtime state (settings, catalog, backups) — gitignored
.env-core/system/            # generated nginx/env config — gitignored
<stack>/<domain>/            # the user's sites (wordpress/, php/, directus/ …) — gitignored
```

Templates come from separate `docker-env-template-<type>` repos; `.env-core/templates/` is
local WIP only and is gitignored.

## Commands

```bash
bash .env-core/shellcheck.sh             # shellcheck, warning level (Docker fallback if not installed)
bash .env-core/tests/unit/run.sh         # shell unit tests on macOS (BSD tools, bash 3.2)
bash .env-core/tests/unit/run-linux.sh   # same tests on Linux, inside the Web UI image (GNU tools, bash 5)
cd .env-core/webui && npm run lint       # ESLint
cd .env-core/webui && npm test           # Web UI unit tests (node --test)
cd .env-core/webui && npm run build      # production build
cd .env-core/webui && npm run test:e2e   # Playwright smoke tests against the running Web UI (read-only)
```

CI (`.github/workflows/ci.yml`) runs shellcheck + shell unit tests, then the Web UI lint, tests
and build.

## Hard rules

- Shell code must run on **bash 3.2 + BSD tools (macOS)** and **bash 5 + GNU tools (Linux, the
  Web UI container)**. No associative arrays, `mapfile`, `${var,,}`; wrap `stat`/`date`/`sed -i`
  differences in a helper (see `file_mtime`). `set -o nounset` is on after autoload — default
  every optional variable (`${VAR:-}`).
- Never touch the user's sites (`wordpress/`, `php/`, `directus/` …) or `.env-core/data/` unless
  the task is about them.
- Machine-wide Docker actions (stop all containers, prune images/volumes) affect more than
  docker-env — never run them without asking.
- Secrets (Web UI token, Git tokens, DB passwords) never go into logs, docs or test output;
  diagnostics redact them (`_diagnostic_redact`) — keep it that way.
