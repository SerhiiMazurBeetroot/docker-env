import { NextResponse } from "next/server";
import { deleteSession, LEGACY_AUTH_COOKIE, sessionFromRequest, WEBUI_AUTH_COOKIE } from "../../../../lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Deletes the session on the server, so this cookie stops working even where it was
// copied, then clears it (and the token cookie older versions set) in this browser.
export async function POST(request) {
	try {
		deleteSession(sessionFromRequest(request));
	} catch (err) {
		return NextResponse.json({ ok: false, error: `Could not end the sign-in session: ${err.message}` }, { status: 500 });
	}

	const response = NextResponse.json({ ok: true });
	for (const name of [WEBUI_AUTH_COOKIE, LEGACY_AUTH_COOKIE]) {
		response.cookies.set(name, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
	}
	return response;
}
