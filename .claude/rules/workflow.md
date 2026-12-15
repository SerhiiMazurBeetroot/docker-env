# Workflow — how to work on this project

A mature codebase with strong conventions. Follow them — do not invent.

## Before writing code

- Read the relevant existing files first — never assume structure
- If unsure about a pattern, open the nearest similar file and copy its approach (a menu → the
  next menu in `sh/menus/`; an API route → a sibling in `webui/app/api/`)
- A feature in the terminal menu usually has a Web UI twin calling the same script
  (`sh/system/webui/webui_*.sh`) — check both before changing behaviour, keep them in step
- Shared logic lives in `sh/core/` (shell) or `webui/lib/` (Web UI) — reuse a helper before
  writing a new one

## Before changing a site's database or files

- The user's sites are real work. Back the database up first (the same backup the Stop action
  makes) before any change that touches it — never edit a site's DB or files as a side effect

## Git flow

- `develop` is the integration branch; `master` is the release branch
- Feature branches (`feature/*`) are cut from `develop` and merge back into `develop`
- Never `git push --force` to `develop` or `master`
- **Do not commit or push.** The maintainer commits. When a change is ready, give a commit plan:
  which files go in which commit, with a message in the project format:

  ```
  TYPE | scopes | what changed, in user terms
  ```

  `TYPE` is one of `ADD`, `UPDATE`, `FIX`, `REFACTOR`, `CLEANUP`; scopes are from `sh`/`shell`,
  `webui`, `docs`, `tests`, `git`. Example:
  `FIX | webui | the error popup on site cards fits narrow screens`

## Scope control

- Implement only what was asked — nothing more
- If you spot something broken outside the current scope — report it, do not silently fix it
- One task = one commit-ready change
- State explicitly any assumption you made about the codebase

## Before a change is done

Run what covers the files you touched (CI runs all of it):

| Touched                    | Run                                                              |
| -------------------------- | ---------------------------------------------------------------- |
| `*.sh`, `setup.sh`         | `bash .env-core/shellcheck.sh` + `bash .env-core/tests/unit/run.sh` |
| shell helpers using `stat`/`date`/`sed`/`find` | also `bash .env-core/tests/unit/run-linux.sh` |
| `.env-core/webui/**`       | `npm run lint` + `npm test` (in `.env-core/webui`)               |
| Web UI pages / components  | also `npm run build`, and measure it — see `design-verification.md` |

- New shell helper → a `test_*.sh` in `.env-core/tests/unit/`; new Web UI lib/API logic → a
  `*.test.mjs` in `.env-core/webui/tests/`
- User-visible change → update the matching page in `.env-core/docs/`
- No `TODO` / `FIXME` and no debug output in the change (see `debug.md`)
- Report which checks ran and their result; if one was skipped, say so
