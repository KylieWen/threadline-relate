#!/usr/bin/env node
"use strict";

const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { indexDirectory } = require("../lib/indexer");
const { openDatabase, replaceIndex, searchNotes, shortestPath, stats } = require("../lib/graph");

const ROOT = path.resolve(__dirname, "..");
const COUNT = 250;

function elapsed(start) {
  return Math.round((performance.now() - start) * 100) / 100;
}

async function main() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "threadline-benchmark-"));
  try {
    for (let index = 0; index < COUNT; index += 1) {
      const id = String(index).padStart(3, "0");
      const links = index + 1 < COUNT ? `[[Note ${String(index + 1).padStart(3, "0")}]]` : "";
      await fs.writeFile(path.join(directory, `Note ${id}.md`), `# Note ${id}\n\nLocal benchmark note ${index}.\n\n${links}\n\n#benchmark\n`);
    }
    let start = performance.now();
    const index = await indexDirectory(directory);
    const indexMs = elapsed(start);
    const { db, conn } = openDatabase(":memory:");
    start = performance.now();
    replaceIndex(conn, index);
    const graphMs = elapsed(start);
    db.checkpoint();
    start = performance.now();
    for (let iteration = 0; iteration < 50; iteration += 1) searchNotes(conn, iteration % 2 ? "local" : "benchmark");
    const searchMs = elapsed(start);
    start = performance.now();
    let lastPath = null;
    for (let iteration = 0; iteration < 20; iteration += 1) lastPath = shortestPath(conn, "Note 000.md", "Note 010.md", 10);
    const pathMs = elapsed(start);
    const graphStats = stats(conn);
    const report = {
      generated_at: new Date().toISOString(),
      engine: "@relate/relate 1.3.0",
      notes: COUNT,
      expected_links: COUNT - 1,
      actual_links: index.stats.links,
      unresolved_links: index.stats.unresolved,
      index_ms: indexMs,
      graph_write_ms: graphMs,
      search_50_ms: searchMs,
      shortest_path_20_ms: pathMs,
      shortest_path_nodes: lastPath ? lastPath.length : 0,
      graph_stats: graphStats,
      passed: index.stats.notes === COUNT && index.stats.links === COUNT - 1 && index.stats.unresolved === 0 && lastPath?.length === 11,
    };
    const output = path.join(ROOT, "benchmarks");
    await fs.mkdir(output, { recursive: true });
    await fs.writeFile(path.join(output, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    const lines = [
      "# Threadline fixed benchmark", "",
      `Engine: \`@relate/relate 1.3.0\`. Generated: ${report.generated_at}.`, "",
      "| Metric | Result |", "|---|---:|",
      `| Notes | ${COUNT} |`,
      `| Resolved links | ${index.stats.links}/${COUNT - 1} |`,
      `| Unresolved links | ${index.stats.unresolved} |`,
      `| Filesystem index | ${indexMs} ms |`,
      `| Relate graph write | ${graphMs} ms |`,
      `| 50 searches | ${searchMs} ms |`,
      `| 20 shortest paths | ${pathMs} ms |`,
      `| Longest tested path nodes | ${lastPath?.length || 0}/11 |`,
      `| Result | ${report.passed ? "PASS" : "FAIL"} |`, "",
      "Reproduce with `npm run benchmark`. Timings are local measurements, not service-level guarantees.", "",
    ];
    await fs.writeFile(path.join(output, "report.md"), lines.join("\n"));
    console.log(`Benchmark: ${report.passed ? "PASS" : "FAIL"} (${COUNT} notes, ${index.stats.links} links, 20 paths)`);
    if (!report.passed) process.exitCode = 1;
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
