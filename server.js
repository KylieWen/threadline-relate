"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { URL } = require("node:url");
const { openDatabase, searchNotes, listNotes, getNote, shortestPath, relatedNotes, graphData, stats } = require("./lib/graph");

const ROOT = path.join(__dirname, "web");
const STATIC = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/demo-data.json", ["demo-data.json", "application/json; charset=utf-8"]],
]);

function hostAllowed(req) {
  try {
    const parsed = new URL(`http://${req.headers.host || ""}`);
    return ["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname) && parsed.port === String(req.socket.localPort);
  } catch {
    return false;
  }
}

function headers(res, status, type, length) {
  res.writeHead(status, {
    "Content-Type": type,
    "Content-Length": length,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    "Cache-Control": "no-store",
  });
}

function json(res, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  headers(res, status, "application/json; charset=utf-8", body.length);
  res.end(body);
}

function oneParam(url, name, max = 500) {
  const value = url.searchParams.get(name) || "";
  if (value.length > max) throw new Error(`${name} is too long.`);
  return value;
}

function depthParam(url) {
  const value = Number(url.searchParams.get("depth") || 2);
  if (!Number.isInteger(value) || value < 1 || value > 6) throw new Error("Depth must be between 1 and 6.");
  return value;
}

async function startServer({ store = path.join(process.cwd(), ".threadline", "store.rl"), port = 8787 } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Port must be between 0 and 65535.");
  const { db, conn } = openDatabase(store);
  const server = http.createServer((req, res) => {
    try {
      if (!hostAllowed(req)) {
        json(res, 403, { error: "Use the loopback URL printed by Threadline." });
        return;
      }
      const url = new URL(req.url, "http://127.0.0.1");
      if (req.method === "GET" && url.pathname.startsWith("/api/")) {
        if (url.pathname === "/api/stats") json(res, 200, stats(conn));
        else if (url.pathname === "/api/notes") json(res, 200, listNotes(conn));
        else if (url.pathname === "/api/search") json(res, 200, searchNotes(conn, oneParam(url, "q", 200)));
        else if (url.pathname === "/api/note") {
          const notePath = oneParam(url, "path");
          if (!notePath) throw new Error("path is required.");
          json(res, 200, getNote(conn, notePath));
        } else if (url.pathname === "/api/path") {
          const from = oneParam(url, "from");
          const to = oneParam(url, "to");
          if (!from || !to) throw new Error("from and to are required.");
          json(res, 200, shortestPath(conn, from, to, depthParam(url)));
        } else if (url.pathname === "/api/related") {
          const notePath = oneParam(url, "path");
          if (!notePath) throw new Error("path is required.");
          json(res, 200, relatedNotes(conn, notePath, depthParam(url)));
        } else if (url.pathname === "/api/graph") json(res, 200, graphData(conn));
        else json(res, 404, { error: "API route not found." });
        return;
      }
      if (req.method === "GET" && STATIC.has(url.pathname)) {
        const [filename, type] = STATIC.get(url.pathname);
        const body = fs.readFileSync(path.join(ROOT, filename));
        headers(res, 200, type, body.length);
        res.end(body);
        return;
      }
      json(res, 404, { error: "Not found." });
    } catch (error) {
      json(res, 400, { error: error.message });
    }
  });
  server.listen(port, "127.0.0.1", () => console.log(`Threadline: http://127.0.0.1:${server.address().port}`));
  return { server, db, conn };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const portIndex = args.indexOf("--port");
  const storeIndex = args.indexOf("--store");
  startServer({ port: portIndex >= 0 ? Number(args[portIndex + 1]) : 8787, store: storeIndex >= 0 ? args[storeIndex + 1] : undefined }).catch((error) => {
    console.error(`Threadline: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { startServer, hostAllowed };
