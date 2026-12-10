"use client";

import { useCallback, useEffect, useState } from "react";
import { cachedSiteData, rememberSiteData } from "../../lib/siteCache";

// A site's snapshots (GET /api/projects/<domain>/snapshots), newest first, for the
// Snapshots tab and the Overview. Read again when `reloadOn` changes (Start and Stop: the
// database's running state decides what is allowed); load() reads again by hand.
export default function useSiteSnapshots(domain, reloadOn) {
	const key = `/api/projects/${encodeURIComponent(domain)}/snapshots`;
	const [info, setInfo] = useState(() => cachedSiteData(key) ?? null);
	const [error, setError] = useState("");

	const load = useCallback(() => {
		fetch(key, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!body?.ok) throw new Error(body?.error || "Could not read the snapshots");
				setError("");
				rememberSiteData(key, body);
				setInfo(body);
			})
			.catch((err) => setError(err.message || "Could not read the snapshots"));
	}, [key]);

	useEffect(() => {
		load();
	}, [load, reloadOn]);

	return { info, error, load };
}
