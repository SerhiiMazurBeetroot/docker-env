# Repository layout

`ENV_DIR` is the git clone. Everything the toolbox owns sits in `.env-core/`. Created sites sit next to it, one folder per host.

```
docker-env/
├── setup.sh                 entrypoint and docker-env alias target
├── wordpress/dev.blog.local/   a created site (not part of the toolbox)
└── .env-core/
    ├── sh/                  bash: core, menus, project, system
    ├── system/              nginx, nghost compose stacks
    ├── data/                settings.log, instances.json (local, gitignored)
    ├── templates/           optional local project templates
    ├── webui/               Next.js dashboard
    ├── tests/unit/          fast shell unit tests
    ├── shellcheck.sh
    └── docs/                user guides and this developer section
```

## What each shell folder does

| Path | Loaded when |
| --- | --- |
| `sh/core/` | Every `./setup.sh` (autoloader) |
| `sh/menus/` | Every `./setup.sh` |
| `sh/project/` | First time a site action needs it (`load_project_modules`) |
| `sh/system/` | First time System / Web UI / healthcheck needs it (`load_system_modules`) |
| `sh/system/tests/` | **System → Run tests**, and only if `ENV_MODE=development` |
| `sh/dev/` | Never. Personal experiments. |

`common.sh` turns on `errexit` and `pipefail`. `nounset` starts after the autoloader finishes.

## Data files

| File | Role |
| --- | --- |
| `.env-core/data/settings.log` | `ENV_MODE`, `ENV_THEME`, `WEBUI_TOKEN`, git tokens |
| `.env-core/data/instances.json` | Sites the CLI and Web UI list |
| `.env-core/data/catalog.json` | Published versions for the create form (refreshed daily, see [catalog](catalog.md)) |
| `.env-core/data/catalog-refresh.log` | Log of that daily refresh |
| `.env-core/data/diagnostics.jsonl` | CLI errors, one JSON line each, tokens redacted (`record_diagnostic`) |
| `.env-core/data/webui-last-actions.json` | Last action result per site, shown on Web UI cards |
| `.env-core/data/limits/` | CPU and memory limits per site: `<name>.json` is what was picked, `<name>.compose.yml` is made from it before each `up` (`sh/project/tools/limits/limits.sh`) |
| `.env-core/data/services/` | Extra services per site: `<name>.compose.yml` (JSON) has the ones that are on, with their keys; every Compose command of the site reads it (`sh/project/tools/services/services.sh`) |
| `.env-core/system/nginx/.env` | Compose env for the proxy stack, including `WEBUI_TOKEN` |

`instances.json` is the source of truth for “which sites exist”. Docker state (running or stopped) is read from containers at list time.

Each site's row also keeps its `versions` (PHP, WordPress, Node.js, Next.js, Directus, Elasticsearch, Laravel), a copy of the version keys in the site's docker `.env`. docker-env writes it on create, adopt and version change, and fills it in once for older rows when the terminal menu starts (`instances_backfill_versions`). The Web UI site page reads versions, the database type and name, and the dump folder from here and from disk, never through the CLI, so its tabs open at once. A version changed by hand in a site's `.env` does not reach the row, so the site page keeps showing the old value: change versions on the site page instead, which updates both.
