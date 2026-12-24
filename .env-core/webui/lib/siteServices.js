import fs from "fs";
import path from "path";
import { dataDir } from "./paths.js";

// The site's extra services (Memcached, Meilisearch, MinIO, Adminer), read from disk:
// data/services/<domain>.compose.yml, written as JSON by sh/project/tools/services/services.sh.

// The file when the site has any, else "".
export function servicesComposeFile(domain) {
	if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(String(domain || ""))) return "";
	const file = path.join(/*turbopackIgnore: true*/ dataDir(), "services", `${domain}.compose.yml`);
	return fs.existsSync(file) ? file : "";
}

// { names: Compose service names, links: [{ key, host, url }] of the ones with a page }.
export function savedServices(domain) {
	const none = { names: [], links: [] };
	const file = servicesComposeFile(domain);
	if (!file) return none;
	try {
		const data = JSON.parse(fs.readFileSync(file, "utf8"));
		return {
			names: Object.keys(data?.services || {}),
			links: Object.values(data?.["x-docker-env"] || {}).filter((item) => item?.key && item.host && item.url),
		};
	} catch {
		return none;
	}
}
