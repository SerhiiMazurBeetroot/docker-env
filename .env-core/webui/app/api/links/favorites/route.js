import { NextResponse } from "next/server";
import { orderFavorites, setFavorite } from "../../../../lib/links";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function readBody(request) {
	try {
		return await request.json();
	} catch {
		return null;
	}
}

// { key: "site:<domain>" | "link:<id>", on: true | false }: star or unstar it.
export async function POST(request) {
	const body = await readBody(request);
	if (!body) return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	try {
		const result = setFavorite(body.key, body.on === true);
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not save the favorite" }, { status: 500 });
	}
}

// { keys: [...] }: the favorites in their new order.
export async function PUT(request) {
	const body = await readBody(request);
	if (!body) return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	try {
		const result = orderFavorites(body.keys);
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not save the order" }, { status: 500 });
	}
}
