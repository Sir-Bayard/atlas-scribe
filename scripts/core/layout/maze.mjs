/**
 * A labyrinth: a maze of passages cut in the rock on a grid of cells (each cell a passage w squares wide, a square of
 * rock between cells), carved as a perfect maze then braided (some dead ends opened into a neighbor, so there are loops
 * and more than one way); a lair at its heart, small rooms here and there in it, an entrance room at its edge; and
 * shifting doors: marked doors in two groups, one shut while the other is open, every room still reached from the
 * entrance whichever group is shut. Laid out as dungeon.mjs's layDungeon lays a graph (its rooms, corridors, doors,
 * zones and notes), for layUnderground to carve. Squares are the plan's; from the stream given. Pure.
 */

import { roomNamer, the } from "./dungeon.mjs";

/** How much of a maze's dead ends are opened into a neighbor (its loops), and how many shifting doors in each group. */
export const MAZE = { braid: 0.5, shifting: 4 };

/** A lair's name in a maze, by theme (a maze's heart). */
const HEARTS = { crypt: "The Heart of the Tombs", prison: "The Pit at the Center", temple: "The Hidden Sanctum", sewer: "The Great Sump", mine: "The Deepest Stope", vault: "The Core Vault" };

/**
 * The maze laid out in the box [x0, y0, x1, y1] (whole squares). size: "lair", "complex", "sprawling" or "mega" (its
 * heart bigger and its rooms more as it grows); wide: passages two squares; secrets: "none", "some" (one room behind a
 * secret door) or "many" (every room); shifting: doors in each group; names: the dungeon's room names (roomNamer). Returns { rooms: [{ id, role, name, rect, shape,
 * poly }], corridors: [{ kind: "open", cells: [[x, y]], wide: 1 }], doors: [{ a, b, kind, room, shift? }], zones: [],
 * rubble: [], theme, notes, roomNotes, missing: 0, maze: { cells: [cols, rows], loops } }, or null when it doesn't fit.
 */
