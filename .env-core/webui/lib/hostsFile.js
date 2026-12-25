// The hosts file a site's address resolves through: read it, check a site's lines, add or
// remove a site's extra hosts. Inside the Web UI container the Mac file is a bind mount, or is
// reached through a short-lived container when the mount is missing or read-only.
import fs from "fs";
import { dockerCapture, dockerStdin } from "./docker.js";
import { savedServices } from "./siteServices.js";

export function extraHostsForType(type, domainFull) {
	if (!domainFull) return [];
	switch (type) {
		case "wordpress":
		case "projects":
		case "bedrock":
		case "laravel":
			return [
				{ key: "DOMAIN_DB", host: `${domainFull}.phpmyadmin` },
				{ key: "DOMAIN_MAIL", host: `${domainFull}.mail` },
			];
		case "wordpress_nextjs":
			return [
				{ key: "DOMAIN_ADMIN", host: `${domainFull}.wp` },
				{ key: "DOMAIN_DB", host: `${domainFull}.phpmyadmin` },
				{ key: "DOMAIN_MAIL", host: `${domainFull}.mail` },
			];
		case "directus":
			return [{ key: "DOMAIN_DB", host: `${domainFull}.pgadmin` }];
		case "directus_nextjs":
			return [
				{ key: "DOMAIN_ADMIN", host: `${domainFull}.directus` },
				{ key: "DOMAIN_DB", host: `${domainFull}.pgadmin` },
			];
		case "elasticsearch":
			return [
				{ key: "DOMAIN_LOGSTASH", host: `${domainFull}.logstash` },
				{ key: "DOMAIN_KIBANA", host: `${domainFull}.kibana` },
			];
		default:
			return [];
	}
}

// The type's extra hosts, then the ones of the site's extra services (siteServices.js).
export function extraHostsForSite(type, domainFull, domain) {
	return [...extraHostsForType(type, domainFull), ...savedServices(domain).links.map(({ key, host }) => ({ key, host }))];
}

let hostsCache = { at: 0, text: "", ok: false, source: "" };

// OrbStack bind-mounts the Linux VM's /etc/hosts, not macOS /etc/hosts.
const ORBSTACK_MAC_HOSTS = "/mnt/mac/private/etc/hosts";

