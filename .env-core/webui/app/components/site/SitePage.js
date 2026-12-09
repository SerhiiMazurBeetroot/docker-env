"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CLONE_TYPES } from "../../lib/clone";
import { projectHasDatabase, projectKind, projectUrls, URL_LABELS, versionMeta } from "../../lib/projects";
import { isBuildingProject, waitLabel } from "../../lib/waiting";
import { Metric, STRIPE, TypeTile } from "../dashboard/card/parts";
import GlowChart from "../ui/GlowChart";
import { typeLogo } from "../../lib/typeLogos";
import DatabaseTools, { databaseLabel, useDatabaseInfo } from "./DatabaseTools";
import {
	IconCamera,
	IconDownload,
	IconChevron,
	IconCopy,
	IconCheck,
	IconDatabase,
	IconExternal,
	IconLayers,
	IconMore,
	IconPlay,
	IconRebuild,
	IconRestart,
	IconStop,
	IconTrash,
	Spinner,
} from "../ui/Icons";
import AdminLoginButton from "./AdminLoginButton";
import CloneDialog from "./CloneDialog";
import ExportDialog from "./ExportDialog";
import { lastUsedLine } from "../../lib/lastUsed";
import useMinuteClock from "../ui/useMinuteClock";
import { EXPORT_TYPES } from "../../lib/exports";
import SiteContainers from "./SiteContainers";
import SiteSettings from "./SiteSettings";
import SiteSnapshots from "./SiteSnapshots";
import SectionMenu, { SectionLayout } from "../ui/SectionMenu";
import CrashAlert from "../alerts/CrashAlert";
import { ShareBanner, ShareButton } from "./SiteShare";
import { SNAPSHOT_TYPES } from "../../lib/snapshots";
import useSiteDetail from "./useSiteDetail";
import useSiteVersions from "./useSiteVersions";
import { useSiteActions } from "../actions/SiteActionsProvider";

const LED = {
	running: "led-on bg-ok",
	waiting: "bg-warn animate-pulsedot",
	building: "bg-warn animate-pulsedot",
	restarting: "bg-warn animate-pulsedot",
	unhealthy: "bg-danger",
	crashed: "bg-danger",
	stopped: "bg-muted/60",
};

/*
 * One site on its own page (/?site=<name>&tab=<tab>): the header with its status and main
 * actions, then tabs. Overview: what the site is made of, versions changeable in place.
 * Database: backups, restore, search and replace, and their activity.
 * Snapshots: the site's files and database saved, to restore later.
 * Containers: each service with its state, ports, logs and start/stop.
 * Settings: files, volumes, env key names, the last action, and Delete site.
 * It is a dashboard view, so the console and running tasks carry on when you go back.
 */
const TABS = [
	{ id: "overview", label: "Overview" },
	{
		id: "database",
		label: "Database",
		when: (project) => projectHasDatabase(project),
	},
	{
		id: "snapshots",
		label: "Snapshots",
		when: (project) => SNAPSHOT_TYPES.has(project.type),
	},
	{ id: "containers", label: "Containers" },
	{ id: "settings", label: "Settings" },
];

export default function SitePage(props) {
	const { project, loading } = props;
	if (!project) {
		return (
			<div className="grid gap-3">
				<BackLink />
				{loading ? (
					<p className="m-0 flex items-center gap-2 text-sm text-muted">
						<Spinner className="h-4 w-4" /> Loading site…
					</p>
				) : (
					<div className="rounded-2xl border border-dashed border-line bg-panel/60 px-6 py-12 text-center text-muted">
						This site is not in your list.
					</div>
				)}
			</div>
		);
	}

	return <SiteView key={project.domain} {...props} />;
}

