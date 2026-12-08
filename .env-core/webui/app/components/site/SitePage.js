"use client";

import Link from "next/link";
import { useState } from "react";
import { CLONE_TYPES } from "../../lib/clone";
import { projectHasDatabase, projectKind, projectUrls, typeTone, URL_LABELS } from "../../lib/projects";
import { isBuildingProject, waitLabel } from "../../lib/waiting";
import { CardButton } from "../dashboard/SiteCard";
import DatabaseTools, { databaseLabel, useDatabaseInfo } from "./DatabaseTools";
import { IconChevron, IconCopy, IconCheck, IconDatabase, IconExternal, IconPlay, IconRebuild, IconRestart, IconStop, Spinner } from "../ui/Icons";
import CloneDialog from "./CloneDialog";
import SiteContainers from "./SiteContainers";
import SiteSettings from "./SiteSettings";
import useSiteDetail from "./useSiteDetail";
import useSiteVersions from "./useSiteVersions";

const LED = {
	running: "led-on bg-ok",
	waiting: "bg-warn animate-pulsedot",
	building: "bg-warn animate-pulsedot",
	restarting: "bg-warn animate-pulsedot",
	unhealthy: "bg-danger",
	stopped: "bg-muted/60",
};
const STATUS_TEXT = { running: "text-ok", unhealthy: "text-danger", stopped: "text-muted" };

/*
 * One site on its own page (/?site=<name>&tab=<tab>): the header with its status and main
 * actions, then tabs. Overview: what the site is made of, versions changeable in place.
 * Database: backups, restore, search and replace, and their activity.
 * Containers: each service with its state, ports, logs and start/stop.
 * Settings: files, volumes, env key names, the last action, and Delete site.
 * It is a dashboard view, so the console and running tasks carry on when you go back.
 */
