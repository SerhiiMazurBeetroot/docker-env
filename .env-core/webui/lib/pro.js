// PRO plugin hook, server side. The plugin's Web UI part lives in .env-core/webui/pro/
// (git-ignored) and is bundled under two names (next.config.js):
//
//   "@pro/server"  pro/server.js, server only:
//       export default {
//         api: 1, name: "docker-env-pro", version: "1.0.0",
//         // /api/pro/<path…> — every method; runs only with an active license.
//         async route(request, { path: ["backups", "list"], license, hasFeature }) { return Response }
//       }
//   "@pro/ui"      pro/ui.js, read by the browser and the server (app/lib/pro.js):
//       export default {
//         api: 1,
//         settings: [{ id, label, hint, Card }],              // Settings sections
//         siteTabs: [{ id, label, when?(project), Component }], // site page sections ({ project, busy })
//       }
//
// A plugin whose api is not PRO_API is left out: the contract changed. The shell side is
// sh/core/pro.sh, with the same number (ENV_PRO_API).
import { licenseHasFeature, readLicense } from "./license.js";

export const PRO_API = 1;

// What the page may know about the installed plugin.
export function proPluginInfo(plugin) {
	if (!plugin || typeof plugin !== "object") return { installed: false };
	return {
		installed: true,
		name: typeof plugin.name === "string" ? plugin.name : "PRO",
		version: typeof plugin.version === "string" ? plugin.version : "",
		api: plugin.api,
		compatible: plugin.api === PRO_API,
	};
}

// The license and the plugin, for GET /api/license.
export function proState(plugin, state = readLicense()) {
	return { ok: true, status: state.status, license: state.license || null, plugin: proPluginInfo(plugin) };
}

function json(status, body) {
	return Response.json(body, { status });
}

// Runs /api/pro/<segments> on the plugin, or says why not.
export async function proRoute(plugin, request, segments, state = readLicense()) {
	const info = proPluginInfo(plugin);
	if (!info.installed || typeof plugin.route !== "function") return json(404, { ok: false, error: "The PRO plugin is not installed" });
	if (!info.compatible) return json(409, { ok: false, error: "The PRO plugin does not fit this docker-env version. Update both." });
	if (state.status !== "active") {
		const error = state.status === "expired" ? "Your PRO license has expired" : "This needs a PRO license (Settings → License)";
		return json(403, { ok: false, error });
	}
	const parts = Array.isArray(segments) ? segments.map(String) : [];
	try {
		const response = await plugin.route(request, {
			path: parts,
			license: state.license,
			hasFeature: (id) => licenseHasFeature(id, state),
		});
		return response instanceof Response ? response : json(404, { ok: false, error: "Not found" });
	} catch (error) {
		console.error("[pro]", error);
		return json(500, { ok: false, error: "The PRO plugin failed" });
	}
}
