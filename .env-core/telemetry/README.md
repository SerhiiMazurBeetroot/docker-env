# Usage statistics server

A Cloudflare Worker with a D1 database that receives the daily docker-env usage reports
(see [docs/telemetry.md](../docs/telemetry.md)). Users never run this; the maintainer
deploys it once. The free Cloudflare plan is enough.

## Deploy

```bash
cd .env-core/telemetry
npx wrangler login
npx wrangler d1 create docker-env-telemetry      # paste the printed database_id into wrangler.toml
npx wrangler d1 execute docker-env-telemetry --remote --file=schema.sql
npx wrangler secret put STATS_TOKEN               # any long random string, for reading stats
npx wrangler deploy
```

`wrangler deploy` prints the Worker address, for example
`https://docker-env-telemetry.<your-subdomain>.workers.dev`. Put the report URL into
`TELEMETRY_ENDPOINT_DEFAULT` in `.env-core/sh/core/telemetry.sh`:

```bash
TELEMETRY_ENDPOINT_DEFAULT="https://docker-env-telemetry.<your-subdomain>.workers.dev/v1/report"
```

Until that line has an address, docker-env sends nothing.

## Read the numbers

```bash
curl -H "Authorization: Bearer <STATS_TOKEN>" https://docker-env-telemetry.<your-subdomain>.workers.dev/v1/stats
```

| Field | Meaning |
| --- | --- |
| `installsEver` | Installs that ever sent a report |
| `active1d`, `active7d`, `active30d` | Installs that sent a report in that window |
| `newInstalls30d` | Installs whose first report is in the last 30 days |
| `webuiInstalls30d` | Active installs that also run the Web UI |
| `versions`, `os`, `arch` | Active installs by their latest report |
| `siteTypes` | Per site type: how many active installs have one, and how many sites in all |
| `daily` | Installs per day, last 30 days |

## What is stored

One row per install, per source (`cli` or `webui`), per day: day, install id, version, OS,
CPU type and site counts per type. No IP address or request header is stored. Rows older
than `KEEP_DAYS` (400) are deleted every night.