function hostsIsVmStub(text) {
	const names = [];
	for (const raw of String(text || "").split(/\r?\n/)) {
		const line = raw.replace(/#.*$/, "").trim();
		if (!line) continue;
		const parts = line.split(/\s+/);
		if (parts.length < 2) continue;
		for (const part of parts.slice(1)) {
			if (part && !part.startsWith("#")) names.push(part.toLowerCase());
		}
	}
	if (!names.length) return false;
	const stock = new Set(["localhost", "localhost.localdomain", "orbstack"]);
	return names.every((name) => stock.has(name));
}

function rememberHosts(text, source) {
	hostsCache = { at: Date.now(), text, ok: true, source };
	return hostsCache;
}

export function hostsFilePath() {
	if (fs.existsSync("/host-etc-hosts")) {
		try {
			const text = fs.readFileSync("/host-etc-hosts", "utf8");
			if (!hostsIsVmStub(text)) return "/host-etc-hosts";
		} catch (err) {
			return "/host-etc-hosts";
		}
	}
	let inDocker = false;
	try {
		inDocker = fs.existsSync("/.dockerenv");
	} catch (err) {
		inDocker = false;
	}
	if (!inDocker && fs.existsSync("/etc/hosts")) return "/etc/hosts";
	return "";
}

async function webuiImage() {
	const name = process.env.WEBUI_CONTAINER || "nginx-webui";
	const captured = await dockerCapture(["inspect", "-f", "{{.Config.Image}}", name], 3000);
	return captured.stdout.trim() || "busybox:1.36";
}

async function readDockerHosts(source) {
	const image = await webuiImage();
	const captured = await dockerCapture(
		["run", "--rm", "--network", "none", "-v", `${source}:/check-hosts:ro`, "--entrypoint", "cat", image, "/check-hosts"],
		10000
	);
	if (captured.code !== 0) return null;
	return captured.stdout;
}

async function writeDockerHosts(source, text) {
	const image = await webuiImage();
	return dockerStdin(
		["run", "--rm", "-i", "--network", "none", "-v", `${source}:/check-hosts`, "--entrypoint", "tee", image, "/check-hosts"],
		text
	);
}

export async function loadHostsText(force = false) {
	// A mounted hosts file is tiny, so it is read on every call. Caching it hid lines that
	// "create" writes right after the containers start: the refresh fired by the last docker
	// event reused text read before the write, and the "missing from hosts" banner stuck.
	const file = hostsFilePath();
	if (file) {
		try {
			return rememberHosts(fs.readFileSync(file, "utf8"), file);
		} catch (err) {
			// try docker next
		}
	}

	// The docker fallback starts a container per read, so only that path is cached.
	if (!force && hostsCache.at && Date.now() - hostsCache.at < 8000) {
		return hostsCache;
	}

	// /etc/hosts inside Docker is the VM file. On OrbStack it can look like the Mac
	// file and still be a different copy, so a write there does not reach the browser.
	const sources = fs.existsSync("/.dockerenv") ? [ORBSTACK_MAC_HOSTS] : ["/etc/hosts"];
	for (const source of sources) {
		const text = await readDockerHosts(source);
		if (text == null) continue;
		if (hostsIsVmStub(text)) continue;
		return rememberHosts(text, source);
	}

	hostsCache = { at: Date.now(), text: "", ok: false, source: "" };
	return hostsCache;
}

function readMountedHosts() {
	const file = hostsFilePath();
	if (!file) return null;
	try {
		return fs.readFileSync(file, "utf8");
	} catch (err) {
		return null;
	}
}

async function writeHostsText(text) {
	const file = hostsFilePath();
	const macSource = process.env.WEBUI_HOSTS_FILE || ORBSTACK_MAC_HOSTS;

	if (file) {
		try {
			fs.writeFileSync(file, text);
		} catch (err) {
			// OrbStack reports this mount writable, then macOS rejects the write.
		}
		if (readMountedHosts() === text) {
			rememberHosts(text, file);
			return { ok: true };
		}
	}

	// Same Mac file via the Docker daemon. Do not fall back to the VM /etc/hosts.
	if (file === "/host-etc-hosts" || !file) {
		await writeDockerHosts(macSource, text);
		if (readMountedHosts() === text) {
			rememberHosts(text, file || macSource);
			return { ok: true };
		}
	}

	return {
		ok: false,
		log: "Could not write the hosts file. The Web UI writes it as your user, but only an administrator can change it. Add this line yourself:",
	};
}

export function rewriteHosts(text, action, site, extras) {
	const extraList = extras.filter(Boolean);
	const lines = String(text || "").split(/\n/);
	const hadTrailing = text.endsWith("\n");
	let found = false;
	const next = lines.map((raw) => {
		const hash = raw.indexOf("#");
		const body = hash >= 0 ? raw.slice(0, hash) : raw;
		const comment = hash >= 0 ? raw.slice(hash) : "";
		if (!body.trim()) return raw;
		const parts = body.trim().split(/\s+/);
		if (parts.length < 2) return raw;
		if (!parts.slice(1).includes(site)) return raw;
		found = true;
		const ip = parts[0];
		let names = parts.slice(1);
		if (action === "rem") names = names.filter((name) => !extraList.includes(name));
		if (!names.includes(site)) names = [site, ...names];
		if (action === "add") {
			for (const extra of extraList) {
				if (!names.includes(extra)) names.push(extra);
			}
		}
		return `${[ip, ...names].join(" ")}${comment ? ` ${comment}` : ""}`;
	});
	if (action === "add" && !found) {
		if (next.length && next[next.length - 1] === "") next.pop();
		next.push(["127.0.0.1", site, ...extraList].join(" "));
	}
	let out = next.join("\n");
	if (hadTrailing && !out.endsWith("\n")) out += "\n";
	return out;
}

// row: the site's line from instances.json (readInstanceSites), or nothing when it is not there.
export async function applyHostsExtras(action, domain, row) {
	if (!row) return { ok: false, log: `Unknown project ${domain}` };

	const extras = extraHostsForSite(row.type, row.domainFull, row.domain).map((item) => item.host);
	if (!extras.length) {
		return { ok: true, log: `No extra hosts for ${row.type || "this project"}` };
	}

	const loaded = await loadHostsText(true);
	if (!loaded.ok) {
		return { ok: false, log: "Could not read host /etc/hosts. Recreate Web UI or check Docker volume access." };
	}

	const next = rewriteHosts(loaded.text, action, row.domainFull, extras);
	const written = await writeHostsText(next);
	const line = ["127.0.0.1", row.domainFull, ...extras].join(" ");
	if (!written.ok) {
		return { ok: false, log: `${written.log || "Could not write host /etc/hosts"}\n${line}` };
	}
	const siteHost = String(row.domainFull || "").split("/")[0].toLowerCase();
	const confirmed = hostTokenSet(readMountedHosts() || "");
	if (!siteHost || !confirmed.has(siteHost)) {
		return { ok: false, log: `The hosts file does not contain ${row.domainFull}.\n${line}` };
	}
	const verb = action === "rem" ? "Removed extras from" : "Added";
	const names = [row.domainFull, ...extras].filter(Boolean);
	return { ok: true, log: `${verb} /etc/hosts for ${row.domainFull}\n${names.join(" ")}` };
}

export function hostTokenSet(text) {
	const tokens = new Set();
	for (const raw of String(text || "").split(/\r?\n/)) {
		const line = raw.replace(/#.*$/, "").trim();
		if (!line) continue;
		const parts = line.split(/\s+/).slice(1);
		for (const part of parts) {
			if (part) tokens.add(part.toLowerCase());
		}
	}
	return tokens;
}

export function hostsStatusFor(type, domainFull, tokens, readable, domain = "") {
	const extras = extraHostsForSite(type, domainFull, domain);
	const siteHost = String(domainFull || "").split("/")[0].toLowerCase();
	const site = !!siteHost && tokens.has(siteHost);
	const extraRows = extras.map((item) => ({
		key: item.key,
		host: item.host,
		present: tokens.has(item.host.toLowerCase()),
	}));
	const extrasWanted = extraRows.length > 0;
	const extrasComplete = extrasWanted && extraRows.every((item) => item.present);
	const extrasAny = extraRows.some((item) => item.present);
	return {
		readable,
		site,
		extras: extraRows,
		extrasWanted,
		extrasComplete,
		extrasAny,
		action: !readable ? "" : extrasWanted && extrasComplete ? "rem" : "add",
	};
}
