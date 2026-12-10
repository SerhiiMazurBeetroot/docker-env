"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconExternal, Spinner } from "../ui/Icons";
import { useConfirm } from "../ui/Dialog";

// Where to make a token, and what it needs to push and pull.
const PROVIDERS = [
	{
		id: "github",
		label: "GitHub",
		placeholder: "github_pat_… or ghp_…",
		create: "https://github.com/settings/personal-access-tokens/new",
		needs: "A fine-grained token with Contents: Read and write on the repositories, or a classic one with repo.",
	},
	{
		id: "gitlab",
		label: "GitLab",
		placeholder: "glpat-…",
		create: "https://gitlab.com/-/user_settings/personal_access_tokens",
		needs: "A personal access token with read_repository and write_repository.",
	},
];

/*
 * Settings → Git access: the GitHub and GitLab tokens the site page's Git tab pushes and
 * pulls with (also over SSH remotes, as HTTPS). A token is checked with the provider, then
 * saved in settings.log, where the terminal's Git menu keeps it too. It is never shown
 * again: only whether one is saved and its last four characters.
 */
export default function GitAccessCard() {
	const [access, setAccess] = useState(null);
	const [error, setError] = useState("");

	useEffect(() => {
		let cancelled = false;
		fetch("/api/settings/git", { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (cancelled) return;
				if (!body?.ok) throw new Error(body?.error);
				setAccess(body.access);
			})
			.catch(() => {
				if (!cancelled) setError("Could not read the saved tokens");
			});
		return () => {
			cancelled = true;
		};
	}, []);

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3">
				<p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted">Git access</p>
				<p className="m-0 mt-0.5 text-xs text-muted">
					Tokens the site page&apos;s{" "}
					<Link href="/docs/web-ui#git" className="text-accent underline underline-offset-2 hover:opacity-90">
						Git tab
					</Link>{" "}
					uses to fetch, pull and push. The Web UI has no SSH keys, so an SSH remote on GitHub or GitLab goes over HTTPS with the token.
				</p>
			</div>
			{error ? <p className="m-0 px-4 py-3 text-sm text-danger">{error}</p> : null}
			{!access && !error ? (
				<p className="m-0 flex items-center gap-2 px-4 py-4 text-sm text-muted">
					<Spinner className="h-4 w-4" /> Loading…
				</p>
			) : null}
			{access
				? PROVIDERS.map((provider, index) => (
						<ProviderRow
							key={provider.id}
							provider={provider}
							state={access[provider.id] || { saved: false }}
							last={index === PROVIDERS.length - 1}
							onAccess={setAccess}
						/>
					))
				: null}
			<p className="m-0 border-t border-line px-4 py-2.5 text-[11px] text-muted">
				Saved in <span className="font-mono">.env-core/data/settings.log</span> (TOKEN_GITHUB, TOKEN_GITLAB), readable by you only. The
				terminal&apos;s Git menu uses the same ones.
			</p>
		</section>
	);
}

function ProviderRow({ provider, state, last, onAccess }) {
	const [token, setToken] = useState("");
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [note, setNote] = useState("");
	const [confirm, confirmDialog] = useConfirm();

	async function send(method, body) {
		const response = await fetch("/api/settings/git", {
			method,
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
		const data = await response.json().catch(() => ({}));
		if (!response.ok || !data?.ok) throw new Error(data?.error || "Could not save the token");
		onAccess(data.access);
		return data;
	}

	async function save(event) {
		event.preventDefault();
		if (!token.trim() || busy) return;
		setBusy("save");
		setError("");
		setNote("");
		try {
			const data = await send("PUT", { provider: provider.id, token: token.trim() });
			setToken("");
			setNote(data.warning || (data.login ? `Saved. ${provider.label} knows it as ${data.login}.` : "Saved."));
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy("");
		}
	}

	async function remove() {
		const ok = await confirm({
			title: `Remove the ${provider.label} token?`,
			message: [`The Git tab can no longer push to ${provider.label}, or fetch and pull private repositories there.`, "The token itself stays valid on " + provider.label + "."],
			confirmLabel: "Remove token",
			danger: true,
		});
		if (!ok) return;
		setBusy("remove");
		setError("");
		setNote("");
		try {
			await send("DELETE", { provider: provider.id });
			setNote("Removed.");
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy("");
		}
	}

	const inputId = `git-token-${provider.id}`;

	return (
		<div className={`grid gap-2 px-4 py-4 ${last ? "" : "border-b border-line"}`}>
			<div className="flex flex-wrap items-center gap-2 text-sm">
				<span className="font-semibold">{provider.label}</span>
				<span
					className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${state.saved ? "bg-ok/10 text-ok" : "bg-fg/[0.06] text-muted"}`}
				>
					{state.saved ? "token saved" : "no token"}
				</span>
				{state.saved && state.ending ? <span className="font-mono text-[11px] text-muted">ends in {state.ending}</span> : null}
				<a
					href={provider.create}
					target="_blank"
					rel="noreferrer"
					className="ml-auto inline-flex items-center gap-1 text-xs text-accent no-underline hover:underline"
				>
					Make a token <IconExternal />
				</a>
			</div>
			<p className="m-0 text-xs text-muted">{provider.needs}</p>
			<form className="flex flex-wrap items-center gap-2" onSubmit={save}>
				<label htmlFor={inputId} className="sr-only">
					{provider.label} token
				</label>
				<input
					id={inputId}
					type="password"
					autoComplete="off"
					spellCheck={false}
					value={token}
					onChange={(event) => setToken(event.target.value)}
					placeholder={state.saved ? "Paste a new token to replace it" : provider.placeholder}
					className="h-8 min-w-0 flex-[1_1_16rem] rounded-lg border border-line bg-raised px-3 font-mono text-sm outline-none focus:border-accent/50"
				/>
				<button
					type="submit"
					disabled={!token.trim() || !!busy}
					className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-semibold text-ink hover:brightness-110 disabled:pointer-events-none disabled:opacity-40"
				>
					{busy === "save" ? <Spinner className="h-3.5 w-3.5" /> : null}
					{state.saved ? "Replace" : "Save"}
				</button>
				{state.saved ? (
					<button
						type="button"
						onClick={remove}
						disabled={!!busy}
						className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-danger/50 px-3 text-[12px] font-semibold text-danger hover:bg-danger/10 disabled:pointer-events-none disabled:opacity-40"
					>
						{busy === "remove" ? <Spinner className="h-3.5 w-3.5" /> : null}
						Remove
					</button>
				) : null}
			</form>
			{busy === "save" ? <p className="m-0 text-xs text-muted">Checking it with {provider.label}…</p> : null}
			{error ? <p className="m-0 text-xs text-danger">{error}</p> : null}
			{note && !error ? <p className="m-0 text-xs text-ok">{note}</p> : null}
			{confirmDialog}
		</div>
	);
}
