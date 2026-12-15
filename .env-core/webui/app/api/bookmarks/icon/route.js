import { bookmarkIcon } from "../../../../lib/bookmarks";
import { wipFeatureDenied } from "../../../../lib/features";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET /api/bookmarks/icon?url=<address on this machine>: the page's icon, or 404.
// lib/bookmarks.js only asks loopback addresses and only returns real images. The headers
// keep an SVG icon inert even when opened on its own.
export async function GET(request) {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	const url = new URL(request.url).searchParams.get("url") || "";
	let icon = null;
	try {
		icon = await bookmarkIcon(url);
	} catch {
		icon = null;
	}
	if (!icon) {
		return new Response(null, { status: 404, headers: { "Cache-Control": "private, max-age=60" } });
	}
	return new Response(icon.body, {
		status: 200,
		headers: {
			"Content-Type": icon.type,
			"Cache-Control": "private, max-age=3600",
			"X-Content-Type-Options": "nosniff",
			"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
		},
	});
}
