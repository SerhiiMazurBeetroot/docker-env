import { NextResponse } from "next/server";
import {
	BACKUP_SCHEDULE_DEFAULTS,
	BACKUP_SCHEDULE_HOURS,
	BACKUP_SCHEDULE_KEEP_MAX,
	readBackupSchedule,
	writeBackupSchedule,
} from "../../../../lib/backupSchedule";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function view(settings) {
	return {
		ok: true,
		...settings,
		choices: { everyHours: BACKUP_SCHEDULE_HOURS, keepMax: BACKUP_SCHEDULE_KEEP_MAX },
		defaults: BACKUP_SCHEDULE_DEFAULTS,
	};
}

export function GET() {
	return NextResponse.json(view(readBackupSchedule()));
}

export async function PUT(request) {
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	const patch = {};
	for (const key of ["enabled", "everyHours", "keep"]) {
		if (key in body) patch[key] = body[key];
	}
	try {
		return NextResponse.json(view(writeBackupSchedule(patch)));
	} catch (error) {
		const message = error?.message || "Could not save the setting";
		const invalid = /must be/.test(message);
		return NextResponse.json({ ok: false, error: invalid ? message : "Could not save the setting" }, { status: invalid ? 400 : 500 });
	}
}
