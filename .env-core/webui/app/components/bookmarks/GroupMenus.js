"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ALL } from "../../lib/bookmarks";

/*
 * Groups on the Bookmarks page:
 *   GroupPicker   the folder button on a row or card: pick a group, "No group", or type a
 *                 new one (groups are made by naming them)
 *   FilterChips   All, your groups, then Running, Docker projects and site types; the
 *                 chosen group's ⋯ renames, moves or deletes it
 * Menus are drawn on <body> (fixed, under their button), so the rounded, clipped lists
 * they open from do not cut them off.
 */

function Popover({ anchor, onClose, align = "end", children }) {
	const box = useRef(null);
	const [place, setPlace] = useState(null);

	useLayoutEffect(() => {
		const rect = anchor.current?.getBoundingClientRect();
		if (!rect) return;
		const width = box.current?.offsetWidth || 224;
		const height = box.current?.offsetHeight || 0;
		const left = align === "end" ? rect.right - width : rect.left;
		const below = rect.bottom + 6;
		const top = below + height > window.innerHeight - 8 && rect.top - height - 6 > 8 ? rect.top - height - 6 : below;
		setPlace({ top, left: Math.max(8, Math.min(left, window.innerWidth - width - 8)) });
	}, [anchor, align]);

	useEffect(() => {
		function onDown(event) {
			if (box.current?.contains(event.target) || anchor.current?.contains(event.target)) return;
			onClose();
		}
		function onKey(event) {
			if (event.key === "Escape") onClose();
		}
		function onMove() {
			onClose();
		}
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		window.addEventListener("resize", onMove);
		window.addEventListener("scroll", onMove, true);
		return () => {
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
			window.removeEventListener("resize", onMove);
			window.removeEventListener("scroll", onMove, true);
		};
	}, [anchor, onClose]);

	return createPortal(
		<div
			ref={box}
			role="menu"
			style={place ? { top: place.top, left: place.left } : { top: -9999, left: -9999 }}
			className="fixed z-50 w-56 rounded-xl border border-line bg-panel p-1 text-[13px] shadow-card"
		>
			{children}
		</div>,
		document.body,
	);
}

