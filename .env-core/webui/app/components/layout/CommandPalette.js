"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import {
	buildCommands,
	matchCommands,
	readRecentCommands,
	runCommand,
	sitePath,
	withRecent,
	writeRecentCommands,
} from "../../lib/commands";
import { createStoredValue } from "../../lib/storedValue";
import Dialog from "../ui/Dialog";

const recentSetting = createStoredValue({ read: readRecentCommands, write: writeRecentCommands, fallback: [] });

// "⌘K" on a Mac, "Ctrl K" elsewhere. Read after hydration (navigator is not on the server).
export function shortcutLabel() {
	if (typeof navigator === "undefined") return "Ctrl K";
	return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K";
}

// The sites' own commands (.docker-env.yml), read each time the palette opens: files change
// outside the Web UI. The last answer is kept, so they are there at once the next time.
let lastSiteCommands = {};

function useSiteCommands() {
	const [siteCommands, setSiteCommands] = useState(lastSiteCommands);
	useEffect(() => {
		let gone = false;
		fetch("/api/commands")
			.then((response) => response.json())
			.then((data) => {
				if (!data?.ok) return;
				lastSiteCommands = data.sites || {};
				if (!gone) setSiteCommands(lastSiteCommands);
			})
			.catch(() => {
				// the palette works without them
			});
		return () => {
			gone = true;
		};
	}, []);
	return siteCommands;
}

const OPEN_EVENT = "docker-env:command-palette";

export function openCommandPalette() {
	window.dispatchEvent(new Event(OPEN_EVENT));
}

/*
 * ⌘K / Ctrl+K anywhere: type to open a site, one of its sections, a page or a settings
 * section, or to run a site action ("restart wp-test", "share test-next"). Arrow keys
 * move, Enter runs, Escape closes. Recent commands come first when nothing is typed.
 * A running site's own commands (.docker-env.yml) are among its actions.
 */
export default function CommandPalette() {
	const [open, setOpen] = useState(false);

	useEffect(() => {
		function onKey(event) {
			if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
				event.preventDefault();
				setOpen((value) => !value);
			}
		}
		function onOpen() {
			setOpen(true);
		}
		window.addEventListener("keydown", onKey);
		window.addEventListener(OPEN_EVENT, onOpen);
		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener(OPEN_EVENT, onOpen);
		};
	}, []);

	if (!open) return null;
	return <Palette onClose={() => setOpen(false)} />;
}

function Palette({ onClose }) {
	const { projects, features } = useSnapshot();
	const router = useRouter();
	const recent = recentSetting.use();
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const listId = useId();
	const list = useRef(null);

	const siteCommands = useSiteCommands();
	const commands = useMemo(
		() => buildCommands({ projects: projects || [], features, siteCommands }),
		[projects, features, siteCommands],
	);
	const results = useMemo(() => matchCommands(commands, query, recent), [commands, query, recent]);
	const current = Math.min(active, Math.max(results.length - 1, 0));

	useEffect(() => {
		list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
	}, [current, results]);

	function choose(command) {
		if (!command) return;
		recentSetting.set(withRecent(recent, command.id));
		onClose();
		if (command.run) {
			// From another page, open the site; the Dashboard runs the action when it opens.
			if (!runCommand(command.run)) router.push(sitePath(command.run.domain));
			return;
		}
		router.push(command.href);
	}

	function onKeyDown(event) {
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setActive(results.length ? (current + 1) % results.length : 0);
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			setActive(results.length ? (current - 1 + results.length) % results.length : 0);
		} else if (event.key === "Enter") {
			event.preventDefault();
			choose(results[current]);
		}
		// Escape: Dialog closes it.
	}

	return (
		<Dialog open onClose={onClose} bare placement="top" size="xl" label="Command palette" className="!max-h-[70vh]">
			<input
				autoFocus
				value={query}
				onChange={(event) => {
					setQuery(event.target.value);
					setActive(0);
				}}
				onKeyDown={onKeyDown}
				role="combobox"
				aria-expanded="true"
				aria-controls={listId}
				aria-activedescendant={results[current] ? `${listId}-${current}` : undefined}
				aria-autocomplete="list"
				placeholder="Open a site or page, or run an action: restart wp-test"
				className="h-12 w-full shrink-0 border-b border-line bg-transparent px-4 text-[15px] outline-none placeholder:text-muted"
			/>
			<ul ref={list} id={listId} role="listbox" aria-label="Commands" className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-2">
				{results.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted">Nothing matches “{query}”.</li> : null}
				{results.map((command, index) => {
					const heading = index === 0 || results[index - 1].group !== command.group ? command.group : "";
					const selected = index === current;
					return (
						<li key={`${command.group}:${command.id}`} role="presentation">
							{heading ? (
								<p role="presentation" className="m-0 px-3 pb-1 pt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
									{heading}
								</p>
							) : null}
							<div
								id={`${listId}-${index}`}
								role="option"
								aria-selected={selected}
								onMouseMove={() => setActive(index)}
								onClick={() => choose(command)}
								className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm ${
									selected ? "bg-accent/[0.12] text-fg" : "text-fg/90"
								}`}
							>
								<span className="min-w-0 flex-1 truncate">{command.title}</span>
								{command.hint ? <span className="hidden max-w-[45%] shrink-0 truncate text-[12px] text-muted sm:inline">{command.hint}</span> : null}
								{command.run ? (
									<span className="shrink-0 rounded border border-line px-1.5 font-mono text-[10px] uppercase text-muted">run</span>
								) : null}
							</div>
						</li>
					);
				})}
			</ul>
			<p className="m-0 flex shrink-0 gap-4 border-t border-line px-4 py-2 text-[11px] text-muted">
				<span>↑↓ move</span>
				<span>Enter open or run</span>
				<span>Esc close</span>
			</p>
		</Dialog>
	);
}
