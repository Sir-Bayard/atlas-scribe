/**
 * Caves and dungeons on a battle map (an area of class cave or dungeon): solid rock with its open ground carved out.
 * A cave by cellular automata (random rock smoothed by its neighbors until passages and chambers form, its largest
 * open part kept, its outline rounded); a dungeon by binary space partition (the area split in two again and again,
 * a room in each part, the parts' rooms joined by corridors, a door where a corridor meets a room). Their floors are
 * then worn by wave function collapse: cracks, rubble, moss and puddles in patches that fit their neighbors. Squares
 * are the plan's; pure: runs anywhere.
 */
import { bbox, distanceToPath, pointInPolygon, polygonsOverlap, shapeToPolygon } from "../geom.mjs";
import { union, difference, intersect, signedArea } from "../lots/poly.mjs";
import { simplify } from "./battle.mjs";
import { THEMES, SCALES, DEEPER, missionGraph, wingGraph, layDungeon, furnitureFor, roleKind, nameOf, roomNamer, the } from "./dungeon.mjs";
import { alongWalls } from "./castle.mjs";
import { layMaze } from "./maze.mjs";
import { placeTraps } from "./traps.mjs";
import { placeSetPieces } from "./setpieces.mjs";
import { layCave } from "./cave.mjs";
import { aditOf, mineWorks, roughWalls, spoilHeap } from "./mine.mjs";

/** The wear a floor square can have, how often, and which may lie beside which (every kind beside clean ground). */
export const WEAR = {
  clean: { weight: 24, next: ["clean", "crack", "rubble", "moss", "puddle"] },
  crack: { weight: 2, next: ["clean", "crack", "rubble"] },
  rubble: { weight: 1.5, next: ["clean", "crack", "rubble"] },
  moss: { weight: 2, next: ["clean", "moss", "puddle"] },
  puddle: { weight: 1, next: ["clean", "moss", "puddle"] },
};
const KINDS = Object.keys(WEAR);

/** Rounds a ring's corners (Chaikin's cutting, twice), for a cave's outline. */
function rounded(ring, times = 2) {
  let pts = ring;
  for (let t = 0; t < times; t++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    pts = out;
  }
  return pts;
}

/**
 * A closed ring with points closer than tol to the line between their neighbors dropped (Douglas-Peucker on its two
 * halves, split at the point farthest from its first), so its walls are hundreds of pieces, not thousands.
 */
function simplifyRing(ring, tol) {
  if (ring.length < 8) return ring;
  let far = 1, d = -1;
  for (let i = 1; i < ring.length; i++) { const e = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (e > d) { d = e; far = i; } }
  const a = simplify(ring.slice(0, far + 1), tol), b = simplify([...ring.slice(far), ring[0]], tol);
  const out = [...a.slice(0, -1), ...b.slice(0, -1)];
  return out.length >= 3 ? out : ring;
}

/** The cells of a grid (open[j][i] true) as polygons: the open ground's outlines, each hole a ring of its own. */
function cellsToRings(open, x0, y0, cell) {
  const ny = open.length, nx = open[0]?.length ?? 0;
  const isOpen = (i, j) => j >= 0 && j < ny && i >= 0 && i < nx && !!open[j][i];
  // (every side of an open cell facing a closed one, going around the cell clockwise as the map is drawn, y down:
  // the open ground on each edge's right; edges from each corner)
  const from = new Map(), edges = [];
  const K = (x, y) => y * (nx + 2) + x;
  const add = (ax, ay, bx, by) => { const e = { ax, ay, bx, by, used: false }; edges.push(e); const k = K(ax, ay); if (!from.has(k)) from.set(k, []); from.get(k).push(e); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!open[j][i]) continue;
    if (!isOpen(i, j - 1)) add(i, j, i + 1, j);
    if (!isOpen(i + 1, j)) add(i + 1, j, i + 1, j + 1);
    if (!isOpen(i, j + 1)) add(i + 1, j + 1, i, j + 1);
    if (!isOpen(i - 1, j)) add(i, j + 1, i, j);
  }
  // Each ring followed edge to edge; where two leave one corner (cells touching only there), the right turn, so cells
  // that touch at a corner stay apart, as the floor's four-way joins have them
  const rings = [];
  for (const e0 of edges) {
    if (e0.used) continue;
    const pts = [];
    let e = e0;
    while (e && !e.used) {
      e.used = true;
      pts.push([e.ax, e.ay]);
      const dx = e.bx - e.ax, dy = e.by - e.ay;
      const next = (from.get(K(e.bx, e.by)) ?? []).filter((q) => !q.used);
      const turn = (q) => { const qx = q.bx - q.ax, qy = q.by - q.ay; return qx === -dy && qy === dx ? 0 : qx === dx && qy === dy ? 1 : 2; };
      e = next.sort((a, b) => turn(a) - turn(b))[0];
    }
    // (corners only: points in a straight line dropped)
    const ring = pts.filter((p, k) => { const a = pts[(k - 1 + pts.length) % pts.length], b = pts[(k + 1) % pts.length]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) !== 0; });
    if (ring.length >= 3) rings.push(ring.map(([x, y]) => [x0 + x * cell, y0 + y * cell]));
  }
  return rings;
}

/**
 * A cave's open ground: a grid of cells (cell squares) over the area, about fill of them rock at first, smoothed steps
 * times (a cell is rock when five or more of the nine around it are), the area's edge kept rock, the largest open part
 * kept. Returns { open, x0, y0, cell }.
 */
export function caveCells(poly, r, { cell = 0.5, fill = 0.46, steps = 5 } = {}) {
  const [bx0, by0, bx1, by1] = bbox(poly);
  const nx = Math.max(3, Math.ceil((bx1 - bx0) / cell)), ny = Math.max(3, Math.ceil((by1 - by0) / cell));
  // (which cells are the area's edge, worked out once)
  const edges = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => i <= 1 || j <= 1 || i >= nx - 2 || j >= ny - 2 || !pointInPolygon([bx0 + (i + 0.5) * cell, by0 + (j + 0.5) * cell], poly)));
  const edge = (i, j) => edges[j][i];
  let rock = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => edge(i, j) || r.next() < fill));
  for (let s = 0; s < steps; s++) {
    const next = rock.map((row) => row.slice());
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (edge(i, j)) { next[j][i] = true; continue; }
      let n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) n += rock[j + dj]?.[i + di] ?? true ? 1 : 0;
      next[j][i] = n >= 5;
    }
    rock = next;
  }
  // (only the largest open part: no sealed pockets nobody can reach)
  const seen = Array.from({ length: ny }, () => new Array(nx).fill(-1));
  let best = -1, bestN = 0, label = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (rock[j][i] || seen[j][i] >= 0) continue;
    let n = 0;
    const stack = [[i, j]];
    seen[j][i] = label;
    while (stack.length) {
      const [a, b] = stack.pop();
      n++;
      for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = a + da, d = b + db;
        if (c >= 0 && d >= 0 && c < nx && d < ny && !rock[d][c] && seen[d][c] < 0) { seen[d][c] = label; stack.push([c, d]); }
      }
    }
    if (n > bestN) { bestN = n; best = label; }
    label++;
  }
  const open = seen.map((row) => row.map((v) => v === best && best >= 0));
  return { open, x0: bx0, y0: by0, cell };
}

/**
 * A dungeon's rooms and corridors by binary space partition of the area's box (whole squares): each part split across
 * its longer side while it's more than twice the smallest room, a room in each leaf, then each split's two halves joined
 * by an L-shaped corridor between a room on either side. Returns { rooms: [[x0, y0, x1, y1]], corridors: [[x0, y0, x1,
 * y1]] } (rectangles in squares), only those inside the area.
 */
