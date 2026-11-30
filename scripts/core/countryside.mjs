/**
 * The country around a town or city: its fields in bands out from the place
 * (small hedged closes by it, open strip fields beyond, farms or rough pasture and commons farther out), an avenue of
 * trees along a road in, and one to three things out in it worth a GM's notice: a quarry, a windmill hill, a wayside
 * shrine, a ruined tower, a gallows hill, a hamlet across a bridge.
 *
 * Everything comes out as plan features (fields with their system, size, border and coverage; yards, cliffs, props,
 * buildings, a district, a road and a bridge), each from its own stream, so nothing else on the map moves for them.
 * Pure: runs anywhere. Squares.
 */
import { area, bands, difference, intersect, offset, union } from "./lots/poly.mjs";
import { distanceToPath, pointInPolygon, polygonCrossesItself, shapeToPolygon } from "./geom.mjs";
import { makeNoise } from "./noise.mjs";
import { windmill } from "./mills.mjs";

const TAU = 2 * Math.PI;
const r1 = (v) => Math.round(v * 10) / 10;
const pt = (p) => [r1(p[0]), r1(p[1])];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Distance from a point to a polygon (0 inside). */
const distToPoly = (p, poly) => (pointInPolygon(p, poly) ? 0 : distanceToPath(p, [...poly, poly[0]]));
/** A polygon's outline rounded to a tenth, no point repeated straight after itself. */
function outline(poly) {
  const out = [];
  for (const p of poly.map(pt)) if (!out.length || out[out.length - 1][0] !== p[0] || out[out.length - 1][1] !== p[1]) out.push(p);
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  return out;
}
const signedArea = (poly) => poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/**
 * How each ring of the country is farmed, as a fields area's options (plan.mjs): small hedged closes by the place
 * (paddocks, gardens and orchard closes), the open strip fields of its farmland, enclosed farms out to the edge, and
 * rough pasture and commons, mostly grass inside drystone walls.
 */
export const LAND_USE = {
  closes: { system: "patchwork", fieldSize: 150, border: "hedge", coverage: 0.85 },
  strips: { system: "strips", border: "none", coverage: 0.8 },
  farms: { system: "patchwork", fieldSize: 450, border: "hedge", coverage: 0.6 },
  pasture: { system: "patchwork", fieldSize: 300, border: "drystone", coverage: 0.45 },
  // (open ground grazed near a city: big enclosures, nearly all of them grass)
  grazing: { system: "patchwork", fieldSize: 450, border: "drystone", coverage: 0.9, grazed: true },
};
/** What each ring's fields are called, after their side of the place. */
const USE_NAMES = { closes: "Closes", strips: "Fields", farms: "Farms", pasture: "Commons", grazing: "Grazing" };

/**
 * A wandering ring around c: radius rad, pushed in and out by up to a tenth or so by a noise around it, so the bands
 * don't run as circles. key: the ring's own (the same ring for every wedge that uses it).
 */
export function raggedRing(c, rad, seed, key, n = 72) {
  const noise = makeNoise(seed, `land-use/${key}`, { scale: 1.1, octaves: 2, mixed: true });
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * TAU, w = 1 + 0.12 * noise(Math.cos(a) * 2.5 + 10, Math.sin(a) * 2.5 + 10);
    return [c[0] + Math.cos(a) * rad * w, c[1] + Math.sin(a) * rad * w];
  });
}

/**
 * A band's outer edge around what's built: polys (the place's outlines) grown by d squares, pushed in and out by up to
 * a quarter of d by a noise along it, so the bands wander as hedges and lanes do. seed, key: the noise's (the same
 * edge for every wedge that uses it). Returns polygons.
 */
export function bandAround(polys, d, seed, key) {
  const noise = makeNoise(seed, `land-use/${key}`, { scale: 9, octaves: 2, mixed: true });
  return offset(union(polys.filter((p) => p?.length >= 3)), d).map((ring) => {
    const pts = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(dist(a, b) / 2));
      for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    // (out: to the right going along a ring wound as Clipper winds an outline, the left for a hole)
    const out = signedArea(ring) > 0 ? 1 : -1;
    return pts.map((p, i) => {
      const q0 = pts[(i + pts.length - 1) % pts.length], q1 = pts[(i + 1) % pts.length], l = dist(q0, q1) || 1;
      const nx = ((q1[1] - q0[1]) / l) * out, ny = (-(q1[0] - q0[0]) / l) * out, w = noise(p[0], p[1]) * d * 0.25;
      return [p[0] + nx * w, p[1] + ny * w];
    });
  });
}

