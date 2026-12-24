import fs from "fs";
import path from "path";
import { catalogTypeIds, composeRelForType, loadProjectCatalog } from "./catalog.js";
import { dockerCapture, parseJsonLines } from "./docker.js";
import { extraHostsForType, hostsStatusFor, hostTokenSet, loadHostsText } from "./hostsFile.js";
import { siteFolderHasEnv, unmanagedGroups } from "./unmanaged.js";
import { shareFor } from "./share.js";
import { crashFor } from "./crashes.js";
import { formatBytes } from "../app/lib/format.js";
import { savedLimits } from "./siteLimits.js";
import { savedServices } from "./siteServices.js";
import { highUse } from "../app/lib/limits.js";
import { xdebugOnInEnv, xdebugSupported } from "../app/lib/xdebug.js";
import { expectedPorts, parseSize, portCheck, publishedHostPorts } from "../app/lib/system.js";

function envDir() {
	return process.env.ENV_DIR || process.env.DOCKER_ENV_DIR || path.resolve(process.cwd(), "../..");
}

function instancesJsonPath() {
	return path.join(envDir(), ".env-core/data/instances.json");
}

function instancesLogPath() {
	return path.join(envDir(), ".env-core/data/instances.log");
}

function instancesFilePath() {
	if (fs.existsSync(instancesJsonPath())) return instancesJsonPath();
	return instancesLogPath();
}

function parseInstances(text) {
	const raw = String(text || "").trim();
	if (raw.startsWith("{")) {
		try {
			const parsed = JSON.parse(raw);
			const sites = Array.isArray(parsed.sites) ? parsed.sites : [];
			return sites
				.map((site) => ({
					domain: site.domain_name || "",
					status: site.status || "",
					domainFull: site.domain_full || "",
					type: site.project_type || "",
					// Saved by docker-env on create, adopt and version change (sh/project/instances).
					dbName: site.db_name || "",
					dbType: site.db_type && site.db_type !== "0" ? site.db_type : "",
					versions: site.versions && typeof site.versions === "object" ? site.versions : null,
					// A create whose install failed: Retry install (sh/project/docker/docker_retry_install.sh).
					installFailed: site.install === "failed",
				}))
				.filter((row) => row.domain && row.domain !== "DOMAIN_NAME");
		} catch (err) {
			return [];
		}
	}
	return parseInstancesLog(raw);
}

export function readInstanceSites() {
	try {
		return parseInstances(fs.readFileSync(instancesFilePath(), "utf8"));
	} catch (err) {
		return [];
	}
}

function parseInstancesLog(text) {
	const rows = [];
	const lines = String(text || "").split(/\r?\n/);

	for (let index = 0; index < lines.length; index += 1) {
		const cols = lines[index].split("|").map((part) => part.trim());
		const domain = cols[2] || "";
		if (!domain || domain === "DOMAIN_NAME") continue;
		if (index === 0 && cols[0] === "PORT") continue;
		rows.push({
			domain,
			status: cols[1] || "",
			domainFull: cols[3] || "",
			type: cols[6] || "",
		});
	}

	return rows;
}

// Version keys from a site's docker .env, for rows saved before instances.json kept them.
const ENV_VERSION_KEYS = ["PHP_VERSION", "WP_VERSION", "NODE_VERSION", "NEXTJS_VERSION", "DIRECTUS_VERSION", "ELASTIC_VERSION", "LARAVEL_VERSION"];

function envVersionsFor(row, catalog) {
	try {
		const root = path.join(/*turbopackIgnore: true*/ envDir(), row.type || "", row.domainFull || row.domain);
		const dir = findComposeDir(root, row.type, composeRelForType(catalog, row.type));
		const values = {};
		for (const line of fs.readFileSync(path.join(dir, ".env"), "utf8").split(/\r?\n/)) {
			const eq = line.indexOf("=");
			const key = eq > 0 ? line.slice(0, eq).trim() : "";
			if (!ENV_VERSION_KEYS.includes(key) || key in values) continue;
			const value = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
			if (value && !value.includes("$")) values[key] = value;
		}
		return values;
	} catch {
		return {};
	}
}

