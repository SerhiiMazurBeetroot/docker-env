// Usage statistics state, shared with sh/core/telemetry.sh through data/telemetry.json.
// The shell side sends the reports; this file only reads the state and turns them on or off.
import fs from "fs";
import path from "path";

function envDir() {
	return process.env.ENV_DIR || process.env.DOCKER_ENV_DIR || path.resolve(process.cwd(), "../..");
}

export function telemetryFile() {
	return process.env.TELEMETRY_FILE || path.join(/*turbopackIgnore: true*/ envDir(), ".env-core", "data", "telemetry.json");
}

function readState() {
	try {
		const data = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ telemetryFile(), "utf8"));
		return data && typeof data === "object" && !Array.isArray(data) ? data : {};
	} catch {
		return {};
	}
}

// The report address set in telemetry.sh. Empty means this copy sends nothing.
export function telemetryEndpoint() {
	if (process.env.DOCKER_ENV_TELEMETRY_URL) return process.env.DOCKER_ENV_TELEMETRY_URL;
	try {
		const script = fs.readFileSync(path.join(/*turbopackIgnore: true*/ envDir(), ".env-core", "sh", "core", "telemetry.sh"), "utf8");
		const match = script.match(/^TELEMETRY_ENDPOINT_DEFAULT="([^"]*)"/m);
		return match ? match[1] : "";
	} catch {
		return "";
	}
}

export function telemetryView() {
	const state = readState();
	const enabled = state.enabled !== false;
	const endpoint = telemetryEndpoint();
	return {
		enabled,
		sending: enabled && Boolean(endpoint),
		configured: Boolean(endpoint),
		lastSent: { cli: state.sent?.cli || "", webui: state.sent?.webui || "" },
		lastReport: state.lastReport && typeof state.lastReport === "object" ? state.lastReport : null,
	};
}

export function setTelemetryEnabled(enabled) {
	const file = telemetryFile();
	const state = { ...readState(), enabled: Boolean(enabled) };
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.tmp.${process.pid}`;
	fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
	fs.renameSync(tmp, file);
	return telemetryView();
}
