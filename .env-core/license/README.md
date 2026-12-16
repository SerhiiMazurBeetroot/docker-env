# PRO licenses

A PRO license is a small signed file. docker-env checks it offline, in the terminal
(`sh/core/license.sh`) and in the Web UI (`webui/lib/license.js`), with the public key in
this folder. Users never run anything here; the maintainer sets it up once and then makes
one license per customer.

What a license unlocks is the PRO plugin, installed separately (see
[docs/pro.md](../docs/pro.md)).

## Set up (once)

```bash
.env-core/license/keygen.sh
```

It writes the private key to `~/.docker-env-license/private.pem` (outside the repository:
keep it safe and backed up, never commit it) and the public key to
`.env-core/license/public.pem`. Commit `public.pem`. Until it is there, docker-env accepts
no license and says "licenses not set up in this copy".

Making a new key pair later invalidates every license made with the old one.

## Make a license

```bash
.env-core/license/issue.sh --email customer@example.com --expires 2027-12-31
```

| Option | Default | |
| --- | --- | --- |
| `--email` | (required) | Shown to the customer in Settings → License |
| `--plan` | `pro` | A name, for you |
| `--expires` | a year from today | `YYYY-MM-DD` (valid through that day, UTC) or `never` |
| `--features` | `*` (everything) | Feature ids separated by commas, for a plan that unlocks only some |
| `--key` | `~/.docker-env-license/private.pem` | |
| `--out` | `~/.docker-env-license/issued/docker-env-license-<name>-<id>.json` | the folder is made readable by you only |

Send the file to the customer. They add it in **Settings → License** or **System → License**.

## A developer license

Development mode (`ENV_MODE=development`) turns on only with a license that lists `dev` by
name; `*` does not include it, so no customer license turns it on. Make one for yourself:

```bash
.env-core/license/issue.sh --email you@example.com --features 'dev,*' --expires never
```

`dev,*` also unlocks every PRO feature; use `--features dev` for development mode alone.

## The file

```json
{
  "payload": "<base64 of the license JSON>",
  "signature": "<base64 ECDSA P-256 signature (SHA-256) of the payload bytes>"
}
```

The license JSON: `{"v":1,"id":"lic_…","email":"…","plan":"pro","issued":"2026-12-12","expires":"2027-12-12","features":["*"]}`.
ECDSA P-256 is used because every `openssl` (also macOS's LibreSSL) and Node can check it.

The check runs on the user's computer in code they can read, so it keeps honest users
honest; it can be patched out. PRO features that must not be copied belong on a server.
