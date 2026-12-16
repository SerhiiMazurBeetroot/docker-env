import proServer from "@pro/server";
import { proRoute } from "../../../../lib/pro";
import { wipFeatureDenied } from "../../../../lib/features";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// /api/pro/<path…>: the PRO plugin's own API (lib/pro.js), only with an active license.
// Signing in is checked first by proxy.js, as for every /api route.
// Only while PRO is on (lib/features.js: proEnabled).
async function handle(request, context) {
	const refused = wipFeatureDenied("pro");
	if (refused) return Response.json(refused.body, { status: refused.status });
	const { path } = await context.params;
	return proRoute(proServer, request, path);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
