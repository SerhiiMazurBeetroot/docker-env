# Usage statistics

docker-env sends a small anonymous report once a day, so it is possible to know how many
people use it, which versions they run, and which site types matter. It is on by default,
like Directus telemetry, and easy to turn off.

## What is sent

```json
{
  "id": "3f2b6c1e-8a4d-4c7e-9b1a-5d6e7f8a9b0c",
  "version": "3.0.0",
  "source": "cli",
  "os": "darwin",
  "arch": "arm64",
  "sites": { "wordpress": 2, "nextjs": 1 }
}
```

| Field | What it is |
| --- | --- |
| `id` | A random id made on first use and kept in `.env-core/data/telemetry.json`. It is not derived from your machine, name or account. |
| `version` | docker-env version (`CORE_VERSION` in `setup.sh`) |
| `source` | `cli` from the terminal menu, `webui` from the Web UI |
| `os`, `arch` | Operating system and CPU type, as `uname` reports them |
| `sites` | How many sites of each type you have |

Never sent: site names, domains, paths, ports, database names, file contents, tokens,
or anything from inside a site. The server does not store your IP address.

The last report sent is in `.env-core/data/telemetry.json` (`lastReport`) and in the
Web UI under **Settings → Usage statistics**.

## When it is sent

- **Terminal:** at most once a day, in the background when the main menu opens. The menu never waits for it.
- **Web UI:** at most once a day, from the same daily job that refreshes the version list.

If the request fails, nothing happens and it is tried again the next time.

## Turn it off

Any one of these stops all reports:

- Terminal: **Settings → TELEMETRY**
- Web UI: **Settings → Usage statistics**
- In your shell profile: `export DOCKER_ENV_TELEMETRY=false`
- In your shell profile: `export DO_NOT_TRACK=1`

The Web UI runs in a container and does not see your shell profile, so the terminal saves
a shell opt-out the next time the menu opens; from then on the Web UI stops too. To turn
reports back on after removing the variable, use the Settings switch.

CI runs (`CI` set) never send. The first time a report would be sent, the terminal
shows a short notice about it.

The server side is in [.env-core/telemetry](../telemetry/README.md).
