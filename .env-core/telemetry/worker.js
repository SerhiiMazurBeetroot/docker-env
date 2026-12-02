// docker-env usage statistics: POST /v1/report stores one report, GET /v1/stats sums them up.
// Stats need `Authorization: Bearer <STATS_TOKEN>` (a Worker secret). No IP address is stored.

const MAX_BODY = 2048;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHORT = /^[A-Za-z0-9._+-]{1,32}$/;
const SITE_TYPE = /^[a-z0-9_]{1,32}$/;

// A clean copy of a report, or null when anything does not fit.
export function cleanReport(input) {
	if (!input || typeof input !== "object" || Array.isArray(input)) return null;
	const { id, version, source, os, arch, sites } = input;
	if (typeof id !== "string" || !ID.test(id)) return null;
	if (source !== "cli" && source !== "webui") return null;
	if (![version, os, arch].every((value) => typeof value === "string" && SHORT.test(value))) return null;
	if (!sites || typeof sites !== "object" || Array.isArray(sites)) return null;
	const entries = Object.entries(sites);
	if (entries.length > 30) return null;
	const clean = {};
	for (const [type, count] of entries) {
		if (!SITE_TYPE.test(type) || !Number.isInteger(count) || count < 0 || count > 1000) return null;
		clean[type] = count;
	}
	return { id, version, source, os, arch, sites: clean };
}

function json(body, status = 200) {
	return new Response(JSON.stringify(body, null, 2), { status, headers: { "Content-Type": "application/json" } });
}

async function storeReport(request, env) {
	const text = await request.text();
	if (text.length > MAX_BODY) return new Response(null, { status: 413 });
	let report;
	try {
		report = cleanReport(JSON.parse(text));
	} catch {
		report = null;
	}
	if (!report) return new Response(null, { status: 400 });

	const day = new Date().toISOString().slice(0, 10);
	await env.DB.prepare(
		`INSERT OR REPLACE INTO reports (day, id, source, version, os, arch, sites) VALUES (?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(day, report.id, report.source, report.version, report.os, report.arch, JSON.stringify(report.sites))
		.run();
	return new Response(null, { status: 204 });
}

function authorized(request, env) {
	const token = env.STATS_TOKEN || "";
	return token.length >= 16 && request.headers.get("Authorization") === `Bearer ${token}`;
}

async function stats(env) {
	const all = (sql, ...args) => env.DB.prepare(sql).bind(...args).all().then((result) => result.results);
	const one = (sql, ...args) => env.DB.prepare(sql).bind(...args).first();
	const since = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

	// Latest report per install in the last 30 days: what active installs look like now.
	const latest = await all(
		`SELECT r.id, r.version, r.os, r.arch, r.sites, r.source FROM reports r
		 JOIN (SELECT id, MAX(day) AS day FROM reports WHERE day >= ? GROUP BY id) m ON m.id = r.id AND m.day = r.day`,
		since(30),
	);
	const perInstall = new Map();
	for (const row of latest) {
		const seen = perInstall.get(row.id);
		// Prefer the terminal report: it carries the host OS.
		if (!seen || row.source === "cli") perInstall.set(row.id, row);
	}
	const count = (key) => {
		const totals = {};
		for (const row of perInstall.values()) totals[row[key]] = (totals[row[key]] || 0) + 1;
		return totals;
	};
	const siteTypes = {};
	for (const row of perInstall.values()) {
		for (const [type, n] of Object.entries(JSON.parse(row.sites || "{}"))) {
			siteTypes[type] = siteTypes[type] || { installs: 0, sites: 0 };
			siteTypes[type].installs += n > 0 ? 1 : 0;
			siteTypes[type].sites += n;
		}
	}

	return {
		installsEver: (await one(`SELECT COUNT(DISTINCT id) AS n FROM reports`)).n,
		active1d: (await one(`SELECT COUNT(DISTINCT id) AS n FROM reports WHERE day >= ?`, since(1))).n,
		active7d: (await one(`SELECT COUNT(DISTINCT id) AS n FROM reports WHERE day >= ?`, since(7))).n,
		active30d: perInstall.size,
		webuiInstalls30d: (await one(`SELECT COUNT(DISTINCT id) AS n FROM reports WHERE day >= ? AND source = 'webui'`, since(30))).n,
		newInstalls30d: (await one(`SELECT COUNT(*) AS n FROM (SELECT id, MIN(day) AS first FROM reports GROUP BY id) WHERE first >= ?`, since(30))).n,
		versions: count("version"),
		os: count("os"),
		arch: count("arch"),
		siteTypes,
		daily: await all(
			`SELECT day, COUNT(DISTINCT id) AS installs FROM reports WHERE day >= ? GROUP BY day ORDER BY day`,
			since(30),
		),
	};
}

export default {
	async fetch(request, env) {
		const { pathname } = new URL(request.url);
		if (pathname === "/v1/report" && request.method === "POST") return storeReport(request, env);
		if (pathname === "/v1/stats" && request.method === "GET") {
			if (!authorized(request, env)) return json({ error: "unauthorized" }, 401);
			return json(await stats(env));
		}
		return new Response(null, { status: 404 });
	},

	async scheduled(_event, env) {
		const keep = Number.parseInt(env.KEEP_DAYS || "400", 10) || 400;
		const cutoff = new Date(Date.now() - keep * 86400000).toISOString().slice(0, 10);
		await env.DB.prepare(`DELETE FROM reports WHERE day < ?`).bind(cutoff).run();
	},
};
