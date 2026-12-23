"use client";

import Link from "next/link";
import { useState } from "react";
import { useSiteActions } from "../actions/SiteActionsProvider";
import { sitePath } from "../../lib/commands";
import Skeleton from "../ui/Skeleton";
import { Panel } from "../site/pageParts";
import { IconCheck, IconChevron, IconWarn } from "../ui/Icons";

const SMALL_BUTTON =
	"inline-flex h-7 shrink-0 items-center rounded-lg border border-line bg-panel px-2.5 text-[12px] font-semibold text-fg no-underline hover:border-accent/50 hover:text-accent disabled:opacity-50";

function hintTone(item) {
	if (item.ok) return "text-muted";
	return item.tone === "warn" ? "text-warn" : "text-danger";
}

// The fix offered next to a failing check, where the Web UI has one.
function CheckAction({ item }) {
	const { busy, run } = useSiteActions();
	if (item.ok) return null;
	if (item.id === "hosts" && item.sites?.length === 1) {
		const site = item.sites[0];
		const hostsBusy = !!busy[`hosts:${site.domain}`];
		return (
			<button type="button" disabled={hostsBusy} onClick={() => run.hosts("add", site.domain)} className={SMALL_BUTTON}>
				{hostsBusy ? "Adding…" : "Add hosts"}
			</button>
		);
	}
	if (item.id === "crashes" && item.sites?.length) {
		return (
			<Link href={sitePath(item.sites[0].domain, "containers")} className={SMALL_BUTTON}>
				Open {item.sites.length === 1 ? item.sites[0].domain : "first"}
			</Link>
		);
	}
	return null;
}

// What each check looks at, in plain words, under its name. The names stay as in the
// terminal and the docs; the result (the CLI's hint) sits on the right.
const ABOUT = {
	nginx: "Sends every *.local address to its site",
	certificate: "Signs the HTTPS certificates of your sites",
	hosts: "Each site's name points to this computer",
	token: "Lets you sign in to this Web UI",
	ports: "8080, 443, 7007 and 7777 stay free for docker-env",
	crashes: "A site's container that stopped on its own",
};

const BADGE = {
	ok: "bg-ok/12 text-ok",
	warn: "bg-warn/15 text-warn",
	danger: "bg-danger/15 text-danger",
};

// One check: a tick or a warning sign, its name and what it looks at, and the result.
function CheckRow({ item }) {
	const tone = item.ok ? "ok" : item.tone === "warn" ? "warn" : "danger";
	return (
		<li className={`flex min-w-0 items-start gap-3 border-b border-line px-4 py-3 ${item.ok ? "" : tone === "warn" ? "bg-warn/[0.05]" : "bg-danger/[0.05]"}`}>
			<span className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${BADGE[tone]}`} aria-hidden="true">
				{item.ok ? <IconCheck className="h-3 w-3" /> : <IconWarn className="h-3 w-3" />}
			</span>
			<div className="min-w-0 flex-1">
				<p className="m-0 text-[13px] font-semibold">{item.label}</p>
				{ABOUT[item.id] ? <p className="m-0 text-[12px] text-muted">{ABOUT[item.id]}</p> : null}
				{item.ok ? null : (
					<>
						<p className={`m-0 mt-1.5 text-[12px] ${hintTone(item)}`}>
							<span className="sr-only">Needs attention: </span>
							{item.hint}
						</p>
						<div className="mt-2">
							<CheckAction item={item} />
						</div>
					</>
				)}
			</div>
			{item.ok ? (
				<p className="m-0 max-w-[45%] shrink-0 text-right text-[12px] text-muted">
					<span className="sr-only">OK: </span>
					{item.hint}
				</p>
			) : null}
		</li>
	);
}

/*
 * System page: the checks docker-env makes on this computer. Only failing ones show at
 * first, tinted, with the problem and its fix under the name; when all pass, the panel is
 * one line. The button opens the whole checklist (two columns on wide screens), failing
 * ones first, a passing one with its result on the right.
 */
export default function HealthPanel({ setup, loading }) {
	const [open, setOpen] = useState(false);
	const items = setup?.items || [];
	const reading = loading || !items.length;
	const failing = items.filter((item) => !item.ok);
	const shown = open ? [...failing, ...items.filter((item) => item.ok)] : failing;
	const allFail = items.length > 0 && failing.length === items.length;
	const meta = reading ? null : (
		<div className="flex shrink-0 items-center gap-2.5">
			<span className={`flex items-center gap-1.5 text-[12px] ${failing.length ? "font-semibold text-warn" : "text-muted"}`}>
				{failing.length ? null : <IconCheck className="h-3.5 w-3.5 text-ok" />}
				{failing.length
					? `${failing.length} of ${items.length} ${failing.length === 1 ? "needs" : "need"} attention`
					: `All ${items.length} checks pass`}
			</span>
			{allFail ? null : (
				<button
					type="button"
					aria-expanded={open}
					aria-controls="health-checks"
					aria-label={open ? "Hide passing checks" : "Show all checks"}
					onClick={() => setOpen((value) => !value)}
					className={`${SMALL_BUTTON} gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50`}
				>
					{open ? "Hide" : "Show all"}
					<IconChevron className={`h-3 w-3 transition ${open ? "rotate-180" : ""}`} />
				</button>
			)}
		</div>
	);

	return (
		<Panel title="Health" action={meta}>
			{/* -mb-px hides the last row's border under the panel's edge, in one column or two;
			    with no rows it hides the header's own. */}
			<ul
				id="health-checks"
				className={`-mb-px grid list-none grid-cols-1 p-0 ${shown.length > 1 ? "lg:grid-cols-2 lg:[&>li:nth-child(odd)]:border-r" : ""}`}
			>
				{reading ? (
					<li className="border-b border-line px-4 py-3">
						<Skeleton className="h-5 rounded-lg" />
					</li>
				) : (
					shown.map((item) => <CheckRow key={item.id} item={item} />)
				)}
			</ul>
		</Panel>
	);
}
