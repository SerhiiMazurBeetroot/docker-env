"use client";

import { useCallback, useEffect, useState } from "react";

// A site's details (GET /api/projects/<domain>): paths, editor links, ports, volumes, disk,
// env key names and the last action. Shared by the site page tabs; reload() after a change.
export default function useSiteDetail(domain) {
	const [detail, setDetail] = useState(null);
	const [error, setError] = useState("");

	const reload = useCallback(() => {
		if (!domain) return;
		fetch(`/api/projects/${encodeURIComponent(domain)}`, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!body?.ok) throw new Error(body?.error || "Could not load the site's details");
				setError("");
				setDetail(body);
			})
			.catch((err) => setError(err.message || "Could not load the site's details"));
	}, [domain]);

	useEffect(() => {
		reload();
	}, [reload]);

	return { detail, error, reload };
}
