// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { add, biggest, densify, dirOf, distToPath, distToRing, inside, mul, openRun, outline, pt, tidyRing, widestOf } from "../quick-city.mjs";
import { polygonCrossesItself } from "../geom.mjs";
import { area, centroid, difference, signedArea } from "../lots/poly.mjs";
import { costForArea, growthField, outlineAt, reachInto, simplifyRing } from "../growth.mjs";
import { STEEP } from "../terrain.mjs";
import { makeNoise } from "../noise.mjs";
import { rng } from "../rng.mjs";
import { gateRoads } from "./cliffAndGates.mjs";

/** How much more ground than a round city of its size a headland city grows over at most. */
export const HEADLAND_MOST = 1.05;

/**
 * The city grown over its land. Where it was founded, by its land: a headland's tip, under or atop its cliff, in its
 * river's bend, on its river's island, in the fork where its rivers meet, on its shore, or on the highest ground near
 * the middle. The ground it spread over from there, up to the area its people need: cheaply over flat dry ground and
 * along its water, dearly up slopes, across its river or near the map's edge, never into the sea or past its cliff.
 * Its wall around that ground, out over the water where the ground meets it, and its main roads out through it. Sets
 * ctx.site, ribbonAngles (the ways it grew out along its roads), costGrid (the ground's cost, without them, for its
 * roads' ways in), strong (whether the citadel holds the site), C (its middle), wallPoly, radiusAt (the wall's reach
 * from C by direction), growth (its earlier stages, for rings.mjs) and, through gateRoads, roads, fromMiddle,
 * straightOf and straighten.
 */
