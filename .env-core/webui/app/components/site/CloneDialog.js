"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CLONE_COPIES, cleanCloneName, suggestCloneName } from "../../lib/clone";
import { IconClose } from "../ui/Icons";
import useScrollLock from "../ui/useScrollLock";

/*
 * Site page → Clone: asks for the new site's name and says what will be copied.
 * The clone itself runs in the console (onClone); the page moves to the new site when done.
 */
export default function CloneDialog({ project, taken = [], open, onClose, onClone }) {
	const [name, setName] = useState("");
	const [touched, setTouched] = useState(false);

	useEffect(() => {
		if (!open) return undefined;
		function onKey(event) {
			if (event.key === "Escape") onClose?.();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	useScrollLock(open);

	if (!open || !project || typeof document === "undefined") return null;

	const suggested = suggestCloneName(project.domain, taken);
	const value = touched ? name : suggested;
	const clean = cleanCloneName(value);
	const error = !value.trim()
		? "Enter a name for the new site."
		: !clean
			? "Use letters, digits and dashes."
			: taken.includes(clean)
				? `A site named ${clean} already exists.`
				: "";

	function submit(event) {
		event.preventDefault();
		if (error) {
			setTouched(true);
			setName(value);
			return;
		}
		onClone?.(project.domain, clean);
		onClose?.();
	}

	return createPortal(
		<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
			<button type="button" className="absolute inset-0 bg-ink/70" aria-label="Close" onClick={onClose} />
			<form
				role="dialog"
				aria-modal="true"
				aria-labelledby="clone-title"
				onSubmit={submit}
				className="relative z-10 w-full max-w-md rounded-2xl border border-line bg-panel p-5 shadow-card"
			>
				<div className="mb-4 flex items-start justify-between gap-3">
					<div>
						<h2 id="clone-title" className="m-0 text-lg font-extrabold tracking-tight">
							Clone {project.domain}
						</h2>
						<p className="m-0 mt-0.5 text-[13px] text-muted">A new {project.type} site with the same versions.</p>
					</div>
					<button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-fg" aria-label="Close">
						<IconClose />
					</button>
				</div>

				<label className="block text-sm">
					<span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-muted">New site name</span>
					<input
						autoFocus
						value={value}
						onChange={(event) => {
							setTouched(true);
							setName(event.target.value);
						}}
						aria-invalid={!!error}
						aria-describedby="clone-hint"
						className="h-9 w-full rounded-xl border border-line bg-raised px-3 text-sm outline-none focus:border-accent/50"
					/>
					<span id="clone-hint" className={`mt-1 block text-[11px] ${error && touched ? "text-danger" : "text-muted"}`}>
						{error && touched ? error : `Opens at https://dev.${clean || "…"}.local`}
					</span>
				</label>

				<ul className="m-0 mt-4 grid list-none gap-1.5 rounded-xl bg-fg/[0.04] p-3 text-[13px] text-fg/90">
					<li>Copies {CLONE_COPIES[project.type] || "the site's files"}.</li>
					{CLONE_COPIES[project.type]?.includes("database") ? (
						<li>
							The database gets a fresh backup first, and <span className="font-mono">{project.domainFull}</span> becomes the new
							address inside it.
						</li>
					) : null}
					<li>{project.domain} keeps running and is not changed.</li>
					<li>Takes a few minutes; progress shows in the console.</li>
				</ul>

				<div className="mt-5 flex justify-end gap-2">
					<button type="button" onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:text-fg">
						Cancel
					</button>
					<button
						type="submit"
						disabled={!!error && touched}
						className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-sm font-semibold text-ink hover:brightness-110 disabled:opacity-50"
					>
						Clone site
					</button>
				</div>
			</form>
		</div>,
		document.body,
	);
}
