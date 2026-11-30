/**
 * AtlasScribe's mine: a dungeon of the mine theme laid from its graph (dungeon.mjs), with what a working mine has.
 * Its adit, a gallery straight from the entrance out to the map's nearest edge, open to the daylight; its cart track
 * of two rails on sleepers from the adit's mouth through the rooms and galleries of its main way to its goal (the seam
 * being worked), a spur to its ore store; ore carts on the track; and timber props across its galleries every few
 * squares. And for any dungeon of the mine theme, works or none: its walls hewn unevenly into the rock (roughWalls) and
 * a spoil heap against a wall (spoilHeap).
 *
 * Squares are the plan's. Pure.
 */
import { pointInPolygon, polygonsOverlap, distanceToPath, insidePolygon, ringDistance } from "../geom.mjs";

/** The compass side a direction square to the map runs to. */
const sideOf = (d) => (d[0] > 0 ? "e" : d[0] < 0 ? "w" : d[1] > 0 ? "s" : "n");
/** Sizes in squares: the adit's width and its most length; a rail's offset from the track's middle; timbers' spacing. */
export const MINE = { adit: 2, aditMost: 14, gauge: 0.32, timbers: 3 };

const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => [r3(p[0]), r3(p[1])];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const centerOf = (q) => [(q.rect[0] + q.rect[2]) / 2, (q.rect[1] + q.rect[3]) / 2];

/**
 * A mine's adit: from the side of its entrance room nearest the area's edge, a gallery straight out to that edge,
 * clear of every other room and corridor by a square's half at least, so no wall between them goes. laid: layDungeon's;
 * box: the area's [x0, y0, x1, y1], a box square to the map; side: "n", "e", "s" or "w", tried first when it reaches
 * that side. Returns { poly, mouth: { at, dir, width }, from } (from:
 * where it meets the room), or null when no side has a clear way out.
 */
export function aditOf(laid, box, side = null) {
  const ent = laid.rooms.find((q) => q.role === "entrance" || q.role === "arrival");
  if (!ent) return null;
  const [x0, y0, x1, y1] = box, [rx0, ry0, rx1, ry1] = ent.rect, w = MINE.adit;
  const cx0 = Math.round((rx0 + rx1) / 2 - w / 2), cy0 = Math.round((ry0 + ry1) / 2 - w / 2);
  const sides = [
    { d: ry0 - y0, dir: [0, -1], at: (c) => [c + w / 2, y0], from: (c) => [c + w / 2, ry0], poly: (c) => [[c, y0], [c + w, y0], [c + w, ry0], [c, ry0]] },
    { d: y1 - ry1, dir: [0, 1], at: (c) => [c + w / 2, y1], from: (c) => [c + w / 2, ry1], poly: (c) => [[c, ry1], [c + w, ry1], [c + w, y1], [c, y1]] },
    { d: rx0 - x0, dir: [-1, 0], at: (c) => [x0, c + w / 2], from: (c) => [rx0, c + w / 2], poly: (c) => [[x0, c], [rx0, c], [rx0, c + w], [x0, c + w]] },
    { d: x1 - rx1, dir: [1, 0], at: (c) => [x1, c + w / 2], from: (c) => [rx1, c + w / 2], poly: (c) => [[rx1, c], [x1, c], [x1, c + w], [rx1, c + w]] },
  ].filter((s) => s.d >= 1 && s.d <= MINE.aditMost).sort((a, b) => (side ? (sideOf(b.dir) === side) - (sideOf(a.dir) === side) : 0) || a.d - b.d);
  const cellSq = (c, k) => [[c[0], c[1]], [c[0] + k, c[1]], [c[0] + k, c[1] + k], [c[0], c[1] + k]];
  // (its way out widened by half a square either side, so a room or corridor beside it, even only touching, counts:
  // the floors would join and the wall between go; shortened a hair at its ends)
  const room = (poly, dir) => { const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), gx = dir[0] ? -0.05 : 0.5, gy = dir[1] ? -0.05 : 0.5; const lx = Math.min(...xs) - gx, hx = Math.max(...xs) + gx, ly = Math.min(...ys) - gy, hy = Math.max(...ys) + gy; return [[lx, ly], [hx, ly], [hx, hy], [lx, hy]]; };
  for (const s of sides) for (const k of [0, -1, 1, -2, 2, -3, 3]) {
    const c = (s.dir[0] ? cy0 : cx0) + k, poly = s.poly(c), from = s.from(c);
    // (the room's own side must hold it: both its corners there a quarter square in on the room's floor)
    const across = s.dir[0] ? [0, 1] : [1, 0];
    if (![-1, 1].every((e) => pointInPolygon([from[0] - s.dir[0] * 0.25 + across[0] * e * (w / 2 - 0.25), from[1] - s.dir[1] * 0.25 + across[1] * e * (w / 2 - 0.25)], ent.poly))) continue;
    const p = room(poly, s.dir);
    if (laid.rooms.some((q) => q !== ent && polygonsOverlap(q.poly, p))) continue;
    if (laid.corridors.some((cr) => cr.cells.some((cell) => polygonsOverlap(cellSq(cell, cr.wide), p)))) continue;
    return { poly: poly.map(pt), mouth: { at: pt(s.at(c)), dir: s.dir, width: w }, from: pt(from), room: ent.id };
  }
  return null;
}

