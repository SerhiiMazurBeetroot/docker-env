const { PHASE_DEVELOPMENT_SERVER } = require("next/constants");

/** @type {import('next').NextConfig} */
const nextConfig = {
	output: "standalone",
	// next dev (Develop image) blocks its own scripts and live reload for any host but
	// "localhost" since Next 16. The Web UI is opened at 127.0.0.1:7777, so allow it.
	// Production (next start) ignores this setting.
	allowedDevOrigins: ["127.0.0.1"],
};

module.exports = (phase) => {
	// The Develop image (it sets WATCHPACK_POLLING) misses new folders: see dev-folder-watch.js.
	if (phase === PHASE_DEVELOPMENT_SERVER && process.env.WATCHPACK_POLLING === "true") {
		require("./dev-folder-watch").startFolderWatch(__dirname, __filename);
	}
	return nextConfig;
};
