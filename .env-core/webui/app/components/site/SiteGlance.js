"use client";

import { SNAPSHOT_TYPES } from "../../lib/snapshots";
import { formatBytes, timeAgo } from "../../lib/format";
import { lastUsedLine } from "../../lib/lastUsed";
import useMinuteClock from "../ui/useMinuteClock";
import useSiteSnapshots from "./useSiteSnapshots";
import { snapshotTitle } from "./SiteSnapshots";
import { Panel, Row } from "./pageParts";
import CardButton from "../ui/CardButton";
import { IconRestart } from "../ui/Icons";
import { useSiteActions } from "../actions/SiteActionsProvider";
import SiteXdebug from "./SiteXdebug";

/*
 * Overview → At a glance: what helps decide what to do with a site, most of all a stopped
 * one. When it was last used (stopped sites; amber after a month), its size on disk, its latest
 * snapshot and database backup, and the last command if it failed. Each links to its section.
 * What stops the site from working shows first: a create whose install failed, with Retry
 * install, and an address missing from the hosts file.
 */
export default function SiteGlance({ project, detail, database, busy, onHosts, onTab }) {
	const now = useMinuteClock();
	const snapshotsHere = SNAPSHOT_TYPES.has(project.type);
	const backups = database?.dbType ? database.files || [] : null;
	const failed = project.notice?.ok === false && project.notice.message ? project.notice : null;

	return (
		<Panel title="At a glance">
			{project.installFailed ? <InstallRow project={project} /> : null}
			<HostsRow project={project} busy={!!busy[`hosts:${project.domain}`]} onHosts={onHosts} />
			<LastUsed project={project} now={now} />
			<Row label="Size on disk">
				{detail?.disk?.project ? (
					<span className="font-mono">{detail.disk.project}</span>
				) : (
					<span className="text-muted">{detail ? "Measuring…" : "…"}</span>
				)}
			</Row>
			<SiteXdebug project={project} />
			{snapshotsHere ? <LatestSnapshot project={project} now={now} onOpen={() => onTab("snapshots")} /> : null}
			{backups ? (
				<Row label="Database backup" action={<SectionLink label="Database" onClick={() => onTab("database")} />}>
					{backups.length ? (
						<span title={new Date(backups[0].mtime).toLocaleString()}>
							{timeAgo(backups[0].mtime, now || undefined)} <span className="text-muted">· {formatBytes(backups[0].size)}</span>
						</span>
					) : (
						<span className="text-muted">None yet</span>
					)}
				</Row>
			) : null}
			{failed ? (
				<Row label="Last command" warn note={failed.message}>
					<span className="text-danger">{failed.action && failed.action !== "cli" ? `${failed.action} failed` : "Failed"}</span>
				</Row>
			) : null}
		</Panel>
	);
}

// A create whose install (or the check after it) failed: Retry install runs only the
// steps that did not finish (sh/project/docker/docker_retry_install.sh). Needs the site running.
function InstallRow({ project }) {
	const { busy, run } = useSiteActions();
	const action = busy[project.domain];
	const running = !!project.running;
	return (
		<Row
			label="Install"
			warn
			note={
				running
					? "The create did not finish. Fix what its log names, then retry: only the missing steps run."
					: "The create did not finish. Start the site, then retry the install."
			}
			action={
				<CardButton
					label="Retry install"
					icon={<IconRestart />}
					disabled={!running || !!action}
					loading={action === "install"}
					onClick={() => run.site("install", project.domain)}
				/>
			}
		>
			<span className="text-danger">Did not finish</span>
		</Row>
	);
}

// Only while the site's name is not in the hosts file, so its address does not open.
function HostsRow({ project, busy, onHosts }) {
	const missing = !!(project.hosts && project.hosts.readable !== false && !project.hosts.site);
	if (!missing) return null;
	return (
		<Row
			label="Address"
			note="Missing from your hosts file, so it does not open yet"
			warn
			action={
				<button
					type="button"
					onClick={() => onHosts?.("add", project.domain)}
					disabled={busy}
					className="h-8 rounded-lg border border-warn/40 px-2.5 text-[12px] font-semibold text-warn hover:bg-warn/10 disabled:opacity-50"
				>
					Add to hosts file
				</button>
			}
		>
			<span className="break-all font-mono">{project.domainFull || "—"}</span>
		</Row>
	);
}

// When a stopped site was last used, amber after a month. The header says a site is running.
function LastUsed({ project, now }) {
	if (project.running) return null;
	const used = now ? lastUsedLine(project, now) : { text: "" };
	if (!used.text) return null;
	const text = used.text.replace(/^used /, "");
	return (
		<Row
			label="Last used"
			note={used.idle ? "Not started for a month or more. Delete it, or export it first to keep a copy." : ""}
			warn={used.idle}
		>
			<span title={used.title}>{text[0].toUpperCase() + text.slice(1)}</span>
		</Row>
	);
}

function LatestSnapshot({ project, now, onOpen }) {
	const { info } = useSiteSnapshots(project.domain, project.running);
	if (info && !info.supported) return null;
	const latest = info?.snapshots?.[0];
	return (
		<Row label="Latest snapshot" action={<SectionLink label="Snapshots" onClick={onOpen} />}>
			{!info ? (
				<span className="text-muted">…</span>
			) : latest ? (
				<span className="flex min-w-0 items-baseline gap-1.5">
					<span className="min-w-0 truncate" title={snapshotTitle(latest)}>
						{latest.name || "Unnamed"}
					</span>
					<span className="shrink-0 text-muted" title={new Date(latest.created).toLocaleString()}>
						· {timeAgo(latest.created, now || undefined)}
					</span>
				</span>
			) : (
				<span className="text-muted">None yet</span>
			)}
		</Row>
	);
}

function SectionLink({ label, onClick }) {
	return (
		<button type="button" onClick={onClick} className="whitespace-nowrap text-[12px] font-semibold text-accent hover:underline">
			{label} →
		</button>
	);
}
