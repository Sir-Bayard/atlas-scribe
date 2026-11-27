// One step of making a plan from Quick Start's choices (quick.mjs, quickPlan): ctx holds what the steps share.
import { crossings, distToPath, inside, outline, pt } from "../quick.mjs";
import { placeGreen } from "../city-steps/cityGreens.mjs";
import { area, bands, difference, intersect, offset, signedArea, union } from "../lots/poly.mjs";
import { pathTouchesPolygon, polygonCrossesItself, shapeToPolygon } from "../geom.mjs";
import { wallReach } from "../layout/walls.mjs";
import { rng } from "../rng.mjs";

/** Outer rings with no hole in them: a ring around a hole can't be one area, so it's left out. */
function solid(pieces, least) {
  const holes = pieces.filter((q) => signedArea(q) < 0);
  return pieces.filter((q) => signedArea(q) > 0 && area(q) > least && !holes.some((h) => inside(h[0], q)));
}

/**
 * What a village's form or a walled town adds once its center and wall stand: a street village's crofts, the strips
 * behind its houses either side of its street; a church-and-manor village's manor house in its garden; a walled town's
 * gardens, orchards and paddocks between its houses and its wall, a postern through the wall's longest stretch with no
 * gate, and suburbs along the roads outside some of its gates. Each from a stream of its own.
 */
export function townForms(ctx) {
  const { choices } = ctx;
  if (choices.size === "village" && choices.form === "street") crofts(ctx);
  if (choices.size === "village" && choices.form === "manor") manor(ctx);
  if (choices.size === "town" && ctx.walled) { postern(ctx); within(ctx); suburbs(ctx); }
}

/** The ground the rest keeps off: the roads, the water and a bank, a shore, the wall and the green. */
function keepOff(ctx, roadsToo = true) {
  const { roads, roadHalf } = ctx;
  return [
    ...(roadsToo ? bands(roads.map((rd) => ({ path: rd.path, half: roadHalf(rd) + 0.6 }))) : []),
    ...(ctx.water ? bands([{ path: ctx.water.path, half: ctx.water.width / 25 / 2 + 1.5 }]) : []),
    ...(ctx.shore ? [ctx.shore.wet] : []),
    ...(ctx.walled ? bands([{ path: ctx.walled.path, half: wallReach(ctx.walled, 25) + 0.6 }]) : []),
    ...(ctx.green ? [ctx.green] : []),
  ];
}

/** The map less a margin at its edge. */
const onMap = (ctx, m = 1) => [[[m, m], [ctx.W - m, m], [ctx.W - m, ctx.H - m], [m, ctx.H - m]]];

/**
 * A street village's crofts: a band of strips five to seven squares deep behind its houses either side of its main
 * road, as far along the road as the village runs, kept off its roads, water and wall.
 */
function crofts(ctx) {
  const { C, U, districts, features, roads } = ctx;
  const v = districts.find((d) => d.id === "village"), main = roads.find((rd) => rd.id === "main-road");
  if (!v || !main) return;
  const r = rng(ctx.seed, "quick", "crofts"), k = ctx.k ?? 1, deep = r.range(5, 7) * k;
  // (between the ends of the village along its road: the strips run back from the houses, not past its ends)
  const us = v.poly.map((p) => (p[0] - C[0]) * U[0] + (p[1] - C[1]) * U[1]), big = Math.hypot(ctx.W, ctx.H);
  const [u0, u1] = [Math.min(...us) + 1, Math.max(...us) - 1], N = [-U[1], U[0]];
  const at = (u, n) => [C[0] + U[0] * u + N[0] * n, C[1] + U[1] * u + N[1] * n];
  const slab = [at(u0, -big), at(u1, -big), at(u1, big), at(u0, big)];
  // (a walled village's crofts outside its palisade, as deep again past it)
  const wallOff = ctx.walled ? wallReach(ctx.walled, 25) + 0.6 : 0, out = deep + (ctx.walled ? wallOff + 0.4 : 0);
  const across = Math.max(...v.poly.map((p) => distToPath(p, main.path))) + out;
  // (a hair off the houses' ground, so the tenth its corners are rounded to never puts a strip in it)
  const back = intersect(intersect(difference(offset([v.poly], out), offset(districts.map((d) => d.poly), 0.15)), bands([{ path: main.path, half: across }])), [slab]);
  // (only strips that run back from the houses, or from a walled village's palisade: a piece the river or a lane cut
  // off from them is left to the fields)
  const from = ctx.walled ? ctx.walled.path.slice(0, -1) : v.poly, touch = 0.8 + wallOff;
  const pieces = solid(difference(intersect(back, onMap(ctx)), keepOff(ctx)), 12 * k).filter((q) => intersect(offset([q], touch), [from]).length);
  pieces.sort((a, b) => area(b) - area(a)).slice(0, 4).forEach((q, n) => {
    const shape = outline(q.map(pt));
    if (shape.length < 3 || polygonCrossesItself(shape)) return;
    features.push({ id: `crofts-${n + 1}`, type: "area", class: "fields", name: "Crofts", system: "strips", fieldSize: 100, border: "hedge", coverage: 0.85, margin: 10, shape });
    ctx.cluster.push(shape);
  });
}

