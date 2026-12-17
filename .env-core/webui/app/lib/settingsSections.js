// Settings sections, in menu order, under their group. `keywords` lets the ⌘K palette find
// a section by an older or looser name. Each one is its own page at
// /settings/<id>; /settings itself opens the first one. Ids stay as they were when a
// section is renamed, so links from docs and bookmarks keep working.
export const SETTINGS_GROUPS = [
	{ id: "browser", label: "This browser", note: "Saved in this browser only: another browser or computer has its own." },
	{ id: "access", label: "Access" },
	{ id: "sites", label: "Sites" },
	{ id: "docker-env", label: "docker-env" },
];

export const SETTINGS_SECTIONS = [
	{ id: "appearance", group: "browser", label: "Appearance", keywords: "theme accent colour color sidebar motion animation glow layout cards", hint: "Theme, accent colour, layout and motion." },
	{ id: "console", group: "browser", label: "Console and logs", keywords: "log logs container output autoscroll", hint: "When the console opens and scrolls, and how container logs look." },
	{ id: "alerts", group: "browser", label: "Alerts", hint: "When a site's container stops on its own." },
	{ id: "access", group: "access", label: "Web UI sign-in", keywords: "access token sign out logout", hint: "The token that signs you in to the Web UI, and signing out." },
	{ id: "git", group: "access", label: "Git accounts", keywords: "git access token github gitlab", hint: "GitHub and GitLab tokens for pushing and pulling." },
	{ id: "sharing", group: "access", label: "Share links", keywords: "sharing share tunnel public link", hint: "Temporary public links to your sites." },
	{ id: "backups", group: "sites", label: "Scheduled backups", keywords: "backup backups database schedule scheduled dump automatic", hint: "Database backups of running sites, on a schedule." },
	{ id: "updates", group: "docker-env", label: "Updates", hint: "This copy's docker-env version, and updating it." },
	{ id: "usage", group: "docker-env", label: "Usage statistics", hint: "The anonymous daily report." },
	{ id: "diagnostics", group: "docker-env", label: "Diagnostics", hint: "Saved errors, for reporting a problem." },
	// Listed with PRO, or while ENV_MODE=development waits for a developer license (lib/features.js).
	{ id: "license", group: "docker-env", label: "License", hint: "Your PRO license, and the PRO plugin.", feature: "license" },
];

// Old section ids that now open another section: Logs joined Console.
const ALIASES = { logs: "console" };

export function settingsHref(id) {
	return `/settings/${id}`;
}

export function settingsGroup(id) {
	return SETTINGS_GROUPS.find((group) => group.id === id) || null;
}

// The section for a /settings/<id> path (segments after /settings), or null when there is no such page.
// No segment means the first section.
export function settingsSection(segments) {
	const parts = Array.isArray(segments) ? segments : segments ? [segments] : [];
	if (parts.length === 0) return SETTINGS_SECTIONS[0];
	if (parts.length > 1) return null;
	const id = Object.hasOwn(ALIASES, parts[0]) ? ALIASES[parts[0]] : parts[0];
	return SETTINGS_SECTIONS.find((item) => item.id === id) || null;
}
