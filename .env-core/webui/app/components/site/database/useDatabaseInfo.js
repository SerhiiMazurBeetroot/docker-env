"use client";

import { useCallback, useEffect, useState } from "react";
import { cachedSiteData, rememberSiteData } from "../../../lib/siteCache";

// Database info and saved copies for one site. load() reads them again after a task.
// The last answer shows at once (site page cache); the fresh one follows.
// A change in `refresh` reads them again too: the site page passes whether the site runs,
// since Stop backs the database up.
export function useDatabaseInfo(domain, refresh) {
	const base = domain ? `/api/projects/${encodeURIComponent(domain)}/database` : "";
	const [info, setInfo] = useState(() => cachedSiteData(base) ?? null);
	const [error, setError] = useState("");
	const [reloads, setReloads] = useState(0);
	const load = useCallback(() => setReloads((count) => count + 1), []);

	useEffect(() => {
		if (!base) return undefined;
		let cancelled = false;
		fetch(base, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (cancelled) return;
				if (!body.ok) {
					setError(body.error || "Could not read database info");
					return;
				}
				setError("");
				rememberSiteData(base, body);
				setInfo(body);
			})
			.catch((err) => {
				if (!cancelled) setError(err.message || "Could not read database info");
			});
		return () => {
			cancelled = true;
		};
	}, [base, reloads, refresh]);

	return { info, error, load, base };
}

export function databaseLabel(type) {
	return type === "POSTGRES" ? "PostgreSQL" : "MySQL / MariaDB";
}
