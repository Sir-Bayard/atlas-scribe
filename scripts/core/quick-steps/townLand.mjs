// One step of making a plan from Quick Start's choices (quick.mjs, quickPlan): ctx holds what the steps share.
import { crossings, distToPath, distToSeg, inside, outline, pt, thin } from "../quick.mjs";
import { biggest } from "../quick-city.mjs";
import { bends, meander } from "../meander.mjs";
import { rng } from "../rng.mjs";
import { area, bands, difference, intersect } from "../lots/poly.mjs";
import { costForArea, growthField, outlineAt, simplifyRing } from "../growth.mjs";
import { STEEP, terrainOf, waterOf } from "../terrain.mjs";
import { pathTouchesPolygon, polygonCrossesItself } from "../geom.mjs";
import { wallReach } from "../layout/walls.mjs";

/**
 * A village's or town's river or stream laid with the land, before the place grows: across the map past the middle,
 * crossing the main road a little way out from where the roads meet (the ford or bridge the place grew up by), no
 * road crossing it twice close together. Left to waterBeyond (beside what's built) when no such line fits, when the
 * place can't grow over its land, and for a hamlet. From a stream of its own.
 */
export function riverFirst(ctx) {
  const { C, H, S, W, at, choices, roads, theta, winter } = ctx;
  ctx.water = null;
  if (choices.size === "hamlet" || (choices.water !== "river" && choices.water !== "stream")) return;
  const r = rng(ctx.seed, "quick", "river-first");
  const width = choices.water === "river" ? r.range(45, 70) : r.range(12, 18), half = width / 25 / 2;
  // (the square kept dry: the river passes at least its reach, the bank and a street beyond it)
  const clear = S.square * 1.4 + half + 2.5;
  const flow = ctx.dirs?.flow ?? null;
  for (let t = 0; t < 16 && !ctx.water; t++) {
    const side = t % 2 ? -1 : 1, off = clear + r.range(0.5, 5);
    const q = at(side * off, 0);
    if (q[0] < 3 || q[1] < 3 || q[0] > W - 3 || q[1] > H - 3) continue;
    // (across the main road, or the way the region's river runs when it gives one)
    const deg = (flow ?? theta + 90) + r.range(-15, 15) * (flow === null ? 1 : 0.4);
    const bd = bends(r, Math.min(W, H) * 0.45), calm = [1, 0.7, 0.45, 0.2][Math.floor(t / 4)];
    bd.swing *= calm; bd.swing2 *= calm;
    const path = thin(meander(q, (deg * Math.PI) / 180, W, H, bd), 0.08).map(pt);
    if (path.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0), 0) < Math.min(W, H) * 0.9) continue;
    const dense = path.flatMap((p, i) => (i ? Array.from({ length: 6 }, (_, k) => [path[i - 1][0] + ((p[0] - path[i - 1][0]) * k) / 6, path[i - 1][1] + ((p[1] - path[i - 1][1]) * k) / 6]) : [p]));
    if (dense.some((p) => Math.hypot(p[0] - C[0], p[1] - C[1]) < clear || (ctx.shore && ctx.inShore(p, half + 1)))) continue;
    const hits = roads.map((rd) => crossings(rd.path.map(pt), path));
    if (hits.some((h) => h.some((p, i) => h.some((o, j) => j > i && Math.hypot(p[0] - o[0], p[1] - o[1]) < 8)))) continue;
    ctx.water = { id: choices.water, type: "water", class: choices.water, width: Math.round(width), path, frozen: winter && choices.water === "stream" };
  }
  // (waterBeyond adds its shallows, islands and crossings, as for any river)
}

/**
 * A village or town grown over its land from where its roads meet: the cost of reaching each point (dearer up slopes,
 * across its river and near the map's edge, never into the sea or a lake; cheaper along its roads, a village's most of
 * all, so it strings out along them), grown to the ground its districts were laid out to cover. A town's core is the
 * first quarter or so of that growth, its outer districts the rest on either side of a line through its middle across
 * the main road (one to three, those its roads reach); a village is all one district. Only the bank it was founded on
 * is built, a walled place's far enough from its water that its wall stands on the bank; a hamlet stays as laid out.
 * When it can't grow, its districts stay as laid out and its river is left to waterBeyond.
 */
