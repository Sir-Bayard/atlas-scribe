/**
 * Worn paths on a battle map (B6): the ground trodden bare between what people walk between, each found as the
 * cheapest way over the ground (a grid search): from every outside door of a building, and from every campfire or
 * fire pit, to the nearest road; from a well to the nearest door. Buildings, walls and fences, trunks, cliffs and big
 * props stop it, water and banks cost dear, a road costs least, so a path joins the road where people would. Pure;
 * squares.
 */
import { pointInPolygon, distanceToPath } from "../geom.mjs";
import { edgeSpan, shiftRight, resample } from "./terrain.mjs";
import { trunkRing } from "./trunks.mjs";

/**
 * cell: the grid, in squares; costs of a cell: water, a bank or slope face, the woods' floor, a road (each times the
 * open ground's 1); width: a path's width; least, most: path lengths kept (shorter: the door is on the road; longer:
 * nothing near to walk to); well: how far a well looks for a door; props: what a path walks around.
 */
export const PATHS = { cell: 0.5, water: 25, face: 3, woods: 1.4, road: 0.25, width: 0.9, least: 1.5, most: 30, well: 14, props: ["wagon", "cart", "tent", "well", "barrel", "crate", "firewood", "hay", "sacks", "trough", "boulder", "statue", "fountain", "sledge", "stall", "stall-long"] };

