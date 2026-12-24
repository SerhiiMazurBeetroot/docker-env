export function IconPlay({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
			<path d="M5 3.2v9.6L13.2 8 5 3.2z" />
		</svg>
	);
}

export function IconRestart() {
	return (
		<svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
			<path d="M13.2 8A5.2 5.2 0 1 1 11.4 4" />
			<path d="M13.2 2.6v3.1H10" />
		</svg>
	);
}

export function IconRebuild() {
	return (
		<svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
			<rect x="3" y="8.2" width="10" height="4.3" rx="1" />
			<rect x="5" y="3.5" width="6" height="3.8" rx="1" />
		</svg>
	);
}

export function IconStop({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
			<rect x="4.2" y="4.2" width="7.6" height="7.6" rx="1.4" />
		</svg>
	);
}

export function IconCopy({ className = "h-3 w-3" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<rect x="5.2" y="5.2" width="7.4" height="7.4" rx="1.2" />
			<path d="M3.5 10.2V3.8A1.3 1.3 0 0 1 4.8 2.5h6.4" />
		</svg>
	);
}

export function IconCheck({ className = "h-3 w-3" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
			<path d="m3.5 8.2 3 3 6-6.4" />
		</svg>
	);
}

export function IconExternal({ className = "h-3 w-3" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
			<path d="M9.2 3.2h3.6v3.6" />
			<path d="M8.2 7.8 12.8 3.2" />
			<path d="M12.2 9.4v3.2A1.2 1.2 0 0 1 11 13.8H4.6A1.2 1.2 0 0 1 3.4 12.6V6.2A1.2 1.2 0 0 1 4.6 5h3.1" />
		</svg>
	);
}

export function IconSearch() {
	return (
		<svg viewBox="0 0 16 16" className="h-4 w-4 text-muted" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
			<circle cx="7" cy="7" r="4.2" />
			<path d="m13.2 13.2-3-3" />
		</svg>
	);
}

export function IconClose({ className = "h-4 w-4" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
			<path d="m4 4 8 8M12 4 4 12" />
		</svg>
	);
}

// Two labelled sections of blocks: the "Group by type" switch.
export function IconChevron({ className = "h-3 w-3" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
			<path d="M4 6.2 8 10.2 12 6.2" />
		</svg>
	);
}

export function IconMore({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
			<circle cx="3.5" cy="8" r="1.35" />
			<circle cx="8" cy="8" r="1.35" />
			<circle cx="12.5" cy="8" r="1.35" />
		</svg>
	);
}

export function IconPlus({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
			<path d="M8 3.2v9.6M3.2 8h9.6" />
		</svg>
	);
}

export function IconDatabase({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<ellipse cx="8" cy="4" rx="5" ry="1.9" />
			<path d="M3 4v8c0 1 2.2 1.9 5 1.9s5-.9 5-1.9V4M3 8c0 1 2.2 1.9 5 1.9S13 9 13 8" />
		</svg>
	);
}

