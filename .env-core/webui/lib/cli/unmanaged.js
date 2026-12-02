// Stop and Add for containers docker-env does not manage (see ../unmanaged.js).
// Both look the group up again first, so they only act on what is unmanaged right now.
import { spawn } from "child_process";
import { listUnmanaged } from "../listSnapshot.js";
import { cleanGroupId } from "../unmanaged.js";
import { markSnapshotDirty } from "./cache.js";
import { runCli } from "./run.js";

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

function plain(text) {
	return String(text || "").replace(ANSI, "").trim();
}

// The last [ERROR] line of CLI output, without colour codes.
function errorLine(text) {
	const lines = plain(text)
		.split("\n")
		.map((line) => line.replace(/^\W*\[ERROR\]\s*/, "").trim())
		.filter(Boolean);
	const marked = plain(text)
		.split("\n")
		.filter((line) => line.includes("[ERROR]"))
		.map((line) => line.replace(/^.*\[ERROR\]\s*/, "").trim());
	return marked.pop() || lines.pop() || "";
}

function dockerRun(args, timeoutMs) {
	return new Promise((resolve) => {
		const child = spawn("docker", args, { env: process.env, stdio: ["ignore", "pipe", "pipe"] });
		let out = "";
		const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
		child.stdout.on("data", (chunk) => {
			out += chunk.toString();
		});
		child.stderr.on("data", (chunk) => {
			out += chunk.toString();
		});
		child.on("error", (error) => {
			clearTimeout(timer);
			resolve({ code: 1, out: error.message });
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			resolve({ code: code == null ? 1 : code, out });
		});
	});
}

async function findGroup(value) {
	const id = cleanGroupId(value);
	if (!id) return { error: "Unknown container group", status: 400 };
	const groups = await listUnmanaged();
	if (!groups) return { error: "Could not list containers. Is Docker running?", status: 502 };
	const group = groups.find((item) => item.id === id);
	if (!group) return { error: "These containers are not in the list any more. Refresh the page.", status: 404 };
	return { group };
}

export async function stopUnmanaged(value) {
	const { group, error, status } = await findGroup(value);
	if (error) return { status, body: { ok: false, error } };

	const names = group.containers.filter((item) => item.running).map((item) => item.name);
	if (!names.length) return { status: 200, body: { ok: true, stopped: [] } };

	const result = await dockerRun(["stop", ...names], 120000);
	markSnapshotDirty();
	if (result.code !== 0) {
		return { status: 502, body: { ok: false, error: plain(result.out) || "docker stop failed" } };
	}
	return { status: 200, body: { ok: true, stopped: names } };
}

export async function addUnmanaged(value) {
	const { group, error, status } = await findGroup(value);
	if (error) return { status, body: { ok: false, error } };
	if (!group.site?.canAdd) {
		return { status: 409, body: { ok: false, error: group.site?.reason || "These containers are not a docker-env site folder." } };
	}

	const result = await runCli(["adopt", group.site.type, group.site.folder], { timeoutMs: 60000 });
	markSnapshotDirty();
	if (result.code !== 0) {
		return {
			status: 422,
			body: { ok: false, error: errorLine(`${result.stdout}\n${result.stderr}`) || "Could not add the site" },
		};
	}
	return { status: 200, body: { ok: true, domain: group.site.domain } };
}