/** The worn paths of a battle layout's items (W by H squares): [{ kind: "worn", id, from, path, width }]. */
export function wornPaths(items, W, H) {
  const C = PATHS.cell, nx = Math.ceil(W / C), ny = Math.ceil(H / C), N = nx * ny;
  const cost = new Float32Array(N).fill(1), road = new Uint8Array(N);
  const at = (i) => [(i % nx + 0.5) * C, (Math.floor(i / nx) + 0.5) * C];
  // (each kind of ground marked on the cells whose middles it covers, in a box around it)
  const mark = (box, test, value, how = "max") => {
    const i0 = Math.max(0, Math.floor(box[0] / C)), i1 = Math.min(nx - 1, Math.floor(box[2] / C)), j0 = Math.max(0, Math.floor(box[1] / C)), j1 = Math.min(ny - 1, Math.floor(box[3] / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i, p = [(i + 0.5) * C, (j + 0.5) * C];
      if (!test(p)) continue;
      if (how === "set") cost[k] = value; else cost[k] = Math.max(cost[k], value);
    }
  };
  const boxOf = (pts, pad) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a - pad, b - pad, c + pad, d + pad]; };
  for (const a of items.filter((i) => i.kind === "tree")) mark(boxOf([[a.x, a.y]], 3), (p) => Math.hypot(p[0] - a.x, p[1] - a.y) < 2.2, PATHS.woods);
  for (const w of items.filter((i) => i.kind === "water")) {
    if (Array.isArray(w.poly) && w.poly.length >= 3) mark(boxOf(w.poly, 0.5), (p) => pointInPolygon(p, w.poly), PATHS.water);
    else if (Array.isArray(w.path) && w.path.length >= 2) mark(boxOf(w.path, (w.width ?? 1) / 2 + 0.5), (p) => distanceToPath(p, w.path) < (w.width ?? 1) / 2 + 0.1, PATHS.water);
  }
  for (const e of items.filter((i) => i.kind === "edge" && Array.isArray(i.path))) {
    const span = edgeSpan(e), mid = shiftRight(resample(e.path, 0.5), span / 2);
    mark(boxOf(mid, span), (p) => distanceToPath(p, mid) < span / 2 + 0.1, e.style === "cliff" ? Infinity : PATHS.face);
  }
  // (a road: cheap to walk, and where a path ends; a bridge's or ford's deck is a road over the water)
  for (const w of items.filter((i) => i.kind === "way" && !i.faint && Array.isArray(i.path) && i.path.length >= 2)) {
    const half = (w.width ?? 1) / 2, box = boxOf(w.path, half + 0.5);
    const i0 = Math.max(0, Math.floor(box[0] / C)), i1 = Math.min(nx - 1, Math.floor(box[2] / C)), j0 = Math.max(0, Math.floor(box[1] / C)), j1 = Math.min(ny - 1, Math.floor(box[3] / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i;
      if (distanceToPath([(i + 0.5) * C, (j + 0.5) * C], w.path) < half) { road[k] = 1; if (cost[k] !== Infinity) cost[k] = PATHS.road; }
    }
  }
  for (const c of items.filter((i) => i.kind === "crossing" && Array.isArray(i.at))) mark(boxOf([c.at], 3), (p) => Math.hypot(p[0] - c.at[0], p[1] - c.at[1]) < Math.max(c.length ?? 2, c.width ?? 2) / 2, PATHS.road, "set");
  // (what stops it: buildings, trunks, big props)
  const shells = items.filter((i) => i.kind === "shell" && ((i.floor ?? 0) === 0 || !!i.ship) && Array.isArray(i.ring) && i.ring.length >= 3);
  for (const s of shells) mark(boxOf(s.ring, 0.3), (p) => pointInPolygon(p, s.ring) || distanceToPath(p, [...s.ring, s.ring[0]]) < 0.2, Infinity);
  for (const t of items.filter((i) => i.kind === "tree" && i.trunk)) { const ring = trunkRing(t); mark(boxOf(ring, 0.3), (p) => Math.hypot(p[0] - t.x, p[1] - t.y) < t.trunk.r + 0.15, Infinity); }
  for (const t of items.filter((i) => i.kind === "greattree" && Number.isFinite(i.r))) mark([t.x - t.r - 0.5, t.y - t.r - 0.5, t.x + t.r + 0.5, t.y + t.r + 0.5], (p) => Math.hypot(p[0] - t.x, p[1] - t.y) < t.r + 0.15, Infinity);
  // (and the walls and fences that stop a walker on the scene, as the play check has them: a hedge or garden wall
  // is stepped over)
  for (const w of items.filter((i) => Array.isArray(i.path) && i.path.length >= 2 && ((i.kind === "wall" && (["stone", "palisade"].includes(i.class) || i.curtain || (i.height ?? 0) >= 1)) || (i.kind === "boundary" && i.class === "fence"))))
    mark(boxOf(w.path, 0.6), (p) => distanceToPath(p, w.path) < 0.3, Infinity);
  for (const p0 of items.filter((i) => i.kind === "prop" && PATHS.props.includes(i.class) && Number.isFinite(i.x))) mark(boxOf([[p0.x, p0.y]], 1.6), (p) => Math.hypot(p[0] - p0.x, p[1] - p0.y) < (["wagon", "tent"].includes(p0.class) ? 1.4 : ["cart", "stall-long"].includes(p0.class) ? 1 : 0.5), Infinity);
  const cellOf = ([x, y]) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : Math.floor(y / C) * nx + Math.floor(x / C));

  /** The cheapest way from a point to the first cell done() accepts, as points, or null. */
  const search = (from, done, limit = PATHS.most) => {
    const s0 = cellOf(from);
    if (s0 < 0) return null;
    const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = [];
    const push = (k, d) => { heap.push([d, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    dist[s0] = 0; push(s0, 0);
    const steps = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    while (heap.length) {
      const [d, k] = pop();
      if (d > dist[k]) continue;
      if (k !== s0 && done(k)) {
        const out = [];
        for (let q = k; q >= 0; q = prev[q]) out.push(at(q));
        return out.reverse();
      }
      // (past what a kept path could cost, even all on a road's or the woods' ground)
      if (d > limit * PATHS.woods + 2) break;
      const i = k % nx, j = Math.floor(k / nx);
      for (const [di, dj, l] of steps) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const q = jj * nx + ii, c = (cost[q] + cost[k]) / 2;
        if (c === Infinity || !Number.isFinite(c)) continue;
        // (no corner cut between two blocked cells)
        if (di && dj && (cost[j * nx + ii] === Infinity || cost[jj * nx + i] === Infinity)) continue;
        const nd = d + c * l * C;
        if (nd < dist[q]) { dist[q] = nd; prev[q] = k; push(q, nd); }
      }
    }
    return null;
  };
  const out = [];
  // (with no road on the map, nothing to walk to: no path)
  if (!road.some(Boolean)) return out;
  const keep = (from, path, id) => {
    if (!path || path.length < 2) return;
    const len = path.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0), 0);
    if (len < PATHS.least || len > PATHS.most) return;
    out.push({ kind: "worn", id, from, path: smooth(path), width: PATHS.width });
  };
  // (each outside door, out to the nearest road)
  const doors = [];
  for (const s of shells) {
    const cx = s.ring.reduce((t, p) => t + p[0], 0) / s.ring.length, cy = s.ring.reduce((t, p) => t + p[1], 0) / s.ring.length;
    (s.walls ?? []).filter((w) => w.type === "door" && w.a && w.b).forEach((w, n) => {
      const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
      let o = [-(w.b[1] - w.a[1]) / L, (w.b[0] - w.a[0]) / L];
      if (o[0] * (m[0] - cx) + o[1] * (m[1] - cy) < 0) o = [-o[0], -o[1]];
      const p = [m[0] + o[0] * 0.6, m[1] + o[1] * 0.6];
      if (cost[cellOf(p)] === Infinity) return;
      doors.push(p);
      keep(s.from ?? s.id, search(p, (k) => road[k] === 1), `${s.id}/path${n + 1}`);
    });
  }
  // (each fire out to the nearest road; a well to the nearest door)
  for (const f of firesOf(items)) {
    const start = [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]].map(([dx, dy]) => [f.x + dx, f.y + dy]).find((p) => cellOf(p) >= 0 && cost[cellOf(p)] !== Infinity);
    if (start) keep(f.from, search(start, (k) => road[k] === 1), `${f.id}/path`);
  }
  for (const w of items.filter((i) => i.kind === "prop" && i.class === "well" && Number.isFinite(i.x))) {
    const near = doors.filter((d) => Math.hypot(d[0] - w.x, d[1] - w.y) < PATHS.well).map((d) => cellOf(d));
    if (!near.length) continue;
    const start = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [w.x + dx, w.y + dy]).find((p) => cellOf(p) >= 0 && cost[cellOf(p)] !== Infinity);
    if (start) keep(w.from ?? w.id, search(start, (k) => near.includes(k), PATHS.well), `${w.id}/path`);
  }
  return out;
}

