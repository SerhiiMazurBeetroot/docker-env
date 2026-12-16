"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppShell from "../layout/AppShell";
import { Spinner, IconRestart, IconChart, IconLayers, IconGlobe, IconDownload, IconBranch, IconChevron } from "../ui/Icons";
import DevBadge from "../ui/DevBadge";
import PageHeader from "../ui/PageHeader";
import Skeleton from "../ui/Skeleton";
import SectionMenu, { SectionLayout } from "../ui/SectionMenu";
import { ACTIONABLE, UPDATES_SECTIONS, updatesCounts, updatesHref, updatesSectionRows } from "../../lib/updatesSections";

const ICONS = { overview: IconChart, images: IconLayers, webui: IconGlobe, npm: IconDownload, "docker-env": IconBranch };

// Overview on its own, then the groups the check writes.
function menuGroup(id) {
	return id === UPDATES_SECTIONS[0].id ? "Summary" : "Groups";
}

function sectionIcon(id) {
	const Icon = ICONS[id] || IconChart;
	return <Icon className="h-4 w-4" />;
}

// Literal class strings per tone so Tailwind keeps them.
const TONES = {
	ok: { pill: "bg-ok/12 text-ok", dot: "bg-ok", stripe: "rgb(var(--ok))", text: "text-ok", box: "border-ok/30 bg-ok/[0.05]" },
	accent: {
		pill: "bg-accent/12 text-accent",
		dot: "bg-accent",
		stripe: "rgb(var(--accent))",
		text: "text-accent",
		box: "border-accent/30 bg-accent/[0.05]",
	},
	warn: {
		pill: "bg-warn/12 text-warn",
		dot: "bg-warn",
		stripe: "rgb(var(--warn))",
		text: "text-warn",
		box: "border-warn/30 bg-warn/[0.06]",
	},
	danger: {
		pill: "bg-danger/12 text-danger",
		dot: "bg-danger",
		stripe: "rgb(var(--danger))",
		text: "text-danger",
		box: "border-danger/30 bg-danger/[0.06]",
	},
	muted: {
		pill: "bg-fg/10 text-muted",
		dot: "bg-muted",
		stripe: "rgb(var(--muted) / 0.45)",
		text: "text-muted",
		box: "border-line bg-fg/[0.03]",
	},
};

const STATUS = {
	ok: { label: "up to date", tone: "ok" },
	update: { label: "update available", tone: "accent" },
	major: { label: "new major", tone: "warn" },
	recreate: { label: "recreate container", tone: "warn" },
	rebuild: { label: "rebuild image", tone: "warn" },
	"eol-soon": { label: "end of life soon", tone: "warn" },
	// The pinned Node major is still supported; a newer one is LTS.
	lts: { label: "newer LTS available", tone: "muted" },
	eol: { label: "end of life", tone: "danger" },
	unpinned: { label: "not pinned", tone: "danger" },
	stale: { label: "no recent release", tone: "muted" },
	unknown: { label: "unknown", tone: "muted" },
};

const KIND = { image: "image", node: "runtime", npm: "npm", release: "release" };

// The last result seen in this tab, so moving between sections does not flash a skeleton.
let lastView = null;

/*
 * Developer Updates page: a menu of sections (left on wide screens, tabs on phones) and
 * the chosen one. Overview lists what needs doing from every group; each group is its own
 * page, /updates/<id> (app/lib/updatesSections.js).
 */
