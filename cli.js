"use strict";

const path = require("node:path");
const { indexDirectory } = require("./lib/indexer");
const { openDatabase, replaceIndex, searchNotes, shortestPath, relatedNotes, stats } = require("./lib/graph");

function options(args) {
  const result = { _: [] };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--json") result.json = true;
    else if (arg === "--store") result.store = args[++index];
    else if (arg.startsWith("--store=")) result.store = arg.slice(8);
    else if (arg === "--depth") result.depth = Number(args[++index]);
    else if (arg.startsWith("--depth=")) result.depth = Number(arg.slice(8));
    else if (arg === "--port") result.port = Number(args[++index]);
    else if (arg.startsWith("--port=")) result.port = Number(arg.slice(7));
    else if (arg === "--open") result.open = true;
    else result._.push(arg);
  }
  result.store = result.store || path.join(process.cwd(), ".threadline", "store.rl");
  return result;
}

function emit(value, asJson) {
  console.log(asJson ? JSON.stringify(value, null, 2) : value);
}

async function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const opts = options(rest);
  if (!command || command === "help" || command === "--help") {
    console.log("Threadline commands: index <dir>, search <query>, path <from> <to>, related <note>, stats, serve [--port 8787]");
    return;
  }
  if (command === "serve") {
    const { startServer } = require("./server");
    await startServer({ store: opts.store, port: opts.port || 8787, open: opts.open });
    return;
  }
  const { db, conn } = openDatabase(opts.store);
  try {
    if (command === "index") {
      if (!opts._[0]) throw new Error("Usage: threadline index <notes-directory>");
      const index = await indexDirectory(opts._[0]);
      replaceIndex(conn, index);
      db.checkpoint();
      emit({ ...index.stats, store: path.resolve(opts.store) }, opts.json);
      return;
    }
    if (command === "search") {
      const rows = searchNotes(conn, opts._.join(" "));
      emit(opts.json ? rows : rows.map((row) => `${row.path}\t${row.title}`).join("\n") || "No matching notes.", opts.json);
      return;
    }
    if (command === "path") {
      const result = shortestPath(conn, opts._[0], opts._[1], opts.depth || 6);
      emit(opts.json ? result : result ? result.map((node) => node.title).join(" -> ") : "No path found.", opts.json);
      return;
    }
    if (command === "related") {
      const rows = relatedNotes(conn, opts._[0], opts.depth || 2);
      emit(opts.json ? rows : rows.map((row) => `${row.path}\t${row.title}`).join("\n") || "No related notes.", opts.json);
      return;
    }
    if (command === "stats") {
      const result = stats(conn);
      emit(opts.json ? result : `Notes: ${result.notes}\nLinks: ${result.links}\nTags: ${result.tags}\nHeadings: ${result.headings}`, opts.json);
      return;
    }
    throw new Error(`Unknown command: ${command}`);
  } finally {
    db.checkpoint();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Threadline: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { main, options };
