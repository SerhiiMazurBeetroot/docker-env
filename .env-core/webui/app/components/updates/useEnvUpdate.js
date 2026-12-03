"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

// The docker-env update status, shared by the release notice and Settings → Updates.
// Loaded once per page load (the server checks GitHub at most once a day), kept in
// module state so moving between pages does not ask again.

let state = { data: null, applying: false, loading: false, error: "", loaded: false };
const listeners = new Set();
let inflight = null;

function set(patch) {
	state = { ...state, ...patch };
	for (const listener of listeners) listener();
}

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

const getSnapshot = () => state;
const getServerSnapshot = () => state;

async function request(method) {
	set({ loading: true, error: "" });
	try {
		const response = await fetch("/api/env-update", { method, cache: "no-store" });
		const body = await response.json().catch(() => ({}));
		set({
			data: body?.data ?? state.data,
			applying: Boolean(body?.applying),
			error: response.ok && body?.ok ? "" : body?.error || "Could not check for updates",
			loaded: true,
		});
	} catch {
		set({ error: "Could not check for updates", loaded: true });
	} finally {
		set({ loading: false });
	}
}

export function loadEnvUpdate() {
	if (!inflight) inflight = request("GET");
	return inflight;
}

export function useEnvUpdate() {
	const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

	useEffect(() => {
		loadEnvUpdate();
	}, []);

	const check = useCallback(() => request("POST"), []);
	const setData = useCallback((data) => set({ data }), []);

	return { ...snapshot, check, setData };
}
