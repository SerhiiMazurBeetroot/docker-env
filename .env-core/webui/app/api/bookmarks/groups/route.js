import { NextResponse } from "next/server";
import { deleteGroup, orderGroups, renameGroup, setItemGroup } from "../../../../lib/bookmarks";
import { wipFeatureDenied } from "../../../../lib/features";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function readBody(request) {
	try {
		return await request.json();
	} catch {
		return null;
	}
}

async function handle(request, work, failure) {
	const body = await readBody(request);
	if (!body) return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	try {
		const result = work(body);
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: failure }, { status: 500 });
	}
}

// { key: "site:<domain>" | "bookmark:<id>", group: "Work" | "" }: put it in a group, or take it out.
export function POST(request) {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	return handle(request, (body) => setItemGroup(body.key, body.group), "Could not save the group");
}

// { from, to }: rename a group (to an existing name: the two become one).
export function PATCH(request) {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	return handle(request, (body) => renameGroup(body.from, body.to), "Could not rename the group");
}

// { names: [...] }: the groups in their new order.
export function PUT(request) {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	return handle(request, (body) => orderGroups(body.names), "Could not save the order");
}

// { name }: take everything out of the group.
export function DELETE(request) {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	return handle(request, (body) => deleteGroup(body.name), "Could not remove the group");
}
