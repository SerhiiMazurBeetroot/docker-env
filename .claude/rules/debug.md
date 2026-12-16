# Debugging

## Use what the project already has — never invent custom debug tooling

No new debug packages, logging frameworks or ad-hoc trace files. The places to look:

| Where                                  | What                                                        |
| -------------------------------------- | ----------------------------------------------------------- |
| Dozzle — http://127.0.0.1:7007         | live logs of every container                                |
| `docker logs nginx-webui`              | Web UI server (API routes, shell calls it makes)            |
| `docker logs nginx-proxy`              | routing / certificate problems for a `*.local` address      |
| `.env-core/data/diagnostics.jsonl`     | failed Web UI commands (secrets redacted)                   |
| `.env-core/data/crashes.json`          | container crashes seen by the Web UI                        |
| Browser console + network tab          | Web UI client errors, failed `/api/*` calls                 |

For a shell bug, run the function in isolation: `bash -x` on a small reproduction, or a unit
test in `.env-core/tests/unit/` — not `set -x` added to the real script.

## Never leave in the change

`set -x`, `echo "DEBUG …"`, stray `printf` dumps, `console.log` / `console.debug` in
`.env-core/webui`, a hardcoded token or test site name, or a temporary script outside
`.env-core/sh/dev/` (that folder is local scratch, not sourced, not tracked).

## Check the simple cause before the sophisticated one

1. Is the code you changed the code that runs? The Web UI in production mode serves the built
   image — edits show only after **Rebuild image**, or in **Develop mode** (`next dev`). A new
   folder in Develop mode restarts the dev server; wait for `New folder (…)` in its log.
2. Is the right container up? `docker ps` → `nginx-proxy`, `nginx-webui`, the site's containers.
3. Browser cache — hard refresh before theorising.
4. macOS vs Linux — the Web UI runs the shell scripts on Linux (GNU, bash 5); the terminal runs
   them on macOS (BSD, bash 3.2). A bug in only one front end is often this.
5. Only then: race conditions, Docker networking, DNS.

## Known failures

Before deep-diving into an error message, search `.env-core/docs/troubleshooting.md` for it
(ports, unpublished images, HTTPS / hosts, Web UI start and login). `<name>: unbound variable`
means an optional variable needs `${VAR:-}` (`nounset` is on after autoload).
