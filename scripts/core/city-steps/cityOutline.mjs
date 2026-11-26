// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { CITY_SHAPES, citySize, CITY_WATER, RIVER_FORMS, SHAPE_FORMS, SHAPE_WATER, TAU, add, dirOf, mul, pt, toEdge } from "../quick-city.mjs";
import { rng } from "../rng.mjs";
import { signedArea, union } from "../lots/poly.mjs";
import { biggest } from "../quick-city.mjs";
import { OUTPUT_LIMITS } from "../plan.mjs";

/** The city's size, outline, water side and wall: its corners, a promontory's land, the river's form. */
export function cityOutline(ctx) {
  const { choices, seed } = ctx;
  const S = citySize(choices.size, ctx.census); ctx.S = S;
  const [W, H] = S.squares; ctx.H = H; ctx.W = W;
  const r = rng(seed, "quick", "city"); ctx.r = r;
  const winter = choices.season === "winter";
  const water = CITY_WATER.includes(choices.water) ? choices.water : "river"; ctx.water = water;
  const features = []; ctx.features = features;
  const C0 = [W / 2 + r.range(-0.05, 0.05) * W, H / 2 + r.range(-0.05, 0.05) * H];
  const R = S.R; ctx.R = R;
  // Its outline (one that doesn't go with its water is lobed), from a stream of its own, so a compact city draws as
  // it always has
  const shape = CITY_SHAPES.includes(choices.shape) && SHAPE_WATER[choices.shape].includes(water) ? choices.shape : choices.shape ? "lobed" : "compact"; ctx.shape = shape;
  const sp = rng(seed, "quick", "city-shape"); ctx.sp = sp;

  // Which way the sea or the lake lies, and the river's line
  ctx.seaward = r.next() * TAU;
  ctx.riverAngle = water === "estuary" ? ctx.seaward + r.range(-0.4, 0.4) : r.next() * Math.PI;
  // (a long city lies along the map's long side, and its shore or river with it)
  if (shape === "shore") {
    if (water === "river") ctx.riverAngle = sp.range(-0.3, 0.3);
    else {
      ctx.seaward = (sp.chance(0.5) ? 1 : -1) * (Math.PI / 2) + sp.range(-0.3, 0.3);
      if (water === "estuary") ctx.riverAngle = ctx.seaward + sp.range(-0.3, 0.3);
    }
  }
  // (the region's own directions, when it gives them: its sea or lake on that side, its river running that way)
  const D = ctx.dirs;
  if (D && (water === "coast" || water === "estuary") && D.coast !== null) {
    // (a river mouth's river turns with its sea, so it still reaches it)
    const turn = (D.coast * Math.PI) / 180 - ctx.seaward;
    ctx.seaward += turn;
    if (water === "estuary") ctx.riverAngle += turn;
  }
  else if (D && water === "lake" && (D.lake ?? D.coast) !== null) ctx.seaward = ((D.lake ?? D.coast) * Math.PI) / 180;
  // (a river mouth's given flow is kept within a right angle of its sea, so it runs out to it)
  if (D && D.flow !== null && water === "river") ctx.riverAngle = (D.flow * Math.PI) / 180;
  if (D && D.flow !== null && water === "estuary") {
    const f = (D.flow * Math.PI) / 180, off = Math.atan2(Math.sin(f - ctx.seaward), Math.cos(f - ctx.seaward));
    ctx.riverAngle = ctx.seaward + Math.max(-0.5, Math.min(0.5, off));
  }
  let C = C0; ctx.C = C;
  // A headland: the land comes in from the map's edge on its landward side, the sea or lake off the other three
  if (shape === "promontory") {
    const back = dirOf(ctx.seaward + Math.PI);
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((a, e) => (e[0] * back[0] + e[1] * back[1] > a[0] * back[0] + a[1] * back[1] ? e : a));
    ctx.seaward = Math.atan2(-edge[1], -edge[0]); ctx.landEdge = edge;
  }

  // The wall: a ring of straight runs between corners, its radius swelling and narrowing slowly around the city
  const a2 = r.range(0.04, 0.1), p2 = r.next() * TAU, a3 = r.range(0.03, 0.07), p3 = r.next() * TAU, stretch = r.range(1, 1.18), tilt = r.next() * Math.PI;
  // A lobed city swells and narrows more, in more lobes; a long one is an ellipse along its shore or river
  const lobes = shape === "lobed" ? [[sp.range(0.1, 0.18), 2], [sp.range(0.08, 0.14), 3], [sp.range(0.05, 0.1), 4], [sp.range(0.03, 0.06), 5]].map(([amp, n]) => [amp, n, sp.next() * TAU]) : [];
  const longWay = water === "river" ? ctx.riverAngle : ctx.seaward + Math.PI / 2; ctx.longWay = longWay;
  const longR = Math.min(R * sp.range(1.4, 1.6), toEdge(C, dirOf(longWay), W, H) - 16, toEdge(C, dirOf(longWay + Math.PI), W, H) - 16), shortR = R * sp.range(0.68, 0.76); ctx.shortR = shortR; ctx.longR = longR;
  // The river's form, the choice's or picked by the seed (first, since a river meeting the sea around an island needs
  // the coast farther off: the island and the square on it lie between the city's middle and the sea)
  ctx.form = null;
  if (water === "river" || water === "estuary") {
    const forms = water === "estuary" ? ["meander", "island", "meeting"] : SHAPE_FORMS[shape] ?? RIVER_FORMS;
    // (a loop can't reach the sea: it bends through instead)
    ctx.form = choices.river === "loop" && water === "estuary" ? "meander" : forms.includes(choices.river) ? choices.river : forms[rng(seed, "quick", "river-form").int(forms.length)];
  }
  // (a compact city mostly has one long, flatter side, as a real wall that grew along a road or a bank has)
  // (not a city its river loops around: the river hugs its wall all the way around)
  const lop = rng(seed, "quick", "city-lopsided"), flat = shape === "compact" && lop.chance(0.7) && ctx.form !== "loop", flatA = lop.next() * TAU, flatD = lop.range(0.7, 0.82);
  const radiusAt = (a) => {
    if (shape === "shore") return (1 / Math.hypot(Math.cos(a - longWay) / longR, Math.sin(a - longWay) / shortR)) * (1 + a3 * 0.5 * Math.sin(3 * a + p3));
    const along = Math.cos(a - tilt) ** 2 * stretch + Math.sin(a - tilt) ** 2; // a little longer one way
    let k = 1 + a2 * Math.sin(2 * a + p2) + a3 * Math.sin(3 * a + p3);
    for (const [amp, n, ph] of lobes) k += amp * Math.sin(n * a + ph);
    const rr = R * along * Math.max(0.55, k), c = Math.cos(a - flatA);
    return flat && c > 0.2 ? Math.min(rr, (R * flatD) / c) : rr;
  }; ctx.radiusAt = radiusAt;
  const corners = (choices.size === "metropolis" ? 22 + r.int(6) : 14 + r.int(5)) + (shape === "lobed" || shape === "shore" ? 6 + sp.int(4) : 0);
  const head = shape === "promontory" ? headlandOf(ctx, radiusAt) : null;
  if (head) {
    C = head.C; ctx.C = C; ctx.radiusAt = head.radiusAt; ctx.W = head.W; ctx.H = head.H;
    if (head.W !== W || head.H !== H) ctx.S = { ...S, squares: [head.W, head.H], px: Math.max(20, Math.min(S.px, Math.floor(8000 / Math.max(head.W, head.H)))) };
  }
  const wallAt = ctx.radiusAt;
  ctx.wallPoly = Array.from({ length: corners }, (_, k) => {
    const a = (k + r.range(-0.3, 0.3)) * (TAU / corners);
    return pt(add(C, mul(dirOf(a), wallAt(a) * r.range(0.97, 1.03))));
  });

  // A headland's land: the strip along its landward edge, the neck and the head the city stands on (a little bigger
  // than the city laid out on it)
  ctx.headland = head ? head.land() : null;

}