export function dungeonRooms(poly, r, { min = 5, corridor = 1 } = {}) {
  const [bx0, by0, bx1, by1] = bbox(poly).map((v, k) => (k < 2 ? Math.ceil(v) + 1 : Math.floor(v) - 1));
  const rooms = [], corridors = [];
  const rectIn = ([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]].every((p) => pointInPolygon(p, poly));
  const split = (box, depth) => {
    const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0;
    const canX = w >= 2 * min + 2, canY = h >= 2 * min + 2;
    if (depth > 8 || (!canX && !canY)) {
      // A room in the leaf: most of it, a square or more in from its sides
      const rw = Math.max(3, Math.min(w - 2, Math.round(w * (0.55 + r.next() * 0.35)))), rh = Math.max(3, Math.min(h - 2, Math.round(h * (0.55 + r.next() * 0.35))));
      const rx = x0 + 1 + Math.floor(r.next() * Math.max(1, w - rw - 1)), ry = y0 + 1 + Math.floor(r.next() * Math.max(1, h - rh - 1));
      const room = [rx, ry, Math.min(x1 - 1, rx + rw), Math.min(y1 - 1, ry + rh)];
      if (room[2] - room[0] >= 2 && room[3] - room[1] >= 2 && rectIn(room)) { rooms.push(room); return [room]; }
      return [];
    }
    const across = canX && (!canY || w > h || (w === h && r.next() < 0.5));
    const at = across ? x0 + min + 1 + Math.floor(r.next() * (w - 2 * min - 1)) : y0 + min + 1 + Math.floor(r.next() * (h - 2 * min - 1));
    const A = split(across ? [x0, y0, at, y1] : [x0, y0, x1, at], depth + 1), B = split(across ? [at, y0, x1, y1] : [x0, at, x1, y1], depth + 1);
    if (A.length && B.length) {
      // (the nearest pair of rooms across the split, joined: along, then across)
      let pair = null;
      for (const a of A) for (const b of B) {
        const d = Math.hypot((a[0] + a[2]) / 2 - (b[0] + b[2]) / 2, (a[1] + a[3]) / 2 - (b[1] + b[3]) / 2);
        if (!pair || d < pair.d) pair = { a, b, d };
      }
      const ca = [Math.floor((pair.a[0] + pair.a[2]) / 2), Math.floor((pair.a[1] + pair.a[3]) / 2)], cb = [Math.floor((pair.b[0] + pair.b[2]) / 2), Math.floor((pair.b[1] + pair.b[3]) / 2)];
      const c = corridor;
      const seg = (p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]) + c, Math.max(p[1], q[1]) + c];
      const bend = r.next() < 0.5 ? [cb[0], ca[1]] : [ca[0], cb[1]];
      for (const s of [seg(ca, bend), seg(bend, cb)]) if (rectIn(s)) corridors.push(s);
    }
    return [...A, ...B];
  };
  split([bx0, by0, bx1, by1], 0);
  return { rooms, corridors };
}

/**
 * Wear over a floor by wave function collapse: each square of cells (a grid, true where there's floor) gets a kind of
 * WEAR that its four neighbors allow, the square with the fewest choices settled first (by weight, from r), its
 * neighbors' choices narrowed in turn; a square left with none is clean. Returns [[i, j, kind]] for every worn square.
 */
export function wearOf(cells, r) {
  const ny = cells.length, nx = cells[0]?.length ?? 0;
  const opts = cells.map((row) => row.map((v) => (v ? new Set(KINDS) : null)));
  const allowed = (set) => new Set([...set].flatMap((k) => WEAR[k].next));
  const narrow = (i, j, changed) => {
    const stack = [[i, j]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const here = allowed(opts[b][a]);
      for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const s = opts[b + db]?.[a + da];
        if (!s) continue;
        const before = s.size;
        for (const k of [...s]) if (!here.has(k)) s.delete(k);
        if (!s.size) s.add("clean");
        if (s.size !== before) { stack.push([a + da, b + db]); changed.push([a + da, b + db]); }
      }
    }
  };
  // (the square with the fewest choices first, ties by a number each square drew at the start: a heap of squares by
  // that, an entry stale once its square's choices change)
  const tie = cells.map((row) => row.map(() => r.next()));
  const heap = [];
  const less = (a, b) => a[0] < b[0];
  const push = (e) => { heap.push(e); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (!less(heap[k], heap[p])) break; [heap[k], heap[p]] = [heap[p], heap[k]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && less(heap[a], heap[m])) m = a; if (b < heap.length && less(heap[b], heap[m])) m = b; if (m === k) break; [heap[k], heap[m]] = [heap[m], heap[k]]; k = m; } } return top; };
  const queue = (i, j) => { const s = opts[j][i]; if (s && s.size > 1) push([s.size + tie[j][i] * 0.1, i, j, s.size]); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) queue(i, j);
  const narrowed = [];
  while (heap.length) {
    const [, i, j, size] = pop();
    const s = opts[j][i];
    if (!s || s.size <= 1 || s.size !== size) continue;
    const list = [...s], total = list.reduce((t, k) => t + WEAR[k].weight, 0);
    let pick = r.next() * total, choice = list[0];
    for (const k of list) { pick -= WEAR[k].weight; if (pick <= 0) { choice = k; break; } }
    opts[j][i] = new Set([choice]);
    narrowed.length = 0;
    narrow(i, j, narrowed);
    for (const [a, b] of narrowed) queue(a, b);
  }
  const out = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = opts[j][i] && [...opts[j][i]][0];
    if (k && k !== "clean") out.push([i, j, k]);
  }
  return out;
}

/**
 * Lays out one cave or dungeon area f. r: its random stream. Returns { items, floor: rings } (items: the rock, the
 * floor, the rock walls, a dungeon's doors, the wear) and the floor's rings for what else keeps to it.
 */
