// What the server is running right now, and how the last few tasks ended, per site.
// A page that reloads mid-task asks for this to pick its task up again: while it runs,
// it gets the output so far; once it ends, the result. Memory only: a server restart
// forgets it, and the page then shows the task as interrupted.
// Kept on globalThis so every route bundle sees the same store, also in `next dev`.

export const TASK_LOG_MAX = 200000;
export const FINISHED_PER_DOMAIN = 10;

function store() {
	if (!globalThis.__dockerEnvTasks) {
		globalThis.__dockerEnvTasks = { running: new Map(), finished: new Map() };
	}
	return globalThis.__dockerEnvTasks;
}

// For tests.
export function resetTasks() {
	globalThis.__dockerEnvTasks = { running: new Map(), finished: new Map() };
}

// A client task id: digits only (the page uses Date.now()). Anything else is dropped.
export function cleanTaskId(value) {
	const text = String(value ?? "");
	return /^\d{1,16}$/.test(text) ? text : "";
}

function clipLog(text) {
	return text.length > TASK_LOG_MAX ? text.slice(-TASK_LOG_MAX) : text;
}

export function taskStarted(key, meta = {}) {
	store().running.set(key, {
		taskId: cleanTaskId(meta.taskId),
		domain: meta.domain || "",
		action: meta.action || "",
		target: meta.target || "",
		state: "running",
		started: meta.started || Date.now(),
		log: "",
	});
}

export function taskOutput(key, text) {
	const task = store().running.get(key);
	if (task && text) task.log = clipLog(task.log + text);
}

export function taskFinished(key, { ok = false, log, error = "" } = {}) {
	const { running, finished } = store();
	const task = running.get(key);
	if (!task) return;
	running.delete(key);
	const done = {
		...task,
		state: ok ? "ok" : "failed",
		ended: Date.now(),
		error: ok ? "" : error,
		log: clipLog(log != null ? String(log) : task.log),
	};
	if (!done.domain) return;
	const list = finished.get(done.domain) || [];
	finished.set(done.domain, [done, ...list].slice(0, FINISHED_PER_DOMAIN));
}

// A running task that ended with nothing worth listing (a scheduled backup that found
// the database unchanged): it leaves the running list and is not kept as finished.
export function taskDropped(key) {
	store().running.delete(key);
}

// Running and recently finished tasks of one site, newest first.
export function domainTasks(domain) {
	const { running, finished } = store();
	const live = [...running.values()].filter((task) => task.domain === domain);
	return [...live.map((task) => ({ ...task })), ...(finished.get(domain) || [])];
}
