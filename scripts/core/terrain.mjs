/**
 * The ground under a settlement: a height field from the plan's seed and its ground kind, low by its water and rising
 * away from it, so a river runs in its valley and a town climbs from its shore. Streets follow its contours, a city's
 * garrison and nobles keep to its heights, a mill stands where its stream drops, its roads go around its steeper rises,
 * and the styles shade it and hachure its steep slopes. Its hills are the same size in squares on any map, so a kind
 * of ground looks as steep in a village as in a great city.
 *
 * A plan without a terrain block is flat. Squares; heights in feet. Pure: runs anywhere.
 */
import { makeNoise } from "./noise.mjs";
import { rng } from "./rng.mjs";

/** The ground kinds a settlement can have (gentle: by the seed, between flat and rolling). */
export const GROUNDS = ["gentle", "flat", "rolling", "hilly"];
/** How the Ground choice reads. */
export const GROUND_LABELS = { gentle: "Gentle", flat: "Flat", rolling: "Rolling", hilly: "Hilly" };
/** The most a kind of ground rises above its water, in feet (gentle takes a share of rolling, by the seed). */
export const GROUND_RISE = { flat: 0, gentle: [15, 30], rolling: 60, hilly: 140 };
/** The most a plan's own rise may be, in feet (a higher one is left for its kind's). */
export const GROUND_RISE_MOST = 400;
/** A slope steep enough to hachure, in feet a square (about one in eight). */
export const STEEP = 3;
/** The field's cells, in squares: fine enough for a town's lanes, coarse enough for a great city. */
const CELL = 2;

/** How broad its rises are, and its little rolls, in squares (the same on every map). */
const HILL = 34, ROLL = 10;
/** The noise's usual span (its lowest and highest fiftieth): the ground's foot and its full rise. */
const FOOT = 0.24, SPAN = 0.5;
/** How far a body of water's pull reaches, as a share of the map's shorter side, and at most, in squares. */
const VALLEY = 0.22, VALLEY_MOST = 28;

/** True when p lies inside poly. */
function insidePoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; }

/**
 * The plan's ground: { ground, rise } (rise in feet), or null for flat ground. plan.terrain: { ground } with ground
 * from GROUNDS, and rise to set the height outright.
 */
export function groundOf(plan) {
  const t = plan?.terrain;
  if (!t || !GROUNDS.includes(t.ground) || t.ground === "flat") return null;
  const R = GROUND_RISE[t.ground];
  // (gentle ground's rise by the seed, from its own draw: the same plan always the same)
  const rise = Number.isFinite(t.rise) && t.rise >= 1 && t.rise <= GROUND_RISE_MOST ? t.rise : Array.isArray(R) ? R[0] + (R[1] - R[0]) * rng(plan.seed ?? 1, "terrain", "rise").next() : R;
  return { ground: t.ground, rise };
}

/**
 * The hill a city stands on (plan.terrain.hill: { x, y, r, h }, its crown in squares, its reach in squares and its
 * height in feet), or null when there's none or it doesn't make sense.
 */
export function hillOf(plan) {
  const h = plan?.terrain?.hill;
  if (!h || ![h.x, h.y, h.r, h.h].every(Number.isFinite) || h.r < 4 || h.r > 400 || h.h < 1 || h.h > GROUND_RISE_MOST) return null;
  return { x: h.x, y: h.y, r: h.r, h: h.h };
}

/**
 * The height field: { at(x, y) -> feet, grad(x, y) -> [dh/dx, dh/dy] feet a square, slope(x, y) -> feet a square,
 * high: [x, y] the highest point on dry land, rise, W, H, hill (hillOf's, when there is one) } or null for flat ground. plan: its seed and terrain; W, H:
 * the map in squares; water: [{ path, half }] for running water (half its width, in squares) and [{ poly }] for a sea
 * or lake, each sinking the ground to its level.
 */
