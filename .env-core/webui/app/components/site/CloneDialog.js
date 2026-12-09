"use client";

import { useState } from "react";
import { CLONE_COPIES, cleanCloneName, suggestCloneName } from "../../lib/clone";
import Dialog, { BUTTON_CANCEL, BUTTON_PRIMARY, DialogFooter } from "../ui/Dialog";

/*
 * Site page → Clone: asks for the new site's name and says what will be copied.
 * The clone itself runs in the console (onClone); the page moves to the new site when done.
 */
export default function CloneDialog({ project, taken = [], open, onClose, onClone }) {
	const [name, setName] = useState("");
	const [touched, setTouched] = useState(false);

	if (!project) return null;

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

	return (
		<Dialog
			open={open}
			onClose={onClose}
			as="form"
			onSubmit={submit}
			title={`Clone ${project.domain}`}
			subtitle={`A new ${project.type} site with the same versions.`}
		>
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
						The database gets a fresh backup first, and <span className="font-mono">{project.domainFull}</span> becomes the new address
						inside it.
					</li>
				) : null}
				<li>{project.domain} keeps running and is not changed.</li>
				<li>Takes a few minutes; progress shows in the console.</li>
			</ul>

			<DialogFooter>
				<button type="button" onClick={onClose} className={BUTTON_CANCEL}>
					Cancel
				</button>
				<button type="submit" disabled={!!error && touched} className={BUTTON_PRIMARY}>
					Clone site
				</button>
			</DialogFooter>
		</Dialog>
	);
}
