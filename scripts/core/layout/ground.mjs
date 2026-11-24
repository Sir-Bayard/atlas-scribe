/**
 * Smooth ground on a battle map (X3, B4): the plan's walkable rises and hollows (a height whose whole edge is a
 * slope) as one height field, each a mound whose ground rises smoothly from the foot of its slope to its top, the
 * mounds blended where they meet. The field is what the painter shades the ground by, sunlit and shaded as it turns
 * to the sun, and what a token's elevation follows: cut into bands every SMOOTH.band feet, each a level (grade: no
 * edge is drawn between two bands and none stops a walker). Pure; squares and feet.
 */
import { pointInPolygon } from "../geom.mjs";

/**
 * step: the field's grid, in squares; band: feet between token elevations, each band's elevation the middle of the
 * ground it covers (a 5 ft band from 2.5 ft up to 7.5); blend: how mounds that meet are joined (the p of a p-norm:
 * where two of one height overlap the ground stands a little higher, never a crease); ramp: squares a slope runs each
 * side of its height's outline per 5 ft (a slope's own edge span, so the ground it takes is what it took as a bank of
 * slope); margin: squares past the map the field runs, so a band's outline closes off the map.
 */
export const SMOOTH = { step: 0.25, band: 5, blend: 6, ramp: 1.2, margin: 1 };

/** Smoothstep: 0 below 0, 1 above 1, an S between. */
const S = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The squared distance from p to the segment a, b. */
function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + dx * t - px, y = ay + dy * t - py;
  return x * x + y * y;
}

/** How far a mound's slope runs each side of its outline, in squares, for a height of h feet. */
export const rampOf = (h) => Math.max(1, Math.round(Math.abs(h) / SMOOTH.band)) * SMOOTH.ramp;

/**
 * The ground item for a battle map's smooth heights: pieces [{ id, name, rings, h }] in the plan's order (heightGround's
 * pieces whose edge is all slope). W, H: the map. Returns { kind: "slopes", id: "slopes", size, mounds: [{ id, name,
 * rings, h, reach }] }, or null with none.
 */
export function groundItem(pieces, W, H) {
  const mounds = pieces.filter((p) => p.h && p.rings.some((r) => r.length >= 3)).map((p) => ({ id: p.id, name: p.name ?? null, rings: p.rings.filter((r) => r.length >= 3), h: p.h, reach: rampOf(p.h) }));
  return mounds.length ? { kind: "slopes", id: "slopes", size: [W, H], mounds } : null;
}

const fields = new WeakMap();

/**
 * The ground item's height field (made once a layout): { step, x0, y0, nx, ny, z (feet, row by row), at(x, y)
 * (feet at a point, read between the grid's points), each(x, y) (the mounds' own heights there, by their order) }.
 */
export function fieldOf(ground) {
  if (fields.has(ground)) return fields.get(ground);
  const { step, margin, blend } = SMOOTH;
  const [W, H] = ground.size;
  const x0 = -margin, y0 = -margin, nx = Math.ceil((W + 2 * margin) / step) + 1, ny = Math.ceil((H + 2 * margin) / step) + 1;
  // (each mound's own height over its own box of the grid, then joined)
  const per = ground.mounds.map((m) => mound(m, { x0, y0, nx, ny, step }));
  const up = new Float64Array(nx * ny), down = new Float64Array(nx * ny);
  for (const m of per) for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) {
    const x = m.v[j * m.w + i], k = (m.j0 + j) * nx + m.i0 + i;
    if (x > 0) up[k] += x ** blend; else if (x < 0) down[k] += (-x) ** blend;
  }
  const z = new Float32Array(nx * ny);
  for (let i = 0; i < z.length; i++) z[i] = (up[i] ? up[i] ** (1 / blend) : 0) - (down[i] ? down[i] ** (1 / blend) : 0);
  const read = (arr, x, y) => {
    const fx = Math.max(0, Math.min(nx - 1.001, (x - x0) / step)), fy = Math.max(0, Math.min(ny - 1.001, (y - y0) / step));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * nx + i;
    return arr[k] * (1 - u) * (1 - v) + arr[k + 1] * u * (1 - v) + arr[k + nx] * (1 - u) * v + arr[k + nx + 1] * u * v;
  };
  // (one mound's height at a point: 0 off its box)
  const readOne = (m, x, y) => {
    const fx = (x - x0) / step - m.i0, fy = (y - y0) / step - m.j0;
    if (fx < 0 || fy < 0 || fx > m.w - 1 || fy > m.h - 1) return 0;
    const i = Math.min(m.w - 2, Math.floor(fx)), j = Math.min(m.h - 2, Math.floor(fy)), u = fx - i, v = fy - j, k = j * m.w + i;
    if (m.w < 2 || m.h < 2) return m.v[0] ?? 0;
    return m.v[k] * (1 - u) * (1 - v) + m.v[k + 1] * u * (1 - v) + m.v[k + m.w] * (1 - u) * v + m.v[k + m.w + 1] * u * v;
  };
  const out = { step, x0, y0, nx, ny, z, at: (x, y) => read(z, x, y), each: (x, y) => per.map((m) => readOne(m, x, y)) };
  fields.set(ground, out);
  return out;
}

