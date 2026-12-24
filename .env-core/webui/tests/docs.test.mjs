import assert from "node:assert/strict";
import test from "node:test";
import { docNeighbours, docsSearchEntries, listDocs, readDoc } from "../lib/docs.js";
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

function render(t, source) {
	withEnv(t, { ENV_DIR: makeEnvDir(t, { ".env-core/docs/page.md": source }) });
	return readDoc("page");
}

test("a repeated heading gets its own id", (t) => {
	const doc = render(t, "# Page\n\n## Stop\n\n## Stop\n");
	assert.deepEqual(
		doc.headings.map((item) => item.id),
		["stop", "stop-1"],
	);
});

test("#### is a heading with an id, listed in the contents", (t) => {
	const doc = render(t, "# Page\n\n#### Your own commands\n");
	assert.match(doc.html, /<h4 id="your-own-commands">Your own commands/);
	assert.deepEqual(doc.headings, [{ level: 4, id: "your-own-commands", title: "Your own commands" }]);
});

test("quoted lines are one blockquote", (t) => {
	const { html } = render(t, "> **Note.** First\n> second.\n\nAfter.\n");
	assert.equal(html, "<blockquote><p><strong>Note.</strong> First second.</p></blockquote>\n<p>After.</p>");
});

test("indented lines stay in their list item", (t) => {
	const { html } = render(t, "- One\n  - Inner\n    more\n- Two\n");
	assert.equal(html, "<ul><li>One<ul><li>Inner more</li></ul></li><li>Two</li></ul>");
});

test("a numbered list goes on after a code block in an item", (t) => {
	const { html } = render(t, "1. Add:\n\n   ```text\n   A=1\n     B=2\n   ```\n\n2. Then\n   restart.\n\nEnd.\n");
	assert.equal(html, '<ol><li>Add:<pre class="lang-text"><code>A=1\n  B=2</code></pre></li><li>Then restart.</li></ol>\n<p>End.</p>');
});

test("previous and next follow the menu, across groups", (t) => {
	withEnv(t, {
		ENV_DIR: makeEnvDir(t, {
			".env-core/docs/README.md": "# Home\n",
			".env-core/docs/system.md": "# System\n\n## Logs\n",
			".env-core/docs/projects/php.md": "# PHP\n",
		}),
	});
	const groups = listDocs("user");
	const titles = ({ previous, next }) => [previous?.title, next?.title];
	assert.deepEqual(titles(docNeighbours(groups, "")), [undefined, "System"]);
	assert.deepEqual(titles(docNeighbours(groups, "system")), ["Home", "PHP"]);
	assert.deepEqual(titles(docNeighbours(groups, "projects/php")), ["System", undefined]);
	assert.deepEqual(titles(docNeighbours(groups, "missing")), [undefined, undefined]);

	assert.deepEqual(
		docsSearchEntries(groups).map(({ title, hint, href }) => [title, hint, href]),
		[
			["Home", "Guides", "/docs"],
			["System", "Guides", "/docs/system"],
			["Logs", "System", "/docs/system#logs"],
			["PHP", "Projects", "/docs/projects/php"],
		],
	);
});