/**
 * A wedge of fields cut into the country's rings. shape: the wedge (squares); id: its id ("fields-ne"); rings: the
 * edges between the bands, inside out, each a polygon (raggedRing's) or a list of them (bandAround's); uses: each
 * band's land use (LAND_USE's keys, one more than rings; null leaves a band out); side: a name's first word ("North":
 * "North Closes"), else unnamed; minArea: the least a piece is kept at. Returns fields features, each with its land
 * use's options.
 */
export function ringFields({ shape, id, rings, uses, side = "", minArea = 80 }) {
  const out = [], seen = {};
  let rest = [shape];
  for (let k = 0; k < uses.length; k++) {
    const edge = k < rings.length ? (Array.isArray(rings[k][0]?.[0]) ? rings[k] : [rings[k]]) : null;
    const pieces = edge ? intersect(rest, edge) : rest;
    if (edge) rest = difference(rest, edge);
    const use = uses[k];
    if (!use) continue;
    // (Clipper's holes come back as their own outlines, wound the other way: left out, the piece around them kept;
    // Clipper winds an outline positive whichever way the wedge was wound)
    const sign = 1;
    // (and no sliver: a piece at least a couple of squares across on average, its area over its outline's length)
    const across = (p) => (2 * area(p)) / p.reduce((t, q, i) => t + dist(q, p[(i + 1) % p.length]), 0);
    const kept = pieces.filter((p) => p.length >= 3 && Math.sign(signedArea(p)) === sign && area(p) >= minArea && across(p) >= 2.5).map(outline).filter((p) => p.length >= 3 && !polygonCrossesItself(p));
    kept.forEach((p) => { const n = (seen[use] = (seen[use] ?? 0) + 1); out.push({ id: `${id}-${use}${n > 1 ? `-${n}` : ""}`, type: "area", class: "fields", ...(side ? { name: `${side} ${USE_NAMES[use]}` } : {}), shape: p, ...LAND_USE[use] }); });
  }
  return out;
}

/** The things worth a GM's notice the country can have, in the order Quick Start reads them. */
export const LANDMARKS = ["quarry", "windmill-hill", "shrine", "ruined-tower", "gallows", "hamlet"];
/** How each reads, in the dialog and the notes. */
export const LANDMARK_LABELS = { quarry: "A Quarry", "windmill-hill": "A Windmill Hill", shrine: "A Wayside Shrine", "ruined-tower": "A Ruined Tower", gallows: "A Gallows Hill", hamlet: "A Hamlet Across a Bridge" };

/**
 * Where the country is clear: a test from what the map has so far. features: its plan features; built: polygons kept
 * well clear of (the place, its suburbs, cemeteries); W, H. clear(p, m): p on the map, m clear of every area,
 * district, building, water, road, wall and prop, and of the built polygons by 4 more.
 */
export function countryClear({ features, built = [], W, H, sq = 25 }) {
  const polys = [], ways = [], spots = [];
  for (const f of features) {
    if (f.shape && (f.type === "area" || f.type === "district" || f.type === "water" || f.type === "building" || f.type === "square")) {
      const p = shapeToPolygon(f.shape, f.type === "area" || f.type === "building" || f.type === "water" ? f.rot ?? 0 : 0, 16);
      if (p.length >= 3) polys.push({ p, box: boxOf(p) });
    } else if (Array.isArray(f.path) && f.path.length >= 2) {
      const half = f.type === "road" ? (f.width ?? ROAD_FT[f.class] ?? 15) / sq / 2 : f.type === "water" ? Math.max(f.width ?? 10, f.endWidth ?? 0) / sq / 2 : f.type === "wall" ? (f.class === "town" || f.class === "palisade" ? 1.5 : f.class === "cliff" ? 1.5 : 0.3) : f.type === "dock" ? 0.5 : 0;
      ways.push({ path: f.path, half, box: boxOf(f.path) });
    } else if (Array.isArray(f.at)) spots.push(f.at);
  }
  const bigs = built.filter((p) => p?.length >= 3).map((p) => ({ p, box: boxOf(p) }));
  const near = (b, p, d) => p[0] >= b[0] - d && p[0] <= b[2] + d && p[1] >= b[1] - d && p[1] <= b[3] + d;
  return (p, m = 0) => p[0] > m && p[1] > m && p[0] < W - m && p[1] < H - m
    && !polys.some(({ p: q, box }) => near(box, p, m) && distToPoly(p, q) <= m)
    && !ways.some(({ path, half, box }) => near(box, p, m + half) && distanceToPath(p, path) <= half + m)
    && !spots.some((s) => dist(s, p) <= m + 0.5)
    && !bigs.some(({ p: q, box }) => near(box, p, m + 4) && distToPoly(p, q) <= m + 4);
}
const ROAD_FT = { highway: 30, street: 20, lane: 15, track: 10, path: 5 };
const boxOf = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];

