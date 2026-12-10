import { NextResponse } from "next/server";
import { dismissSuggestion, restoreSuggestions } from "../../../../lib/links";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// { key: "<container>:<port>" }: stop suggesting it.
export async function POST(request) {
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	const result = dismissSuggestion(body?.key);
	return NextResponse.json(result.body, { status: result.status });
}

// Suggest the hidden ones again.
export function DELETE() {
	const result = restoreSuggestions();
	return NextResponse.json(result.body, { status: result.status });
}
