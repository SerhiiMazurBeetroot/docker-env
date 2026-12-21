"use client";

import { useState } from "react";
import Link from "next/link";
import { CLONE_TYPES } from "../../../lib/clone";
import { dozzleContainerUrl, hasOneClickAdmin, projectHasDatabase, projectKind, projectUrls, URL_LABELS, versionMeta } from "../../../lib/projects";
import { isBuildingProject, waitLabel } from "../../../lib/waiting";
import { lastUsedLine } from "../../../lib/lastUsed";
import HostsStatus from "../../ui/HostsStatus";
import NotRunningModal from "../NotRunningModal";
import AdminLoginButton from "../../site/AdminLoginButton";
import CloneDialog from "../../site/CloneDialog";
import { IconGlobe, IconPlay, IconStop } from "../../ui/Icons";
import ErrorHint from "../../ui/ErrorHint";
import ServiceChip from "../../ui/ServiceChip";
import UrlChip from "../../ui/UrlChip";
import CrashAlert from "../../alerts/CrashAlert";
import useMinuteClock from "../../ui/useMinuteClock";
import CardButton from "../../ui/CardButton";
import { CardLink, CardMenu, LIFT, STRIPE, TypeTile } from "./parts";

const TONES = ["c1", "c2", "c3", "c4"];

/*
 * What every site card layout needs, worked out once: the status, the buttons, the ⋯ menu,
 * the address link, alerts, "used 3 weeks ago", the Shared badge, and its dialogs
 * (Not running, Clone). The layouts (CompactRow, GridCard, WideCard) only arrange them,
 * so a new piece added here shows on all three.
 */
