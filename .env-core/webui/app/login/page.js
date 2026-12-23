"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BUTTON_PRIMARY } from "../components/ui/Dialog";
import { safeRedirectPath } from "../lib/redirect";

export default function LoginPage() {
	const router = useRouter();
	const [token, setToken] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit(event) {
		event.preventDefault();
		setBusy(true);
		setError("");
		try {
			const response = await fetch("/api/auth/login", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ token: token.trim() }),
			});
			const body = await response.json();
			if (!response.ok || !body.ok) {
				setError(body.error || "Sign in failed");
				return;
			}
			// Back to the page that sent you here (?from=): only a page of this Web UI.
			const from = new URLSearchParams(window.location.search).get("from");
			router.replace(safeRedirectPath(from, window.location.origin));
		} catch (err) {
			setError(err.message || "Sign in failed");
		} finally {
			setBusy(false);
		}
	}

	return (
		<main className="flex min-h-screen items-center justify-center px-6">
			<div className="w-full max-w-md rounded-2xl border border-line bg-panel/90 p-6 shadow-lg">
				<h1 className="m-0 text-xl font-bold tracking-tight">docker-env Web UI</h1>
				<p className="mt-3 text-sm leading-relaxed text-fg/80">
					In the docker-env CLI, choose{" "}
					<span className="font-medium text-fg">System</span>
					{" → "}
					<span className="font-medium text-fg">Web UI</span>
					{" → "}
					<span className="font-medium text-fg">Sign-in token</span>
					, then paste the printed value below.
				</p>
				<p className="mt-2 text-sm">
					<Link href="/docs/web-ui#sign-in" className="text-accent underline underline-offset-2 hover:opacity-90">
						Open the sign-in guide
					</Link>
				</p>
				<form className="mt-6 space-y-4" onSubmit={submit}>
					<label className="block text-sm font-medium">
						Token
						<input
							type="password"
							autoComplete="off"
							className="mt-1 h-9 w-full rounded-xl border border-line bg-raised px-3 text-sm outline-none focus:border-accent/50"
							value={token}
							onChange={(event) => setToken(event.target.value)}
							placeholder="Paste WEBUI_TOKEN"
						/>
					</label>
					{error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
					<button
						type="submit"
						disabled={busy || !token.trim()}
						className={`${BUTTON_PRIMARY} w-full justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50`}
					>
						{busy ? "Signing in…" : "Sign in"}
					</button>
				</form>
			</div>
		</main>
	);
}
