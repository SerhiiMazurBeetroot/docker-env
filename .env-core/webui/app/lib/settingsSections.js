// Settings sections, in menu order. Each one is its own page at /settings/<id>;
// /settings itself opens the first one.
export const SETTINGS_SECTIONS = [
	{ id: "appearance", label: "Appearance", hint: "Theme and how dense the dashboard is." },
	{ id: "console", label: "Console", hint: "When the console panel opens and scrolls." },
	{ id: "logs", label: "Logs", hint: "How container logs look." },
	{ id: "diagnostics", label: "Diagnostics", hint: "Saved errors, for reporting a problem." },
	{ id: "alerts", label: "Alerts", hint: "When a site's container stops on its own." },
	{ id: "sharing", label: "Sharing", hint: "Temporary public links to your sites." },
	{ id: "git", label: "Git access", hint: "GitHub and GitLab tokens for pushing and pulling." },
	{ id: "usage", label: "Usage statistics", hint: "The anonymous daily report." },
	// Developer-only for now: listed only while the "pro" WIP feature is on (ENV_MODE=development).
	{ id: "license", label: "License", hint: "Your PRO license, and the PRO plugin.", feature: "pro" },
	{ id: "updates", label: "Updates", hint: "This copy's docker-env version, and updating it." },
	{ id: "access", label: "Access", hint: "Sign-in token and signing out." },
];

export function settingsHref(id) {
	return `/settings/${id}`;
}

// The section for a /settings/<id> path (segments after /settings), or null when there is no such page.
// No segment means the first section.
export function settingsSection(segments) {
	const parts = Array.isArray(segments) ? segments : segments ? [segments] : [];
	if (parts.length === 0) return SETTINGS_SECTIONS[0];
	if (parts.length > 1) return null;
	return SETTINGS_SECTIONS.find((item) => item.id === parts[0]) || null;
}