/**
 * A mine's cart track, timbers and ore carts. laid: layDungeon's; adit: aditOf's (or null); avoid: boxes to keep the
 * track's ends out of (a level's stairs). Returns { tracks: [path], timbers: [{ a, b }], carts: [{ at, rot }] }: the
 * main track from the adit's mouth (else the entrance's middle) through the main way to the goal, and a spur from it to
 * the ore store; timbers across its open galleries. No track through a secret door.
 */
export function mineWorks(laid, adit, { avoid = [] } = {}) {
  const rooms = new Map(laid.rooms.map((q) => [q.id, q]));
  const doorMid = (d) => mid(d.a, d.b);
  // (a way into a room by a secret door, as Secrets: many makes a side room's: no rails to give it away)
  const secretEnd = (c) => laid.doors.some((d) => d.kind === "secret" && [c.cells[0], c.cells.at(-1)].some((cell) => Math.hypot(doorMid(d)[0] - cell[0] - c.wide / 2, doorMid(d)[1] - cell[1] - c.wide / 2) <= c.wide / 2 + 0.75));
  const ways = laid.corridors.filter((c) => (c.kind === "open" || c.kind === "locked") && !secretEnd(c));
  const ent = laid.rooms.find((q) => q.role === "entrance" || q.role === "arrival"), goal = laid.rooms.find((q) => q.role === "goal");
  if (!ent) return { tracks: [], timbers: [], carts: [] };
  // (a breadth-first walk over the ways from a room: the corridors taken to each)
  const walk = (from) => {
    const prev = new Map([[from.id, null]]), queue = [from.id];
    while (queue.length) {
      const id = queue.shift();
      for (const c of ways) {
        const next = c.a === id ? c.b : c.b === id ? c.a : null;
        if (next == null || prev.has(next)) continue;
        prev.set(next, { c, from: id });
        queue.push(next);
      }
    }
    return prev;
  };
  const prev = walk(ent);
  const route = (to) => { const steps = []; let id = to?.id; if (id == null || !prev.has(id)) return null; while (prev.get(id)) { steps.unshift({ ...prev.get(id), to: id }); id = prev.get(id).from; } return steps; };
  // (where a corridor leaves a room: the door nearest its first or last square)
  const cellMid = (c, cell) => [cell[0] + c.wide / 2, cell[1] + c.wide / 2];
  const doorAt = (room, p) => { const ds = laid.doors.filter((d) => d.room === room); if (!ds.length) return null; const m = ds.map((d) => mid(d.a, d.b)); return m.reduce((b, q) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(b[0] - p[0], b[1] - p[1]) ? q : b)); };
  // (a door's point a square inside its room)
  // (not a point on the wall's own line, beside the door)
  const inside = (room, d) => { if (!d) return null; const q = rooms.get(room); for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const p = [d[0] + dx, d[1] + dy]; if (pointInPolygon(p, q.poly) && distanceToPath(p, [...q.poly, q.poly[0]]) > 0.1) return p; } return null; };
  // (across a room from one point to another square to its walls: straight when they line up, else around one
  // corner, the one that keeps off its pillars, else by its middle)
  const pillarSq = (q) => (q.pillars ?? []).map(([x, y]) => [[x - 0.4, y - 0.4], [x + 1.4, y - 0.4], [x + 1.4, y + 1.4], [x - 0.4, y + 1.4]]);
  // (and off the boxes to avoid, a level's stairs, by as much: its ends are cut back out of them after)
  const avoidSq = avoid.map((b) => [[b[0][0] - 0.4, b[0][1] - 0.4], [b[2][0] + 0.4, b[0][1] - 0.4], [b[2][0] + 0.4, b[2][1] + 0.4], [b[0][0] - 0.4, b[2][1] + 0.4]]);
  const clear = (q, a, b) => { const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4)); for (let i = 1; i < n; i++) { const p = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]; if (!pointInPolygon(p, q.poly) || pillarSq(q).some((sq) => pointInPolygon(p, sq)) || avoidSq.some((sq) => pointInPolygon(p, sq))) return false; } return pointInPolygon(a, q.poly) && pointInPolygon(b, q.poly) && !pillarSq(q).some((sq) => pointInPolygon(a, sq) || pointInPolygon(b, sq)); };
  // (a room's point moved off the boxes to avoid: the nearest half square clear of them and its pillars, well in)
  const clearOf = (room, p) => {
    const q = rooms.get(room), bad = (c) => avoidSq.some((sq) => pointInPolygon(c, sq)) || pillarSq(q).some((sq) => pointInPolygon(c, sq)) || !pointInPolygon(c, q.poly) || distanceToPath(c, [...q.poly, q.poly[0]]) < 0.5;
    if (!p || !avoidSq.some((sq) => pointInPolygon(p, sq))) return p;
    const [x0, y0, x1, y1] = q.rect, cand = [];
    for (let x = x0 + 0.5; x < x1; x += 0.5) for (let y = y0 + 0.5; y < y1; y += 0.5) if (!bad([x, y])) cand.push([x, y]);
    return cand.sort((a, b) => Math.hypot(a[0] - p[0], a[1] - p[1]) - Math.hypot(b[0] - p[0], b[1] - p[1]))[0] ?? p;
  };
  const across = (room, a, b) => {
    const q = rooms.get(room);
    if (!a || !b) return [a ?? b ?? centerOf(q)];
    if ((Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6) && clear(q, a, b)) return [a, b];
    for (const c of [[b[0], a[1]], [a[0], b[1]]]) if (clear(q, a, c) && clear(q, c, b)) return [a, c, b];
    // (else around two corners, by a line across the room square by square)
    const [x0, y0, x1, y1] = q.rect;
    for (let m = 0.5; m < Math.max(x1 - x0, y1 - y0); m += 1) {
      for (const v of [x0 + m, x1 - m]) { const c1 = [v, a[1]], c2 = [v, b[1]]; if (v > x0 && v < x1 && clear(q, a, c1) && clear(q, c1, c2) && clear(q, c2, b)) return [a, c1, c2, b]; }
      for (const v of [y0 + m, y1 - m]) { const c1 = [a[0], v], c2 = [b[0], v]; if (v > y0 && v < y1 && clear(q, a, c1) && clear(q, c1, c2) && clear(q, c2, b)) return [a, c1, c2, b]; }
    }
    // (else by the room's middle row, square to its walls all the same)
    const c = centerOf(q);
    return [a, [a[0], c[1]], [b[0], c[1]], b];
  };
  const trackOf = (steps, start, from = null) => {
    const path = [...start];
    // (into the first room by the adit, from a point given on another track, or from its middle)
    let enter = from ?? (start.length ? inside(steps[0]?.from ?? ent.id, start.at(-1)) : null);
    for (const s of steps) {
      const cells = s.c.a === s.from ? s.c.cells : [...s.c.cells].reverse();
      const first = cellMid(s.c, cells[0]), last = cellMid(s.c, cells.at(-1));
      const d0 = doorAt(s.from, first), d1 = doorAt(s.to, last);
      // (across the room to its door, along the corridor's squares, in by the other's; from the doorway itself when
      // the stairs stand just inside it)
      const out = inside(s.from, d0), blocked = (p) => p && avoidSq.some((sq) => pointInPolygon(p, sq));
      if (!(s === steps[0] && !path.length && !enter && blocked(out))) path.push(...across(s.from, enter ?? clearOf(s.from, centerOf(rooms.get(s.from))), out));
      if (d0) path.push(d0);
      for (const cell of cells) path.push(cellMid(s.c, cell));
      if (d1) path.push(d1);
      enter = inside(s.to, d1);
    }
    // (and into the last room, to its middle as near as the stairs let it, or only to its doorway when they stand just
    // inside it)
    if (steps.length && enter && avoidSq.some((sq) => pointInPolygon(enter, sq))) return tidy(path.map(pt));
    if (steps.length) { const end = clearOf(steps.at(-1).to, centerOf(rooms.get(steps.at(-1).to))); path.push(...(enter ? across(steps.at(-1).to, enter, clearOf(steps.at(-1).to, [enter[0] + (end[0] - enter[0]) * (Math.abs(end[0] - enter[0]) > Math.abs(end[1] - enter[1]) ? 1 : 0), enter[1] + (end[1] - enter[1]) * (Math.abs(end[1] - enter[1]) >= Math.abs(end[0] - enter[0]) ? 1 : 0)])) : [end])); }
    return tidy(path.map(pt));
  };
  const tracks = [];
  const start = adit ? [adit.mouth.at, adit.from] : [];
  const main = goal ? route(goal) : null;
  if (main?.length) tracks.push(trackOf(main, start));
  else if (adit) tracks.push(tidy([adit.mouth.at, adit.from, centerOf(ent)].map(pt)));
  if (tracks[0]) tracks[0] = clipEnds(tracks[0], avoid);
  // (a spur to the ore store, from where its way leaves the main track's rooms)
  const store = laid.rooms.find((q) => q.role === "store");
  const onMain = new Set([ent.id, ...(main ?? []).map((s) => s.to)]);
  if (store && !onMain.has(store.id)) {
    const back = route(store);
    // (from the main track where it crosses the room the spur leaves, the point on it nearest the spur's door)
    if (back?.length && tracks.length) {
      const k = back.findIndex((s) => !onMain.has(s.to)), spur = back.slice(Math.max(0, k));
      if (spur.length) {
        const s0 = spur[0], cells = s0.c.a === s0.from ? s0.c.cells : [...s0.c.cells].reverse(), toward = inside(s0.from, doorAt(s0.from, cellMid(s0.c, cells[0])));
        const q = rooms.get(s0.from), on = toward && nearestOn(tracks[0], toward, (p) => pointInPolygon(p, q.poly) && distanceToPath(p, [...q.poly, q.poly[0]]) > 0.4);
        tracks.push(trackOf(spur, [], on ? pt(on) : null));
      }
    }
  }
  // Timbers: across each open gallery every few squares, from wall to wall
  const timbers = [];
  for (const c of ways) for (let k = 1; k < c.cells.length - 1; k += MINE.timbers) {
    const [x, y] = c.cells[k], prevC = c.cells[k - 1], nextC = c.cells[k + 1];
    const along = Math.abs(nextC[0] - prevC[0]) >= Math.abs(nextC[1] - prevC[1]) ? 0 : 1;
    // (only on a straight run: a beam on a bend would cross the corner)
    if (along === 0 ? prevC[1] !== y || nextC[1] !== y : prevC[0] !== x || nextC[0] !== x) continue;
    const m = [x + c.wide / 2, y + c.wide / 2];
    timbers.push(along === 0 ? { a: pt([m[0], y]), b: pt([m[0], y + c.wide]) } : { a: pt([x, m[1]]), b: pt([x + c.wide, m[1]]) });
  }
  // (each track's ends kept out of the boxes to avoid: cut back to the last point clear of them)
  for (let k = 0; k < tracks.length; k++) tracks[k] = clipEnds(tracks[k], avoid);
  // Ore carts: one by the entrance's end of the track, one at the seam's, each slid along it clear of the doorways
  // (nor on a fallen roof's rubble)
  const carts = [], doors = laid.doors.map(doorMid), rubble = laid.rubble ?? [];
  for (const t of tracks.slice(0, 1)) for (const f of [0.15, 0.85]) {
    for (const g of [0, 0.03, -0.03, 0.06, -0.06, 0.09, -0.09, 0.12, -0.12]) {
      const at = alongPath(t, f + g);
      if (at && doors.every((d) => Math.hypot(d[0] - at.at[0], d[1] - at.at[1]) >= 1.2) && !rubble.some(([x, y]) => at.at[0] > x - 0.7 && at.at[0] < x + 1.7 && at.at[1] > y - 0.7 && at.at[1] < y + 1.7)) { carts.push(at); break; }
    }
  }
  return { tracks, timbers, carts };
}