function MenuItem({ onClick, children, danger = false, checked = false, disabled = false }) {
	return (
		<button
			type="button"
			role={checked === null ? "menuitem" : "menuitemradio"}
			aria-checked={checked || undefined}
			onClick={onClick}
			disabled={disabled}
			className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition disabled:pointer-events-none disabled:opacity-40 ${
				danger ? "text-danger hover:bg-danger/10" : "text-fg hover:bg-fg/[0.06]"
			}`}
		>
			<span className="w-3.5 shrink-0 text-accent">{checked ? <IconCheck /> : null}</span>
			<span className="min-w-0 flex-1 truncate">{children}</span>
		</button>
	);
}

// A one-line text box that answers on Enter (empty does nothing) and closes on Esc.
function NameInput({ initial = "", placeholder, label, onSubmit }) {
	const [value, setValue] = useState(initial);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (value.trim()) onSubmit(value.trim());
			}}
			className="flex items-center gap-1 p-1"
		>
			<input
				autoFocus
				value={value}
				maxLength={40}
				onChange={(event) => setValue(event.target.value)}
				placeholder={placeholder}
				aria-label={label}
				className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-ink/40 px-2 text-[13px] outline-none placeholder:text-muted focus:border-accent/50 light:bg-white"
			/>
			<button
				type="submit"
				disabled={!value.trim()}
				className="h-8 rounded-lg px-2 text-[12px] font-semibold text-accent hover:bg-accent/10 disabled:opacity-40"
			>
				{label === "Rename group" ? "Save" : "Add"}
			</button>
		</form>
	);
}

// The folder button on a row or card. `groups`: names, in order.
export function GroupPicker({ item, groups, onGroup, className = "" }) {
	const anchor = useRef(null);
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	function pick(name) {
		close();
		if (name !== item.group) onGroup(item, name);
	}
	return (
		<>
			<button
				ref={anchor}
				type="button"
				onClick={() => setOpen((value) => !value)}
				title={item.group ? `In ${item.group} · change the group` : "Put in a group"}
				aria-label={item.group ? `Group of ${item.name}: ${item.group}` : `Put ${item.name} in a group`}
				aria-haspopup="menu"
				aria-expanded={open}
				className={`relative z-10 shrink-0 rounded-lg p-1.5 transition hover:bg-fg/5 ${item.group ? "text-accent/80 hover:text-accent" : "text-muted/60 hover:text-fg"} ${
					open ? "!opacity-100" : ""
				} ${className}`}
			>
				<IconFolder filled={Boolean(item.group)} className="h-4 w-4" />
			</button>
			{open ? (
				<Popover anchor={anchor} onClose={close}>
					<p className="m-0 px-2.5 pb-1 pt-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Group</p>
					{groups.map((name) => (
						<MenuItem key={name} checked={item.group === name} onClick={() => pick(name)}>
							{name}
						</MenuItem>
					))}
					{item.group ? (
						<MenuItem checked={false} onClick={() => pick("")}>
							<span className="text-muted">No group</span>
						</MenuItem>
					) : null}
					{groups.length ? <div className="my-1 border-t border-line" /> : null}
					<NameInput placeholder={groups.length ? "New group…" : "Name a group: Work, Trade…"} label="New group" onSubmit={pick} />
				</Popover>
			) : null}
		</>
	);
}

const CHIP_TONES = {
	all: "",
	group: "",
	running: "text-ok",
	docker: "text-sky-400 light:text-sky-600",
	type: "text-muted",
};

/*
 * The chips under the search box. `filters` from buildFilters(); your groups' chip, when
 * chosen, has a ⋯ to rename, move or delete the group.
 */
export function FilterChips({ filters, active, onPick, groups, onRename, onMove, onDelete }) {
	const own = filters.filter((filter) => filter.kind === "all" || filter.kind === "group");
	const auto = filters.filter((filter) => filter.kind !== "all" && filter.kind !== "group");
	return (
		<div className="-mt-3 flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Show a group">
			{own.map((filter) => (
				<Chip
					key={filter.id}
					filter={filter}
					active={active === filter.id}
					onPick={onPick}
					menu={
						filter.kind === "group" && active === filter.id
							? { groups, onRename, onMove, onDelete }
							: null
					}
				/>
			))}
			{own.length === 1 ? (
				<span className="px-1 text-[12px] text-muted/80">
					Groups: click <IconFolder className="inline h-3.5 w-3.5 align-[-2px]" /> on a row to put it in Work, Trade…
				</span>
			) : null}
			{auto.length ? <span className="mx-1 h-4 w-px bg-line" aria-hidden /> : null}
			{auto.map((filter) => (
				<Chip key={filter.id} filter={filter} active={active === filter.id} onPick={onPick} />
			))}
		</div>
	);
}

function Chip({ filter, active, onPick, menu = null }) {
	const anchor = useRef(null);
	const [open, setOpen] = useState(false);
	const [renaming, setRenaming] = useState(false);
	const close = () => {
		setOpen(false);
		setRenaming(false);
	};
	const index = menu ? menu.groups.indexOf(filter.label) : -1;
	return (
		<span
			ref={anchor}
			className={`inline-flex h-7 items-center rounded-full border text-[12px] font-medium transition ${
				active ? "border-accent/50 bg-accent/15 text-fg" : "border-line bg-panel/70 text-muted hover:border-accent/30 hover:text-fg"
			}`}
		>
			<button
				type="button"
				aria-pressed={active}
				onClick={() => onPick(active && filter.kind !== "all" ? ALL : filter.id)}
				onContextMenu={(event) => {
					if (filter.kind !== "group") return;
					event.preventDefault();
					onPick(filter.id);
				}}
				className={`inline-flex h-full items-center gap-1.5 ${menu ? "pl-3 pr-1" : "px-3"}`}
				title={filter.kind === "docker" ? `Bookmarks served by the Docker Compose project ${filter.label}` : undefined}
			>
				{filter.kind === "group" ? <IconFolder filled={active} className="h-3.5 w-3.5 text-accent/80" /> : null}
				{filter.kind === "running" ? <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden /> : null}
				{filter.kind === "docker" ? <IconDockerSmall className={`h-3.5 w-3.5 ${CHIP_TONES.docker}`} /> : null}
				<span className="max-w-[12rem] truncate">{filter.label}</span>
				<span className="font-mono text-[10px] text-muted/80">{filter.count}</span>
			</button>
			{menu ? (
				<button
					type="button"
					onClick={() => setOpen((value) => !value)}
					aria-label={`Change the group ${filter.label}`}
					aria-haspopup="menu"
					aria-expanded={open}
					className="mr-1 rounded-full px-1.5 leading-none text-muted hover:bg-fg/10 hover:text-fg"
				>
					⋯
				</button>
			) : null}
			{open && menu ? (
				<Popover anchor={anchor} onClose={close} align="start">
					{renaming ? (
						<NameInput
							initial={filter.label}
							placeholder="Group name"
							label="Rename group"
							onSubmit={(name) => {
								close();
								if (name !== filter.label) menu.onRename(filter.label, name);
							}}
						/>
					) : (
						<>
							<MenuItem checked={null} onClick={() => setRenaming(true)}>
								Rename…
							</MenuItem>
							<MenuItem
								checked={null}
								disabled={index <= 0}
								onClick={() => {
									close();
									menu.onMove(filter.label, -1);
								}}
							>
								Move left
							</MenuItem>
							<MenuItem
								checked={null}
								disabled={index < 0 || index >= menu.groups.length - 1}
								onClick={() => {
									close();
									menu.onMove(filter.label, 1);
								}}
							>
								Move right
							</MenuItem>
							<div className="my-1 border-t border-line" />
							<MenuItem
								checked={null}
								danger
								onClick={() => {
									close();
									menu.onDelete(filter.label, filter.count);
								}}
							>
								Delete group…
							</MenuItem>
						</>
					)}
				</Popover>
			) : null}
		</span>
	);
}

export function IconFolder({ filled = false, className = "h-4 w-4" }) {
	return (
		<svg viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.25 : 0} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className={className} aria-hidden>
			<path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
		</svg>
	);
}

function IconCheck() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden>
			<path d="m5 12.5 4.5 4.5L19 7.5" />
		</svg>
	);
}

function IconDockerSmall({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
			<path d="M3 12h15.5c.9-1.6 2.4-2 3.5-1.6-.3 1-1 1.7-2 1.9C18.6 16.6 15 19 10 19c-4 0-6.4-2.4-7-7Z" />
			<path d="M5 12V9h3v3M8 12V9h3v3M11 12V9h3v3M8 9V6h3v3M14 12V9h3v3" />
		</svg>
	);
}