const TABS = [
	{ id: "overview", label: "Overview" },
	{ id: "database", label: "Database", when: (project) => projectHasDatabase(project) },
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

function SiteView({ project, tab, onTab, busy, pending, onAction, onVersions, onHosts, onLogs, onServiceAction, onDelete, onClone, taken, logContainer, dozzleBase, database }) {
	const { detail, error } = useSiteDetail(project.domain);
	const tabs = TABS.filter((item) => !item.when || item.when(project));
	const current = tabs.some((item) => item.id === tab) ? tab : "overview";

	return (
		<div className="grid gap-5">
			<SiteHeader project={project} busy={busy} pending={pending} onAction={onAction} onClone={onClone} taken={taken} />
			{tabs.length > 1 ? (
				<nav className="flex gap-1 border-b border-line" aria-label="Site sections">
					{tabs.map((item) => (
						<button
							key={item.id}
							type="button"
							onClick={() => onTab(item.id)}
							aria-current={item.id === current ? "page" : undefined}
							className={`-mb-px border-b-2 px-3 py-2 text-sm transition ${
								item.id === current ? "border-accent font-semibold text-fg" : "border-transparent text-muted hover:text-fg"
							}`}
						>
							{item.label}
						</button>
					))}
				</nav>
			) : null}
			{current === "overview" ? (
				<SiteOverview project={project} detail={detail} busy={busy} onVersions={onVersions} onDatabase={() => onTab("database")} onHosts={onHosts} />
			) : null}
			{current === "database" ? (
				<DatabaseTools
					domain={project.domain}
					activity={database.activity}
					onActivity={database.onActivity}
					onRun={database.onRun}
					log={database.log}
				/>
			) : null}
			{current === "containers" ? (
				<SiteContainers
					project={project}
					detail={detail}
					busy={busy}
					pending={pending}
					logContainer={logContainer}
					dozzleBase={dozzleBase}
					onLogs={onLogs}
					onServiceAction={onServiceAction}
				/>
			) : null}
			{current === "settings" ? (
				<SiteSettings project={project} detail={detail} error={error} deleting={busy[project.domain] === "delete"} onDelete={onDelete} />
			) : null}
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

function SiteHeader({ project, busy, pending, onAction, onClone, taken }) {
	const [cloning, setCloning] = useState(false);
	const action = busy[project.domain];
	const expect = pending[project.domain];
	const building = isBuildingProject(project);
	const waiting = !!action || !!expect || building;
	const kind = waiting ? "waiting" : projectKind(project);
	const status = waiting ? (building && !action && !expect ? "building" : waitLabel(expect, action)) : kind;
	const running = !!project.running;
	const urls = projectUrls(project);
	const admin = urls.find((item) => item.key === "DOMAIN_ADMIN");

	return (
		<header className="grid gap-3">
			<BackLink />
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2.5">
						<span className={`led shrink-0 ${LED[kind] || LED.stopped}`} />
						<h2 className="m-0 truncate font-display text-3xl font-semibold">{project.domain}</h2>
						<span className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${typeTone(project.type)}`}>{project.type || "site"}</span>
						<span className={`text-sm font-semibold capitalize ${STATUS_TEXT[kind] || "text-warn"}`}>{status}</span>
					</div>
					{project.url ? (
						<a
							href={project.url}
							target="_blank"
							rel="noreferrer"
							className={`mt-1 inline-flex items-center gap-1 font-mono text-sm hover:underline ${running ? "text-accent" : "text-muted"}`}
						>
							{project.domainFull || project.url.replace(/^https?:\/\//, "")} <span aria-hidden>↗</span>
						</a>
					) : null}
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					{admin && (project.type === "wordpress" || project.type === "projects") ? (
						<AdminLoginButton domain={project.domain} fallback={admin.url} disabled={!running} />
					) : admin ? (
						<LinkButton href={admin.url} label="Admin" disabled={!running} />
					) : null}
					{project.url ? <LinkButton href={project.url} label="Open site" disabled={!running} /> : null}
					{running ? (
						<CardButton label="Stop" icon={<IconStop />} tone="stop" disabled={waiting} loading={action === "stop"} onClick={() => onAction("stop", project.domain)} />
					) : (
						<CardButton
							label="Start"
							icon={<IconPlay />}
							tone="start"
							disabled={waiting}
							loading={action === "start" || (waiting && expect === "running" && !action)}
							onClick={() => onAction("start", project.domain)}
						/>
					)}
					<CardButton label="Restart" icon={<IconRestart />} iconOnly disabled={!running || waiting} loading={action === "restart"} onClick={() => onAction("restart", project.domain)} />
					<CardButton label="Rebuild" icon={<IconRebuild />} iconOnly disabled={waiting} loading={action === "rebuild"} onClick={() => onAction("rebuild", project.domain)} />
					{CLONE_TYPES.has(project.type) && onClone ? (
						<span title={projectHasDatabase(project) && !running ? "Start the site first: its database is copied into the clone" : undefined}>
							<CardButton
								label="Clone"
								icon={<IconCopy className="h-3.5 w-3.5" />}
								disabled={waiting || (projectHasDatabase(project) && !running)}
								loading={action === "clone"}
								onClick={() => setCloning(true)}
							/>
						</span>
					) : null}
				</div>
			</div>
			<CloneDialog project={project} taken={taken} open={cloning} onClose={() => setCloning(false)} onClone={onClone} />
		</header>
	);
}

// WordPress: signs the first administrator straight in (a one-time link, see lib/wpLogin.js).
// The tab opens on the click itself, or the browser would block it after the request;
// when the link can not be made, it shows the normal wp-admin login instead.
function AdminLoginButton({ domain, fallback, disabled }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	async function open() {
		const tab = window.open("about:blank", "_blank");
		if (tab) tab.opener = null;
		setBusy(true);
		setError("");
		let url = fallback;
		try {
			const response = await fetch(`/api/projects/${encodeURIComponent(domain)}/wp-login`, { method: "POST" });
			const body = await response.json().catch(() => ({}));
			if (body?.ok && body.url) url = body.url;
			else setError(body?.error || "Could not sign in: the login page opened instead.");
		} catch {
			setError("Could not sign in: the login page opened instead.");
		}
		setBusy(false);
		if (tab) tab.location.href = url;
		else window.open(url, "_blank", "noopener");
	}

	return (
		<span className="relative inline-flex">
			<button
				type="button"
				onClick={open}
				disabled={disabled || busy}
				title={disabled ? "Start the site to open it" : error || "Opens wp-admin, already signed in"}
				className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg transition hover:border-accent/50 hover:text-accent disabled:pointer-events-none disabled:opacity-40"
			>
				{busy ? <Spinner className="h-3.5 w-3.5" /> : <IconExternal className="h-3.5 w-3.5" />}
				Admin
			</button>
			{error ? (
				<span role="status" className="absolute right-0 top-[calc(100%+0.35rem)] z-20 w-60 rounded-lg border border-warn/40 bg-panel px-2.5 py-1.5 text-[11px] text-warn shadow-card">
					{error}
				</span>
			) : null}
		</span>
	);
}

function LinkButton({ href, label, disabled }) {
	return (
		<a
			href={href}
			target="_blank"
			rel="noreferrer"
			aria-disabled={disabled || undefined}
			title={disabled ? "Start the site to open it" : undefined}
			className={`inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg no-underline transition hover:border-accent/50 hover:text-accent ${
				disabled ? "pointer-events-none opacity-40" : ""
			}`}
		>
			<IconExternal className="h-3.5 w-3.5" />
			{label}
		</a>
	);
}

function SiteOverview({ project, detail, busy, onVersions, onDatabase, onHosts }) {
	const versions = useSiteVersions(project.domain, onVersions);
	const { info: database } = useDatabaseInfo(project.domain);
	const paths = detail?.paths;
	const siteBusy = !!busy[project.domain];
	const hostsMissing = !!(project.hosts && project.hosts.readable !== false && !project.hosts.site);
	const tools = projectUrls(project).filter((item) => item.key !== "DOMAIN_FULL" && item.key !== "DOMAIN_ADMIN");


	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Overview</div>
			<dl className="m-0">
				{versions.error ? <Row label="Versions"><span className="text-danger">{versions.error}</span></Row> : null}
				{!versions.info && !versions.error ? (
					<Row label="Versions">
						<span className="flex items-center gap-2 text-muted">
							<Spinner className="h-3.5 w-3.5" /> Reading versions…
						</span>
					</Row>
				) : null}
				{versions.rows.map((row) => (
					<Row
						key={row.key}
						label={row.label}
						aside={row.backsUp ? "backs up the database first" : row.forwardOnly ? "moves forward only" : ""}
					>
						<select
							value={versions.value(row)}
							disabled={versions.running || siteBusy}
							onChange={(event) => versions.pick(row.key, event.target.value)}
							aria-label={`${row.label} version`}
							className="h-8 w-40 rounded-lg border border-line bg-raised pl-2.5 pr-8 font-mono text-[13px] outline-none focus:border-accent/50"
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
					<div className="flex flex-wrap items-center gap-2 border-b border-line bg-accent/[0.07] px-4 py-2.5 text-sm">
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
						<button type="button" onClick={versions.reset} disabled={versions.running} className="h-8 rounded-lg px-2.5 text-[13px] text-muted hover:text-fg">
							Cancel
						</button>
					</div>
				) : null}

				{database?.dbType ? (
					<Row
						label="Database"
						action={
							<button
								type="button"
								onClick={onDatabase}
								className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg hover:border-accent/50 hover:text-accent"
							>
								<IconDatabase className="h-3.5 w-3.5" /> Database tools
							</button>
						}
					>
						<span>
							{databaseLabel(database.dbType)}
							{database.dbName ? <span className="font-mono text-muted"> · {database.dbName}</span> : null}
							<span className={database.running ? "text-ok" : "text-muted"}> · {database.running ? "running" : "stopped"}</span>
						</span>
					</Row>
				) : null}

				<Row
					label="Address"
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
					<span className="font-mono">{project.domainFull || "—"}</span>
					{hostsMissing ? <span className="text-warn"> · missing from your hosts file</span> : null}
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
									className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-[12px] text-fg no-underline hover:border-accent/50 hover:text-accent"
								>
									{URL_LABELS[item.key] || item.key} <span aria-hidden>↗</span>
								</a>
							))}
						</span>
					</Row>
				) : null}

				<Row label="Folder" last>
					{paths?.root ? <PathValue path={paths.root} /> : <span className="text-muted">…</span>}
				</Row>
			</dl>
		</section>
	);
}

function Row({ label, aside = "", action = null, last = false, children }) {
	return (
		<div className={`grid grid-cols-1 items-center gap-x-4 gap-y-1.5 px-4 py-3 text-sm sm:grid-cols-[8.5rem_minmax(0,1fr)_auto] ${last ? "" : "border-b border-line"}`}>
			<dt className="text-muted">{label}</dt>
			<dd className="m-0 min-w-0">{children}</dd>
			<div className="flex items-center gap-2 sm:justify-end">
				{aside ? <span className="text-xs text-muted">{aside}</span> : null}
				{action}
			</div>
		</div>
	);
}

function PathValue({ path }) {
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
			<button type="button" onClick={copy} className="shrink-0 rounded p-1 text-muted hover:bg-accent/15 hover:text-accent" title="Copy path" aria-label="Copy path">
				{copied ? <IconCheck className="h-3.5 w-3.5" /> : <IconCopy className="h-3.5 w-3.5" />}
			</button>
		</span>
	);
}