export default function UpdatesPage({ enabled, section = UPDATES_SECTIONS[0] }) {
	const [data, setData] = useState(lastView);
	const [loaded, setLoaded] = useState(Boolean(lastView));
	const [checking, setChecking] = useState(false);
	const [error, setError] = useState("");

	function show(next) {
		lastView = next;
		setData(next);
	}

	// The last check's result. setState only in the promise callbacks, after the request.
	useEffect(() => {
		if (!enabled) return undefined;
		let cancelled = false;
		fetch("/api/updates", { cache: "no-store" })
			.then(async (response) => {
				const body = await response.json();
				if (cancelled) return;
				if (!response.ok || !body.ok) {
					setError(body.error || "Could not load the updates check");
					return;
				}
				show(body.data);
				setChecking(!!body.running);
			})
			.catch((err) => {
				if (!cancelled) setError(err.message || "Could not load the updates check");
			})
			.finally(() => {
				if (!cancelled) setLoaded(true);
			});
		return () => {
			cancelled = true;
		};
	}, [enabled]);

	async function checkNow() {
		setChecking(true);
		setError("");
		try {
			const response = await fetch("/api/updates", { method: "POST" });
			const body = await response.json();
			if (body.data) show(body.data);
			if (!response.ok || !body.ok) setError(body.error || "Updates check failed");
		} catch (err) {
			setError(err.message || "Updates check failed");
		} finally {
			setChecking(false);
		}
	}

	const counts = updatesCounts(data?.items);

	return (
		<AppShell active="updates">
			<main className="w-full max-w-5xl px-4 py-6 sm:px-8">
				<PageHeader eyebrow="Developer" title="Updates" badge={<DevBadge className="text-[11px] leading-[18px]" />}>
					{enabled ? (
						<button
							type="button"
							onClick={checkNow}
							disabled={checking}
							className="ml-auto inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-ink disabled:opacity-60"
						>
							{checking ? <Spinner className="h-4 w-4" /> : <IconRestart />}
							{checking ? "Checking…" : "Check now"}
						</button>
					) : null}
				</PageHeader>
				<p className="m-0 text-sm text-muted">
					What the repo pins, what is running, and what is published. Nothing here changes a pin or pulls an image.
				</p>
				<div className="mb-6">{enabled ? <Meta data={data} checking={checking} /> : null}</div>

				{!enabled ? (
					<Notice>
						This page is a developer tool. Set <code className="font-mono">ENV_MODE=development</code> in{" "}
						<code className="font-mono">.env-core/data/settings.log</code> and add a license with the{" "}
						<code className="font-mono">dev</code> feature (Settings → License) to use it.
					</Notice>
				) : (
					<SectionLayout
						wide
						menu={
							<SectionMenu
								label="Updates"
								current={section.id}
								items={UPDATES_SECTIONS.map((item) => ({
									id: item.id,
									label: item.label,
									icon: sectionIcon(item.id),
									href: updatesHref(item.id),
									count: counts[item.id] || 0,
									group: menuGroup(item.id),
								}))}
							/>
						}
					>
						<div className="max-w-3xl">
							<p className="m-0 mb-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">{menuGroup(section.id)}</p>
							<h3 className="m-0 flex items-center gap-2 text-lg font-semibold">
								<span className="text-accent">{sectionIcon(section.id)}</span>
								{section.label}
							</h3>
							<p className="m-0 mt-1 text-sm text-muted">{section.hint}</p>

							{error ? <Notice tone="danger">{error}</Notice> : null}
							{data?.errors?.length ? (
								<Notice tone="warn">
									<p className="m-0 font-semibold text-fg">Some lookups failed, so those rows show “unknown”:</p>
									<ul className="mb-0 mt-2 list-disc space-y-1 pl-5">
										{data.errors.map((line) => (
											<li key={line} className="break-words">
												{line}
											</li>
										))}
									</ul>
								</Notice>
							) : null}
							{data && !data.docker ? (
								<Notice tone="warn">Docker was not reachable during the check, so the running versions are missing.</Notice>
							) : null}

							{!loaded ? (
								<LoadingCard />
							) : !data ? (
								error ? null : (
									<Notice>
										No check has run yet. It runs once a day in development mode, or press{" "}
										<span className="font-medium text-fg">Check now</span>.
									</Notice>
								)
							) : section.id === UPDATES_SECTIONS[0].id ? (
								<Overview items={data.items} />
							) : (
								<GroupSection items={data.items} sectionId={section.id} />
							)}
						</div>
					</SectionLayout>
				)}
			</main>
		</AppShell>
	);
}

function Meta({ data, checking }) {
	if (!data) return null;
	const checked = new Date(data.checked);
	const when = Number.isNaN(checked.getTime()) ? data.checked : checked.toLocaleString();
	const { attention = 0, ok = 0, total = 0 } = data.summary || {};
	return (
		<div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
			<Chip tone={attention ? TONES.warn.pill : TONES.ok.pill}>
				{attention ? `${attention} need${attention === 1 ? "s" : ""} attention` : "everything up to date"}
			</Chip>
			<Chip tone={TONES.muted.pill}>
				{ok} of {total} up to date
			</Chip>
			<span className="text-xs text-muted">{checking ? "Checking now…" : `Checked ${when}`}</span>
		</div>
	);
}

// Everything to do, one card per group with a link to the whole group.
function Overview({ items }) {
	const { todo } = updatesSectionRows("overview", items);
	if (!todo.length) {
		return (
			<Notice tone="ok">
				<span className="font-semibold text-ok">Nothing to do.</span> Every pin is the newest in its series; the groups show the
				details.
			</Notice>
		);
	}
	return UPDATES_SECTIONS.slice(1).map((group) => {
		const rows = todo.filter((item) => item.group === group.id);
		if (!rows.length) return null;
		return (
			<Card
				key={group.id}
				title={group.label}
				count={rows.length}
				action={
					<Link href={updatesHref(group.id)} className="text-xs font-medium text-accent no-underline hover:underline">
						Open group →
					</Link>
				}
			>
				<ul className="m-0 list-none divide-y divide-[color:var(--line)] p-0">
					{rows.map((item) => (
						<Row key={item.id} item={item} />
					))}
				</ul>
			</Card>
		);
	});
}

