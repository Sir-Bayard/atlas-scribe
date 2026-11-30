/**
 * Geometry on plain arrays: a point is [x, y], a path or polygon is a list of points. Units are whatever the
 * caller uses (plan squares). Pure: runs in the worker, on the page and under node.
 */

export const DEG = Math.PI / 180;

/** A plan shape (polygon array, { rect }, { circle }, { ellipse }) as a polygon, turned by rot degrees about its center. */
export function shapeToPolygon(shape, rot = 0, segments = 32) {
  let pts;
  // (a corner that isn't a point is left out: checkPlan reports it)
  if (Array.isArray(shape)) pts = shape.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => [p[0], p[1]]);
  else if (shape?.rect) {
    const [x0, y0, x1, y1] = shape.rect;
    pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  } else if (shape?.circle) {
    const [cx, cy, r] = shape.circle;
    pts = ellipsePoints(cx, cy, r, r, segments);
  } else if (shape?.ellipse) {
    const [cx, cy, rx, ry] = shape.ellipse;
    pts = ellipsePoints(cx, cy, rx, ry, segments);
  } else return [];
  if (!rot) return pts;
  const [cx, cy] = centroidOfBox(pts);
  return pts.map((p) => rotateAbout(p, [cx, cy], rot));
}

function ellipsePoints(cx, cy, rx, ry, n) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
}

