// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { shapeToPolygon, polygonsOverlap } from "../geom.mjs";
import { distToPath, distToRing, inside, r1 } from "../quick-city.mjs";
import { anchorFor } from "../layout/anchors.mjs";
import { rng } from "../rng.mjs";

/** The kinds a precinct can be, the first the default when none is asked for. */
export const PRECINCTS = ["none", "palace", "sanctuary"];
export const PRECINCT_LABELS = { none: "None", palace: "A Palace", sanctuary: "A Sanctuary" };

/**
 * A precinct (Quick Start's Precinct): a walled city inside the city, a palace or a sanctuary; a metropolis has one,
 * a city now and then (by its seed), either when asked. Its gate on a street opens on an outer public court, a second
 * gate on an inner court before its keep (a palace's) or its sanctuary (a great temple), a garden behind; offices and
 * lodgings along the outer court. It stands on the city's high point when the ground rises enough to have one, else
 * as near its middle as it fits; wholly in one ward, clear of the roads, the citadel, greens, squares and the
 * institutions' compounds, and of the ward's landmark except on the high point, where it may take the landmark's place. A citadel and a precinct can both stand. From a stream of its own.
 */
export function precinct(ctx) {
  const { choices, districts } = ctx;
  ctx.precinct = null;
  const r = rng(ctx.seed, "quick", "precinct");
  const asked = PRECINCTS.includes(choices.precinct) ? choices.precinct : null;
  if (asked === "none" || !districts?.length) return;
  const roll = r.next();
  if (!asked && !(choices.size === "metropolis" || roll < 0.4)) return;
  const kind = asked ?? (choices.center === "cathedral" ? "sanctuary" : choices.center === "palace" ? "palace" : r.chance(0.5) ? "palace" : "sanctuary");
  const big = choices.size === "metropolis" ? 1.2 : 1;
  const L0 = r.range(11, 13) * big, D0 = r.range(9, 10.5) * big;
  // (the high point, where the ground rises enough to have one, else the middle)
  const T = ctx.terrain, C = ctx.C ?? ctx.site;
  let target = C, top = null;
  if (T && T.rise > 0 && Number.isFinite(T.rise)) {
    let best = null;
    for (const d of districts) for (const p of d.shape) { const v = T.at(p[0], p[1]); if (!best || v > best.v) best = { v, p }; }
    const mid = T.at(C[0], C[1]);
    if (best && best.v - mid > T.rise * 0.2) { target = best.p; top = best.v; }
  }
  // (on high ground, the highest that fits first, a tenth of the rise below the top weighed as about fifty squares off)
  const keyOf = (c, dist) => (top === null ? dist : ((top - T.at(c[0], c[1])) / T.rise) * 500 + dist);
  const ways = [...ctx.roads, ...(ctx.features ?? []).filter((f) => f.type === "road"), ...(ctx.citadel?.features ?? []).filter((f) => Array.isArray(f.path)), ...(ctx.innerWalls ?? []).filter((f) => Array.isArray(f.path)), ...(ctx.wall?.path ? [ctx.wall] : [])];
  // (its gate faces a street, never a wall)
  const streets = [...ctx.roads, ...(ctx.features ?? []).filter((f) => f.type === "road")];
  const cw = ctx.citadel?.features?.find((f) => f.id === "citadel-wall");
  const blocked = [...(ctx.greens ?? []).map((g) => shapeToPolygon(g.shape, g.rot ?? 0)), ...(ctx.compounds ?? []).map((c) => c.ring), ...(ctx.features ?? []).filter((f) => f.type === "square" && f.shape).map((f) => shapeToPolygon(f.shape))];
  const anchorBox = (d) => { const e = anchorFor({ district: d, poly: d.shape, roads: ways.filter((w) => w.type !== "wall").map((w) => ({ path: w.path, width: (w.width ?? 20) / 25 })), water: [], blocked: [], ftPerSquare: 25, seed: ctx.seed, margin: 0.75 }); return e ? boxAt(e.at, e.w + 2, e.h + 2, e.rot) : null; };
  // (candidate middles a square apart in each ward at each size, best first: nearest the target (or highest), the full
  // size before a smaller one, a size smaller weighed as twenty squares off; the ward's own fit is cheap, the rest
  // weighed for the first 1,000 that fit it)
  const cands = [];
  for (const d of districts) {
    if (cw && inside(cw.path[0], d.shape)) continue;
    const xs = d.shape.map((p) => p[0]), ys = d.shape.map((p) => p[1]);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) {
      if (!inside([x, y], d.shape)) continue;
      const c = [x, y], k = keyOf(c, Math.hypot(x - target[0], y - target[1]));
      [1, 0.85, 0.72].forEach((shrink, n) => cands.push({ d, c, shrink, key: k + n * 20 }));
    }
  }
  cands.sort((a, b) => a.key - b.key);
  const anchors = new Map();
  let tries = 0;
  for (const { d, c, shrink } of cands) {
    if (tries > 1000) break;
    const L = L0 * shrink, D = D0 * shrink;
    // (turned to the nearest street, its front toward it)
    let best = null;
    for (const w of streets) for (let i = 1; i < w.path.length; i++) { const dd = distToPath(c, [w.path[i - 1], w.path[i]]); if (!best || dd < best.dd) best = { dd, a: Math.atan2(w.path[i][1] - w.path[i - 1][1], w.path[i][0] - w.path[i - 1][0]) }; }
    const rot = best ? ((((best.a * 180) / Math.PI) % 180) + 180) % 180 : 0;
    const ring = boxAt(c, L, D, rot);
    if (!ring.every((q) => inside(q, d.shape) && distToRing(q, d.shape) > 1.2)) continue;
    tries++;
    const edge = ring.flatMap((p, i) => { const q = ring[(i + 1) % 4]; return Array.from({ length: 8 }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / 8, p[1] + ((q[1] - p[1]) * k) / 8]); });
    if (!edge.every((q) => inside(q, d.shape))) continue;
    if (ways.some((w) => edge.some((q) => distToPath(q, w.path) < 1.2) || w.path.some((q) => inside(q, ring)))) continue;
    // (clear of the ward's landmark, but on the high point it may take the landmark's place: the widest spot of a ward
    // near the top is often where the landmark would stand, and the ward's landmark then finds room elsewhere or none)
    if (top === null && !anchors.has(d.id)) anchors.set(d.id, anchorBox(d));
    const keep = [...blocked, ...(anchors.get(d.id) ? [anchors.get(d.id)] : [])];
    if (keep.some((k) => polygonsOverlap(k, ring) || edge.some((q) => inside(q, k) || distToRing(q, k) < 0.6))) continue;
    if (ctx.inWater && edge.some((q) => ctx.inWater(q))) continue;
    // (its lane in must start on a street: one a few squares from its front)
    const features = layPrecinct(kind, c, L, D, rot, streets, r.fork("lay"));
    if (!features) continue;
    ctx.precinct = { kind, ward: d.id, at: c, ring, features };
    (ctx.compounds ??= []).push({ use: "precinct", ward: d.id, ring, features: [] });
    return;
  }
  if (asked) (ctx.notes ??= []).push(`No ward had room for ${kind === "palace" ? "a palace" : "a sanctuary"}'s precinct, so there's none.`);
}