/**
 * One to three things worth a GM's notice out in the country. ctx: { W, H, seed, r (its own stream), features (the
 * plan's so far), roads ([{ path, half }]: the main roads), built (the place, its suburbs and cemeteries, the sea or a
 * lake: kept clear of), place (the place, its suburbs and cemeteries without the water: how far out in the country a
 * spot is; else built), terrain (terrain.mjs's, or null), want (null: one to three by the
 * seed; [] none; a list of LANDMARKS: those, where they fit), skip (kinds it's not to have: a windmill where it's to
 * have none), surroundings, sq }. Returns { features, keep (polygons the
 * rest of the country keeps off), made (the kinds placed), missed ([{ kind, why }]: asked for and not made; why says
 * what no seed could give it, null when there was no room) }.
 */
export function landmarks(ctx) {
  const { r, want = null, skip = [] } = ctx;
  const out = { features: [], keep: [], made: [], missed: [] };
  const kinds = (want ? LANDMARKS.filter((k) => want.includes(k)) : r.shuffle(LANDMARKS.slice())).filter((k) => !skip.includes(k));
  if (want) for (const kind of LANDMARKS.filter((k) => want.includes(k) && skip.includes(k))) out.missed.push({ kind, why: "is left out, as the place is to have no mills" });
  const count = want ? kinds.length : 1 + r.int(3);
  // (each from its own fork, so one finding no room moves no other)
  for (const kind of kinds) {
    if (out.made.length >= count) break;
    const clear = countryClear({ features: [...ctx.features, ...out.features], built: [...ctx.built, ...out.keep], W: ctx.W, H: ctx.H, sq: ctx.sq });
    const got = MAKERS[kind]({ ...ctx, features: [...ctx.features, ...out.features], built: [...ctx.built, ...out.keep], clear, r: r.fork(kind) });
    if (!got?.features) { if (want) out.missed.push({ kind, why: got?.why ?? null }); continue; }
    out.features.push(...got.features);
    out.keep.push(...got.keep);
    out.made.push(kind);
  }
  return out;
}

