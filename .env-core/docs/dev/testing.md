# Tests

Shell unit tests, Web UI tests and lint, the Web UI page smokes, and the Docker smokes. They do not replace each other.

## Unit tests

`.env-core/tests/unit/` exercises pure functions: hostname checks, `version_lt`, update-due dates, backup rotation, catalog lookups, archive filename parsing. No Docker.

```bash
./.env-core/tests/unit/run.sh
```

The same tests on Linux, the way the Web UI container runs the CLI (bash 5 and GNU `stat`, `date`, `sed`, `find`, where macOS has bash 3.2 and the BSD tools):

```bash
./.env-core/tests/unit/run-linux.sh
```

It runs `run.sh` in a throwaway container from the Web UI image (start the Web UI once to build it). The project is mounted read-only, with no network and no Docker socket, so the tests can not change your sites. Run both before a change to shell scripts: a command can behave differently on the two systems without failing. For example, GNU `stat -f` prints a file system report instead of rejecting the macOS form, which is why file times go through `file_mtime` in `core_helpers.sh`.

| File | Role |
| --- | --- |
| `bootstrap.sh` | Temp `DIR_DATA`, `TEST_RUNNING=1`, `unit_source` |
| `assert.sh` | `assert_eq`, `assert_true`, `assert_false`, summary |
| `run.sh` | Sources every `test_*.sh` and prints the summary |
| `run-linux.sh` | Runs `run.sh` on Linux in the Web UI image |
| `test_*.sh` | One area each |

`bootstrap.sh` points `ENV_DIR` at the clone root (three levels above `tests/unit`). Assertions that expect a failure still print the script’s own error lines. That is normal.

A failed assertion does not stop the run. Every `test_*.sh` runs and the summary counts all failures. Sourced scripts load `common.sh`, which turns `errexit` back on, so `unit_source` and `run.sh` turn it off again. Keep that if you change either file.

Add a case by sourcing the script with `unit_source "path/under/sh/file.sh"` and calling `assert_*`. Also source the files that define the helpers it calls (often `core/core_helpers.sh`): the real CLI loads every core file, a test loads only what it names. A "command not found" anywhere in the run counts as a failure in the summary, so a missing one shows up. Keep tests free of menus, `read`, and `docker`.

A test that sets project globals (`PROJECT_DIR`, `DOMAIN_FULL`, `PROJECT_ROOT_DIR`) should clear them at the end, because every test file shares one shell. `test_site_root_guard.sh` is an example.

## ShellCheck

```bash
./.env-core/shellcheck.sh
```

Warning level, bash dialect. It scans `.env-core/sh`, `.env-core/mkcert`, `setup.sh`, and `.env-core/tests/unit`. It skips `sh/dev`. If `shellcheck` is not installed, the script runs the `koalaman/shellcheck` image.

CI (`.github/workflows/ci.yml`) runs both commands on push and pull request. A third job runs the Windows tests (`run.sh windows …`) in a real Git Bash on Windows.

## Web UI tests and lint

From `.env-core/webui` (Node 24, the same major as the Web UI image):

```bash
npm ci
npm run lint
npm test
```

`npm test` runs `node --test` on `tests/**/*.test.mjs`. No browser, no Docker, no Next.js server. The suites cover:

| File | What it guards |
| --- | --- |
| `auth.test.mjs` | Token match, bearer/cookie, `settings.log` fallback, fail-closed without a token, sign-in sessions (sign-out, expiry, token change, hashes only), cross-site write check (`isCrossSiteWrite`) |
| `proxy.test.mjs` | `proxy.js`: 503 / login redirect without a token, 401 on a wrong token, public paths, 403 on an API write from another origin |
| `redirect.test.mjs` | Login page `?from=`: only a page of the Web UI, never another host or the login page |
| `guards.test.mjs` | Domain, service, container, option and bulk-scope checks before `webui_cli.sh`; secret redaction |
| `updates.test.mjs` | Updates page sorting, summary, reading `updates.json` |
| `updates-sections.test.mjs` | Updates page sections: addresses, menu counts, to do / good to know / up to date |
| `cli-output.test.mjs` | JSON and URL markers in CLI output, version choices |
| `crashes.test.mjs` | Crash alerts: which container exits count, crash loops, clearing, wording |
| `dev-folder-watch.test.mjs` | The Develop image's new-folder check (`app`, `lib`, `public` only) |

`tests/helpers.mjs` gives each test a temp `ENV_DIR` and restores env vars. `tests/register.mjs` maps `next/server` to `next/server.js`, which plain Node ESM needs and the Next.js bundler does not.

`npm run lint` is ESLint 9 with `eslint-config-next` (`eslint.config.mjs`). ESLint stays on 9 until the plugins inside `eslint-config-next` support 10. `react-hooks/set-state-in-effect` is an error: read browser settings with `createStoredValue` (`app/lib/storedValue.js`, built on `useSyncExternalStore`), derive values that follow a prop while rendering, and set state from a fetch in its promise callbacks.

The CI `webui` job runs install, lint, tests and `npm run build`.

## Web UI page smokes

`npm run test:e2e` (Playwright, `playwright.config.mjs`, tests in `e2e/`) opens the **running** Web UI in your installed Google Chrome and checks every page at 400, 800 and 1440 px wide:

- the main pages (Sites, System, Docs, and Updates and the developer docs in development mode) show their header;
- every Settings section, and every section tab of every site page, opens;
- the login page names the menu item that shows the token, has a readable **Sign in** button and shows a failed sign-in (the answer is made up, nothing is sent);
- **Health** on System opens its whole list of checks and closes it again;
- on a phone, a docs page starts on the first screen, and its guide list and **On this page** list open, lead to the right place and close;
- the ⌘K command palette opens (shortcut and Search button), finds a settings section and a site by typed words, keeps recent commands, moves with the arrow keys, and fits a 400 px screen. It never runs site actions, so your sites are not touched;
- a theme and layout choice on Settings → Appearance applies, survives a reload and reaches another open tab, and the accent colour, narrow sidebar, reduced motion and glow switches apply and survive a reload, and the sidebar's own button collapses and expands it (in Playwright's own browser profile, not yours);
- nothing on a page sticks out past the right edge, the page does not scroll sideways, there are no uncaught errors, console errors, failed requests to the Web UI, or Next.js error overlay.

```bash
cd .env-core/webui
npm run test:e2e
npx playwright test -g "400px"          # one width
npx playwright test -g "site wp-test"   # one site
```

They read the sign-in token like the server does (`WEBUI_TOKEN`, then `.env-core/data/settings.log`) and send it as an `Authorization: Bearer` header, so a run leaves no sign-in session behind. `WEBUI_URL` points them at another address (default `http://localhost:7777`). They only look: no test starts, stops or changes a site, so they are safe to run against your own sites. The site list comes from the Web UI, so a new site or section is covered without changing the tests. Nothing is downloaded: Playwright drives the Chrome you have (`channel: "chrome"`). Results go to the system temp folder, not into the project, so the Develop image's dev server is not restarted by them (see `dev-folder-watch.js`).

They need a running Web UI and Chrome, so CI does not run them. Run them after a layout change; in Develop mode the first run is slower while each page compiles.

## Docker smokes

`sh/system/tests/` (`tests_actions`, `tests_new_projects`, `tests_helpers`) creates real sites. They need Nginx, images, and an interactive session. They load only in development mode from **System → Run tests**. Do not call them from the unit runner.
