"use client";

import { useEffect, useRef } from "react";
import { IconChevron } from "../ui/Icons";

// One group of the docs menu: its pages along a line, under a title that folds them away.
// Opening a page of a folded group (a link in the text, Next) unfolds it.
export default function DocsMenuGroup({ title, icon, current, children }) {
	const root = useRef(null);

	useEffect(() => {
		if (current && root.current) root.current.open = true;
	}, [current]);

	return (
		<details ref={root} open className="group/menu mb-2 last:mb-0">
			<summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-fg transition hover:bg-fg/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 [&::-webkit-details-marker]:hidden">
				<span className="shrink-0 text-muted">{icon}</span>
				{title}
				<IconChevron className="ml-auto h-3.5 w-3.5 shrink-0 -rotate-90 text-muted transition group-open/menu:rotate-0" />
			</summary>
			<ul className="m-0 ml-[17px] mt-1 list-none space-y-0.5 border-l border-line p-0 pl-2.5">{children}</ul>
		</details>
	);
}
