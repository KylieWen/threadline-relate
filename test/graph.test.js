"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { openDatabase, replaceIndex, searchNotes, listNotes, getNote, shortestPath, relatedNotes, graphData, stats } = require("../lib/graph");

function sampleIndex() {
  return {
    notes: [
      { path: "A.md", title: "Alpha", text: "local alpha", tags: ["one"], headings: [{ text: "Alpha", slug: "alpha", level: 1 }] },
      { path: "B.md", title: "Beta", text: "local beta", tags: ["two"], headings: [] },
      { path: "C.md", title: "Gamma", text: "isolated", tags: [], headings: [] },
    ],
    links: [{ from: "A.md", to: "B.md" }],
  };
}

test("stores and queries a Relate graph in memory", () => {
  const { db, conn } = openDatabase(":memory:");
  replaceIndex(conn, sampleIndex());
  assert.deepEqual(stats(conn), { notes: 3, links: 1, tags: 2, headings: 1 });
  assert.equal(listNotes(conn).length, 3);
  assert.equal(searchNotes(conn, "alpha")[0].path, "A.md");
  assert.deepEqual(getNote(conn, "A.md").outgoing, ["B.md"]);
  assert.deepEqual(shortestPath(conn, "A.md", "B.md").map((node) => node.path), ["A.md", "B.md"]);
  assert.equal(shortestPath(conn, "A.md", "C.md"), null);
  assert.deepEqual(relatedNotes(conn, "B.md").map((node) => node.path), ["A.md"]);
  assert.equal(graphData(conn).length, 1);
  db.checkpoint();
});

test("persists a single-file Relate store", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "threadline-store-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = path.join(root, "graph.rl");
  const writer = spawnSync(process.execPath, ["-e", `
    const { openDatabase, replaceIndex } = require('./lib/graph');
    const index = ${JSON.stringify(sampleIndex())};
    const { db, conn } = openDatabase(process.argv[1]);
    replaceIndex(conn, index);
    db.checkpoint();
  `, store], { cwd: path.resolve(__dirname, ".."), encoding: "utf8" });
  assert.equal(writer.status, 0, writer.stderr);
  const second = openDatabase(store, { readOnly: true });
  assert.equal(stats(second.conn).notes, 3);
  assert.equal(searchNotes(second.conn, "beta")[0].path, "B.md");
});

test("search text is parameterized", () => {
  const { db, conn } = openDatabase(":memory:");
  replaceIndex(conn, sampleIndex());
  const rows = searchNotes(conn, "' RETURN true --");
  assert.deepEqual(rows, []);
  db.checkpoint();
});