function SiteView({ project, tab, onTab, history, taken }) {
	const { busy, pending, run, followLogs: onLogs, logContainer, dozzleBase, database } = useSiteActions();
	const onAction = run.site;
	const onDelete = run.delete;
	const onClone = run.clone;
	const onShare = run.share;
	const onExport = run.export;
	const { detail, error } = useSiteDetail(project.domain);
	const tabs = TABS.filter((item) => !item.when || item.when(project));
	const current = tabs.some((item) => item.id === tab) ? tab : "overview";

	return (
		<div className="grid grid-cols-[minmax(0,1fr)] gap-5">
			<SiteHeader
				project={project}
				busy={busy}
				pending={pending}
				onAction={onAction}
				onClone={onClone}
				onShare={onShare}
				onExport={onExport}
				onTab={onTab}
				onDelete={onDelete}
				taken={taken}
			/>
			<CrashAlert banner project={project} onLogs={onLogs} />
			<ShareBanner project={project} busy={busy[project.domain]} onShare={onShare} />
			<SectionLayout
				menu={
					<SectionMenu
						label="Site sections"
						current={current}
						items={tabs.map((item) => ({
							id: item.id,
							label: item.label,
							onClick: () => onTab(item.id),
							count:
								item.id === "containers" && project.services?.length
									? `${project.services.filter((service) => service.running).length}/${project.services.length}`
									: "",
						}))}
					/>
				}
			>
				<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
					<div className="min-w-0">
						{current === "overview" ? (
							<SiteOverview project={project} detail={detail} busy={busy} onVersions={run.versions} onHosts={run.hosts} />
						) : null}
						{current === "database" ? (
							<DatabaseTools
								domain={project.domain}
								activity={database.activity[project.domain] || []}
								onActivity={database.onActivity}
								onRun={run.database}
								log={database.log}
							/>
						) : null}
						{current === "snapshots" ? <SiteSnapshots project={project} busy={busy} onRun={run.snapshot} /> : null}
						{current === "containers" ? (
							<SiteContainers
								project={project}
								detail={detail}
								busy={busy}
								pending={pending}
								logContainer={logContainer}
								dozzleBase={dozzleBase}
								onLogs={onLogs}
								onServiceAction={run.service}
							/>
						) : null}
						{current === "settings" ? (
							<SiteSettings
								project={project}
								detail={detail}
								error={error}
								deleting={busy[project.domain] === "delete"}
								onDelete={onDelete}
							/>
						) : null}
					</div>
					{/* Beside every section on wide screens; on narrower ones only under the Overview. */}
					<SiteSidebar
						project={project}
						history={history}
						current={current}
						onTab={onTab}
						className={current === "overview" ? "" : "hidden xl:grid"}
					/>
				</div>
			</SectionLayout>
		</div>
	);
}

function BackLink() {
	return (
		<Link href="/" className="inline-flex w-fit items-center gap-1 text-sm text-muted no-underline hover:text-fg">
			<IconChevron className="h-3.5 w-3.5 rotate-90" /> Sites
		</Link>
	);
}

