import assert from "node:assert/strict";
import test from "node:test";
import { CLONE_TYPES, cleanCloneName, suggestCloneName } from "../app/lib/clone.js";
import { streamCloneSite } from "../lib/cli/clone.js";

test("clone names follow the create form", () => {
	assert.equal(cleanCloneName(" Blog_Copy "), "blog-copy");
	assert.equal(cleanCloneName("blog.local"), "");
	assert.equal(cleanCloneName("-blog"), "");
	assert.equal(cleanCloneName("blog;rm"), "");
	assert.equal(cleanCloneName(""), "");
});

test("the suggested name is free", () => {
	assert.equal(suggestCloneName("blog", ["blog"]), "blog-copy");
	assert.equal(suggestCloneName("blog", ["blog", "blog-copy", "blog-copy-2"]), "blog-copy-3");
});

test("types that can be cloned", () => {
	assert.ok(CLONE_TYPES.has("wordpress"));
	assert.ok(CLONE_TYPES.has("nextjs"));
	assert.ok(!CLONE_TYPES.has("elasticsearch"));
});

test("the API refuses bad names before starting anything", () => {
	assert.equal(streamCloneSite("blog", "bad name").error.status, 400);
	assert.equal(streamCloneSite("blog", "blog").error.status, 400);
	assert.equal(streamCloneSite("../x", "copy").error.status, 400);
});
