"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const { startServer } = require("../server");
const { replaceIndex } = require("../lib/graph");

async function fixture(t) {
  const { server, db, conn } = await startServer({ store: ":memory:", port: 0 });
  replaceIndex(conn, {
    notes: [
      { path: "A.md", title: "Alpha", text: "local alpha", tags: ["one"], headings: [] },
      { path: "B.md", title: "Beta", text: "local beta", tags: [], headings: [] },
    ],
    links: [{ from: "A.md", to: "B.md" }],
  });
  db.checkpoint();
  await once(server, "listening");
  const port = server.address().port;
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { port };
}

test("serves graph APIs and security headers on loopback", async (t) => {
  const { port } = await fixture(t);
  const response = await fetch(`http://127.0.0.1:${port}/api/stats`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("content-security-policy"), /default-src 'self'/);
  assert.deepEqual(await response.json(), { notes: 2, links: 1, tags: 1, headings: 0 });
  const notes = await (await fetch(`http://127.0.0.1:${port}/api/notes`)).json();
  assert.equal(notes.length, 2);
  const search = await (await fetch(`http://127.0.0.1:${port}/api/search?q=beta`)).json();
  assert.equal(search[0].path, "B.md");
  const note = await (await fetch(`http://127.0.0.1:${port}/api/note?path=A.md`)).json();
  assert.deepEqual(note.outgoing, ["B.md"]);
  const pathResult = await (await fetch(`http://127.0.0.1:${port}/api/path?from=A.md&to=B.md`)).json();
  assert.deepEqual(pathResult.map((node) => node.path), ["A.md", "B.md"]);
  const graph = await (await fetch(`http://127.0.0.1:${port}/api/graph`)).json();
  assert.equal(graph.length, 1);
});

test("rejects foreign Host headers and write methods", async (t) => {
  const { port } = await fixture(t);
  const status = await new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: "/api/stats", headers: { Host: "evil.example" } }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    });
    req.on("error", reject);
    req.end();
  });
  assert.equal(status, 403);
  const post = await fetch(`http://127.0.0.1:${port}/api/stats`, { method: "POST" });
  assert.equal(post.status, 404);
});
