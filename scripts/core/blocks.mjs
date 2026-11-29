/**
 * Block level: a city too big to draw building by building (more people than census.mjs's BUILDING_MOST) is drawn at
 * 50 or 100 feet a square, its districts' streets laid as usual and the ground between them drawn as blocks of roofs
 * by the district's kind, its landmarks, squares, walls, water and institutions in full. Pure.
 */
import { BUILDING_MOST } from "./census.mjs";
import { bands, difference, union, offset, shapes, area } from "./lots/poly.mjs";

/**
 * The feet a square a city is drawn at, by its people as usual people (its people over its density): 25 up to
 * BUILDING_MOST, then 50, and 100 past half a million.
 */
export const blockFeet = (people) => (!(people > BUILDING_MOST) ? 25 : people > 500000 ? 100 : 50);

/** The least a plan building is across at block level, in squares (a hair over what a plan's check asks). */
const MIN_ACROSS = 0.11;
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * A plan made at 25 feet a square, drawn at `ft` feet a square: every place, path and shape scaled by 25/ft (a
 * building's footprint with it, so it stays its true size, if never under a tenth of a square across), the point a
 * centerpiece is placed toward, a gradient's reach and the ground's hill too, its size in
 * squares and its pixels a square to keep the picture's size; each district drawn as blocks (blocks: true). Feet stay
 * feet (a road's width, a wall's thickness, a tower's spacing). Returns a new plan.
 */
export function toBlockLevel(plan, ft) {
  const from = plan?.size?.ftPerSquare ?? 25;
  if (!(ft > from)) return plan;
  const k = from / ft;
  const pt = (v) => (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? [r2(v[0] * k), r2(v[1] * k)] : Array.isArray(v) ? v.map(pt) : v);
  const shape = (s) => {
    if (Array.isArray(s)) return pt(s);
    if (!isObj(s)) return s;
    const o = { ...s };
    for (const key of ["rect", "ellipse"]) if (Array.isArray(o[key]) && o[key].length === 4) o[key] = o[key].map((v) => r2(v * k));
    if (Array.isArray(o.circle) && o.circle.length === 3) o.circle = o.circle.map((v) => r2(v * k));
    return o;
  };
  // (a building's footprint kept at least a tenth of a square across, as a plan building must be: an arena's stands
  // at 100 ft a square would be less)
  const least = (s) => {
    if (!isObj(s)) return s;
    const o = { ...s };
    if (Array.isArray(o.rect) && o.rect.length === 4) {
      const grow = (a, b) => (b - a >= MIN_ACROSS ? [a, b] : [r2((a + b) / 2 - MIN_ACROSS / 2), r2((a + b) / 2 + MIN_ACROSS / 2)]);
      const [x0, x1] = grow(o.rect[0], o.rect[2]), [y0, y1] = grow(o.rect[1], o.rect[3]);
      o.rect = [x0, y0, x1, y1];
    }
    if (Array.isArray(o.circle) && o.circle.length === 3 && o.circle[2] * 2 < MIN_ACROSS) o.circle = [o.circle[0], o.circle[1], r2(MIN_ACROSS / 2)];
    return o;
  };
  const scaleFeature = (f) => {
    const out = { ...f };
    for (const key of ["at", "path", "offset", "anchorToward"]) if (out[key] !== undefined) out[key] = pt(out[key]);
    if (out.shape !== undefined) out.shape = out.type === "building" ? least(shape(out.shape)) : shape(out.shape);
    if (Array.isArray(out.buildings)) out.buildings = out.buildings.map((b) => ({ ...b, ...(b.shape ? { shape: shape(b.shape) } : {}) }));
    if (out.type === "gradient" && Number.isFinite(out.reach)) out.reach = Math.max(2, r2(out.reach * k));
    if (out.type === "district") out.blocks = true;
    return out;
  };
  const next = structuredClone(plan);
  const [W, H] = next.size.squares;
  next.size = { ...next.size, squares: [Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))], ftPerSquare: ft };
  next.features = next.features.map(scaleFeature);
  if (isObj(next.terrain?.hill)) next.terrain = { ...next.terrain, hill: { ...next.terrain.hill, x: r2(next.terrain.hill.x * k), y: r2(next.terrain.hill.y * k), r: r2(next.terrain.hill.r * k) } };
  // (the same picture: as many pixels a square more as the squares are fewer, within what an image can hold)
  const px = next.output?.pxPerSquare ?? 25;
  next.output = { ...next.output, pxPerSquare: Math.max(20, Math.min(200, Math.floor(Math.min(px / k, 8192 / Math.max(...next.size.squares))))) };
  return next;
}