/** One mound's height over the box of grid points it reaches (0 past its slope's foot): { i0, j0, w, h, v }. */
function mound(m, { x0, y0, nx, ny, step }) {
  const rw = m.reach;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of m.rings) for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  const i0 = Math.max(0, Math.floor((a - rw - x0) / step)), i1 = Math.min(nx - 1, Math.ceil((c + rw - x0) / step));
  const j0 = Math.max(0, Math.floor((b - rw - y0) / step)), j1 = Math.min(ny - 1, Math.ceil((d + rw - y0) / step));
  const w = Math.max(0, i1 - i0 + 1), h = Math.max(0, j1 - j0 + 1), v = new Float32Array(w * h);
  const segs = m.rings.flatMap((r) => r.map((p, k) => [p[0], p[1], r[(k + 1) % r.length][0], r[(k + 1) % r.length][1]]));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i0 + i) * step, y = y0 + (j0 + j) * step;
    let best = Infinity;
    for (const s of segs) { const q = segDist2(x, y, s[0], s[1], s[2], s[3]); if (q < best) best = q; }
    const dist = Math.sqrt(best), ins = inside(m.rings, [x, y]);
    if (dist >= rw && !ins) continue;
    v[j * w + i] = m.h * S(((ins ? dist : -dist) + rw) / (2 * rw));
  }
  return { i0, j0, w, h, v };
}

/** Whether a point lies inside an odd number of rings. */
function inside(rings, p) {
  let n = 0;
  for (const r of rings) if (pointInPolygon(p, r)) n++;
  return n % 2 === 1;
}

/**
 * The ground cut into bands: one level for each band's elevation and each mound whose ground it mostly is, its rings
 * the outlines where the field crosses the band's lower bound (upper, for ground below 0). Returns [{ id, from, name,
 * rings, elevation, style: "grade", rock, bed: false, grade: true }], lowest first then highest last, so a higher band
 * lies over a lower one.
 */
export function bandLevels(ground) {
  const F = fieldOf(ground);
  let top = 0, low = 0;
  for (const v of F.z) { if (v > top) top = v; if (v < low) low = v; }
  const half = SMOOTH.band / 2, out = [], bands = [];
  // (below 0 the deepest last, so it lies over the shallower; above, the highest last)
  for (let e = -SMOOTH.band; low <= e + half; e -= SMOOTH.band) bands.push(e);
  for (let e = SMOOTH.band; top >= e - half; e += SMOOTH.band) bands.push(e);
  for (const e of bands) {
    const rings = contours(F, e > 0 ? e - half : -(e + half), e < 0).map((r) => chaikin(simplify(r, 0.04))).filter((r) => r.length >= 3 && Math.abs(area(r)) > 0.05);
    if (!rings.length) continue;
    // (each outer ring to the mound standing highest just inside it; a hole to the ring around it)
    const outer = rings.filter((r) => rings.filter((o) => o !== r && pointInPolygon(r[0], o)).length % 2 === 0);
    const owner = new Map();
    for (const r of outer) {
      const p = innerPoint(r, rings), hs = F.each(p[0], p[1]);
      let k = 0; for (let i = 1; i < hs.length; i++) if (Math.abs(hs[i]) > Math.abs(hs[k])) k = i;
      owner.set(r, k);
    }
    for (const r of rings.filter((x) => !outer.includes(x))) {
      const around = outer.filter((o) => pointInPolygon(r[0], o)).sort((a, b) => Math.abs(area(a)) - Math.abs(area(b)))[0];
      owner.set(r, around ? owner.get(around) : 0);
    }
    const byMound = new Map();
    for (const r of rings) { const k = owner.get(r); if (!byMound.has(k)) byMound.set(k, []); byMound.get(k).push(r); }
    for (const [k, rs] of [...byMound].sort((a, b) => a[0] - b[0])) {
      const m = ground.mounds[k];
      out.push({ id: `${m.id}/band${e}`, from: m.id, name: m.name, rings: rs, elevation: e, style: "grade", rock: "earthy", bed: false, grade: true });
    }
  }
  return out;
}

