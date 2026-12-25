# Web UI

The dashboard lists sites from `.env-core/data/instances.json` and runs the same start / stop / rebuild / create / delete scripts as the CLI.

URL: [http://127.0.0.1:7777](http://127.0.0.1:7777) (localhost only, port **7777**).

## Sign in

The dashboard asks for a token on `/login`.

1. In the CLI, open **System → Web UI → Sign-in token**
2. Copy the `WEBUI_TOKEN` value
3. Paste it on the login page

The token is created the first time that menu item runs, or the first time the Web UI starts. It is also written into `.env-core/system/nginx/.env` so the container can read it.

Signing in keeps you signed in on that browser for 30 days. The browser keeps a sign-in session, not the token: **Sign out** in **Settings → Web UI sign-in** ends that session on the server, so a copy of the cookie stops working too. A new `WEBUI_TOKEN` signs out every browser. Sessions are listed, as hashes only, in `.env-core/data/webui-sessions.json`; deleting that file also signs everyone out.

With no token set, the dashboard refuses every page and API call (the API answers `503`). The Web UI container controls Docker, so it never runs open. Create the token from the menu above, then restart the Web UI.

Actions (anything that changes a site or a setting) are taken only from the Web UI's own page. A request from another page answers `403`, even another local service on `127.0.0.1` such as Dozzle or a site's dev server, and even though your browser would send the sign-in cookie with it. Scripts that call the API with `Authorization: Bearer <token>` are not affected; send their body as `Content-Type: application/json`.

If the login page rejects a token you just copied, restart the Web UI (**System → Web UI → Stop**, then **Start**) so the container picks up the new value.

## Start and stop

Starting Nginx already tries to start the UI. To control it from the CLI, open **System → Web UI**. The menu lists only what fits the current state:

- running: **Open in browser**, **Stop**, **Sign-in token**
- stopped: **Start**, **Sign-in token**

Start will start the Nginx stack first if `nginx-proxy` is down.

Stop only stops the `nginx-webui` container. Nginx, mkcert, and Dozzle keep running.

If Start says the UI is already running, use the printed URL. Do not treat “already running” as a failure.

## What it can do

- Press **⌘K** (Ctrl K on Windows and Linux), or **Search…** in the sidebar (the magnifier on phones), to jump anywhere or run an action by typing: a site (`wp-test`), one of its sections (`wp-test database`), a page (`system`, `new site`), a settings section (`settings alerts`), or a site action (`restart wp-test`, `share test-next`, `snapshot php-test`). Words can come in any order and can be the start of a word. ↑ ↓ move, Enter opens or runs, Esc closes. With nothing typed it lists your last few commands first. Actions offered follow the site's state (Start for a stopped site, Stop and Restart for a running one). Delete is not in the palette. A running site's [own commands](getting-started.md#your-own-commands) from its `.docker-env.yml` are there too (`flush wp-test`). An action chosen on Settings or Docs opens the site's page and runs there, with progress in the console.
- Search sites, and narrow the list by status (All, Running and Stopped; **More** holds Building, Unused, Archived and Not managed, each only while something is in that state, and takes the name of the one you pick) and by type (pick any number in **Type**). While a filter is on, a line under the toolbar shows how many sites are hidden and lets you remove each filter. Filters are saved in the browser.
- See live totals by the title: sites running, containers up (not on phones), CPU and memory. Hover CPU or memory for the last 5 minutes. CPU charts start at a 0–10% scale and grow to 25, 50 and 100%, then by whole cores, so an idle site shows a line at the bottom; the scale is written under the chart.
- **Start / stop** starts or stops several sites at once; **View** groups the list by type
- Start, restart, rebuild, stop, delete a project
- Take snapshots of a site (files and database) and restore them from the site page's **Snapshots** tab
- Fetch, pull and push a site's Git repository (GitHub, GitLab) from the site page's **Git** tab
- Export a site into one file (files, database, versions) and import it on another computer
- Share a running site through a temporary public https link, to show a client or receive webhooks (off until turned on in **Settings → Share links**)
- Get an alert when a site's container crashes (see [Crash alerts](#crash-alerts))
- Check this computer's setup, docker-env's own services, Docker and docker-env's storage on **System** (see [System page](#system-page))
- Change how the Web UI looks and behaves, its tokens and updates on **Settings** (see [Settings page](#settings-page))
- Developers ([development mode](getting-started.md#development-mode)): add a PRO license in **Settings → License** (see [PRO](pro.md)); with the PRO plugin, its sections show in Settings and on site pages, marked **PRO**
- See when a stopped site was last used: its card says "used 3 weeks ago", in amber once it has gone unused for 30 days, and the site page has a **Last used** row in **At a glance** on its Overview. **Status → More → Unused** lists those sites, to find ones to delete or export. "Used" means started or stopped, from the terminal or the Web UI, or seen running by the Web UI (checked every 10 minutes while a page is open). The times are kept in `.env-core/data/last-used/`, one empty file per site. A site made before docker-env kept this gets an estimate once, from when its files last changed; the tooltip says so until the site is next started or stopped.
- Click a card (anywhere but its buttons and links) to open the site page; the name has a `›` to show it. Each card shows the site type as a tile with the software's logo in one color (WordPress, Bedrock, PHP, Next.js, Directus, Elasticsearch, Laravel; other types show their initials), its address and versions (for example `7.1.5 · PHP 8.5` on a WordPress site), its status as the card's left edge (green running, amber busy, red unhealthy or crashed, grey stopped), CPU and memory while it runs, and **Start / Stop**, **Open** and **Admin** (WordPress and Bedrock sign you in). The **⋯** menu has Restart, Rebuild, Clone…, Database, Containers and logs, Site page and Delete. Comfortable cards (Settings → Appearance) also list the containers and links: a container's name opens its log, and the buttons beside it open it in Dozzle and start or stop just that container. On the other layouts they are on the site page.
- Toggle extra `/etc/hosts` names when the container can write the hosts file
- Open container logs in Dozzle
- Create a new project with **New site** (same types as the CLI). Work-in-progress types are listed only when `ENV_MODE=development` and are marked **dev**. Version fields list the published releases in `.env-core/data/catalog.json`. The Web UI refreshes that file once a day. Leave a field on Default to use the type’s default version. A version that is not in that file is rejected before Docker starts.
- Read these guides on **Docs** (`/docs`). **Find in docs…** over the list of guides finds a guide or one of its sections by name; Enter opens the first result, Esc clears it. A group of guides folds when you click its title. Longer pages have an **On this page** list of their sections: beside the text on wide screens, where it marks the section you are reading, above the text on narrower ones. **Previous** and **Next** under the text open the neighbouring guides. On phones the list of guides is closed above the text; tap it to pick another guide

### Containers docker-env does not manage

**Status → More** gets a **Not managed** entry when containers run next to your sites that no site and no docker-env service owns: they are on the `dockerwp` network, or were started from a folder inside docker-env. Such containers can hold a port or a host name a new site needs, without showing anywhere else, so an amber dot on **More** and on the entry marks it while any of them runs. Pick it to see, in place of the site cards, each group (one per Compose project): its folder, its containers, their images and the ports they publish. The search box then searches group, folder, container and image names.

- **Stop** stops the group's running containers. Nothing is removed; start them again with `docker start` or from their folder.
- **Add to my sites** appears when the group is a docker-env site folder that lost its row in the site list, for example `nextjs/dev.shop.local/docker`. It writes the row from the site's own `.env` (name, ports, database), and the site shows as a card again. The folder and the containers are not changed. It is refused when the name or port is already used by a site in your list, when the folder has no `.env`, or when the containers are not named `<site>-…`.

Containers that have nothing to do with docker-env (another project on its own network, outside the docker-env folder) are not listed.

### Database tools

Sites with a database (WordPress, Bedrock, Laravel, Directus) have a **Database** tab on their site page (`/?site=<name>&tab=database`). **Database** in the card's **⋯** menu and the **Database** panel on the page's Overview open it. It has three sections.

**Backups**

- **Back up now** saves a copy of the database as `dump-<db>-<date>.sql` in the site's dump folder (`wp-database/` for WordPress, `database/` for the others). The date is in your computer's time zone, the same as a backup from the terminal. The Web UI picks the zone up when the Nginx proxy starts (`WEBUI_TZ` in `.env-core/system/nginx/.env`); if it can't find one, it uses UTC.
- **Stop** (on a card, on the site page or in **Stop all**) also makes a backup first, as **Stop** does in the terminal, so the latest copy is never older than the last time the site ran. A site without a database, or whose database is not running, is just stopped; if the backup fails, the console says so and the site stops anyway. On a WordPress site, Stop also removes the Docker volume with WordPress core; the next start fills a new one from the image. `wp-content` and the database are kept, but edits made by hand to `wp-config.php` or other core files inside the container are not.
- **Upload a dump** adds a `.sql` or gzip-compressed `.sql.gz` file from your computer to that folder. PostgreSQL sites (Directus) also take a `.dump`: a `pg_dump` custom-format (`-Fc`) or tar-format (`-Ft`) file, as made on a server with `pg_dump -Fc`. MySQL sites do not list or accept `.dump` files. A name that is already taken gets a `-1`, `-2`, … suffix. A `.sql.gz` that is not really gzip-compressed is refused.
- **Saved copies** lists the files, newest first. **Restore** replaces the site's database with that copy after you confirm. The download and trash icons save or remove the file. A `.sql.gz` is checked and unpacked to a temporary file for the restore, which is removed afterwards, so the disk needs room for the unpacked size while it runs. A `.dump` is restored with `pg_restore`, without the owners and grants of the server it came from, so a dump from staging or production does not fail on roles that do not exist here: everything belongs to the site's database user. `pg_restore` in the site's PostgreSQL container must be the same major version as the `pg_dump` that made the file, or newer.

**Search & replace** changes a piece of text everywhere in the database, for example `https://example.com` to `https://dev.blog.local` after restoring a copy from another server. **Review change** shows what will happen before you confirm. WordPress uses `wp search-replace`, so serialized data stays valid.

**Activity** lists the recent tasks run on the site, newest first, with their time, how long they took, and their full output. A running task shows its output live. Restore and search & replace switch to this tab when they start. The list is kept in this browser, so it survives leaving the page and reloading it: the last 20 tasks per site, each log cut to its last 20,000 characters. **Clear** removes a site's list. Reloading or closing the page does not stop a running task: it runs to the end on the server. When you come back to the tab, a task that is still running shows its output so far and keeps updating, and one that ended meanwhile shows its result. Only if the Web UI itself restarted in between is the result unknown; the entry then says so.

On the other tabs, a bar under the tabs shows the latest task and whether it worked. **View log** opens it in Activity. Back up, restore and search & replace need the site to be running. A restore first saves the current database as a new backup; if that fails, nothing is restored. Each new backup keeps the newest 5 backups in the folder (set `BACKUP_KEEP` to change it) and removes older ones. Only files named like a backup (`dump-<db>-<date>.sql`) count, so [scheduled copies](#scheduled-backups) are not among them: uploads, terminal exports with a name of their own such as `db.sql`, and anything else in the folder are never removed.

The Console panel streams CLI output. On a phone, close it with the **X** in the top-right of that panel. **Settings → Console and logs → Open on actions** controls whether Start/Stop/Rebuild (and similar) open that panel automatically. Opening a service’s logs still opens it.

### Scheduled backups

The Web UI also backs up the database of every running site on a schedule: every 6 hours, keeping the newest 8 copies per site. It is on until you turn it off in **Settings → Scheduled backups**, which also sets how often (1, 3, 6, 12 or 24 hours) and how many copies to keep (1 to 50). In the terminal, the same settings are in **1 System → Settings → Scheduled backups**.

- A copy is saved as `dump-<db>-<date>-scheduled.sql` in the site's dump folder and listed in **Saved copies** with a **Scheduled** tag, so you restore it like any other. A line under the heading says when the next one is due.
- Scheduled copies are counted and removed on their own. They never push out the backups that **Stop** and **Back up now** make, and those never push out scheduled copies.
- A database that has not changed since the last scheduled copy gets no new file. That copy's time moves to now instead, so the next backup is one interval later. This works for MySQL and MariaDB sites. A PostgreSQL (Directus) dump carries its own times, so every scheduled backup of it is kept.
- Only running sites are backed up. A stopped site is never started for it, and a site busy with another task (a restore, search & replace, a clone) is backed up on the next round. Sites are backed up one after another.
- The schedule runs inside the Web UI's server, checking every 5 minutes, so it works while the Web UI is running, also with no page open. The terminal's **Scheduled backups** says when the Web UI is not running.
- A failed scheduled backup shows in the bar under the site page's tabs and in **Settings → Diagnostics**. **Activity** lists only the tasks you start in this browser, so scheduled backups are not in it. While one runs (usually a few seconds), other actions on that site say "An action is already running"; try again when it ends.

If the site's repository commits its dump folder, add `*-scheduled.sql` to its `.gitignore`.

### Debug with Xdebug

PHP sites (WordPress, Bedrock, PHP, Laravel, and the WordPress part of WordPress + Next.js) have an **Xdebug** switch in **At a glance** on their Overview. While it is on, PHP stops at the breakpoints you set in your IDE, and the site's card shows an **Xdebug** tag. In the terminal: **3 Sites → pick the site → More → 12 Xdebug**.

- **The first time** on a site made before docker-env had this, its image has no Xdebug yet. Turning it on asks first, then adds a marked block to the site's Dockerfile (`# docker-env: xdebug (begin)` … `(end)`) and rebuilds the site once, which takes a few minutes. If the rebuild fails, the Dockerfile and `.env` are put back and the site is rebuilt as it was. Sites made from a current template already have Xdebug in their image.
- **After that**, on and off take seconds: docker-env writes `XDEBUG_MODE=debug` or `XDEBUG_MODE=off` in the site's `.env` and recreates only the app container. Off, Xdebug does nothing and costs nothing.
- **Every request** is debugged while it is on, with no browser extension needed. When your IDE is not listening, a page is about a millisecond slower and nothing is logged. To debug only requests that ask for it, add `XDEBUG_CONFIG="start_with_request=trigger"` to the site's `.env`, then use a browser extension or `?XDEBUG_TRIGGER=1`.
- docker-env's own PHP commands in the site (WP-CLI during setup, search & replace, one-click admin, Laravel setup) run with Xdebug off, so they never stop at a breakpoint. Commands you run yourself in the container's shell are debugged.

**Set up your IDE** to listen on port **9003** (Xdebug 3's default), and map the container's folder to the site's folder. The Overview shows the mapping while Xdebug is on, with a copy button. For WordPress it is `/var/www/html/wp-content` → `<site>/wp-content`.

- VS Code (PHP Debug extension), in `.vscode/launch.json`: `{"name": "Listen for Xdebug", "type": "php", "request": "launch", "port": 9003, "pathMappings": {"/var/www/html/wp-content": "${workspaceFolder}/wp-content"}}`
- PhpStorm: **Settings → PHP → Servers**, add one named like the site's address (`dev.blog.local`), turn on **Use path mappings**, map the folder, then **Start Listening for PHP Debug Connections**.

Xdebug reaches your computer as `host.docker.internal`, which Docker Desktop (macOS, Windows) provides. On Linux, the app service in the site's `docker-compose.yml` needs `extra_hosts: ["host.docker.internal:host-gateway"]`. Current templates have it; add it by hand to a site made before.

### CPU and memory limits

A site that runs away (an endless loop in a Node.js script, an Elasticsearch index that keeps growing) can take all the CPU and memory Docker has and freeze the whole computer. **Settings → CPU and memory limits** on the site page sets the most it may use: pick a value for **CPU**, **Memory** or both, then **Apply**. In the terminal: **3 Sites → pick the site → More → 13 CPU and memory limits**. Sites have no limits until you set them.

- **The limit is for each container**, not for the site as a whole, because that is what Docker can limit. A site with a web server and a database limited to 2 GB can use up to 4 GB together.
- **Applying** makes the site's containers again, with no rebuild: the site is down for a few seconds. Its files, database and volumes are kept, and a container you stopped stays stopped. On a stopped site, the limits are used from the next start. If the containers do not start with the new limits, the old ones are put back.
- **CPU** over the limit only slows the container down. **Memory** over the limit stops the container's process: the site restarts it, and a crash alert may say "out of memory". Then pick a higher limit. For WordPress, 1 GB is usually enough; give Elasticsearch 2 GB or more.
- **The choices** are smaller than what Docker has here (**System → Docker** shows that). To give Docker itself more or less, use the settings of Docker Desktop or OrbStack.
- **The site's own files are not changed.** The limits are in `.env-core/data/limits/`, and docker-env adds them whenever it starts, rebuilds or updates the site. If you run `docker compose up` in the site's folder yourself, they are not used until docker-env makes the containers again. Clones and exports do not carry them, and deleting the site removes them.
- A service whose compose file already sets `cpus`, `mem_limit` or `deploy.resources.limits` keeps that value. Limits can not be set for a site whose `.env` sets `COMPOSE_FILE`: put them in its compose files.

### Extra services

Any site can get more containers than its type has. **Containers → Extra services** on the site page has a switch for each. In the terminal: **3 Sites → pick the site → More → 14 Extra services**.

| Service | What it is | From the site's code | In the browser |
| --- | --- | --- | --- |
| Memcached | Cache in memory | `<site>-memcached:11211` | – |
| Meilisearch | Search engine | `http://<site>-meilisearch:7700` | `https://{DOMAIN_FULL}.meilisearch` |
| MinIO (Silo) | S3 file storage | `http://<site>-minio:9000` | `https://{DOMAIN_FULL}.minio` |
| Adminer | Database page for MySQL, MariaDB and PostgreSQL | – | `https://{DOMAIN_FULL}.adminer` |

- **Turning one on** downloads its image the first time, then starts only that container: the rest of the site keeps running. From then on it starts, stops and is rebuilt with the site, and the site's [CPU and memory limits](#cpu-and-memory-limits) count for it too. On a stopped site it starts with the next start. If it does not start, it is turned off again.
- **How to connect** is under each service that is on: its address for the site's code, and its key or password, made for this site. `docker-env describe` shows the same. docker-env does not change your code or `.env`.
- **Addresses** go into the hosts file, like phpMyAdmin's. If that fails, use **Add extras** on the site's card.
- **Turning one off** removes its container. The data of Meilisearch and MinIO stays in a Docker volume, so it is there when you turn the service on again, but the service then gets a new key. Deleting the site deletes the data.
- **Memcached** needs PHP's `memcached` extension, which docker-env's images do not have. Add it to the site's Dockerfile and rebuild the site. In a WordPress or PHP site made from a Debian image: `RUN apt-get update && apt-get install -y libmemcached-dev zlib1g-dev && pecl install memcached && docker-php-ext-enable memcached`.
- **MinIO**: its own images are no longer published, so docker-env uses [Silo](https://silo.pgsty.com), a fork with the same settings that is not made by MinIO, Inc. The address opens its console; sign in with the access key and the secret key. The site starts with a private bucket of its own name. In an S3 library, use the endpoint above, region `us-east-1` and path-style addresses.
- **Adminer** is for sites with a database, and opens on it. Sign in with the site's database password (`docker-env describe`).
- **The site's own files are not changed.** The services are in `.env-core/data/services/`. If you run `docker compose` in the site's folder yourself, it does not know them. Clones, exports, snapshots and archives (ZIP) do not carry the services or their data; `.docker-env.yml` does carry the list of services (see [the same site on another computer](getting-started.md#the-same-site-on-another-computer)).
- A site whose `.env` sets `COMPOSE_FILE` can not have them: add the service to its compose files.

### One-click WP Admin

On a WordPress or Bedrock site page, **Admin** opens wp-admin already signed in as the site's first administrator, with no login form. Each click makes a one-time link that works once, within 60 seconds:

- docker-env puts a small script, `docker-env-login.php`, into the site's WordPress core folder. On a WordPress site that is a Docker volume, not `wp-content` or anything else in your project. On a Bedrock site it is `app/web/wp`, which Composer installs and Bedrock's `.gitignore` leaves out, so the script never shows in your Git changes.
- It stores only a hash of a random token in the site's database, as a WordPress transient that expires after 60 seconds.
- The new tab opens the script with the token: it checks the token, deletes it, signs you in, deletes itself and goes to wp-admin. So the script only exists between your click and the sign-in; the next click writes it again. A bad or expired link leaves it in place.

If the link can not be made (the site is still starting, or has no administrator), the tab opens the normal wp-admin login instead and the reason shows under the button.

### Clone a site

**Clone…** in the site page's **⋯** menu makes a new site from this one: same type, versions and database table prefix (and a WordPress multisite stays one), a copy of its content, its own name and address. Enter the new name (it suggests `<name>-copy`) and click **Clone site**. Progress shows in the console, and the new site's page opens when it is done. The original keeps running and is not changed.

| Site type | What is copied |
| --- | --- |
| WordPress | `wp-content` (themes, plugins, uploads) and the database |
| Bedrock | the `app` folder (the new site keeps its own `app/.env`) and the database |
| PHP | the `app` folder |
| Next.js | the project files, not `node_modules` or `.next`; the image is rebuilt so its packages install |
| Directus | the `backend` folder (uploads, extensions) and the database |

Elasticsearch sites can not be cloned: their data is in a Docker volume, not in files.

In the terminal: **3 Sites → pick the site → More → 6 Clone site**. It asks for the new name (Enter takes `<name>-copy`) and runs the same steps, with the progress in the terminal.

How it works: the database gets a fresh backup first (so the site must be running), then the new site is created the normal way (ports, certificate, hosts entry). Its content is replaced with the source's, the backup is restored into it, and the old address (`dev.blog.local`) becomes the new one (`dev.blog-copy.local`) everywhere in the database. A version the source uses that is no longer offered falls back to the default, with a warning. If a step fails after the new site exists, it is deleted again.

### Snapshots

The **Snapshots** tab on a site page saves the site as it is now, to go back to it later: before a plugin update, a migration or an experiment. Type a name (optional, for example `before plugin update`) and click **Take snapshot**. A snapshot holds the same content Clone copies (see the table above): `wp-content` and the database for WordPress, and so on. Elasticsearch sites have no snapshots.

**Restore** puts the files and the database back as they were. Files made since then are removed, and the database is replaced. Before it starts, the current state is saved as an automatic snapshot named "Before restoring …", so a restore can be undone. Clear **Save the current state first** to skip that. A restore keeps the site's Docker settings and versions. When they changed since the snapshot (for example PHP 8.2 then, 8.4 now), the tab and the console say so. A Next.js site is rebuilt when the restore changes `package.json` or a lock file; a Directus site is restarted.

Taking or restoring a snapshot of a site with a database needs the site running. Progress shows in the console.

Snapshots are kept in `.env-core/data/snapshots/<name>/`, outside the site's files, so git, Clone and ZIP archives do not pick them up. Each one is a folder with `files.tar.gz`, `database.sql.gz` and `snapshot.json`. Deleting a site keeps its snapshots: a new site with the same name and type can restore them (the old address in the database becomes the new one). Delete snapshots you no longer need with the trash button; the tab shows how much space they take.

In the terminal: **3 Sites → pick the site → More → 7 Snapshots** lists them, and takes, restores or deletes one, with the same steps.

### Git

The **Git** tab on a site page shows the site's repository: the branch and its upstream, how many commits wait to be pushed or pulled, files changed and not committed, the last commit, and the remote (with a link to the repository on GitHub or GitLab). The repository is the site's folder, or its content folder (`wp-content`, `app`, `backend`) when only that one has `.git`. A new site has no repository of its own: it is made from a template on GitHub, but the template's history is not kept. Run `git init`, or clone your project's repository, to see it here.

- **Fetch** gets the remote's new commits and branches, so the push and pull counts are current. The tab reads no network on its own; it says when the last fetch was.
- **Pull** brings the upstream's new commits, fast-forward only. It waits while changed files are not committed, and stops when both sides have new commits: merge or rebase in a terminal.
- **Push** sends the branch's commits to its upstream. The first push of a new branch sets the upstream. It is never forced: when the remote has commits you do not have, pull first.

Commits are made in your editor or a terminal, as before. Progress shows in the console.

For `github.com` and `gitlab.com` a saved token is used. Save it in **Settings → Git accounts**: paste a GitHub or GitLab token and click **Save**. It is checked with GitHub or GitLab first (a token they refuse is not saved), then kept as `TOKEN_GITHUB` or `TOKEN_GITLAB` in `.env-core/data/settings.log`, readable by you only. The page never shows a saved token again, only its last four characters; **Replace** and **Remove** change it. GitHub needs a fine-grained token with *Contents: Read and write* on the repositories (or a classic one with `repo`); GitLab needs `read_repository` and `write_repository`. The terminal uses the same tokens (**3 Sites → pick the site → More → 3 Git → 5 Repo access**). The Web UI runs in a container without your SSH keys, so a remote like `git@github.com:owner/repo.git` is reached over HTTPS with that token, for that one command: the repository's settings are not changed. The token goes through git's askpass, never into a URL or `.git/config`. Without a token, **Push** is off for GitHub and GitLab (they never take a push without signing in), Fetch and Pull work only for public repositories, and an SSH remote can not be used from the Web UI; the tab says how to fix it. Other hosts get no token: an HTTPS remote that needs no sign-in works, others need a terminal.

### Export and import a site

**Export…** in the site page's **⋯** menu packs the site into one file, `<name>-<date>-<time>.docker-env.tar`, to move it to another computer or keep as a copy. It holds the same content Clone copies (see the table above), the database, and the site's type, versions, database table prefix and WordPress multisite setting. Click **Export now**; progress shows in the console, then the file is listed with **Download** and **Delete**. A site with a database must be running. Exports are kept in `.env-core/data/exports/`, outside the site's files.

**Import from a file…** at the bottom of **New site** makes a site from such a file, on this computer or another one with docker-env. Choose the file; the name is filled in from it (change it to keep both sites). **Import site** uploads the file, then creates the site the normal way with the exported versions (a version that is no longer offered falls back to the default, with a warning), table prefix and multisite setting (the last two are read from the database when the file was made by an older docker-env), puts back its files and database, and changes the old address in the database to the new one. The new site's page opens when it is done. If a step fails after the new site exists, it is deleted again. The uploaded file is removed when the import ends.

The file is a plain tar with three parts: `site.json` (type, versions, table prefix, multisite, address, format version), `files.tar.gz` and `database.sql.gz`. An import checks it before changing anything: every part must be one of those three names, the parts must be valid gzip, and the format must be one this docker-env reads. Anyone with the file has the site's content and database, so treat it like a backup.

In the terminal: **3 Sites → pick the site → More → 9 Export site** saves an export, and **2 New site → Import a site from a file** (the last item) asks for the file (drag it into the terminal) and a name.

### Share a site

**Share** on a running site's page gives it a temporary public address such as `https://quiet-river-12.trycloudflare.com`: to show work to a client on their own device, or to test webhooks (payments, forms, Git hosting) that need to reach the site from the internet.

It is off until you turn on **Settings → Share links**, because it sends the site's traffic through a third party. It runs a [Cloudflare quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/): no Cloudflare account and no sign-in, a random address each time. While a site is shared:

- **anyone with the link can open the site**, including its admin sign-in page. Share sites with test data, not with real customer data;
- the site page shows the link with **Copy**, **Open** and **Stop sharing**, and its dashboard card has a **Shared** badge. **Settings → Share links** lists every shared site;
- WordPress and Bedrock sites get a small must-use plugin, `docker-env-share.php`, so pages opened through the link use it in their links, saved post content included. Visits to `https://dev.<name>.local` are not changed, and the database is not touched. The plugin is removed when sharing stops. Other site types answer at the link, but links they build from their own address (for example Directus's `PUBLIC_URL`) still point to the local one;
- only the site itself is shared, not phpMyAdmin, Mailpit or other tools.

The link stops when you press **Stop sharing**, or when the site stops or is deleted. Turning the setting off does not close links that are open; the Sharing page lists them. The tunnel runs as one container, `<name>-share` (image `cloudflare/cloudflared`, pinned to a version); the first share downloads it. Quick tunnels are meant for testing: Cloudflare limits them and gives no uptime promise.

In the terminal: **3 Sites → pick the site → More → 8 Share link** shows the link or creates one, and can turn the setting on.

### System page

**System** in the sidebar shows everything on one page: a line of facts beside the title (what needs attention, services up, Docker's and docker-env's disk use), then Health, Services, and Docker and storage side by side. When a check fails, the sidebar shows how many next to **System** (amber when they are only warnings).

- **Health**: the checks docker-env makes on this computer. When all pass it is one line; when some fail, those show, tinted amber or red, with the problem and its fix under the name where the Web UI has one. **Show all** opens the whole list: each check says what it looks at, with its result on the right.
  - **Nginx**: the proxy is running.
  - **Local CA**: `rootCA.pem` exists, and when it expires (amber a month before, red once expired; then run **Reset SSL** in the terminal).
  - **Hosts**: every site's name is in the hosts file (**Add hosts** when one is missing).
  - **Web UI token**: `WEBUI_TOKEN` is set.
  - **Ports**: which container holds 8080, 443, 7007 and 7777. Another container on one of them is an error, since docker-env's service can not start there. A program outside Docker on a port is not seen here; the service then fails to start with `port is already allocated` (see [Troubleshooting](troubleshooting.md)).
  - **Crashes**: a site whose container crashed (see [Crash alerts](#crash-alerts)), with a link to it.

  Nginx, Local CA, Hosts, Web UI token and Ports also show in a bar on Sites when they fail.
- **Services**: Nginx, Dozzle and the Web UI, one card each, with what the service does, its state, how long it has been up, CPU, memory and the ports it publishes. **Logs** follows a service's log in the console, **Dozzle** opens it in Dozzle (Dozzle's own card has **Open** instead). Nginx and Dozzle have **Restart** (the circular arrow) and **Start / Stop**; Nginx's **⋯** has **Rebuild** (recreates nginx, mkcert and Dozzle, as in the terminal) and **Clear logs…**. **Reset SSL** is only in the terminal (**System → Nginx proxy**): it asks for your password and stops the Web UI. The Web UI is restarted from the terminal too (**System → Web UI**).
- **Docker**: all of Docker on this computer, not only docker-env: its version, the CPUs and memory Docker can use, how many containers run, and the disk it uses. Each kind of disk use (images, volumes, build cache, containers) says what it is, how many there are and how many are in use, its size and how much Docker counts as unused. Cleaning up is left to you (`docker system prune`; it keeps volumes unless you add `--volumes`), because it affects all of Docker, not only docker-env.
- **docker-env storage**: the size of database backups and snapshots (with the site that takes the most, linked to its tab), exports and the Nginx logs. **Clear…** on the logs empties them. **Clear…** on the backups asks which to delete: the backups of deleted sites (sites no longer in your list; your current sites keep theirs), or all backups. Each choice shows its size, and nothing is deleted until you pick one; it cannot be undone. The terminal has the same in **System → Backups** (see [Backups](system.md#backups)). Docker and storage are read when the page opens and once a minute.

### Settings page

**Settings** in the sidebar groups its sections. Each section has its own address, `/settings/<id>`, and ⌘K finds it by name (old names such as `git access`, `sharing` or `logs` still work).

- **This browser** (saved in this browser only; another browser or computer has its own): **Appearance** (see below), **Console and logs** (when the console opens and scrolls, how container logs look) and **Alerts** (browser notifications for crashes).
- **Access**: **Web UI sign-in** (where the sign-in token comes from, and **Sign out**), **Git accounts** (GitHub and GitLab tokens for the Git tab) and **Share links** (turn public links on, see every shared site).
- **Sites**: **Scheduled backups** (see [Scheduled backups](#scheduled-backups)).
- **docker-env**: **Updates** (this copy's version, and updating it), **Usage statistics** (the anonymous daily report), **Diagnostics** (errors from the last 24 hours, saved in `.env-core/data/diagnostics.jsonl`, for a bug report; a long command log keeps its last part, where the error is) and, in development mode, **License**.

**Appearance** has three parts:

- **Colours**: the **Theme** (Neon, Light, Dark, or Auto to follow your system) and the **Accent colour** of links, the main buttons, focus and selection (Default keeps the theme's own; Cyan, Blue, Violet). Status colours (green running, amber busy, red failed) never change.
- **Layout**: **Project cards** (Comfortable, Compact or Grid on the Sites page) and the **Sidebar**: Full, or Narrow with only the icons (the names show as tooltips). The button beside the logo at the top of the sidebar switches between the two from any page. On a phone the menu is always the top bar.
- **Motion and effects**: **Reduce motion** stops the pulsing status dots, progress bars, spinners and the logo animation (off, the Web UI follows your system's reduced-motion setting), and **Glow effects** turns off the neon light around status dots, running cards, the logo and the current menu item.

### Crash alerts

When a site's container stops on its own, with an error exit code or because it ran out of memory, the Web UI tells you:

- a message in the bottom-right corner of whatever page is open, with a link to the site page;
- the site's card turns red and shows what stopped (for example `wordpress exited with code 1`, or `ran out of memory`), how long ago, how many times if it keeps crashing, and **Logs** and **Dismiss**. The site page shows the same at the top;
- optionally a browser notification, which you turn on in **Settings → Alerts** (the browser asks for permission once; it only works while a Web UI tab is open).

Stopping, restarting, rebuilding or deleting a site is not a crash, and neither is a container that finishes with exit code 0. The alert goes away when you dismiss it, stop or restart the site, or 15 minutes after the container is running again (a container with a restart policy comes back by itself; the alert stays a while so a crash loop is still seen).

The Web UI watches `docker events` while it runs, even with no page open, and keeps the alerts in `.env-core/data/crashes.json`. Crashes while the Web UI itself is stopped are not seen.

### Change a site's versions

Each site has its own page: click the site's name on its card, or **Site page** in the card's **⋯** menu (the address is `/?site=<name>`, with `&tab=<tab>` for a tab other than Overview). The header shows the site's type, status, address and versions, with its left edge in the status color as on the cards. Its buttons: **Open site** (or **Start** while the site is stopped) and **Admin**; **Share**; **Stop**, **Restart** and **Rebuild** together; and a **⋯** menu with Clone…, Snapshots, Containers and logs, and Delete site…. Its sections are in a menu on the left, as on the Settings page (tabs above the section on a phone):

- **Overview**: **At a glance** (an **Install** row with **Retry install** when the create's install failed — see [Create failed after the containers started](troubleshooting.md#create-failed-after-the-containers-started); the address with **Add to hosts file** when it is missing there; when a stopped site was last used, its size on disk, its latest snapshot and database backup, and the last command if it failed, each with a link to its section), then the tools and the folder (copy it or open it in your editor), and the versions (each with a picker, below).
- **Database**: backups, restore, search and replace, and their activity (sites with a database, see [Database tools](#database-tools)).
- **Containers** (with how many run, for example `2/2`): each container with its state, uptime and published ports. **Logs** follows its log in the console, **Dozzle** opens it in Dozzle, **Start / Stop** runs just that container. Below them, [Extra services](#extra-services) adds Memcached, Meilisearch, MinIO or Adminer.
- **Settings**: the project folder, compose file and env file (each opens in your editor or copies the path), [CPU and memory limits](#cpu-and-memory-limits), volumes and the project size, the env key names (values are never shown), the last action, and **Delete site**.

Beside every section, on wide screens, a sidebar shows the **Live** panel (CPU, memory and the last minutes of CPU while the site runs, and each container's state) and, for sites with one, the **Database** panel. What the open section already shows is left out. On narrower screens it is under the Overview.

The versions on the Overview each have a picker:

| Site type | Versions |
| --- | --- |
| WordPress | PHP, WordPress |
| Bedrock, PHP | PHP (Bedrock's WordPress version comes from its `composer.json`) |
| Next.js | Node.js (the Next.js version is in the site's `package.json`) |
| Directus | Directus |
| Elasticsearch | Elasticsearch (with Kibana and Logstash) |

Pick a new version: a bar under the versions says what will change. Click **Apply**. Progress shows in the console. What happens:

1. The version is checked: it must be on the list, and for WordPress the WordPress and PHP pair must have an image.
2. When the change touches the database (WordPress, Directus), the database is backed up first, like **Back up now**. The site must be running for this.
3. The new version goes into the site's `.env` file, and the site is rebuilt. The site is down for a minute or two.
4. If the site does not build or start with the new version, the old version goes back in and the site is rebuilt again, so it keeps working.
5. After a WordPress change, WordPress updates its database tables (`wp core update-db`).

Directus and Elasticsearch only move forward: the newer version upgrades the site's data, which the older one can not read, so older versions are not offered. To go back, restore a backup made before the upgrade.

The database server version (MariaDB, PostgreSQL) can not be changed here yet.

## Updating docker-env

The megaphone at the bottom of the sidebar (top right on a phone) shows this copy's version. A dot on it means something is new. Its panel lists:

- **Updates available**: how many changes `master` on GitHub has that this copy does not, and what kind (features, fixes, other changes, from the commit titles). It opens **Settings → Updates**.
- The **latest release**, with the first sentence of its notes. It opens the release on GitHub.
- **All releases** on GitHub.
- In [development mode](getting-started.md#development-mode) only, marked *dev*: how many pinned images and packages the **Updates** page found to bump. Those are for the developer to change in the repo. Users get them with the next docker-env update.

The Web UI checks GitHub at most once a day. **Settings → Updates → Check now** checks again.

**Settings → Updates → Update** brings this copy up to date with `master`, runs the migrations of the new version, then restarts the Web UI. The page reloads by itself when the Web UI is back. A normal Web UI rebuilds its image first, which takes a few minutes. In develop mode the dev server loads the new code by itself. The rebuild runs in a short-lived helper container, `docker-env-webui-update`, so it keeps going while the Web UI restarts. Its output is in `.env-core/data/env-update.log`.

The update is careful with your copy. **Update** is turned off, and the reason shown, when:

- the copy is on a branch other than `master`;
- it has uncommitted changes to files docker-env tracks (untracked files, such as your sites, do not count);
- it has commits that `master` does not have.

Nothing is reset or lost: the update only moves `master` forward. It downloads over public HTTPS, so it does not need your SSH keys and does not change your git remotes.

The terminal update (**Settings → ENV_UPDATES**) works as before: it resets the copy to `master`, uncommitted changes included.

## Develop image (optional)

**Rebuild image** and **Develop mode** show only in [development mode](getting-started.md#development-mode), marked *dev only*. For normal use, Start / Stop / Open is enough.

- **Rebuild image** builds the production image (`next start`). Pages are compiled once, during the build.
- **Develop mode** mounts `.env-core/webui` and runs `next dev`, so code edits show without a rebuild. Each page compiles the first time it is opened, so the first load after a start is slow. The Web UI menu status shows `(dev)` in this mode. A new folder (a new route or component folder) restarts the dev server by itself in under a second, with `New folder (…)` in its log, because the dev server does not see folders created after it started.
