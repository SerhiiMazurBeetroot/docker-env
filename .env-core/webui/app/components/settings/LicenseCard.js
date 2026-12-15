"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { setLicenseState, useLicense } from "../../lib/license";
import { Spinner } from "../ui/Icons";
import { useConfirm } from "../ui/Dialog";

const STATUS = {
	none: { label: "free", tone: "bg-fg/[0.06] text-muted" },
	active: { label: "PRO", tone: "bg-ok/10 text-ok" },
	expired: { label: "expired", tone: "bg-warn/10 text-warn" },
	invalid: { label: "not valid", tone: "bg-danger/10 text-danger" },
	unconfigured: { label: "not set up", tone: "bg-fg/[0.06] text-muted" },
};

/*
 * Settings → License: the PRO license saved in .env-core/data/license.json, checked here
 * with docker-env's public key (lib/license.js), and the PRO plugin. Add one by choosing
 * the file or pasting its contents; the terminal's System → License does the same.
 */
export default function LicenseCard() {
	const value = useLicense();
	const [text, setText] = useState("");
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [note, setNote] = useState("");
	const [confirm, confirmDialog] = useConfirm();
	const fileInput = useRef(null);
	const status = STATUS[value.status] || STATUS.none;
	const license = value.license;
	const saved = value.status !== "none";

	async function send(method, body) {
		const response = await fetch("/api/license", {
			method,
			headers: { "Content-Type": "application/json" },
			body: body ? JSON.stringify(body) : undefined,
		});
		const data = await response.json().catch(() => ({}));
		if (!response.ok || !data?.ok) throw new Error(data?.error || "Could not save the license");
		setLicenseState(data);
		return data;
	}

	async function save(contents) {
		if (!contents.trim() || busy) return;
		setBusy("save");
		setError("");
		setNote("");
		try {
			const data = await send("PUT", { text: contents });
			setText("");
			setNote(data.plugin?.installed ? "Saved. PRO is on." : "Saved. Install the PRO plugin to use it.");
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy("");
		}
	}

	async function pickFile(event) {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		if (file.size > 16 * 1024) {
			setError("This is not a docker-env license file.");
			return;
		}
		save(await file.text());
	}

	async function remove() {
		const ok = await confirm({
			title: "Remove the license?",
			message: ["PRO features turn off on this computer. Keep the license file to add it again later."],
			confirmLabel: "Remove license",
			danger: true,
		});
		if (!ok) return;
		setBusy("remove");
		setError("");
		setNote("");
		try {
			await send("DELETE");
			setNote("Removed.");
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy("");
		}
	}

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3">
				<p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted">License</p>
				<p className="m-0 mt-0.5 text-xs text-muted">
					A PRO license turns on the PRO plugin&apos;s features. It is checked on this computer; nothing is sent anywhere.{" "}
					<Link href="/docs/pro" className="text-accent underline underline-offset-2 hover:opacity-90">
						About PRO
					</Link>
				</p>
			</div>

			<div className="grid gap-2 border-b border-line px-4 py-4">
				{value.loading ? (
					<p className="m-0 flex items-center gap-2 text-sm text-muted">
						<Spinner className="h-4 w-4" /> Loading…
					</p>
				) : (
					<>
						<div className="flex flex-wrap items-center gap-2 text-sm">
							<span className="font-semibold">Status</span>
							<span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${status.tone}`}>{status.label}</span>
						</div>
						{license ? (
							<dl className="m-0 grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
								<dt className="text-muted">Email</dt>
								<dd className="m-0 truncate">{license.email || "—"}</dd>
								<dt className="text-muted">Plan</dt>
								<dd className="m-0">{license.plan || "—"}</dd>
								<dt className="text-muted">Expires</dt>
								<dd className={`m-0 ${value.status === "expired" ? "text-warn" : ""}`}>{license.expires || "never"}</dd>
							</dl>
						) : null}
						{value.status === "invalid" ? (
							<p className="m-0 text-xs text-danger">The saved license file is not valid. Add your license again, or remove it.</p>
						) : null}
						{value.status === "unconfigured" ? (
							<p className="m-0 text-xs text-muted">This copy of docker-env has no license key set up yet, so it can not check licenses.</p>
						) : null}
						<p className="m-0 text-xs text-muted">
							PRO plugin:{" "}
							{!value.plugin?.installed
								? "not installed"
								: value.plugin.compatible
									? `${value.plugin.name} ${value.plugin.version}`.trim()
									: `${value.plugin.version} does not fit this docker-env. Update both.`}
						</p>
					</>
				)}
			</div>

			{value.status !== "unconfigured" && !value.loading ? (
				<form
					className="grid gap-2 px-4 py-4"
					onSubmit={(event) => {
						event.preventDefault();
						save(text);
					}}
				>
					<label htmlFor="license-text" className="text-sm font-semibold">
						{value.status === "active" ? "Replace the license" : "Add a license"}
					</label>
					<textarea
						id="license-text"
						rows={4}
						spellCheck={false}
						value={text}
						onChange={(event) => setText(event.target.value)}
						placeholder={'Paste the license file\'s contents: { "payload": "…", "signature": "…" }'}
						className="min-w-0 rounded-lg border border-line bg-raised px-3 py-2 font-mono text-xs outline-none focus:border-accent/50"
					/>
					<div className="flex flex-wrap items-center gap-2">
						<button
							type="submit"
							disabled={!text.trim() || !!busy}
							className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-semibold text-ink hover:brightness-110 disabled:pointer-events-none disabled:opacity-40"
						>
							{busy === "save" ? <Spinner className="h-3.5 w-3.5" /> : null}
							Save
						</button>
						<button
							type="button"
							onClick={() => fileInput.current?.click()}
							disabled={!!busy}
							className="inline-flex h-8 items-center rounded-lg border border-line px-3 text-[12px] font-semibold hover:bg-fg/[0.06] disabled:pointer-events-none disabled:opacity-40"
						>
							Choose file…
						</button>
						<input ref={fileInput} type="file" accept=".json,application/json" className="hidden" onChange={pickFile} />
						{saved ? (
							<button
								type="button"
								onClick={remove}
								disabled={!!busy}
								className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-danger/50 px-3 text-[12px] font-semibold text-danger hover:bg-danger/10 disabled:pointer-events-none disabled:opacity-40"
							>
								{busy === "remove" ? <Spinner className="h-3.5 w-3.5" /> : null}
								Remove
							</button>
						) : null}
					</div>
					{error ? <p className="m-0 text-xs text-danger">{error}</p> : null}
					{note && !error ? <p className="m-0 text-xs text-ok">{note}</p> : null}
				</form>
			) : null}

			<p className="m-0 border-t border-line px-4 py-2.5 text-[11px] text-muted">
				Saved in <span className="font-mono">.env-core/data/license.json</span>, readable by you only. The terminal&apos;s System → License uses the same file.
			</p>
			{confirmDialog}
		</section>
	);
}

// In place of a PRO section's page when there is no active license.
export function ProLocked() {
	const value = useLicense();
	return (
		<section className="rounded-2xl border border-dashed border-line bg-panel/60 px-6 py-10 text-center">
			{value.loading ? (
				<p className="m-0 flex items-center justify-center gap-2 text-sm text-muted">
					<Spinner className="h-4 w-4" /> Loading…
				</p>
			) : (
				<>
					<p className="m-0 text-sm font-semibold">{value.status === "expired" ? "Your PRO license has expired" : "This is a PRO feature"}</p>
					<p className="m-0 mt-1 text-xs text-muted">
						Add a license in{" "}
						<Link href="/settings/license" className="text-accent underline underline-offset-2 hover:opacity-90">
							Settings → License
						</Link>
						.
					</p>
				</>
			)}
		</section>
	);
}
