"use client";

import { useRef } from "react";
import { IconChevron } from "../ui/Icons";

// A closed list of links above a docs page, where there is no room for a column beside it:
// the docs menu, or the page's contents. Following a link closes it again (Next.js keeps
// this element when the page changes, so it would stay open over the new text).
export default function DocsDisclosure({ label, value = "", className = "", children }) {
	const root = useRef(null);

	function onClick(event) {
		if (event.target.closest("a") && root.current) root.current.open = false;
	}

	return (
		<details ref={root} onClick={onClick} className={`group rounded-xl border border-line bg-panel/90 ${className}`}>
			<summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 [&::-webkit-details-marker]:hidden">
				<span className={value ? "text-muted" : "font-semibold text-fg"}>{label}</span>
				{value ? <span className="min-w-0 truncate font-semibold text-fg">{value}</span> : null}
				<IconChevron className="ml-auto h-3.5 w-3.5 shrink-0 text-muted transition group-open:rotate-180" />
			</summary>
			<div className="border-t border-line p-3">{children}</div>
		</details>
	);
}
