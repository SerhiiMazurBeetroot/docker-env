"use client";

import Link from "next/link";
import DevBadge from "./DevBadge";

/*
 * The menu of a page's sections, the same on every page that has one (Settings, a site
 * page): a list on the left on wide screens, a row of tabs that scrolls on phones.
 * Put it in a SectionLayout's first column.
 *   items   [{ id, label, href } | { id, label, onClick }], each with an optional `count`
 *           and `dev` (a developer-only section: the "dev" badge)
 *   current the id of the section shown
 */
export default function SectionMenu({ label, items, current }) {
	return (
		<nav
			aria-label={label}
			className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-line px-4 pb-2 [scrollbar-width:none] lg:sticky lg:top-6 lg:mx-0 lg:mb-0 lg:flex-col lg:overflow-visible lg:border-b-0 lg:px-0 lg:pb-0"
		>
			{items.map((item) => {
				const active = item.id === current;
				const className = `flex shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-sm no-underline transition md:py-2 ${
					active ? "bg-fg/[0.07] font-semibold text-fg" : "text-muted hover:bg-fg/5 hover:text-fg"
				}`;
				const content = (
					<>
						<span className="inline-flex items-center gap-1.5">
							{item.label}
							{item.dev ? <DevBadge /> : null}
						</span>
						{item.count ? <span className="rounded-md bg-fg/[0.07] px-1.5 py-px font-mono text-[11px] font-normal text-muted">{item.count}</span> : null}
					</>
				);
				return item.href ? (
					<Link key={item.id} href={item.href} aria-current={active ? "page" : undefined} className={className}>
						{content}
					</Link>
				) : (
					<button key={item.id} type="button" onClick={item.onClick} aria-current={active ? "page" : undefined} className={className}>
						{content}
					</button>
				);
			})}
		</nav>
	);
}

// The menu and the section beside it from `md` up; stacked on phones.
export function SectionLayout({ menu, children }) {
	return (
		<div className="lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-start md:gap-8">
			{menu}
			<div className="min-w-0">{children}</div>
		</div>
	);
}
