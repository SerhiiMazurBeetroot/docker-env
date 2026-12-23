"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import BulkMenu from "./BulkMenu";
import { useDisplay } from "../display/DisplayProvider";
import { IconCheck, IconChevron, IconClose, IconFilter, IconSearch, IconSliders } from "../ui/Icons";
import useDismiss from "../ui/useDismiss";
import { activeFilterChips, splitStatusFilters, statusFilters, typeFilterLabel, typeTone } from "../../lib/projects";

/*
 * Find and narrow down the site list, in one row:
 *   search · status (pick one) · type (pick any) ······ start / stop · view
 * A second line appears only while a filter is on: "Showing 1 of 3 sites" with one
 * removable chip per filter, so it is always clear why a site is missing.
 * Status shows All, Running and Stopped; Building, Unused, Archived and Not managed (only
 * while they have something) are in its More menu, which takes the name of the one picked.
 * Not managed lists containers no site owns instead of the cards, so Type is hidden there.
 * On desktop the toolbar sticks to the top while the cards scroll under it; it gets a
 * background and a bottom line only once it is stuck. Phones leave it in place: there the
 * top bar is already sticky and the toolbar wraps onto several lines.
 */
export default function ProjectToolbar({
	stats,
	filter,
	onFilter,
	typeCounts = [],
	activeTypes = [],
	onToggleType,
	onClearTypes,
	query,
	onQuery,
	loading,
	projects,
	types = [],
	busy = "",
	onBulk,
	shown = 0,
	unmanaged = [],
}) {
	const statuses = splitStatusFilters(statusFilters(stats, filter, unmanaged), filter);
	const outside = filter === "unmanaged";
	const chips = activeFilterChips({ filter, types: outside ? [] : activeTypes, query });

	function removeChip(key) {
		if (key === "status") onFilter("all");
		else if (key === "query") onQuery("");
		else if (key.startsWith("type:")) onToggleType?.(key.slice(5));
	}

	function clearAll() {
		onFilter("all");
		onQuery("");
		onClearTypes?.();
	}

	// A 1px marker right above the toolbar: once it has scrolled out of view, the toolbar is stuck.
	// The toolbar starts 8px above the marker (md:-mt-2), hence the 9px root margin.
	const marker = useRef(null);
	const [stuck, setStuck] = useState(false);
	useEffect(() => {
		const node = marker.current;
		if (!node || typeof IntersectionObserver === "undefined") return undefined;
		const observer = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting), {
			rootMargin: "-9px 0px 0px 0px",
		});
		observer.observe(node);
		return () => observer.disconnect();
	}, []);

	return (
		<>
			<div ref={marker} aria-hidden className="-mb-px h-px" />
			{/* Padding plus matching negative margin: same place at rest, room for the background when stuck. */}
			<div
				className={`-mx-4 mb-4 px-4 md:mb-8 pb-2 sm:-mx-8 sm:px-8 md:sticky md:top-0 md:z-30 md:-mt-2 md:pt-2 md:transition-[background-color,box-shadow] ${
					stuck ? "md:bg-ink/85 md:shadow-[inset_0_-1px_0_var(--line)] md:backdrop-blur-xl" : ""
				}`}
			>
				<div className="flex flex-wrap items-center gap-2">
					<label className="relative block w-full min-w-0 sm:w-64">
						<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
							<IconSearch />
						</span>
						<input
							value={query}
							onChange={(event) => onQuery(event.target.value)}
							placeholder={outside ? "Search containers" : "Search sites"}
							aria-label={outside ? "Search containers by group, folder, name or image" : "Search sites by name, type or container"}
							className="h-9 w-full rounded-xl border border-line bg-panel pl-10 pr-3 text-sm text-fg outline-none placeholder:text-muted/70 focus:border-accent/50"
						/>
					</label>

					<div role="group" aria-label="Status" className="inline-flex h-9 items-center rounded-xl border border-line bg-panel p-0.5">
						{statuses.main.map((item) => (
							<StatusButton key={item.id} item={item} on={filter === item.id} loading={loading} onClick={() => onFilter(item.id)} />
						))}
						{statuses.more.length ? (
							<MoreStatuses items={statuses.more} picked={statuses.picked} loading={loading} onPick={onFilter} />
						) : null}
					</div>

					{/* One type means nothing to filter, unless a saved choice still needs switching off. */}
					{!outside && (typeCounts.length > 1 || activeTypes.length) ? (
						<TypeMenu typeCounts={typeCounts} activeTypes={activeTypes} onToggle={onToggleType} onClear={onClearTypes} />
					) : null}

					<div className="relative ml-auto flex items-center gap-2">
						<BulkMenu projects={projects} types={types} loading={loading} busy={busy} onBulk={onBulk} />
						<ViewMenu canGroup={typeCounts.length > 1} />
					</div>
				</div>

				{chips.length && !loading ? (
					<div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[13px] text-muted" role="status">
						{outside ? (
							<span>
								Showing <span className="tabular-nums text-fg">{shown}</span> of{" "}
								<span className="tabular-nums text-fg">{unmanaged.length}</span> container groups docker-env does not manage
							</span>
						) : (
							<span>
								Showing <span className="tabular-nums text-fg">{shown}</span> of{" "}
								<span className="tabular-nums text-fg">{stats?.total || 0}</span> sites
							</span>
						)}
						{chips.map((chip) => (
							<button
								key={chip.key}
								type="button"
								onClick={() => removeChip(chip.key)}
								title={`Remove filter: ${chip.label}`}
								className="inline-flex h-6 items-center gap-1 rounded-full bg-accent/15 pl-2.5 pr-1.5 text-[12px] font-medium text-accent hover:bg-accent/25"
							>
								{chip.label}
								<IconClose className="h-3 w-3" />
							</button>
						))}
						<button type="button" onClick={clearAll} className="px-1 text-[12px] font-semibold text-muted hover:text-fg">
							Clear all
						</button>
					</div>
				) : null}
			</div>
		</>
	);
}

