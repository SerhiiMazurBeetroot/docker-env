import { NextResponse } from "next/server";
import { removeBookmark, updateBookmark } from "../../../../lib/bookmarks";
import { wipFeatureDenied } from "../../../../lib/features";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// { name?, url?, group?, favorite? }
export async function PATCH(request, { params }) {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	const { id } = await params;
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	try {
		const result = updateBookmark(id, body && typeof body === "object" ? body : {});
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not save the bookmark" }, { status: 500 });
	}
}

export async function DELETE(_request, { params }) {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	const { id } = await params;
	try {
		const result = removeBookmark(id);
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not remove the bookmark" }, { status: 500 });
	}
}
