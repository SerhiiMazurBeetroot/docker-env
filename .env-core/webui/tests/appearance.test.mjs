import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {
	APPEARANCE_NAMES,
	APPEARANCE_SETTINGS,
	applyAppearance,
	appearanceBootScript,
	normalizeAppearance,
	readAppearance,
	writeAppearance,
} from "../app/lib/appearance.js";

function fakeRoot() {
	const attributes = {};
	return {
		attributes,
		setAttribute: (name, value) => {
			attributes[name] = String(value);
		},
		removeAttribute: (name) => {
			delete attributes[name];
		},
	};
}

function fakeStorage(initial = {}) {
	const data = { ...initial };
	return {
		data,
		getItem: (key) => (Object.hasOwn(data, key) ? data[key] : null),
		setItem: (key, value) => {
			data[key] = String(value);
		},
	};
}

function withStorage(storage, fn) {
	const previous = globalThis.localStorage;
	globalThis.localStorage = storage;
	try {
		return fn();
	} finally {
		if (previous === undefined) delete globalThis.localStorage;
		else globalThis.localStorage = previous;
	}
}

test("every setting has its default among its options and its own key and attribute", () => {
	const keys = new Set();
	const attributes = new Set();
	for (const name of APPEARANCE_NAMES) {
		const { key, attribute, options, fallback } = APPEARANCE_SETTINGS[name];
		assert.ok(options.includes(fallback), name);
		assert.match(key, /^docker-env-/);
		assert.match(attribute, /^data-/);
		keys.add(key);
		attributes.add(attribute);
	}
	assert.equal(keys.size, APPEARANCE_NAMES.length);
	assert.equal(attributes.size, APPEARANCE_NAMES.length);
});

test("accent leaves out the status colours", () => {
	for (const colour of ["green", "pink", "amber"]) {
		assert.equal(normalizeAppearance("accent", colour), "theme");
	}
});

test("unknown values fall back to the default", () => {
	assert.equal(normalizeAppearance("accent", "violet"), "violet");
	assert.equal(normalizeAppearance("accent", "#ff0000"), "theme");
	assert.equal(normalizeAppearance("motion", null), "system");
	assert.equal(normalizeAppearance("sidebar", "__proto__"), "full");
	assert.throws(() => normalizeAppearance("constructor", "x"));
});

test("a saved value is read back; a broken one reads as the default", () => {
	const storage = fakeStorage({ "docker-env-glow": "off", "docker-env-sidebar": "tiny" });
	withStorage(storage, () => {
		assert.equal(readAppearance("glow"), "off");
		assert.equal(readAppearance("sidebar"), "full");
		writeAppearance("accent", "blue");
		writeAppearance("motion", "sometimes");
	});
	assert.equal(storage.data["docker-env-accent"], "blue");
	assert.equal(storage.data["docker-env-motion"], "system");
});

test("without localStorage the defaults are used", () => {
	withStorage(undefined, () => {
		assert.equal(readAppearance("accent"), "theme");
		assert.doesNotThrow(() => writeAppearance("accent", "blue"));
	});
});

test("the attribute is set for a choice and removed at the default", () => {
	const root = fakeRoot();
	applyAppearance("accent", "violet", root);
	applyAppearance("sidebar", "narrow", root);
	assert.deepEqual(root.attributes, { "data-accent": "violet", "data-sidebar": "narrow" });
	applyAppearance("accent", "theme", root);
	applyAppearance("sidebar", "bogus", root);
	assert.deepEqual(root.attributes, {});
});

test("the boot script sets the same attributes before the first paint", () => {
	const root = fakeRoot();
	const storage = fakeStorage({
		"docker-env-accent": "cyan",
		"docker-env-motion": "reduce",
		"docker-env-glow": "on",
		"docker-env-sidebar": "<script>",
	});
	vm.runInNewContext(appearanceBootScript(), { localStorage: storage, document: { documentElement: root } });
	assert.deepEqual(root.attributes, { "data-accent": "cyan", "data-motion": "reduce" });
});

test("the boot script survives a browser without localStorage", () => {
	const root = fakeRoot();
	assert.doesNotThrow(() => vm.runInNewContext(appearanceBootScript(), { document: { documentElement: root } }));
	assert.deepEqual(root.attributes, {});
});