export function layUnderground(f, r, given = null) {
  const poly = shapeToPolygon(f.shape, f.rot ?? 0);
  const items = [];
  if (poly.length < 3) return { items, floor: [] };
  const cave = f.class === "cave";
  // (a graph dungeon of levels, or of a size other than Complex: laid level by level, each carved below)
  if (!cave && f.design === "graph" && !given && (levelsOf(f) > 1 || (f.scale && f.scale !== "complex"))) return layLevels(f, r, poly);
  // (a dungeon split into rooms from its ground has no levels, theme or secrets: said when they were asked for)
  if (!cave && f.design === "rooms" && !given) {
    const left = [Number.isFinite(f.levels) && f.levels > 1 && "levels", THEMES.includes(f.theme) && "theme", f.secrets && f.secrets !== "some" && "secrets", f.traps && f.traps !== "few" && f.traps !== "none" && "traps", f.setPieces && f.setPieces !== "none" && "set pieces"].filter(Boolean);
    if (left.length) {
      const made = layUnderground(f, r, {});
      const list = left.length > 1 ? `${left.slice(0, -1).join(", ")} and ${left.at(-1)}` : left[0];
      return { ...made, notes: [...(made.notes ?? []), `"${f.name ?? f.id}" is split into rooms from its ground, so its ${list} ${left.length > 1 ? "are" : "is"} left out (Layout Graph has ${left.length > 1 ? "them" : "it"}).`] };
    }
  }
  // (chambers are a cave's: a dungeon set to them is split into rooms, and says so)
  if (!cave && f.design === "chambers" && !given) {
    const made = layUnderground({ ...f, design: "rooms" }, r, null);
    return { ...made, notes: [...(made.notes ?? []), `"${f.name ?? f.id}" is a dungeon, and chambers are a cave's design, so it's split into rooms.`] };
  }
  // (a graph or a maze is a dungeon's: a cave set to one is its smoothed rock, and says so)
  if (cave && (f.design === "graph" || f.design === "maze") && !given) {
    const made = layUnderground({ ...f, design: "rooms" }, r, null);
    return { ...made, notes: [...(made.notes ?? []), `"${f.name ?? f.id}" is a cave, and ${f.design === "maze" ? "a maze is" : "a graph is"} a dungeon's design, so it's smoothed rock.`] };
  }
  // (a labyrinth: one level, a maze around its heart)
  if (!cave && f.design === "maze" && !given) {
    let [x0, y0, x1, y1] = bbox(poly);
    const isBox = poly.length === 4 && poly.every(([x, y]) => (x === x0 || x === x1) && (y === y0 || y === y1));
    if (!isBox) [x0, y0, x1, y1] = innerBox(poly, [x0, y0, x1, y1]);
    const theme = THEMES.includes(f.theme) ? f.theme : THEMES[r.fork("theme").int(THEMES.length)];
    const maze = layMaze([x0 + 1, y0 + 1, x1 - 1, y1 - 1], r.fork("maze"), { theme, size: f.scale ?? "complex", wide: f.corridors === "wide", secrets: f.secrets ?? "some", names: roomNamer(r.fork("room-names")) });
    const name = f.name ?? f.id;
    if (!maze) { const alt = layUnderground({ ...f, design: "rooms" }, r); return { ...alt, notes: [`"${name}" has no room for a maze${f.corridors === "wide" ? " with passages two squares wide" : ""}, so it's split into rooms.`, ...(alt.notes ?? [])] }; }
    const made = layUnderground(f, r, { laid: maze });
    return { ...made, notes: [`"${name}" is ${/^[aeiou]/.test(theme) ? "an" : "a"} ${theme} laid out as a maze: ${maze.rooms.length} rooms.`, ...(levelsOf(f) > 1 ? ["A maze is one level, so it has none below."] : []), ...made.notes] };
  }
  let rings = [], doors = [];
  const extra = [];
  let laid = null, hidden = [], said = [], caveWalls = null, adit = null, works = null;
  const mineSaid = [];
  if (!cave && (f.design === "graph" || f.design === "maze") && given) laid = given.laid;
  else if (!cave && f.design === "graph") {
    // A dungeon from a graph (dungeon.mjs): what it's for first, then rooms laid out to fit
    const theme = THEMES.includes(f.theme) ? f.theme : THEMES[r.fork("theme").int(THEMES.length)];
    let [x0, y0, x1, y1] = bbox(poly);
    // (an area that isn't a plain box: laid out in the biggest box of whole squares inside it)
    const isBox = poly.length === 4 && poly.every(([x, y]) => (x === x0 || x === x1) && (y === y0 || y === y1));
    if (!isBox) [x0, y0, x1, y1] = innerBox(poly, [x0, y0, x1, y1]);
    const inner = [x0 + 1, y0 + 1, x1 - 1, y1 - 1], outside = null;
    const fit = Math.max(4, Math.min(9, Math.round(Math.sqrt(((x1 - x0) * (y1 - y0)) / 200)) + 2));
    // (a small map's dungeon has one side room, so its rooms are big enough to fight in)
    const sides = (x1 - x0) * (y1 - y0) < 1000 ? 1 : null;
    // (twenty-four tries at each size of graph, the first with every loop laid kept, else the first that fits at all; then a
    // smaller graph)
    // (a mine whose adit is asked to run out to a side: the first of a size's tries whose entrance reaches it, else the
    // first that fits)
    let first = null;
    const side = f.track && ["n", "e", "s", "w"].includes(f.mouth) ? f.mouth : null;
    for (let n = fit; n >= 3 && !laid && !first; n--) {
      let spare = null;
      // (more tries when a side is wanted and none of the first reaches it)
      for (let t = 0; t < (side && spare ? 240 : 24) && !laid; t++) {
        const one = layDungeon(missionGraph(r.fork("graph", n, t), n, { sides }), inner, r.fork("lay", n, t), { theme, wide: f.corridors === "wide", outside, secrets: f.secrets ?? "some", names: roomNamer(r.fork("room-names")) });
        if (one && !one.missing) { if (!side || reachesSide(one, poly, side)) laid = one; else spare ??= one; }
        else first ??= one;
      }
      laid ??= spare;
    }
    laid ??= first;
    // (no graph fits, as on a small map with wide corridors or an odd shape: split into rooms, as a dungeon not designed
    // from a graph is)
    if (!laid) said = [`${f.theme === "mine" && f.track && !f.name ? "The mine" : `"${f.name ?? f.id}"`} has no room to lay out its graph${isBox ? (f.corridors === "wide" ? " with corridors two squares wide" : "") : " in its shape"}, so it's split into rooms.`];
  }
  if (laid) {
    const theme = laid.theme;
    const cellSq = (c, w) => [[c[0], c[1]], [c[0] + w, c[1]], [c[0] + w, c[1] + w], [c[0], c[1] + w]];
    rings = union([...laid.rooms.map((q) => q.poly), ...laid.corridors.flatMap((c) => c.cells.map((cell) => cellSq(cell, c.wide)))]);
    // (a mine: its adit out to the map's edge, open to the daylight, on its first level only)
    // (only from a box square to the map, its edge the map's: a turned or odd shape's edge isn't where the box's is)
    const [bx0, by0, bx1, by1] = bbox(poly), square = poly.length === 4 && poly.every(([x, y]) => (x === bx0 || x === bx1) && (y === by0 || y === by1));
    if (f.track && !given?.level && !laid.maze) {
      adit = square ? aditOf(laid, [bx0, by0, bx1, by1], f.mouth ?? null) : null;
      // (asked to run out to a side, as a mine made behind a way down is, and laid out to another: said)
      if (adit && ["n", "e", "s", "w"].includes(f.mouth) && !reachesSide(laid, poly, f.mouth)) { const W2 = { n: "north", e: "east", s: "south", w: "west" }, dd = adit.mouth.dir; mineSaid.push(`The mine's adit runs out to the ${W2[dd[0] > 0 ? "e" : dd[0] < 0 ? "w" : dd[1] > 0 ? "s" : "n"]}, not the ${W2[f.mouth]} asked for: no entrance near enough to that side could be laid.`); }
      if (!adit) mineSaid.push(square ? "No side of the entrance has a clear way out to the map's edge, so the mine has no adit; its track starts in the entrance." : "The mine's area isn't a box square to the map, so it has no adit out to its edge; its track starts in the entrance.");
    }
    if (adit) rings = union([...rings, adit.poly]);
    // (a pillared hall's pillars: rock left standing, holes in the floor with rock walls of their own)
    const pillars = laid.rooms.flatMap((q) => (q.pillars ?? []).map((p) => cellSq(p, 1)));
    if (pillars.length) rings = difference(rings, pillars);
    // (only what joins the entrance: a room cut off by a corridor that couldn't be laid is left rock)
    const entrance = laid.rooms.find((q) => q.role === "entrance" || q.role === "arrival");
    const main = rings.find((ring) => entrance && pointInPolygon([(entrance.rect[0] + entrance.rect[2]) / 2 + 0.01, (entrance.rect[1] + entrance.rect[3]) / 2 + 0.01], ring)) ?? rings[0];
    rings = rings.filter((ring) => ring === main || pointInPolygon(ring[0], main));
    // (a secret passage painted as rock, so the picture keeps the secret: its walls stand all the same)
    // (and a room's secret door off an open way, the square outside it painted as rock, so the room's wall runs on
    // across the door and the way stops short of it; only a square no other way uses)
    const used = new Map();
    for (const c of laid.corridors) for (const [x, y] of c.cells) for (let dy = 0; dy < c.wide; dy++) for (let dx = 0; dx < c.wide; dx++) used.set(`${x + dx},${y + dy}`, (used.get(`${x + dx},${y + dy}`) ?? 0) + 1);
    const secretSq = new Set(laid.corridors.filter((c) => c.kind === "secret").flatMap((c) => c.cells.flatMap(([x, y]) => [`${x},${y}`])));
    const shut = [];
    for (const d of laid.doors.filter((d) => d.kind === "secret")) {
      const v = d.a[0] === d.b[0], lo = Math.min(v ? d.a[1] : d.a[0], v ? d.b[1] : d.b[0]), hi = Math.max(v ? d.a[1] : d.a[0], v ? d.b[1] : d.b[0]);
      const inRoom = ([x, y]) => laid.rooms.some((q) => x >= q.rect[0] && x < q.rect[2] && y >= q.rect[1] && y < q.rect[3] && pointInPolygon([x + 0.5, y + 0.5], q.poly));
      const out = [];
      for (let t = lo; t < hi; t++) {
        const [s1, s2] = v ? [[d.a[0] - 1, t], [d.a[0], t]] : [[t, d.a[1] - 1], [t, d.a[1]]];
        const o = inRoom(s1) && !inRoom(s2) ? s2 : inRoom(s2) && !inRoom(s1) ? s1 : null;
        if (!o || secretSq.has(`${o}`) || (used.get(`${o}`) ?? 1) > 1) { out.length = 0; break; }
        out.push(o);
      }
      shut.push(...out.map((c) => cellSq(c, 1)));
    }
    hidden = union([...laid.corridors.filter((c) => c.kind === "secret").flatMap((c) => c.cells.map((cell) => cellSq(cell, c.wide))), ...shut]).filter((ring) => ring.length >= 3);
    const kept = (p) => pointInPolygon(p, main) || distanceToPath(p, [...main, main[0]]) < 0.05;
    // Doors: locked and secret always; the rest as the dungeon's Doors setting has them
    const pick = r.fork("doors");
    for (const d of laid.doors) {
      const m = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
      if (!kept(m)) continue;
      if (d.kind === "door" && !(pick.next() < (f.doors === "none" ? 0 : f.doors === "all" ? 1 : 0.6))) continue;
      extra.push({ kind: "door", id: `${f.id}/door${extra.filter((x) => x.kind === "door").length + 1}`, from: f.id, a: d.a, b: d.b, ...(d.kind === "locked" ? { locked: true } : {}), ...(d.kind === "secret" ? { secret: true } : {}), ...(d.portcullis ? { portcullis: true } : {}), ...(d.shift ? { shift: d.shift } : {}) });
    }
    // Its traps (traps.mjs): each a trap item where it lies, a tell painted near it, a line on its room's pin
    const doorIds = new Map(extra.filter((x) => x.kind === "door").map((d) => [[...d.a, ...d.b].join(","), d.id]));
    const tr = placeTraps(laid, r.fork("traps"), { amount: f.traps ?? "few", tells: f.tells ?? "faint", avoid: given?.avoid ?? [], doorIds, say: !given?.level });
    for (const t of tr.traps) if (kept(t.poly[0]) || t.poly.some(kept)) extra.push({ kind: "trap", id: `${f.id}/${t.id}`, from: f.id, trap: t.trap, name: t.name, poly: t.poly, note: t.note, doors: t.doors, ...(t.to ? { to: t.to } : {}) });
    tr.tells.forEach((t, i) => extra.push({ kind: "tell", id: `${f.id}/tell${i + 1}`, from: f.id, ...t }));
    // Its set pieces (setpieces.mjs): levers that open doors (the doors made locked, needing them), a vault door, portals
    const sqs = (poly) => { const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), o = []; for (let y = Math.min(...ys); y < Math.max(...ys); y++) for (let x = Math.min(...xs); x < Math.max(...xs); x++) o.push(`${x},${y}`); return o; };
    // (a dungeon of levels has its set pieces on its first level and its deepest: one on the first, a second below)
    const pieces = given?.levels > 1 ? (given.level === 0 ? (f.setPieces === "none" ? "none" : "one") : given.level === given.levels - 1 && f.setPieces === "two" ? "one" : "none") : f.setPieces ?? "none";
    const sp = placeSetPieces(laid, r.fork("setpieces"), { doors: extra.filter((x) => x.kind === "door"), taken: new Set(tr.traps.flatMap((t) => [...sqs(t.poly), ...(t.to && t.to.down == null ? sqs(t.to.poly) : [])])), landings: [...tr.traps.filter((t) => t.to && t.to.down == null).map((t) => t.to.poly), ...(laid.zones ?? []).filter((z) => z.name === "Pit" && z.down == null && z.to).map((z) => laid.rooms.find((q) => q.id === z.to)?.poly).filter(Boolean)], avoid: given?.avoid ?? [], count: pieces });
    for (const d of extra.filter((x) => x.kind === "door" && x.needs)) d.needs = d.needs.map((id) => `${f.id}/${id}`);
    for (const l of sp.levers) extra.push({ kind: "lever", id: `${f.id}/${l.id}`, from: f.id, at: l.at, a: l.a, b: l.b, wall: l.wall, opens: l.opens, ...(l.vault ? { vault: true } : {}) });
    for (const p of sp.portals) extra.push({ kind: "trap", id: `${f.id}/${p.id}`, from: f.id, trap: "portal", name: "Portal", poly: p.poly, note: p.note, doors: [], to: p.to });
    // (a mine's works laid first, so the rooms' furniture keeps off its track; not in a maze, whose doors shift)
    if (f.track && laid.maze) mineSaid.push("Mine Works is laid only on a dungeon laid out from its graph, not a maze, so this one has none.");
    if (f.track && !laid.maze) works = mineWorks(laid, adit, { avoid: given?.avoid ?? [] });
    const trackKeep = (works?.tracks ?? []).flatMap((t) => t.slice(1).map((b, i) => { const a = t[i]; return [[Math.min(a[0], b[0]) - 0.6, Math.min(a[1], b[1]) - 0.6], [Math.max(a[0], b[0]) + 0.6, Math.min(a[1], b[1]) - 0.6], [Math.max(a[0], b[0]) + 0.6, Math.max(a[1], b[1]) + 0.6], [Math.min(a[0], b[0]) - 0.6, Math.max(a[1], b[1]) + 0.6]]; }));
    // Each room furnished by its role and the theme, its name and what it's for on a GM pin
    for (const q of laid.rooms) {
      if (!kept([(q.rect[0] + q.rect[2]) / 2, (q.rect[1] + q.rect[3]) / 2])) continue;
      const doorsIn = laid.doors.filter((d) => d.room === q.id).map((d) => [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2]);
      const keep = [...(given?.avoid ?? []).filter((b) => pointInPolygon([(b[0][0] + b[2][0]) / 2, (b[0][1] + b[2][1]) / 2], q.poly)).map((b) => [[b[0][0] - 0.6, b[0][1] - 0.6], [b[2][0] + 0.6, b[0][1] - 0.6], [b[2][0] + 0.6, b[2][1] + 0.6], [b[0][0] - 0.6, b[2][1] + 0.6]]), ...(q.pit ? [[[q.pit[0] - 1.3, q.pit[1] - 1.3], [q.pit[0] + 1.3, q.pit[1] - 1.3], [q.pit[0] + 1.3, q.pit[1] + 1.3], [q.pit[0] - 1.3, q.pit[1] + 1.3]]] : []), ...(q.pillars ?? []).map((p) => cellSq([p[0] - 0.5, p[1] - 0.5], 2))];
      // (and clear of where a trap carries a token, and of a carved circle)
      for (const poly of [...tr.traps.flatMap((t) => [t.trap === "teleport" ? t.poly : null, t.to && !t.to.down ? t.to.poly : null]), ...sp.keep]) if (poly && pointInPolygon([(poly[0][0] + poly[2][0]) / 2, (poly[0][1] + poly[2][1]) / 2], q.poly)) keep.push([[poly[0][0] - 0.4, poly[0][1] - 0.4], [poly[2][0] + 0.4, poly[0][1] - 0.4], [poly[2][0] + 0.4, poly[2][1] + 0.4], [poly[0][0] - 0.4, poly[2][1] + 0.4]]);
      for (const k of trackKeep) if (polygonsOverlap(k, q.poly)) keep.push(k);
      const furniture = alongWalls(q.poly, furnitureFor(q.as ?? q.role, theme), { keep, doors: doorsIn, r: r.fork("furnish", q.id) });
      extra.push({ kind: "interior", id: `${f.id}/room-${q.id}`, from: f.id, group: `${f.id}/room-${q.id}`, use: "dungeon", rooms: [{ kind: roleKind(q.role), poly: q.poly, floor: "rock", private: false }], walls: [], thickness: 0.3, material: "masonry", furniture });
      extra.push({ kind: "story", id: `${f.id}/pin-${q.id}`, from: f.id, at: pinAt(q, [...(given?.avoid ?? []), ...tr.traps.filter((t) => t.trap === "teleport").map((t) => t.poly), ...sp.portals.map((p) => p.poly)]), name: q.name, note: [q.keyVoid ? "Off the main way." : ROLE_NOTE[laid.maze && q.role === "goal" ? "heart" : q.role === "hall" && q.wing != null ? "wingHall" : q.as ?? q.role] ?? "", ...(laid.roomNotes?.[q.id] ?? []), ...(tr.roomNotes[q.id] ?? []), ...(sp.roomNotes[q.id] ?? [])].filter(Boolean).join(" ") });
    }
    // (a fallen roof's rubble: loose rock on each of its squares, Difficult Terrain as the outdoors' rubble is)
    const fall = r.fork("rubble");
    laid.rubble.forEach(([x, y], i) => { if (kept([x + 0.5, y + 0.5])) for (let k = 0; k < 3; k++) extra.push({ kind: "prop", id: `${f.id}/rubble${i * 3 + k + 1}`, from: f.id, class: "rock", x: x + 0.2 + fall.next() * 0.6, y: y + 0.2 + fall.next() * 0.6, rot: fall.int(360), variant: fall.int(8), scale: 0.35 + fall.next() * 0.3 }); });
    for (const z of laid.zones) if (kept(z.poly[0]) || z.poly.some(kept)) extra.push({ kind: "zone", id: `${f.id}/zone${extra.filter((x) => x.kind === "zone").length + 1}`, from: f.id, class: z.class, poly: z.poly, name: z.name, note: z.note });
    // A mine's works (mine.mjs): its cart track, timbers and ore carts; daylight in at its adit
    if (works) {
      const mw = works;
      mw.tracks.forEach((path, k) => extra.push({ kind: "track", id: `${f.id}/track${k + 1}`, from: f.id, path }));
      // (a timber only where both its ends meet the gallery's walls: not across a doorway or where galleries meet)
      const onEdge = (p) => rings.some((ring) => distanceToPath(p, [...ring, ring[0]]) < 0.05);
      // (nor by a secret passage, painted as rock: a timber there would give it away)
      const nearHidden = (p) => hidden.some((h) => pointInPolygon(p, h) || distanceToPath(p, [...h, h[0]]) < 0.3);
      mw.timbers.filter((t) => kept(mid2(t.a, t.b)) && onEdge(t.a) && onEdge(t.b) && ![t.a, t.b, mid2(t.a, t.b)].some(nearHidden)).forEach((t, k) => extra.push({ kind: "timber", id: `${f.id}/timber${k + 1}`, from: f.id, a: t.a, b: t.b }));
      mw.carts.forEach((c, k) => extra.push({ kind: "prop", id: `${f.id}/cart${k + 1}`, from: f.id, class: "minecart", x: c.at[0], y: c.at[1], rot: c.rot, variant: k }));
      if (adit) {
        const m = adit.mouth;
        extra.push({ kind: "light", id: `${f.id}/daylight`, from: f.id, class: "daylight", at: [r3(m.at[0] - m.dir[0] * 2), r3(m.at[1] - m.dir[1] * 2)], elevation: 0, prop: null });
        extra.push({ kind: "daylight", id: `${f.id}/mouth`, from: f.id, at: m.at, dir: m.dir, width: m.width });
      }
    }
    // A mine's spoil heap of broken rock against a wall, loose rock on it (any dungeon of the mine theme, works or none),
    // clear of the track, its timbers and carts, the doors and levers, the rooms' furniture and pins, a trap and where it
    // lands a token, a set piece's circle and a secret passage
    if (theme === "mine") {
      const furn = extra.filter((x) => x.kind === "interior").flatMap((it) => (it.furniture ?? []).map((fu) => [fu.x, fu.y]));
      const marks = [...extra.filter((x) => x.kind === "story" && x.from === f.id).map((x) => x.at), ...extra.filter((x) => x.kind === "lever").flatMap((l) => [l.at, l.a, l.b]), ...extra.filter((x) => x.kind === "timber").flatMap((t) => [t.a, t.b, mid2(t.a, t.b)])].filter(Boolean);
      const heap = spoilHeap(laid, r.fork("spoil"), { tracks: works?.tracks ?? [], furniture: [...furn, ...(works?.carts ?? []).map((c) => c.at)], marks, ok: kept, avoid: [...(given?.avoid ?? []), ...tr.traps.flatMap((t) => [t.poly, t.to && !t.to.down ? t.to.poly : null]).filter(Boolean), ...sp.portals.map((p) => p.poly), ...sp.keep, ...hidden] });
      if (heap) {
        extra.push({ kind: "spoil", id: `${f.id}/spoil`, from: f.id, at: heap.at, r: heap.r });
        const sr = r.fork("spoil-rock");
        for (let k = 0; k < 9; k++) { const a = sr.next() * 2 * Math.PI, d = Math.sqrt(sr.next()) * heap.r * 0.8; extra.push({ kind: "prop", id: `${f.id}/spoil-rock${k + 1}`, from: f.id, class: "rock", x: r3(heap.at[0] + Math.cos(a) * d), y: r3(heap.at[1] + Math.sin(a) * d), rot: sr.int(360), variant: sr.int(8), scale: 0.45 + sr.next() * 0.4 }); }
      } else mineSaid.push(`${given?.levels > 1 ? `Level ${given.level + 1}` : "The mine"} has no chamber with room for a spoil heap against a wall, so it has none.`);
    }
    said = [...(given ? laid.notes : [theme === "mine" && f.track && !f.name ? `The mine is laid out from its graph: ${laid.rooms.length} rooms.` : `"${f.name ?? f.id}" is ${/^[aeiou]/.test(theme) ? "an" : "a"} ${theme} laid out from its graph: ${laid.rooms.length} rooms.`, ...laid.notes]), ...mineSaid, ...tr.notes, ...sp.notes];
  } else if (cave && f.design === "chambers") {
    // (a cave of chambers and tunnels, cave.mjs: its water, ledge, stalagmites, glow and daylight its own items)
    const cv = layCave(poly, r.fork("cave"), f);
    if (cv) {
      // (its walls from the whole floor, its mouth's run past the area's edge left open; the floor painted and walked
      // only inside the area, so a cave drawn smaller than the map opens on the ground around it)
      const full = cellsToRings(cv.open, cv.x0, cv.y0, cv.cell).map((ring) => simplifyRing(rounded(ring), 0.15));
      const within = (p) => pointInPolygon(p, poly) && distanceToPath(p, [...poly, poly[0]]) > 0.05;
      caveWalls = full.flatMap((ring) => {
        const pts = [...ring, ring[0]], runs = [];
        let run = [];
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k];
          if (within([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) { if (!run.length) run.push(a); run.push(b); } else if (run.length) { runs.push(run); run = []; }
        }
        if (run.length) runs.push(run);
        if (runs.length === 1 && runs[0].length === pts.length) return [{ path: pts, closed: true }];
        // (a run that wraps past the ring's start joined to the one before it)
        if (runs.length > 1 && runs[0][0] === pts[0] && runs.at(-1).at(-1) === pts.at(-1)) runs[0] = [...runs.pop(), ...runs[0].slice(1)];
        return runs.filter((r) => r.length >= 2).map((path) => ({ path, closed: false }));
      });
      rings = intersect(full, [poly]);
      for (const it of cv.items) extra.push({ ...it, id: `${f.id}/${it.id}`, from: f.id });
      said = cv.notes;
    }
  } else if (cave) {
    const { open, x0, y0, cell } = caveCells(poly, r.fork("cells"), { fill: f.openness === "tight" ? 0.5 : f.openness === "open" ? 0.42 : 0.46 });
    rings = cellsToRings(open, x0, y0, cell).map((ring) => simplifyRing(rounded(ring), 0.15));
  } else {
    const { rooms, corridors } = dungeonRooms(poly, r.fork("rooms"), { corridor: f.corridors === "wide" ? 2 : 1 });
    const rect = ([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]];
    rings = union([...rooms, ...corridors].map(rect));
    // (only the rooms the corridors join to the biggest: a room a corridor couldn't reach, in an odd shape, left rock)
    const main = rings.reduce((m, ring) => (!m || Math.abs(signedArea(ring)) > Math.abs(signedArea(m)) ? ring : m), null);
    if (main) rings = rings.filter((ring) => ring === main || pointInPolygon(ring[0], main));
    // Doors where a corridor leaves a room: across the corridor, on the room's side
    for (const c of corridors) for (const rm of rooms) {
      const [cx0, cy0, cx1, cy1] = c, [rx0, ry0, rx1, ry1] = rm;
      // (the corridor running out through one of the room's four sides: a door across it on that side)
      const vertical = cx1 - cx0 < cy1 - cy0;
      if (vertical && cx0 >= rx0 && cx1 <= rx1) {
        if (cy0 < ry0 && cy1 > ry0) doors.push([[cx0, ry0], [cx1, ry0]]);
        if (cy0 < ry1 && cy1 > ry1) doors.push([[cx0, ry1], [cx1, ry1]]);
      } else if (!vertical && cy0 >= ry0 && cy1 <= ry1) {
        if (cx0 < rx0 && cx1 > rx0) doors.push([[rx0, cy0], [rx0, cy1]]);
        if (cx0 < rx1 && cx1 > rx1) doors.push([[rx1, cy0], [rx1, cy1]]);
      }
    }
    const key = (d) => d.flat().map((v) => v.toFixed(2)).join(",");
    doors = [...new Map(doors.map((d) => [key(d), d])).values()].filter(() => r.next() < (f.doors === "none" ? 0 : f.doors === "all" ? 1 : 0.6));
    // (none on a room left out: a door's middle lies on the kept floor's edge or inside it)
    const onKept = ([a, b]) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return !main || pointInPolygon(m, main) || distanceToPath(m, [...main, main[0]]) < 0.05; };
    doors = doors.filter(onKept);
  }
  // (a mine's walls hewn unevenly: cut back into the rock, except by its doors, levers, timbers, furniture and spoil heap, its
  // secret passages, its adit and its area's edge, which keep theirs)
  if (laid && laid.theme === "mine") {
    const pins = [...extra.filter((x) => x.kind === "door" || x.kind === "lever").flatMap((d) => [d.a, d.b, mid2(d.a, d.b)].map((p) => [...p, 1])), ...extra.filter((x) => x.kind === "timber").flatMap((t) => [[...t.a, 0.3], [...t.b, 0.3]]), ...extra.filter((x) => x.kind === "interior").flatMap((it) => (it.furniture ?? []).map((fu) => [fu.x, fu.y, 0.8])), ...extra.filter((x) => x.kind === "spoil").map((h) => [...h.at, h.r + 0.3])];
    // (worked at half-square steps, then thinned where a run is near enough straight, so later steps test fewer points)
    rings = union(roughWalls(rings, r.fork("walls"), { pins, paths: [...hidden, ...(adit ? [adit.poly] : [])], area: poly }).map((ring) => simplifyRing(ring, 0.04)));
  }
  rings = rings.filter((ring) => ring.length >= 3 && Math.abs(signedArea(ring)) > 0.5);
  if (!rings.length) return { items, floor: [] };
  // (the rock's holes are the floor as painted: a secret passage left out, so the picture shows rock there and the
  // room's wall straight across its secret door; its walls and floor stand all the same)
  const shown = hidden.length ? difference(rings, hidden).filter((ring) => ring.length >= 3 && Math.abs(signedArea(ring)) > 0.01) : rings;
  // (a mine's floor rough rock and earth, as a cave's is, not a dungeon's flagstones)
  items.push({ kind: "rock", id: `${f.id}/rock`, from: f.id, ring: poly, holes: shown, style: cave ? "cave" : "dungeon", ...(laid?.theme === "mine" ? { rough: true } : {}), ...(hidden.length ? { hidden } : {}) });
  items.push({ kind: "surface", id: `${f.id}/floor`, from: f.id, class: cave ? "cavefloor" : "dungeonfloor", rings });
  // (a mine's walls left open across its adit's mouth, where it runs out of the map)
  if (adit && !caveWalls) caveWalls = openAt(rings, poly);
  if (caveWalls) caveWalls.forEach((w, k) => items.push({ kind: "rockwall", id: `${f.id}/wall${k + 1}`, from: f.id, path: w.path, closed: w.closed }));
  else rings.forEach((ring, k) => items.push({ kind: "rockwall", id: `${f.id}/wall${k + 1}`, from: f.id, path: [...ring, ring[0]], closed: true }));
  doors.forEach(([a, b], k) => items.push({ kind: "door", id: `${f.id}/door${k + 1}`, from: f.id, a, b }));
  items.push(...extra);
  // The wear, a square at a time over the floor
  const [x0, y0, x1, y1] = bbox(rings.flat());
  // (a square's middle on the floor: inside an odd number of rings, found a row at a time where the rings cross it)
  const cells = [];
  for (let y = Math.floor(y0); y < y1; y++) {
    const yc = y + 0.5, xs = [];
    for (const ring of rings) for (let k = 0; k < ring.length; k++) {
      const [ax, ay] = ring[k], [bx, by] = ring[(k + 1) % ring.length];
      if ((ay > yc) !== (by > yc)) xs.push(ax + ((yc - ay) * (bx - ax)) / (by - ay));
    }
    xs.sort((a, b) => a - b);
    const row = [];
    for (let x = Math.floor(x0); x < x1; x++) { const xc = x + 0.5; let n = 0; for (const v of xs) { if (v < xc) n++; else break; } row.push(n % 2 === 1); }
    cells.push(row);
  }
  if (f.wear !== "none") for (const [i, j, kind] of wearOf(cells, r.fork("wear"))) {
    const x = Math.floor(x0) + i + 0.5, y = Math.floor(y0) + j + 0.5, wr = r.fork("worn", i, j);
    // (none on a secret passage, which is painted as rock, nor on or beside a stair between levels)
    if (hidden.length && hidden.some((ring) => pointInPolygon([x, y], ring))) continue;
    // (nor loose rock on a mine's track)
    if (kind === "rubble" && works?.tracks.some((t) => distanceToPath([x, y], t) < 0.9)) continue;
    // (nor in a chambered cave's pool, on its ledge or among its stalagmites)
    if (cave && f.design === "chambers" && extra.some((it) => (it.kind === "water" && it.poly && pointInPolygon([x, y], it.poly)) || (it.kind === "water" && it.path && distanceToPath([x, y], it.path) < 1) || (it.kind === "level" && pointInPolygon([x, y], it.rings[0])) || (it.kind === "zone" && pointInPolygon([x, y], it.poly)))) continue;
    if ((given?.avoid ?? []).some((b) => x > b[0][0] - 1 && x < b[2][0] + 1 && y > b[0][1] - 1 && y < b[2][1] + 1)) continue;
    if (kind === "rubble") items.push({ kind: "prop", id: `${f.id}/rubble-${i}-${j}`, from: f.id, class: "rock", x: x + (wr.next() - 0.5) * 0.4, y: y + (wr.next() - 0.5) * 0.4, rot: wr.next() * 360, variant: wr.int(8), scale: 0.35 + wr.next() * 0.2 });
    else items.push({ kind: "wear", id: `${f.id}/${kind}-${i}-${j}`, from: f.id, class: kind, x, y, rot: wr.next() * 360, s: 0.7 + wr.next() * 0.5 });
  }
  return { items, floor: rings, notes: [...said, ...(f.track && !laid && !cave ? ["Mine Works is laid only on a dungeon laid out from its graph, so this one has none."] : [])] };
}