// One group: what to do, then information, then a short list of what is up to date.
function GroupSection({ items, sectionId }) {
	const { todo, info, ok } = updatesSectionRows(sectionId, items);
	if (!todo.length && !info.length && !ok.length) {
		return <Notice>The last check found nothing in this group.</Notice>;
	}
	return (
		<>
			{todo.length ? (
				<Card title="To do" count={todo.length}>
					<ul className="m-0 list-none divide-y divide-[color:var(--line)] p-0">
						{todo.map((item) => (
							<Row key={item.id} item={item} />
						))}
					</ul>
				</Card>
			) : (
				<Notice tone="ok">
					<span className="font-semibold text-ok">Nothing to do</span> in this group.
				</Notice>
			)}
			{info.length ? (
				<Card title="Good to know" count={info.length}>
					<ul className="m-0 list-none divide-y divide-[color:var(--line)] p-0">
						{info.map((item) => (
							<Row key={item.id} item={item} />
						))}
					</ul>
				</Card>
			) : null}
			{ok.length ? (
				<Card title="Up to date" count={ok.length}>
					<ul className="m-0 list-none divide-y divide-[color:var(--line)] p-0">
						{ok.map((item) => (
							<OkRow key={item.id} item={item} />
						))}
					</ul>
				</Card>
			) : null}
		</>
	);
}

function Card({ title, count, action = null, children }) {
	return (
		<section aria-label={title} className="mt-5 overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
				<p className="m-0 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
					{title}
					<span className="rounded-md bg-fg/[0.07] px-1.5 py-px font-mono text-[11px] font-normal normal-case tracking-normal">{count}</span>
				</p>
				{action}
			</div>
			{children}
		</section>
	);
}

function LoadingCard() {
	return (
		<div className="mt-5 overflow-hidden rounded-2xl border border-line bg-panel/90" aria-busy="true" aria-label="Loading">
			<div className="border-b border-line px-4 py-3">
				<Skeleton className="h-3 w-20 rounded" />
			</div>
			{[0, 1, 2].map((item) => (
				<div key={item} className="flex items-center justify-between gap-4 border-b border-line px-4 py-3.5 last:border-b-0">
					<Skeleton className="h-4 w-32 rounded" />
					<Skeleton className="h-4 w-28 rounded" />
					<Skeleton className="h-5 w-24 rounded-full" />
				</div>
			))}
		</div>
	);
}

// What the row is moving from and to. The target is what applying the hint gives.
function versionFlow(item) {
	const current = item.running || item.pinned || "";
	const inSeries = item.latestInSeries || "";
	const newest = item.latestMajor || "";
	let target = "";
	switch (item.status) {
		case "update":
			target = inSeries && inSeries !== current ? inSeries : newest;
			break;
		case "major":
		case "eol":
		case "eol-soon":
			target = newest;
			break;
		case "rebuild":
		case "recreate":
			target = inSeries || item.pinned;
			break;
		default:
			target = "";
	}
	if (target === current) target = "";
	// A newer major beyond the target, shown as a hint (Node 26 LTS while 24 is pinned).
	const beyond = newest && newest !== target && newest !== current && majorOf(newest) > majorOf(target || current) ? newest : "";
	return { current, target, beyond };
}

function majorOf(version) {
	const match = String(version)
		.replace(/^v/, "")
		.match(/^(\d+)/);
	return match ? Number(match[1]) : -1;
}

// Image rows are named "service (repo)"; the pin line already shows the repo.
function rowName(item) {
	return item.kind === "image" ? String(item.name).replace(/\s*\([^)]*\)$/, "") : item.name;
}

/*
 * A row with something to do or to know. Name, versions and status on one line; a row
 * with steps (how to apply, which file) opens them on click, so a long list stays short.
 */