export function townGrowth(ctx) {
  const { C, H, W, choices, districts, roads, U } = ctx;
  if (choices.size === "hamlet" || !districts.length) return;
  // (no growth: the river laid across the middle would run through the boxes, so it's laid beside them instead)
  const keep = () => { ctx.water = null; };
  const town = choices.size === "town";
  const want = districts.reduce((s, d) => s + area(d.poly), 0);
  // (its ground, its water now laid: terrain.mjs)
  const features = [...ctx.features, ...(ctx.water ? [ctx.water] : [])];
  const terrain = terrainOf({ seed: ctx.seed, terrain: { ground: choices.ground } }, { W, H, water: waterOf(features) });
  const half = ctx.water ? ctx.water.width / 25 / 2 + 1 : 0, R = Math.sqrt(want / Math.PI);
  const bridge = 1 + (R * 0.5) / Math.max(1, 2 * half);
  // (a walled place's wall goes up around it, so its ground keeps back from the water by the wall's reach and a little)
  const wall = ctx.options.has?.walled === true ? { type: "wall", class: town ? "town" : "palisade" } : null;
  const dryHalf = ctx.water && wall ? half + wallReach(wall, 25) + 0.4 + 0.6 : half;
  const roadHalf = (rd) => ctx.roadHalf(rd);
  // (a street village strings out along its road most of all, a green village and a crossroads village keep close)
  const pull = town ? 0.8 : { street: 0.3, green: 0.85, crossroads: 0.75 }[choices.form] ?? 0.55;
  const step = (x, y) => {
    const p = [x, y], edge = Math.min(x, y, W - x, H - y);
    if (edge < 3 || (ctx.shore && ctx.inShore(p, 0.5))) return Infinity;
    let c = ctx.water && distToPath(p, ctx.water.path) < half ? bridge : 1 + (terrain ? Math.min(3, terrain.slope(x, y) / STEEP) * 0.8 : 0);
    // (along its roads, where houses front them)
    const d = Math.min(...roads.map((rd) => distToPath(p, rd.path) - roadHalf(rd)));
    if (d < 4) c *= pull + (1 - pull) * Math.max(0, d / 4);
    if (edge < 10) c *= 1 + 2 * ((10 - edge) / 7) ** 2;
    return c;
  };
  const g = growthField({ W, H, cell: 1, site: C, step });
  const dry = (k) => { const x = (k % g.nx) * g.cell, y = Math.floor(k / g.nx) * g.cell; return !(ctx.water && distToPath([x, y], ctx.water.path) < dryHalf); };
  const ringAt = (share) => {
    const line = outlineAt(g, costForArea(g, want * share, dry).cost);
    if (!line) return null;
    let w = simplifyRing(line, 0.8);
    if (polygonCrossesItself(w)) w = simplifyRing(line, 0.4);
    return polygonCrossesItself(w) || area(w) < want * share * 0.4 ? null : w;
  };
  const whole = ringAt(1);
  if (!whole || !inside(C, whole)) return keep();
  // (off the river: its band, half its width and a bank, kept clear; each piece left a district of its own)
  const river = ctx.water ? bands([{ path: ctx.water.path, half: dryHalf }]) : [];
  // (on the bank it was founded on: a piece across the river, the far bank's few houses, left to the country)
  const mid = (q) => q.reduce((a, p) => [a[0] + p[0] / q.length, a[1] + p[1] / q.length], [0, 0]);
  const thisBank = (q) => !ctx.water || crossings([inside(mid(q), q) ? mid(q) : q[0], C], ctx.water.path).length % 2 === 0;
  const land = (polys) => (river.length ? difference(polys, river) : polys).filter((q) => area(q) > (town ? 40 : 25) && thisBank(q));
  const map = [[[0, 0], [W, 0], [W, H], [0, H]]];
  const made = [];
  const name = (base, poly) => { const c = poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]); return `${base}-${ctx.compass([c[0] - C[0], c[1] - C[1]])}`; };
  if (town) {
    // (rounded as the plan keeps it before the rest is cut from it, so the two share its sides exactly)
    const core0 = ringAt(0.24), core = core0 && outline(core0.map(pt));
    if (!core || !inside(C, core)) return keep();
    const cores = (river.length ? land(intersect([core], map)) : [core]), main = biggest(cores.filter((q) => inside(C, q))) ?? biggest(cores);
    for (const q of cores) made.push({ id: q === main ? "core" : name("core", q), profile: "city", poly: q });
    // (the rest on either side of a line through the middle square to the main road)
    const span = Math.hypot(W, H), N = [-U[1], U[0]];
    const halfPlane = (s) => [[C[0] + N[0] * span, C[1] + N[1] * span], [C[0] - N[0] * span, C[1] - N[1] * span], [C[0] - N[0] * span + U[0] * s * span, C[1] - N[1] * span + U[1] * s * span], [C[0] + N[0] * span + U[0] * s * span, C[1] + N[1] * span + U[1] * s * span]];
    const outer = land(intersect(difference([whole], [core]), map));
    // (a piece no road reaches, cut off by the river's bend, left to the country: its houses would face nothing)
    const reached = (q) => roads.some((rd) => pathTouchesPolygon(rd.path, q));
    for (const s of [1, -1]) for (const q of intersect(outer, [halfPlane(s)])) if (area(q) > 40 && reached(q)) made.push({ id: name("town", q), profile: "town", poly: q });
  } else {
    const pieces = land(intersect([whole], map)), main = biggest(pieces.filter((q) => inside(C, q))) ?? biggest(pieces);
    for (const q of pieces) made.push({ id: q === main ? "village" : name("village", q), profile: "village", poly: q });
  }
  // (ids made unique, a second on one side numbered)
  const seen = new Map();
  for (const d of made) { const n = (seen.get(d.id) ?? 0) + 1; seen.set(d.id, n); if (n > 1) d.id = `${d.id}-${n}`; }
  const next = [];
  // (to a hundredth, the same point in two districts the same: Clipper gives a shared corner to a thousandth in each,
  // so points within a twenty-fifth are one point; rounding to a tenth would move a corner on another's side off it)
  const r2 = (v) => Math.round(v * 100) / 100, canon = [];
  const one = (p) => { const q = [r2(p[0]), r2(p[1])]; const c = canon.find((o) => Math.abs(o[0] - q[0]) < 0.04 && Math.abs(o[1] - q[1]) < 0.04); if (c) return [c[0], c[1]]; canon.push(q); return [q[0], q[1]]; };
  for (const d of made) {
    const poly = d.poly.map(one).filter((p, i, a) => { const q = a[(i + a.length - 1) % a.length]; return p[0] !== q[0] || p[1] !== q[1]; });
    if (poly.length >= 3 && !polygonCrossesItself(poly)) next.push({ ...d, poly });
  }
  // (the one holding the middle lost to the rounding: as laid out)
  if (!next.some((d) => d.id === "core" || d.id === "village")) return keep();
  // A corner of one district lying on another's side goes into that side too, so the two share it exactly (as near as
  // the rounding above may move a corner)
  // (again, a few times: a side split by one corner may then pass near another)
  for (let pass = 0; pass < 4; pass++) for (const d of next) for (const p of d.poly) for (const o of next) {
    if (o === d || o.poly.some((q) => q[0] === p[0] && q[1] === p[1])) continue;
    const k = o.poly.findIndex((a, i) => distToSeg(p, a, o.poly[(i + 1) % o.poly.length]) < 0.06);
    if (k >= 0) o.poly.splice(k + 1, 0, [p[0], p[1]]);
  }
  districts.length = 0; districts.push(...next);
  // (for a walled town's wall: the growth gone on past what's built, its own bank, off its water)
  ctx.grownOn = (share) => { const w = ringAt(share); return w ? land(intersect([w], map)).filter((q) => inside(C, q) || area(q) > want * 0.1) : []; };
  ctx.cluster.length = 0; ctx.cluster.push(...districts.map((d) => d.poly));
}
