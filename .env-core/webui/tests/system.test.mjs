import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import {
	dockerDiskUse,
	expectedPorts,
	parseSize,
	portCheck,
	publishedHostPorts,
	uptimeFromStatus,
} from "../app/lib/system.js";
import { caItem, crashesItem, portsItem } from "../lib/systemHealth.js";
import { folderUsage, perSiteUsage, storageOverview } from "../lib/systemInfo.js";
import { streamSystemAction } from "../lib/cli/actions.js";
import { makeEnvDir } from "./helpers.mjs";

test("parseSize reads docker's sizes", () => {
	assert.equal(parseSize("512B"), 512);
	assert.equal(parseSize("1.5kB"), 1536);
	assert.equal(parseSize("16.4GB"), 16.4 * 1024 ** 3);
	assert.equal(parseSize("18.2MiB"), 18.2 * 1024 ** 2);
	assert.equal(parseSize("9.8GB (59%)"), 9.8 * 1024 ** 3);
	assert.equal(parseSize("n/a"), 0);
});

test("uptimeFromStatus keeps how long a container is up", () => {
	assert.equal(uptimeFromStatus("Up 3 days"), "3 days");
	assert.equal(uptimeFromStatus("Up 3 days (healthy)"), "3 days");
	assert.equal(uptimeFromStatus("Up About an hour (unhealthy)"), "1 hour");
	assert.equal(uptimeFromStatus("Up About a minute"), "1 min");
	assert.equal(uptimeFromStatus("Up 16 minutes (healthy)"), "16 min");
	assert.equal(uptimeFromStatus("Up 30 seconds"), "30 s");
	assert.equal(uptimeFromStatus("Up Less than a second"), "under 1 s");
	assert.equal(uptimeFromStatus("Exited (0) 2 hours ago"), "");
	assert.equal(uptimeFromStatus(""), "");
});

test("publishedHostPorts lists each host port once", () => {
	assert.deepEqual(publishedHostPorts("0.0.0.0:8080->80/tcp, [::]:8080->80/tcp, 0.0.0.0:443->443/tcp"), [8080, 443]);
	assert.deepEqual(publishedHostPorts("127.0.0.1:7007->8080/tcp"), [7007]);
	assert.deepEqual(publishedHostPorts("80/tcp"), []);
	assert.deepEqual(publishedHostPorts(""), []);
});

test("portCheck names a container holding a docker-env port", () => {
	const expected = expectedPorts({ webuiContainer: "nginx-webui", webuiPort: 7777 });
	const ours = [
		{ name: "nginx-proxy", ports: "0.0.0.0:8080->80/tcp, 0.0.0.0:443->443/tcp" },
		{ name: "nginx-dozzle", ports: "127.0.0.1:7007->8080/tcp" },
		{ name: "nginx-webui", ports: "127.0.0.1:7777->7777/tcp" },
	];
	const ok = portCheck(ours, expected);
	assert.equal(ok.ok, true);
	assert.equal(ok.hint, "8080 · 443 · 7007 · 7777 held by docker-env");

	const clash = portCheck([{ name: "other-proxy", ports: "0.0.0.0:443->443/tcp" }, ours[2]], expected);
	assert.equal(clash.ok, false);
	assert.equal(clash.hint, "443 is held by other-proxy");

	const stopped = portCheck([ours[2]], expected);
	assert.equal(stopped.ok, true);
	assert.match(stopped.hint, /8080, 443, 7007 not in use/);
});

test("dockerDiskUse adds docker system df rows", () => {
	const disk = dockerDiskUse([
		{ Type: "Images", Size: "16GB", Reclaimable: "4GB (25%)", TotalCount: "29", Active: "15" },
		{ Type: "Containers", Size: "1GB", Reclaimable: "0B (0%)" },
		{ Type: "Local Volumes", Size: "6GB", Reclaimable: "2GB (33%)" },
		{ Type: "Build Cache", Size: "4GB", Reclaimable: "4GB" },
	]);
	assert.equal(disk.total, 27 * 1024 ** 3);
	assert.equal(disk.reclaimable, 10 * 1024 ** 3);
	assert.equal(disk.volumes, 6 * 1024 ** 3);
	assert.deepEqual(disk.kinds.images, { count: 29, active: 15, unused: 4 * 1024 ** 3 });
	assert.equal(disk.kinds.volumes.unused, 2 * 1024 ** 3);
});

