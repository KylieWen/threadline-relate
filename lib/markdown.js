"use strict";

const path = require("node:path");

function slugify(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function resolveLocalLink(fromPath, rawTarget) {
  const target = safeDecode(rawTarget.split("#", 1)[0].split("?", 1)[0].trim());
  if (!target || /^(?:[a-z]+:|\/\/)/i.test(target)) return null;
  const withoutAnchor = target.replace(/\\/g, "/");
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(fromPath), withoutAnchor));
  if (resolved.startsWith("../") || resolved === "..") return null;
  return /\.md$/i.test(resolved) ? resolved : `${resolved}.md`;
}

function parseMarkdown(filePath, content) {
  const normalizedPath = filePath.replace(/\\/g, "/").replace(/^\.\//, "");
  const headings = [];
  const links = [];
  const tags = new Set();
  const titleMatch = content.match(/^#\s+(.+?)\s*#*\s*$/m);
  for (const match of content.matchAll(/^(#{1,6})\s+(.+?)\s*#*\s*$/gm)) {
    headings.push({ level: match[1].length, text: match[2].trim(), slug: slugify(match[2]) });
  }
  for (const match of content.matchAll(/\[\[([^\]]+)\]\]/g)) {
    const target = match[1].split("|", 1)[0].trim();
    if (target) links.push({ raw: target, kind: "wiki" });
  }
  for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const resolved = resolveLocalLink(normalizedPath, match[1]);
    if (resolved) links.push({ raw: resolved, kind: "markdown" });
  }
  for (const match of content.matchAll(/(?:^|\s)#([A-Za-z][\w/-]*)/g)) tags.add(match[1].replace(/\/$/, ""));
  const basename = path.posix.basename(normalizedPath, path.posix.extname(normalizedPath));
  return {
    path: normalizedPath,
    title: titleMatch ? titleMatch[1].trim() : basename,
    headings,
    tags: [...tags].sort(),
    links,
    text: content,
  };
}

module.exports = { parseMarkdown, resolveLocalLink, slugify };
