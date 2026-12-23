"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef } from "react";
import DevBadge from "./DevBadge";

/*
 * The menu of a page's sections, the same on every page that has one (Settings, a site
 * page): a list on the left on wide screens, a row of tabs that scrolls on phones.
 * Put it in a SectionLayout's first column.
 *   items   [{ id, label, href } | { id, label, onClick }], each with an optional `count`,
 *           `dev` (a developer-only section: the "dev" badge), `icon` (an element shown
 *           before the label) and `group` (a heading over the first item of each group)
 *   current the id of the section shown
 *   wrap    below `lg`, wrap the tabs onto more lines instead of scrolling, so none is
 *           hidden (a site page); a new group starts a new line
 * With groups, wide screens show the menu as a card with one block per group; phones keep
 * one row of tabs, with a divider between groups.
 */
export default function SectionMenu({ label, items, current, wrap = false }) {
	const nav = useRef(null);
	const grouped = items.some((item) => item.group);

	// On phones the menu is one row that scrolls: bring the current section into view.
	// scrollLeft, not scrollIntoView, so the page itself never moves. The position comes
	// from the rects, not offsetLeft: below `lg` the row is not positioned, so offsetLeft
	// would count from an outer element. Runs again when labels or counts change, since
	// counts that arrive later make the tabs wider.
	const widths = items.map((item) => `${item.label}:${item.count || ""}`).join("|");
	useEffect(() => {
		const row = nav.current;
		const active = row?.querySelector('[aria-current="page"]');
		if (!row || !active || row.scrollWidth <= row.clientWidth) return;
		const offset = active.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
		row.scrollLeft = Math.max(0, offset - (row.clientWidth - active.offsetWidth) / 2);
	}, [current, widths]);

	return (
		<nav
			ref={nav}
			aria-label={label}
			className={`-mx-4 mb-6 flex gap-1 border-b border-line px-4 pb-2 ${
				wrap ? "flex-wrap lg:flex-nowrap" : "overflow-x-auto [scrollbar-width:none]"
			} lg:sticky lg:top-6 lg:mx-0 lg:mb-0 lg:flex-col lg:overflow-visible lg:border-b-0 ${
				// Grouped (Settings): a boxed list whose items line up with the group headings.
				grouped ? "lg:gap-0.5 lg:rounded-2xl lg:border lg:border-line lg:bg-panel/90 lg:p-2" : "lg:px-0 lg:pb-0"
			}`}
		>
			{items.map((item, index) => {
				const active = item.id === current;
				const heading = item.group && item.group !== items[index - 1]?.group ? item.group : "";
				// Same look as the sidebar's own items: the current one is outlined in the accent.
				const className = `flex shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-left text-sm no-underline transition md:py-2 ${grouped ? "" : "lg:mx-5"} ${
					active
						? "border-accent/40 bg-accent/[0.07] font-semibold text-fg"
						: "border-transparent text-muted hover:bg-fg/5 hover:text-fg"
				}`;
				const content = (
					<>
						<span className="inline-flex items-center gap-2">
							{item.icon ? <span className={`shrink-0 ${active ? "text-accent" : ""}`}>{item.icon}</span> : null}
							{item.label}
							{item.dev ? <DevBadge /> : null}
						</span>
						{item.count ? <span className="rounded-md bg-fg/[0.07] px-1.5 py-px font-mono text-[11px] font-normal text-muted">{item.count}</span> : null}
					</>
				);
				const link = item.href ? (
					<Link href={item.href} aria-current={active ? "page" : undefined} className={className}>
						{content}
					</Link>
				) : (
					<button type="button" onClick={item.onClick} aria-current={active ? "page" : undefined} className={className}>
						{content}
					</button>
				);
				return (
					<Fragment key={item.id}>
						{heading && index ? <span aria-hidden="true" className={`shrink-0 bg-line lg:hidden ${wrap ? "my-1 h-px w-full" : "my-1.5 w-px self-stretch"}`} /> : null}
						{heading ? (
							<p
								className={`m-0 hidden px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted lg:block ${
									index ? "mt-2 border-t border-line pt-3" : "pt-1.5"
								}`}
							>
								{heading}
							</p>
						) : null}
						{link}
					</Fragment>
				);
			})}
		</nav>
	);
}

// The menu and the section beside it from `lg` up; stacked below. `wide` gives the menu
// room for icons (Settings).
export function SectionLayout({ menu, children, wide = false }) {
	return (
		<div
			className={`lg:grid lg:items-start md:gap-8 ${wide ? "lg:grid-cols-[13rem_minmax(0,1fr)]" : "lg:grid-cols-[11rem_minmax(0,1fr)]"}`}
		>
			{menu}
			<div className="min-w-0">{children}</div>
		</div>
	);
}