/** Whether a laid mine's adit (aditOf) would run out to a side of its area's box. */
function reachesSide(laid, poly, side) {
  const a = aditOf(laid, bbox(poly), side), d = a?.mouth.dir;
  return !!d && (d[0] > 0 ? "e" : d[0] < 0 ? "w" : d[1] > 0 ? "s" : "n") === side;
}

/** A graph dungeon's levels: as asked (1 to 5), else three for a Megadungeon and one otherwise. */
export const levelsOf = (f) => (Number.isFinite(f.levels) && f.levels >= 1 ? Math.min(5, Math.round(f.levels)) : f.scale === "mega" ? 3 : 1);

/**
 * A graph dungeon's layout for one level: tried graph by graph (twenty-four a size, then a smaller graph), the first
 * with every loop laid and passing accept kept, else the one passing accept with the fewest loops missing; a size the
 * box can't hold falls back to the next smaller (Sprawling to Complex to Lair). anchor: the point a lower level's
 * entrance must hold. Returns { laid, scale } or null.
 */
function pickLevel(f, r, inner, theme, scale, { below = false, above = false, accept = null, anchor = null, tag = "" } = {}) {
  const area = (inner[2] - inner[0] + 2) * (inner[3] - inner[1] + 2);
  const order = scale === "sprawling" || scale === "mega" ? [scale, "complex", "lair"] : scale === "lair" ? ["lair"] : ["complex", "lair"];
  for (const sc of order) {
    const S = SCALES[sc], wide = f.corridors === "wide";
    // (a Complex's main way by the map's size, five to seven rooms; a Lair's four; a wing's five, then four)
    const fit = Math.max(4, Math.min(7, Math.round(Math.sqrt(area / 200)) + 2));
    // (wings: three, or now and then four, of five rooms, then three of four: 16 to 25 rooms)
    const four = S.wings && r.fork(tag, "four").chance(0.4);
    const sizes = S.wings ? [...(four ? [[4, S.main]] : []), [3, S.main], [3, S.main - 1]] : sc === "lair" ? [S.main, S.main - 1] : Array.from({ length: fit - 2 }, (_, k) => fit - k);
    const sides = S.wings ? S.sides : sc === "lair" ? 1 : area < 1000 ? 1 : null;
    let laid = null, first = null;
    for (const n of sizes) {
      for (let t = 0; t < 24 && !laid; t++) {
        const g = S.wings ? wingGraph(r.fork(tag, "wings", ...n, t), { wings: n[0], m: n[1], sides }) : missionGraph(r.fork(tag, "graph", n, t), n, { sides });
        const one = layDungeon(g, inner, r.fork(tag, "lay", n, t), { theme, wide, below, above, anchor, secrets: f.secrets ?? "some", names: roomNamer(r.fork("room-names")) });
        if (!one || (accept && !accept(one))) continue;
        if (!one.missing) laid = one;
        else if (!first || one.missing < first.missing) first = one;
      }
      if (laid || first) break;
    }
    if (laid ?? first) return { laid: laid ?? first, scale: sc };
  }
  return null;
}

