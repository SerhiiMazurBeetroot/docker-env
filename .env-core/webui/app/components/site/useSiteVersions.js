"use client";

import { useCallback, useEffect, useState } from "react";
import { cachedSiteData, rememberSiteData } from "../../lib/siteCache";
import { useConfirm } from "../ui/Dialog";

/*
 * A site's versions (GET /api/projects/<domain>/versions) and the picks not applied yet.
 * The change itself runs through onChange(domain, changes), which streams it to the console.
 */
export default function useSiteVersions(domain, onChange) {
	const key = domain ? `/api/projects/${encodeURIComponent(domain)}/versions` : "";
	const [confirm, confirmDialog] = useConfirm();
	const [info, setInfo] = useState(() => cachedSiteData(key) ?? null);
	const [error, setError] = useState("");
	const [picked, setPicked] = useState({});
	const [running, setRunning] = useState(false);

	const load = useCallback(() => {
		if (!domain) return;
		fetch(key, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!body?.ok) throw new Error(body?.error || "Could not read the versions");
				setError("");
				rememberSiteData(key, body);
				setInfo(body);
				setPicked({});
			})
			.catch((err) => setError(err.message || "Could not read the versions"));
	}, [domain, key]);

	useEffect(() => {
		load();
	}, [load]);

	const rows = info?.rows || [];
	const value = (row) => picked[row.key] ?? row.current;
	const changes = Object.fromEntries(rows.filter((row) => value(row) && value(row) !== row.current).map((row) => [row.key, value(row)]));
	const changed = Object.keys(changes);

	// WordPress images exist per WordPress and PHP pair.
	const wpRow = rows.find((row) => row.key === "WP_VERSION");
	const phpRow = rows.find((row) => row.key === "PHP_VERSION");
	const wp = wpRow ? value(wpRow) : "";
	const php = phpRow ? value(phpRow) : "";
	const pairs = wp ? info?.wordpressPhp?.[wp] : null;
	const pairError =
		changed.length && Array.isArray(pairs) && php && !pairs.includes(php)
			? `WordPress ${wp} has no image for PHP ${php}. Pick another PHP version.`
			: "";

	function choicesFor(row) {
		let list = row.choices || [];
		if (row.key === "PHP_VERSION" && Array.isArray(pairs)) list = list.filter((item) => pairs.includes(item));
		return list.includes(row.current) || !row.current ? list : [row.current, ...list];
	}

	const backsUp = rows.some((row) => row.backsUp && changes[row.key]);
	const forwardOnly = rows.some((row) => row.forwardOnly && changes[row.key]);
	const blocked = backsUp && !info?.running ? "Start the site first: its database is backed up before this change." : pairError;

	function pick(key, next) {
		setPicked((current) => ({ ...current, [key]: next }));
	}

	function reset() {
		setPicked({});
	}

	async function apply() {
		const lines = changed.map((key) => {
			const row = rows.find((item) => item.key === key);
			return `${row.label}: ${row.current || "?"} → ${changes[key]}`;
		});
		const notes = [
			backsUp ? "The database is backed up first." : "",
			"The site is rebuilt and is down for a minute or two.",
			"If it does not start with the new version, the old one is put back.",
			forwardOnly ? "This can not be undone later: the new version upgrades the site's data." : "",
		].filter(Boolean);
		const ok = await confirm({
			title: `Change versions of ${domain}?`,
			message: [lines.join("\n"), ...notes],
			confirmLabel: "Change and rebuild",
			danger: forwardOnly,
		});
		if (!ok) return;
		setRunning(true);
		await onChange?.(domain, changes);
		setRunning(false);
		load();
	}

	// Render confirmDialog where the hook is used: it asks before apply() changes anything.
	return { info, error, rows, value, changes, changed, choicesFor, backsUp, blocked, running, pick, reset, apply, confirmDialog };
}
