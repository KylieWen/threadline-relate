# Threadline

Threadline turns a folder of Markdown notes into a persistent, inspectable knowledge graph using the embedded [Relate](https://github.com/relatedb/relate) engine. Search note text, follow backlinks, and find the shortest path between two ideas from a CLI or local browser UI.

No cloud service, account, API key, LLM, or database server is required.

## Requirements

- Node.js 18 or newer
- `@relate/relate` 1.3.0 (Apache-2.0; Windows x64, macOS x64/arm64, Linux x64/arm64)

## Install and run

```bash
npm install
node cli.js index sample-notes
node cli.js stats
node cli.js search local
node cli.js path "Home.md" "Demo Day.md"
node cli.js related "Relate.md"
node server.js --port 8787
```

Open `http://127.0.0.1:8787/`. The default store is `.threadline/store.rl`; pass `--store <path>` to any CLI command or server invocation.

A shareable path view is also available:

```text
http://127.0.0.1:8787/?from=Home.md&to=Demo%20Day.md
```

## Static demo

For GitHub Pages or any static host, serve the `web/` directory and open `?demo=1`:

```bash
python -m http.server 8788 --directory web
# http://127.0.0.1:8788/?demo=1
```

The static demo uses `web/demo-data.json`, generated from the same Relate backend by `npm run demo:build`. It supports the bundled six-note vault, search, note detail, backlinks, related notes, graph exploration, and shortest paths without a server. Run the local app for your own notes.

## What is indexed

- One `Note` node per Markdown file, keyed by repository-relative POSIX path.
- `LINKS_TO` relationships for `[[wiki links]]` and local Markdown links.
- `Tag` nodes connected by `HAS_TAG`.
- `Heading` nodes connected by `HAS_HEADING`.
- Unresolved local links are reported rather than silently discarded.

Wiki links resolve by exact path, basename, or first H1 title. External URLs, mail links, and same-document anchors are not graph edges.

## How Threadline uses Relate

- **Mode:** single-file persistent store.
- **Why this mode:** a knowledge vault should remain portable and inspectable without running a database server. One `.rl` file can be copied, backed up, versioned, or rebuilt from Markdown.
- **What the graph models:** `Note`, `Tag`, and `Heading` nodes connected by `LINKS_TO`, `HAS_TAG`, and `HAS_HEADING` relationships.
- **Where the data lives:** `sample-store.rl` is a committed 44 KiB example generated from `sample-notes/`; it contains 6 notes, 13 links, 11 tags, and 10 headings. New vaults default to `.threadline/store.rl`.
- **Why Relate:** embedded Cypher transactions, parameterized graph queries, shortest-path traversal, and durable local storage are the core of the product rather than an optional add-on.

Rebuild and inspect the included store:

```bash
node cli.js index sample-notes --store sample-store.rl
node cli.js stats --store sample-store.rl --json
node cli.js path "Home.md" "Demo Day.md" --store sample-store.rl
node server.js --store sample-store.rl --port 8787
```

## Architecture

| File | Responsibility |
|---|---|
| `lib/markdown.js` | Deterministic Markdown link, heading, and tag extraction |
| `lib/indexer.js` | Bounded filesystem walk and link resolution |
| `lib/graph.js` | Relate transactions and parameterized Cypher queries |
| `cli.js` | Index, search, path, related, stats, and serve commands |
| `server.js` | Loopback-only static UI and GET JSON API |
| `web/` | Vanilla HTML/CSS/JS graph explorer |
| `scripts/benchmark.js` | Fixed 250-note correctness and timing benchmark |
| `scripts/build_demo_data.js` | Regenerates the backend-free static demo from Relate |

The Markdown folder remains the source of truth. The `.rl` file is a derived index and can be rebuilt at any time.

## Safety and boundaries

- Markdown is parsed as data and never executed, imported, or evaluated.
- The browser uses `textContent` for note content and sends a restrictive CSP.
- The server binds to `127.0.0.1`, validates Host and port, and exposes GET-only API routes.
- Cypher values are parameterized. The only interpolated Cypher fragment is a validated integer hop bound.
- File walks ignore `.git`, `node_modules`, and `.threadline`, cap at 5,000 files, and reject files over 1 MiB.
- Search input is capped at 200 characters; graph display is capped at 90 nodes and 300 edges.
- Path queries are bounded to 10 hops; related-note queries to 3 hops.

## Verification

```bash
npm test
npm run benchmark
node --check web/app.js
```

Current local results:

- 12/12 Node built-in tests passed.
- Fixed benchmark: 250 notes, 249/249 links resolved, 0 unresolved links.
- 20 shortest-path queries returned the expected 11-node path.
- Browser-tested search, note selection, backlinks, path highlighting, and persistent reload.
- Static `?demo=1` mode passed root-path and subpath browser checks and matches a fresh Relate build.
- Latest measured timings are in `benchmarks/report.md`; they are local observations, not service-level guarantees.

## Known limitations

- English-oriented heading slugs and tag names.
- No Markdown rendering beyond safe plain-text display.
- One graph store per writer process; the CLI opens and exits per command.
- Relate is an embedded in-memory engine with durable local storage, not a multi-user server.
- The browser graph displays a deterministic subset for large vaults; API queries still cover the full store.
- No automatic file watcher; rerun `threadline index` after editing notes.

## Hackathon status

Threadline is an original project started on 26 November 2026 for the Relate by Neo4j hackathon. AI coding assistants, including Qoder, assisted with implementation, testing, and documentation. The application itself uses no LLM or external API key. The sample notes are bundled demonstration material.

## License

Threadline's original source is MIT licensed. The Relate dependency is Apache-2.0; see its repository for the full license and notices.
