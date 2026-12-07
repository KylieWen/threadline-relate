"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { indexDirectory } = require("../lib/indexer");

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "threadline-index-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test("indexes a folder and resolves title/path wiki links", async (t) => {
  const root = await fixture(t);
  await fs.mkdir(path.join(root, "sub"));
  await fs.writeFile(path.join(root, "Alpha.md"), "# Alpha\n[[Beta]]\n");
  await fs.writeFile(path.join(root, "sub", "Beta.md"), "# Beta\n[[Alpha]]\n[[Missing]]\n");
  const index = await indexDirectory(root);
  assert.equal(index.stats.notes, 2);
  assert.equal(index.stats.links, 2);
  assert.equal(index.stats.unresolved, 1);
  assert.deepEqual(index.links, [{ from: "Alpha.md", to: "sub/Beta.md" }, { from: "sub/Beta.md", to: "Alpha.md" }]);
});

test("ignores dependency and Git directories", async (t) => {
  const root = await fixture(t);
  await fs.mkdir(path.join(root, "node_modules"));
  await fs.mkdir(path.join(root, ".git"));
  await fs.writeFile(path.join(root, "Keep.md"), "# Keep");
  await fs.writeFile(path.join(root, "node_modules", "Ignore.md"), "# Ignore");
  await fs.writeFile(path.join(root, ".git", "Ignore.md"), "# Ignore");
  const index = await indexDirectory(root);
  assert.equal(index.stats.notes, 1);
  assert.equal(index.notes[0].path, "Keep.md");
});
