"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import CommandPalette, { openCommandPalette, shortcutLabel } from "./CommandPalette";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import { useAppearance } from "../theme/AppearanceProvider";
import LiveLogo, { liveLogoSummary } from "./LiveLogo";
import DevBadge from "../ui/DevBadge";
import { IconSidebarCollapse, IconSidebarExpand } from "../ui/Icons";
import ReleaseNotice from "../updates/ReleaseNotice";
import { CrashToasts } from "../alerts/CrashAlert";

const NAV = [
	{ id: "sites", label: "Sites", href: "/", icon: IconGlobe },
	{ id: "system", label: "System", href: "/?view=system", icon: IconServer },
	{ id: "docs", label: "Docs", href: "/docs", icon: IconBook },
	// Developer page; listed only when the `updates` feature is on (ENV_MODE=development).
	// Every `feature` item is a WIP feature, so it carries the "dev" badge.
	{ id: "updates", label: "Updates", href: "/updates", icon: IconUpdates, feature: "updates" },
	{ id: "settings", label: "Settings", href: "/settings", icon: IconGear },
];

/*
 * Page frame: sidebar on wide screens, a top bar on phones.
 * `active` names the current section. Sites counts running sites; System counts the
 * health checks that fail (amber when they are only warnings).
 * The desktop sidebar can be narrow (icons only; the button beside the logo, or Settings →
 * Appearance): the `narrow:` classes; labels stay for screen readers and as tooltips.
 */
export default function AppShell({ active = "sites", children }) {
	const { projects, system, features, setup } = useSnapshot();
	const nav = NAV.filter((item) => !item.feature || features?.[item.feature]);
	const running = projects ? projects.filter((item) => item.running).length : null;
	const failing = (setup?.items || []).filter((item) => !item.ok);
	const counts = {
		sites: running,
		system: failing.length ? { value: failing.length, tone: failing.every((item) => item.tone === "warn") ? "text-warn" : "text-danger" } : null,
	};

	return (
		<div className="flex min-h-screen flex-col md:flex-row">
			<aside className="sticky top-0 z-40 hidden h-screen w-56 shrink-0 flex-col gap-1 border-r border-line bg-ink/70 px-3 py-5 backdrop-blur-xl md:flex narrow:w-16 narrow:px-2">
				<div className="flex items-center justify-between narrow:flex-col narrow:gap-3">
					<Brand projects={projects} system={system} sidebar />
					<SidebarToggle />
				</div>
				<SearchButton />
				<nav className="mt-3 flex flex-col gap-1" aria-label="Main">
					{nav.map((item) => (
						<NavItem key={item.id} item={item} active={active === item.id} count={counts[item.id]} />
					))}
				</nav>
				<div className="mt-auto">
					<SystemLights system={system} />
					<div className="mt-3 border-t border-line pt-3">
						<ReleaseNotice />
					</div>
				</div>
			</aside>

			<header className="sticky top-0 z-40 border-b border-line bg-ink/85 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl md:hidden">
				<div className="flex items-center justify-between gap-3">
					<Brand projects={projects} system={system} />
					<span className="flex items-center gap-1">
						<SearchButton compact />
						<ReleaseNotice compact />
					</span>
				</div>
				<nav className="-mx-1 mt-2 flex gap-1 overflow-x-auto pb-1" aria-label="Main">
					{nav.map((item) => (
						<NavItem key={item.id} item={item} active={active === item.id} count={counts[item.id]} compact />
					))}
				</nav>
			</header>

			<div className="flex min-w-0 flex-1 flex-col">{children}</div>
			<CrashToasts />
			<CommandPalette />
		</div>
	);
}

// The two page widths. "page" for pages you read or set things on (System, Settings,
// Updates, Docs); "wide" for the site grid and a site's page, whose cards and tables use
// every pixel. Every page sets its width here, never on its own <main>.
const PAGE_WIDTH = { page: "", wide: "" };

/* The page's main landmark, beside the sidebar: the same padding on every page, one of two widths. */
export function PageMain({ width = "page", children }) {
	return <main className={`w-full ${PAGE_WIDTH[width] ?? PAGE_WIDTH.page} px-4 pb-8 pt-6 sm:px-8`}>{children}</main>;
}

// Switches the desktop sidebar between full and narrow: the same saved setting as
// Settings → Appearance → Sidebar. The icon follows the `narrow:` variant, so it is right
// from the first paint.
function SidebarToggle() {
	const { sidebar, setAppearance } = useAppearance();
	const narrow = sidebar === "narrow";
	const label = narrow ? "Expand sidebar" : "Collapse sidebar";
	return (
		<button
			type="button"
			onClick={() => setAppearance("sidebar", narrow ? "full" : "narrow")}
			aria-label={label}
			title={label}
			className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted outline-none transition hover:bg-fg/5 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/50"
		>
			<IconSidebarCollapse className="h-[18px] w-[18px] narrow:hidden" />
			<IconSidebarExpand className="hidden h-[18px] w-[18px] narrow:block" />
		</button>
	);
}

const noSubscribe = () => () => {};