/**
 * The blocks of a district drawn at block level: its ground less a band along every way (half its width and a little
 * more), less what stands or lies there already (squares, yards, plan buildings, a centerpiece's block, gates) and its
 * water: [{ rings: [outer, ...holes], courts: [rings] }] (squares). A block over most (square squares) is cut by
 * lanes (lane wide); a big block is built around its edge, one house deep (depth, in squares), its middle a court;
 * pieces smaller than least left as open ground.
 */
export function blockPieces({ poly, ways, keepOff = [], water = [], depth, least, most = Infinity, lane = depth * 0.3 }) {
  const cuts = [
    ...bands(ways.filter((w) => Array.isArray(w.path) && w.path.length >= 2).map((w) => ({ path: w.path, half: (w.width ?? 0.5) / 2 + depth * 0.08 }))),
    ...bands(water.filter((w) => Array.isArray(w.path) && w.path.length >= 2).map((w) => ({ path: w.path, half: (w.clear ?? 0.5) + depth * 0.05 }))),
    ...water.filter((w) => Array.isArray(w.body) && w.body.length >= 3).map((w) => w.body),
    ...keepOff.filter((p) => Array.isArray(p) && p.length >= 3),
  ];
  let left;
  try { left = shapes(cuts.length ? difference([poly], union(cuts)) : [poly]); } catch { return []; }
  // (a block bigger than most, where a ward has few streets, cut by lanes along and across its longest side, about
  // the square root of most apart, so it reads as blocks rather than one enclosure)
  const split = [];
  for (const s of left) {
    const a = area(s.outer);
    if (!(a > most)) { split.push(s); continue; }
    let best = 0, ang = 0;
    for (let i = 0; i < s.outer.length; i++) { const p = s.outer[i], q = s.outer[(i + 1) % s.outer.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > best) { best = l; ang = Math.atan2(q[1] - p[1], q[0] - p[0]); } }
    const ux = Math.cos(ang), uy = Math.sin(ang), step = Math.sqrt(most);
    const xs = s.outer.map((p) => p[0]), ys = s.outer.map((p) => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const R = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + step;
    const lines = [];
    for (let t = -R + step / 2; t < R; t += step) {
      lines.push({ path: [[cx - uy * t - ux * R, cy + ux * t - uy * R], [cx - uy * t + ux * R, cy + ux * t + uy * R]], half: lane / 2 });
      lines.push({ path: [[cx + ux * t + uy * R, cy + uy * t - ux * R], [cx + ux * t - uy * R, cy + uy * t + ux * R]], half: lane / 2 });
    }
    try { split.push(...shapes(difference([s.outer, ...s.holes], bands(lines)))); } catch { split.push(s); }
  }
  left = split;
  const out = [];
  for (const s of left) {
    const a = area(s.outer) - s.holes.reduce((t, h) => t + area(h), 0);
    if (a < least) continue;
    // (its court: what's left a house's depth in from every side, where that's at least a little yard)
    let courts = [];
    try { courts = shapes(offset([s.outer], -depth)).filter((c) => area(c.outer) > depth * depth * 0.8).map((c) => c.outer); } catch { courts = []; }
    out.push({ rings: [s.outer, ...s.holes], courts });
  }
  return out;
}
