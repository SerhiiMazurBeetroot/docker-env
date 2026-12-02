import assert from "node:assert/strict";
import test from "node:test";
import { publishedPorts } from "../app/lib/containers.js";
import { cleanGroupId, domainFromFolder, siteFolderFor, unmanagedGroups } from "../lib/unmanaged.js";

const ENV = "/home/me/docker-env";
const types = new Set(["wordpress", "nextjs", "directus"]);
const composeRel = (type) => (type === "wordpress" ? "wp-docker" : "docker");

function row(name, { project = "", dir = "", network = "bridge", state = "running", image = "img", ports = "" } = {}) {
	const labels = [project && `com.docker.compose.project=${project}`, dir && `com.docker.compose.project.working_dir=${dir}`]
		.filter(Boolean)
		.join(",");
	return { Names: name, Labels: labels, Networks: network, State: state, Image: image, Ports: ports, Status: state };
}

const sites = [{ domain: "blog", domainFull: "dev.blog.local" }];

test("site containers, system services and unrelated containers are left out", () => {
	const groups = unmanagedGroups(
		[
			row("blog-wordpress", { project: "dev_blog_local", network: "dockerwp" }),
			row("nginx-proxy", { project: "docker-env", network: "dockerwp" }),
			row("nginx-mkcert", { project: "docker-env", network: "dockerwp" }),
			row("nginx-webui", { network: "dockerwp" }),
			row("postgres-elsewhere", { project: "other", dir: "/home/me/work/other" }),
		],
		sites,
		{ envDir: ENV, types, composeRel }
	);
	assert.deepEqual(groups, []);
});

test("a leftover site folder can be added back", () => {
	const dir = `${ENV}/nextjs/dev.shop.local/docker`;
	const [group] = unmanagedGroups(
		[row("shop-nextjs", { project: "dev_shop_local", dir, network: "dockerwp", ports: "0.0.0.0:3313->3000/tcp, [::]:3313->3000/tcp" })],
		sites,
		{ envDir: ENV, types, composeRel }
	);
	assert.equal(group.id, "dev_shop_local");
	assert.equal(group.relDir, "nextjs/dev.shop.local/docker");
	assert.equal(group.running, true);
	assert.deepEqual(group.site, {
		type: "nextjs",
		folder: "dev.shop.local",
		domainFull: "dev.shop.local",
		domain: "shop",
		canAdd: true,
		reason: "",
	});
});

test("a project inside docker-env that is not a site folder can only be stopped", () => {
	const groups = unmanagedGroups(
		[
			row("directus-dev", { project: "wf_dev", dir: `${ENV}/directus/wf-stage`, network: "getunik" }),
			row("db-dev", { project: "wf_dev", dir: `${ENV}/directus/wf-stage`, network: "getunik", state: "exited" }),
			row("desk-directus", { project: "signal-desk", dir: `${ENV}/signal-desk/docker`, network: "dockerwp", state: "exited" }),
		],
		sites,
		{ envDir: ENV, types, composeRel }
	);
	assert.deepEqual(
		groups.map((group) => [group.id, group.running, group.site]),
		[
			["wf_dev", true, null],
			["signal-desk", false, null],
		]
	);
	assert.deepEqual(
		groups[0].containers.map((item) => item.name),
		["db-dev", "directus-dev"]
	);
});

test("adding is refused with a reason", () => {
	const dir = `${ENV}/wordpress/dev.blog.local/wp-docker`;
	const [taken] = unmanagedGroups([row("old-blog-db", { project: "dev_blog_local", dir, network: "dockerwp" })], sites, {
		envDir: ENV,
		types,
		composeRel,
	});
	assert.equal(taken.site.canAdd, false);
	assert.match(taken.site.reason, /already in your list/);

	const shopDir = `${ENV}/nextjs/dev.shop.local/docker`;
	const [renamed] = unmanagedGroups([row("custom-name", { project: "dev_shop_local", dir: shopDir, network: "dockerwp" })], [], {
		envDir: ENV,
		types,
		composeRel,
	});
	assert.match(renamed.site.reason, /not named shop-/);

	const [noEnv] = unmanagedGroups([row("shop-nextjs", { project: "dev_shop_local", dir: shopDir, network: "dockerwp" })], [], {
		envDir: ENV,
		types,
		composeRel,
		siteLooksReal: () => false,
	});
	assert.match(noEnv.site.reason, /no docker-env settings file/);
});

test("a container without Compose on the site network is its own group", () => {
	const [group] = unmanagedGroups([row("adminer", { network: "bridge,dockerwp" })], sites, { envDir: ENV, types, composeRel });
	assert.equal(group.id, "adminer");
	assert.equal(group.project, "");
	assert.equal(group.site, null);
});

test("siteFolderFor", () => {
	assert.equal(siteFolderFor(`${ENV}/wordpress/dev.a.local/docker`, ENV, types, composeRel), null);
	assert.equal(siteFolderFor(`${ENV}/wordpress/dev.a.local/wp-docker`, ENV, types, composeRel).domain, "a");
	assert.equal(siteFolderFor(`${ENV}-copy/nextjs/dev.a.local/docker`, ENV, types, composeRel), null);
	assert.equal(siteFolderFor(`${ENV}/nextjs/dev.a.local`, ENV, types, () => ".").folder, "dev.a.local");
	assert.equal(domainFromFolder("dev.my-shop.local"), "my-shop");
	assert.equal(domainFromFolder("shop.test"), "shop.test");
});

test("publishedPorts and cleanGroupId", () => {
	assert.equal(publishedPorts("0.0.0.0:3313->3000/tcp, [::]:3313->3000/tcp"), "port 3313");
	assert.equal(publishedPorts("0.0.0.0:8000-8002->8000-8002/tcp, 0.0.0.0:5433->5432/tcp"), "ports 8000-8002, 5433");
	assert.equal(publishedPorts("3000/tcp"), "");
	assert.equal(cleanGroupId("dev_shop_local"), "dev_shop_local");
	assert.equal(cleanGroupId("../etc"), "");
	assert.equal(cleanGroupId("a b"), "");
});
