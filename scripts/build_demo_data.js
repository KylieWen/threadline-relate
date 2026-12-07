#!/usr/bin/env node
"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { indexDirectory } = require("../lib/indexer");
const { openDatabase, replaceIndex, listNotes, getNote, graphData, stats } = require("../lib/graph");

async function main() {
  const root = path.resolve(__dirname, "..");
  const index = await indexDirectory(path.join(root, "sample-notes"));
  const { db, conn } = openDatabase(":memory:");
  replaceIndex(conn, index);
  const notes = listNotes(conn).map((note) => getNote(conn, note.path));
  const data = {
    stats: stats(conn),
    notes,
    links: graphData(conn),
    notice: "Static demo uses the bundled sample vault. Run the local app for your own notes.",
  };
  db.checkpoint();
  await fs.writeFile(path.join(root, "web", "demo-data.json"), `${JSON.stringify(data, null, 2)}\n`);
  console.log(`Wrote web/demo-data.json (${notes.length} notes, ${data.links.length} links)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
