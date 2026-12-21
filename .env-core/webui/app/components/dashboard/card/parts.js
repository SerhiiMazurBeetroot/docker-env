"use client";

import { useCallback, useRef, useState } from "react";
import { typeInitials, typeTone } from "../../../lib/projects";
import { typeLogo } from "../../../lib/typeLogos";
import { IconCopy, IconDatabase, IconExternal, IconMore, IconRebuild, IconRestart, IconTrash, Spinner } from "../../ui/Icons";
import useDismiss from "../../ui/useDismiss";

// The pieces the three site card layouts (and the site page) share.

export const STATUS_TEXT = {
	running: "text-ok",
	building: "text-warn",
	restarting: "text-warn",
	unhealthy: "text-danger",
	crashed: "text-danger",
	stopped: "text-muted",
	waiting: "text-warn",
	deleting: "text-danger",
};

// The card's left edge shows its status (the type tile shows what it is).
export const STRIPE = {
	running: "bg-ok shadow-[0_0_10px_rgb(var(--ok)/0.6)]",
	building: "bg-warn",
	restarting: "bg-warn",
	waiting: "bg-warn",
	deleting: "bg-danger",
	unhealthy: "bg-danger",
	crashed: "bg-danger shadow-[0_0_10px_rgb(var(--danger)/0.6)]",
	stopped: "bg-fg/15",
};

// The moving bar of a card that waits on an action: red while the site is deleted.
export const PROGRESS = {
	waiting: "bg-warn shadow-[0_0_10px_rgb(var(--warn))]",
	deleting: "bg-danger shadow-[0_0_10px_rgb(var(--danger))]",
};

// A row of controls above the card's site page link: the controls take clicks, the
// row's empty space lets them through to the link.
export const LIFT =
	"pointer-events-none relative [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_[role=menu]]:pointer-events-auto [&_[role=tooltip]]:pointer-events-auto [&_[title]]:pointer-events-auto";

// The site type as a tile in the type's colors: its logo (one color, lib/typeLogos.js), or
// its initials for a type without one.
const TILE_SIZES = {
	sm: { box: "h-8 w-8 rounded-lg text-[11px]", logo: "h-4 w-4" },
	md: { box: "h-10 w-10 rounded-xl text-[13px]", logo: "h-7 w-7" },
	lg: { box: "h-12 w-12 rounded-xl text-[15px]", logo: "h-6 w-6" },
};

export function TypeTile({ type, status, size = "md" }) {
	const logo = typeLogo(type);
	const label = `${logo?.name || type || "site"} · ${status}`;
	const sizes = TILE_SIZES[size] || TILE_SIZES.md;
	return (
		<span
			role="img"
			aria-label={label}
			title={label}
			className={`inline-flex shrink-0 items-center justify-center font-display font-semibold tracking-tight ${sizes.box} ${typeTone(type)}`}
		>
			{logo ? (
				<svg viewBox="0 0 24 24" fill="currentColor" className={sizes.logo} aria-hidden="true">
					<path d={logo.path} />
				</svg>
			) : (
				typeInitials(type)
			)}
		</span>
	);
}

export function Metric({ label, value, warn = false, hint = "", boxed = false }) {
	return (
		<div className={`min-w-0 ${boxed ? "rounded-xl border border-line bg-raised/40 px-3 py-2" : ""}`} title={hint || undefined}>
			<p className="m-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">{label}</p>
			<p className={`m-0 truncate font-mono text-[15px] tabular-nums ${warn ? "text-warn" : "text-fg"}`}>{value}</p>
		</div>
	);
}

export function InlineMetric({ label, value, warn = false }) {
	return (
		<span className="inline-flex items-baseline gap-1.5">
			<span className="text-[10px] uppercase tracking-[0.12em] text-muted">{label}</span>
			<span className={`w-14 truncate ${warn ? "text-warn" : "text-fg"}`}>{value}</span>
		</span>
	);
}

// A link styled like CardButton: Open, or Admin for types without one-click sign-in.
// A stopped site's link asks first (onClick runs guardOpen), as the address link does.
export function CardLink({ label, url, iconOnly = false, onClick }) {
	return (
		<a
			href={url}
			target="_blank"
			rel="noreferrer"
			onClick={onClick}
			title={iconOnly ? `${label}: ${url.replace(/^https?:\/\//, "")}` : url.replace(/^https?:\/\//, "")}
			aria-label={iconOnly ? label : undefined}
			className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line text-[12px] font-semibold text-fg no-underline transition hover:border-accent/50 hover:text-accent ${
				iconOnly ? "w-8" : "px-2.5"
			}`}
		>
			<IconExternal className="h-3.5 w-3.5" />
			{iconOnly ? null : label}
		</a>
	);
}

// The ⋯ menu: the actions used less often, and the site page's tabs.
export function CardMenu({
	running,
	waiting,
	action,
	deleting,
	onRestart,
	onRebuild,
	onClone,
	cloneBlocked,
	onDatabase,
	onContainers,
	onSitePage,
	onDelete,
}) {
	const [open, setOpen] = useState(false);
	const root = useRef(null);

	const close = useCallback(() => setOpen(false), []);
	useDismiss(open, root, close);

	function item(label, icon, handler, { disabled = false, danger = false, title = "" } = {}) {
		if (!handler) return null;
		return (
			<button
				type="button"
				role="menuitem"
				disabled={disabled}
				title={title || undefined}
				onClick={() => {
					setOpen(false);
					handler();
				}}
				className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-semibold disabled:pointer-events-none disabled:opacity-40 ${
					danger ? "text-danger hover:bg-danger/10" : "text-fg hover:bg-fg/10"
				}`}
			>
				{icon}
				{label}
			</button>
		);
	}

	const busyIcon = action === "restart" || action === "rebuild" || action === "clone" || deleting;

	return (
		<div className="relative" ref={root}>
			<button
				type="button"
				title="More actions"
				aria-label="More actions"
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-fg/10 hover:text-fg"
			>
				{busyIcon ? <Spinner className="h-3.5 w-3.5" /> : <IconMore />}
			</button>
			{open ? (
				<div
					role="menu"
					className="absolute bottom-[calc(100%+0.35rem)] right-0 z-40 min-w-[13rem] overflow-hidden rounded-xl border border-line bg-panel py-1 shadow-card"
				>
					{item("Restart", <IconRestart />, onRestart, { disabled: !running || waiting })}
					{item("Rebuild", <IconRebuild />, onRebuild, { disabled: waiting })}
					{item("Clone…", <IconCopy className="h-4 w-4" />, onClone, { disabled: waiting || !!cloneBlocked, title: cloneBlocked })}
					<div className="my-1 border-t border-line" />
					{item("Database", <IconDatabase />, onDatabase)}
					{item("Containers and logs", <IconContainers />, onContainers)}
					{item("Site page", <IconPage />, onSitePage)}
					<div className="my-1 border-t border-line" />
					{item("Delete…", <IconTrash />, onDelete, { disabled: waiting, danger: true })}
				</div>
			) : null}
		</div>
	);
}

function IconContainers() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinejoin="round"
			className="h-4 w-4"
			aria-hidden="true"
		>
			<rect x="3" y="4" width="18" height="6" rx="1.5" />
			<rect x="3" y="14" width="18" height="6" rx="1.5" />
		</svg>
	);
}

function IconPage() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinejoin="round"
			className="h-4 w-4"
			aria-hidden="true"
		>
			<rect x="4" y="3" width="16" height="18" rx="2" />
			<path d="M8 8h8M8 12h8M8 16h5" strokeLinecap="round" />
		</svg>
	);
}