/** The nearest point to p on a path: { at, d }. */
function nearestOn(p, path) {
  let best = null;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2));
    const at = [ax + dx * t, ay + dy * t], d = Math.hypot(at[0] - p[0], at[1] - p[1]);
    if (!best || d < best.d) best = { at, d };
  }
  return best;
}

/** A w by h box about a point, turned rot degrees. */
const boxAt = ([x, y], w, h, rot) => { const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + ((a * w) / 2) * c - ((b * h) / 2) * s, y + ((a * w) / 2) * s + ((b * h) / 2) * c]); };

/**
 * A precinct's features in its own frame (x along its street, y back from it, its front the side nearer a road): its
 * wall all around with a gate on the street (a lane through it, so the layout opens a gate there), the outer court, the
 * inner wall and its gatehouse, the inner court, the keep or sanctuary, the garden behind, offices along the outer
 * court's sides. Null when no street runs within a few squares of its front.
 */
function layPrecinct(kind, c, L, D, rot, ways, r) {
  const a = (rot * Math.PI) / 180, U = [Math.cos(a), Math.sin(a)], N = [-U[1], U[0]];
  const near = (p) => Math.min(...ways.map((w) => distToPath(p, w.path)));
  const flip = near([c[0] - N[0] * D / 2, c[1] - N[1] * D / 2]) <= near([c[0] + N[0] * D / 2, c[1] + N[1] * D / 2]) ? 1 : -1;
  const P = (x, y) => [c[0] + U[0] * x + N[0] * (y - D / 2) * flip, c[1] + U[1] * x + N[1] * (y - D / 2) * flip];
  const pt = (p) => [r1(p[0]), r1(p[1])];
  const out = [], id = (k) => `precinct-${k}`;
  const bld = (key, x, y, w, h, extra = {}) => { const m = P(x, y); out.push({ id: id(key), type: "building", use: extra.use ?? "house", shape: { rect: [r1(m[0] - w / 2), r1(m[1] - h / 2), r1(m[0] + w / 2), r1(m[1] + h / 2)] }, ...(Math.round(rot) ? { rot: Math.round(rot) } : {}), roof: "slate", ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== "use")) }); };
  const box = (xa, xb, ya, yb) => [P(xa, ya), P(xb, ya), P(xb, yb), P(xa, yb)].map(pt);
  const name = kind === "palace" ? "The Palace" : "The Sanctuary";
  // (its wall all around, a stone town wall with towers, a lane in through its gate on the street side)
  // (its grounds within, gravel, so no street's houses fill in where its courts and buildings don't stand)
  out.push({ id: id("grounds"), type: "area", class: "yard", name: kind === "palace" ? "Palace Grounds" : "Sanctuary Grounds", surface: "gravel", shape: box(-L / 2 + 0.55, L / 2 - 0.55, 0.55, D - 0.55) });
  out.push({ id: id("wall"), type: "wall", class: "town", straight: true, towerSpacing: 130, outside: "none", path: [...box(-L / 2 + 0.3, L / 2 - 0.3, 0.3, D - 0.3), pt(P(-L / 2 + 0.3, 0.3))] });
  const inner = D * 0.34;
  // (from the nearest street to just short of the inner gatehouse)
  const front = P(0, 0), on = ways.map((w) => nearestOn(front, w.path)).sort((p, q) => p.d - q.d)[0];
  if (!(on && on.d < 4)) return null;
  out.push({ id: id("way"), type: "road", class: "lane", path: [pt(on.at), pt(P(0, inner - 0.9))] });
  // (the outer court, public; offices along its sides)
  out.push({ id: id("outer-court"), type: "area", class: "yard", name: "Outer Court", surface: "flagstone", shape: box(-L / 2 + 1.9, L / 2 - 1.9, 1.1, inner - 0.8) });
  for (const sd of [-1, 1]) bld(sd < 0 ? "offices-1" : "offices-2", sd * (L / 2 - 1.15), (inner + 1) / 2, 1.1, inner - 1.4, { roofStyle: "gable", height: 24 });
  // (the inner wall across, its gatehouse at the lane's end)
  out.push({ id: id("inner-wall"), type: "wall", class: "stone", straight: true, path: [pt(P(-L / 2 + 0.3, inner)), pt(P(-1.2, inner))] });
  out.push({ id: id("inner-wall-2"), type: "wall", class: "stone", straight: true, path: [pt(P(1.2, inner)), pt(P(L / 2 - 0.3, inner))] });
  bld("gatehouse", 0, inner, 2.0, 1.2, { roofStyle: "hip", height: 32 });
  // (the inner court, the keep or the sanctuary behind it, the garden behind that)
  const back = D - 0.3, keepD = (back - inner) * 0.36, courtD = (back - inner) * 0.17;
  out.push({ id: id("inner-court"), type: "area", class: "yard", name: "Inner Court", surface: "flagstone", shape: box(-L / 2 + 0.9, L / 2 - 0.9, inner + 0.6, inner + 0.6 + courtD) });
  const ky = inner + 0.6 + courtD + keepD / 2 + 0.1;
  if (kind === "palace") {
    bld("keep", 0, ky, L * 0.5, keepD, { use: "palace", name, roofStyle: "hip", height: 50 });
    for (const sd of [-1, 1]) bld(sd < 0 ? "wing-1" : "wing-2", sd * (L * 0.25 + L * 0.09), ky, L * 0.16, keepD * 0.7, { roofStyle: "hip", height: 38, chimney: false });
  } else {
    bld("sanctuary", 0, ky, L * 0.22, keepD * 1.15, { use: "temple", name, roofStyle: "gable", height: 54 });
    for (const sd of [-1, 1]) bld(sd < 0 ? "chapel-1" : "chapel-2", sd * (L * 0.11 + 0.15 + L * 0.08), ky - keepD * 0.1, L * 0.16, keepD * 0.4, { roofStyle: "gable", height: 34, chimney: false });
  }
  const gy0 = ky + keepD / 2 + 0.3;
  if (back - 0.4 - gy0 > 0.6) out.push({ id: id("garden"), type: "area", class: "park", style: "formal", name: kind === "palace" ? "Palace Garden" : "Sanctuary Garden", beds: r.pick(["parterre", "lawn", "kitchen"]), edging: "hedge", shape: box(-L / 2 + 0.9, L / 2 - 0.9, gy0, back - 0.4) });
  return out;
}
