const fs = require("fs");
const path = require("path");
const { PHASE_DEVELOPMENT_SERVER } = require("next/constants");

// PRO plugin (docs/pro.md): its Web UI part is installed into ./pro/ (git-ignored), with
// ui.js (pages, read by the browser and the server) and server.js (API, server only).
// Without it, both names lead to an empty stand-in, so the build never needs the plugin.
// Read when the Web UI is built or the dev server starts: restart it after installing.
function proEntry(name) {
	return fs.existsSync(path.join(__dirname, "pro", `${name}.js`)) ? `./pro/${name}.js` : `./lib/pro-none/${name}.js`;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
	output: "standalone",
	// next dev (Develop image) blocks its own scripts and live reload for any host but
	// "localhost" since Next 16. The Web UI is opened at 127.0.0.1:7777, so allow it.
	// Production (next start) ignores this setting.
	allowedDevOrigins: ["127.0.0.1"],
	// This folder is the app, as in the Docker build (/app). docker-env's own package-lock.json
	// one level up would otherwise be taken as the root, with a warning on every build and the
	// standalone server nested under .next/standalone/.env-core/webui/.
	turbopack: {
		root: __dirname,
		resolveAlias: { "@pro/ui": proEntry("ui"), "@pro/server": proEntry("server") },
	},
	outputFileTracingRoot: __dirname,
};

module.exports = (phase) => {
	// The Develop image (it sets WATCHPACK_POLLING) misses new folders: see dev-folder-watch.js.
	if (phase === PHASE_DEVELOPMENT_SERVER && process.env.WATCHPACK_POLLING === "true") {
		require("./dev-folder-watch").startFolderWatch(__dirname, __filename);
	}
	return nextConfig;
};
