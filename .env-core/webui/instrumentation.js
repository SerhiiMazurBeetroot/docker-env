// Runs once when the Web UI server starts (Next.js instrumentation hook): background jobs
// that must run even when no page is open.
export async function register() {
	if (process.env.NEXT_RUNTIME !== "nodejs") return;
	// `next build` loads this file too; nothing should run there.
	if (process.env.NEXT_PHASE === "phase-production-build") return;
	const { ensureBackupScheduler } = await import("./lib/backupSchedule.js");
	ensureBackupScheduler();
}