export default function useSiteCard({
	project,
	index = 0,
	history,
	variant = "comfortable",
	action,
	busy = {},
	pending = {},
	onAction,
	onLogs,
	onServiceAction,
	onOpen,
	onHosts,
	onDelete,
	onClone,
	taken = [],
	selected = false,
	logContainer,
	dozzleBase,
}) {
	const running = !!project.running;
	const now = useMinuteClock();
	const expect = pending[project.domain];
	const building = isBuildingProject(project);
	const waiting = !!action || !!expect || building;
	// A delete shows in red: the site is going away, not coming back.
	const kind = action === "delete" ? "deleting" : waiting ? "waiting" : projectKind(project);
	const statusLabel = waiting ? (building && !action && !expect ? "building" : waitLabel(expect, action)) : kind;
	const services = project.services || [];
	const runningServices = services.filter((item) => item.running).length;
	const resources = project.resources;
	const urls = projectUrls(project).filter((item) => item.url !== project.url);
	const hostLabel = project.domainFull || String(project.url || "").replace(/^https?:\/\//, "");
	const siteMissing = !!(project.hosts && project.hosts.readable !== false && !project.hosts.site);
	const hostsBusy = !!busy[`hosts:${project.domain}`];
	const tone = TONES[index % TONES.length];
	const cpuHistory = history?.cpu || [];
	const failed = project.notice && project.notice.ok === false && project.notice.message;
	// "delete" → "Delete failed". Shell errors without a known action read "Last command failed".
	const failedAction = String(project.notice?.action || "").trim();
	const failedLabel =
		failedAction && failedAction !== "cli"
			? `${failedAction.charAt(0).toUpperCase()}${failedAction.slice(1)} failed`
			: "Last command failed";

	// Links of a stopped project would only hit a proxy error, so a plain click asks first.
	const [blockedUrl, setBlockedUrl] = useState("");
	const offline = !running;

	function guardOpen(event, url) {
		if (!offline || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		setBlockedUrl(url);
	}

	const compact = variant === "compact";
	const wide = variant === "comfortable";
	// CPU and memory only mean something while the site runs. Comfortable and compact cards
	// leave them out when stopped. Grid cards keep the row: every card in a grid row has the
	// same height, so leaving it out would only open a gap and push the buttons out of line.
	const showMetrics = running;

	const frame = waiting
		? kind === "deleting"
			? "neon-busy-danger border-danger/40"
			: "neon-busy border-warn/40"
		: kind === "running"
			? "neon-glow border-ok/30"
			: kind === "unhealthy"
				? "border-danger/40"
				: "border-line";

	const primaryAction = running ? (
		<CardButton
			label="Stop"
			icon={<IconStop />}
			tone="stop"
			iconOnly={compact}
			disabled={waiting}
			loading={action === "stop"}
			onClick={() => onAction("stop", project.domain)}
		/>
	) : (
		<CardButton
			label="Start"
			icon={<IconPlay />}
			tone="start"
			iconOnly={compact}
			disabled={waiting}
			loading={action === "start" || (waiting && expect === "running" && !action)}
			onClick={() => onAction("start", project.domain)}
		/>
	);

	const hasDatabase = projectHasDatabase(project);
	const oneClickAdmin = hasOneClickAdmin(project.type);
	const adminUrl = projectUrls(project).find((item) => item.key === "DOMAIN_ADMIN")?.url || "";
	const canClone = !!onClone && CLONE_TYPES.has(project.type);
	const [cloning, setCloning] = useState(false);
	const siteHref = `/?site=${encodeURIComponent(project.domain)}`;
	const meta = versionMeta(project.type, project.versions);
	// Compact rows are short: a smaller inset keeps the stripe visible.
	const stripe = (
		<span
			aria-hidden
			className={`pointer-events-none absolute left-0 w-[3px] rounded-r-full ${compact ? "inset-y-2" : "inset-y-4"} ${STRIPE[kind] || STRIPE.stopped}`}
		/>
	);
	const tile = (size) => <TypeTile type={project.type} status={statusLabel} size={size} />;

	// The name opens the site page: versions, database, containers, settings. Its ::after
	// covers the whole card, so a click anywhere on it goes there too. Buttons and links
	// stay clickable above it: they are `relative` and come later in the card, so they
	// paint over it (no z-index, which would trap the ⋯ menu below the next card). Rows
	// that hold controls use LIFT: only their controls are above, their empty space still
	// opens the site page.
	// The › brightens and slides on card hover, to show the card is a way in.
	const nameLink = (className, truncate = false) => (
		<Link
			href={siteHref}
			title="Open the site page"
			className={`${className} inline-flex max-w-full items-baseline gap-1 text-fg no-underline underline-offset-4 after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] hover:text-accent [&:hover>span:first-child]:underline`}
		>
			<span className={truncate ? "min-w-0 truncate" : "min-w-0 break-words"}>{project.domain}</span>
			<span aria-hidden className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent">
				›
			</span>
		</Link>
	);

	const openButton = project.url ? (
		<CardLink label="Open" url={project.url} iconOnly={compact} onClick={(event) => guardOpen(event, project.url)} />
	) : null;

	// WordPress signs you straight in; other types with an admin page link to it.
	const adminButton =
		oneClickAdmin && adminUrl ? (
			<AdminLoginButton domain={project.domain} fallback={adminUrl} disabled={!running} iconOnly={compact} />
		) : adminUrl ? (
			<CardLink label="Admin" url={adminUrl} iconOnly={compact} onClick={(event) => guardOpen(event, adminUrl)} />
		) : null;

	const menu = (
		<CardMenu
			running={running}
			waiting={waiting}
			action={action}
			deleting={action === "delete"}
			onRestart={() => onAction("restart", project.domain)}
			onRebuild={() => onAction("rebuild", project.domain)}
			onClone={canClone ? () => setCloning(true) : null}
			cloneBlocked={hasDatabase && !running ? "Start the site first: its database is copied" : ""}
			onDatabase={onOpen && hasDatabase ? () => onOpen(project.domain, "database") : null}
			onContainers={onOpen ? () => onOpen(project.domain, "containers") : null}
			onSitePage={onOpen ? () => onOpen(project.domain) : null}
			onDelete={() => onDelete?.(project.domain)}
		/>
	);

	const cloneDialog = canClone ? (
		<CloneDialog project={project} taken={taken} open={cloning} onClose={() => setCloning(false)} onClone={onClone} />
	) : null;

	const hostLink = project.url ? (
		// One line in every layout: a long host ends in "…" (full host on hover)
		// instead of breaking mid-word, and the ↗ always stays visible.
		// Stopped: muted, no glow; the href stays so copy link / middle-click still work.
		<>
			<a
				href={project.url}
				target="_blank"
				rel="noreferrer"
				title={offline ? `${hostLabel} · stopped, start the project to open it` : hostLabel}
				onClick={(event) => guardOpen(event, project.url)}
				className={`relative inline-flex min-w-0 max-w-full items-center gap-1 font-mono text-[12px] hover:underline ${
					offline ? "text-muted" : "text-glow text-accent"
				}`}
			>
				<span className="truncate">{hostLabel}</span>
				<span aria-hidden className={`shrink-0 ${offline ? "opacity-50" : ""}`}>
					↗
				</span>
			</a>
			<NotRunningModal
				open={!!blockedUrl}
				project={project.domain}
				url={blockedUrl}
				starting={waiting}
				onStart={() => onAction("start", project.domain)}
				onClose={() => setBlockedUrl("")}
			/>
		</>
	) : (
		<span className="truncate font-mono text-[12px] text-muted">{hostLabel || "No domain"}</span>
	);

	// Last failure: a red icon next to the status, full message on hover/focus/tap.
	const errorHint = failed ? <ErrorHint label={failedLabel} message={project.notice.message} /> : null;
	// "used 3 weeks ago" on a stopped card; amber once the site has gone unused a month.
	const used = now && !waiting ? lastUsedLine(project, now) : { text: "" };
	const usedLabel = used.text ? (
		<span title={used.title} className={`whitespace-nowrap font-mono text-[11px] ${used.idle ? "text-warn" : "text-muted"}`}>
			{used.text}
		</span>
	) : null;
	// Shared publicly (site page → Share): the link opens the public address.
	const shareBadge = project.share?.url ? (
		<a
			href={project.share.url}
			target="_blank"
			rel="noreferrer"
			title={`Shared publicly: ${project.share.url}`}
			className="relative inline-flex shrink-0 items-center gap-1 rounded-md border border-warn/50 bg-warn/10 px-1.5 py-px text-[11px] font-semibold text-warn no-underline hover:bg-warn/20"
		>
			<IconGlobe className="h-3 w-3" /> Shared
		</a>
	) : null;

	// Xdebug on (site page → Overview): pages are slower while an IDE listens.
	const xdebugBadge = project.xdebug ? (
		<span
			title="Xdebug is on: PHP stops at your IDE's breakpoints. Turn it off on the site's Overview."
			className="relative inline-flex shrink-0 items-center rounded-md border border-accent/40 bg-accent/10 px-1.5 py-px font-mono text-[11px] font-semibold text-accent"
		>
			Xdebug
		</span>
	) : null;

	const alerts = (
		<>
			{project.crash ? (
				<div className={LIFT}>
					<CrashAlert project={project} onLogs={onLogs} />
				</div>
			) : null}
			{siteMissing ? (
				<div className={`${LIFT} flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/10 px-2.5 py-1.5 text-[12px] text-warn`}>
					<span className="min-w-0 flex-1">This domain is missing from your hosts file.</span>
					<button
						type="button"
						disabled={hostsBusy}
						onClick={() => onHosts?.("add", project.domain)}
						className="shrink-0 rounded-md border border-warn/40 px-2 py-0.5 font-semibold hover:bg-warn/15 disabled:opacity-50"
					>
						{hostsBusy ? "Adding…" : "Add hosts"}
					</button>
				</div>
			) : null}
		</>
	);

	const hasDetails = !!(services.length || urls.length || project.hosts?.site);
	// Containers and links stay on the comfortable cards, which have room for them;
	// grid and compact cards leave them to the site page.
	const details =
		wide && hasDetails ? (
			<div className="grid gap-3">
				{services.length ? (
					<div>
						<p className="m-0 mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">Containers · click for logs</p>
						<div className="flex flex-wrap gap-1.5">
							{services.map((item) => {
								const serviceName = item.service || item.name;
								const containerName = item.name || item.service;
								const busyKey = `svc:${project.domain}:${serviceName}`;
								return (
									<ServiceChip
										key={`${project.domain}-${serviceName}`}
										service={serviceName}
										name={containerName}
										domain={project.domain}
										running={!!item.running}
										state={item.state}
										health={item.health}
										status={item.status}
										active={logContainer === containerName}
										busy={busy?.[busyKey] || ""}
										waiting={!!busy?.[busyKey] || !!pending[busyKey] || !!expect || building}
										dozzleUrl={item.state === "missing" ? "" : dozzleContainerUrl(containerName, dozzleBase)}
										onLogs={() => onLogs?.(containerName, serviceName)}
										onStart={() => onServiceAction?.("start", project.domain, serviceName)}
										onStop={() => onServiceAction?.("stop", project.domain, serviceName)}
									/>
								);
							})}
						</div>
					</div>
				) : null}
				{urls.length || project.hosts?.site ? (
					<div className="flex flex-wrap items-center gap-1.5">
						{urls.map((item) => (
							<UrlChip
								key={`${project.domain}-${item.key}`}
								label={URL_LABELS[item.key] || item.key}
								url={item.url}
								compact
								offline={offline}
								onOpen={(event) => guardOpen(event, item.url)}
							/>
						))}
						{project.hosts?.site ? (
							<HostsStatus hosts={project.hosts} compact busy={hostsBusy} onToggle={(next) => onHosts?.(next, project.domain)} />
						) : null}
					</div>
				) : null}
			</div>
		) : null;

	return {
		project,
		selected,
		kind,
		statusLabel,
		waiting,
		frame,
		stripe,
		tile,
		nameLink,
		hostLink,
		meta,
		errorHint,
		shareBadge,
		xdebugBadge,
		usedLabel,
		services,
		runningServices,
		resources,
		showMetrics,
		running,
		alerts,
		siteMissing,
		primaryAction,
		openButton,
		adminButton,
		menu,
		cloneDialog,
		details,
		cpuHistory,
		tone,
	};
}