export function rotateAbout([x, y], [cx, cy], deg) {
  const a = deg * DEG, c = Math.cos(a), s = Math.sin(a);
  const dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

/**
 * Where the line y = m runs inside a polygon: its stretches, [x0, x1] each, left to right (one for a plain footprint,
 * two across a U's arms). Where a row house's ridge runs.
 */
export function spansAt(poly, m) {
  // (taken a hair above the line and a hair below, and only where both are inside: an edge lying on the line, or a
  // corner touching it, then counts the same whichever side of it the shape lies)
  const ys = poly.map((p) => p[1]), e = Math.max(1e-9, (Math.max(...ys) - Math.min(...ys)) * 1e-6);
  const above = crossings(poly, m - e), below = crossings(poly, m + e);
  const out = [];
  for (const [a0, a1] of above) for (const [b0, b1] of below) {
    const x0 = Math.max(a0, b0), x1 = Math.min(a1, b1);
    if (x1 - x0 > 1e-9) out.push([x0, x1]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Where the line y = m runs inside a polygon, the line clear of its corners. */
function crossings(poly, m) {
  const xs = [];
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k], q = poly[(k + 1) % poly.length];
    // (each edge counts its lower end and not its upper, so a corner on the line is counted once)
    if ((p[1] <= m) !== (q[1] <= m)) xs.push(p[0] + ((m - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
  }
  xs.sort((a, b) => a - b);
  const out = [];
  for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > 1e-9) out.push([xs[k], xs[k + 1]]);
  return out;
}

/**
 * A polygon on the map as a plan shape turned by rot: the same corners turned back by rot about the middle of their
 * box in that frame, so shapeToPolygon(unturn(poly, rot), rot) gives poly again (a pinned row house's footprint,
 * whose turn is the way its ridge runs).
 */
export function unturn(poly, rot) {
  const a = rot * DEG, ux = Math.cos(a), uy = Math.sin(a);
  const us = poly.map(([x, y]) => x * ux + y * uy), vs = poly.map(([x, y]) => -x * uy + y * ux);
  const um = (Math.min(...us) + Math.max(...us)) / 2, vm = (Math.min(...vs) + Math.max(...vs)) / 2;
  const mid = [um * ux - vm * uy, um * uy + vm * ux];
  return poly.map((p) => rotateAbout(p, mid, -rot));
}

/** [x0, y0, x1, y1] around a list of points. */
export function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

function centroidOfBox(pts) {
  const [x0, y0, x1, y1] = bbox(pts);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** True when a point is inside a polygon (even-odd rule). */
export function pointInPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Shortest distance from a point to a path (a polyline). */
export function distanceToPath([x, y], path) {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i], [bx, by] = path[i + 1];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    const d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
    if (d < best) best = d;
  }
  return best;
}

/** True when segments ab and cd cross or touch. */
export function segmentsIntersect(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const on = (p, q, r) => Math.min(p[0], r[0]) <= q[0] && q[0] <= Math.max(p[0], r[0]) && Math.min(p[1], r[1]) <= q[1] && q[1] <= Math.max(p[1], r[1]);
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && on(a, c, b)) || (o2 === 0 && on(a, d, b)) || (o3 === 0 && on(c, a, d)) || (o4 === 0 && on(c, b, d));
}

/** True when a polygon's sides cross each other (a bow-tie), or two of its corners are the same point. */
export function polygonCrossesItself(poly) {
  const n = poly?.length ?? 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (Math.hypot(poly[i][0] - poly[j][0], poly[i][1] - poly[j][1]) < 1e-9) return true;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // sides that meet at a corner
      if (segmentsIntersect(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** True when a path crosses or runs inside a polygon. */
export function pathTouchesPolygon(path, poly) {
  if (path.some((p) => pointInPolygon(p, poly))) return true;
  for (let i = 0; i < path.length - 1; i++)
    for (let j = 0, k = poly.length - 1; j < poly.length; k = j++)
      if (segmentsIntersect(path[i], path[i + 1], poly[k], poly[j])) return true;
  return false;
}

/** True when two polygons overlap (an edge crosses, or one holds a corner of the other). */
export function polygonsOverlap(a, b) {
  // (a long band or shore against a small shape: by the long one's index, the same answer)
  if (Array.isArray(a) && Array.isArray(b)) {
    if (b.length >= INDEX_FROM && a.length < INDEX_FROM) return overlapLong(a, b);
    if (a.length >= INDEX_FROM && b.length < INDEX_FROM) return overlapLong(b, a);
  }
  const [ax0, ay0, ax1, ay1] = bbox(a), [bx0, by0, bx1, by1] = bbox(b);
  if (ax1 < bx0 || bx1 < ax0 || ay1 < by0 || by1 < ay0) return false;
  // (an edge of b whose box misses a's box, or an edge of a whose box misses b's, can't cross or touch the other, so
  // a small box tested against a long shore band skips most of it at once; the answer is the same)
  for (let j = 0, m = b.length - 1; j < b.length; m = j++) {
    const p = b[m], q = b[j];
    if (Math.max(p[0], q[0]) < ax0 || Math.min(p[0], q[0]) > ax1 || Math.max(p[1], q[1]) < ay0 || Math.min(p[1], q[1]) > ay1) continue;
    for (let i = 0, k = a.length - 1; i < a.length; k = i++)
      if (segmentsIntersect(a[k], a[i], p, q)) return true;
  }
  return pointInPolygon(a[0], b) || pointInPolygon(b[0], a);
}

/**
 * True when two polygons share some area: polygonsOverlap with b shrunk a hair toward its middle, so two flush pieces
 * that share a corner point are told apart from two that only touch, and either's middle inside the other counting.
 */
export function solidOverlap(a, b, eps = 0.01) {
  const mid = (p) => p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
  const ca = mid(a), cb = mid(b);
  const shrunk = b.map(([x, y]) => { const dx = cb[0] - x, dy = cb[1] - y, l = Math.hypot(dx, dy) || 1; return [x + (dx / l) * eps, y + (dy / l) * eps]; });
  return polygonsOverlap(a, shrunk) || pointInPolygon(cb, a) || pointInPolygon(ca, b);
}

export function pathLength(path) {
  let n = 0;
  for (let i = 0; i < path.length - 1; i++) n += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
  return n;
}

/** A point well inside a polygon: its middle if that's inside, else the inside point farthest from its edge (on a grid). */
export function insidePoint(poly) {
  const c = poly.reduce((a, q) => [a[0] + q[0] / poly.length, a[1] + q[1] / poly.length], [0, 0]);
  if (pointInPolygon(c, poly)) return c;
  const [x0, y0, x1, y1] = bbox(poly);
  const ring = [...poly, poly[0]];
  let best = null;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p = [x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * j) / 12];
    if (!pointInPolygon(p, poly)) continue;
    const d = distanceToPath(p, ring);
    if (!best || d > best.d) best = { p, d };
  }
  return best?.p ?? c;
}

/** True when segment a-b comes within d of a path anywhere along it. */
export function segmentNearPath(a, b, path, d) {
  const lo = [Math.min(a[0], b[0]) - d, Math.min(a[1], b[1]) - d], hi = [Math.max(a[0], b[0]) + d, Math.max(a[1], b[1]) + d];
  for (let i = 1; i < path.length; i++) {
    const c = path[i - 1], e = path[i];
    if (Math.max(c[0], e[0]) < lo[0] || Math.min(c[0], e[0]) > hi[0] || Math.max(c[1], e[1]) < lo[1] || Math.min(c[1], e[1]) > hi[1]) continue;
    if (segmentsIntersect(a, b, c, e)) return true;
    if (distanceToPath(a, [c, e]) < d || distanceToPath(b, [c, e]) < d || distanceToPath(c, [a, b]) < d || distanceToPath(e, [a, b]) < d) return true;
  }
  return false;
}

/** Points along a path every step (each point given, and between), for finding the nearest place on it to go. */
export function pointsAlong(path, step = 0.5) {
  const out = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/*
 * Quick tests against long lines and big polygons (a lake's shore that wraps a city runs to thousands of points, and
 * many layout steps measure every plot and street against it, or a band along it). Each answers exactly as the plain
 * scan does: a long path is held as runs of segments with a box around each, and a run whose box is farther than the
 * best found so far is passed over; a big polygon is held on a grid whose cells no edge's box reaches are wholly in or
 * out, the rest tested in full. Indexes are kept per array and made again if its length changes, so they're for lines
 * and polygons not changed in place once made (water, bands, rings laid out).
 */
/** A point's distance to a segment, as spatial.mjs's segDist gives it. */
function segDistance(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
  return Math.hypot(ax + t * dx - x, ay + t * dy - y);
}

/**
 * Paths and polygons shorter than this are scanned plainly (the index costs more than it saves). An index is made
 * again only when its array's length changes: a long path or polygon changed in place (a point moved, the array
 * reversed) after being measured would be answered from its old shape, so make a new array instead.
 */
export const INDEX_FROM = 128;
const paths = new WeakMap(), polys = new WeakMap(), rings = new WeakMap();

function runsOf(path) {
  const n = path.length - 1, size = Math.max(8, Math.ceil(Math.sqrt(n))), runs = [];
  let scale = 0;
  for (const [x, y] of path) scale = Math.max(scale, Math.abs(x), Math.abs(y));
  for (let i0 = 0; i0 < n; i0 += size) {
    const i1 = Math.min(n, i0 + size) - 1;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = i0; i <= i1 + 1; i++) { const [x, y] = path[i]; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    runs.push({ i0, i1, x0, y0, x1, y1 });
  }
  return { n: path.length, runs, scale, bound: new Float64Array(runs.length), order: new Int32Array(runs.length) };
}

/** The shortest distance from (x, y) to a path, as distanceToPath gives it to the last bit. */
export function pathDistance([x, y], path) {
  if (!Array.isArray(path) || path.length < INDEX_FROM) return distanceToPath([x, y], path);
  let ix = paths.get(path);
  if (!ix || ix.n !== path.length) { ix = runsOf(path); paths.set(path, ix); }
  return nearestBy(ix, x, y, (i) => path[i], (i) => path[i + 1], () => distanceToPath([x, y], path));
}

/** The shortest distance from (x, y) to a polygon's outline, closing edge included (distanceToPath of the closed ring). */
export function ringDistance([x, y], poly) {
  if (!Array.isArray(poly) || poly.length < INDEX_FROM) return distanceToPath([x, y], [...poly, poly[0]]);
  let ix = rings.get(poly);
  if (!ix || ix.n !== poly.length + 1) { ix = runsOf([...poly, poly[0]]); rings.set(poly, ix); }
  const at = (i) => poly[i % poly.length];
  return nearestBy(ix, x, y, at, (i) => at(i + 1), () => distanceToPath([x, y], [...poly, poly[0]]));
}

/** Whether (x, y) is within limit of any segment of a path whose limits vary (one a segment: lim(i)), exactly. */
export function withinOf([x, y], path, lim) {
  const n = Array.isArray(path) ? path.length : 0;
  if (n < INDEX_FROM) { for (let i = 1; i < n; i++) if (segDistance(x, y, path[i - 1][0], path[i - 1][1], path[i][0], path[i][1]) < lim(i - 1)) return true; return false; }
  let ix = paths.get(path);
  if (!ix || ix.n !== n) { ix = runsOf(path); paths.set(path, ix); }
  for (const b of ix.runs) {
    // (the run's widest limit; a NaN limit never holds, as segDist < NaN is false, so it's passed over)
    let most = -Infinity;
    for (let i = b.i0; i <= b.i1; i++) { const v = lim(i); if (v > most) most = v; }
    if (most === -Infinity) continue;
    if (most !== Infinity) {
      const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1);
      if (Math.hypot(dx, dy) - (1e-9 + 1e-12 * (ix.scale + Math.abs(x) + Math.abs(y) + most)) > most) continue;
    }
    for (let i = b.i0; i <= b.i1; i++) if (segDistance(x, y, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]) < lim(i)) return true;
  }
  return false;
}

function nearestBy(ix, x, y, A, B, plain) {
  if (!(Number.isFinite(x) && Number.isFinite(y)) || !Number.isFinite(ix.scale)) return plain();
  // (each run's least possible distance a hair under, so rounding never passes over the run holding the nearest)
  const slack = 1e-9 + 1e-12 * (ix.scale + Math.abs(x) + Math.abs(y));
  const { runs, bound, order } = ix;
  for (let j = 0; j < runs.length; j++) {
    const b = runs[j], dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1);
    bound[j] = Math.max(0, Math.hypot(dx, dy) - slack);
    order[j] = j;
  }
  order.sort((a, b) => bound[a] - bound[b]);
  let best = Infinity;
  for (let k = 0; k < order.length; k++) {
    const j = order[k];
    if (bound[j] > best) break;
    const b = runs[j];
    for (let i = b.i0; i <= b.i1; i++) {
      const [ax, ay] = A(i), [bx, by] = B(i);
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
      const d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
      if (d < best) best = d;
    }
  }
  return best;
}

function gridOf(poly) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const ok = [x0, y0, x1, y1].every(Number.isFinite) && x1 > x0 && y1 > y0;
  if (!ok) return { n: poly.length, ok: false };
  const nx = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(poly.length) * 2))), ny = nx;
  const cw = (x1 - x0) / nx, ch = (y1 - y0) / ny, eps = 1e-6 * (1 + Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1)));
  // 0 not looked at, 1 edge (test in full), 2 inside, 3 outside
  const cell = new Uint8Array(nx * ny);
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - eps - x0) / cw)), c1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) + eps - x0) / cw));
    const r0 = Math.max(0, Math.floor((Math.min(ay, by) - eps - y0) / ch)), r1 = Math.min(ny - 1, Math.floor((Math.max(ay, by) + eps - y0) / ch));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cell[r * nx + c] = 1;
  }
  return { n: poly.length, ok: true, x0, y0, x1, y1, nx, ny, cw, ch, cell };
}