export function cityGrowth(ctx) {
  const { W, H, R, S, shape, terrain, choices } = ctx;
  const C0 = ctx.C, ring0 = ctx.wallPoly;
  const cell = Math.max(1, Math.ceil(Math.max(W, H) / 250)), nx = Math.ceil(W / cell) + 1, ny = Math.ceil(H / cell) + 1, n = nx * ny;
  const P = (k) => [Math.min(W, (k % nx) * cell), Math.min(H, Math.floor(k / nx) * cell)];
  const idx = (p) => Math.max(0, Math.min(ny - 1, Math.round(p[1] / cell))) * nx + Math.max(0, Math.min(nx - 1, Math.round(p[0] / cell)));

  // The land on a grid: 0 dry ground, 1 still water or past the cliff (never crossed, though the wall may stand
  // there), 2 a river (crossed at a cost); and how far each point is from water and from the map's edge
  const still = [ctx.sea, ctx.lake].filter(Boolean), keep = ctx.cliffKeep;
  const rivers = ctx.rivers.map((rv) => ({ path: rv.path, half: widestOf(rv) / 25 / 2 + 1.2 }));
  const kind = new Uint8Array(n), edge = new Float64Array(n), wetMark = new Uint8Array(n);
  for (const rv of rivers) {
    const d = nearPaths([rv.path], rv.half, { nx, ny, cell, W, H });
    for (let k = 0; k < n; k++) if (d[k] < rv.half) wetMark[k] = 1;
  }
  // (whatever else is kept off as water, each polygon tested only over the grid points in its box: a river's flared
  // mouth, the sea's edge)
  const bandsDone = new Set(ctx.riverBands ?? []);
  for (const q of ctx.wet) {
    if (bandsDone.has(q)) continue; // (the rivers' own bands, marked above)
    const xs = q.map((v) => v[0]), ys = q.map((v) => v[1]);
    const i0 = Math.max(0, Math.floor(Math.min(...xs) / cell)), i1 = Math.min(nx - 1, Math.ceil(Math.max(...xs) / cell));
    const j0 = Math.max(0, Math.floor(Math.min(...ys) / cell)), j1 = Math.min(ny - 1, Math.ceil(Math.max(...ys) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; if (!wetMark[k] && inside(P(k), q)) wetMark[k] = 1; }
  }
  for (let k = 0; k < n; k++) {
    const p = P(k);
    edge[k] = Math.min(p[0], p[1], W - p[0], H - p[1]);
    if (still.some((q) => inside(p, q)) || (ctx.beyond && (inside(p, ctx.beyond) || distToPath(p, keep.path) < keep.half + 0.5))) kind[k] = 1;
    else if (wetMark[k]) kind[k] = 2;
  }
  const wetAt = (k) => kind[k] === 2 || (kind[k] === 1 && !(ctx.beyond && inside(P(k), ctx.beyond)));
  const dWet = chamfer(nx, ny, cell, wetAt);
  const anyWater = still.length > 0 || rivers.length > 0;
  // (a city along a shore lies along its sea or lake, not up the river that meets it)
  const dShore = still.length ? chamfer(nx, ny, cell, (k) => kind[k] === 1 && !(ctx.beyond && inside(P(k), ctx.beyond))) : dWet;

  // (crossing a river costs half the city's reach in all, or as much as all of it, so the far bank fills later)
  const bridge = rivers.length ? 1 + (R * rng(ctx.seed, "quick", "city-bridge").range(0.5, 1)) / (2 * rivers[0].half) : 1;
  // (kept off the map's edge, room left for its roads out and its country: more for a bigger city)
  const edgeOff = Math.max(8, 0.2 * R), edgeNear = Math.max(22, 0.55 * R);
  // (where it was founded, first: its roads out run from there, and it grew out along them)
  const site0 = siteOf(ctx, { kind, dWet, edge, P, idx, n, C0 });
  const ribbons = ribbonAngles(ctx, site0);
  ctx.ribbonAngles = ribbons;
  const base = new Float64Array(n), ground = new Float64Array(n).fill(Infinity), patches = makeNoise(ctx.seed, "city-growth", { scale: 0.6 * R, octaves: 2, mixed: true });
  for (let k = 0; k < n; k++) {
    if (kind[k] === 1 || edge[k] < edgeOff) { base[k] = Infinity; continue; }
    const p = P(k);
    let c = kind[k] === 2 ? bridge : 1 + (terrain ? Math.min(3, terrain.slope(p[0], p[1]) / STEEP) * 0.8 : 0);
    // (some ground better than other, in broad patches, so it doesn't spread in a circle even on the flat)
    c *= Math.exp(0.55 * patches(p[0], p[1]));
    // (drawn along its water: a little everywhere, a great deal for a city along its shore or river)
    if (anyWater) c *= 1 + 0.25 * Math.min(1, dWet[k] / (0.8 * R));
    if (shape === "shore" && anyWater) c *= Math.min(12, 1 + 2.5 * (dShore[k] / ctx.shortR) ** 2);
    if (edge[k] < edgeNear) c *= 1 + 3 * ((edgeNear - edge[k]) / (edgeNear - edgeOff)) ** 2;
    // (cheaper along the roads it grew out on: houses strung along them past the rest, so its outline reaches out in
    // lobes rather than closing round; its main roads find their own way in over the ground without it)
    ground[k] = c;
    base[k] = c * ribbonAt(p, site0, ribbons, R);
  }
  ctx.costGrid = { base: ground, nx, ny, cell, W, H };

  // (strong ground: a headland's tip, a cliff found room for, a hill's crown, a river's bend; the citadel holds it)
  ctx.strong = ["headland", "hill", "bend"].includes(shape) || (shape === "cliff" && !!ctx.cliff);
  // Where it was founded
  const site = site0;
  ctx.site = pt(site);

  // The area its people need: the land its wall was laid out to hold (a headland's tip and a city under a cliff
  // leaving room behind them). A headland's wall is laid out over the whole headland, more ground than a city of its
  // people holds anywhere else, so its city grows over no more than a round city of its size would (a circle of its
  // radius and a little), leaving the neck behind it for its country
  const landWas = Math.abs(difference([ring0], ctx.wet).reduce((s, q) => s + signedArea(q), 0));
  const want = Math.max(R * R, ctx.headland ? Math.min(landWas * 0.85, Math.PI * R * R * HEADLAND_MOST) : landWas * (ctx.beyond ? 0.9 : 1));

  // The city as it grew from its site
  const g = growthField({ W, H, cell, site, step: (x, y) => base[idx([x, y])] });
  const level = costForArea(g, want, (k) => kind[k] === 0).cost, grown = outlineAt(g, level);
  // (no room to grow: as it was laid out, stopping at its cliff)
  const asLaidOut = () => { ctx.site = pt(C0); if (ctx.beyond) ctx.wallPoly = outline(biggest(difference([ring0], [ctx.beyond])) ?? ring0); gateRoads(ctx); };
  if (!grown || area(grown) < want * 0.3) return asLaidOut();
  const dry = (k) => kind[k] === 0, levelFor = (share) => costForArea(g, want * share, dry).cost;
  // Its middle: the old core's, the first eighth or so of the ground it grew over (its market grew there), clear of the
  // water by its square's reach, and on its island when it has one
  // (on strong ground, a headland's tip, a cliff, a hill's crown or a river's bend, the citadel holds the site itself
  // and the market stands a little way in from it)
  const core = outlineAt(g, levelFor(0.12)), mid = centroid(grown);
  let C = core ? centroid(core) : mid;
  if (ctx.strong) {
    // (toward the middle of what it grew over, or of the map when that's where it was founded)
    const to = Math.hypot(mid[0] - site[0], mid[1] - site[1]) > 2 ? mid : [W / 2, H / 2];
    const d = Math.hypot(to[0] - site[0], to[1] - site[1]), by = Math.min(0.45 * R, Math.max(0.3 * R, 0.5 * d));
    if (d > 1) C = [site[0] + ((to[0] - site[0]) / d) * by, site[1] + ((to[1] - site[1]) / d) * by];
  }
  const clearBy = S.square * 1.6 + 1.5;
  if (ctx.island && ctx.form === "island" && !ctx.strong) { const c = centroid(ctx.island); if (inside(c, ctx.island) && dWet[idx(c)] >= clearBy) C = c; }
  // (on strong ground kept a little way in from the site, the citadel's ground)
  const offSite = (k) => !ctx.strong || Math.hypot(P(k)[0] - site[0], P(k)[1] - site[1]) >= 0.3 * R;
  if (kind[idx(C)] !== 0 || dWet[idx(C)] < clearBy || !inside(C, grown) || Math.hypot(C[0] - site[0], C[1] - site[1]) < (ctx.strong ? 0.3 * R - 1 : 0)) C = nearest(n, P, C, (k) => kind[k] === 0 && dWet[k] >= clearBy && edge[k] >= 14 && offSite(k) && inside(P(k), grown)) ?? C;
  C = pt(C);
  // A stage of its growth as a wall would stand around it: the grown ground let out over the water and past the cliff
  // where it meets them (not near the map's edge) and across its river where the river leaves it rather than up the
  // channel; straight between corners, about as many as asked or a few more, never crossing itself; stopping at a
  // cliff's cut line; wound as a wall laid out by angle is, so what's grown from it grows out. Null when it can't be.
  const reach = Math.max(4, ...rivers.map((rv) => rv.half + 1));
  const reached = reachInto(g, (k) => kind[k] !== 0 && edge[k] >= edgeOff, reach);
  const ringAt = (lvl, corners) => {
    const line = outlineAt(reached, lvl);
    if (!line) return null;
    const at = (tol) => {
      let w = simplifyRing(line, tol);
      if (ctx.beyond) w = biggest(difference([w], [ctx.beyond])) ?? w;
      w = outline(signedArea(w) < 0 ? [...w].reverse() : w);
      return polygonCrossesItself(w) ? tidyRing(w) : w;
    };
    let tol = 1;
    while (simplifyRing(line, tol).length > corners * 1.4 && tol < 4) tol *= 1.2;
    let w = at(tol);
    while (polygonCrossesItself(w) && tol > 0.4) { tol /= 1.25; w = at(tol); }
    return w.length >= 3 && !polygonCrossesItself(w) ? w : null;
  };
  // Its wall around the last stage, as many corners as a wall laid out around a city of its size has
  const wall = ringAt(level, (choices.size === "metropolis" ? 24 : 16) + (shape === "shore" ? 7 : 0));
  if (!wall || !inside(C, wall)) return asLaidOut();
  // (a cliff's city reaching it, its wall open along it)
  if (ctx.cutLine && !openRun(wall, ctx.cutLine)) return asLaidOut();
  ctx.C = C; ctx.wallPoly = wall;
  ctx.radiusAt = reachFrom(C, wall, R);
  // (its earlier stages, for its inner rings and old walls, rings.mjs: share, the part of its ground they held)
  ctx.growth = { stage: (share, corners = 12) => ringAt(levelFor(share), corners) };
  // Its main roads, out from its middle through gates in that wall
  gateRoads(ctx);
}

/**
 * The hill a city on a hill stands on (terrain.mjs hillOf's { x, y, r, h }): its crown near the middle of the map as far
 * from the water as it can be, reaching about as far as the city's own reach, 70 to 110 feet high by the seed.
 */
export function hillAt(ctx) {
  const { C, R, W, H, wet } = ctx, r = rng(ctx.seed, "quick", "city-hill");
  const away = (p) => Math.min(R, ...wet.map((q) => (inside(p, q) ? -1 : distToRing(p, q))));
  let best = C, bv = -Infinity;
  for (let dx = -0.3 * R; dx <= 0.3 * R; dx += 2) for (let dy = -0.3 * R; dy <= 0.3 * R; dy += 2) {
    const p = [C[0] + dx, C[1] + dy];
    if (Math.hypot(dx, dy) > 0.3 * R || p[0] < 0.3 * W || p[0] > 0.7 * W || p[1] < 0.3 * H || p[1] > 0.7 * H) continue;
    const v = away(p) - 0.5 * Math.hypot(dx, dy);
    if (v > bv) { bv = v; best = p; }
  }
  return { x: Math.round(best[0] * 10) / 10, y: Math.round(best[1] * 10) / 10, r: Math.round(R * r.range(0.85, 1.05)), h: Math.round(r.range(70, 110)) };
}

/** How far each point of the grid is from the nearest of some paths, out to reach (Infinity past it). */
function nearPaths(paths, reach, { nx, ny, cell, W, H }) {
  const d = new Float64Array(nx * ny).fill(Infinity);
  for (const path of paths) for (let s = 1; s < path.length; s++) {
    const a = path[s - 1], b = path[s], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach) / cell)), i1 = Math.min(nx - 1, Math.ceil((Math.max(a[0], b[0]) + reach) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach) / cell)), j1 = Math.min(ny - 1, Math.ceil((Math.max(a[1], b[1]) + reach) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = Math.min(W, i * cell), y = Math.min(H, j * cell);
      const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
      const e = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y), k = j * nx + i;
      if (e < d[k]) d[k] = e;
    }
  }
  return d;
}

