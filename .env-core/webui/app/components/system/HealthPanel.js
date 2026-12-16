"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSiteActions } from "../actions/SiteActionsProvider";
import { sitePath } from "../../lib/commands";
import { writeProjectFilter } from "../../lib/projects";
import Skeleton from "../ui/Skeleton";

const SMALL_BUTTON =
	"shrink-0 rounded-lg border border-line bg-raised px-2.5 py-1 text-[12px] font-semibold text-fg hover:border-accent/40 hover:text-accent disabled:opacity-50";

function ledTone(item) {
	if (item.ok) return "bg-ok";
	return item.tone === "warn" ? "bg-warn" : "bg-danger";
}

function hintTone(item) {
	if (item.ok) return "text-muted";
	return item.tone === "warn" ? "text-warn" : "text-danger";
}

// The fix offered next to a failing check, where the Web UI has one.
function CheckAction({ item }) {
	const { busy, run } = useSiteActions();
	const router = useRouter();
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
	if (item.id === "unmanaged") {
		return (
			<button
				type="button"
				onClick={() => {
					writeProjectFilter("unmanaged");
					router.push("/");
				}}
				className={SMALL_BUTTON}
			>
				Show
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

/* System page: every check docker-env makes on this computer. Failing ones come first. */
export default function HealthPanel({ setup, loading }) {
	const [open, setOpen] = useState(false);
	const items = setup?.items || [];

	if (loading || !items.length) {
		return (
			<section className="flex items-center gap-3 rounded-2xl border border-line bg-panel/90 px-4 py-3.5" aria-label="Health">
				<Skeleton className="h-2 w-2 rounded-full" />
				<Skeleton className="h-4 w-48 rounded" />
			</section>
		);
	}

	const failing = items.filter((item) => !item.ok);
	const sorted = [...failing, ...items.filter((item) => item.ok)];
	const onlyWarnings = failing.every((item) => item.tone === "warn");
	const showList = failing.length > 0 || open;

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90" aria-label="Health">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
				<span
					className={`led led-on ${failing.length ? (onlyWarnings ? "bg-warn" : "bg-danger") : "bg-ok"}`}
					aria-hidden="true"
				/>
				<h3 className="m-0 text-[15px] font-semibold">
					{failing.length
						? `${failing.length} ${failing.length === 1 ? "thing needs" : "things need"} attention`
						: `All ${items.length} checks pass`}
				</h3>
				<span className="text-[12px] text-muted">
					{failing.length ? `${items.length - failing.length} of ${items.length} checks pass` : "Updated as containers change"}
				</span>
				{failing.length ? null : (
					<button
						type="button"
						onClick={() => setOpen((value) => !value)}
						aria-expanded={open}
						className={`ml-auto ${SMALL_BUTTON}`}
					>
						{open ? "Hide details" : "Details"}
					</button>
				)}
			</div>
			{showList ? (
				<ul className="m-0 list-none p-0">
					{sorted.map((item) => (
						<li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-4 py-2.5 text-[13px]">
							<span className={`h-2 w-2 shrink-0 rounded-full ${ledTone(item)}`} aria-hidden="true" />
							<span className="w-28 shrink-0 font-semibold">{item.label}</span>
							<span className={`min-w-0 flex-1 basis-60 ${hintTone(item)}`}>
								<span className="sr-only">{item.ok ? "OK: " : "Needs attention: "}</span>
								{item.hint}
							</span>
							<CheckAction item={item} />
						</li>
					))}
				</ul>
			) : null}
		</section>
	);
}
