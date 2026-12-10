import { NextResponse } from "next/server";
import { addLink, dockerSuggestions, linkContainers, readLinksState } from "../../../lib/links";
import { readInstanceSites, runningContainerRows } from "../../../lib/listSnapshot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Your links, your favorites, how often each link and site was opened, and Docker suggestions.
// docker: false when Docker did not answer (no suggestions then).
export async function GET() {
	const state = readLinksState();
	const rows = await runningContainerRows();
	const domains = readInstanceSites().map((site) => site.domain);
	return NextResponse.json({
		ok: true,
		links: state.links,
		favorites: state.favorites,
		groups: state.groups,
		siteGroups: state.siteGroups,
		// The running container (and Compose project) behind each local link.
		containers: rows ? linkContainers(state.links, rows) : {},
		opens: state.opens,
		dismissed: state.dismissed.length,
		suggestions: rows ? dockerSuggestions(rows, state, domains) : [],
		docker: Boolean(rows),
	});
}

// { name, url, group, favorite, container }
export async function POST(request) {
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	try {
		const result = addLink(body || {});
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not save the link" }, { status: 500 });
	}
}
