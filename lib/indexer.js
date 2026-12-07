"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { parseMarkdown } = require("./markdown");

const IGNORED = new Set([".git", "node_modules", ".threadline"]);
const MAX_FILES = 5000;
const MAX_FILE_BYTES = 1024 * 1024;

async function walkMarkdown(root) {
  const files = [];
  async function visit(directory) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith(".") && entry.name !== ".hidden") continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED.has(entry.name)) await visit(full);
      } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
        files.push(full);
        if (files.length > MAX_FILES) throw new Error(`Markdown file limit exceeded (${MAX_FILES}).`);
      }
    }
  }
  await visit(root);
  return files;
}

function buildLookup(notes) {
  const lookup = new Map();
  for (const note of notes) {
    lookup.set(note.path.toLowerCase(), note.path);
    lookup.set(path.posix.basename(note.path).toLowerCase(), note.path);
    lookup.set(note.title.toLowerCase(), note.path);
  }
  return lookup;
}

function resolveWiki(from, raw, lookup) {
  const target = raw.split("#", 1)[0].trim().replace(/\\/g, "/");
  if (!target) return null;
  const direct = lookup.get(target.toLowerCase());
  if (direct) return direct;
  const relative = path.posix.normalize(path.posix.join(path.posix.dirname(from), target));
  const resolved = /\.md$/i.test(relative) ? relative : `${relative}.md`;
  return lookup.get(resolved.toLowerCase()) || null;
}

async function indexDirectory(root) {
  const absoluteRoot = path.resolve(root);
  const stat = await fs.stat(absoluteRoot);
  if (!stat.isDirectory()) throw new Error("Notes path must be a directory.");
  const files = await walkMarkdown(absoluteRoot);
  const notes = [];
  for (const file of files) {
    const info = await fs.stat(file);
    if (info.size > MAX_FILE_BYTES) throw new Error(`Markdown file is too large: ${path.relative(absoluteRoot, file)}`);
    const relative = path.relative(absoluteRoot, file).replace(/\\/g, "/");
    notes.push(parseMarkdown(relative, await fs.readFile(file, "utf8")));
  }
  notes.sort((a, b) => a.path.localeCompare(b.path));
  const lookup = buildLookup(notes);
  const links = [];
  const unresolved = [];
  for (const note of notes) {
    for (const link of note.links) {
      const to = link.kind === "wiki" ? resolveWiki(note.path, link.raw, lookup) : lookup.get(link.raw.toLowerCase());
      if (to && to !== note.path) links.push({ from: note.path, to });
      else if (!to) unresolved.push({ from: note.path, target: link.raw });
    }
  }
  links.sort((a, b) => `${a.from}\0${a.to}`.localeCompare(`${b.from}\0${b.to}`));
  const uniqueLinks = links.filter((link, index) => index === 0 || link.from !== links[index - 1].from || link.to !== links[index - 1].to);
  return {
    root: absoluteRoot,
    notes,
    links: uniqueLinks,
    unresolved,
    stats: {
      notes: notes.length,
      links: uniqueLinks.length,
      tags: new Set(notes.flatMap((note) => note.tags)).size,
      headings: notes.reduce((sum, note) => sum + note.headings.length, 0),
      unresolved: unresolved.length,
    },
  };
}

module.exports = { indexDirectory, MAX_FILES, MAX_FILE_BYTES };