/**
 * A church-and-manor village's manor house: a big house at the front of its garden, laid along its nearest road in the
 * village, the garden behind it formal (kitchen beds, an orchard, a lawn or a parterre). Its temple is asked for with it
 * (readChoices), so the church stands in the village beside it.
 */
function manor(ctx) {
  const { districts, features, roads } = ctx;
  const v = districts.find((d) => d.id === "village");
  if (!v) return;
  const r = rng(ctx.seed, "quick", "manor"), k = Math.sqrt(ctx.k ?? 1);
  const inWater = (q) => (!!ctx.water && distToPath(q, ctx.water.path) < ctx.water.width / 25 / 2 + 1.5) || (!!ctx.shore && ctx.inShore(q, 1)) || (!!ctx.green && inside(q, ctx.green));
  // (in the village, else at its edge: its grounds may run out past the houses into the country)
  const edge = intersect(offset([v.poly], 7 * k), onMap(ctx, 2)).filter((q) => signedArea(q) > 0).sort((a, b) => area(b) - area(a))[0];
  const others = districts.filter((d) => d !== v);
  // (off the square and the well; inside a walled village's palisade, clear of it)
  const square = ctx.features.find((f) => f.id === "square"), well = ctx.features.find((f) => f.id === "well");
  const wallRing = ctx.walled ? ctx.walled.path.slice(0, -1) : null, wallOff = ctx.walled ? wallReach(ctx.walled, 25) + 0.6 : 0;
  const sqRing = square ? shapeToPolygon(square.shape, 0, 24) : null;
  const onSquare = (q) => !!sqRing && (inside(q, sqRing) || distToPath(q, [...sqRing, sqRing[0]]) < 0.8);
  const clearOf = (q) => inWater(q) || others.some((d) => inside(q, d.poly)) || onSquare(q) || (!!well && Math.hypot(q[0] - well.at[0], q[1] - well.at[1]) < 1.5) || (!!wallRing && (!inside(q, wallRing) || distToPath(q, ctx.walled.path) < wallOff));
  let at = null;
  // (at its edge only when there's no palisade to keep inside)
  for (const poly of [v.poly, ctx.walled ? null : edge].filter(Boolean)) for (const grow of [1, 0.85, 0.7]) for (let t = 0; t < 4 && !at; t++) at = placeGreen({ poly, len: r.range(9, 11) * k * grow, dep: r.range(7, 8.5) * k * grow, roads, inWater: clearOf, r: r.fork(`place-${grow}-${t}`), clear: 1.6 });
  if (!at) { (ctx.notes ??= []).push("No room was found in the village for its manor house and garden, clear of the roads and the water, so it has none."); return; }
  const [x0, y0, x1, y1] = at.shape.rect, rot = at.rot ?? 0;
  // (the house along the side nearer the road: which of the two long sides that is, read off the rotated corners)
  const ring = shapeToPolygon(at.shape, rot), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const near = (q) => Math.min(...roads.map((rd) => distToPath(q, rd.path)));
  const front = near(mid(ring[0], ring[1])) <= near(mid(ring[2], ring[3])) ? "top" : "bottom";
  const deep = (y1 - y0) * 0.42, houseLen = (x1 - x0) * r.range(0.5, 0.65), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const houseY = front === "top" ? [y0 + 0.6, y0 + 0.6 + deep * 0.75] : [y1 - 0.6 - deep * 0.75, y1 - 0.6];
  const gardenY = front === "top" ? [y0 + deep + 0.3, y1] : [y0, y1 - deep - 0.3];
  // (each turned about the grounds' middle, as the grounds are: their own middles moved to where that puts them)
  const turn = (p) => { const a = (rot * Math.PI) / 180, dx = p[0] - cx, dy = p[1] - cy; return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]; };
  const rectAt = (xa, xb, ya, yb) => { const c = turn([(xa + xb) / 2, (ya + yb) / 2]), hw = (xb - xa) / 2, hh = (yb - ya) / 2; return { rect: [c[0] - hw, c[1] - hh, c[0] + hw, c[1] + hh].map((n) => Math.round(n * 10) / 10) }; };
  const house = rectAt(cx - houseLen / 2, cx + houseLen / 2, houseY[0], houseY[1]), garden = rectAt(x0, x1, gardenY[0], gardenY[1]);
  const gr = r.fork("garden");
  features.push({ id: "manor-garden", type: "area", class: "park", style: "formal", name: "Manor Garden", beds: gr.pick(["kitchen", "orchard", "lawn", "parterre"]), edging: gr.pick(["hedge", "wall"]), shape: garden, ...(rot ? { rot } : {}) });
  features.push({ id: "manor", type: "building", use: "mansion", name: "The Manor", shape: house, ...(rot ? { rot } : {}) });
  ctx.cluster.push(ring.map(pt));
}

