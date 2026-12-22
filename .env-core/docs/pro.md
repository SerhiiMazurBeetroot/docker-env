# PRO

docker-env is free and stays free. PRO is an optional plugin with extra features, unlocked
by a license. Without a license, nothing changes.

> **Developer only for now.** PRO is a WIP feature (`pro` in `.env-core/sh/core/wip_features.ids`):
> everything on this page exists only in development mode (`ENV_MODE=development` and a
> license with the `dev` feature, see [Getting started](getting-started.md#development-mode)).
> Otherwise there is no PRO menu, `/api/pro/…` answers 403, and an installed plugin is not
> loaded, even with a license. Remove `pro` from that file to open it to everyone: the
> license alone then decides whether the plugin runs.

## Add a license

You get a license file (`.json`) when you buy PRO. Add it in either place:

- Web UI: **Settings → License**, then **Choose file…** or paste its contents and **Save**
- Terminal: **1 System → License → 1 Add a license file**, then drag the file in

It is checked on this computer with docker-env's public key (nothing is sent anywhere) and
saved as `.env-core/data/license.json`, readable by you only. **Remove** takes it off again.
A license may have an end date; after it PRO features turn off until you add a new one.

## Install the PRO plugin

The plugin comes as two folders, which you put into your docker-env copy:

| Folder | What it is |
| --- | --- |
| `.env-core/pro/` | `manifest.json` and the terminal part (`sh/`) |
| `.env-core/webui/pro/` | The Web UI part (`ui.js`, `server.js`) |

Both are ignored by git, so updating docker-env keeps them. After installing or updating
the plugin, rebuild the Web UI (**1 System → Web UI → Rebuild image**, shown once the plugin is there) so it is built in.

With a license and the plugin, the main menu gets **5 PRO**, and the Web UI shows PRO
sections in Settings and on site pages, marked **PRO**. Settings → License and System →
License show the plugin's version. "Does not fit this docker-env" means one of them is
older than the other: update both.

## For plugin authors

The plugin talks to docker-env through a small, versioned contract: plugin API **1**
(`ENV_PRO_API` in `sh/core/pro.sh`, `PRO_API` in `webui/lib/pro.js` and
`webui/app/lib/pro.js`). A plugin built for another number is not loaded.

### Terminal

```
.env-core/pro/manifest.json   {"name": "docker-env-pro", "version": "1.0.0", "api": 1}
.env-core/pro/sh/**/*.sh      sourced after docker-env's own scripts, only with an active license
```

The scripts may define:

| Function | |
| --- | --- |
| `pro_menu` | Opened by main menu item **5 PRO** |
| `pro_menu_hint` | Optional: prints a short line shown next to that item |
| `pro_webui` | Optional: commands for the plugin's Web UI part, run with `webui_cli.sh pro <command> …` |

They can use everything docker-env's scripts use, and `license_has_feature <id>` for a
plan that unlocks only some features.

### Web UI

`.env-core/webui/pro/ui.js` is read by the browser and the server. Plain data; the
components it points to are client components:

```js
import Backups from "./Backups"; // "use client"
import TeamSettings from "./TeamSettings";

export default {
	api: 1,
	// Settings sections, at /settings/<id>
	settings: [{ id: "team", label: "Team", hint: "Share sites with your team.", Card: TeamSettings }],
	// Site page sections; Component gets { project, busy }
	siteTabs: [{ id: "backups", label: "Cloud backups", when: (project) => project.type === "wordpress", Component: Backups }],
};
```

`.env-core/webui/pro/server.js` is server only and answers `/api/pro/<path>`:

```js
export default {
	api: 1,
	name: "docker-env-pro",
	version: "1.0.0",
	async route(request, { path, license, hasFeature }) {
		if (request.method === "GET" && path.join("/") === "backups") return Response.json({ ok: true, backups: [] });
		return Response.json({ ok: false, error: "Not found" }, { status: 404 });
	},
};
```

docker-env checks first: signed in (as every `/api` route), a plugin that fits, and an
active license (403 otherwise). Ids already used by docker-env's own sections are skipped.

In the browser, `useLicense()` from `app/lib/license.js` gives the license
(`{ status, license: { email, plan, expires, features } }`) and `licenseHasFeature(value, id)`.

To run a shell command from `server.js`, use docker-env's own runner, which locks the site
and streams the output: `streamLockedCli(["pro", "<command>", domain], …)` from
`../lib/cli/stream.js`. It ends in the plugin's `pro_webui`. Both folders may use
docker-env's components and helpers (`../app/…`, `../lib/…`).

### Licenses

How licenses are made and signed: [.env-core/license/README.md](../license/README.md).
The check runs on the user's computer, so it keeps honest users honest. Anything that
must not be copied belongs on a server the plugin calls.
