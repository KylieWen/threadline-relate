"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { Database } = require("@relate/relate");

function openDatabase(storePath, options = {}) {
  if (storePath !== ":memory:") {
    const parent = path.dirname(path.resolve(storePath));
    fs.mkdirSync(parent, { recursive: true });
  }
  const db = Database.open(storePath, options);
  return { db, conn: db.connect() };
}

function replaceIndex(conn, index) {
  conn.begin();
  try {
    conn.query("MATCH (n) DETACH DELETE n");
    conn.query(
      "UNWIND $rows AS row CREATE (n:Note {path: row.path, title: row.title, text: row.text, tags: row.tags, headings: row.headings})",
      { rows: index.notes.map((note) => ({ ...note, headings: note.headings.map((heading) => heading.text) })) },
    );
    const tags = [];
    const headings = [];
    for (const note of index.notes) {
      for (const tag of note.tags) tags.push({ note: note.path, tag });
      for (const heading of note.headings) headings.push({ note: note.path, text: heading.text, slug: heading.slug, level: heading.level });
    }
    if (tags.length) {
      conn.query(
        "UNWIND $rows AS row MATCH (n:Note {path: row.note}) MERGE (t:Tag {name: row.tag}) CREATE (n)-[:HAS_TAG]->(t)",
        { rows: tags },
      );
    }
    if (headings.length) {
      conn.query(
        "UNWIND $rows AS row MATCH (n:Note {path: row.note}) CREATE (n)-[:HAS_HEADING]->(:Heading {text: row.text, slug: row.slug, level: row.level})",
        { rows: headings },
      );
    }
    if (index.links.length) {
      conn.query(
        "UNWIND $rows AS row MATCH (a:Note {path: row.from}), (b:Note {path: row.to}) CREATE (a)-[:LINKS_TO]->(b)",
        { rows: index.links },
      );
    }
    conn.commit();
  } catch (error) {
    conn.rollback();
    throw error;
  }
}

function searchNotes(conn, query, limit = 20) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  return conn.query(
    "MATCH (n:Note) WHERE toLower(n.title) CONTAINS $q OR toLower(n.text) CONTAINS $q RETURN n.path AS path, n.title AS title, n.tags AS tags ORDER BY n.path LIMIT $limit",
    { q, limit },
  ).rows;
}

function getNote(conn, notePath) {
  const row = conn.query(
    "MATCH (n:Note {path: $path}) RETURN n.path AS path, n.title AS title, n.text AS text, n.tags AS tags, [(n)-[:LINKS_TO]->(m) | m.path] AS outgoing, [(m)-[:LINKS_TO]->(n) | m.path] AS incoming",
    { path: notePath },
  ).single();
  return row;
}

function shortestPath(conn, from, to, maxHops = 6) {
  if (!Number.isInteger(maxHops) || maxHops < 1 || maxHops > 10) throw new Error("Path depth must be between 1 and 10.");
  const result = conn.query(
    "MATCH (a:Note {path: $from}), (b:Note {path: $to}) MATCH p = shortestPath((a)-[:LINKS_TO*.." + maxHops + "]-(b)) RETURN p",
    { from, to },
  );
  if (!result.rows.length) return null;
  const items = result.rows[0].p;
  return items.filter((item) => item.kind === "node").map((node) => ({ path: node.properties.path, title: node.properties.title }));
}

function relatedNotes(conn, notePath, depth = 2) {
  if (!Number.isInteger(depth) || depth < 1 || depth > 3) throw new Error("Related depth must be between 1 and 3.");
  return conn.query(
    "MATCH (a:Note {path: $path})-[*1.." + depth + "]-(b:Note) RETURN DISTINCT b.path AS path, b.title AS title ORDER BY b.path LIMIT 100",
    { path: notePath },
  ).rows;
}

function graphData(conn, limit = 300) {
  return conn.query(
    "MATCH (a:Note)-[r:LINKS_TO]->(b:Note) RETURN a.path AS from, a.title AS fromTitle, b.path AS to, b.title AS toTitle ORDER BY a.path, b.path LIMIT $limit",
    { limit },
  ).rows;
}

function listNotes(conn, limit = 5000) {
  return conn.query("MATCH (n:Note) RETURN n.path AS path, n.title AS title, n.tags AS tags ORDER BY n.path LIMIT $limit", { limit }).rows;
}

function stats(conn) {
  return conn.query(
    "MATCH (n:Note) OPTIONAL MATCH (n)-[r:LINKS_TO]->() OPTIONAL MATCH (n)-[:HAS_TAG]->(t:Tag) OPTIONAL MATCH (n)-[:HAS_HEADING]->(h:Heading) RETURN count(DISTINCT n) AS notes, count(DISTINCT r) AS links, count(DISTINCT t) AS tags, count(DISTINCT h) AS headings",
  ).single();
}

module.exports = { openDatabase, replaceIndex, searchNotes, listNotes, getNote, shortestPath, relatedNotes, graphData, stats };