export function IconDownload({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<path d="M8 2.5v7.5M4.8 7l3.2 3.2L11.2 7M3 13h10" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

export function IconUpload({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<path d="M8 10.5V3M4.8 6.2 8 3l3.2 3.2M3 13h10" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

export function IconFilter({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<path d="M2.5 3.5h11L9.2 8.6v3.6l-2.4 1.3V8.6z" strokeLinejoin="round" />
		</svg>
	);
}

export function IconSliders({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<path d="M3 4.5h10M3 11.5h10" strokeLinecap="round" />
			<circle cx="6" cy="4.5" r="1.6" fill="rgb(var(--panel))" />
			<circle cx="10" cy="11.5" r="1.6" fill="rgb(var(--panel))" />
		</svg>
	);
}

export function IconWarn({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<path d="M7.1 2.6a1 1 0 0 1 1.8 0l5.3 9.6a1 1 0 0 1-.9 1.5H2.7a1 1 0 0 1-.9-1.5l5.3-9.6z" strokeLinejoin="round" />
			<path d="M8 6.2v3.2M8 11.4v.1" strokeLinecap="round" />
		</svg>
	);
}

export function IconTrash({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<path d="M3.5 4.5h9M6.2 4.5V3.4h3.6v1.1M5.2 6.2v6.2h5.6V6.2" />
		</svg>
	);
}

export function Spinner({ className = "h-4 w-4" }) {
	return (
		<svg className={`${className} animate-spin`} viewBox="0 0 16 16" fill="none" aria-hidden>
			<circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
			<path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" />
		</svg>
	);
}

// Share link: a globe.
export function IconGlobe({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<circle cx="8" cy="8" r="5.8" />
			<path d="M2.4 8h11.2" />
			<path d="M8 2.2c1.7 1.6 2.5 3.5 2.5 5.8S9.7 12.2 8 13.8C6.3 12.2 5.5 10.3 5.5 8S6.3 3.8 8 2.2Z" />
		</svg>
	);
}

// Snapshots: a camera.
export function IconCamera({ className = "h-4 w-4" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
			<path d="M2.5 5.5A1.2 1.2 0 0 1 3.7 4.3h1.6l1-1.5h3.4l1 1.5h1.6a1.2 1.2 0 0 1 1.2 1.2v6.3a1.2 1.2 0 0 1-1.2 1.2H3.7a1.2 1.2 0 0 1-1.2-1.2Z" />
			<circle cx="8" cy="8.6" r="2.3" />
		</svg>
	);
}

// Containers: stacked layers.
export function IconLayers({ className = "h-4 w-4" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
			<path d="M8 2.5 13.5 5.3 8 8.1 2.5 5.3Z" />
			<path d="m2.5 8 5.5 2.8L13.5 8" />
			<path d="m2.5 10.7 5.5 2.8 5.5-2.8" />
		</svg>
	);
}

// Docs menu: guides.
export function IconBook({ className = "h-4 w-4" }) {
	return (
		<svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
			<path d="M8 4.2C6.8 3.3 5 3 2.5 3v9c2.5 0 4.3.3 5.5 1.2 1.2-.9 3-1.2 5.5-1.2V3C11 3 9.2 3.3 8 4.2Z" />
			<path d="M8 4.2v9" />
		</svg>
	);
}

// Settings sections (SettingsPage).
function strokeIcon(className, children) {
	return (
		<svg
			viewBox="0 0 16 16"
			className={className}
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden
		>
			{children}
		</svg>
	);
}

export function IconPalette({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<path d="M8 2.5a5.5 5.5 0 0 0 0 11c.9 0 1.3-.6 1.1-1.3-.3-.9.3-1.7 1.2-1.7h1.4a1.8 1.8 0 0 0 1.8-1.8A5.9 5.9 0 0 0 8 2.5z" />
			<circle cx="5.3" cy="7.2" r=".6" fill="currentColor" />
			<circle cx="7.6" cy="5" r=".6" fill="currentColor" />
			<circle cx="10.4" cy="5.8" r=".6" fill="currentColor" />
		</>,
	);
}

export function IconTerminal({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<rect x="2" y="3" width="12" height="10" rx="1.6" />
			<path d="m4.8 6.3 2 1.7-2 1.7M8.6 10h2.6" />
		</>,
	);
}

export function IconBell({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<path d="M4.2 10.8V7.3a3.8 3.8 0 0 1 7.6 0v3.5l1 1.2H3.2z" />
			<path d="M6.7 13.3a1.4 1.4 0 0 0 2.6 0" />
		</>,
	);
}

export function IconKey({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<circle cx="5.3" cy="10.7" r="2.6" />
			<path d="m7.2 8.8 5.6-5.6M10.8 5.2l1.6 1.6M9.4 6.6l1.2 1.2" />
		</>,
	);
}

export function IconBranch({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<circle cx="4.5" cy="3.8" r="1.5" />
			<circle cx="4.5" cy="12.2" r="1.5" />
			<circle cx="11.5" cy="5.3" r="1.5" />
			<path d="M4.5 5.3v5.4M11.5 6.8c0 2.4-2.2 3-5.6 4.4" />
		</>,
	);
}

export function IconLink({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.8.8" />
			<path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.8-.8" />
		</>,
	);
}

export function IconChart({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<path d="M2.8 13.2h10.4" />
			<path d="M4.6 10.8V8M8 10.8V4.6M11.4 10.8V6.6" />
		</>,
	);
}

export function IconBug({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<rect x="5" y="5.2" width="6" height="7.6" rx="3" />
			<path d="M6.2 5.2a1.8 1.8 0 0 1 3.6 0M8 8v4.8M5 8.4H2.8M13.2 8.4H11M5.3 11.2l-1.8 1.4M10.7 11.2l1.8 1.4M5.3 6.2 3.6 4.8M10.7 6.2l1.7-1.4" />
		</>,
	);
}

export function IconRefreshArrow({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<path d="M13 8a5 5 0 0 1-8.9 3.1M3 8a5 5 0 0 1 8.9-3.1" />
			<path d="M12.2 2.4v2.7H9.5M3.8 13.6v-2.7h2.7" />
		</>,
	);
}

export function IconBadge({ className = "h-4 w-4" }) {
	return strokeIcon(
		className,
		<>
			<circle cx="8" cy="6.5" r="3.8" />
			<path d="m5.8 9.6-.9 4 3.1-1.6 3.1 1.6-.9-4" />
		</>,
	);
}

export function IconSidebarCollapse({ className = "h-4 w-4" }) {
	return (
		<svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
			<rect x="3" y="4" width="18" height="16" rx="2.5" />
			<path d="M9 4v16M16.5 9l-3 3 3 3" />
		</svg>
	);
}

export function IconSidebarExpand({ className = "h-4 w-4" }) {
	return (
		<svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
			<rect x="3" y="4" width="18" height="16" rx="2.5" />
			<path d="M9 4v16M13.5 9l3 3-3 3" />
		</svg>
	);
}
