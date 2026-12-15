"use client";

import { useId, useState } from "react";
import Dialog, { BUTTON_CANCEL, BUTTON_PRIMARY, DialogFooter } from "../ui/Dialog";
import { refreshBookmarkStatus, saveBookmark } from "./useBookmarks";

const FIELD = "h-9 w-full rounded-xl border border-line bg-raised px-3 text-sm outline-none focus:border-accent/50";
const LABEL = "mb-1 block text-[10px] font-bold uppercase tracking-wider text-muted";

/*
 * Add a bookmark, or change one. `bookmark` is the bookmark to change, or the starting values of a
 * new one (a Docker suggestion: name, url, container). `groups`: names to pick from.
 */
export default function BookmarkDialog({ open, bookmark = null, groups = [], onClose }) {
	if (!open) return null;
	return <BookmarkForm key={bookmark?.id || bookmark?.url || "new"} bookmark={bookmark} groups={groups} onClose={onClose} />;
}

function BookmarkForm({ bookmark, groups, onClose }) {
	const editing = Boolean(bookmark?.id);
	const [name, setName] = useState(bookmark?.name || "");
	const [url, setUrl] = useState(bookmark?.url || "");
	const [group, setGroup] = useState(bookmark?.group || "");
	const [favorite, setFavorite] = useState(Boolean(bookmark?.favorite));
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const listId = useId();

	async function submit(event) {
		event?.preventDefault?.();
		if (!url.trim()) {
			setError("Enter the address, for example http://localhost:8096");
			return;
		}
		setSaving(true);
		setError("");
		try {
			await saveBookmark({ id: bookmark?.id, name, url, group, favorite, ...(editing ? {} : { container: bookmark?.container || "" }) });
			refreshBookmarkStatus();
			onClose();
		} catch (err) {
			setError(err.message);
			setSaving(false);
		}
	}

	return (
		<Dialog
			open
			onClose={onClose}
			as="form"
			onSubmit={submit}
			title={editing ? `Edit ${bookmark.name}` : "Add a bookmark"}
			subtitle={editing ? null : "Any page you open often: a local tool, staging, docs."}
		>
			<div className="grid gap-3.5">
				<label className="block text-sm">
					<span className={LABEL}>Address</span>
					<input
						autoFocus={!bookmark?.url}
						value={url}
						onChange={(event) => setUrl(event.target.value)}
						placeholder="http://localhost:8096"
						inputMode="url"
						spellCheck={false}
						autoCapitalize="off"
						aria-invalid={Boolean(error)}
						className={`${FIELD} font-mono`}
					/>
				</label>
				<label className="block text-sm">
					<span className={LABEL}>Name</span>
					<input
						autoFocus={Boolean(bookmark?.url)}
						value={name}
						onChange={(event) => setName(event.target.value)}
						placeholder="Jellyfin"
						maxLength={60}
						className={FIELD}
					/>
				</label>
				<label className="block text-sm">
					<span className={LABEL}>Group (optional)</span>
					<input
						value={group}
						onChange={(event) => setGroup(event.target.value)}
						list={listId}
						placeholder="Media, Tools, Docs…"
						maxLength={40}
						className={FIELD}
					/>
					<datalist id={listId}>
						{groups.map((item) => (
							<option key={item} value={item} />
						))}
					</datalist>
				</label>
				<label className="flex items-start gap-2 text-[13px]">
					<input
						type="checkbox"
						checked={favorite}
						onChange={(event) => setFavorite(event.target.checked)}
						className="mt-0.5 accent-[rgb(var(--accent))]"
					/>
					<span>
						Add to favorites
						<span className="block text-[11px] text-muted">Favorites are at the top of Bookmarks and first in ⌘K.</span>
					</span>
				</label>
				{error ? <p className="m-0 text-[12px] text-danger">{error}</p> : null}
			</div>
			<DialogFooter>
				<button type="button" onClick={onClose} className={BUTTON_CANCEL}>
					Cancel
				</button>
				<button type="submit" disabled={saving} className={BUTTON_PRIMARY}>
					{editing ? "Save" : "Add bookmark"}
				</button>
			</DialogFooter>
		</Dialog>
	);
}
