"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CLONE_TYPES } from "../../lib/clone";
import {
	dozzleContainerUrl,
	projectHasDatabase,
	projectKind,
	projectUrls,
	typeTone,
	typeInitials,
	URL_LABELS,
	versionMeta,
} from "../../lib/projects";
import { isBuildingProject, waitLabel } from "../../lib/waiting";
import GlowChart from "../ui/GlowChart";
import HostsStatus from "../ui/HostsStatus";
import NotRunningModal from "./NotRunningModal";
import { typeLogo } from "../../lib/typeLogos";
import AdminLoginButton from "../site/AdminLoginButton";
import CloneDialog from "../site/CloneDialog";
import {
	IconCopy,
	IconDatabase,
	IconExternal,
	IconGlobe,
	IconMore,
	IconPlay,
	IconRebuild,
	IconRestart,
	IconStop,
	IconTrash,
	Spinner,
} from "../ui/Icons";
import ErrorHint from "../ui/ErrorHint";
import ServiceChip from "../ui/ServiceChip";
import UrlChip from "../ui/UrlChip";
import CrashAlert from "../alerts/CrashAlert";
import { lastUsedLine } from "../../lib/lastUsed";
import useMinuteClock from "../ui/useMinuteClock";

const TONES = ["c1", "c2", "c3", "c4"];

const STATUS_TEXT = {
	running: "text-ok",
	building: "text-warn",
	restarting: "text-warn",
	unhealthy: "text-danger",
	crashed: "text-danger",
	stopped: "text-muted",
	waiting: "text-warn",
};

// The card's left edge shows its status (the type tile shows what it is).
export const STRIPE = {
	running: "bg-ok shadow-[0_0_10px_rgb(var(--ok)/0.6)]",
	building: "bg-warn",
	restarting: "bg-warn",
	waiting: "bg-warn",
	unhealthy: "bg-danger",
	crashed: "bg-danger shadow-[0_0_10px_rgb(var(--danger)/0.6)]",
	stopped: "bg-fg/15",
};