/**
 * Where the stair down from one level meets the next: two squares side by side in the upper level's goal (its
 * descent) and the lower's entrance (its arrival) both, a square in from their walls, clear of pillars and pits, the
 * pair nearest the middle of where the two rooms overlap; or null.
 */
export function stairBetween(upper, lower) {
  const U = upper.rooms.find((q) => q.role === "goal"), D = lower.rooms.find((q) => q.role === "entrance");
  if (!U || !D) return null;
  const x0 = Math.max(U.rect[0], D.rect[0]) + 1, y0 = Math.max(U.rect[1], D.rect[1]) + 1, x1 = Math.min(U.rect[2], D.rect[2]) - 1, y1 = Math.min(U.rect[3], D.rect[3]) - 1;
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  const clear = (x, y) => [U, D].every((q) => pointInPolygon([x + 0.5, y + 0.5], q.poly) && !(q.pillars ?? []).some(([px, py]) => Math.abs(px - x) <= 1 && Math.abs(py - y) <= 1) && !(q.pit && Math.abs(q.pit[0] - x - 0.5) < 2 && Math.abs(q.pit[1] - y - 0.5) < 2));
  const mid = [(x0 + x1) / 2, (y0 + y1) / 2], picks = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (x + 1 < x1 && clear(x, y) && clear(x + 1, y)) picks.push({ cells: [[x, y], [x + 1, y]], rot: 0 });
    if (y + 1 < y1 && clear(x, y) && clear(x, y + 1)) picks.push({ cells: [[x, y], [x, y + 1]], rot: 90 });
  }
  if (!picks.length) return null;
  const d = (p) => { const c = [(p.cells[0][0] + p.cells[1][0]) / 2 + 0.5, (p.cells[0][1] + p.cells[1][1]) / 2 + 0.5]; return (c[0] - mid[0]) ** 2 + (c[1] - mid[1]) ** 2; };
  picks.sort((a, b) => d(a) - d(b) || a.rot - b.rot || a.cells[0][1] - b.cells[0][1] || a.cells[0][0] - b.cells[0][0]);
  return picks[0];
}

