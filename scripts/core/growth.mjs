/**
 * A settlement grown over its land: the cost of reaching every point from where it was founded (cheap over flat dry
 * ground, dear up slopes, across a river or through marsh, never into the sea or over a cliff), the stage of growth
 * that covers a given area, and that stage's outline: a city on a headland founded at its tip grows back toward the
 * neck in arcs, its wall around the last of them. Pure: runs anywhere.
 * Squares.
 */

/**
 * The cost of reaching each point of a grid from the site. W, H: the map (squares); cell: the grid's spacing; site:
 * [x, y]; step(x, y): the cost of a square's travel there (1 on open ground, more where it's harder; Infinity where it
 * can't be crossed). Returns { cost (Float64Array, Infinity where unreached), nx, ny, cell, site }.
 */
export function growthField({ W, H, cell = 1, site, step }) {
  const nx = Math.ceil(W / cell) + 1, ny = Math.ceil(H / cell) + 1, n = nx * ny;
  const own = new Float64Array(n), cost = new Float64Array(n).fill(Infinity);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) own[j * nx + i] = step(Math.min(W, i * cell), Math.min(H, j * cell));
  const si = Math.max(0, Math.min(nx - 1, Math.round(site[0] / cell))), sj = Math.max(0, Math.min(ny - 1, Math.round(site[1] / cell)));
  // (a binary heap of point indices by cost, stale entries skipped)
  const heap = [], keys = [];
  const push = (k, c) => {
    heap.push(k); keys.push(c);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (keys[p] <= keys[i]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; [keys[p], keys[i]] = [keys[i], keys[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], c = keys[0], k = heap.pop(), kc = keys.pop();
    if (heap.length) {
      heap[0] = k; keys[0] = kc;
      let i = 0;
      for (;;) {
        const a = 2 * i + 1, b = a + 1;
        let m = i;
        if (a < heap.length && keys[a] < keys[m]) m = a;
        if (b < heap.length && keys[b] < keys[m]) m = b;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; [keys[m], keys[i]] = [keys[i], keys[m]]; i = m;
      }
    }
    return [top, c];
  };
  const s0 = sj * nx + si;
  if (!Number.isFinite(own[s0])) own[s0] = 1; // (the site itself is always reached)
  cost[s0] = 0; push(s0, 0);
  const D = Math.SQRT2 * cell;
  const nb = [[1, 0, cell], [-1, 0, cell], [0, 1, cell], [0, -1, cell], [1, 1, D], [1, -1, D], [-1, 1, D], [-1, -1, D]];
  while (heap.length) {
    const [k, c] = pop();
    if (c > cost[k]) continue;
    const i = k % nx, j = (k - i) / nx;
    for (const [di, dj, len] of nb) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const m = b * nx + a;
      if (!Number.isFinite(own[m])) continue;
      const nc = c + len * (own[k] + own[m]) / 2;
      if (nc < cost[m]) { cost[m] = nc; push(m, nc); }
    }
  }
  return { cost, nx, ny, cell, site, W, H, own };
}

/**
 * The cost at which the grown ground covers an area (square squares), not counting points it can't cross (nor, given
 * only(k), the grid points that's false for: a river it crosses but doesn't build on); and the area it covers at that
 * cost, and all it can reach. g: growthField's.
 */
export function costForArea(g, want, only = null) {
  const per = g.cell * g.cell;
  const reached = [];
  for (let k = 0; k < g.cost.length; k++) if (Number.isFinite(g.cost[k]) && (!only || only(k))) reached.push(g.cost[k]);
  reached.sort((a, b) => a - b);
  const n = Math.min(reached.length - 1, Math.max(0, Math.round(want / per) - 1));
  return { cost: reached[n] ?? 0, area: (n + 1) * per, all: reached.length * per };
}

/**
 * The outline of the ground grown by a cost: the loop around the site where the cost crosses it (marching squares on
 * the grid's points, unreached points and the map's edge counted as beyond it), the biggest such loop holding the site,
 * its holes filled. Returns a polygon in squares, or null.
 */