/**
 * A walled town's ground inside its wall that isn't built: its growth gone on past its houses (wallsAndCenter), cut by
 * its roads into pieces, each a garden (kitchen beds or an orchard) or a paddock (small hedged closes, mostly grass).
 */
function within(ctx) {
  const { cluster, districts, features } = ctx;
  if (!ctx.within) return;
  const r = rng(ctx.seed, "quick", "within");
  const built = offset(union(districts.map((d) => d.poly)), 0.15);
  // (inside the wall: a piece of the growth beyond it left out)
  const pieces = solid(difference(intersect(intersect(difference(ctx.within, built), onMap(ctx)), [ctx.walled.path.slice(0, -1)]), keepOff(ctx)), 10);
  pieces.sort((a, b) => area(b) - area(a)).slice(0, 8).forEach((q, n) => {
    const shape = outline(q.map(pt));
    if (shape.length < 3 || polygonCrossesItself(shape)) return;
    // (a long thin piece a paddock, a rounder one either)
    const garden = r.chance(area(q) < 40 ? 0.6 : 0.4);
    features.push(garden
      ? { id: `garden-${n + 1}`, type: "area", class: "park", style: "formal", name: "Gardens", beds: r.pick(["kitchen", "orchard", "kitchen", "orchard", "lawn"]), edging: r.pick(["hedge", "wall", "none"]), layout: r.pick(["compartments", "quartered"]), planting: "none", shape }
      : { id: `paddock-${n + 1}`, type: "area", class: "fields", name: "Paddocks", system: "patchwork", fieldSize: r.pick([75, 100, 125]), border: r.pick(["hedge", "drystone"]), coverage: 0.2, shape });
    cluster.push(shape);
  });
}

/**
 * A postern: a lane out through the wall's longest stretch with no gate in it (when it runs a fair way), from just
 * inside what's built to a little past the wall, so a gate stands where it crosses.
 */
