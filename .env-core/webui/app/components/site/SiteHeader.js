"use client";

import { useEffect, useRef, useState } from "react";
import { CLONE_TYPES } from "../../lib/clone";
import { hasOneClickAdmin, projectHasDatabase, projectKind, projectUrls, versionMeta } from "../../lib/projects";
import { isBuildingProject, waitLabel } from "../../lib/waiting";
import { STRIPE, TypeTile } from "../dashboard/card/parts";
import { typeLogo } from "../../lib/typeLogos";
import {
	IconCamera,
	IconDownload,
	IconCopy,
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
import { EXPORT_TYPES } from "../../lib/exports";
import { ShareButton } from "./SiteShare";
import { SNAPSHOT_TYPES } from "../../lib/snapshots";
import { BackLink, LED } from "./pageParts";

export default function SiteHeader({ project, busy, pending, onAction, onClone, onShare, onExport, onTab, onDelete, taken }) {
	const [cloning, setCloning] = useState(false);
	const [exporting, setExporting] = useState(false);
	const action = busy[project.domain];
	const expect = pending[project.domain];
	const building = isBuildingProject(project);
	const waiting = !!action || !!expect || building;
	// A delete shows in red: the site is going away, not coming back.
	const kind = action === "delete" ? "deleting" : waiting ? "waiting" : projectKind(project);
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
				<span aria-hidden className={`pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full ${STRIPE[kind] || STRIPE.stopped}`} />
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
						{admin && hasOneClickAdmin(project.type) ? (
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

						<ShareButton project={project} disabled={waiting} loading={action === "share"} onShare={onShare} />
						{/* One piece when the buttons wrap: the ⋯ menu opens leftwards and needs the room. */}
						<div className="flex items-center gap-2">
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
							<PageMenu
								busy={action === "clone" || action === "delete" || action === "install"}
								items={[
									// Only while a create's install failed: runs the missing steps again.
									project.installFailed && {
										label: "Retry install",
										icon: <IconRestart />,
										onClick: () => onAction("install", project.domain),
										disabled: waiting || !running,
										title: running ? "" : "Start the site first",
									},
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
	deleting: "border-danger/40 bg-danger/10 text-danger",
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

// One part of the Stop · Restart · Rebuild group.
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
			className={`inline-flex items-center gap-1.5 border-l border-line px-2.5 text-[12px] font-semibold transition first:border-l-0 disabled:pointer-events-none disabled:opacity-40 ${
				tones[tone] || "text-fg hover:bg-fg/[0.06] hover:text-accent"
			}`}
		>
			{loading ? <Spinner className="h-3.5 w-3.5" /> : icon}
			{label}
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
