import { NextResponse } from "next/server";
import { removeLink, updateLink } from "../../../../lib/links";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// { name?, url?, group?, favorite? }
export async function PATCH(request, { params }) {
	const { id } = await params;
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	try {
		const result = updateLink(id, body && typeof body === "object" ? body : {});
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not save the link" }, { status: 500 });
	}
}

export async function DELETE(_request, { params }) {
	const { id } = await params;
	try {
		const result = removeLink(id);
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not remove the link" }, { status: 500 });
	}
}
