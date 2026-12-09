"use client";

import { useState } from "react";
import { projectUrls, URL_LABELS } from "../../lib/projects";
import { IconCopy, IconCheck, Spinner } from "../ui/Icons";
import { lastUsedLine } from "../../lib/lastUsed";
import useMinuteClock from "../ui/useMinuteClock";
import useSiteVersions from "./useSiteVersions";
import { Panel, Row } from "./pageParts";

export default function SiteOverview({ project, detail, busy, onVersions, onHosts }) {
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