/** A path's points with repeats and points on a straight run between their neighbors left out. */
function tidy(path) {
  const out = [];
  for (const p of path) if (!out.length || Math.hypot(p[0] - out.at(-1)[0], p[1] - out.at(-1)[1]) > 1e-6) out.push(p);
  // (a point is dropped only on a straight run on, not where the path turns back on itself)
  return out.filter((p, i) => { if (i === 0 || i === out.length - 1) return true; const a = out[i - 1], c = out[i + 1]; return Math.abs((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) > 1e-6 || (p[0] - a[0]) * (c[0] - p[0]) + (p[1] - a[1]) * (c[1] - p[1]) < 0; });
}

/** The point on a path nearest p of those where ok holds (sampled every tenth of a square, then exact on its stretch). */
function nearestOn(path, p, ok) {
  let best = null, bd = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let t = 0; t <= l; t += 0.1) { const q = [a[0] + ((b[0] - a[0]) * t) / (l || 1), a[1] + ((b[1] - a[1]) * t) / (l || 1)]; const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd && ok(q)) { bd = d; best = q; } }
  }
  if (!best) return null;
  // (squared to the grid's half squares, as the rest of the track is)
  const snap = [Math.round(best[0] * 2) / 2, Math.round(best[1] * 2) / 2];
  return path.some((a, i) => i && distanceToPath(snap, [path[i - 1], a]) < 1e-6) && ok(snap) ? snap : best;
}

