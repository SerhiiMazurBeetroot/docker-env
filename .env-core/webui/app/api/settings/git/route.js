import { NextResponse } from "next/server";
import { clearGitToken, gitAccessView, saveGitToken } from "../../../../lib/gitAccess";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Which GitHub/GitLab tokens are saved (never the tokens themselves).
export function GET() {
	return NextResponse.json({ ok: true, access: gitAccessView() });
}

async function readBody(request) {
	try {
		return await request.json();
	} catch {
		return null;
	}
}

// { provider: "github" | "gitlab", token }: checked with the provider, then saved.
export async function PUT(request) {
	const body = await readBody(request);
	if (!body) return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	const result = await saveGitToken(String(body.provider || ""), body.token);
	return NextResponse.json(result.body, { status: result.status });
}

// { provider }: removes the saved token.
export async function DELETE(request) {
	const body = await readBody(request);
	if (!body) return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	const result = clearGitToken(String(body.provider || ""));
	return NextResponse.json(result.body, { status: result.status });
}