const STATUS_BUTTON = "inline-flex h-full items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition";

function AlertDot() {
	return (
		<span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" title="Some of these containers are running" aria-label="some running" />
	);
}

function StatusButton({ item, on, loading, onClick }) {
	return (
		<button
			type="button"
			aria-pressed={on}
			title={item.hint || undefined}
			onClick={onClick}
			className={`${STATUS_BUTTON} ${on ? "bg-fg text-ink" : "text-muted hover:text-fg"}`}
		>
			{item.alert ? <AlertDot /> : null}
			{item.label}
			<span className={`tabular-nums ${on ? "opacity-70" : "opacity-60"}`}>{loading ? "…" : item.count}</span>
		</button>
	);
}

// Building, Unused, Archived, Not managed. Named after the one picked, and pressed then.
function MoreStatuses({ items, picked, loading, onPick }) {
	const [open, setOpen] = useState(false);
	const root = useRef(null);
	const close = useCallback(() => setOpen(false), []);
	useDismiss(open, root, close);
	const alert = items.some((item) => item.alert);

	return (
		<div className="relative h-full" ref={root}>
			<button
				type="button"
				aria-haspopup="true"
				aria-expanded={open}
				aria-pressed={!!picked}
				title={picked?.hint || "More statuses"}
				onClick={() => setOpen((value) => !value)}
				className={`${STATUS_BUTTON} ${picked ? "bg-fg text-ink" : "text-muted hover:text-fg"}`}
			>
				{alert ? <AlertDot /> : null}
				{picked ? picked.label : "More"}
				{picked ? <span className="tabular-nums opacity-70">{loading ? "…" : picked.count}</span> : null}
				<IconChevron className={`h-3 w-3 transition ${open ? "rotate-180" : ""}`} />
			</button>
			{open ? (
				<div className="absolute right-0 top-[calc(100%+0.4rem)] z-30 w-64 rounded-xl border border-line bg-panel p-1.5 shadow-card">
					<ul className="m-0 grid list-none gap-0.5 p-0" role="group" aria-label="More statuses">
						{items.map((item) => {
							const on = picked?.id === item.id;
							return (
								<li key={item.id}>
									<button
										type="button"
										aria-pressed={on}
										onClick={() => {
											onPick(on ? "all" : item.id);
											close();
										}}
										className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-fg/5 ${on ? "text-accent" : "text-fg"}`}
									>
										<span className="mt-1.5 inline-flex w-1.5 shrink-0">{item.alert ? <AlertDot /> : null}</span>
										<span className="min-w-0 flex-1">
											<span className="block font-medium">{item.label}</span>
											{item.hint ? <span className="block text-[11px] text-muted">{item.hint}</span> : null}
										</span>
										<span className="shrink-0 tabular-nums text-muted">{loading ? "…" : item.count}</span>
									</button>
								</li>
							);
						})}
					</ul>
				</div>
			) : null}
		</div>
	);
}

function TypeMenu({ typeCounts, activeTypes, onToggle, onClear }) {
	const [open, setOpen] = useState(false);
	const root = useRef(null);
	const close = useCallback(() => setOpen(false), []);
	useDismiss(open, root, close);
	const active = activeTypes.length > 0;

	return (
		<div className="relative" ref={root}>
			<button
				type="button"
				aria-haspopup="true"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				className={`inline-flex h-9 items-center gap-1.5 rounded-xl border bg-panel px-3 text-[13px] font-medium transition hover:border-accent/40 ${
					active ? "border-accent/50 text-accent" : "border-line text-fg"
				}`}
			>
				<IconFilter />
				<span className="sr-only text-muted sm:not-sr-only">Type:</span>
				<span className={active && activeTypes.length === 1 ? "font-mono text-[12px]" : ""}>{typeFilterLabel(activeTypes)}</span>
				<IconChevron className={`h-3 w-3 text-muted transition ${open ? "rotate-180" : ""}`} />
			</button>
			{open ? (
				<div className="absolute left-0 top-[calc(100%+0.4rem)] z-30 w-60 rounded-xl border border-line bg-panel p-1.5 shadow-card">
					<p className="m-0 px-2 pb-1.5 pt-1 text-[11px] text-muted">Show these types. None picked shows all.</p>
					<ul className="m-0 grid list-none gap-0.5 p-0" role="group" aria-label="Project types">
						{typeCounts.map(({ type, count }) => {
							const on = activeTypes.includes(type);
							return (
								<li key={type}>
									<button
										type="button"
										aria-pressed={on}
										onClick={() => onToggle?.(type)}
										className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-fg/5"
									>
										<span
											className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
												on ? "border-accent bg-accent text-ink" : "border-line"
											}`}
										>
											{on ? <IconCheck className="h-3 w-3" /> : null}
										</span>
										<span className={`rounded-md px-2 py-0.5 font-mono text-[12px] font-medium ${typeTone(type)}`}>{type}</span>
										<span className="ml-auto text-[12px] tabular-nums text-muted">{count}</span>
									</button>
								</li>
							);
						})}
					</ul>
					{active ? (
						<button
							type="button"
							onClick={() => {
								onClear?.();
								close();
							}}
							className="mt-1 w-full rounded-lg border-t border-line px-2 py-1.5 text-left text-[12px] font-semibold text-muted hover:text-fg"
						>
							Show all types
						</button>
					) : null}
				</div>
			) : null}
		</div>
	);
}

