"use client";

import { useRef, useState } from "react";
import { cleanCloneName } from "../../lib/clone";
import { EXPORT_SUFFIX, suggestImportName } from "../../lib/exports";
import Dialog, { BUTTON_CANCEL, BUTTON_PRIMARY, DialogFooter } from "../ui/Dialog";

/*
 * New site → Import from a file: uploads a .docker-env.tar (made by Export on this or
 * another computer) and makes a site from it. The upload shows its progress here; the
 * import itself runs in the console (onImport), and the new site's page opens when done.
 */
export default function ImportDialog({ open, taken = [], onClose, onImport }) {
	const [file, setFile] = useState(null);
	const [name, setName] = useState("");
	const [touched, setTouched] = useState(false);
	const [progress, setProgress] = useState(null);
	const [error, setError] = useState("");
	const request = useRef(null);

	const value = touched ? name : suggestImportName(file?.name);
	const clean = cleanCloneName(value);
	const nameError = !file
		? ""
		: !value.trim()
			? "Enter a name for the new site."
			: !clean
				? "Use letters, digits and dashes."
				: taken.includes(clean)
					? `A site named ${clean} already exists. Pick another name.`
					: "";
	const uploading = progress != null;

	function close() {
		request.current?.abort();
		request.current = null;
		setFile(null);
		setName("");
		setTouched(false);
		setProgress(null);
		setError("");
		onClose?.();
	}

	function submit(event) {
		event.preventDefault();
		if (!file || nameError) {
			setTouched(true);
			setName(value);
			return;
		}
		setError("");
		setProgress(0);
		const xhr = new XMLHttpRequest();
		request.current = xhr;
		xhr.open("POST", "/api/uploads/import");
		xhr.upload.onprogress = (progressEvent) => {
			if (progressEvent.lengthComputable) setProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
		};
		xhr.onload = () => {
			request.current = null;
			let body = {};
			try {
				body = JSON.parse(xhr.responseText);
			} catch {
				body = { ok: false, error: `The upload answered ${xhr.status}` };
			}
			if (xhr.status >= 400 || !body.ok) {
				setProgress(null);
				setError(body.error || "Upload failed");
				return;
			}
			onImport?.({ file: body.file, name: clean });
			close();
		};
		xhr.onerror = () => {
			request.current = null;
			setProgress(null);
			setError("Upload failed: the connection to the Web UI dropped.");
		};
		xhr.send(file);
	}

	return (
		<Dialog
			open={open}
			onClose={close}
			dismissable={!uploading}
			as="form"
			onSubmit={submit}
			title="Import a site"
			subtitle={`From a ${EXPORT_SUFFIX} file made by Export.`}
		>
			<label className="block text-sm">
				<span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-muted">Export file</span>
				<input
					type="file"
					accept=".tar"
					disabled={uploading}
					onChange={(event) => {
						setFile(event.target.files?.[0] || null);
						setTouched(false);
						setError("");
					}}
					className="block w-full text-[13px] text-muted file:mr-3 file:rounded-lg file:border file:border-line file:bg-raised file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-fg"
				/>
			</label>

			<label className="mt-4 block text-sm">
				<span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-muted">Site name</span>
				<input
					value={value}
					disabled={!file || uploading}
					placeholder="Choose a file first"
					onChange={(event) => {
						setTouched(true);
						setName(event.target.value);
					}}
					aria-invalid={!!nameError}
					aria-describedby="import-hint"
					className="h-9 w-full rounded-xl border border-line bg-raised px-3 text-sm outline-none focus:border-accent/50 disabled:opacity-60"
				/>
				<span id="import-hint" className={`mt-1 block text-[11px] ${nameError ? "text-danger" : "text-muted"}`}>
					{nameError || (clean ? `Opens at https://dev.${clean}.local` : "The exported site's name, or a new one.")}
				</span>
			</label>

			<ul className="m-0 mt-4 grid list-none gap-1.5 rounded-xl bg-fg/[0.04] p-3 text-[13px] text-fg/90">
				<li>Makes a new site with the exported versions (or the default, for a version this docker-env no longer offers).</li>
				<li>Puts back its files and database; the old address in the database becomes the new one.</li>
				<li>Takes a few minutes; progress shows in the console.</li>
			</ul>

			{uploading ? (
				<div className="mt-4" role="status" aria-live="polite">
					<div className="h-1.5 overflow-hidden rounded-full bg-raised">
						<span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress}%` }} />
					</div>
					<p className="m-0 mt-1 text-[11px] text-muted">Uploading… {progress}%</p>
				</div>
			) : null}
			{error ? <p className="m-0 mt-3 text-sm text-danger">{error}</p> : null}

			<DialogFooter>
				<button type="button" onClick={close} className={BUTTON_CANCEL}>
					{uploading ? "Cancel upload" : "Cancel"}
				</button>
				<button type="submit" disabled={!file || !!nameError || uploading} className={BUTTON_PRIMARY}>
					Import site
				</button>
			</DialogFooter>
		</Dialog>
	);
}