export function terrainOf(plan, { W, H, water = [] }) {
  // (a hill raised under a city stands even on flat ground)
  const hill = hillOf(plan);
  const g = groundOf(plan) ?? (hill ? { ground: "flat", rise: 0 } : null);
  if (!g || !(W > 0) || !(H > 0)) return null;
  const nx = Math.ceil(W / CELL) + 1, ny = Math.ceil(H / CELL) + 1;
  const noise = makeNoise(plan.seed ?? 1, "terrain", { scale: HILL, octaves: 3, mixed: true });
  const fine = makeNoise(plan.seed ?? 1, "terrain-fine", { scale: ROLL, octaves: 2, mixed: true });
  // The distance to water, by a two-pass chamfer from the cells water covers
  const D = new Float32Array(nx * ny).fill(1e9), wet = new Uint8Array(nx * ny);
  for (const w of water) {
    if (w.poly?.length >= 3) {
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (insidePoly([i * CELL, j * CELL], w.poly)) { D[j * nx + i] = 0; wet[j * nx + i] = 1; }
    } else if (w.path?.length >= 2) {
      const half = Math.max(0.5, w.half ?? 0.5);
      for (let k = 1; k < w.path.length; k++) {
        const [ax, ay] = w.path[k - 1], [bx, by] = w.path[k], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / (CELL / 2)));
        for (let s = 0; s <= n; s++) {
          const x = ax + ((bx - ax) * s) / n, y = ay + ((by - ay) * s) / n, r = Math.ceil(half / CELL);
          const ci = Math.round(x / CELL), cj = Math.round(y / CELL);
          for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
            const i = ci + di, j = cj + dj;
            if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
            const d = Math.max(0, Math.hypot(i * CELL - x, j * CELL - y) - half);
            if (d < D[j * nx + i]) D[j * nx + i] = d;
            if (d === 0) wet[j * nx + i] = 1;
          }
        }
      }
    }
  }
  // (spread by each cell's nearest wet point, not by steps, so the distance is round and the valley sides smooth:
  // a step count leaves flat facets that shade as stripes)
  const SX = new Float32Array(nx * ny).fill(NaN), SY = new Float32Array(nx * ny), SD = new Float32Array(nx * ny);
  for (let k = 0; k < nx * ny; k++) if (D[k] < 1e8) { const i = k % nx; SX[k] = i * CELL; SY[k] = ((k - i) / nx) * CELL; SD[k] = D[k]; }
  const relax = (i, j, ni, nj) => {
    if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) return;
    const k = j * nx + i, m = nj * nx + ni;
    if (Number.isNaN(SX[m])) return;
    const d = Math.hypot(i * CELL - SX[m], j * CELL - SY[m]) + SD[m];
    if (d < D[k]) { D[k] = d; SX[k] = SX[m]; SY[k] = SY[m]; SD[k] = SD[m]; }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { relax(i, j, i - 1, j); relax(i, j, i, j - 1); relax(i, j, i - 1, j - 1); relax(i, j, i + 1, j - 1); }
    for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { relax(i, j, i + 1, j); relax(i, j, i, j + 1); relax(i, j, i + 1, j + 1); relax(i, j, i - 1, j + 1); }
  }
  // Heights: broad rises and a little fine roll, pressed down toward the water (a valley floor along a river, a shore
  // rising from the sea), none of it below the water's level
  const hasWater = water.length > 0, V = Math.min(VALLEY_MOST, Math.min(W, H) * VALLEY);
  const Z = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = i * CELL, y = j * CELL, k = j * nx + i;
    // (a share of the full rise, from the noise as it runs anywhere, not as it happens to run on this map: so a small
    // map isn't stretched to the full rise and a big one squeezed)
    // (eased into the full rise near the top, so the highest ground rounds off rather than standing flat)
    const t = (0.88 * (noise(x, y) + 1) / 2 + 0.12 * (fine(x, y) + 1) / 2 - FOOT) / SPAN;
    let h = t <= 0.8 ? Math.max(0, t) : 0.8 + 0.2 * (1 - Math.exp(-(t - 0.8) / 0.2));
    if (hasWater) h *= 1 - Math.exp(-((D[k] / V) ** 1.3));
    Z[k] = h;
  }
  // (softened twice, so no cell's slope jumps from its neighbor's; the edge cells too, from the neighbors they have)
  const zAt = (T, i, j) => T[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  for (let pass = 0; pass < 2; pass++) {
    const T = Z.slice();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (wet[k]) continue;
      Z[k] = (T[k] * 4 + zAt(T, i - 1, j) + zAt(T, i + 1, j) + zAt(T, i, j - 1) + zAt(T, i, j + 1)) / 8;
    }
  }
  if (wet.every((w) => w)) return null;
  // (in feet: up to the ground's rise, and a hill's on top of it, smooth from its foot to its crown; water stays at the
  // lowest)
  // (pressed down toward the water as the rest is, so a hill by a river still slopes down to it)
  const dome = (x, y, k) => { if (!hill) return 0; const d = Math.hypot(x - hill.x, y - hill.y) / hill.r; return d < 1 ? hill.h * (1 - d * d) ** 2 * (hasWater ? 1 - Math.exp(-((D[k] / V) ** 1.3)) : 1) : 0; };
  let high = [W / 2, H / 2], top = -Infinity;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    Z[k] = wet[k] ? 0 : Z[k] * g.rise + dome(i * CELL, j * CELL, k);
    // (the high point kept off the map's edge, where a citadel could stand)
    if (!wet[k] && Z[k] > top && i * CELL > W * 0.08 && i * CELL < W * 0.92 && j * CELL > H * 0.08 && j * CELL < H * 0.92) { top = Z[k]; high = [i * CELL, j * CELL]; }
  }
  const cell = (i, j) => Z[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  const at = (x, y) => {
    const fx = Math.max(0, Math.min(nx - 1.0001, x / CELL)), fy = Math.max(0, Math.min(ny - 1.0001, y / CELL));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    return cell(i, j) * (1 - u) * (1 - v) + cell(i + 1, j) * u * (1 - v) + cell(i, j + 1) * (1 - u) * v + cell(i + 1, j + 1) * u * v;
  };
  const grad = (x, y) => [(at(x + 1, y) - at(x - 1, y)) / 2, (at(x, y + 1) - at(x, y - 1)) / 2];
  const slope = (x, y) => { const [gx, gy] = grad(x, y); return Math.hypot(gx, gy); };
  // (its cells as plain numbers, for the layout to carry to the painter)
  const rise = g.rise + (hill ? hill.h : 0);
  const grid = { cell: CELL, nx, ny, z: Array.from(Z, (v) => Math.round(v * 10) / 10), rise, steep: STEEP };
  return { at, grad, slope, high, rise, ground: g.ground, W, H, cell: CELL, grid, ...(hill ? { hill } : {}) };
}