test("caItem warns before the local CA expires and fails after", () => {
	const now = Date.parse("2026-12-16T00:00:00Z");
	assert.equal(caItem(false, null, now).ok, false);
	const later = caItem(true, new Date("2028-03-10T00:00:00Z"), now);
	assert.equal(later.ok, true);
	assert.equal(later.hint, "rootCA.pem is present · expires Mar 2028");
	const soon = caItem(true, new Date("2026-12-30T00:00:00Z"), now);
	assert.equal(soon.ok, false);
	assert.equal(soon.tone, "warn");
	const gone = caItem(true, new Date("2026-11-01T00:00:00Z"), now);
	assert.equal(gone.ok, false);
	assert.equal(gone.tone, undefined);
	assert.match(gone.hint, /Reset SSL/);
});

test("portsItem and crashesItem", () => {
	assert.deepEqual(portsItem({ ok: false, hint: "443 is held by x" }), { id: "ports", label: "Ports", ok: false, hint: "443 is held by x" });

	assert.equal(crashesItem([{ domain: "blog", crash: null }]).ok, true);
	const one = crashesItem([{ domain: "blog", crash: { service: "db", exitCode: 137, oom: true } }]);
	assert.equal(one.ok, false);
	assert.equal(one.hint, "blog: db stopped (out of memory)");
	assert.deepEqual(one.sites, [{ domain: "blog" }]);
});

test("storageOverview sums backups and snapshots per site", (t) => {
	const env = makeEnvDir(t, {
		".env-core/data/backups/blog/dump-a.sql": "x".repeat(100),
		".env-core/data/backups/blog/dump-b.sql": "x".repeat(50),
		".env-core/data/backups/shop/dump-a.sql": "x".repeat(10),
		".env-core/data/snapshots/shop/one/files.tar.gz": "x".repeat(40),
		".env-core/data/exports/blog-2026.docker-env.tar": "x".repeat(30),
		".env-core/system/nginx/logs/access.log": "x".repeat(5),
	});
	const data = path.join(env, ".env-core", "data");
	fs.mkdirSync(path.join(data, "backups", "empty"));

	const backups = perSiteUsage(path.join(data, "backups"));
	assert.deepEqual(backups, { bytes: 160, files: 3, sites: 2, largest: { domain: "blog", bytes: 150 } });
	assert.deepEqual(folderUsage(path.join(data, "missing")), { bytes: 0, files: 0 });

	const withKnown = perSiteUsage(path.join(data, "backups"), new Set(["blog"]));
	assert.deepEqual(withKnown.deleted, { bytes: 10, files: 1, sites: 1 }, "shop is no longer in the site list");

	const storage = storageOverview(data, env, new Set(["blog", "shop"]));
	const byId = Object.fromEntries(storage.items.map((item) => [item.id, item]));
	assert.equal(byId.snapshots.largest.domain, "shop");
	assert.equal(byId.snapshots.tab, "snapshots");
	assert.equal(byId.exports.bytes, 30);
	assert.equal(byId.logs.bytes, 5);
	assert.equal(storage.data, 230);
	assert.deepEqual(byId.backups.deleted, { bytes: 0, files: 0, sites: 0 });
});

test("backups takes only its two Clear actions, and only it does", () => {
	for (const action of ["start", "stop", "restart", "rebuild", "clear-logs", "clear-everything"]) {
		assert.equal(streamSystemAction("backups", action).error?.status, 404, action);
	}
	for (const id of ["nginx", "dozzle"]) {
		assert.equal(streamSystemAction(id, "clear-all").error?.status, 404, id);
		assert.equal(streamSystemAction(id, "clear-deleted").error?.status, 404, id);
	}
});

test("Rebuild and Clear logs are Nginx's only", () => {
	for (const action of ["rebuild", "clear-logs"]) {
		assert.equal(streamSystemAction("dozzle", action).error?.status, 404, action);
	}
	assert.equal(streamSystemAction("nginx", "reset").error?.status, 404);
	assert.equal(streamSystemAction("webui", "restart").error?.status, 404);
});