function Row({ item }) {
	const [open, setOpen] = useState(false);
	const status = STATUS[item.status] || STATUS.unknown;
	const tone = TONES[status.tone];
	const { current, target, beyond } = versionFlow(item);
	const where = item.file ? `${item.file}${item.line ? `:${item.line}` : ""}` : "";
	const needsWork = ACTIONABLE.has(item.status);
	const hasSteps = needsWork && Boolean(item.note || where || item.apply);
	const pinLabel = item.kind === "npm" ? "range" : "pin";
	const detailsId = `update-steps-${item.id}`;

	const summary = (
		<span className="grid w-full items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_auto]">
			<span className="block min-w-0">
				<span className="flex flex-wrap items-center gap-2">
					<span className="break-words font-semibold text-fg">{rowName(item)}</span>
					<span className="rounded border border-line px-1.5 py-px font-mono text-[10px] uppercase tracking-wider text-muted">
						{KIND[item.kind] || item.kind}
					</span>
				</span>
				{item.pinned && item.pinned !== current ? (
					<span className="mt-1 block break-words font-mono text-[12px] text-muted">
						<span className="mr-1.5 font-sans text-[11px] uppercase tracking-wider">{pinLabel}</span>
						<Breakable text={item.pinned} />
					</span>
				) : null}
			</span>

			<span className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[13px]">
				{current ? (
					<span className={`rounded-md px-2 py-0.5 ${target ? tone.pill : "bg-fg/[0.06] text-fg"}`} title="Running now">
						<Breakable text={current} />
					</span>
				) : (
					<span className="text-muted">—</span>
				)}
				{target ? (
					<>
						<span aria-hidden className="text-muted">
							→
						</span>
						<span className={`rounded-md px-2 py-0.5 font-semibold ${TONES.ok.pill}`} title="After the update">
							<Breakable text={target} />
						</span>
					</>
				) : null}
				{beyond ? <span className="font-sans text-xs text-muted">newest {beyond}</span> : null}
			</span>

			<span className="flex items-center gap-2 justify-self-start sm:justify-self-end">
				<span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.pill}`}>
					<span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
					{status.label}
				</span>
				{hasSteps ? (
					<span className="text-muted">
						<IconChevron className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
					</span>
				) : null}
			</span>
		</span>
	);

	return (
		<li style={{ boxShadow: `inset 3px 0 0 ${tone.stripe}` }}>
			{hasSteps ? (
				<button
					type="button"
					onClick={() => setOpen((value) => !value)}
					aria-expanded={open}
					aria-controls={detailsId}
					title={open ? "Hide how to update" : "Show how to update"}
					className="block w-full px-4 py-3 text-left hover:bg-fg/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50"
				>
					{summary}
				</button>
			) : (
				<div className="px-4 py-3">
					{summary}
					{item.note ? <p className="m-0 mt-1.5 text-xs text-muted">{item.note}</p> : null}
				</div>
			)}

			{hasSteps && open ? (
				<div id={detailsId} className={`mx-4 mb-3 grid gap-2 rounded-xl border px-3 py-2.5 text-[13px] ${tone.box}`}>
					{item.note ? <p className="m-0 text-fg/90">{item.note}</p> : null}
					{item.apply ? (
						<p className="m-0 break-words text-fg/90">
							<span className={`mr-2 text-[11px] font-semibold uppercase tracking-wider ${tone.text}`}>How</span>
							{item.apply}
						</p>
					) : null}
					{where ? (
						<p className="m-0 text-muted">
							<span className="mr-2 text-[11px] font-semibold uppercase tracking-wider">Edit</span>
							<code className="break-all font-mono text-[12px] text-fg/80">{where}</code>
						</p>
					) : null}
				</div>
			) : null}
		</li>
	);
}

// An up-to-date row: one quiet line.
function OkRow({ item }) {
	const current = item.running || item.pinned || "";
	return (
		<li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
			<span className={`${TONES.ok.text}`} aria-hidden>
				✓
			</span>
			<span className="min-w-0 break-words font-medium text-fg">{rowName(item)}</span>
			<span className="rounded border border-line px-1.5 py-px font-mono text-[10px] uppercase tracking-wider text-muted">
				{KIND[item.kind] || item.kind}
			</span>
			<span className="ml-auto font-mono text-[12px] text-muted">
				<Breakable text={current || "—"} />
			</span>
		</li>
	);
}

// Image refs wrap after "/" and ":" instead of in the middle of a name.
function Breakable({ text }) {
	const parts = String(text).split(/(?<=[/:])/);
	return parts.map((part, index) => (
		<span key={index}>
			{part}
			{index < parts.length - 1 ? <wbr /> : null}
		</span>
	));
}

function Chip({ tone, children }) {
	return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{children}</span>;
}

function Notice({ tone = "", children }) {
	const tones = {
		danger: "border-danger/40 bg-danger/[0.06]",
		warn: "border-warn/40 bg-warn/[0.06]",
		ok: "border-ok/30 bg-ok/[0.05]",
	};
	return (
		<div className={`mt-5 rounded-2xl border px-4 py-3 text-sm text-muted ${tones[tone] || "border-line bg-panel/90"}`}>{children}</div>
	);
}