/**
 * A battle layout's campfires and fire pits, wherever they stand: [{ id, from, x, y }]. A plan's fire is a prop until
 * the layout's lights are made, then a light (class campfire or firepit) carrying where it stands.
 */
export function firesOf(items) {
  const out = [];
  for (const i of items) {
    if (i.kind === "prop" && (i.class === "campfire" || i.class === "firepit") && Number.isFinite(i.x)) out.push({ id: i.id, from: i.from ?? i.id, x: i.x, y: i.y });
    else if (i.kind === "light" && (i.class === "campfire" || i.class === "firepit") && Array.isArray(i.at)) out.push({ id: i.from ?? i.id, from: i.from ?? i.id, x: i.at[0], y: i.at[1] });
  }
  return out;
}

/** A path on the grid smoothed: points that add little dropped, its corners cut twice. */
function smooth(path) {
  let pts = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const a = pts.at(-1), b = path[i + 1], p = path[i];
    if (distanceToPath(p, [a, b]) > 0.2) pts.push(p);
  }
  pts.push(path.at(-1));
  for (let t = 0; t < 2; t++) pts = [pts[0], ...pts.slice(0, -1).flatMap((a, i) => { const b = pts[i + 1]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; }).slice(1, -1), pts.at(-1)];
  return pts.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
}
