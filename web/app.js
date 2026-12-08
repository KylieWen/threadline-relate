"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const state = { notes: new Map(), links: [], selected: null, path: null, searchTimer: null };
  const demoMode = new URLSearchParams(window.location.search).get("demo") === "1";
  let demoData = null;
  if (demoMode) document.querySelector(".local-pill").textContent = "Static demo · sample vault";

  async function ensureDemoData() {
    if (demoData) return;
    const response = await fetch("./demo-data.json");
    if (!response.ok) throw new Error("Static demo data could not be loaded.");
    demoData = await response.json();
  }

  function demoAdjacency() {
    const adjacency = new Map(demoData.notes.map((note) => [note.path, []]));
    for (const link of demoData.links) adjacency.get(link.from)?.push(link.to);
    return adjacency;
  }

  function demoShortestPath(from, to, maxHops = 6) {
    const adjacency = demoAdjacency();
    const queue = [[from]];
    const visited = new Set([from]);
    while (queue.length) {
      const route = queue.shift();
      const current = route[route.length - 1];
      if (current === to) return route.map((notePath) => demoData.notes.find((note) => note.path === notePath));
      if (route.length - 1 >= maxHops) continue;
      for (const next of adjacency.get(current) || []) {
        if (visited.has(next)) continue;
        visited.add(next);
        queue.push([...route, next]);
      }
    }
    return null;
  }

  function demoRelated(notePath, depth = 2) {
    const adjacency = demoAdjacency();
    const reverse = new Map(demoData.notes.map((note) => [note.path, []]));
    for (const link of demoData.links) reverse.get(link.to)?.push(link.from);
    const queue = [[notePath, 0]];
    const visited = new Set([notePath]);
    const result = [];
    while (queue.length) {
      const [current, level] = queue.shift();
      if (level >= depth) continue;
      for (const next of [...(adjacency.get(current) || []), ...(reverse.get(current) || [])]) {
        if (visited.has(next)) continue;
        visited.add(next);
        result.push(demoData.notes.find((note) => note.path === next));
        queue.push([next, level + 1]);
      }
    }
    return result.sort((a, b) => a.path.localeCompare(b.path)).slice(0, 100);
  }

  async function demoApi(path) {
    await ensureDemoData();
    const url = new URL(path, "http://127.0.0.1");
    if (url.pathname === "/api/stats") return demoData.stats;
    if (url.pathname === "/api/notes") return demoData.notes.map(({ path, title, tags }) => ({ path, title, tags }));
    if (url.pathname === "/api/graph") return demoData.links;
    if (url.pathname === "/api/search") {
      const query = (url.searchParams.get("q") || "").toLowerCase();
      if (!query) return [];
      return demoData.notes.filter((note) => note.title.toLowerCase().includes(query) || note.text.toLowerCase().includes(query)).slice(0, 20).map(({ path, title, tags }) => ({ path, title, tags }));
    }
    if (url.pathname === "/api/note") {
      const note = demoData.notes.find((item) => item.path === url.searchParams.get("path"));
      if (!note) throw new Error("Note not found.");
      return note;
    }
    if (url.pathname === "/api/path") {
      const from = url.searchParams.get("from");
      const to = url.searchParams.get("to");
      if (!from || !to) throw new Error("from and to are required.");
      return demoShortestPath(from, to, Number(url.searchParams.get("depth") || 6));
    }
    if (url.pathname === "/api/related") {
      const notePath = url.searchParams.get("path");
      if (!notePath) throw new Error("path is required.");
      return demoRelated(notePath, Number(url.searchParams.get("depth") || 2));
    }
    throw new Error("Unsupported static demo request.");
  }

  async function api(path) {
    if (demoMode) return demoApi(path);
    const response = await fetch(path);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
    return data;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderStats(stats) {
    const target = $("stats");
    target.replaceChildren();
    for (const [key, label] of [["notes", "Notes"], ["links", "Links"], ["tags", "Tags"], ["headings", "Headings"]]) {
      const card = element("div", "stat");
      card.append(element("strong", "", String(stats[key] || 0)), element("span", "", label));
      target.append(card);
    }
  }

  function populateSelect(select, notes) {
    select.replaceChildren();
    for (const note of notes) {
      const option = document.createElement("option");
      option.value = note.path;
      option.textContent = note.title;
      select.append(option);
    }
  }

  function renderGraph() {
    const svg = $("graph");
    svg.replaceChildren();
    const paths = new Set();
    for (const link of state.links) {
      paths.add(link.from);
      paths.add(link.to);
    }
    const notes = [...paths].sort().slice(0, 90).map((notePath) => state.notes.get(notePath)).filter(Boolean);
    const positions = new Map();
    const centerX = 400;
    const centerY = 300;
    notes.forEach((note, index) => {
      const angle = index * 2.399963229728653;
      const radius = 70 + Math.sqrt(index + 1) * 29;
      positions.set(note.path, { x: centerX + Math.cos(angle) * radius * 1.55, y: centerY + Math.sin(angle) * radius });
    });
    const path = state.path || [];
    const highlighted = new Set(path);
    const key = (from, to) => JSON.stringify([from, to]);
    const pathEdges = new Set(path.slice(1).map((to, index) => key(path[index], to)));
    const isPathEdge = (link) => pathEdges.has(key(link.from, link.to));
    // Paint chosen edges last so a reverse link cannot cover the highlight.
    const orderedLinks = state.links.filter((link) => !isPathEdge(link))
      .concat(state.links.filter(isPathEdge));
    for (const link of orderedLinks) {
      const from = positions.get(link.from);
      const to = positions.get(link.to);
      if (!from || !to) continue;
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", from.x);
      line.setAttribute("y1", from.y);
      line.setAttribute("x2", to.x);
      line.setAttribute("y2", to.y);
      if (isPathEdge(link)) line.style.stroke = "#b7f34a";
      svg.append(line);
    }
    for (const note of notes) {
      const position = positions.get(note.path);
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", position.x);
      circle.setAttribute("cy", position.y);
      circle.setAttribute("r", highlighted.has(note.path) ? 11 : 7);
      if (state.selected === note.path || highlighted.has(note.path)) circle.classList.add("active");
      circle.addEventListener("click", () => selectNote(note.path));
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", position.x + 12);
      label.setAttribute("y", position.y + 4);
      label.textContent = note.title.length > 24 ? `${note.title.slice(0, 23)}…` : note.title;
      group.append(circle, label);
      svg.append(group);
    }
    $("graph-count").textContent = `${state.links.length} link${state.links.length === 1 ? "" : "s"}`;
  }

  async function selectNote(notePath) {
    state.selected = notePath;
    renderGraph();
    const target = $("note-detail");
    target.replaceChildren(element("p", "empty", "Loading note…"));
    try {
      const note = await api(`/api/note?path=${encodeURIComponent(notePath)}`);
      target.replaceChildren();
      target.append(element("h3", "", note.title), element("div", "path", note.path));
      const tags = element("div", "tag-list");
      for (const tag of note.tags || []) tags.append(element("span", "tag", `#${tag}`));
      target.append(tags, element("pre", "", note.text));
      const links = element("ul", "link-list");
      for (const outgoing of note.outgoing || []) {
        const item = element("li", "", `→ ${outgoing}`);
        item.addEventListener("click", () => selectNote(outgoing));
        item.style.cursor = "pointer";
        links.append(item);
      }
      for (const incoming of note.incoming || []) {
        const item = element("li", "", `← ${incoming}`);
        item.addEventListener("click", () => selectNote(incoming));
        item.style.cursor = "pointer";
        links.append(item);
      }
      target.append(links);
      $("path-from").value = note.path;
    } catch (error) {
      target.replaceChildren(element("p", "empty", error.message));
    }
  }

  async function search(query) {
    const target = $("search-results");
    if (!query.trim()) {
      target.replaceChildren(element("p", "empty", "Type to search your indexed notes."));
      return;
    }
    try {
      const rows = await api(`/api/search?q=${encodeURIComponent(query.trim())}`);
      target.replaceChildren();
      if (!rows.length) target.append(element("p", "empty", "No matching notes."));
      for (const row of rows) {
        const button = element("button", "result");
        button.append(element("strong", "", row.title), element("small", "", row.path));
        button.addEventListener("click", () => selectNote(row.path));
        target.append(button);
      }
    } catch (error) {
      target.replaceChildren(element("p", "empty", error.message));
    }
  }

  $("search").addEventListener("input", (event) => {
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(() => search(event.target.value), 150);
  });

  $("path-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const from = $("path-from").value;
    const to = $("path-to").value;
    const target = $("path-result");
    target.textContent = "Tracing…";
    try {
      const result = await api(`/api/path?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&depth=6`);
      state.path = result ? result.map((node) => node.path) : [];
      renderGraph();
      target.textContent = result ? result.map((node) => node.title).join(" → ") : "No path within six links.";
      if (result?.length) await selectNote(result[0].path);
    } catch (error) {
      target.textContent = error.message;
    }
  });

  async function initialize() {
    try {
      const [stats, links] = await Promise.all([api("/api/stats"), api("/api/graph")]);
      renderStats(stats);
      state.links = links;
      const paths = new Set();
      for (const link of links) {
        paths.add(link.from);
        paths.add(link.to);
        state.notes.set(link.from, { path: link.from, title: link.fromTitle });
        state.notes.set(link.to, { path: link.to, title: link.toTitle });
      }
      const all = await api("/api/notes");
      state.notes = new Map(all.map((note) => [note.path, note]));
      const notes = [...state.notes.values()].sort((a, b) => a.title.localeCompare(b.title));
      populateSelect($("path-from"), notes);
      populateSelect($("path-to"), notes);
      renderGraph();
      if (notes.length) await selectNote(notes[0].path);
      const params = new URLSearchParams(window.location.search);
      const from = params.get("from");
      const to = params.get("to");
      if (from && to && state.notes.has(from) && state.notes.has(to)) {
        $("path-from").value = from;
        $("path-to").value = to;
        $("path-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      }
    } catch (error) {
      $("stats").textContent = error.message;
    }
  }

  initialize();
})();