/** How far each point of the grid is from the nearest point wet(k) says is water (two passes, 1 and the root of 2). */
function chamfer(nx, ny, cell, wet) {
  const d = new Float64Array(nx * ny), D = Math.SQRT2 * cell;
  for (let k = 0; k < d.length; k++) d[k] = wet(k) ? 0 : Infinity;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (i > 0) d[k] = Math.min(d[k], d[k - 1] + cell);
    if (j > 0) { d[k] = Math.min(d[k], d[k - nx] + cell); if (i > 0) d[k] = Math.min(d[k], d[k - nx - 1] + D); if (i < nx - 1) d[k] = Math.min(d[k], d[k - nx + 1] + D); }
  }
  for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i;
    if (i < nx - 1) d[k] = Math.min(d[k], d[k + 1] + cell);
    if (j < ny - 1) { d[k] = Math.min(d[k], d[k + nx] + cell); if (i < nx - 1) d[k] = Math.min(d[k], d[k + nx + 1] + D); if (i > 0) d[k] = Math.min(d[k], d[k + nx - 1] + D); }
  }
  return d;
}

/** The grid point nearest p that ok(k) holds for, or null. */
function nearest(n, P, p, ok) {
  let best = null, bd = Infinity;
  for (let k = 0; k < n; k++) {
    const q = P(k), d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
    if (d < bd && ok(k)) { bd = d; best = q; }
  }
  return best;
}

