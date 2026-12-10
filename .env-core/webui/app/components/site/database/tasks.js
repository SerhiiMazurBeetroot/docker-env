"use client";

import { useEffect, useState } from "react";

// Names for each task: in the status bar while running / done / failed, and as an Activity title.
export const TASKS = {
	backup: { title: "Backup", running: "Backing up the database…", ok: "Backup saved", failed: "Backup failed" },
	import: { title: "Restore", running: "Restoring", ok: "Restore finished", failed: "Restore failed" },
	replace: { title: "Search & replace", running: "Running search & replace…", ok: "Search & replace finished", failed: "Search & replace failed" },
	upload: { title: "Upload", running: "Uploading", ok: "Upload finished", failed: "Upload failed" },
	delete: { title: "Delete", running: "Deleting", ok: "Deleted", failed: "Delete failed" },
};

// Re-renders every second while `active`, for "running for 12 s".
export function useNow(active) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!active) return undefined;
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, [active]);
	return now;
}
