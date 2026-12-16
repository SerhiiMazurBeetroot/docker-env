// Sections of the developer Updates page, in menu order. Overview lists what needs doing
// across every group; each other section is one group written by updates_check.sh (the
// item's `group`). /updates opens Overview; each section also has its own page,
// /updates/<id>, so docs can link to one. Browser-safe: the server module
// (lib/updates.js) and the page share ACTIONABLE from here.

export const UPDATES_SECTIONS = [
	{ id: "overview", label: "Overview", keywords: "summary attention todo", hint: "What needs doing, from every group." },
	{ id: "images", label: "System images", keywords: "nginx mkcert dozzle docker compose", hint: "nginx, mkcert and dozzle in the system docker-compose.yml." },
	{ id: "webui", label: "Web UI base", keywords: "node docker cli dockerfile lts", hint: "Base images in the Web UI Dockerfile." },
	{ id: "npm", label: "npm packages", keywords: "web ui packages package.json dependencies", hint: "The Web UI's package.json ranges, versions from package-lock.json." },
	{ id: "docker-env", label: "docker-env", keywords: "release version github", hint: "This checkout against the latest GitHub release." },
];

// Statuses with something to do. "lts", "stale" and "unknown" are information only.
export const ACTIONABLE = new Set(["update", "major", "recreate", "rebuild", "eol-soon", "eol", "unpinned"]);

export function updatesHref(id) {
	return id === UPDATES_SECTIONS[0].id ? "/updates" : `/updates/${id}`;
}

// The section for an /updates/<id> path (segments after /updates), or null when there is
// no such page. No segment means Overview.
export function updatesSection(segments) {
	const parts = Array.isArray(segments) ? segments : segments ? [segments] : [];
	if (parts.length === 0) return UPDATES_SECTIONS[0];
	if (parts.length > 1) return null;
	return UPDATES_SECTIONS.find((item) => item.id === parts[0]) || null;
}

// Rows with something to do, per group id (Overview: all of them), for the menu's counts.
export function updatesCounts(items = []) {
	const counts = Object.fromEntries(UPDATES_SECTIONS.map((item) => [item.id, 0]));
	for (const item of items) {
		if (!ACTIONABLE.has(item.status)) continue;
		counts.overview += 1;
		if (Object.hasOwn(counts, item.group) && item.group !== "overview") counts[item.group] += 1;
	}
	return counts;
}

/*
 * A section's rows in three parts, keeping the given order inside each:
 *   todo  something to do (Overview: only these, from every group)
 *   info  information only (a newer LTS, no recent release, a failed lookup)
 *   ok    up to date
 */
export function updatesSectionRows(sectionId, items = []) {
	const overview = sectionId === UPDATES_SECTIONS[0].id;
	const rows = overview ? items : items.filter((item) => item.group === sectionId);
	return {
		todo: rows.filter((item) => ACTIONABLE.has(item.status)),
		info: overview ? [] : rows.filter((item) => !ACTIONABLE.has(item.status) && item.status !== "ok"),
		ok: overview ? [] : rows.filter((item) => item.status === "ok"),
	};
}