// Xdebug on (site page → Overview): XDEBUG_MODE in the site's docker .env. PHP types only.
function envXdebugFor(row, catalog) {
	if (!xdebugSupported(row.type)) return false;
	try {
		const root = path.join(/*turbopackIgnore: true*/ envDir(), row.type || "", row.domainFull || row.domain);
		const dir = findComposeDir(root, row.type, composeRelForType(catalog, row.type));
		return xdebugOnInEnv(fs.readFileSync(path.join(dir, ".env"), "utf8"));
	} catch {
		return false;
	}
}

export function findComposeDir(root, type, composeRel) {
	const rel = composeRel || (type === "wordpress" || type === "projects" ? "wp-docker" : "docker");
	const candidates = [];

	if (rel === ".") {
		candidates.push(root);
	} else if (rel) {
		candidates.push(path.join(root, rel));
	}

	if (type === "wordpress" || type === "projects") {
		candidates.push(path.join(root, "wp-docker"));
	}
	candidates.push(path.join(root, "docker"), root);

	const seen = new Set();
	for (const dir of candidates) {
		if (!dir || seen.has(dir)) continue;
		seen.add(dir);
		if (fs.existsSync(path.join(dir, "docker-compose.yml"))) return dir;
	}

	return candidates.find(Boolean) || root;
}

export function urlsForProject(type, domainFull, domain = "") {
	if (!domainFull) return [];
	const urls = [{ key: "DOMAIN_FULL", url: `https://${domainFull}` }];
	if (type === "wordpress" || type === "projects") {
		urls.push({ key: "DOMAIN_ADMIN", url: `https://${domainFull}/wp-admin` });
	} else if (type === "bedrock") {
		urls.push({ key: "DOMAIN_ADMIN", url: `https://${domainFull}/wp/wp-admin` });
	} else if (type === "laravel") {
		urls.push({ key: "DOMAIN_ADMIN", url: `https://${domainFull}/login` });
	}
	for (const extra of extraHostsForType(type, domainFull)) {
		urls.push({ key: extra.key, url: `https://${extra.host}` });
	}
	for (const link of savedServices(domain).links) urls.push({ key: link.key, url: link.url });
	return urls;
}