export function layMaze(box, r, { theme = "crypt", size = "complex", wide = false, secrets = "some", shifting = MAZE.shifting, names = roomNamer() } = {}) {
  const [bx0, by0, bx1, by1] = box.map(Math.round);
  const w = wide ? 2 : 1, p = w + 1;
  const cols = Math.floor((bx1 - bx0 - 1) / p), rows = Math.floor((by1 - by0 - 1) / p);
  if (cols < 6 || rows < 6) return null;
  // (the maze centered in the box)
  const ox = bx0 + Math.floor((bx1 - bx0 - (cols * p + 1)) / 2), oy = by0 + Math.floor((by1 - by0 - (rows * p + 1)) / 2);
  const cellAt = (i, j) => [ox + 1 + i * p, oy + 1 + j * p];
  const key = (i, j) => j * cols + i;
  // Rooms take blocks of cells: the heart in the middle, the entrance at an edge, small rooms between
  const taken = new Int32Array(cols * rows).fill(-1);
  const rooms = [];
  const addRoom = (role, i0, j0, ci, cj, name) => {
    for (let j = j0; j < j0 + cj; j++) for (let i = i0; i < i0 + ci; i++) taken[key(i, j)] = rooms.length;
    const [x0, y0] = cellAt(i0, j0), x1 = cellAt(i0 + ci - 1, 0)[0] + w, y1 = cellAt(0, j0 + cj - 1)[1] + w;
    const rect = [x0, y0, x1, y1];
    rooms.push({ id: `m${rooms.length}`, role, name, rect, shape: "rect", poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], cells: [i0, j0, ci, cj] });
  };
  // (the heart a cell smaller where the maze is too small to keep it clear of the entrance by two cells, the entrance
  // and a passage between; no maze when it would be smaller than two)
  const heart = Math.min({ lair: 2, complex: 3, sprawling: 3, mega: 4 }[size] ?? 3, cols - 6, rows - 6);
  if (heart < 2) return null;
  const hi = Math.floor((cols - heart) / 2), hj = Math.floor((rows - heart) / 2);
  addRoom("goal", hi, hj, heart, heart, HEARTS[theme] ?? names.name("goal", theme));
  // (the entrance: two cells by two on an edge's middle, by the seed)
  const edge = r.int(4);
  const ei = edge === 0 ? 0 : edge === 1 ? cols - 2 : Math.floor(cols / 2) - 1, ej = edge === 2 ? 0 : edge === 3 ? rows - 2 : Math.floor(rows / 2) - 1;
  addRoom("entrance", ei, ej, 2, 2, names.name("entrance", theme));
  const want = { lair: 1, complex: 3, sprawling: 5, mega: 7 }[size] ?? 3;
  const sides = ["shrine", "store", "cells", "quarters"];
  for (let t = 0; t < 60 && rooms.length < want + 2; t++) {
    const ci = 2, cj = 2, i0 = r.int(cols - ci + 1), j0 = r.int(rows - cj + 1);
    // (clear of the other rooms by a cell all around)
    let clear = true;
    for (let j = j0 - 1; j <= j0 + cj && clear; j++) for (let i = i0 - 1; i <= i0 + ci && clear; i++) if (i >= 0 && j >= 0 && i < cols && j < rows && taken[key(i, j)] >= 0) clear = false;
    if (!clear) continue;
    const role = sides[(rooms.length - 2) % sides.length];
    // (a second room of a kind told apart: the Second Storeroom)
    const again = rooms.filter((q) => q.role === role).length, base = names.name(role, theme);
    addRoom(role, i0, j0, ci, cj, again ? `${["", "Second", "Third", "Fourth"][again] ?? "Another"} ${base.replace(/^The /, "")}`.replace(/^/, /^The /.test(base) ? "The " : "") : base);
  }
  // The maze itself: a perfect maze over the free cells (a walk that backs up at dead ends), then braided
  const open = new Map(); // (k -> Set of neighbor keys joined)
  const free = (i, j) => i >= 0 && j >= 0 && i < cols && j < rows && taken[key(i, j)] < 0;
  const nbrs = (i, j) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => [i + di, j + dj]).filter(([a, b]) => free(a, b));
  const join = (a, b) => { if (!open.has(a)) open.set(a, new Set()); if (!open.has(b)) open.set(b, new Set()); open.get(a).add(b); open.get(b).add(a); };
  const seen = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (!free(i, j) || seen[key(i, j)]) continue;
    const stack = [[i, j]];
    seen[key(i, j)] = 1;
    if (!open.has(key(i, j))) open.set(key(i, j), new Set());
    while (stack.length) {
      const [ci, cj] = stack[stack.length - 1];
      const next = nbrs(ci, cj).filter(([a, b]) => !seen[key(a, b)]);
      if (!next.length) { stack.pop(); continue; }
      const [ni, nj] = next[r.int(next.length)];
      seen[key(ni, nj)] = 1;
      join(key(ci, cj), key(ni, nj));
      stack.push([ni, nj]);
    }
  }
  // (each separate part of the maze, where rooms cut it, joined to the next by a wall cut between them)
  const partOf = new Int32Array(cols * rows).fill(-1);
  let parts = 0;
  for (const k of open.keys()) {
    if (partOf[k] >= 0) continue;
    const st = [k];
    partOf[k] = parts;
    while (st.length) for (const n of open.get(st.pop())) if (partOf[n] < 0) { partOf[n] = parts; st.push(n); }
    parts++;
  }
  for (let guard = 0; guard < cols * rows && parts > 1; guard++) {
    let joined = false;
    for (let j = 0; j < rows && !joined; j++) for (let i = 0; i < cols && !joined; i++) {
      if (!free(i, j)) continue;
      for (const [a, b] of nbrs(i, j)) if (partOf[key(a, b)] !== partOf[key(i, j)]) {
        const from = partOf[key(a, b)], to = partOf[key(i, j)];
        join(key(i, j), key(a, b));
        for (let k = 0; k < partOf.length; k++) if (partOf[k] === from) partOf[k] = to;
        parts--; joined = true; break;
      }
    }
    if (!joined) break;
  }
  // (braided: a share of the dead ends opened into a neighbor, a dead end's first)
  let loops = 0;
  const dead = [...open.keys()].filter((k) => open.get(k).size === 1);
  for (const k of dead) {
    if (open.get(k).size !== 1 || !r.chance(MAZE.braid)) continue;
    const i = k % cols, j = (k - i) / cols;
    const opts = nbrs(i, j).map(([a, b]) => key(a, b)).filter((n) => !open.get(k).has(n));
    if (!opts.length) continue;
    const ends = opts.filter((n) => open.get(n)?.size === 1);
    join(k, (ends.length ? ends : opts)[r.int((ends.length ? ends : opts).length)]);
    loops++;
  }
  // Each room's doors: the heart on every side it has a maze cell beside, the others on one or two sides
  const doors = [], doorOf = [];
  const roomDoor = (q, i, j, side) => {
    // (a door in the room's wall facing maze cell (i, j), across the passage's width)
    const [x, y] = cellAt(i, j);
    if (side === "left") return { a: [q.rect[0], y], b: [q.rect[0], y + w] };
    if (side === "right") return { a: [q.rect[2], y], b: [q.rect[2], y + w] };
    if (side === "top") return { a: [x, q.rect[1]], b: [x + w, q.rect[1]] };
    return { a: [x, q.rect[3]], b: [x + w, q.rect[3]] };
  };
  const linkCells = [];
  rooms.forEach((q, n) => {
    const [i0, j0, ci, cj] = q.cells, outs = [];
    for (let j = j0; j < j0 + cj; j++) { if (free(i0 - 1, j)) outs.push([i0 - 1, j, "left"]); if (free(i0 + ci, j)) outs.push([i0 + ci, j, "right"]); }
    for (let i = i0; i < i0 + ci; i++) { if (free(i, j0 - 1)) outs.push([i, j0 - 1, "top"]); if (free(i, j0 + cj)) outs.push([i, j0 + cj, "bottom"]); }
    if (!outs.length) return;
    // (the heart from each side it can be entered; a small room or the entrance from one or two sides)
    const pick = [];
    if (q.role === "goal") for (const side of ["left", "right", "top", "bottom"]) { const s = outs.filter((o) => o[2] === side); if (s.length) pick.push(s[r.int(s.length)]); }
    else { pick.push(outs[r.int(outs.length)]); if (q.role === "entrance" || r.chance(0.4)) { const o2 = outs.filter((o) => o[2] !== pick[0][2]); if (o2.length) pick.push(o2[r.int(o2.length)]); } }
    for (const [i, j, side] of pick) { doors.push({ ...roomDoor(q, i, j, side), kind: "door", room: q.id }); linkCells.push({ room: n, cell: key(i, j), at: [i, j, side] }); }
  });
  // Shifting doors: on passages between cells (not a room's), in two groups; each added only where, with its group
  // shut, every room is still reached from the entrance
  const cut = (a, b) => `${Math.min(a, b)}|${Math.max(a, b)}`;
  const reachAll = (shut) => {
    const start = linkCells.find((l) => rooms[l.room].role === "entrance");
    if (!start) return false;
    const seenC = new Set([start.cell]), st = [start.cell];
    while (st.length) { const k = st.pop(); for (const n of open.get(k) ?? []) if (!shut.has(cut(k, n)) && !seenC.has(n)) { seenC.add(n); st.push(n); } }
    return rooms.every((q, n) => q.role === "entrance" || linkCells.some((l) => l.room === n && seenC.has(l.cell)));
  };
  const edges = [];
  for (const [k, ns] of open) for (const n of ns) if (k < n) edges.push([k, n]);
  for (let i = edges.length - 1; i > 0; i--) { const j = r.int(i + 1); [edges[i], edges[j]] = [edges[j], edges[i]]; }
  const groups = { A: new Set(), B: new Set() };
  if (!reachAll(new Set())) return null;
  for (const [a, b] of edges) {
    if (groups.A.size >= shifting && groups.B.size >= shifting) break;
    const g = groups.A.size <= groups.B.size ? "A" : "B";
    if (groups[g].size >= shifting) continue;
    const trial = new Set([...groups[g], cut(a, b)]);
    // (never two shifting doors at one cell: a cell shut on both sides is a cell lost)
    const near = [...groups.A, ...groups.B].some((c) => c.split("|").some((x) => +x === a || +x === b));
    if (!near && reachAll(trial)) groups[g].add(cut(a, b));
  }
  // The floor: every passage cell and every cut between joined cells; a shifting door across its cut
  const cells = [];
  const sq = (x, y) => cells.push([x, y]);
  for (const k of open.keys()) {
    const i = k % cols, j = (k - i) / cols, [x, y] = cellAt(i, j);
    for (let dy = 0; dy < w; dy++) for (let dx = 0; dx < w; dx++) sq(x + dx, y + dy);
  }
  for (const [a, b] of edges) {
    const ai = a % cols, aj = (a - ai) / cols, bi = b % cols, bj = (b - bi) / cols;
    const [x, y] = cellAt(Math.min(ai, bi), Math.min(aj, bj));
    const g = groups.A.has(cut(a, b)) ? "A" : groups.B.has(cut(a, b)) ? "B" : null;
    if (ai !== bi) {
      for (let dy = 0; dy < w; dy++) sq(x + w, y + dy);
      if (g) doors.push({ a: [x + w, y], b: [x + w, y + w], kind: "shift", shift: g, room: null });
    } else {
      for (let dx = 0; dx < w; dx++) sq(x + dx, y + w);
      if (g) doors.push({ a: [x, y + w], b: [x + w, y + w], kind: "shift", shift: g, room: null });
    }
  }
  const kept = doors;
  // (the squares just outside each room's doors, joining it to the maze)
  for (const l of linkCells) {
    const q = rooms[l.room], [i, j, side] = l.at, [x, y] = cellAt(i, j);
    for (let d = 0; d < w; d++) {
      if (side === "left") for (let xx = x + w; xx < q.rect[0]; xx++) sq(xx, y + d);
      if (side === "right") for (let xx = q.rect[2]; xx < x; xx++) sq(xx, y + d);
      if (side === "top") for (let yy = y + w; yy < q.rect[1]; yy++) sq(x + d, yy);
      if (side === "bottom") for (let yy = q.rect[3]; yy < y; yy++) sq(x + d, yy);
    }
  }
  // Secrets: none; one small room's door secret ("some"); every small room's ("many")
  const small = rooms.filter((q) => q.role !== "goal" && q.role !== "entrance");
  const hide = secrets === "many" ? small : secrets === "some" && small.length ? [small[r.int(small.length)]] : [];
  for (const q of hide) for (const d of kept.filter((x) => x.room === q.id)) d.kind = "secret";
  const notes = [], roomNotes = Object.fromEntries(rooms.map((q) => [q.id, []]));
  const shifts = groups.A.size + groups.B.size;
  notes.push(`A maze of ${cols} by ${rows} cells, ${loops} of its dead ends opened into loops, with ${the(rooms[0].name)} at its center.`);
  if (shifts) notes.push(`Shifting doors stand in ${shifts} of its passages, in two groups: one group shut while the other is open, every room reached either way. Shift the Maze in the window swaps them.`);
  for (const q of hide) roomNotes[q.id].push("Behind a secret door.");
  return { rooms: rooms.map(({ cells: _c, ...q }) => q), corridors: [{ a: rooms[1]?.id, b: rooms[0].id, kind: "open", cells, wide: 1, span: w }], doors: kept, zones: [], rubble: [], theme, notes, roomNotes, missing: 0, maze: { cells: [cols, rows], loops, shifting: shifts } };
}
