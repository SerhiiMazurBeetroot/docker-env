"use client";

import { useCallback, useEffect, useState } from "react";
import { cachedSiteData, rememberSiteData } from "../../lib/siteCache";

// A site's details (GET /api/projects/<domain>): paths, editor links, ports, volumes, disk,
// env key names and the last action. Shared by the site page tabs; reload() after a change.
// The last answer shows at once; the fresh one follows.
export default function useSiteDetail(domain) {
	const key = domain ? `/api/projects/${encodeURIComponent(domain)}` : "";
	const [detail, setDetail] = useState(() => cachedSiteData(key) ?? null);
	const [error, setError] = useState("");

	const reload = useCallback(() => {
		if (!domain) return;
		fetch(key, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!body?.ok) throw new Error(body?.error || "Could not load the site's details");
				setError("");
				rememberSiteData(key, body);
				setDetail(body);
			})
			.catch((err) => setError(err.message || "Could not load the site's details"));
	}, [domain, key]);

	useEffect(() => {
		reload();
	}, [reload]);

	return { detail, error, reload };
}