/** A path with its ends cut back out of the boxes given ([[x0, y0], .., [x1, y1], ..]), a square's fifth clear. */
function clipEnds(path, boxes) {
  if (!boxes.length || path.length < 2) return path;
  const inBox = (p) => boxes.some((b) => p[0] > b[0][0] - 0.2 && p[0] < b[2][0] + 0.2 && p[1] > b[0][1] - 0.2 && p[1] < b[2][1] + 0.2);
  const cut = (pts) => {
    if (!inBox(pts[0])) return pts;
    // (walk in from the end until clear of the boxes, then end there)
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = 0.1; t <= l; t += 0.1) { const q = [a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l]; if (!inBox(q)) return [pt(q), ...pts.slice(i)]; }
    }
    return pts;
  };
  const out = cut([...cut(path)].reverse()).reverse();
  return out.length >= 2 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) > 1 ? out : path;
}

/** The point a share f along a path, and the path's turn there in degrees: { at, rot }. */
function alongPath(path, f) {
  const L = path.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
  let want = L * f;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (want <= l && l > 0) return { at: pt([a[0] + ((b[0] - a[0]) * want) / l, a[1] + ((b[1] - a[1]) * want) / l]), rot: r3((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) };
    want -= l;
  }
  return null;
}

/**
 * How a mine's walls are left rough: the farthest a wall is cut back into the rock (squares), the length of its slow
 * waves, the step it's worked at, how near the area's edge or a secret passage it stays where it was (a pinned point
 * gives its own reach) and over how far it eases out from there, how near a corner it eases, and the least rock kept
 * between two parts of the floor.
 */
