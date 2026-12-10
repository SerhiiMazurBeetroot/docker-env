"use client";

import { useState } from "react";

export function ReplaceTab({ dbName, disabled, onBackup, onRun }) {
	const [search, setSearch] = useState("");
	const [replace, setReplace] = useState("");
	const [reviewing, setReviewing] = useState(false);

	return (
		<form
			className="grid gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (search) setReviewing(true);
			}}
		>
			<p className="m-0 text-[13px] leading-relaxed text-muted">
				Replace a piece of text everywhere in the database. Typical use: after restoring a copy from another server, change its
				address to this site&apos;s address.
			</p>

			<label className="grid gap-1 text-[12px] font-semibold">
				Find
				<input
					value={search}
					onChange={(event) => {
						setSearch(event.target.value);
						setReviewing(false);
					}}
					placeholder="https://example.com"
					maxLength={500}
					className="rounded-lg border border-line bg-raised px-3 py-2 font-mono text-[13px] font-normal"
				/>
			</label>
			<label className="grid gap-1 text-[12px] font-semibold">
				Replace with
				<input
					value={replace}
					onChange={(event) => {
						setReplace(event.target.value);
						setReviewing(false);
					}}
					placeholder="https://dev.blog.local"
					maxLength={500}
					className="rounded-lg border border-line bg-raised px-3 py-2 font-mono text-[13px] font-normal"
				/>
			</label>

			{reviewing ? (
				<div className="rounded-lg border border-danger/40 bg-danger/5 px-3 py-2.5">
					<p className="m-0 break-all text-[13px] leading-snug">
						Every <span className="font-mono font-semibold">{search}</span> becomes{" "}
						<span className="font-mono font-semibold">{replace || "(nothing)"}</span> in{" "}
						<span className="font-mono">{dbName || "the database"}</span>.
						<span className="block text-[12px] text-muted">This cannot be undone.</span>
					</p>
					<div className="mt-2 flex flex-wrap gap-1.5">
						<button
							type="button"
							autoFocus
							disabled={disabled}
							onClick={() => {
								setReviewing(false);
								onRun(search, replace);
							}}
							className="h-8 rounded-lg bg-danger/90 px-3 text-[12px] font-semibold text-on-danger hover:brightness-110 disabled:opacity-40"
						>
							Yes, replace
						</button>
						<button
							type="button"
							onClick={() => setReviewing(false)}
							className="h-8 rounded-lg px-3 text-[12px] font-semibold text-muted hover:bg-raised hover:text-fg"
						>
							Cancel
						</button>
					</div>
				</div>
			) : (
				<div className="flex flex-wrap items-center gap-3">
					<button
						type="submit"
						disabled={disabled || !search}
						className="h-9 rounded-lg bg-accent/90 px-4 text-[13px] font-semibold text-[#04222a] hover:brightness-110 disabled:pointer-events-none disabled:opacity-40"
					>
						Review change
					</button>
					<span className="text-[12px] text-muted">
						Not sure?{" "}
						<button
							type="button"
							disabled={disabled}
							onClick={onBackup}
							className="font-semibold text-accent hover:underline disabled:pointer-events-none disabled:opacity-40"
						>
							Back up first
						</button>
					</span>
				</div>
			)}
		</form>
	);
}