function postern(ctx) {
  const { C, districts, roads } = ctx;
  const w = ctx.walled.path, closed = w.slice(0, -1);
  const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  // (where along the wall each road crosses it)
  const along = [0]; for (let i = 1; i < w.length; i++) along.push(along[i - 1] + len(w[i - 1], w[i]));
  const L = along.at(-1), where = (p) => { let best = 0, bd = Infinity; for (let i = 1; i < w.length; i++) { const a = w[i - 1], b = w[i], l = len(a, b) || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l / l)), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = len(p, q); if (d < bd) { bd = d; best = along[i - 1] + t * l; } } return best; };
  const gates = roads.flatMap((rd) => crossings(rd.path, w)).map(where).sort((a, b) => a - b);
  if (!gates.length || closed.length < 3) return;
  let gap = 0, from = 0;
  gates.forEach((g, i) => { const next = i + 1 < gates.length ? gates[i + 1] : gates[0] + L; if (next - g > gap) { gap = next - g; from = g; } });
  if (gap < 30) return;
  const pointAt = (s) => { s = ((s % L) + L) % L; const i = along.findIndex((a) => a >= s); if (i <= 0) return w[0]; const t = (s - along[i - 1]) / ((along[i] - along[i - 1]) || 1); return [w[i - 1][0] + (w[i][0] - w[i - 1][0]) * t, w[i - 1][1] + (w[i][1] - w[i - 1][1]) * t]; };
  const r = rng(ctx.seed, "quick", "postern");
  for (const f of [0.5, 0.4, 0.6, 0.3, 0.7]) {
    const P = pointAt(from + gap * (f + r.range(-0.04, 0.04))), out = [P[0] - C[0], P[1] - C[1]], l = Math.hypot(...out) || 1, D = [out[0] / l, out[1] / l];
    // (from a little inside what's built, across any ground between it and the wall)
    let s = 0;
    while (s < 20 && !districts.some((d) => inside([P[0] - D[0] * s, P[1] - D[1] * s], d.poly))) s += 0.5;
    const a = [P[0] - D[0] * (s + 1.5), P[1] - D[1] * (s + 1.5)], b = [P[0] + D[0] * 5, P[1] + D[1] * 5];
    // (through the wall once, onto dry ground on the map, clear of the other roads)
    if (s >= 20 || crossings([a, b], w).length !== 1) continue;
    if (b[0] < 2 || b[1] < 2 || b[0] > ctx.W - 2 || b[1] > ctx.H - 2) continue;
    const line = Array.from({ length: 9 }, (_, i) => i / 8).map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    if (line.some((q) => (ctx.water && distToPath(q, ctx.water.path) < ctx.water.width / 25 / 2 + 1.5) || (ctx.shore && ctx.inShore(q, 1)) || roads.some((rd) => distToPath(q, rd.path) < 4))) continue;
    roads.push({ id: "postern-lane", class: "lane", path: [pt(a), pt(b)] });
    return;
  }
}

/**
 * Suburbs at a walled town's gates: along about half the roads leaving through its wall, a short strip of houses
 * either side of the road just outside the gate, kept off the wall, the water and the rest.
 */
function suburbs(ctx) {
  const { compass, districts, roads, roadHalf } = ctx;
  const w = ctx.walled.path, r = rng(ctx.seed, "quick", "suburbs"), k = ctx.k ?? 1;
  const town = union([w.slice(0, -1)]);
  const made = [];
  for (const rd of roads) {
    if (rd.id === "postern-lane") continue;
    for (const g of crossings(rd.path, w)) {
      if (!r.chance(0.55)) continue;
      // (which way out: the next point along the road outside the wall)
      const i = rd.path.reduce((b, p, j) => (Math.hypot(p[0] - g[0], p[1] - g[1]) < Math.hypot(rd.path[b][0] - g[0], rd.path[b][1] - g[1]) ? j : b), 0);
      const dirs = [rd.path[i - 1], rd.path[i + 1], rd.path[i]].filter(Boolean).filter((p) => !inside(p, w.slice(0, -1)) && Math.hypot(p[0] - g[0], p[1] - g[1]) > 0.5);
      if (!dirs.length) continue;
      const o = dirs[0], l = Math.hypot(o[0] - g[0], o[1] - g[1]), D = [(o[0] - g[0]) / l, (o[1] - g[1]) / l], N = [-D[1], D[0]];
      const run = r.range(7, 10) * k, side = (r.range(3.5, 4.5) + roadHalf(rd)) * Math.sqrt(k), start = wallReach(ctx.walled, 25) + 1.2;
      const at = (u, n) => [g[0] + D[0] * u + N[0] * n, g[1] + D[1] * u + N[1] * n];
      const box = [at(start, -side), at(start + run, -side), at(start + run, side), at(start, side)];
      const keep = [...keepOff(ctx, false), ...offset(town, wallReach(ctx.walled, 25) + 0.8), ...districts.map((d) => d.poly), ...made];
      // (on its road: a piece the water left wholly beside it is no suburb of that gate)
      const piece = solid(difference(intersect([box], onMap(ctx, 1.5)), keep), 14 * k).filter((q) => pathTouchesPolygon(rd.path, q)).sort((a, b) => area(b) - area(a))[0];
      if (!piece) continue;
      const shape = outline(piece.map(pt));
      if (shape.length < 3 || polygonCrossesItself(shape)) continue;
      made.push(shape);
      districts.push({ id: `suburb-${compass(D)}`, profile: "village", poly: shape });
    }
  }
  // (ids made unique, a second on one side numbered)
  const seen = new Map();
  for (const d of districts) { if (!d.id.startsWith("suburb-")) continue; const n = (seen.get(d.id) ?? 0) + 1; seen.set(d.id, n); if (n > 1) d.id = `${d.id}-${n}`; }
  ctx.cluster.push(...made);
}