/**
 * A headland's layout: the city's middle out toward the sea, the map grown where it must be for open water past
 * its tip and sides and room for the neck behind it: { C, radiusAt, land(), W, H }, land the strip along the
 * landward edge, the neck back to it and the head, a little bigger than the city laid out on it.
 */
function headlandOf(ctx, radiusAt) {
  const { R, sp } = ctx, edge = ctx.landEdge, toSea = [-edge[0], -edge[1]], V = [-toSea[1], toSea[0]];
  const fs = sp.range(0.1, 0.15), fn = sp.range(0.06, 0.1), ff = 0.1, fside = 0.08;
  // (a tongue of land, longer than it's wide, a little narrower toward its tip)
  const long = sp.range(0.15, 0.3), taper = sp.range(0.04, 0.1), sea = Math.atan2(toSea[1], toSea[0]);
  const shaped = (a) => radiusAt(a) * (1 + long * Math.cos(a - sea) ** 2 - taper * Math.cos(a - sea));
  // (the wall's reach along and across)
  let along = 0, across = 0;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * TAU, d = dirOf(a), rr = shaped(a) * 1.03;
    along = Math.max(along, Math.abs(d[0] * toSea[0] + d[1] * toSea[1]) * rr);
    across = Math.max(across, Math.abs(d[0] * V[0] + d[1] * V[1]) * rr);
  }
  // (the map grown where it must be to hold the strip, the neck, the head and open water past it: the city keeps its
  // size, as its people have it; up to the most a map can be at 20 px a square, past which the head is made smaller)
  const most = Math.floor(OUTPUT_LIMITS.maxSide / OUTPUT_LIMITS.minPxPerSquare);
  const needA = (2 * along) / (1 - ff - fs - fn), needB = (2 * across) / (1 - 2 * fside), fk = Math.min(1, most / needA, most / needB);
  along *= fk; across *= fk;
  const A = Math.min(most, Math.max(edge[0] ? ctx.W : ctx.H, Math.ceil(needA * fk))), B = Math.min(most, Math.max(edge[0] ? ctx.H : ctx.W, Math.ceil(needB * fk)));
  const W = edge[0] ? A : B, H = edge[0] ? B : A;
  // (a point u in from the landward edge and v across: the map's own coordinates)
  const at = (u, v) => {
    const x = edge[0] === -1 ? u : edge[0] === 1 ? W - u : v, y = edge[1] === -1 ? u : edge[1] === 1 ? H - u : v;
    return [x, y];
  };
  const strip = A * fs, neck = A * fn;
  const uc = strip + neck + along, vc = B / 2 + sp.range(-0.05, 0.05) * B;
  const C = at(uc, vc);
  const land = () => {
    // (the strip: its shore wavering a little)
    const shore = [];
    for (let v = -2; v <= B + 2; v += 6) shore.push(at(strip + sp.range(-0.025, 0.025) * A, v));
    const stripPoly = [at(-2, -2), at(-2, B + 2), ...shore.reverse()];
    // (the neck: from the strip into the head's middle, flaring where it meets the strip)
    const nw = R * sp.range(0.42, 0.56), sides = [[], []];
    for (let u = -2; u <= uc; u += 3) {
      const w = nw * (1 + 1.2 * Math.max(0, 1 - u / (strip + neck)) ** 2) * sp.range(0.95, 1.05);
      sides[0].push(at(u, vc + w)); sides[1].push(at(u, vc - w));
    }
    const neckPoly = [...sides[0], ...sides[1].reverse()];
    // (the head: a little more than the city laid out on it needs, its shore wavering in coves and points, so the city
    // grown from its tip stops short of the neck and its wall crosses the head)
    const waves = [[sp.range(0.025, 0.05), 3], [sp.range(0.02, 0.04), 5], [sp.range(0.01, 0.025), 8]].map(([amp, k]) => [amp, k, sp.next() * TAU]);
    const reach = fk < 1 ? (a) => shaped(a) * fk : shaped;
    const headPoly = Array.from({ length: 96 }, (_, k) => {
      const a = (k / 96) * TAU;
      return add(C, mul(dirOf(a), reach(a) * (1.05 + waves.reduce((s, [amp, n, ph]) => s + amp * Math.sin(n * a + ph), 0)) - 1));
    });
    // (each wound the same way, so the union joins them)
    const wound = (q) => (signedArea(q) < 0 ? [...q].reverse() : q);
    return biggest(union([stripPoly, neckPoly, headPoly].map(wound)));
  };
  return { C, radiusAt: fk < 1 ? (a) => shaped(a) * fk : shaped, land, W, H };
}