export const ROUGH = { most: 0.6, wave: 2.4, step: 0.5, pin: 1.1, ease: 1.2, corner: 1.6, keep: 0.5 };

/**
 * A mine's floor with its walls cut back unevenly into the rock, never in (the caller's simplifying aside, a few
 * hundredths of a square): so its galleries and rooms are of uneven width, as hewn rock is, and everything laid on the
 * floor stays on it. rings: the floor's rings (holes among them); pins: points [x, y, reach] the walls keep to within
 * reach of them; paths: closed rings the walls keep to within ROUGH.pin of them; area: the polygon the floor stays
 * inside. Rings under 3 square squares (pillars) are left as they are. Returns the new rings.
 */
export function roughWalls(rings, r, { pins = [], paths = [], area = null } = {}) {
  const R = ROUGH;
  // (whether a point is on the floor, even-odd over all its rings, by the edges in its row of a square only: a maze's
  // ring has thousands of points and a box as big as the map)
  const rows = new Map();
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    if (a[1] === b[1]) continue;
    for (let y = Math.floor(Math.min(a[1], b[1])); y <= Math.floor(Math.max(a[1], b[1])); y++) { if (!rows.has(y)) rows.set(y, []); rows.get(y).push([a, b]); }
  }
  const inFloor = (p) => {
    let n = 0;
    for (const [a, b] of rows.get(Math.floor(p[1])) ?? []) if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) n++;
    return n % 2 === 1;
  };
  // (the pins in cells of 2 squares, so a point looks only at those near it)
  const cell = 2, grid = new Map(), reach = Math.max(0, ...pins.map((q) => q[2])) + R.ease;
  for (const q of pins) { const k = `${Math.floor(q[0] / cell)},${Math.floor(q[1] / cell)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(q); }
  const span = Math.ceil(reach / cell);
  // (how far past the nearest pin's reach a point lies, up to ROUGH.ease past it: beyond that it makes no difference)
  const pinned = (p) => {
    let best = R.ease;
    const ci = Math.floor(p[0] / cell), cj = Math.floor(p[1] / cell);
    for (let dj = -span; dj <= span; dj++) for (let di = -span; di <= span; di++) for (const q of grid.get(`${ci + di},${cj + dj}`) ?? []) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1]) - q[2]);
    for (const h of paths) if (best > 0) best = Math.min(best, ringDistance(p, h) - R.pin);
    if (area && best > 0) best = Math.min(best, ringDistance(p, area) - R.pin);
    return best;
  };
  const areaOf = (ring) => Math.abs(ring.reduce((t, p, i) => { const q = ring[(i + 1) % ring.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  return rings.map((ring, ri) => {
    if (areaOf(ring) < 3) return ring;
    // (points every step along the ring, each with the corner it lies nearest)
    const pts = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / R.step));
      for (let k = 0; k < n; k++) pts.push({ p: [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], u: [(b[0] - a[0]) / (L || 1), (b[1] - a[1]) / (L || 1)], turn: k === 0 });
    }
    // (how far along the ring each point lies from the nearest true corner: where the wall turns, not where a straight
    // run happens to have a point, as a wall built of squares does at every square)
    const corners = pts.map((q, k) => q.turn && Math.abs(q.u[0] * pts[(k - 1 + pts.length) % pts.length].u[1] - q.u[1] * pts[(k - 1 + pts.length) % pts.length].u[0]) > 0.17);
    const m = pts.length, near = new Array(m).fill(Infinity);
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 2 * m; k++) { const i = pass ? (2 * m - 1 - k) % m : k % m, j = pass ? (i + 1) % m : (i - 1 + m) % m; near[i] = corners[i] ? 0 : Math.min(near[i], near[j] + R.step); }
    pts.forEach((q, k) => { q.corner = near[k]; });
    // (slow waves along the ring, a value a wave and smooth between, closing on itself)
    const total = pts.length * R.step, waves = Math.max(2, Math.round(total / R.wave)), wr = r.fork("rough", ri), lat = Array.from({ length: waves }, () => wr.next());
    const wave = (s) => { const x = (s / total) * waves, i = Math.floor(x) % waves, t = x - Math.floor(x), e = t * t * (3 - 2 * t); return lat[i] * (1 - e) + lat[(i + 1) % waves] * e; };
    return pts.map(({ p, u, corner }, k) => {
      // (out of the floor: the side of the ring away from it)
      let n = [u[1], -u[0]];
      if (inFloor([p[0] + n[0] * 0.2, p[1] + n[1] * 0.2])) n = [-n[0], -n[1]];
      const ease = Math.max(0, Math.min(1, pinned(p) / R.ease)) * Math.min(1, corner / R.corner);
      let push = R.most * wave(k * R.step) * ease;
      if (push <= 0.02) return p;
      // (never so far that less than ROUGH.keep of rock stays between it and another part of the floor, or past the area)
      for (let t = 0.1; t <= push * 2 + R.keep + 1e-9; t += 0.1) {
        const q = [p[0] + n[0] * t, p[1] + n[1] * t];
        if (inFloor(q) || (area && !insidePolygon(q, area))) { push = Math.min(push, Math.max(0, (t - R.keep) / 2)); break; }
      }
      return [p[0] + n[0] * push, p[1] + n[1] * push];
    });
  });
}

/** A mine's spoil heap: its radius in squares (least: where no room has space for that), how far it keeps off the track,
 * doors, furniture, what it only keeps from covering (mark) and what's avoided, and how far past its radius from a wall
 * it may lie (wall: so it lies against one). */
export const SPOIL = { r: [1.1, 1.5], least: 0.9, track: 0.6, door: 1.2, furniture: 0.5, mark: 0.2, avoid: 1, wall: 0.3 };

/**
 * A mine's spoil heap of broken rock, heaped against a wall: in its worked-out stopes, else a fallen or flooded stope,
 * else the seam being worked or the ore store, else a hall, where it keeps off the track, the doors, the furniture and
 * the boxes to avoid (a level's stairs, a trap's squares and where it lands a token). laid: layDungeon's; tracks: the
 * works' track paths; furniture: points [x, y] (its furniture and carts); marks: points it only keeps from covering (the
 * rooms' pins, the levers, the timbers' ends and middles); avoid: polygons; ok(p): false where the heap may not go (cut
 * off the map), the next room tried. Where no room has space, a smaller heap (SPOIL.least) is tried again. Returns
 * { at, r, room } or null when no room has space.
 */
export function spoilHeap(laid, r, { tracks = [], furniture = [], marks = [], avoid = [], ok = () => true } = {}) {
  const first = r.range(...SPOIL.r);
  const doors = laid.doors.map((d) => mid(d.a, d.b));
  const order = ["cells", "lair", "goal", "store", "hall"].flatMap((role) => laid.rooms.filter((q) => q.role === role));
  // (where no room has space for it, a smaller heap)
  for (const rad of [first, SPOIL.least]) for (const q of order) {
    const ring = [...q.poly, q.poly[0]], [x0, y0, x1, y1] = q.rect, pillars = (q.pillars ?? []).map(([x, y]) => [x + 0.5, y + 0.5]);
    const best = [];
    for (let x = x0 + 0.5; x < x1; x += 0.5) for (let y = y0 + 0.5; y < y1; y += 0.5) {
      const p = [x, y], wall = distanceToPath(p, ring);
      if (!pointInPolygon(p, q.poly) || wall < rad * 0.7 || wall > rad + SPOIL.wall || !ok(p)) continue;
      if (tracks.some((t) => distanceToPath(p, t) < rad + SPOIL.track) || doors.some((d) => Math.hypot(d[0] - x, d[1] - y) < rad + SPOIL.door)) continue;
      if (furniture.some((f) => Math.hypot(f[0] - x, f[1] - y) < rad + SPOIL.furniture) || marks.some((f) => Math.hypot(f[0] - x, f[1] - y) < rad + SPOIL.mark) || pillars.some((c) => Math.hypot(c[0] - x, c[1] - y) < rad + 0.8)) continue;
      if (avoid.some((a) => pointInPolygon(p, a) || distanceToPath(p, [...a, a[0]]) < rad + SPOIL.avoid)) continue;
      best.push({ p, wall });
    }
    // (heaped against the wall: the spot nearest it)
    best.sort((a, b) => a.wall - b.wall || a.p[0] - b.p[0] || a.p[1] - b.p[1]);
    if (best.length) return { at: pt(best[0].p), r: r3(rad), room: q.id };
  }
  return null;
}
