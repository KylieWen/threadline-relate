"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseMarkdown, resolveLocalLink } = require("../lib/markdown");

test("parses headings, wiki links, local Markdown links, and tags", () => {
  const note = parseMarkdown("notes/A.md", "# Alpha\n\n[[Beta|Alias]] and [Gamma](B.md#part)\n\n#one #two/three\n");
  assert.equal(note.title, "Alpha");
  assert.deepEqual(note.headings, [{ level: 1, text: "Alpha", slug: "alpha" }]);
  assert.deepEqual(note.links, [{ raw: "Beta", kind: "wiki" }, { raw: "notes/B.md", kind: "markdown" }]);
  assert.deepEqual(note.tags, ["one", "two/three"]);
});

test("ignores external links and rejects traversal targets", () => {
  assert.equal(resolveLocalLink("notes/A.md", "https://example.com"), null);
  assert.equal(resolveLocalLink("notes/A.md", "../../secret.md"), null);
  const note = parseMarkdown("A.md", "[outside](https://example.com) [mail](mailto:a@example.com)");
  assert.deepEqual(note.links, []);
});

test("treats submitted Markdown as inert text", () => {
  const note = parseMarkdown("danger.md", "# Danger\n\n`__import__('os').system('false')`\n");
  assert.match(note.text, /__import__/);
  assert.equal(note.headings.length, 1);
});