// Opens the command palette; shows the shortcut on wide screens.
function SearchButton({ compact = false }) {
	const shortcut = useSyncExternalStore(noSubscribe, shortcutLabel, () => "⌘K");
	if (compact) {
		return (
			<button
				type="button"
				onClick={openCommandPalette}
				aria-label="Search and run commands"
				className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg"
			>
				<IconSearch className="h-[17px] w-[17px]" />
			</button>
		);
	}
	return (
		<button
			type="button"
			onClick={openCommandPalette}
			aria-label={`Search and run commands (${shortcut})`}
			title={`Search and run commands (${shortcut})`}
			className="mt-5 flex items-center gap-2.5 rounded-lg border border-line bg-fg/[0.03] px-2.5 py-1.5 text-sm text-muted transition hover:border-accent/40 hover:text-fg narrow:justify-center narrow:px-0"
		>
			<IconSearch className="h-[15px] w-[15px] shrink-0" />
			<span className="narrow:hidden">Search…</span>
			<kbd className="ml-auto rounded border border-line px-1.5 font-mono text-[10px] narrow:hidden">{shortcut}</kbd>
		</button>
	);
}

function IconSearch({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
			<circle cx="11" cy="11" r="7" />
			<path d="m20 20-3.5-3.5" />
		</svg>
	);
}

// `sidebar`: the desktop copy, which loses its name while the sidebar is narrow.
function Brand({ projects, system, sidebar = false }) {
	const summary = liveLogoSummary(projects, system);
	return (
		<Link
			href="/"
			title={summary || undefined}
			className={`flex items-center gap-2.5 px-2 text-fg ${sidebar ? "narrow:justify-center narrow:px-0" : ""}`}
		>
			<LiveLogo
				projects={projects}
				system={system}
				className="h-8 w-8 shrink-0 rounded-lg shadow-[0_0_14px_-2px_rgb(var(--accent)/0.55)]"
			/>
			<span className={`font-display text-[17px] font-semibold tracking-wide ${sidebar ? "narrow:sr-only" : ""}`}>docker-env</span>
		</Link>
	);
}

// The count's colour as a dot, for the narrow sidebar.
const COUNT_DOT = { "text-warn": "bg-warn", "text-danger": "bg-danger" };

// `compact`: the phone top bar. The desktop item (not compact) shows only its icon, and its
// count as a dot, while the sidebar is narrow.
function NavItem({ item, active, count, compact = false }) {
	const Icon = item.icon;
	return (
		<Link
			href={item.href}
			aria-current={active ? "page" : undefined}
			title={compact ? undefined : item.label}
			className={`relative flex shrink-0 items-center gap-2.5 rounded-lg border px-2.5 text-sm transition ${compact ? "py-1.5" : "py-2 narrow:justify-center narrow:px-0"} ${
				active
					? "border-accent/40 bg-accent/[0.07] font-semibold text-fg shadow-[0_0_16px_-6px_rgb(var(--accent)/0.6)]"
					: "border-transparent text-muted hover:bg-fg/5 hover:text-fg"
			}`}
		>
			<Icon className="h-[17px] w-[17px] shrink-0" />
			<span className={compact ? undefined : "narrow:sr-only"}>{item.label}</span>
			{item.feature ? <DevBadge className={compact ? "" : "narrow:hidden"} /> : null}
			{count ? (
				<span className={`ml-auto pl-2 font-mono text-[11px] ${count.tone || "text-accent"} ${compact ? "" : "narrow:sr-only"}`}>
					{count.value ?? count}
				</span>
			) : null}
			{count && !compact ? (
				<span
					aria-hidden="true"
					className={`absolute right-1.5 top-1.5 hidden h-1.5 w-1.5 rounded-full narrow:block ${COUNT_DOT[count.tone] || "bg-accent"}`}
				/>
			) : null}
		</Link>
	);
}

function SystemLights({ system = [] }) {
	if (!system.length) return null;
	return (
		<Link
			href="/?view=system"
			className="grid gap-2 border-t border-line px-2.5 pt-4 text-xs text-muted hover:text-fg narrow:justify-items-center narrow:px-0"
			title="System services"
		>
			{system.map((service) => (
				<span key={service.id || service.container} className="flex items-center gap-2" title={service.name}>
					<span className={`led ${service.running ? "led-on bg-ok" : "bg-danger"}`} />
					<span className="narrow:sr-only">{service.name}</span>
				</span>
			))}
		</Link>
	);
}

function IconGlobe({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
			<circle cx="12" cy="12" r="9" />
			<path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
		</svg>
	);
}

function IconServer({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
			<rect x="3" y="4" width="18" height="7" rx="2" />
			<rect x="3" y="13" width="18" height="7" rx="2" />
			<path d="M7 7.5h.01M7 16.5h.01" />
		</svg>
	);
}

function IconBook({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
			<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z" />
			<path d="M4 19V5" />
		</svg>
	);
}

function IconUpdates({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
			<path d="M20 12a8 8 0 1 1-2.3-5.6" />
			<path d="M20 4v4h-4" />
			<path d="M12 8v5l3 2" />
		</svg>
	);
}

function IconGear({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
			<circle cx="12" cy="12" r="3" />
			<path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />
		</svg>
	);
}