// Layout options that used to be two separate buttons: group by type, expand / collapse.
function ViewMenu({ canGroup }) {
	const { groupByType, setGroupByType } = useDisplay();
	const [open, setOpen] = useState(false);
	const root = useRef(null);
	const close = useCallback(() => setOpen(false), []);
	useDismiss(open, root, close);

	const showGroup = canGroup || groupByType;
	// "Expand all cards" is gone: grid and compact cards no longer list containers (the site
	// page does), and comfortable cards always show them.
	if (!showGroup) return null;

	return (
		<div className="relative" ref={root}>
			<button
				type="button"
				aria-haspopup="true"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				title="View options"
				className={`inline-flex h-9 items-center gap-1.5 rounded-xl border bg-panel px-3 text-[13px] font-medium transition hover:border-accent/40 hover:text-accent ${
					groupByType ? "border-accent/50 text-accent" : "border-line text-fg"
				}`}
			>
				<IconSliders />
				<span className="sr-only sm:not-sr-only">View</span>
				<IconChevron className={`h-3 w-3 text-muted transition ${open ? "rotate-180" : ""}`} />
			</button>
			{open ? (
				<div className="absolute right-0 top-[calc(100%+0.4rem)] z-30 w-56 rounded-xl border border-line bg-panel p-1.5 shadow-card">
					{showGroup ? (
						<button
							type="button"
							aria-pressed={groupByType}
							onClick={() => setGroupByType(!groupByType)}
							className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-fg/5"
						>
							<span
								className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
									groupByType ? "border-accent bg-accent text-ink" : "border-line"
								}`}
							>
								{groupByType ? <IconCheck className="h-3 w-3" /> : null}
							</span>
							Group by type
						</button>
					) : null}
				</div>
			) : null}
		</div>
	);
}
