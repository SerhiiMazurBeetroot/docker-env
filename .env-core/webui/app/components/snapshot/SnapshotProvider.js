"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

const RECONNECT_MS = 3000;
// Stats arrive every ~10 s, so 30 samples cover the last five minutes.
const HISTORY_SAMPLES = 30;

function pushSample(list, value) {
	const next = list ? list.concat(value) : [value];
	return next.length > HISTORY_SAMPLES ? next.slice(next.length - HISTORY_SAMPLES) : next;
}

function nextHistory(current, stats) {
	const sites = { ...(current.sites || {}) };
	let cpu = 0;
	let mem = 0;
	for (const [domain, item] of Object.entries(stats)) {
		const cpuValue = Number(item.cpuValue) || 0;
		const memValue = Number(item.memValue) || 0;
		cpu += cpuValue;
		mem += memValue;
		const prev = sites[domain] || { cpu: [], mem: [] };
		sites[domain] = { cpu: pushSample(prev.cpu, cpuValue), mem: pushSample(prev.mem, memValue) };
	}
	// Sites that stopped get a zero sample so their chart drops instead of freezing.
	for (const domain of Object.keys(sites)) {
		if (!stats[domain]) {
			sites[domain] = { cpu: pushSample(sites[domain].cpu, 0), mem: pushSample(sites[domain].mem, 0) };
		}
	}
	return {
		sites,
		cpu: pushSample(current.cpu, cpu),
		mem: pushSample(current.mem, mem),
	};
}

let memory = {
	projects: null,
	system: [],
	unmanaged: [],
	error: "",
	resources: {},
	systemResources: {},
	setup: null,
	features: {},
	history: { sites: {}, cpu: [], mem: [] },
};

const SnapshotContext = createContext(memory);

function nextSnapshot(current, data) {
	const incomingProjects = data.projects || [];
	const incomingSystem = Array.isArray(data.system) ? data.system : [];
	let projects = incomingProjects;
	let system = incomingSystem;

	if (data.partial && Array.isArray(current.projects) && current.projects.some((item) => item.services?.length)) {
		const lite = new Map(incomingProjects.map((item) => [item.domain, item]));
		projects = current.projects.map((item) => {
			const hit = lite.get(item.domain);
			return hit
				? {
						...item,
						running: hit.running,
						status: hit.status,
						hosts: hit.hosts || item.hosts,
						urls: hit.urls?.length ? hit.urls : item.urls,
						guide: hit.guide || item.guide || "",
						notice: hit.notice !== undefined ? hit.notice : item.notice,
						installFailed: hit.installFailed !== undefined ? hit.installFailed : item.installFailed,
						lastUsed: hit.lastUsed || item.lastUsed,
					}
				: item;
		});
	}

	if (data.partial && Array.isArray(current.system) && current.system.length) {
		const running = new Map(incomingSystem.map((item) => [item.id, item.running]));
		system = current.system.map((item) => (running.has(item.id) ? { ...item, running: running.get(item.id) } : item));
	}

	return {
		projects,
		system,
		// The lite list does not look at other containers: keep the last full answer.
		unmanaged: Array.isArray(data.unmanaged) ? data.unmanaged : current.unmanaged || [],
		error: "",
		resources: current.resources || {},
		systemResources: current.systemResources || {},
		history: current.history,
		setup: nextSetup(current.setup, data),
		features: data.features || current.features || {},
	};
}

// The lite list leaves out the checks that need every container (ports, not managed,
// crashes): keep those from the last full answer.
function nextSetup(current, data) {
	if (!data.setup) return current || null;
	if (!data.partial || !current?.items) return data.setup;
	const ids = new Set(data.setup.items.map((item) => item.id));
	return { ...data.setup, items: [...data.setup.items, ...current.items.filter((item) => !ids.has(item.id))] };
}

export function SnapshotProvider({ children }) {
	const [snapshot, setSnapshot] = useState(memory);
	const hasSnapshot = useRef(memory.projects != null);

	useEffect(() => {
		memory = snapshot;
	}, [snapshot]);

	const applySnapshot = useCallback((data) => {
		if (!data?.ok) {
			if (!hasSnapshot.current) {
				setSnapshot((current) => ({ ...current, error: data?.error || "Failed to load projects" }));
			}
			return;
		}
		hasSnapshot.current = true;
		setSnapshot((current) => nextSnapshot(current, data));
	}, []);

	// The provider lives in the root layout, so it stays mounted across client-side
	// navigation. Skip the stream on /login (it would only get a 401), and reopen it
	// once the user leaves that page after signing in.
	const pathname = usePathname();
	const onLogin = pathname === "/login" || pathname?.startsWith("/login/");

	useEffect(() => {
		if (onLogin) {
			return undefined;
		}
		let source = null;
		let retryTimer = null;
		let stopped = false;
		const onSnapshot = (event) => {
			try {
				applySnapshot(JSON.parse(event.data));
			} catch (err) {
				setSnapshot((current) => ({ ...current, error: err.message }));
			}
		};
		const onStats = (event) => {
			try {
				const payload = JSON.parse(event.data);
				if (payload?.ok && payload.stats) {
					setSnapshot((current) => ({
						...current,
						resources: payload.stats,
						systemResources: payload.system || {},
						history: nextHistory(current.history || {}, payload.stats),
					}));
				}
			} catch (err) {
				// ignore a bad stats chunk
			}
		};
		// EventSource retries network drops by itself, but an HTTP error (401, 5xx)
		// closes it for good. Reopen it after a short delay so the dashboard recovers
		// when the session or the dev server comes back.
		const onError = () => {
			if (stopped || !source || source.readyState !== EventSource.CLOSED) {
				return;
			}
			clearTimeout(retryTimer);
			retryTimer = setTimeout(connect, RECONNECT_MS);
		};
		function connect() {
			if (stopped) {
				return;
			}
			if (source) {
				source.close();
			}
			source = new EventSource("/api/events/stream");
			source.addEventListener("snapshot", onSnapshot);
			source.addEventListener("stats", onStats);
			source.addEventListener("error", onError);
		}
		connect();
		return () => {
			stopped = true;
			clearTimeout(retryTimer);
			if (source) {
				source.removeEventListener("snapshot", onSnapshot);
				source.removeEventListener("stats", onStats);
				source.removeEventListener("error", onError);
				source.close();
			}
		};
	}, [applySnapshot, onLogin]);

	const value = useMemo(() => {
		const resources = snapshot.resources || {};
		const projects = snapshot.projects?.map((item) => ({
			...item,
			resources: resources[item.domain] || item.resources,
		}));
		return {
			projects,
			system: snapshot.system,
			systemResources: snapshot.systemResources || {},
			unmanaged: snapshot.unmanaged || [],
			error: snapshot.error,
			setup: snapshot.setup || null,
			features: snapshot.features || {},
			history: snapshot.history || { sites: {}, cpu: [], mem: [] },
		};
	}, [snapshot]);

	return <SnapshotContext.Provider value={value}>{children}</SnapshotContext.Provider>;
}

export function useSnapshot() {
	return useContext(SnapshotContext);
}
