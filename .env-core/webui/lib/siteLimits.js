import fs from "fs";
import path from "path";
import { dataDir } from "./paths.js";

// The site's saved limits, read from disk: data/limits/<domain>.json, written by
// sh/project/tools/limits/limits.sh. { cpus: "", memory: "" } without limits.
export function savedLimits(domain) {
	const none = { cpus: "", memory: "" };
	if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(String(domain || ""))) return none;
	try {
		const data = JSON.parse(fs.readFileSync(path.join(/*turbopackIgnore: true*/ dataDir(), "limits", `${domain}.json`), "utf8"));
		return { cpus: String(data?.cpus || ""), memory: String(data?.memory || "") };
	} catch {
		return none;
	}
}