/** Whether (x, y) is inside a polygon, as pointInPolygon answers. */
export function insidePolygon([x, y], poly) {
  if (!Array.isArray(poly) || poly.length < INDEX_FROM) return pointInPolygon([x, y], poly);
  let g = polys.get(poly);
  if (!g || g.n !== poly.length) { g = gridOf(poly); polys.set(poly, g); }
  if (!g.ok || !(Number.isFinite(x) && Number.isFinite(y))) return pointInPolygon([x, y], poly);
  if (x < g.x0 || x > g.x1 || y < g.y0 || y > g.y1) return pointInPolygon([x, y], poly);
  const c = Math.min(g.nx - 1, Math.floor((x - g.x0) / g.cw)), r = Math.min(g.ny - 1, Math.floor((y - g.y0) / g.ch)), k = r * g.nx + c;
  // (a cell next to a cell edge's line is tested in full: a point on a cell's border could round into either)
  const fx = (x - g.x0) / g.cw - c, fy = (y - g.y0) / g.ch - r;
  if (g.cell[k] === 1 || fx < 1e-9 || fy < 1e-9 || fx > 1 - 1e-9 || fy > 1 - 1e-9) return pointInPolygon([x, y], poly);
  if (g.cell[k] === 0) g.cell[k] = pointInPolygon([g.x0 + (c + 0.5) * g.cw, g.y0 + (r + 0.5) * g.ch], poly) ? 2 : 3;
  return g.cell[k] === 2;
}