/**
 * A plan's water as terrainOf takes it: running water by its path and half width, a sea, lake or pond by its outline.
 * A canal (a mill's race) is dug along the ground, not a valley of its own, so it's left out. features: the plan's (or
 * Quick Start's, as it makes them); sq: feet a square.
 */
export function waterOf(features, sq = 25) {
  const out = [];
  for (const f of features ?? []) {
    if (f?.type !== "water" || f.class === "canal") continue;
    if (Array.isArray(f.path) && f.path.length >= 2) out.push({ path: f.path, half: (Math.max(f.width ?? 10, f.endWidth ?? 0) / sq) / 2 });
    else if (f.shape) { const poly = shapeOf(f.shape); if (poly.length >= 3) out.push({ poly }); }
  }
  return out;
}
const shapeOf = (s) => (Array.isArray(s) ? s : s?.poly ?? (s?.rect ? [[s.rect[0], s.rect[1]], [s.rect[2], s.rect[1]], [s.rect[2], s.rect[3]], [s.rect[0], s.rect[3]]] : s?.circle ? Array.from({ length: 24 }, (_, k) => [s.circle[0] + Math.cos((k / 24) * 2 * Math.PI) * s.circle[2], s.circle[1] + Math.sin((k / 24) * 2 * Math.PI) * s.circle[2]]) : []));

/**
 * A marsh in the low, flat ground beside running water or a lake: a blob a few squares across where the ground
 * lies lowest and flattest by the water, or null where there's none. terrain: terrainOf's; water: waterOf's; ok(p):
 * the point is clear of what a marsh must keep off (houses, roads, fields), the water itself allowed; r: a stream.
 */
export function marshOf({ terrain, water, ok, r, W, H, tries = 60 }) {
  if (!terrain || !water.length) return null;
  const banks = [];
  for (const w of water) {
    if (w.path) for (let k = 1; k < w.path.length; k++) {
      const [ax, ay] = w.path[k - 1], [bx, by] = w.path[k], L = Math.hypot(bx - ax, by - ay) || 1;
      for (let t = 0; t < L; t += 2) banks.push({ p: [ax + ((bx - ax) * t) / L, ay + ((by - ay) * t) / L], n: [-(by - ay) / L, (bx - ax) / L], half: w.half });
    } else if (w.poly) for (let k = 0; k < w.poly.length; k++) {
      const a = w.poly[k], b = w.poly[(k + 1) % w.poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      for (let t = 0; t < L; t += 2) banks.push({ p: [a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L], n: [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], half: 0 });
    }
  }
  if (!banks.length) return null;
  const lakes = water.filter((w) => w.poly).map((w) => w.poly);
  let best = null;
  for (let t = 0; t < tries; t++) {
    const b = banks[r.int(banks.length)], side = r.chance(0.5) ? 1 : -1, d = b.half + r.range(1.5, 5), rad = r.range(3, 6);
    const c = [b.p[0] + b.n[0] * side * d, b.p[1] + b.n[1] * side * d];
    if (c[0] < rad || c[1] < rad || c[0] > W - rad || c[1] > H - rad) continue;
    const low = terrain.at(c[0], c[1]) / terrain.rise, flat = terrain.slope(c[0], c[1]);
    if (low > 0.18 || flat > 1.5) continue;
    const blob = Array.from({ length: 11 }, (_, k) => { const a = (k / 11) * 2 * Math.PI, rr = rad * r.range(0.7, 1.15); return [c[0] + Math.cos(a) * rr * 1.25, c[1] + Math.sin(a) * rr]; });
    // (on the land by a shore: its middle out of the sea or lake, and most of it)
    const wetAt = (p) => lakes.some((q) => insidePoly(p, q));
    if (wetAt(c) || blob.filter(wetAt).length > blob.length * 0.3) continue;
    if (![c, ...blob].every(ok)) continue;
    const score = -low - flat * 0.1;
    if (!best || score > best.score) best = { score, blob };
  }
  return best?.blob ?? null;
}