/**
 * A graph dungeon of levels or of a size (Lair, Sprawling, Megadungeon): each level laid in the area's box (its theme
 * changing going down), each below lined up with the one above by a stair from the upper's goal (now its descent)
 * to the lower's entrance (its arrival), and carved; a lower level's items on their floor (-1 and down, sublevel: true),
 * its pins named for their level. A pit over a lower level's floor drops to it (its note says where). Returns
 * layUnderground's { items, floor, notes }.
 */
function layLevels(f, r, poly) {
  const want = levelsOf(f), scale = f.scale ?? "complex";
  let [x0, y0, x1, y1] = bbox(poly);
  const isBox = poly.length === 4 && poly.every(([x, y]) => (x === x0 || x === x1) && (y === y0 || y === y1));
  if (!isBox) [x0, y0, x1, y1] = innerBox(poly, [x0, y0, x1, y1]);
  const inner = [x0 + 1, y0 + 1, x1 - 1, y1 - 1];
  const name = f.name ?? f.id, notes = [];
  const levels = [];
  let theme = THEMES.includes(f.theme) ? f.theme : THEMES[r.fork("theme").int(THEMES.length)];
  for (let k = 0; k < want; k++) {
    if (k) theme = DEEPER[theme] ?? theme;
    const upper = levels[k - 1]?.laid;
    const goal = upper?.rooms.find((q) => q.role === "goal");
    let got = pickLevel(f, r, inner, theme, scale, { below: k > 0, above: k < want - 1, accept: upper ? (one) => !!stairBetween(upper, one) : null, anchor: goal ? [(goal.rect[0] + goal.rect[2]) / 2, (goal.rect[1] + goal.rect[3]) / 2] : null, tag: k ? `level${k + 1}` : "" });
    // (a mine's first level whose adit is asked to run out to a side: tried again for one whose entrance reaches it,
    // kept when it's as big)
    if (!k && got && f.track && ["n", "e", "s", "w"].includes(f.mouth) && !reachesSide(got.laid, poly, f.mouth)) {
      const alt = pickLevel(f, r, inner, theme, scale, { above: want > 1, accept: (one) => reachesSide(one, poly, f.mouth), tag: "side" });
      if (alt && alt.scale === got.scale && alt.laid.rooms.length >= got.laid.rooms.length) got = alt;
    }
    if (!got) {
      if (!k) { const alt = layUnderground({ ...f, design: "rooms" }, r); return { ...alt, notes: [`${f.theme === "mine" && f.track && !f.name ? "The mine" : `"${name}"`} has no room to lay out its graph${isBox ? (f.corridors === "wide" ? " with corridors two squares wide" : "") : " in its shape"}, so it's split into rooms.`, ...(alt.notes ?? [])] }; }
      notes.push(`Only ${k} of the ${want} levels could be laid out and lined up by their stairs on this map.`);
      break;
    }
    levels.push({ ...got, theme });
  }
  // (the last level kept is the bottom, its goal the dungeon's: laid as having a level below only while more were
  // asked for, its goal takes its own name back, in the notes already written too)
  if (levels.length < want) {
    const { laid, theme: th } = levels[levels.length - 1], g = laid.rooms.find((q) => q.role === "goal");
    if (g && g.as) {
      const was = g.name, now = nameOf("goal", th, roomNamer(r.fork("room-names"))), swap = (t) => t.split(the(was)).join(the(now)).split(was).join(now);
      g.name = now; delete g.as;
      laid.notes = laid.notes.map(swap);
      for (const id of Object.keys(laid.roomNotes ?? {})) laid.roomNotes[id] = laid.roomNotes[id].map(swap);
      for (const z of laid.zones) z.note = swap(z.note);
    }
  }
  // The stairs between levels, worked out before carving, so no furniture, wear or pin stands on them
  const stairs = [];
  for (let k = 0; k + 1 < levels.length; k++) {
    const st = stairBetween(levels[k].laid, levels[k + 1].laid);
    const [[ax, ay], [bx, by]] = st.cells, c = [(ax + bx) / 2 + 0.5, (ay + by) / 2 + 0.5];
    const box = [[Math.min(ax, bx), Math.min(ay, by)], [Math.max(ax, bx) + 1, Math.min(ay, by)], [Math.max(ax, bx) + 1, Math.max(ay, by) + 1], [Math.min(ax, bx), Math.max(ay, by) + 1]];
    const U = levels[k].laid.rooms.find((q) => q.role === "goal"), D = levels[k + 1].laid.rooms.find((q) => q.role === "entrance");
    stairs.push({ k, c, rot: st.rot, box });
    levels[k].laid.roomNotes[U.id].push(`Stairs here go down to ${the(D.name)} on Level ${k + 2}.`);
    levels[k + 1].laid.roomNotes[D.id].push(`Stairs here go up to ${the(U.name)} on Level ${k + 1}.`);
    // (a pit over the next level's floor drops there instead: onto a room or a passage the party can reach on that
    // level with its locks shut, never into its goal, a lair or its stair down; the notes of the rooms it joins
    // rewritten)
    const upper = levels[k].laid, lower = levels[k + 1].laid;
    // (every square the pit covers must be floor below, or a token dropped there would land in the rock)
    const inPassage = ([px, py]) => lower.corridors.some((cd) => (cd.kind === "open" || cd.kind === "locked") && cd.cells.some(([x, y]) => px >= x && px < x + cd.wide && py >= y && py < y + cd.wide));
    for (const A of upper.rooms.filter((q) => q.pit)) {
      const room = lower.rooms.find((q) => pointInPolygon(A.pit, q.poly));
      if (room && (room.role === "goal" || room.role === "lair")) continue;
      const z = upper.zones.find((x) => x.name === "Pit" && pointInPolygon(A.pit, x.poly));
      if (!z) continue;
      const xs = z.poly.map((p) => p[0]), ys = z.poly.map((p) => p[1]), cells = [];
      for (let x = Math.floor(Math.min(...xs)); x < Math.ceil(Math.max(...xs)); x++) for (let y = Math.floor(Math.min(...ys)); y < Math.ceil(Math.max(...ys)); y++) if (pointInPolygon([x + 0.5, y + 0.5], z.poly)) cells.push([x, y]);
      const below = (c) => lower.rooms.some((q) => q.role !== "goal" && q.role !== "lair" && pointInPolygon([c[0] + 0.5, c[1] + 0.5], q.poly)) || inPassage(c);
      if (!cells.length || !cells.every(below)) continue;
      const where = room ? the(room.name) : "a passage";
      z.note = `A pit dropping one way, down a shaft, to ${where} on Level ${k + 2}: no way back up.`;
      z.down = -(k + 1);
      for (const id of Object.keys(upper.roomNotes)) upper.roomNotes[id] = upper.roomNotes[id].filter((t) => t !== `A chute from the pit in ${the(A.name)} comes down here.` && !t.startsWith("A pit here drops one way to "));
      upper.roomNotes[A.id].push(`A pit here drops one way, down a shaft, to ${where} on Level ${k + 2}.`);
      if (room) lower.roomNotes[room.id].push(`A shaft from the pit in ${the(A.name)} on Level ${k + 1} comes down here.`);
    }
  }
  const items = [], out = [];
  let floor0 = [];
  const scaleWord = { lair: "lair", complex: "complex", sprawling: "sprawling", mega: "sprawling" };
  levels.forEach(({ laid, scale: sc, theme: th }, k) => {
    const id = k ? `${f.id}/level${k + 1}` : f.id;
    const avoid = stairs.filter((st) => st.k === k || st.k === k - 1).map((st) => st.box);
    const made = layUnderground({ ...f, id, name: k ? `${name}, Level ${k + 1}` : name }, k ? r.fork("level", k + 1) : r, { laid, avoid, level: k, levels: levels.length });
    if (!k) floor0 = made.floor;
    for (const it of made.items) {
      if (it.kind === "story" && k) it.name = `${it.name} (Level ${k + 1})`;
      if (it.kind === "zone" && it.name === "Pit") { const z = laid.zones.find((x) => x.name === "Pit" && x.down != null && JSON.stringify(x.poly) === JSON.stringify(it.poly)); if (z) it.down = z.down; }
      items.push(k ? { ...it, floor: -k, sublevel: true, from: f.id } : it);
    }
    // (a mine site, or a mine-themed dungeon with Mine Works, without a name of its own is "the mine", its sizes not a
    // dungeon's lair or complex)
    const mine = th === "mine" && f.track && !f.name;
    if (mine) out.push(`${levels.length > 1 ? `Level ${k + 1} of the mine` : "The mine"} is laid out from its graph${scaleWord[sc] === "sprawling" ? ", in wings" : ""}: ${laid.rooms.length} rooms.`, ...made.notes);
    else out.push(`${levels.length > 1 ? `Level ${k + 1} of "${name}"` : `"${name}"`} is ${/^[aeiou]/.test(th) ? "an" : "a"} ${th} laid out from its graph, ${scaleWord[sc] === "sprawling" ? "in wings" : `a ${scaleWord[sc]}`}: ${laid.rooms.length} rooms.`, ...made.notes);
    if (sc !== scale) out.push(mine ? `${levels.length > 1 ? `Level ${k + 1}` : "The mine"} had no room to be that big on this map, so it's smaller.` : `${levels.length > 1 ? `Level ${k + 1}` : `"${name}"`} had no room for a ${scale === "mega" ? "sprawling level" : `${scale} dungeon`} on this map, so it's a ${sc}.`);
  });
  for (const st of stairs) items.push({ kind: "stairs", id: `${f.id}/stairs${st.k + 1}`, from: f.id, at: st.c, rot: st.rot, len: 2, width: 1, floors: [-(st.k + 1), st.k ? -st.k : 0], material: "stone", box: st.box, sublevel: true });
  return { items, floor: floor0, notes: [...out, ...notes] };
}

