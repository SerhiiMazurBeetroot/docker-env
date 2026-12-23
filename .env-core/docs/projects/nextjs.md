# Next.js

Two install modes. Disk path: `nextjs/{DOMAIN_FULL}/`.

![Create Next.js](../gifs/nextjs.gif)

## Create

CLI: **2 New site → Next.js**, then:

| Key | Mode |
| --- | --- |
| 1 Docker | `create-next-app` in a Node container, Docker files from the template, routed through Nginx |
| 2 Local | `create-next-app` on the host, then the same Nginx route |

Web UI create uses the Docker path.

Nginx is required for both modes.

Docker mode:

- The app is made by `create-next-app` at the Next.js version you pick, run in a `node:<version>-alpine` container with the Node version you pick. You do not need Node on your machine for this step. The files belong to you, not root.
- Only the `docker/` folder (Dockerfiles, `docker-compose.yml`, `.env.example`) comes from the [Next.js template](https://github.com/SerhiiMazurBeetroot/docker-env-template-nextjs), or from `../docker-env-templates/docker-env-template-nextjs` with `CREATE_TEMPLATE_SOURCE=local`. The rest of the template is not used.
- The site's host is added to `allowedDevOrigins` in `next.config.mjs`. Next.js 16 dev blocks its own scripts and live reload on any host but `localhost` unless it is listed there. Add more hosts there if you open the site another way.

Local mode:

- Keeps the create-next-app folder and writes `docker/docker-compose.yml` and `docker/.env` into it, the same place a Docker site uses.
- The container joins `dockerwp` and sets `VIRTUAL_HOST`, so Nginx picks up the host. Create and Start also add it to the hosts file.
- The dev server mounts your project but keeps its own `node_modules`, so the install on your machine is not touched.

You choose Next.js and Node versions (Enter accepts the listed defaults). Confirm with `y`.

Docker create runs `npm i` in the project folder after containers are up, for your editor. The dev container keeps its own `node_modules`.

The image installs its own packages from `package.json`, so **Rebuild** the site after you change them. `docker/Dockerfile.dev.dockerignore` and `docker/Dockerfile.prod.dockerignore` keep your computer's `node_modules` and `.next` out of the image. A site made before the template had these files can crash after a Rebuild on a mix of two Next.js versions: add both files to its `docker/` folder, each with the lines `node_modules` and `.next`, and Rebuild again.

## URLs

| What | Example |
| --- | --- |
| Site | `https://dev.app.local` |

Container: `{shortname}-nextjs`.

[Getting started](../getting-started.md)