export default function SiteCard({
	project,
	index = 0,
	history,
	variant = "comfortable",
	action,
	busy = {},
	pending = {},
	detailsOpen = true,
	onToggleDetails,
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
	const kind = waiting ? "waiting" : projectKind(project);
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
		? "neon-busy border-warn/40"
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
	const isWordPress = project.type === "wordpress" || project.type === "projects";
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
		isWordPress && adminUrl ? (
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

	if (compact) {
		return (
			<article
				aria-label={`${project.domain}, ${statusLabel}`}
				className={`group relative flex min-w-0 flex-col gap-2 rounded-xl border bg-panel/90 px-3 py-2 transition hover:border-accent/40 ${frame} ${
					selected ? "ring-1 ring-accent/50" : ""
				}`}
			>
				{stripe}
				<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
					<div className="flex min-w-0 flex-[1_1_16rem] items-center gap-2.5">
						{tile("sm")}
						<div className="flex min-w-0 flex-col">
							{nameLink("font-display text-[14px] font-semibold leading-tight", true)}
							{hostLink}
						</div>
					</div>
					<span className="w-36 shrink-0 truncate font-mono text-[11px] text-muted" title={meta || undefined}>
						{meta}
					</span>
					<span className={`${LIFT} inline-flex w-24 shrink-0 items-center gap-1`}>
						<span className={`text-[12px] font-semibold capitalize ${STATUS_TEXT[kind] || "text-muted"}`}>{statusLabel}</span>
						{errorHint}
						{shareBadge}
					</span>
					<div className="flex shrink-0 items-center gap-4 font-mono text-[12px] tabular-nums">
						{/* Fixed width, empty while stopped: compact rows keep their columns lined up. */}
						<span className="inline-flex w-52 shrink-0 items-center gap-4">
							{showMetrics ? (
								<>
									<InlineMetric label="CPU" value={resources ? resources.cpu : "—"} warn={resources?.high} />
									<InlineMetric label="MEM" value={resources ? resources.mem : "—"} warn={resources?.high} />
								</>
							) : (
								usedLabel
							)}
						</span>
						{services.length ? (
							<span className="text-muted" title="Running containers">
								{runningServices}/{services.length}
							</span>
						) : null}
					</div>
					<div className={`${LIFT} ml-auto flex shrink-0 items-center gap-1`}>
						{primaryAction}
						{openButton}
						{/* Sites without an admin page keep its space, so compact rows line up. */}
						{adminButton || <span className="inline-block h-8 w-8" aria-hidden />}
						{menu}
					</div>
				</div>
				{siteMissing || project.crash ? <div className="grid gap-1.5">{alerts}</div> : null}
				{cloneDialog}
				{waiting ? (
					<span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
						<span className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-raised">
							<span className="progress-slide block h-full w-2/5 bg-warn shadow-[0_0_10px_rgb(var(--warn))]" />
						</span>
					</span>
				) : null}
			</article>
		);
	}

	const chart = (
		<div>
			<GlowChart values={cpuHistory} tone={tone} height={wide ? 96 : 40} grid />
			<p className="m-0 mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
				{cpuHistory.length > 1 ? "CPU · last 5 min" : "CPU · collecting samples…"}
			</p>
		</div>
	);

	if (wide) {
		return (
			<article
				aria-label={`${project.domain}, ${statusLabel}`}
				className={`group relative grid min-w-0 gap-x-6 gap-y-4 rounded-2xl border bg-panel/90 p-5 transition hover:border-accent/40 ${
					showMetrics || details ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" : ""
				} ${frame} ${selected ? "ring-1 ring-accent/50" : ""}`}
			>
				{stripe}
				<div className="flex min-w-0 flex-col gap-4">
					<header className="flex items-start gap-3">
						{tile("lg")}
						<div className="min-w-0 flex-1">
							<h3 className="m-0 break-words font-display text-[20px] font-semibold leading-snug">{nameLink("")}</h3>
							{hostLink}
							{meta ? <p className="m-0 mt-0.5 truncate font-mono text-[11px] text-muted">{meta}</p> : null}
						</div>
						<div className="flex shrink-0 flex-col items-end gap-1">
							{project.guide ? (
								<Link href={project.guide} className="relative text-[11px] text-muted hover:text-accent">
									Guide
								</Link>
							) : null}
						</div>
					</header>

					<div className={`${LIFT} flex items-center gap-2 text-[12px]`}>
						<span className={`font-semibold capitalize ${STATUS_TEXT[kind] || "text-muted"}`}>{statusLabel}</span>
						{errorHint}
						{shareBadge}
						{services.length ? (
							<span className="font-mono text-muted">
								· {runningServices}/{services.length} containers
							</span>
						) : null}
						{usedLabel ? <span className="text-muted">·</span> : null}
						{usedLabel}
					</div>

					{waiting ? (
						<div className="h-[3px] overflow-hidden rounded-full bg-raised">
							<span className="progress-slide block h-full w-2/5 rounded-full bg-warn shadow-[0_0_10px_rgb(var(--warn))]" />
						</div>
					) : null}

					{alerts}

					{showMetrics ? (
						<div className={`${LIFT} grid grid-cols-3 gap-2`}>
							<Metric boxed label="CPU" value={resources ? resources.cpu : "—"} warn={resources?.high} />
							<Metric boxed label="Memory" value={resources ? resources.mem : "—"} warn={resources?.high} />
							<Metric boxed label="Mem %" value={resources?.memPerc ? resources.memPerc : "—"} hint="Share of the memory Docker can use" />
						</div>
					) : null}

					<footer className={`${LIFT} mt-auto flex flex-wrap items-center gap-2 pt-1`}>
						{primaryAction}
						{openButton}
						{adminButton}
						<div className="ml-auto flex items-center gap-1">{menu}</div>
					</footer>
					{cloneDialog}
				</div>

				{showMetrics || details ? (
					<div className={`${LIFT} flex min-w-0 flex-col gap-4 lg:border-l lg:border-line lg:pl-6`}>
						{showMetrics ? chart : null}
						{details}
					</div>
				) : null}
			</article>
		);
	}

	return (
		<article
			aria-label={`${project.domain}, ${statusLabel}`}
			className={`group relative flex min-w-0 flex-col gap-3 rounded-2xl border bg-panel/90 p-3.5 transition hover:border-accent/40 ${frame} ${
				selected ? "ring-1 ring-accent/50" : ""
			}`}
		>
			{stripe}
			<header className="flex items-start gap-3">
				{tile("md")}
				<div className="min-w-0 flex-1">
					<h3 className="m-0 flex min-w-0 font-display text-[15px] font-semibold leading-snug">{nameLink("", true)}</h3>
					<div className="flex min-w-0">{hostLink}</div>
					{meta ? (
						<p className="m-0 mt-0.5 truncate font-mono text-[11px] text-muted" title={meta}>
							{meta}
						</p>
					) : null}
				</div>
			</header>

			<div className={`${LIFT} flex items-center gap-2 text-[12px]`}>
				<span className={`font-semibold capitalize ${STATUS_TEXT[kind] || "text-muted"}`}>{statusLabel}</span>
				{errorHint}
				{shareBadge}
				{usedLabel ? <span className="min-w-0 truncate">{usedLabel}</span> : null}
				{services.length ? (
					<span className="ml-auto shrink-0 font-mono text-muted">
						{runningServices}/{services.length} containers
					</span>
				) : null}
			</div>

			{waiting ? (
				<div className="h-[3px] overflow-hidden rounded-full bg-raised">
					<span className="progress-slide block h-full w-2/5 rounded-full bg-warn shadow-[0_0_10px_rgb(var(--warn))]" />
				</div>
			) : null}

			{alerts}

			{/* CPU and memory only while running. The card still stretches to its row's height,
			    with the footer at the bottom, so cards in a row stay level. */}
			{running ? (
				<div className="flex items-end gap-3">
					<div className="grid shrink-0 grid-cols-2 gap-3">
						<Metric label="CPU" value={resources ? resources.cpu : "—"} warn={resources?.high} />
						<Metric label="Mem" value={resources ? resources.mem : "—"} warn={resources?.high} />
					</div>
					<div className="min-w-0 flex-1" title="CPU · last 5 min">
						<GlowChart values={cpuHistory} tone={tone} height={34} />
					</div>
				</div>
			) : null}

			<footer className={`${LIFT} mt-auto flex items-center gap-1.5 border-t border-line pt-3`}>
				{primaryAction}
				{openButton}
				{adminButton}
				<div className="ml-auto flex items-center gap-1">{menu}</div>
			</footer>
			{cloneDialog}
		</article>
	);
}

// A row of controls above the card's site page link: the controls take clicks, the
// row's empty space lets them through to the link.
const LIFT =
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

function InlineMetric({ label, value, warn = false }) {
	return (
		<span className="inline-flex items-baseline gap-1.5">
			<span className="text-[10px] uppercase tracking-[0.12em] text-muted">{label}</span>
			<span className={`w-14 truncate ${warn ? "text-warn" : "text-fg"}`}>{value}</span>
		</span>
	);
}

export function CardButton({ label, icon, tone = "", iconOnly = false, disabled, loading, onClick }) {
	const tones = {
		start: "border-ok/50 text-ok hover:bg-ok/10 hover:shadow-[0_0_14px_-4px_rgb(var(--ok)/0.8)]",
		stop: "border-danger/50 text-danger hover:bg-danger/10 hover:shadow-[0_0_14px_-4px_rgb(var(--danger)/0.8)]",
	};
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onClick}
			title={iconOnly ? label : undefined}
			aria-label={iconOnly ? label : undefined}
			className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border text-[12px] ${iconOnly ? "w-8" : "px-2.5"} font-semibold transition disabled:pointer-events-none disabled:opacity-40 ${
				tones[tone] || "border-line text-fg hover:border-accent/50 hover:text-accent"
			}`}
		>
			{loading ? <Spinner className="h-3.5 w-3.5" /> : icon}
			{iconOnly ? null : label}
		</button>
	);
}

// A link styled like CardButton: Open, or Admin for types without one-click sign-in.
// A stopped site's link asks first (onClick runs guardOpen), as the address link does.
function CardLink({ label, url, iconOnly = false, onClick }) {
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
function CardMenu({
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

	useEffect(() => {
		if (!open) return undefined;
		function onPointer(event) {
			if (!root.current?.contains(event.target)) setOpen(false);
		}
		function onKey(event) {
			if (event.key === "Escape") setOpen(false);
		}
		window.addEventListener("pointerdown", onPointer);
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("pointerdown", onPointer);
			window.removeEventListener("keydown", onKey);
		};
	}, [open]);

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