/** A closed ring's corners cut once (Chaikin's method), so a band's outline reads as ground, not the grid. */
const chaikin = (r) => r.flatMap((a, i) => { const b = r[(i + 1) % r.length]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; });

/** A ring's signed area. */
function area(r) { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }

/** A point inside a ring and in its band (not in a hole), tried across the ring's box. */
function innerPoint(ring, rings) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of ring) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  for (let n = 3; n <= 15; n += 4) for (let j = 1; j < n; j++) for (let i = 1; i < n; i++) {
    const p = [a + ((c - a) * i) / n, b + ((d - b) * j) / n];
    if (pointInPolygon(p, ring) && inside(rings, p)) return p;
  }
  return ring[0];
}

/** A ring with points that add nothing over tol squares dropped (Douglas and Peucker's way, closed). */
function simplify(ring, tol) {
  if (ring.length < 8) return ring;
  const keep = new Uint8Array(ring.length);
  const t2 = tol * tol;
  const run = (i, j) => {
    let best = -1, at = -1;
    for (let k = i + 1; k < j; k++) { const q = segDist2(ring[k][0], ring[k][1], ring[i][0], ring[i][1], ring[j % ring.length][0], ring[j % ring.length][1]); if (q > best) { best = q; at = k; } }
    if (best > t2) { keep[at] = 1; run(i, at); run(at, j); }
  };
  const far = Math.floor(ring.length / 2);
  keep[0] = keep[far] = 1;
  run(0, far); run(far, ring.length);
  return ring.filter((_, i) => keep[i]);
}

/**
 * Closed outlines where the field crosses t (marching squares; below: the outline of the ground under -t, read as
 * -field over t). The grid's border counts as outside, so every outline closes.
 */
export function contours(F, t, below = false) {
  const { nx, ny, step, x0, y0 } = F;
  const val = (i, j) => (i <= 0 || j <= 0 || i >= nx - 1 || j >= ny - 1 ? -1e9 : (below ? -F.z[j * nx + i] : F.z[j * nx + i]) - t);
  // (a crossing on an edge of the grid, keyed by the edge: h for i..i+1 on row j, v for j..j+1 on column i)
  const pt = (key) => {
    const [kind, i, j] = key.split(",");
    const I = +i, J = +j, a = val(I, J), b = kind === "h" ? val(I + 1, J) : val(I, J + 1);
    const f = a === b ? 0.5 : Math.max(0, Math.min(1, a / (a - b)));
    return kind === "h" ? [x0 + (I + f) * step, y0 + J * step] : [x0 + I * step, y0 + (J + f) * step];
  };
  const next = new Map();
  const link = (a, b) => next.set(a, b);
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const tl = val(i, j), tr = val(i + 1, j), br = val(i + 1, j + 1), bl = val(i, j + 1);
    const c = (tl > 0 ? 8 : 0) | (tr > 0 ? 4 : 0) | (br > 0 ? 2 : 0) | (bl > 0 ? 1 : 0);
    if (c === 0 || c === 15) continue;
    const T = `h,${i},${j}`, B = `h,${i},${j + 1}`, Lk = `v,${i},${j}`, R = `v,${i + 1},${j}`;
    // (each segment runs with the high ground on one side, the same side in every case (on screen, y down, its right),
    // so outlines chain one way around; a saddle (5: top right and bottom left high, 10: top left and bottom right) is
    // joined across its middle when the middle is high)
    switch (c) {
      case 1: link(Lk, B); break;
      case 2: link(B, R); break;
      case 3: link(Lk, R); break;
      case 4: link(R, T); break;
      case 5: if ((tl + tr + br + bl) / 4 > 0) { link(Lk, T); link(R, B); } else { link(R, T); link(Lk, B); } break;
      case 6: link(B, T); break;
      case 7: link(Lk, T); break;
      case 8: link(T, Lk); break;
      case 9: link(T, B); break;
      case 10: if ((tl + tr + br + bl) / 4 > 0) { link(T, R); link(B, Lk); } else { link(T, Lk); link(B, R); } break;
      case 11: link(T, R); break;
      case 12: link(R, Lk); break;
      case 13: link(R, B); break;
      case 14: link(B, Lk); break;
    }
  }
  const rings = [], seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const ring = [];
    let k = start;
    while (k && !seen.has(k)) { seen.add(k); ring.push(pt(k)); k = next.get(k); }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}