/** A ring's reach from C by direction: where a ray from C first leaves it (fallback if it never does). */
function reachFrom(C, ring, fallback) {
  return (a) => {
    const d = dirOf(a);
    let best = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length], ex = q[0] - p[0], ey = q[1] - p[1];
      const den = d[0] * ey - d[1] * ex;
      if (Math.abs(den) < 1e-12) continue;
      const qx = p[0] - C[0], qy = p[1] - C[1], t = (qx * ey - qy * ex) / den, u = (qx * d[1] - qy * d[0]) / den;
      if (t > 1e-6 && u >= 0 && u <= 1 && t < best) best = t;
    }
    return Number.isFinite(best) ? best : fallback;
  };
}

/**
 * Where the city was founded: a headland's tip; under or atop its cliff, nearest the middle; on its river's island;
 * in the fork where its rivers meet; inside its river's sharpest bend near the middle (or at a ford there); where its
 * river reaches the sea; on its shore nearest the middle; or the highest ground near the middle.
 */
function siteOf(ctx, { kind, dWet, edge, P, idx, n, C0 }) {
  const { R, water } = ctx;
  const ok = (k, wet = 2.5) => kind[k] === 0 && dWet[k] >= wet && edge[k] >= 14;
  const near = (p, wet = 2.5) => nearest(n, P, p, (k) => ok(k, wet)) ?? C0;
  // (a hill's crown)
  if (ctx.hill) return near([ctx.hill.x, ctx.hill.y]);
  if (ctx.headland) {
    const toSea = [-ctx.landEdge[0], -ctx.landEdge[1]], room = Math.max(3, 0.1 * R);
    let best = null, bv = -Infinity;
    for (let k = 0; k < n; k++) {
      if (!ok(k, room)) continue;
      const p = P(k), v = p[0] * toSea[0] + p[1] * toSea[1];
      if (v > bv) { bv = v; best = p; }
    }
    return best ?? near(C0);
  }
  if (ctx.cutLine) {
    const line = densify(ctx.cutLine, 1), q = line.reduce((a, p) => (Math.hypot(p[0] - C0[0], p[1] - C0[1]) < Math.hypot(a[0] - C0[0], a[1] - C0[1]) ? p : a));
    return near(add(q, mul(ctx.cliffAway, -3)));
  }
  if (ctx.form === "island" && ctx.island) {
    const c = centroid(ctx.island);
    if (inside(c, ctx.island) && ok(idx(c), 1.5)) return c;
  }
  if (ctx.form === "meeting" && ctx.rivers.length > 1) {
    // (in the fork between the joining river and the main one above the meeting)
    const [main, trib] = ctx.rivers, E = trib.path.at(-1);
    const up = (path) => { const d = densify(path, 0.5); let s = 0; for (let i = d.length - 2; i >= 0; i--) { s += Math.hypot(d[i + 1][0] - d[i][0], d[i + 1][1] - d[i][1]); if (s >= 8) return d[i]; } return d[0]; };
    const md = densify(main.path, 0.5), j = md.reduce((b, p, i) => (Math.hypot(p[0] - E[0], p[1] - E[1]) < Math.hypot(md[b][0] - E[0], md[b][1] - E[1]) ? i : b), 0);
    const a = up(trib.path), b = up(md.slice(0, j + 1));
    const ua = norm([a[0] - E[0], a[1] - E[1]]), ub = norm([b[0] - E[0], b[1] - E[1]]), bis = norm(add(ua, ub));
    const half = Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1]))) / 2;
    const d = Math.min(0.5 * R, (widestOf(main) / 25 / 2 + 5) / Math.max(0.2, Math.sin(half)));
    const s = add(E, mul(bis, d));
    return ok(idx(s)) ? s : near(s);
  }
  if (ctx.form === "loop") return near(C0);
  if (water === "estuary" && ctx.river && ctx.shape !== "bend") return near(ctx.river.path.at(-1));
  if ((ctx.sea || ctx.lake) && ctx.shape !== "bend") return nearest(n, P, C0, (k) => ok(k) && dWet[k] <= 4.5) ?? near(C0);
  if (ctx.river) {
    // (inside its sharpest bend near the middle; on gentle water, at a ford nearest the middle)
    const d = densify(ctx.river.path, 1), half = widestOf(ctx.river) / 25 / 2;
    let best = -1, turn = 0;
    for (let i = 6; i < d.length - 6; i++) {
      if (Math.hypot(d[i][0] - C0[0], d[i][1] - C0[1]) > 0.8 * R) continue;
      const u = norm([d[i][0] - d[i - 6][0], d[i][1] - d[i - 6][1]]), v = norm([d[i + 6][0] - d[i][0], d[i + 6][1] - d[i][1]]);
      const t = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
      if (Math.abs(t) > Math.abs(turn)) { turn = t; best = i; }
    }
    if (best >= 0 && Math.abs(turn) > 0.25) {
      const u = norm([d[best + 1][0] - d[best - 1][0], d[best + 1][1] - d[best - 1][1]]), inner = turn > 0 ? [-u[1], u[0]] : [u[1], -u[0]];
      const s = add(d[best], mul(inner, half + 4.5));
      return ok(idx(s)) ? s : near(s);
    }
    return nearest(n, P, C0, (k) => ok(k) && dWet[k] <= 4.5) ?? near(C0);
  }
  // (open ground: the highest near the middle)
  const T = ctx.terrain;
  if (!T) return near(C0);
  let best = null, bv = -Infinity;
  for (let k = 0; k < n; k++) {
    const p = P(k), dist = Math.hypot(p[0] - C0[0], p[1] - C0[1]);
    if (dist > 0.35 * R || !ok(k)) continue;
    const v = T.at(p[0], p[1]) / (T.rise || 1) - 0.6 * (dist / (0.35 * R));
    if (v > bv) { bv = v; best = p; }
  }
  return best ?? near(C0);
}