/** A spot out in the country: the best of tries by score(p) of those that fit(p), or null. */
function bestSpot({ W, H, r, fit, score = () => 0, tries = 240 }) {
  let best = null;
  for (let t = 0; t < tries; t++) {
    const p = [r.range(3, W - 3), r.range(3, H - 3)];
    if (!fit(p)) continue;
    const s = score(p) + r.next() * 0.05;
    if (!best || s > best.s) best = { p, s };
  }
  return best?.p ?? null;
}
/** How far p is from the nearest main road, and the nearest point on it. */
function nearestRoad(p, roads) {
  let best = { d: Infinity, q: null, half: 0, u: [1, 0] };
  for (const rd of roads) for (let i = 1; i < rd.path.length; i++) {
    const a = rd.path[i - 1], b = rd.path[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)), q = [a[0] + dx * t, a[1] + dy * t], d = dist(p, q);
    if (d < best.d) { const l = Math.sqrt(l2); best = { d, q, half: rd.half ?? 0.3, u: [dx / l, dy / l] }; }
  }
  return best;
}
/** True when segment a-b crosses the path. */
const crossesPath = (a, b, path) => path.some((q, i) => i && segHit(a, b, path[i - 1], q));
/** True when the path comes within d of poly (or into it). */
const nearPoly = (path, poly, d) => path.some((p) => distToPoly(p, poly) < d) || poly.some((p) => distanceToPath(p, path) < d);
/** True when the path runs into poly: a point of it inside, or a stretch across an edge. */
const pathInto = (path, poly) => path.some((p) => pointInPolygon(p, poly)) || poly.some((p, i) => crossesPath(p, poly[(i + 1) % poly.length], path));
/** Where segment a-b crosses segment c-d, or null. */
function segHit(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = c[0] - a[0], qy = c[1] - a[1], t = (qx * sy - qy * sx) / den, v = (qx * ry - qy * rx) / den;
  return t >= 0 && t <= 1 && v >= 0 && v <= 1 ? [a[0] + rx * t, a[1] + ry * t] : null;
}
/** How high p stands, 0 to 1, on the map's ground (0 where it's flat). */
const heightAt = (terrain, p) => (terrain ? terrain.at(p[0], p[1]) / terrain.rise : 0);
/** A blob: n points around c, radii rx and ry wobbling by a share, turned by a (radians). */
function blob(r, c, rx, ry, a = 0, n = 12, wob = 0.18) {
  return Array.from({ length: n }, (_, k) => {
    const t = (k / n) * TAU, w = 1 + r.range(-wob, wob), x = Math.cos(t) * rx * w, y = Math.sin(t) * ry * w;
    return [c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a)];
  });
}
/** How far p is from what's built (the place and its suburbs and cemeteries: ctx.place, else ctx.built). */
const fromBuilt = (ctx, p) => Math.min(Infinity, ...(ctx.place ?? ctx.built).filter((q) => q?.length >= 3).map((q) => distToPoly(p, q)));
/** Out in the country: at least d squares from what's built. */
const outInCountry = (ctx, p, d = 8) => fromBuilt(ctx, p) >= d;

