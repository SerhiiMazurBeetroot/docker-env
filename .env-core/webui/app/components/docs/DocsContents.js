"use client";

import { useEffect, useRef, useState } from "react";

// The heading being read: the last one at or above the line where a followed link puts it
// (its own scroll margin). The page's end can come before the last headings reach that
// line: there the linked heading counts if it is on screen, else the last one.
function currentHeading(ids) {
	const nodes = ids.map((id) => document.getElementById(id)).filter(Boolean);
	if (nodes.length === 0) return "";
	let current = nodes[0];
	for (const node of nodes) {
		if (node.getBoundingClientRect().top > parseFloat(getComputedStyle(node).scrollMarginTop) + 8) break;
		current = node;
	}
	const root = document.documentElement;
	if (window.scrollY > 0 && window.scrollY + window.innerHeight >= root.scrollHeight - 2) {
		const linked = nodes.find((node) => `#${node.id}` === window.location.hash);
		const onScreen = linked && linked.getBoundingClientRect().top >= 0;
		current = onScreen ? linked : nodes[nodes.length - 1];
	}
	return current.id;
}

const INDENT = { 2: "pl-4", 3: "pl-8", 4: "pl-11" };

/*
 * The page's own headings along a line, the smaller ones indented. The one being
 * read is marked on the line as the page scrolls.
 */
export default function DocsContents({ headings }) {
	const list = useRef(null);
	const [current, setCurrent] = useState(headings[0]?.id || "");

	useEffect(() => {
		const ids = headings.map((item) => item.id);
		let frame = 0;
		function update() {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => setCurrent(currentHeading(ids)));
		}
		update();
		window.addEventListener("scroll", update, { passive: true });
		window.addEventListener("resize", update);
		window.addEventListener("hashchange", update);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("scroll", update);
			window.removeEventListener("resize", update);
			window.removeEventListener("hashchange", update);
		};
	}, [headings]);

	// A list longer than the window scrolls by itself: keep the marked item in view.
	// scrollTop, not scrollIntoView, so the page itself never moves.
	useEffect(() => {
		const box = list.current?.closest("nav");
		const item = list.current?.querySelector("[aria-current]");
		if (!box || !item || box.scrollHeight <= box.clientHeight) return;
		const [outer, inner] = [box.getBoundingClientRect(), item.getBoundingClientRect()];
		if (inner.top < outer.top || inner.bottom > outer.bottom) {
			box.scrollTop += inner.top - outer.top - (box.clientHeight - inner.height) / 2;
		}
	}, [current]);

	return (
		<ul ref={list} className="m-0 list-none p-0">
			{headings.map((item) => {
				const active = item.id === current;
				return (
					<li key={item.id}>
						<a
							href={`#${item.id}`}
							aria-current={active ? "true" : undefined}
							className={`block border-l-2 py-1.5 pr-2 text-[13px] font-medium leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50 ${
								INDENT[item.level] || INDENT[2]
							} ${active ? "border-accent text-fg" : "border-line text-muted hover:text-fg"}`}
						>
							{item.title}
						</a>
					</li>
				);
			})}
		</ul>
	);
}