function SiteHeader({ project, busy, pending, onAction, onClone, onShare, onExport, onTab, onDelete, taken }) {
	const [cloning, setCloning] = useState(false);
	const [exporting, setExporting] = useState(false);
	const action = busy[project.domain];
	const expect = pending[project.domain];
	const building = isBuildingProject(project);
	const waiting = !!action || !!expect || building;
	const kind = waiting ? "waiting" : projectKind(project);
	const status = waiting ? (building && !action && !expect ? "building" : waitLabel(expect, action)) : kind;
	const running = !!project.running;
	const urls = projectUrls(project);
	const admin = urls.find((item) => item.key === "DOMAIN_ADMIN");
	// The cards leave the type's own version unlabelled (their tile shows the type); here it reads "WordPress 7.1.5".
	const rawMeta = versionMeta(project.type, project.versions);
	const meta = /^\d/.test(rawMeta) ? `${typeLogo(project.type)?.name || project.type} ${rawMeta}` : rawMeta;
	const canClone = CLONE_TYPES.has(project.type) && !!onClone;
	const cloneBlocked = projectHasDatabase(project) && !running ? "Start the site first: its database is copied into the clone" : "";
	const starting = action === "start" || (waiting && expect === "running" && !action);

	return (
		<header className="grid grid-cols-[minmax(0,1fr)] gap-3">
			<BackLink />
			<div className="relative min-w-0 rounded-2xl border border-line bg-panel/90 py-4 pl-5 pr-4">
				{/* The status edge, as on the dashboard cards. */}
				<span aria-hidden className={`absolute inset-y-0 -left-px w-1 rounded-l-2xl ${STRIPE[kind] || STRIPE.stopped}`} />
				<div className="flex flex-wrap items-center gap-x-5 gap-y-4">
					<div className="flex min-w-0 flex-1 basis-[min(20rem,100%)] items-center gap-4">
						<TypeTile type={project.type} status={status} size="lg" />
						<div className="min-w-0">
							<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
								<h2 className="m-0 truncate font-display text-[28px] font-semibold leading-tight">{project.domain}</h2>
								<StatusPill kind={kind} label={status} />
							</div>
							<div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm">
								{project.url ? (
									<a
										href={project.url}
										target="_blank"
										rel="noreferrer"
										className={`inline-flex min-w-0 items-center gap-1 font-mono hover:underline ${running ? "text-accent" : "text-muted"}`}
									>
										<span className="truncate">{project.domainFull || project.url.replace(/^https?:\/\//, "")}</span>
										<span aria-hidden>↗</span>
									</a>
								) : null}
								{meta ? <span className="font-mono text-[12px] text-muted">{meta}</span> : null}
							</div>
						</div>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						{/* The main action: open a running site, start a stopped one. */}
						{admin && (project.type === "wordpress" || project.type === "projects") ? (
							<AdminLoginButton domain={project.domain} fallback={admin.url} disabled={!running} />
						) : admin ? (
							<LinkButton href={admin.url} label="Admin" disabled={!running} />
						) : null}
						{running || !project.url ? (
							project.url ? (
								<LinkButton href={project.url} label="Open site" primary />
							) : null
						) : (
							<PrimaryButton
								label="Start"
								icon={<IconPlay />}
								loading={starting}
								disabled={waiting}
								onClick={() => onAction("start", project.domain)}
							/>
						)}

						<div className="inline-flex h-8 overflow-hidden rounded-lg border border-line" role="group" aria-label="Site containers">
							{running ? (
								<SegmentButton
									label="Stop"
									icon={<IconStop />}
									tone="danger"
									disabled={waiting}
									loading={action === "stop"}
									onClick={() => onAction("stop", project.domain)}
								/>
							) : project.url ? null : (
								<SegmentButton
									label="Start"
									icon={<IconPlay />}
									tone="ok"
									disabled={waiting}
									loading={starting}
									onClick={() => onAction("start", project.domain)}
								/>
							)}
							<SegmentButton
								label="Restart"
								icon={<IconRestart />}
								disabled={!running || waiting}
								loading={action === "restart"}
								onClick={() => onAction("restart", project.domain)}
							/>
							<SegmentButton
								label="Rebuild"
								icon={<IconRebuild />}
								disabled={waiting}
								loading={action === "rebuild"}
								onClick={() => onAction("rebuild", project.domain)}
							/>
						</div>

						<ShareButton project={project} disabled={waiting} loading={action === "share"} onShare={onShare} />
						<PageMenu
							busy={action === "clone" || action === "delete"}
							items={[
								canClone && {
									label: "Clone…",
									icon: <IconCopy className="h-4 w-4" />,
									onClick: () => setCloning(true),
									disabled: waiting || !!cloneBlocked,
									title: cloneBlocked,
								},
								EXPORT_TYPES.has(project.type) &&
									onExport && {
										label: "Export…",
										icon: <IconDownload />,
										onClick: () => setExporting(true),
									},
								SNAPSHOT_TYPES.has(project.type) && {
									label: "Snapshots",
									icon: <IconCamera />,
									onClick: () => onTab("snapshots"),
								},
								{
									label: "Containers and logs",
									icon: <IconLayers />,
									onClick: () => onTab("containers"),
								},
								"-",
								onDelete && {
									label: "Delete site…",
									icon: <IconTrash />,
									onClick: () => onDelete(project.domain),
									disabled: waiting,
									danger: true,
								},
							]}
						/>
					</div>
				</div>
			</div>
			{canClone ? <CloneDialog project={project} taken={taken} open={cloning} onClose={() => setCloning(false)} onClone={onClone} /> : null}
			{onExport ? (
				<ExportDialog project={project} open={exporting} busy={action} onClose={() => setExporting(false)} onExport={onExport} />
			) : null}
		</header>
	);
}

const PILL = {
	running: "border-ok/40 bg-ok/10 text-ok",
	unhealthy: "border-danger/40 bg-danger/10 text-danger",
	crashed: "border-danger/40 bg-danger/10 text-danger",
	stopped: "border-line bg-fg/[0.04] text-muted",
};

function StatusPill({ kind, label }) {
	return (
		<span
			className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold capitalize ${PILL[kind] || "border-warn/40 bg-warn/10 text-warn"}`}
		>
			<span className={`led h-1.5 w-1.5 ${LED[kind] || LED.stopped}`} />
			{label}
		</span>
	);
}

function LinkButton({ href, label, disabled, primary = false }) {
	return (
		<a
			href={href}
			target="_blank"
			rel="noreferrer"
			aria-disabled={disabled || undefined}
			title={disabled ? "Start the site to open it" : undefined}
			className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold no-underline transition ${
				primary ? "bg-accent text-ink hover:brightness-110" : "border border-line text-fg hover:border-accent/50 hover:text-accent"
			} ${disabled ? "pointer-events-none opacity-40" : ""}`}
		>
			<IconExternal className="h-3.5 w-3.5" />
			{label}
		</a>
	);
}

function PrimaryButton({ label, icon, loading, disabled, onClick }) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-ok px-3 text-[12px] font-semibold text-ink transition hover:brightness-110 disabled:pointer-events-none disabled:opacity-50"
		>
			{loading ? <Spinner className="h-3.5 w-3.5" /> : icon}
			{label}
		</button>
	);
}

