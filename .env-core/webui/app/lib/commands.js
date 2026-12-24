// The ⌘K command palette's commands: pages to open and site actions to run, built from
// the live site list, and the matching that ranks them for what was typed.
import { projectHasDatabase } from "./projects.js";
import { SETTINGS_SECTIONS, settingsHref } from "./settingsSections.js";
import { SNAPSHOT_TYPES } from "./snapshots.js";
import { UPDATES_SECTIONS, updatesHref } from "./updatesSections.js";

export function sitePath(domain, tab = "") {
	return `/?site=${encodeURIComponent(domain)}${tab ? `&tab=${encodeURIComponent(tab)}` : ""}`;
}

const PAGES = [
	{ id: "page:sites", title: "Sites", hint: "All sites", href: "/", keywords: "home dashboard projects" },
	{ id: "page:system", title: "System", hint: "Shared services", href: "/?view=system", keywords: "nginx dozzle services" },
	{ id: "page:docs", title: "Docs", hint: "How docker-env works", href: "/docs", keywords: "help documentation manual" },
	{ id: "page:updates", title: "Updates", hint: "Developer page", href: "/updates", keywords: "releases changelog", feature: "updates" },
	{ id: "page:new-site", title: "New site…", hint: "Create a site", href: "/?new=site", keywords: "create add project" },
	{ id: "page:import", title: "Import a site…", hint: "From a .docker-env.tar file", href: "/?new=import", keywords: "upload export file" },
];

const SITE_TABS = [
	{ id: "database", label: "Database", when: (project) => projectHasDatabase(project), keywords: "db mysql postgres phpmyadmin backup" },
	{ id: "snapshots", label: "Snapshots", when: (project) => SNAPSHOT_TYPES.has(project.type), keywords: "restore backup" },
	{ id: "git", label: "Git", keywords: "push pull fetch github gitlab repository" },
	{ id: "containers", label: "Containers", keywords: "logs services docker" },
	{ id: "settings", label: "Settings", keywords: "files env volumes delete" },
];

// The actions a site offers in its current state. `run` names a Dashboard action.
function siteActions(project) {
	const domain = project.domain;
	const running = !!project.running;
	const list = [];
	const add = (verb, title, keywords, run) =>
		list.push({ id: `run:${verb}:${domain}`, title, keywords, run: { ...run, domain }, site: domain });
	if (running) {
		add("stop", `Stop ${domain}`, "stop halt down", { action: "stop" });
		add("restart", `Restart ${domain}`, "restart reload", { action: "restart" });
	} else {
		add("start", `Start ${domain}`, "start run up", { action: "start" });
	}
	add("rebuild", `Rebuild ${domain}`, "rebuild build image", { action: "rebuild" });
	if (project.installFailed && running) add("install", `Retry install of ${domain}`, "retry install finish create failed", { action: "install" });
	if (running && !project.share?.url) add("share", `Share ${domain}`, "share link public tunnel", { action: "share" });
	if (project.share?.url) add("unshare", `Stop sharing ${domain}`, "share unshare stop link", { action: "stop sharing" });
	if (SNAPSHOT_TYPES.has(project.type) && (running || !projectHasDatabase(project))) {
		add("snapshot", `Take a snapshot of ${domain}`, "snapshot save backup", { action: "snapshot" });
	}
	return list;
}

// A running site's own commands, from its .docker-env.yml: [{ name, run }].
function ownCommands(project, list) {
	if (!project.running || !Array.isArray(list)) return [];
	const domain = project.domain;
	return list.map(({ name, run }) => ({
		id: `run:command:${name}:${domain}`,
		title: `Run ${name} on ${domain}`,
		hint: run,
		keywords: `custom command ${name.replace(/[-_]/g, " ")}`,
		run: { action: "command", name, domain },
		site: domain,
	}));
}

// Every command for the current sites. `features` hides pages that are switched off;
// `siteCommands` is each site's own commands by domain (/api/commands).
export function buildCommands({ projects = [], features = {}, siteCommands = {} } = {}) {
	const commands = [];
	for (const page of PAGES) {
		if (page.feature && !features?.[page.feature]) continue;
		commands.push({ ...page, group: "Pages" });
	}
	for (const section of SETTINGS_SECTIONS) {
		if (section.feature && !features?.[section.feature]) continue;
		commands.push({
			id: `settings:${section.id}`,
			title: `Settings · ${section.label}`,
			hint: section.hint,
			href: settingsHref(section.id),
			keywords: `settings preferences ${section.keywords || ""}`.trim(),
			group: "Settings",
		});
	}
	// Updates page sections after the page itself (Overview is the page).
	if (features?.updates) {
		for (const section of UPDATES_SECTIONS.slice(1)) {
			commands.push({
				id: `updates:${section.id}`,
				title: `Updates · ${section.label}`,
				hint: section.hint,
				href: updatesHref(section.id),
				keywords: `updates developer ${section.keywords || ""}`.trim(),
				group: "Pages",
			});
		}
	}
	for (const project of projects || []) {
		const domain = project.domain;
		if (!domain) continue;
		commands.push({
			id: `site:${domain}`,
			title: domain,
			hint: `${project.type || "site"} · ${project.running ? "running" : "stopped"}`,
			href: sitePath(domain),
			keywords: `site open ${project.type || ""}`,
			group: "Sites",
			site: domain,
		});
		for (const tab of SITE_TABS) {
			if (tab.when && !tab.when(project)) continue;
			commands.push({
				id: `tab:${tab.id}:${domain}`,
				title: `${domain} · ${tab.label}`,
				href: sitePath(domain, tab.id),
				keywords: tab.keywords,
				group: "Sites",
				site: domain,
			});
		}
		for (const action of siteActions(project)) commands.push({ ...action, group: "Actions" });
		for (const command of ownCommands(project, siteCommands?.[domain])) commands.push({ ...command, group: "Actions" });
	}
	return commands;
}

