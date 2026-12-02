// Containers docker-env does not manage: running next to the sites (on the dockerwp
// network, or started from a folder inside docker-env) but not part of any site in
// instances.json, and not a docker-env system service. They can hold ports and hosts
// without showing anywhere, so the dashboard lists them, grouped by Compose project.
import fs from "fs";
import path from "path";

export const SITE_NETWORK = "dockerwp";
const SYSTEM_PROJECT = "docker-env";
const SYSTEM_CONTAINERS = ["nginx-proxy", "nginx-dozzle", "nginx-webui", "nginx-mkcert"];

function labelMap(labels) {
	if (labels && typeof labels === "object" && !Array.isArray(labels)) return labels;
	const map = {};
	for (const part of String(labels || "").split(",")) {
		const eq = part.indexOf("=");
		if (eq > 0) map[part.slice(0, eq)] = part.slice(eq + 1);
	}
	return map;
}

function containerName(row) {
	return String(row?.Names || row?.Name || "")
		.split(",")[0]
		.replace(/^\//, "")
		.trim();
}

function insideDir(dir, root) {
	return Boolean(dir && root) && (dir === root || dir.startsWith(`${root}/`));
}

// docker-env's own compose folder for a site type: wp-docker for WordPress, docker otherwise.
export function defaultComposeRel(type) {
	return type === "wordpress" || type === "projects" ? "wp-docker" : "docker";
}

// dev.blog.local -> blog. The name docker-env would have given the site.
export function domainFromFolder(folder) {
	const match = String(folder || "").match(/^dev\.(.+)\.local$/);
	return match ? match[1] : String(folder || "");
}

// Where a group was started, when that is a site folder: <ENV_DIR>/<type>/<folder>/<compose dir>.
export function siteFolderFor(dir, envDir, types, composeRel = () => "") {
	if (!insideDir(dir, envDir) || dir === envDir) return null;
	const parts = path.relative(envDir, dir).split(path.sep);
	if (parts.length < 2) return null;
	const [type, folder, ...rest] = parts;
	if (!types.has(type)) return null;
	const rel = composeRel(type) || defaultComposeRel(type);
	// "." means the compose file sits in the site folder itself.
	if (rest.join("/") !== (rel === "." ? "" : rel)) return null;
	return { type, folder, domainFull: folder, domain: domainFromFolder(folder) };
}

// Groups of unmanaged containers, running groups first.
//   psRows   `docker ps -a --format '{{json .}}'` rows
//   sites    instances.json rows ({ domain, domainFull })
//   options  { envDir, types: Set of site types, composeRel(type), siteLooksReal(site) }
export function unmanagedGroups(psRows, sites, options = {}) {
	const { envDir = "", types = new Set(), composeRel, siteLooksReal = () => true, webuiContainer } = options;
	const domains = (sites || []).map((site) => site.domain).filter(Boolean);
	const system = new Set([...SYSTEM_CONTAINERS, webuiContainer].filter(Boolean));
	const groups = new Map();

	for (const row of psRows || []) {
		const name = containerName(row);
		if (!name || system.has(name)) continue;
		if (domains.some((domain) => name === domain || name.startsWith(`${domain}-`))) continue;

		const labels = labelMap(row.Labels);
		const project = labels["com.docker.compose.project"] || "";
		if (project === SYSTEM_PROJECT) continue;
		const dir = labels["com.docker.compose.project.working_dir"] || "";
		const networks = String(row.Networks || "")
			.split(",")
			.map((item) => item.trim());
		if (!networks.includes(SITE_NETWORK) && !insideDir(dir, envDir)) continue;

		const id = project || name;
		if (!groups.has(id)) {
			groups.set(id, {
				id,
				project,
				dir,
				relDir: insideDir(dir, envDir) && dir !== envDir ? path.relative(envDir, dir) : "",
				containers: [],
			});
		}
		const state = String(row.State || "").toLowerCase();
		groups.get(id).containers.push({
			name,
			image: String(row.Image || ""),
			state: state || "unknown",
			status: String(row.Status || ""),
			ports: String(row.Ports || ""),
			running: state === "running",
		});
	}

	const known = new Set((sites || []).flatMap((site) => [site.domain, site.domainFull]).filter(Boolean));
	return [...groups.values()]
		.map((group) => {
			group.containers.sort((a, b) => a.name.localeCompare(b.name));
			const running = group.containers.some((item) => item.running);
			const folder = siteFolderFor(group.dir, envDir, types, composeRel);
			let site = null;
			if (folder) {
				// Adding it is only useful when the dashboard will then find its containers,
				// which it does by the <domain>- name prefix.
				const named = group.containers.every((item) => item.name === folder.domain || item.name.startsWith(`${folder.domain}-`));
				const taken = known.has(folder.domain) || known.has(folder.domainFull);
				const real = siteLooksReal(folder);
				site = {
					...folder,
					canAdd: named && !taken && real,
					reason: taken
						? "A site with this name is already in your list."
						: !real
							? "The folder has no docker-env settings file (.env)."
							: !named
								? `Its containers are not named ${folder.domain}-…, so the dashboard could not show them.`
								: "",
				};
			}
			return { ...group, running, site };
		})
		.sort((a, b) => Number(b.running) - Number(a.running) || a.id.localeCompare(b.id));
}

// A folder looks like a docker-env site when its compose folder has an .env next to the compose file.
export function siteFolderHasEnv(envDir, site, composeRel = () => "") {
	const dir = path.join(/*turbopackIgnore: true*/ envDir, site.type, site.folder, composeRel(site.type) || defaultComposeRel(site.type));
	return fs.existsSync(path.join(dir, ".env")) && fs.existsSync(path.join(dir, "docker-compose.yml"));
}

// A group id as the page sends it back: a Compose project or container name.
export function cleanGroupId(value) {
	const text = String(value ?? "");
	return /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(text) ? text : "";
}