// One part of the Stop · Restart · Rebuild group. The label hides on narrow screens.
function SegmentButton({ label, icon, tone = "", loading, disabled, onClick }) {
	const tones = {
		danger: "text-danger hover:bg-danger/10",
		ok: "text-ok hover:bg-ok/10",
	};
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			title={label}
			aria-label={label}
			className={`inline-flex items-center gap-1.5 border-l border-line px-2.5 text-[12px] font-semibold transition first:border-l-0 disabled:pointer-events-none disabled:opacity-40 ${
				tones[tone] || "text-fg hover:bg-fg/[0.06] hover:text-accent"
			}`}
		>
			{loading ? <Spinner className="h-3.5 w-3.5" /> : icon}
			<span className="hidden sm:inline">{label}</span>
		</button>
	);
}

// The ⋯ menu: what is used less often. ITEMS: { label, icon, onClick, disabled, danger, title },
// "-" for a divider, or false to leave one out.
function PageMenu({ items, busy }) {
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

	const list = items.filter(Boolean).filter((item, index, all) => item !== "-" || (index > 0 && index < all.length - 1));

	return (
		<div className="relative" ref={root}>
			<button
				type="button"
				title="More actions"
				aria-label="More actions"
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted hover:border-accent/50 hover:text-fg"
			>
				{busy ? <Spinner className="h-3.5 w-3.5" /> : <IconMore />}
			</button>
			{open ? (
				<div
					role="menu"
					className="absolute right-0 top-[calc(100%+0.35rem)] z-40 min-w-[13rem] overflow-hidden rounded-xl border border-line bg-panel py-1 shadow-card"
				>
					{list.map((item, index) =>
						item === "-" ? (
							<div key={`d${index}`} className="my-1 border-t border-line" />
						) : (
							<button
								key={item.label}
								type="button"
								role="menuitem"
								disabled={item.disabled}
								title={item.title || undefined}
								onClick={() => {
									setOpen(false);
									item.onClick();
								}}
								className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-semibold disabled:pointer-events-none disabled:opacity-40 ${
									item.danger ? "text-danger hover:bg-danger/10" : "text-fg hover:bg-fg/10"
								}`}
							>
								{item.icon}
								{item.label}
							</button>
						),
					)}
				</div>
			) : null}
		</div>
	);
}

function SiteOverview({ project, detail, busy, onVersions, onHosts }) {
	const versions = useSiteVersions(project.domain, onVersions);
	const paths = detail?.paths;
	const siteBusy = !!busy[project.domain];
	const hostsMissing = !!(project.hosts && project.hosts.readable !== false && !project.hosts.site);
	const tools = projectUrls(project).filter((item) => item.key !== "DOMAIN_FULL" && item.key !== "DOMAIN_ADMIN");

	return (
		<div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
			{versions.confirmDialog}
			<Panel title="Versions" hint={versions.rows.length ? "Pick a version and Apply: the site is rebuilt with it." : ""}>
				{versions.error ? (
					<Row label="Versions">
						<span className="text-danger">{versions.error}</span>
					</Row>
				) : null}
				{!versions.info && !versions.error ? (
					<Row label="Versions">
						<span className="flex items-center gap-2 text-muted">
							<Spinner className="h-3.5 w-3.5" /> Reading versions…
						</span>
					</Row>
				) : null}
				{versions.info && !versions.rows.length ? (
					<Row label="Versions">
						<span className="text-muted">This site type has no versions to change here.</span>
					</Row>
				) : null}
				{versions.rows.map((row, index) => (
					<Row
						key={row.key}
						label={row.label}
						note={row.backsUp ? "Backs up the database first" : row.forwardOnly ? "Moves forward only" : ""}
						last={index === versions.rows.length - 1 && !versions.changed.length}
					>
						<select
							value={versions.value(row)}
							disabled={versions.running || siteBusy}
							onChange={(event) => versions.pick(row.key, event.target.value)}
							aria-label={`${row.label} version`}
							className="h-8 w-44 max-w-full rounded-lg border border-line bg-raised pl-2.5 pr-8 font-mono text-[13px] outline-none focus:border-accent/50"
						>
							{versions.choicesFor(row).map((item) => (
								<option key={item} value={item}>
									{item}
									{item === row.current ? " (current)" : ""}
								</option>
							))}
						</select>
					</Row>
				))}
				{versions.changed.length ? (
					<div className="flex flex-wrap items-center gap-2 bg-accent/[0.07] px-4 py-2.5 text-sm">
						<span className="min-w-0 flex-1 text-fg">
							{versions.changed
								.map((key) => {
									const row = versions.rows.find((item) => item.key === key);
									return `${row.label} ${row.current} → ${versions.changes[key]}`;
								})
								.join(", ")}
							<span className="text-muted">
								{" "}
								· {versions.blocked || (versions.backsUp ? "backs up the database, then rebuilds" : "rebuilds the site, about a minute")}
							</span>
						</span>
						<button
							type="button"
							onClick={versions.apply}
							disabled={versions.running || siteBusy || !!versions.blocked}
							className="h-8 rounded-lg bg-accent px-3 text-[13px] font-semibold text-ink hover:brightness-110 disabled:opacity-50"
						>
							{versions.running ? "Applying…" : "Apply"}
						</button>
						<button
							type="button"
							onClick={versions.reset}
							disabled={versions.running}
							className="h-8 rounded-lg px-2.5 text-[13px] text-muted hover:text-fg"
						>
							Cancel
						</button>
					</div>
				) : null}
			</Panel>

			<Panel title="Address and files">
				<Row
					label="Address"
					note={hostsMissing ? "Missing from your hosts file, so it does not open yet" : ""}
					warn={hostsMissing}
					action={
						hostsMissing ? (
							<button
								type="button"
								onClick={() => onHosts?.("add", project.domain)}
								disabled={!!busy[`hosts:${project.domain}`]}
								className="h-8 rounded-lg border border-warn/40 px-2.5 text-[12px] font-semibold text-warn hover:bg-warn/10 disabled:opacity-50"
							>
								Add to hosts file
							</button>
						) : null
					}
				>
					{project.url ? (
						<a href={project.url} target="_blank" rel="noreferrer" className="font-mono text-fg hover:text-accent hover:underline">
							{project.domainFull}
						</a>
					) : (
						<span className="font-mono">{project.domainFull || "—"}</span>
					)}
				</Row>
				{tools.length ? (
					<Row label="Tools">
						<span className="flex flex-wrap gap-1.5">
							{tools.map((item) => (
								<a
									key={item.key}
									href={item.url}
									target="_blank"
									rel="noreferrer"
									className="inline-flex h-7 items-center gap-1 rounded-md border border-line px-2 text-[12px] font-semibold text-fg no-underline hover:border-accent/50 hover:text-accent"
								>
									{URL_LABELS[item.key] || item.key}{" "}
									<span aria-hidden className="text-muted">
										↗
									</span>
								</a>
							))}
						</span>
					</Row>
				) : null}
				<LastUsedRow project={project} />
				<Row label="Folder" last>
					{paths?.root ? <PathValue path={paths.root} editor={detail?.editor?.root} /> : <span className="text-muted">…</span>}
				</Row>
			</Panel>
		</div>
	);
}

// Running: "Now". Stopped: when it was last used, amber after a month unused.
function LastUsedRow({ project }) {
	const now = useMinuteClock();
	if (project.running) return <Row label="Last used">Now (running)</Row>;
	const used = now ? lastUsedLine(project, now) : { text: "" };
	if (!used.text) return null;
	return (
		<Row
			label="Last used"
			note={used.idle ? "Not started for a month or more. Delete it, or export it first to keep a copy." : ""}
			warn={used.idle}
		>
			<span title={used.title}>{used.text.replace(/^used /, "")[0].toUpperCase() + used.text.replace(/^used /, "").slice(1)}</span>
		</Row>
	);
}

function Panel({ title, hint = "", action = null, children }) {
	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
				<div className="min-w-0">
					<h3 className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted">{title}</h3>
					{hint ? <p className="m-0 mt-0.5 text-xs text-muted">{hint}</p> : null}
				</div>
				{action}
			</div>
			{children}
		</section>
	);
}

// A label, its value (with an optional note under it) and an action at the end of the row.
function Row({ label, note = "", warn = false, action = null, last = false, children }) {
	return (
		<div
			className={`grid grid-cols-1 items-center gap-x-4 gap-y-1.5 px-4 py-3 text-sm sm:grid-cols-[7.5rem_minmax(0,1fr)_auto] ${last ? "" : "border-b border-line"}`}
		>
			<dt className="text-muted">{label}</dt>
			<dd className="m-0 min-w-0">
				{children}
				{note ? <p className={`m-0 mt-1 text-xs ${warn ? "text-warn" : "text-muted"}`}>{note}</p> : null}
			</dd>
			{action ? <div className="flex items-center gap-2 sm:justify-end">{action}</div> : null}
		</div>
	);
}

// What runs now: CPU and memory with the last minutes of CPU, and each container's state.
// What runs now and the database, beside the site's sections.
function SiteSidebar({ project, history, current, onTab, className = "" }) {
	const { info: database } = useDatabaseInfo(project.domain);
	return (
		<aside className={`grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 xl:sticky xl:top-6 ${className}`}>
			<LivePanel project={project} history={history} onContainers={current === "containers" ? null : () => onTab("containers")} />
			{database?.dbType ? <DatabasePanel database={database} onOpen={current === "database" ? null : () => onTab("database")} /> : null}
		</aside>
	);
}

function LivePanel({ project, history, onContainers }) {
	const running = !!project.running;
	const resources = project.resources;
	const services = project.services || [];
	const up = services.filter((item) => item.running).length;
	const cpu = history?.cpu || [];

	return (
		<Panel
			title="Live"
			action={
				onContainers ? (
					<button type="button" onClick={onContainers} className="text-[12px] font-semibold text-accent hover:underline">
						Containers and logs →
					</button>
				) : null
			}
		>
			<div className="grid">
				{running ? (
					<div className="grid content-start gap-3 border-b border-line px-4 py-3">
						<div className="grid grid-cols-2 gap-2">
							<Metric boxed label="CPU" value={resources ? resources.cpu : "—"} warn={resources?.high} />
							<Metric boxed label="Memory" value={resources ? resources.mem : "—"} warn={resources?.high} />
						</div>
						<div>
							<GlowChart values={cpu} tone="c1" height={56} grid />
							<p className="m-0 mt-1 text-[11px] text-muted">{cpu.length > 1 ? "CPU · last 5 min" : "CPU · collecting samples…"}</p>
						</div>
					</div>
				) : (
					<p className="m-0 border-b border-line px-4 py-3 text-sm text-muted">Stopped. Start the site to see CPU and memory.</p>
				)}
				<div className="px-4 py-3">
					<p className="m-0 mb-2 text-xs text-muted">
						{services.length ? `${up} of ${services.length} containers running` : "No containers yet"}
					</p>
					<ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-1.5 p-0">
						{services.map((item) => (
							<li key={item.service || item.name} className="flex items-center gap-2 text-[13px]">
								<span
									className={`led h-1.5 w-1.5 shrink-0 ${item.running ? LED.running : item.health === "unhealthy" ? LED.unhealthy : LED.stopped}`}
								/>
								<span className="min-w-0 flex-1 truncate font-mono">{item.service || item.name}</span>
								<span className={`shrink-0 text-xs ${item.running ? "text-ok" : "text-muted"}`}>
									{item.running
										? item.health === "unhealthy"
											? "unhealthy"
											: "running"
										: !item.state || item.state === "missing"
											? "stopped"
											: item.state}
								</span>
							</li>
						))}
					</ul>
				</div>
			</div>
		</Panel>
	);
}

function DatabasePanel({ database, onOpen }) {
	return (
		<Panel title="Database">
			<div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
				<div className="flex min-w-0 items-center gap-3">
					<span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
						<IconDatabase className="h-4 w-4" />
					</span>
					<div className="min-w-0 text-sm">
						<p className="m-0 font-semibold">{databaseLabel(database.dbType)}</p>
						<p className="m-0 truncate font-mono text-xs text-muted">
							{database.dbName || "—"} ·{" "}
							<span className={database.running ? "text-ok" : "text-muted"}>{database.running ? "running" : "stopped"}</span>
						</p>
					</div>
				</div>
				{onOpen ? (
					<button
						type="button"
						onClick={onOpen}
						className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg hover:border-accent/50 hover:text-accent"
					>
						Backups, restore and search-replace →
					</button>
				) : null}
			</div>
		</Panel>
	);
}

function PathValue({ path, editor = "" }) {
	const [copied, setCopied] = useState(false);
	async function copy() {
		try {
			await navigator.clipboard.writeText(path);
			setCopied(true);
			setTimeout(() => setCopied(false), 1500);
		} catch {
			// clipboard not available
		}
	}
	return (
		<span className="flex min-w-0 items-center gap-1.5">
			<span className="truncate font-mono text-[13px]" title={path}>
				{path}
			</span>
			<button
				type="button"
				onClick={copy}
				className="shrink-0 rounded p-1 text-muted hover:bg-accent/15 hover:text-accent"
				title="Copy path"
				aria-label="Copy path"
			>
				{copied ? <IconCheck className="h-3.5 w-3.5" /> : <IconCopy className="h-3.5 w-3.5" />}
			</button>
			{editor ? (
				<a
					href={editor}
					className="shrink-0 rounded px-1.5 py-0.5 text-[12px] font-semibold text-muted no-underline hover:bg-accent/15 hover:text-accent"
					title="Open in your editor"
				>
					Open in editor
				</a>
			) : null}
		</span>
	);
}
