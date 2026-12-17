"use client";

import { useState } from "react";
import { Spinner } from "../ui/Icons";

// WordPress and Bedrock: signs the first administrator straight in (a one-time link, see lib/wpLogin.js).
// The tab opens on the click itself, or the browser would block it after the request;
// when the link can not be made, it shows the normal wp-admin login instead.
export default function AdminLoginButton({ domain, fallback, disabled, iconOnly = false }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	async function open() {
		const tab = window.open("about:blank", "_blank");
		if (tab) tab.opener = null;
		setBusy(true);
		setError("");
		let url = fallback;
		try {
			const response = await fetch(`/api/projects/${encodeURIComponent(domain)}/wp-login`, { method: "POST" });
			const body = await response.json().catch(() => ({}));
			if (body?.ok && body.url) url = body.url;
			else setError(body?.error || "Could not sign in: the login page opened instead.");
		} catch {
			setError("Could not sign in: the login page opened instead.");
		}
		setBusy(false);
		if (tab) tab.location.href = url;
		else window.open(url, "_blank", "noopener");
	}

	return (
		<span className="relative inline-flex">
			<button
				type="button"
				onClick={open}
				disabled={disabled || busy}
				title={disabled ? "Start the site to open it" : error || "Admin: opens wp-admin, already signed in"}
				aria-label={iconOnly ? "Admin: opens wp-admin, already signed in" : undefined}
				className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line text-[12px] font-semibold text-fg transition hover:border-accent/50 hover:text-accent disabled:pointer-events-none disabled:opacity-40 ${
					iconOnly ? "w-8" : "px-2.5"
				}`}
			>
				{busy ? <Spinner className="h-3.5 w-3.5" /> : <IconAdmin className="h-3.5 w-3.5" />}
				{iconOnly ? null : "Admin"}
			</button>
			{error ? (
				<span role="status" className="absolute right-0 top-[calc(100%+0.35rem)] z-20 w-60 rounded-lg border border-warn/40 bg-panel px-2.5 py-1.5 text-[11px] text-warn shadow-card">
					{error}
				</span>
			) : null}
		</span>
	);
}


// A key: wp-admin.
function IconAdmin({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
			<circle cx="8" cy="15" r="4" />
			<path d="M10.8 12.2 20 3M16 7l2.5 2.5M18.5 4.5 21 7" />
		</svg>
	);
}
