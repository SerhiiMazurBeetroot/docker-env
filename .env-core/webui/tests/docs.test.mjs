import assert from "node:assert/strict";
import test from "node:test";
import { readDoc } from "../lib/docs.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";

const PAGE = `# Page title

Intro.

## Sign in

### Use \`docker-env\` and **bold** [links](https://example.com)

\`\`\`bash
## not a heading
\`\`\`

## What's new?
`;

test("a docs page lists its ## and ### headings as plain text", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t, { ".env-core/docs/page.md": PAGE }) });
	const doc = readDoc("page");
	assert.equal(doc.title, "Page title");
	assert.deepEqual(
		doc.headings.map(({ level, title }) => [level, title]),
		[
			[2, "Sign in"],
			[3, "Use docker-env and bold links"],
			[2, "What's new?"],
		],
	);
});

test("every listed heading has its id in the page", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t, { ".env-core/docs/page.md": PAGE }) });
	const doc = readDoc("page");
	for (const { level, id } of doc.headings) assert.ok(doc.html.includes(`<h${level} id="${id}">`), id);
});
