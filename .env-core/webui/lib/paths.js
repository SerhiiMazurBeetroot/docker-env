// Where docker-env lives, for the Web UI's server code. ENV_DIR is set when the Web UI
// runs in its container; DOCKER_ENV_DIR is the shell's name for it; otherwise the Web UI
// runs from .env-core/webui, two folders down.
// The turbopackIgnore comments keep Turbopack from tracing (and bundling) the whole folder.
import path from "path";

export function envDir() {
	return process.env.ENV_DIR || process.env.DOCKER_ENV_DIR || path.resolve(process.cwd(), "../..");
}

// .env-core/data: settings, instances.json, snapshots, exports, last-used times …
export function dataDir() {
	return path.join(/*turbopackIgnore: true*/ envDir(), ".env-core", "data");
}
