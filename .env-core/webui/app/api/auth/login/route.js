import { NextResponse } from "next/server";
import {
	AUTH_NOT_CONFIGURED_ERROR,
	createSession,
	LEGACY_AUTH_COOKIE,
	readExpectedToken,
	SESSION_MAX_AGE_SECONDS,
	tokenMatches,
	WEBUI_AUTH_COOKIE,
} from "../../../../lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request) {
	const expected = readExpectedToken();
	if (!expected) {
		return NextResponse.json({ ok: false, error: AUTH_NOT_CONFIGURED_ERROR }, { status: 503 });
	}

	let body = {};
	try {
		body = await request.json();
	} catch (err) {
		return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
	}

	const token = String(body.token || "").trim();
	if (!tokenMatches(token, expected)) {
		return NextResponse.json({ ok: false, error: "Invalid token" }, { status: 401 });
	}

	let session;
	try {
		session = createSession(token);
	} catch (err) {
		return NextResponse.json({ ok: false, error: `Could not save the sign-in session: ${err.message}` }, { status: 500 });
	}

	const response = NextResponse.json({ ok: true });
	response.cookies.set(WEBUI_AUTH_COOKIE, session, {
		httpOnly: true,
		sameSite: "lax",
		path: "/",
		maxAge: SESSION_MAX_AGE_SECONDS,
	});
	// The cookie older versions set held the token itself.
	response.cookies.set(LEGACY_AUTH_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });

	return response;
}
