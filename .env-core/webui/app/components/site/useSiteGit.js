"use client";

import { useCallback, useEffect, useState } from "react";
import { cachedSiteData, rememberSiteData } from "../../lib/siteCache";

// A site's Git repository (GET /api/projects/<domain>/git) for the Git tab. load() reads
// it again, after Fetch, Pull and Push; reload() does too and shows it as loading.
export default function useSiteGit(domain) {
	const key = `/api/projects/${encodeURIComponent(domain)}/git`;
	const [info, setInfo] = useState(() => cachedSiteData(key) ?? null);
	const [error, setError] = useState("");
	const [loading, setLoading] = useState(false);

	const load = useCallback(() => {
		fetch(key, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!body?.ok) throw new Error(body?.error || "Could not read the Git repository");
				setError("");
				rememberSiteData(key, body);
				setInfo(body);
			})
			.catch((err) => setError(err.message || "Could not read the Git repository"))
			.finally(() => setLoading(false));
	}, [key]);

	useEffect(() => {
		load();
	}, [load]);

	const reload = useCallback(() => {
		setLoading(true);
		load();
	}, [load]);

	return { info, error, loading, load, reload };
}