const MAKERS = {
  /**
   * A quarry: a pit cut into rising ground (the higher side where there's ground), a rock face around its back, a
   * gravel floor with boulders, off a road (the layout runs a track to it).
   */
  quarry(ctx) {
    const { r, clear, roads, terrain } = ctx;
    const c = bestSpot({ ...ctx, fit: (p) => outInCountry(ctx, p, 10) && clear(p, 6) && nearestRoad(p, roads).d < 16, score: (p) => (terrain ? heightAt(terrain, p) + terrain.slope(p[0], p[1]) * 0.1 : 0) - nearestRoad(p, roads).d * 0.01 });
    if (!c) return null;
    const road = nearestRoad(c, roads), toRoad = Math.atan2(road.q[1] - c[1], road.q[0] - c[0]);
    const rx = r.range(3.5, 5), ry = r.range(2.6, 3.4), turn = toRoad + Math.PI / 2;
    const pit = outline(blob(r, c, rx, ry, turn, 14, 0.14));
    // (its face around the back, away from the road: the half of its outline turned from the road, set in a little)
    const back = toRoad + Math.PI;
    const face = pit.filter((p) => { const a = Math.atan2(p[1] - c[1], p[0] - c[0]); const d = Math.abs(((a - back + 3 * Math.PI) % TAU) - Math.PI); return d < 1.25; });
    const k0 = pit.findIndex((p) => face.includes(p));
    // (in order around the outline from where the face starts)
    const ordered = [];
    for (let k = 0; k < pit.length; k++) { const p = pit[(k0 + k) % pit.length]; if (face.includes(p)) ordered.push(p); else if (ordered.length) break; }
    const inset = ordered.map((p) => pt(add(p, mul([c[0] - p[0], c[1] - p[1]], 0.12))));
    const a = inset[0], b = inset[1] ?? inset[0], s = (c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0]);
    const features = [{ id: "quarry", type: "area", class: "yard", surface: "gravel", name: "The Quarry", shape: pit }];
    if (inset.length >= 3) features.push({ id: "quarry-face", type: "wall", class: "cliff", side: s > 0 ? "left" : "right", height: 5 * Math.round(r.range(15, 26) / 5), path: inset });
    // (boulders on its floor, clear of the face)
    for (let k = 0, n = 3 + r.int(3), placed = 0; k < 30 && placed < n; k++) {
      const p = add(c, [r.range(-rx, rx) * 0.6, r.range(-ry, ry) * 0.6]);
      if (!pointInPolygon(p, pit) || distanceToPath(p, inset) < 1.4) continue;
      placed++;
      features.push({ id: `quarry-stone-${placed}`, type: "prop", class: r.chance(0.6) ? "boulder" : "rock", at: pt(p), rot: Math.round(r.range(0, 360)) });
    }
    return { features, keep: [pit] };
  },

  /** A windmill on the country's highest open ground, named for its hill (only where the ground rises). */
  "windmill-hill"(ctx) {
    const { r, clear, terrain } = ctx;
    if (!terrain) return { why: "needs rising ground (Ground other than Flat)" };
    if (ctx.surroundings === "woodland") return { why: "isn't made in woodland" };
    const top = bestSpot({ ...ctx, tries: 400, fit: (p) => outInCountry(ctx, p, 8) && clear(p, 4), score: (p) => heightAt(terrain, p) });
    if (!top || heightAt(terrain, top) < 0.5) return null;
    const got = windmill({ ok: (p, m) => clear(p, m + 1), spot: () => add(top, [r.range(-1.5, 1.5), r.range(-1.5, 1.5)]), r, id: "windmill-hill" });
    if (!got) return null;
    got[0].name = "Windmill Hill";
    return { features: got, keep: [shapeToPolygon(got[0].shape)] };
  },

  /** A small shrine at a fork of the roads out in the country (else beside a road), its door to the road. */
  shrine(ctx) {
    const { r, clear, roads } = ctx;
    // (forks: where one main road comes within a square of another, out in the country)
    const forks = [];
    roads.forEach((a, i) => roads.forEach((b, j) => { if (j <= i) return; for (const p of a.path) if (distanceToPath(p, b.path) < 1 && outInCountry(ctx, p, 6)) forks.push(p); }));
    const fit = (p) => outInCountry(ctx, p, 6) && clear(p, 1.2);
    for (let t = 0; t < 80; t++) {
      // (a fork's angle first, now and then; else anywhere along a road in the country)
      const rd = r.pick(roads), i = 1 + r.int(rd.path.length - 1), k = r.next();
      const on = forks.length && t < 40 ? r.pick(forks) : add(rd.path[i - 1], mul([rd.path[i][0] - rd.path[i - 1][0], rd.path[i][1] - rd.path[i - 1][1]], k));
      const road = nearestRoad(on, roads), n = [-road.u[1], road.u[0]], side = r.chance(0.5) ? 1 : -1;
      const c = add(road.q, mul(n, side * (road.half + 1.4)));
      if (!fit(c) || ![[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]].every((d) => clear(add(c, d), 0.3))) continue;
      const rot = Math.round((Math.atan2(road.u[1], road.u[0]) * 180) / Math.PI), s = 0.5;
      const shrine = { id: "wayside-shrine", type: "building", use: "shrine", name: "Wayside Shrine", shape: { rect: [r1(c[0] - s), r1(c[1] - s), r1(c[0] + s), r1(c[1] + s)] }, rot, roof: r.pick(["slate", "slate-mossy", "tile-red"]), roofStyle: "pyramid", height: 14, chimney: false };
      return { features: [shrine], keep: [shapeToPolygon(shrine.shape, rot).map((p) => add(p, mul([p[0] - c[0], p[1] - c[1]], 1)))] };
    }
    return null;
  },

  /** A ruined tower: a broken round of stone on a rise, rubble about it, away from the roads. */
  "ruined-tower"(ctx) {
    const { r, clear, roads, terrain } = ctx;
    const c = bestSpot({ ...ctx, fit: (p) => outInCountry(ctx, p, 10) && clear(p, 4) && nearestRoad(p, roads).d > 5, score: (p) => heightAt(terrain, p) });
    if (!c) return null;
    const rad = r.range(1.1, 1.4), yard = rad + r.range(1.4, 1.9);
    const features = [
      { id: "ruined-tower-ground", type: "area", class: "yard", surface: "trodden", name: "Ruined Tower", shape: outline(blob(r, c, yard, yard * 0.9, r.range(0, TAU), 12, 0.12)) },
      { id: "ruined-tower", type: "building", ruin: true, tower: true, shape: { circle: [r1(c[0]), r1(c[1]), r1(rad)] }, roof: "slate", roofStyle: "flat", height: 24, chimney: false },
    ];
    for (let k = 0, n = 3 + r.int(4); k < n; k++) {
      const a = r.range(0, TAU), d = rad + r.range(0.4, yard - rad - 0.3);
      features.push({ id: `ruined-tower-stone-${k + 1}`, type: "prop", class: r.chance(0.5) ? "rock" : "boulder", at: pt(add(c, [Math.cos(a) * d, Math.sin(a) * d])), rot: Math.round(r.range(0, 360)) });
    }
    return { features, keep: [shapeToPolygon(features[0].shape)] };
  },

  /** A gallows hill: a gibbet on a rise beside a road out of the place, on a patch of bare ground. */
  gallows(ctx) {
    const { r, clear, roads, terrain } = ctx;
    const c = bestSpot({ ...ctx, fit: (p) => { const d = fromBuilt(ctx, p); return d >= 6 && d <= 24 && clear(p, 2.5) && nearestRoad(p, roads).d < 7; }, score: (p) => heightAt(terrain, p) * 2 - nearestRoad(p, roads).d * 0.02 });
    if (!c) return null;
    const road = nearestRoad(c, roads), rot = Math.round((Math.atan2(road.u[1], road.u[0]) * 180) / Math.PI);
    const ground = outline(blob(r, c, r.range(1.8, 2.3), r.range(1.6, 2), r.range(0, TAU), 11, 0.15));
    return { features: [
      { id: "gallows-hill", type: "area", class: "yard", surface: "trodden", name: "Gallows Hill", shape: ground },
      { id: "gibbet", type: "prop", class: "gibbet", at: pt(c), rot },
    ], keep: [ground] };
  },

  /**
   * A hamlet across a bridge: a handful of houses on the far bank of the river from the place, a lane to it from a road
   * near the river, over a bridge of its own and through it.
   */
  hamlet(ctx) {
    const { r, clear, roads, features, H, W } = ctx;
    const rivers = features.filter((f) => f.type === "water" && Array.isArray(f.path) && f.path.length >= 2 && (f.class === "river" || f.class === "stream"));
    if (!rivers.length) return { why: "needs a river or a stream" };
    const inside = (q, m) => q[0] > m && q[1] > m && q[0] < W - m && q[1] < H - m;
    const place = (ctx.place ?? ctx.built).filter((q) => q?.length >= 3);
    // (across the river from the place: a line from it to the place's nearest part crosses the river an odd number of
    // times)
    const across = (q, rv) => {
      const home = place.reduce((a, b) => (!a || distToPoly(q, b) < distToPoly(q, a) ? b : a), null);
      if (!home) return true;
      const c = home.reduce((s, p) => [s[0] + p[0] / home.length, s[1] + p[1] / home.length], [0, 0]);
      return rv.path.filter((p, i) => i && segHit(q, c, rv.path[i - 1], p)).length % 2 === 1;
    };
    const clearBut = new Map();
    // (the places along the rivers, a square apart, out in the country with a road on one bank not far off)
    const spots = [];
    for (const rv of rivers) {
      const half = Math.max(rv.width ?? 10, rv.endWidth ?? 0) / (ctx.sq ?? 25) / 2;
      for (let i = 1; i < rv.path.length; i++) {
        const a = rv.path[i - 1], b = rv.path[i], l = dist(a, b);
        for (let s = 0; s < l; s += 1) {
          const p = add(a, mul([b[0] - a[0], b[1] - a[1]], s / l)), road = nearestRoad(p, roads);
          if (road.d <= half + 18.5 && road.d >= half + 4 && inside(p, 3) && outInCountry(ctx, p, 6)) spots.push({ rv, half, p, road, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] });
        }
      }
    }
    // (the roads' points a square apart, for a road on the other bank)
    const roadPts = roads.flatMap((rd) => rd.path.flatMap((b, i) => { if (!i) return []; const a = rd.path[i - 1], l = Math.max(1, Math.ceil(dist(a, b))); return Array.from({ length: l }, (_, k) => add(a, mul([b[0] - a[0], b[1] - a[1]], (k + 1) / l))); }));
    for (const spot of r.shuffle(spots).slice(0, 300)) {
      const { rv, half, p, u } = spot, n = [-u[1], u[0]];
      const side0 = Math.sign((spot.road.q[0] - p[0]) * n[0] + (spot.road.q[1] - p[1]) * n[1]) || 1;
      // (the road on its nearest bank first, the hamlet across from it; failing that, a road on the other bank, the
      // hamlet then on this one: by a river running across the place's road, the road on the place's own bank)
      const other = roadPts.filter((q) => Math.sign((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1]) === -side0 && !crossesPath(q, p, rv.path.filter((x) => dist(x, p) > half + 0.5)))
        .reduce((a, q) => { const d = dist(p, q); return d >= half + 4 && d <= half + 18.5 && (!a || d < a.d) ? { d, q } : a; }, null);
      // (its size drawn once for the spot, so a second bank tried takes nothing from the stream)
      const hw = r.range(5, 6.5), hd = r.range(3.5, 4.5);
      for (const [side, road] of [[side0, spot.road], ...(other ? [[-side0, other]] : [])]) {
      const nearBank = add(p, mul(n, side * (half + 1))), farBank = add(p, mul(n, -side * (half + 1)));
      // (its ground: a box across the lane, square to the river, cut off by the map's edge so long as most of it is left;
      // clear of all but its river, and that by a square past its bank, set back a little where the river bends toward it)
      const clearOf = clearBut.get(rv) ?? clearBut.set(rv, countryClear({ features: features.filter((f) => f !== rv), built: ctx.built, W, H, sq: ctx.sq })).get(rv);
      let hc = null, box = null;
      for (const back of [0, 1.5, 3]) {
        const c = add(p, mul(n, -side * (half + 2.5 + hd + back)));
        const whole = [[-hd, -hw], [hd, -hw], [hd, hw], [-hd, hw]].map(([x, y]) => add(c, add(mul(n, x), mul(u, y))));
        const b0 = intersect([whole], [[[1, 1], [W - 1, 1], [W - 1, H - 1], [1, H - 1]]]).sort((x, y) => area(y) - area(x))[0];
        if (!b0 || area(b0) < area(whole) * 0.65 || !inside(c, 3)) continue;
        if (!b0.every((q) => clearOf(q, 0.2)) || !clearOf(c, Math.min(hd, hw) * 0.8) || nearPoly(rv.path, b0, half + 1)) continue;
        hc = c; box = b0; break;
      }
      if (!box || !across(hc, rv)) continue;
      // (the lane: from the road to the bridge, across, and on through the hamlet a little past it, all well inside the
      // map)
      const end = add(hc, mul(n, -side * (hd + 0.5)));
      const lane = [road.q, nearBank, farBank, end].map(pt);
      if (!lane.every((q) => inside(q, 2))) continue;
      // (the lane's way to the river clear, but for the road it leaves; no other water across it, nor any way through the
      // hamlet's ground but its own lane)
      const steps = Math.max(2, Math.ceil(dist(road.q, nearBank) / 1.5));
      const along = Array.from({ length: steps - 1 }, (_, k) => add(road.q, mul([nearBank[0] - road.q[0], nearBank[1] - road.q[1]], (k + 1) / steps)));
      if (!along.every((q) => clear(q, 0.2) || distanceToPath(q, roads.flatMap((x) => x.path)) < 1.5)) continue;
      const waters = features.filter((f) => f.type === "water" && Array.isArray(f.path) && f !== rv);
      if (waters.some((w) => [[road.q, nearBank], [farBank, end]].some(([q0, q1]) => crossesPath(q0, q1, w.path) || distanceToPath(q1, w.path) < 1.5))) continue;
      if (features.some((f) => Array.isArray(f.path) && f.path.length >= 2 && (f.type === "water" || f.type === "road" || f.type === "wall") && f !== rv && pathInto(f.path, box))) continue;
      if ([rv, ...waters].some((f) => nearPoly(f.path, box, Math.max(f.width ?? 10, f.endWidth ?? 0) / (ctx.sq ?? 25) / 2 + 1))) continue;
      const name = `${r.pick(["Ash", "Elm", "Oak", "Thorn", "Mill", "Stone", "Fen", "Holt", "Lark", "Wren", "Alder", "Heath", "Sedge"])}${r.pick(["bridge", "ford", "wick", "cote", "end"])}`;
      return { features: [
        { id: "hamlet-lane", type: "road", class: "lane", width: 15, surface: "dirt", path: lane },
        { id: "hamlet-bridge", type: "crossing", class: "bridge", at: pt(p) },
        { id: "far-hamlet", type: "district", profile: "hamlet", name, shape: box.map(pt) },
      ], keep: [box, ...bands([{ path: lane, half: 1 }])] }; // (its lane kept clear too)
      }
    }
    // Failing those, a few houses along a road just past its bridge, on the far bank from the place (a village or town
    // built on one bank, its road running on across)
    const clearOfAll = countryClear({ features: features.filter((f) => f.type !== "road" && !rivers.includes(f)), built: ctx.built, W, H, sq: ctx.sq });
    for (const rv of rivers) {
      const half = Math.max(rv.width ?? 10, rv.endWidth ?? 0) / (ctx.sq ?? 25) / 2;
      for (const rd of roads) for (let i = 1; i < rd.path.length; i++) for (let j = 1; j < rv.path.length; j++) {
        const a = rd.path[i - 1], b = rd.path[i], x = meet(a, b, rv.path[j - 1], rv.path[j]);
        if (!x) continue;
        const l = dist(a, b) || 1, t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-t[1], t[0]];
        for (const dir of [1, -1]) {
          const hw = r.range(5, 6.5), hd = r.range(3.5, 4.5), c = add(x, mul(t, dir * (half + 2.5 + hw)));
          const whole = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => add(c, add(mul(t, u), mul(n, v))));
          const box = intersect([whole], [[[1, 1], [W - 1, 1], [W - 1, H - 1], [1, H - 1]]]).sort((p, q) => area(q) - area(p))[0];
          if (!box || area(box) < area(whole) * 0.65 || !inside(c, 3) || !across(c, rv)) continue;
          if (!box.every((q) => clearOfAll(q, 0.2)) || nearPoly(rv.path, box, half + 1)) continue;
          if (rivers.some((w) => w !== rv && nearPoly(w.path, box, Math.max(w.width ?? 10, w.endWidth ?? 0) / (ctx.sq ?? 25) / 2 + 1))) continue;
          if (features.some((f) => Array.isArray(f.path) && f.path.length >= 2 && f.type !== "water" && f.path !== rd.path && pathInto(f.path, box)) || roads.some((o) => o !== rd && pathInto(o.path, box))) continue;
          const name = `${r.pick(["Ash", "Elm", "Oak", "Thorn", "Mill", "Stone", "Fen", "Holt", "Lark", "Wren", "Alder", "Heath", "Sedge"])}${r.pick(["bridge", "ford", "wick", "cote", "end"])}`;
          return { features: [{ id: "far-hamlet", type: "district", profile: "hamlet", name, shape: box.map(pt) }], keep: [box] };
        }
      }
    }
    return null;
  },
};

