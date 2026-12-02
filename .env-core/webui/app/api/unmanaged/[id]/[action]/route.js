import { NextResponse } from "next/server";
import { addUnmanaged, stopUnmanaged } from "../../../../../lib/cli/unmanaged";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// POST /api/unmanaged/<group>/stop | add
export async function POST(_request, { params }) {
	const { id, action } = await params;
	let result;
	if (action === "stop") result = await stopUnmanaged(id);
	else if (action === "add") result = await addUnmanaged(id);
	else return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 404 });
	return NextResponse.json(result.body, { status: result.status });
}
