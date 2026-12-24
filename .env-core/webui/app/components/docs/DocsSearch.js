"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { matchCommands } from "../../lib/commands";
import { IconSearch } from "../ui/Icons";

const LIMIT = 12;

/*
 * Finds a guide or one of its sections by name (the words match as in the ⌘K palette).
 * While something is typed the results stand in place of the menu (children).
 *   entries [{ id, title, hint, href, keywords }]
 */
export default function DocsSearch({ entries, children }) {
	const router = useRouter();
	const [query, setQuery] = useState("");
	const searching = query.trim() !== "";
	const results = searching ? matchCommands(entries, query, [], LIMIT) : [];

	function onKeyDown(event) {
		if (event.key === "Escape" && query) {
			event.preventDefault();
			setQuery("");
		} else if (event.key === "Enter" && results[0]) {
			event.preventDefault();
			// Closes the phones' guide list too, as a click on the result does.
			const details = event.currentTarget.closest("details");
			if (details) details.open = false;
			router.push(results[0].href);
			setQuery("");
		}
	}

	return (
		<>
			<div className="relative mb-4">
				<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
					<IconSearch />
				</span>
				<input
					type="search"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					onKeyDown={onKeyDown}
					aria-label="Find in docs"
					placeholder="Find in docs…"
					className="h-9 w-full rounded-xl border border-line bg-raised pl-9 pr-3 text-sm outline-none placeholder:text-muted focus:border-accent/50"
				/>
			</div>
			{searching ? (
				<ul aria-label="Search results" className="m-0 list-none space-y-0.5 p-0">
					{results.map((item) => (
						<li key={item.id}>
							<Link
								href={item.href}
								onClick={() => setQuery("")}
								className="block rounded-lg px-2.5 py-2 text-sm text-fg hover:bg-fg/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
							>
								{item.title}
								<span className="block text-[12px] text-muted">{item.hint}</span>
							</Link>
						</li>
					))}
				</ul>
			) : null}
			<p role="status" className={`m-0 px-2.5 text-sm text-muted ${searching && results.length === 0 ? "" : "sr-only"}`}>
				{searching ? (results.length ? `${results.length} found` : "No guide matches this search.") : ""}
			</p>
			<div hidden={searching}>{children}</div>
		</>
	);
}
