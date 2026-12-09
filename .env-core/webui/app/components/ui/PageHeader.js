/**
 * The title block at the top of every page: a small mono eyebrow over the page name,
 * with anything else (stats, a button) beside it. children sit to the right; give
 * the last one ml-auto to push it to the far edge.
 */
export default function PageHeader({ eyebrow, title, badge = null, children = null }) {
	return (
		<header className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-2">
			<div className="min-w-0">
				<p className="m-0 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{eyebrow}</p>
				<h2 className="m-0 mt-1 flex items-center gap-2.5 font-display text-3xl font-semibold">
					{title}
					{badge}
				</h2>
			</div>
			{children}
		</header>
	);
}