export function outlineAt(g, level) {
  const { nx, ny, cell, cost } = g;
  const v = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? 1 : Number.isFinite(cost[j * nx + i]) ? (cost[j * nx + i] <= level ? -1 : 1) * Math.max(1e-6, Math.abs(cost[j * nx + i] - level)) : 1);
  // (segments between edge midpoints, interpolated where the value crosses 0; the grid padded by one so loops close)
  const segs = [];
  const P = (i, j) => [i * cell, j * cell];
  const lerp = (p, q, a, b) => { const t = a / (a - b); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
  for (let j = -1; j < ny; j++) for (let i = -1; i < nx; i++) {
    const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
    const idx = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
    if (idx === 0 || idx === 15) continue;
    const top = () => lerp(P(i, j), P(i + 1, j), a, b), right = () => lerp(P(i + 1, j), P(i + 1, j + 1), b, c);
    const bottom = () => lerp(P(i, j + 1), P(i + 1, j + 1), d, c), left = () => lerp(P(i, j), P(i, j + 1), a, d);
    const add = (p, q) => segs.push([p, q]);
    switch (idx) {
      case 1: case 14: add(left(), top()); break;
      case 2: case 13: add(top(), right()); break;
      case 3: case 12: add(left(), right()); break;
      case 4: case 11: add(right(), bottom()); break;
      case 6: case 9: add(top(), bottom()); break;
      case 7: case 8: add(left(), bottom()); break;
      // (saddles: kept apart, so the grown ground doesn't join across a corner)
      case 5: add(left(), top()); add(right(), bottom()); break;
      case 10: add(top(), right()); add(left(), bottom()); break;
    }
  }
  // (joined end to end into loops)
  const key = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
  const at = new Map();
  segs.forEach((s, n) => { for (const e of [0, 1]) { const k = key(s[e]); if (!at.has(k)) at.set(k, []); at.get(k).push([n, e]); } });
  const used = new Uint8Array(segs.length), loops = [];
  for (let n = 0; n < segs.length; n++) {
    if (used[n]) continue;
    used[n] = 1;
    const loop = [segs[n][0], segs[n][1]];
    for (;;) {
      const next = (at.get(key(loop[loop.length - 1])) ?? []).find(([m]) => !used[m]);
      if (!next) break;
      used[next[0]] = 1;
      loop.push(segs[next[0]][1 - next[1]]);
    }
    if (loop.length > 3) loops.push(loop.slice(0, -1));
  }
  const inPoly = (p, poly) => { let c = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [xa, ya] = poly[a], [xb, yb] = poly[b]; if (ya > p[1] !== yb > p[1] && p[0] < ((xb - xa) * (p[1] - ya)) / (yb - ya) + xa) c = !c; } return c; };
  const area = (poly) => Math.abs(poly.reduce((s, p, k) => { const q = poly[(k + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const holding = loops.filter((l) => inPoly(g.site, l));
  const best = (holding.length ? holding : loops).reduce((x, y) => (!x || area(y) > area(x) ? y : x), null);
  return best ? best.map((p) => [Math.max(0, Math.min(g.W, p[0])), Math.max(0, Math.min(g.H, p[1]))]) : null;
}

/** The cost of reaching a point of the map (between the grid's points). */
export function costAt(g, x, y) {
  const { nx, ny, cell, cost } = g;
  const i = Math.max(0, Math.min(nx - 1, Math.round(x / cell))), j = Math.max(0, Math.min(ny - 1, Math.round(y / cell)));
  return cost[j * nx + i];
}

/**
 * The grown ground let out over ground a wall may stand in though the city doesn't build there (the sea, a lake, past
 * a cliff's edge, a river it crosses at a cost): each such point of the grid takes the least cost of the points within
 * reach squares of it, if less than its own, so the outline runs out past the shore there rather than along it, and
 * across a river channel rather than up it. g: growthField's; open(k): whether grid point k is such ground. Returns a
 * copy of g with that cost (the costs it reads are g's own, so it never spreads from one such point to the next).
 */
export function reachInto(g, open, reach) {
  const { nx, ny, cell, cost } = g, out = Float64Array.from(cost), n = Math.ceil(reach / cell), offs = [];
  for (let dj = -n; dj <= n; dj++) for (let di = -n; di <= n; di++) if ((di * di + dj * dj) * cell * cell <= reach * reach) offs.push([di, dj]);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (!open(k)) continue;
    let best = cost[k];
    for (const [di, dj] of offs) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const c = cost[b * nx + a];
      if (c < best) best = c;
    }
    out[k] = best;
  }
  return { ...g, cost: out };
}

/** A closed outline with points dropped where it runs straight (Douglas-Peucker, none more than tol off), as a ring. */
export function simplifyRing(ring, tol) {
  if (ring.length < 4) return ring;
  // (cut open at its two points farthest apart, each half simplified)
  let a = 0, b = 0, far = -1;
  for (let i = 0; i < ring.length; i++) { const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (d > far) { far = d; a = i; } }
  far = -1;
  for (let i = 0; i < ring.length; i++) { const d = Math.hypot(ring[i][0] - ring[a][0], ring[i][1] - ring[a][1]); if (d > far) { far = d; b = i; } }
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const dp = (path) => {
    const keep = new Uint8Array(path.length); keep[0] = keep[path.length - 1] = 1;
    const stack = [[0, path.length - 1]];
    while (stack.length) {
      const [i, j] = stack.pop(), [p, q] = [path[i], path[j]], dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy;
      let m = -1, d = tol;
      for (let k = i + 1; k < j; k++) {
        const t = l2 ? Math.max(0, Math.min(1, ((path[k][0] - p[0]) * dx + (path[k][1] - p[1]) * dy) / l2)) : 0;
        const e = Math.hypot(p[0] + dx * t - path[k][0], p[1] + dy * t - path[k][1]);
        if (e > d) { d = e; m = k; }
      }
      if (m >= 0) { keep[m] = 1; stack.push([i, m], [m, j]); }
    }
    return path.filter((_, k) => keep[k]);
  };
  const one = dp(ring.slice(lo, hi + 1)), two = dp([...ring.slice(hi), ...ring.slice(0, lo + 1)]);
  return [...one.slice(0, -1), ...two.slice(0, -1)];
}