/** Rings' walls as runs, but where they lie along the area's own edge: { path, closed }. */
function openAt(rings, poly) {
  const within = (p) => pointInPolygon(p, poly) && distanceToPath(p, [...poly, poly[0]]) > 0.05;
  return rings.flatMap((ring) => {
    const pts = [...ring, ring[0]], runs = [];
    let run = [];
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      if (within([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) { if (!run.length) run.push(a); run.push(b); } else if (run.length) { runs.push(run); run = []; }
    }
    if (run.length) runs.push(run);
    if (runs.length === 1 && runs[0].length === pts.length) return [{ path: pts, closed: true }];
    if (runs.length > 1 && runs[0][0] === pts[0] && runs.at(-1).at(-1) === pts.at(-1)) runs[0] = [...runs.pop(), ...runs[0].slice(1)];
    return runs.filter((x) => x.length >= 2).map((path) => ({ path, closed: false }));
  });
}
const mid2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * The biggest box of whole squares inside a polygon (each square's four corners in it or on its edge): [x0, y0, x1, y1],
 * by the largest rectangle under each row's run of inside squares.
 */
export function innerBox(poly, [bx0, by0, bx1, by1]) {
  const X0 = Math.ceil(bx0), Y0 = Math.ceil(by0), W = Math.floor(bx1) - X0, H = Math.floor(by1) - Y0;
  if (W <= 0 || H <= 0) return [0, 0, 0, 0];
  const ring = [...poly, poly[0]];
  const inside = (x, y) => pointInPolygon([x, y], poly) || distanceToPath([x, y], ring) < 1e-6;
  const corner = new Map(), at = (x, y) => { const k = `${x},${y}`; if (!corner.has(k)) corner.set(k, inside(X0 + x, Y0 + y)); return corner.get(k); };
  const run = new Array(W).fill(0);
  let best = [0, 0, 0, 0], most = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) run[x] = at(x, y) && at(x + 1, y) && at(x, y + 1) && at(x + 1, y + 1) ? run[x] + 1 : 0;
    // (the largest rectangle in the histogram of runs, by a stack of rising heights)
    const st = [];
    for (let x = 0; x <= W; x++) {
      const hgt = x < W ? run[x] : 0;
      let from = x;
      while (st.length && st[st.length - 1][1] >= hgt) {
        const [sx, sh] = st.pop();
        if (sh * (x - sx) > most) { most = sh * (x - sx); best = [X0 + sx, Y0 + y + 1 - sh, X0 + x, Y0 + y + 1]; }
        from = sx;
      }
      st.push([from, hgt]);
    }
  }
  return best;
}