function composeServiceNames(file) {
	if (!file || !fs.existsSync(file)) return [];
	let text = "";
	try {
		text = fs.readFileSync(file, "utf8");
	} catch (err) {
		return [];
	}
	const names = [];
	let inServices = false;
	for (const line of text.split(/\r?\n/)) {
		if (/^services:\s*(#.*)?$/.test(line)) {
			inServices = true;
			continue;
		}
		if (inServices && /^[A-Za-z]/.test(line)) break;
		if (!inServices) continue;
		const match = line.match(/^ {2}([A-Za-z0-9._-]+):\s*(#.*)?$/);
		if (match) names.push(match[1]);
	}
	return names;
}

function labelMap(labels) {
	const map = {};
	if (labels && typeof labels === "object" && !Array.isArray(labels)) return labels;
	for (const part of String(labels || "").split(",")) {
		const eq = part.indexOf("=");
		if (eq < 1) continue;
		map[part.slice(0, eq)] = part.slice(eq + 1);
	}
	return map;
}

function containerName(row) {
	return String(row?.Names || row?.Name || "")
		.split(",")[0]
		.replace(/^\//, "")
		.trim();
}

function healthFromStatus(state, status) {
	const text = `${status || ""}`.toLowerCase();
	if (text.includes("(unhealthy)")) return "unhealthy";
	if (text.includes("health: starting") || text.includes("(starting)")) return "starting";
	if (text.includes("(healthy)")) return "healthy";
	return "";
}

function servicesForProject(row, psRows, catalog) {
	const domain = row.domain;
	const prefix = `${domain}-`;
	const root = path.join(/*turbopackIgnore: true*/ envDir(), row.type || "", row.domainFull || domain);
	const composeDir = findComposeDir(root, row.type, composeRelForType(catalog, row.type));
	const composeFile = path.join(composeDir, "docker-compose.yml");
	const own = composeServiceNames(composeFile);
	const defined = own.length ? [...own, ...savedServices(domain).names] : own;
	const hits = psRows.filter((item) => {
		const name = containerName(item);
		return name === domain || name.startsWith(prefix);
	});
	const byService = new Map();
	for (const item of hits) {
		const labels = labelMap(item.Labels);
		const name = containerName(item);
		const service = labels["com.docker.compose.service"] || (name.startsWith(prefix) ? name.slice(prefix.length) : name);
		const state = String(item.State || "").toLowerCase();
		const status = item.Status || "";
		byService.set(service, {
			service,
			name,
			state: state || "missing",
			status,
			health: healthFromStatus(state, status),
			running: state === "running",
		});
	}
	const names = defined.length ? defined : [...byService.keys()];
	return names.map((service) => {
		return (
			byService.get(service) || {
				service,
				name: `${domain}-${service}`,
				state: "missing",
				status: "",
				health: "",
				running: false,
			}
		);
	});
}

function systemFromPs(psRows) {
	const byName = new Map(psRows.map((item) => [containerName(item), item]));
	const webuiHost =
		process.env.WEBUI_HOST && process.env.WEBUI_HOST !== "0.0.0.0" ? process.env.WEBUI_HOST : "127.0.0.1";
	const webuiUrl = `http://${webuiHost}:${process.env.WEBUI_PORT || "7777"}`;
	const systemActions = ["start", "stop", "restart"];

	function one(id, name, container, urls, actions) {
		const hit = byName.get(container);
		const state = String(hit?.State || "").toLowerCase();
		const running = state === "running";
		return {
			id,
			name,
			container,
			running,
			state: hit ? state || "missing" : "missing",
			health: healthFromStatus(state, hit?.Status || ""),
			status: hit?.Status || "",
			ports: running ? publishedHostPorts(hit?.Ports) : [],
			urls,
			actions,
		};
	}

	return [
		one("nginx", "Nginx", "nginx-proxy", [], [...systemActions, "rebuild", "clear-logs"]),
		one("dozzle", "Dozzle", "nginx-dozzle", [{ key: "UI", url: "http://127.0.0.1:7007" }], systemActions),
		one("webui", "Web UI", process.env.WEBUI_CONTAINER || "nginx-webui", [{ key: "UI", url: webuiUrl }], []),
	];
}

// Who holds the ports docker-env needs (see portCheck in app/lib/system.js).
function portsFromPs(psRows) {
	const running = psRows
		.filter((item) => String(item.State || "").toLowerCase() === "running")
		.map((item) => ({ name: containerName(item), ports: item.Ports || "" }));
	const expected = expectedPorts({
		webuiContainer: process.env.WEBUI_CONTAINER || "nginx-webui",
		webuiPort: process.env.WEBUI_PORT || 7777,
	});
	return portCheck(running, expected);
}

// Containers next to the sites that no site or system service owns (see unmanaged.js).
function unmanagedFromPs(psRows, rows, catalog) {
	const composeRel = (type) => composeRelForType(catalog, type);
	return unmanagedGroups(psRows, rows, {
		envDir: envDir(),
		types: catalogTypeIds(catalog),
		composeRel,
		siteLooksReal: (site) => siteFolderHasEnv(envDir(), site, composeRel),
		webuiContainer: process.env.WEBUI_CONTAINER || "nginx-webui",
	});
}

// Fresh unmanaged groups, for the Stop and Add actions to check what they act on.
export async function listUnmanaged() {
	const [captured, catalog] = await Promise.all([
		dockerCapture(["ps", "-a", "--format", "{{json .}}"], 8000),
		loadProjectCatalog().catch(() => null),
	]);
	if (captured.code !== 0 && !captured.stdout) return null;
	return unmanagedFromPs(parseJsonLines(captured.stdout), readInstanceSites(), catalog);
}

export async function listProjectsFast() {
	const [captured, hosts, catalog] = await Promise.all([
		dockerCapture(["ps", "-a", "--format", "{{json .}}"], 8000),
		loadHostsText(),
		loadProjectCatalog().catch(() => null),
	]);
	const psRows = parseJsonLines(captured.stdout);
	const tokens = hostTokenSet(hosts.text);
	const rows = readInstanceSites();

	const projects = rows.map((row) => {
		const services = servicesForProject(row, psRows, catalog);
		const versions = row.versions && Object.keys(row.versions).length ? row.versions : envVersionsFor(row, catalog);
		const urls = urlsForProject(row.type, row.domainFull, row.domain);
		const url = row.domainFull ? `https://${row.domainFull}` : "";
		return {
			domain: row.domain,
			status: row.status,
			type: row.type,
			domainFull: row.domainFull,
			versions,
			running: services.some((item) => item.running) || (!services.length && psRows.some((item) => {
				const name = containerName(item);
				return (name === row.domain || name.startsWith(`${row.domain}-`)) && String(item.State || "").toLowerCase() === "running";
			})),
			url,
			urls,
			services,
			hosts: hostsStatusFor(row.type, row.domainFull, tokens, hosts.ok, row.domain),
			share: shareFor(row.domain, psRows),
			xdebug: envXdebugFor(row, catalog),
			crash: crashFor(row.domain, services),
			installFailed: Boolean(row.installFailed),
			partial: false,
		};
	});

	return {
		status: 200,
		body: {
			ok: true,
			partial: false,
			projects,
			system: systemFromPs(psRows),
			ports: portsFromPs(psRows),
			unmanaged: unmanagedFromPs(psRows, rows, catalog),
		},
	};
}

// CPU and memory of each running site, and of docker-env's own containers (`system`,
// by container name, for the System page).
export async function sampleProjectStats(projects, systemContainers = []) {
	const running = (projects || []).filter((item) => item.running);
	if (!running.length && !systemContainers.length) return { ok: true, stats: {}, system: {} };

	const captured = await dockerCapture(["stats", "--no-stream", "--format", "{{json .}}"], 5000);
	const rows = parseJsonLines(captured.stdout);
	const stats = {};
	const system = {};
	for (const row of rows) {
		const name = containerName(row);
		if (!systemContainers.includes(name)) continue;
		const cpu = parseFloat(String(row.CPUPerc || row.CPU || "0").replace("%", "")) || 0;
		const mem = parseSize(String(row.MemUsage || "").split("/")[0]);
		system[name] = { cpu: `${cpu.toFixed(cpu >= 10 ? 0 : 1)}%`, mem: formatBytes(mem) };
	}

	for (const project of running) {
		const prefix = `${project.domain}-`;
		let cpu = 0;
		let mem = 0;
		let limit = 0;
		let containerPerc = 0;
		const services = [];
		for (const row of rows) {
			const name = containerName(row);
			if (name !== project.domain && !name.startsWith(prefix)) continue;
			const cpuPerc = parseFloat(String(row.CPUPerc || row.CPU || "0").replace("%", "")) || 0;
			const usage = String(row.MemUsage || "");
			const [used, max] = usage.split("/").map((part) => part.trim());
			cpu += cpuPerc;
			mem += parseSize(used);
			limit += parseSize(max);
			if (parseSize(max) > 0) containerPerc = Math.max(containerPerc, (parseSize(used) / parseSize(max)) * 100);
			services.push({
				name,
				cpu: cpuPerc,
				mem: parseSize(used),
			});
		}
		if (!services.length) continue;
		const memPerc = limit > 0 ? (mem / limit) * 100 : 0;
		stats[project.domain] = {
			cpu: `${cpu.toFixed(cpu >= 10 ? 0 : 1)}%`,
			cpuValue: cpu,
			mem: formatBytes(mem),
			memValue: mem,
			memPerc: memPerc ? `${memPerc.toFixed(0)}%` : "",
			high: highUse({ cpu, mem, memPerc, containerPerc, limited: !!savedLimits(project.domain).memory }),
		};
	}

	return { ok: true, stats, system };
}