function words(text) {
	return String(text || "")
		.toLowerCase()
		.split(/[^a-z0-9.]+/)
		.filter(Boolean);
}

// How well one typed word fits a command: 3 for a whole word, 2 for the start of a
// word, 1 inside a word (site names have dashes: "test" finds "wp-test"), 0 for no match.
function wordScore(typed, titleWords, keywordWords, title) {
	if (titleWords.includes(typed)) return 3;
	if (titleWords.some((word) => word.startsWith(typed))) return 2.5;
	if (keywordWords.some((word) => word.startsWith(typed))) return 2;
	if (title.includes(typed)) return 1;
	return 0;
}

// The commands that match every typed word, best first. With nothing typed: the recent
// commands (ids, newest first), then the pages.
export function matchCommands(commands, query, recent = [], limit = 50) {
	const typed = words(query);
	const recentRank = new Map(recent.map((id, index) => [id, index]));
	if (!typed.length) {
		const byId = new Map(commands.map((command) => [command.id, command]));
		const recents = recent
			.map((id) => byId.get(id))
			.filter(Boolean)
			.map((command) => ({ ...command, group: "Recent" }));
		const rest = commands.filter(
			(command) =>
				!recentRank.has(command.id) && (command.group === "Pages" || command.group === "Sites") && !command.id.startsWith("tab:"),
		);
		return [...recents, ...rest].slice(0, limit);
	}
	const scored = [];
	for (const command of commands) {
		const title = String(command.title).toLowerCase();
		const titleWords = words(command.title);
		const keywordWords = words(`${command.keywords || ""} ${command.group || ""}`);
		let score = 0;
		let missed = false;
		for (const word of typed) {
			const value = wordScore(word, titleWords, keywordWords, title);
			if (!value) {
				missed = true;
				break;
			}
			score += value;
		}
		if (missed) continue;
		// A site's own entry before its tabs and actions; a recent command breaks a tie.
		if (command.group === "Sites" && !command.id.startsWith("tab:")) score += 0.5;
		if (recentRank.has(command.id)) score += 0.4 - recentRank.get(command.id) * 0.05;
		scored.push({ command, score });
	}
	scored.sort((a, b) => b.score - a.score || a.command.title.length - b.command.title.length);
	return scored.slice(0, limit).map((item) => item.command);
}

const RECENT_KEY = "docker-env:command-recent";
export const RECENT_LIMIT = 6;

export function readRecentCommands() {
	if (typeof window === "undefined") return [];
	try {
		const value = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
		return Array.isArray(value) ? value.filter((id) => typeof id === "string").slice(0, RECENT_LIMIT) : [];
	} catch {
		return [];
	}
}

export function writeRecentCommands(ids) {
	try {
		window.localStorage.setItem(RECENT_KEY, JSON.stringify(ids.slice(0, RECENT_LIMIT)));
	} catch {
		// private mode: recent commands are not kept
	}
}

export function withRecent(ids, id) {
	return [id, ...ids.filter((item) => item !== id)].slice(0, RECENT_LIMIT);
}

// Site actions run in the Dashboard (its console and busy states). The Dashboard
// registers itself here; from another page the command waits in sessionStorage and the
// Dashboard runs it once it opens.
let runner = null;
const PENDING_KEY = "docker-env:command-pending";

export function registerCommandRunner(fn) {
	runner = fn;
	return () => {
		if (runner === fn) runner = null;
	};
}

// true when it ran here; false when it waits for the Dashboard to open.
export function runCommand(run) {
	if (runner) {
		runner(run);
		return true;
	}
	try {
		window.sessionStorage.setItem(PENDING_KEY, JSON.stringify({ ...run, at: Date.now() }));
	} catch {
		// nothing to keep it in
	}
	return false;
}

// A command left by another page in the last minute, removed as it is read.
export function takePendingCommand(now = Date.now()) {
	try {
		const raw = window.sessionStorage.getItem(PENDING_KEY);
		window.sessionStorage.removeItem(PENDING_KEY);
		const value = raw ? JSON.parse(raw) : null;
		return value && value.domain && value.action && now - Number(value.at) < 60000 ? value : null;
	} catch {
		return null;
	}
}