/** polygonsOverlap of a small polygon s and a long one B, B's edges looked at only where its runs' boxes meet s's. */
function overlapLong(s, B) {
  let ix = rings.get(B);
  if (!ix || ix.n !== B.length + 1) { ix = runsOf([...B, B[0]]); rings.set(B, ix); }
  const [sx0, sy0, sx1, sy1] = bbox(s);
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const r of ix.runs) { bx0 = Math.min(bx0, r.x0); by0 = Math.min(by0, r.y0); bx1 = Math.max(bx1, r.x1); by1 = Math.max(by1, r.y1); }
  if (sx1 < bx0 || bx1 < sx0 || sy1 < by0 || by1 < sy0) return false;
  const at = (i) => B[i % B.length];
  for (const r of ix.runs) {
    if (r.x1 < sx0 || r.x0 > sx1 || r.y1 < sy0 || r.y0 > sy1) continue;
    for (let i = r.i0; i <= r.i1; i++) {
      const p = at(i), q = at(i + 1);
      if (Math.max(p[0], q[0]) < sx0 || Math.min(p[0], q[0]) > sx1 || Math.max(p[1], q[1]) < sy0 || Math.min(p[1], q[1]) > sy1) continue;
      for (let j = 0, k = s.length - 1; j < s.length; k = j++)
        if (segmentsIntersect(s[k], s[j], p, q)) return true;
    }
  }
  return insidePolygon(s[0], B) || pointInPolygon(B[0], s);
}