const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

/** How much cheaper growth is along a road out: at most this share off its cost, on the road's line. */
export const RIBBON = 0.22;

/**
 * The ways its main roads run out from where it was founded, before it grew (radians): the region's roads first,
 * then the seed's, spread around its land side as its gates will be (not out to sea nor past a cliff), one stream of
 * their own; none on a headland. gateRoads takes them first, each toward where it meets the wall, so its roads leave
 * by the lobes it grew along them.
 */
export function ribbonAngles(ctx, site) {
  const { S, choices } = ctx;
  // (a headland city grows back from its tip across the land to its shores, not up its neck road)
  if (!S?.gates || ctx.headland) return [];
  const count = S.gates[choices.roads] ?? S.gates.through;
  const r = rng(ctx.seed, "quick", "city-ribbons");
  const apartBy = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  // (not out to sea, nor past a cliff, where it can't grow and no gate is laid)
  const blocked = (a) => (ctx.sea || ctx.lake ? apartBy(a, ctx.seaward) < 1.15 : false) || (!!ctx.beyond && [0.5, 0.7, 0.9].some((f) => inside([site[0] + Math.cos(a) * f * ctx.R, site[1] + Math.sin(a) * f * ctx.R], ctx.beyond)));
  const out = [];
  const wanted = (ctx.dirs?.roads ?? []).map((d) => (d * Math.PI) / 180);
  for (const a of wanted) if (out.length < count && !blocked(a) && !out.some((b) => apartBy(a, b) < (2 * Math.PI / count) * 0.6)) out.push(a);
  for (let t = 0; t < 200 && out.length < count; t++) {
    const a = r.next() * 2 * Math.PI;
    if (blocked(a) || out.some((b) => apartBy(a, b) < (2 * Math.PI / count) * 0.6)) continue;
    out.push(a);
  }
  return out;
}

/** The growth cost's factor at p for roads out from site along angles: least on a road's line, past its first stretch. */
export function ribbonAt(p, site, angles, R) {
  let f = 1;
  const w = 0.13 * R;
  for (const a of angles) {
    const ux = Math.cos(a), uy = Math.sin(a), dx = p[0] - site[0], dy = p[1] - site[1];
    const t = dx * ux + dy * uy;
    if (t < 0.15 * R) continue;
    const d = Math.abs(dx * uy - dy * ux);
    f = Math.min(f, 1 - RIBBON * Math.exp(-((d / w) ** 2)) * Math.min(1, (t - 0.15 * R) / (0.2 * R)));
  }
  return f;
}