/**
 * An avenue: trees in pairs along a road for a stretch out from the place (a lord's or a city's approach). path: the
 * road, from the place out; half: its half width; from: how far along it starts (squares); len: how long; clear(p, m);
 * r: a stream; id. Returns tree props.
 */
export function avenue({ path, half, from, len, clear, r, id = "avenue" }) {
  const out = [];
  const step = r.range(1.5, 1.9), off = half + r.range(0.9, 1.2), species = r.pick(["oak", "lime", "elm", "beech"]);
  let run = 0, n = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], l = dist(a, b);
    if (!l) continue;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], nn = [-u[1], u[0]];
    for (let s = (Math.ceil(run / step) * step) - run; s < l; s += step) {
      const at = run + s;
      if (at < from) continue;
      if (at > from + len) return out;
      const p = add(a, mul(u, s));
      for (const side of [-1, 1]) {
        const q = add(p, mul(nn, side * off));
        if (!clear(q, 0.6)) continue;
        out.push({ id: `${id}-${++n}`, type: "prop", class: "tree", species, at: pt(q), size: Math.round(r.range(24, 32)) });
      }
    }
    run += l;
  }
  return out;
}

/** Where segment a-b crosses segment c-d, or null. */
function meet(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + r[0] * t, a[1] + r[1] * t] : null;
}