/**
 * Where a graph dungeon room's pin goes: the floor square nearest its middle, clear of its pillars, its pit and a stair
 * between levels (avoid: stairs' boxes).
 */
function pinAt(q, avoid = []) {
  const [a, b, c, d] = q.rect, mid = [(a + c) / 2, (b + d) / 2], pts = [];
  for (let y = b; y < d; y++) for (let x = a; x < c; x++) pts.push([x + 0.5, y + 0.5]);
  pts.sort((p, s2) => (p[0] - mid[0]) ** 2 + (p[1] - mid[1]) ** 2 - ((s2[0] - mid[0]) ** 2 + (s2[1] - mid[1]) ** 2) || p[1] - s2[1] || p[0] - s2[0]);
  const clear = (p) => pointInPolygon(p, q.poly) && !(q.pillars ?? []).some(([x, y]) => Math.abs(p[0] - x - 0.5) < 1 && Math.abs(p[1] - y - 0.5) < 1) && !(q.pit && Math.abs(p[0] - q.pit[0]) < 1.6 && Math.abs(p[1] - q.pit[1]) < 1.6) && !(avoid ?? []).some((b) => p[0] > b[0][0] - 0.5 && p[0] < b[2][0] + 0.5 && p[1] > b[0][1] - 0.5 && p[1] < b[2][1] + 0.5);
  return pts.find(clear) ?? mid;
}

/** What a room of each role is, for its GM pin. */
const ROLE_NOTE = {
  entrance: "The way in.", guard: "The first room past the entrance: its guards.", key: "Off the main way: the key to the locked door is here.",
  goal: "The end of the main way, behind a locked door: what the dungeon holds.", hall: "On the main way.", shrine: "A side room: a shrine.",
  store: "A side room: stores.", cells: "A side room: cells.", quarters: "A side room: quarters.",
  lair: "A wing's end, behind its own locked door: something worth guarding.", descent: "The end of the level's main way, behind a locked door: the stair down.",
  arrival: "The way in from the level above.", wingHall: "On a wing's way.", heart: "The heart of the maze: what it holds.",
};
