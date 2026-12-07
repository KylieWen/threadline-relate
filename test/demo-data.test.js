"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { indexDirectory } = require("../lib/indexer");
const { openDatabase, replaceIndex, listNotes, getNote, graphData, stats } = require("../lib/graph");

const ROOT = path.resolve(__dirname, "..");

test("static demo payload matches a fresh Relate build", async () => {
  const data = JSON.parse(await fs.readFile(path.join(ROOT, "web", "demo-data.json"), "utf8"));
  const index = await indexDirectory(path.join(ROOT, "sample-notes"));
  const { db, conn } = openDatabase(":memory:");
  replaceIndex(conn, index);
  assert.deepEqual(data.stats, stats(conn));
  assert.deepEqual(data.notes, listNotes(conn).map((note) => getNote(conn, note.path)));
  assert.deepEqual(data.links, graphData(conn));
  db.checkpoint();
});

test("static demo assets are subpath safe", async () => {
  const html = await fs.readFile(path.join(ROOT, "web", "index.html"), "utf8");
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.doesNotMatch(html, /(?:href|src)="\/[^#]/);
  await fs.access(path.join(ROOT, "web", ".nojekyll"));
});
