import { NextResponse } from "next/server";
import { addBookmark, dockerSuggestions, bookmarkContainers, readBookmarksState } from "../../../lib/bookmarks";
import { readInstanceSites, runningContainerRows } from "../../../lib/listSnapshot";
import { wipFeatureDenied } from "../../../lib/features";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Your bookmarks, your favorites, how often each bookmark and site was opened, and Docker suggestions.
// docker: false when Docker did not answer (no suggestions then).
export async function GET() {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	const state = readBookmarksState();
	const rows = await runningContainerRows();
	const domains = readInstanceSites().map((site) => site.domain);
	return NextResponse.json({
		ok: true,
		bookmarks: state.bookmarks,
		favorites: state.favorites,
		groups: state.groups,
		siteGroups: state.siteGroups,
		// The running container (and Compose project) behind each local bookmark.
		containers: rows ? bookmarkContainers(state.bookmarks, rows) : {},
		opens: state.opens,
		dismissed: state.dismissed.length,
		suggestions: rows ? dockerSuggestions(rows, state, domains) : [],
		docker: Boolean(rows),
	});
}

// { name, url, group, favorite, container }
export async function POST(request) {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	try {
		const result = addBookmark(body || {});
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not save the bookmark" }, { status: 500 });
	}
}
