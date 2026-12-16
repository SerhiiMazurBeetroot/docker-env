import { NextResponse } from "next/server";
import { dockerOverview, storageOverview } from "../../../../lib/systemInfo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// System page: Docker's version, resources and disk use, and docker-env's own storage.
export async function GET() {
	const [docker, storage] = await Promise.all([dockerOverview(), Promise.resolve().then(() => storageOverview())]);
	return NextResponse.json({ ok: true, docker, storage });
}
