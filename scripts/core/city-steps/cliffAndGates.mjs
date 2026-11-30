// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { TAU, add, apart, biggest, crossings, densify, dirOf, distToPath, easeOverGround, inside, mul, onMapRuns, pathsCross, pt, segCross, simplify, wander, widestOf } from "../quick-city.mjs";
import { area, bands, difference } from "../lots/poly.mjs";
import { cliffOf, cliffWidth, offsetLine } from "../cliffs.mjs";
import { growthField } from "../growth.mjs";

/** A path's length in squares. */
const lengthOf = (path) => path.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - path[i][0], q[1] - path[i][1]), 0);

/**
 * A cliff across the map behind where the city will stand, clear of the water: the city grows up to it (cityGrowth.mjs),
 * its wall ends at it and nothing is built on it. Sets ctx.cliff, cutLine (where the city stops), cliffAway (the way
 * from the city across it), beyond (the ground past the cut line, a polygon) and cliffKeep (its band); and inWater.
 */
export function placeCliff(ctx) {
  const { C, H, R, W, radiusAt, shape, sp, wet } = ctx;
  ctx.cliff = null; ctx.cutLine = null; ctx.cliffAway = null; ctx.beyond = null; ctx.cliffKeep = null;
  if (shape === "cliff") {
    let sides = [sp.next() * TAU];
    if (ctx.sea || ctx.lake) sides = [ctx.seaward + Math.PI];
    else if (ctx.river) {
      // (on the other side of the middle from the river)
      const n = dirOf(ctx.riverAngle + Math.PI / 2), near = densify(ctx.river.path, 1).filter((p) => Math.hypot(p[0] - C[0], p[1] - C[1]) < R * 1.2);
      const lean = near.reduce((s, p) => s + (p[0] - C[0]) * n[0] + (p[1] - C[1]) * n[1], 0);
      sides = lean > 0 ? [ctx.riverAngle - Math.PI / 2, ctx.riverAngle + Math.PI / 2] : [ctx.riverAngle + Math.PI / 2, ctx.riverAngle - Math.PI / 2];
    }
    const foot = sp.chance(0.55), height = 5 * Math.round(sp.range(40, 70) / 5), rock = sp.chance(0.6) ? "earthy" : "slate";
    found: for (const B of sides) for (const dc of [0.55, 0.62, 0.7, 0.8]) {
      const U = dirOf(B), V = [-U[1], U[0]], mid = add(C, mul(U, radiusAt(B) * dc)), span = Math.hypot(W, H), line = [];
      let off = 0;
      for (let s = -span; s <= span; s += 5) { off = Math.max(-2.5, Math.min(2.5, off + sp.range(-1.2, 1.2))); line.push(add(add(mid, mul(V, s)), mul(U, off))); }
      const run = onMapRuns(line, W, H).sort((a, b) => lengthOf(b) - lengthOf(a))[0]; // (the longest run on the map)
      if (!run) continue;
      const pts = densify(run, 1);
      if (ctx.rivers.some((rv) => pathsCross(run, rv.path) || pts.some((p) => distToPath(p, rv.path) < widestOf(rv) / 25 / 2 + 3))) continue;
      if ([ctx.sea, ctx.lake].some((q) => q && pts.some((p) => inside(p, q)))) continue;
      // (its line runs with the middle on its right: the city at its foot is on its low side, on top on its high side)
      ctx.cliff = { id: "cliff", type: "wall", class: "cliff", side: foot ? "right" : "left", height, rock, path: simplify(run, 0.15).map(pt) };
      // The city stops at its toe (at its foot) or just back from its top edge, with room for the tower at the wall's end
      ctx.cutLine = offsetLine(run, -((foot ? cliffWidth(height, 25) : 0) + 1.4));
      const beyond = [...ctx.cutLine, ...[...ctx.cutLine].reverse().map((p) => add(p, mul(U, span)))];
      // (well back from the middle the city was laid out around, so the most of it stays this side)
      const kept = biggest(difference([ctx.wallPoly], [beyond]));
      if (!kept || area(kept) < area(ctx.wallPoly) * 0.5) { ctx.cliff = null; ctx.cutLine = null; continue; }
      ctx.cliffAway = U; ctx.beyond = beyond;
      ctx.cliffKeep = cliffOf(ctx.cliff, 25, [W, H]).keep;
      wet.push(...bands([{ path: ctx.cliffKeep.path, half: ctx.cliffKeep.half + 0.5 }]));
      break found;
    }
  }
  ctx.inWater = (p) => wet.some((q) => inside(p, q));
}

/**
 * The main roads: gates spread around the land side of where the wall will be (ctx.radiusAt from the city's middle),
 * each road running from the middle out past it, then wandering to the map's edge
 */
export function gateRoads(ctx) {
  const { C, H, S, W, choices, headland, r, radiusAt } = ctx, cliffKeep = ctx.cliffKeep;

  // Each main road runs from the center out to the wall, then wanders
  // to the map's edge, kept only when it stays out of the sea and lake and crosses the river at 40 degrees or more
  // (a headland's wall crosses only its neck, with one gate)
  const gateCount = headland ? 1 : S.gates[choices.roads] ?? S.gates.through;
  const blocked = (a) => (headland ? apart(a, ctx.seaward + Math.PI) > 0.6 : ctx.sea || ctx.lake ? apart(a, ctx.seaward) < 1.15 : false);
  const roadAt = (a) => {
    const U = dirOf(a), V = [-U[1], U[0]];
    const wallAt = radiusAt(a);
    const inner = [C];
    for (const f of [0.33, 0.66]) inner.push(add(add(C, mul(U, wallAt * f)), mul(V, r.range(-0.8, 0.8))));
    const gate = add(C, mul(U, wallAt * 1.06));
    inner.push(gate);
    // (eased around the ground's rises on its way out)
    const outer = easeOverGround(wander(r, gate, dirOf(a + r.range(-0.1, 0.1)), W, H, { step: r.range(7, 10), amp: r.range(1, 2) }), ctx.terrain, W, H);
    return [...inner, ...outer.slice(1)].map(pt);
  };
  // (and never runs along a river within its banks for longer than crossing it takes)
  const crossesWell = (path) => {
    for (const rv of ctx.rivers) {
      for (let i = 1; i < path.length; i++) for (let j = 1; j < rv.path.length; j++) {
        if (!segCross(path[i - 1], path[i], rv.path[j - 1], rv.path[j])) continue;
        const a = Math.atan2(path[i][1] - path[i - 1][1], path[i][0] - path[i - 1][0]), b = Math.atan2(rv.path[j][1] - rv.path[j - 1][1], rv.path[j][0] - rv.path[j - 1][0]);
        const d = Math.min(apart(a, b), apart(a, b + Math.PI));
        if (d < (40 * Math.PI) / 180) return false;
      }
      const half = widestOf(rv) / 25 / 2 + 1, most = (2 * half) / Math.sin((40 * Math.PI) / 180) + 1;
      let run = 0;
      for (const p of densify(path, 0.5)) { run = distToPath(p, rv.path) < half ? run + 0.5 : 0; if (run > most) return false; }
    }
    // (and crosses two rivers well apart, so each gets a bridge of its own)
    const hits = ctx.rivers.flatMap((rv) => crossings(path, rv.path));
    if (hits.some((p, i) => hits.some((q, j) => j > i && Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.3 && Math.hypot(p[0] - q[0], p[1] - q[1]) < 6))) return false;
    return true;
  };
  // (and leaves through the wall once, not along it nor by a corner: crossing it at 35 degrees or more, never running
  // beside it for longer than such a crossing takes)
  const ring = [...ctx.wallPoly, ctx.wallPoly[0]], steep = (35 * Math.PI) / 180;
  // (the wall's sharper corners, turning 25 degrees or more)
  const sharp = ctx.wallPoly.filter((q, i, w) => { const p = w[(i + w.length - 1) % w.length], n = w[(i + 1) % w.length]; return apart(Math.atan2(q[1] - p[1], q[0] - p[0]), Math.atan2(n[1] - q[1], n[0] - q[0])) >= (25 * Math.PI) / 180; });
  const throughTheWall = (path) => {
    let run = 0, hits = 0;
    for (const p of densify(path, 0.5)) { run = distToPath(p, ring) < 1.5 ? run + 0.5 : 0; if (run > 3 / Math.sin(steep) + 0.5) return false; }
    for (let i = 1; i < path.length; i++) for (let j = 1; j < ring.length; j++) {
      if (!segCross(path[i - 1], path[i], ring[j - 1], ring[j])) continue;
      hits++;
      // (clear of the wall's sharper corners, where a road drawn smoothly would cut across the corner and out again)
      const at = segCross(path[i - 1], path[i], ring[j - 1], ring[j]);
      if (sharp.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < 3)) return false;
      const a = Math.atan2(path[i][1] - path[i - 1][1], path[i][0] - path[i - 1][0]), b = Math.atan2(ring[j][1] - ring[j - 1][1], ring[j][0] - ring[j - 1][0]);
      if (Math.min(apart(a, b), apart(a, b + Math.PI)) < steep) return false;
    }
    if (hits !== 1) return false;
    // (nor coming near it again away from where it crosses: drawn smoothly there it could touch the wall)
    const x = crossings(path, ring)[0];
    return !densify(path, 0.5).some((p) => Math.hypot(p[0] - x[0], p[1] - x[1]) > 3.5 && distToPath(p, ring) < 1.5);
  };
  const roads = []; ctx.roads = roads;
  const site = ctx.site ?? C, R = ctx.R;
  const lobes = (ctx.ribbonAngles ?? []).map((a) => {
    const U = dirOf(a);
    for (let t = 0.15 * R; t <= 3 * R; t += 0.5) { const p = add(site, mul(U, t)); if (!inside(p, ctx.wallPoly)) return Math.atan2(p[1] - C[1], p[0] - C[0]); }
    return a;
  });
  for (const share of ctx.cliff ? [0.6, 0.5, 0.4, 0.3, 0.22, 0.15] : [0.6, 0.5, 0.4, 0.3]) { // (closer together where a cliff leaves less room)
    // (the region's roads first, each as near its own direction as a gate can be; then the seed's)
    // (and the ways it grew out along, cityGrowth.mjs, so its roads leave by its lobes: each from where it was founded,
    // so the gate's way from the middle is toward where that way meets the wall)
    const wanted = [...(ctx.dirs?.roads ?? []).map((d) => (d * Math.PI) / 180), ...lobes];
    for (let t = 0; t < 300 && roads.length < gateCount; t++) {
      const a = t < wanted.length * 5 ? wanted[t % wanted.length] + [0, 0.12, -0.12, 0.22, -0.22][Math.floor(t / wanted.length)] : r.next() * TAU;
      if (blocked(a) || roads.some((g) => apart(g.angle, a) < (TAU / gateCount) * share)) continue;
      const path = roadAt(a);
      if ((ctx.sea || ctx.lake) && densify(path, 0.5).some((p) => inside(p, ctx.sea ?? ctx.lake))) continue;
      if (!crossesWell(path)) continue;
      if (!throughTheWall(path)) continue;
      // (none up or down the cliff or along its face, and none at the wall's end by it)
      if (ctx.cliff && (densify(path, 0.5).some((p) => distToPath(p, cliffKeep.path) < cliffKeep.half + 0.9) || distToPath(add(C, mul(dirOf(a), radiusAt(a))), ctx.cutLine) < 5)) continue;
      // (its gate clear of where a river passes the wall, where the wall stops at a tower each side)
      const gateAt = add(C, mul(dirOf(a), radiusAt(a)));
      if (ctx.rivers.some((rv) => distToPath(gateAt, rv.path) < widestOf(rv) / 25 / 2 + 3.5)) continue;
      roads.push({ type: "road", class: "highway", surface: "cobble", path, angle: a });
    }
    if (roads.length >= gateCount) break;
  }
  roads.sort((a, b) => a.angle - b.angle);
  // Inside the wall each road finds its own way in over the ground the city grew on (the cheapest, so it bends with
  // the land and its patches), joining a road already in where it meets one, so roads fork rather than meeting as
  // spokes at one point; one that can't keeps its straight way in
  const offCliff = (path) => !ctx.cliff || !densify(path, 0.5).some((p) => distToPath(p, cliffKeep.path) < cliffKeep.half + 0.9);
  if (ctx.costGrid) routeInward(ctx, roads, (path) => !((ctx.sea || ctx.lake) && densify(path, 0.5).some((p) => inside(p, ctx.sea ?? ctx.lake))) && crossesWell(path) && throughTheWall(path) && offCliff(path));
  roads.forEach((rd, k) => { rd.id = `gate-road-${k + 1}`; });
}

/** How much cheaper going along a road already laid in is than the ground beside it, for the next road in. */
export const ALONG_ROAD = 0.3;

/**
 * Each road's way in from its gate (path[3], after the middle and two points on the straight way) over ctx.costGrid,
 * the cheapest to the middle, roads taken longest first; a road that reaches one already laid in, a fifth of the
 * city's reach or more from its gate, ends where it meets it. ok(path) says whether a new path may stand; a road whose
 * new way can't stand keeps its straight way in, laid like the others, so later roads join it rather than cross it.
 * No two roads are left crossing: of a crossing pair, the later one that found its own way (the only one, when the
 * other kept its straight way) goes back to its straight way, and the roads that joined it with it, which then look
 * for their ways in again. Sets ctx.fromMiddle (each road's way from the middle, the roads it joined followed in),
 * ctx.straightOf(road) (its straight way, or null when it keeps it already) and ctx.straighten(road) (that road back
 * to its straight way for good, for a later step that finds it crossing what it laid; the roads that joined it look
 * again).
 */
export function routeInward(ctx, given, ok) {
  // (the main roads as given: later steps add streets to the same list, which are none of this)
  const roads = [...given];
  const { C, R } = ctx, { base, nx, ny, cell, W, H } = ctx.costGrid, n = nx * ny;
  const idx = (p) => Math.max(0, Math.min(ny - 1, Math.round(p[1] / cell))) * nx + Math.max(0, Math.min(nx - 1, Math.round(p[0] / cell)));
  const P = (k) => [Math.min(W, (k % nx) * cell), Math.min(H, Math.floor(k / nx) * cell)];
  const onRoad = new Int16Array(n).fill(-1), laid = [], laidBy = [];
  const straight = new Map(roads.map((rd) => [rd, rd.path])), via = new Map(), rank = new Map(), routedSet = new Set(), outer = new Map(), kept = new Set();
  const order = roads.map((rd, k) => k).sort((a, b) => lengthOf(roads[b].path.slice(0, 4)) - lengthOf(roads[a].path.slice(0, 4)) || a - b);
  const s0 = idx(C);
  const lay = (rd) => { const fm = fromMiddle(rd), path = fm.slice(0, fm.length - outer.get(rd)), id = laid.length; laid.push(path); laidBy.push(rd); for (const q of densify(path, 0.5)) { const m = idx(q); if (onRoad[m] < 0) onRoad[m] = id; } };
  // (each road's way from the middle: its own, or the way from the middle of the road it joined up to where it joined)
  const fromMiddle = (rd) => { const h = via.get(rd); return h ? [...upTo(fromMiddle(h), rd.path[0]), ...rd.path.slice(1)] : rd.path; };
  // (a road's own way in, or null when it keeps its straight way; its points past the gate counted, which a junction
  // put into its way in leaves as they are)
  const route = (rd) => {
    const gate = rd.path[3], routed = Array.isArray(gate) && !kept.has(rd) ? routeOne(rd, gate) : null;
    if (!routed) { outer.set(rd, Math.max(0, rd.path.length - 4)); return; }
    rd.path = routed.path; routedSet.add(rd);
    if (routed.joined >= 0) via.set(rd, laidBy[routed.joined]);
    outer.set(rd, rd.path.length - routed.inner);
  };
  for (const k of order) { const rd = roads[k]; rank.set(rd, rank.size); route(rd); lay(rd); }
  function routeOne(rd, gate) {
    const g = growthField({ W, H, cell, site: C, step: (x, y) => { const m = idx([x, y]), b = base[m]; return Number.isFinite(b) ? (onRoad[m] >= 0 ? b * ALONG_ROAD : b) : Infinity; } });
    // (straight in from the gate for its first few squares, square across the wall, before it finds its own way)
    const gd = Math.hypot(C[0] - gate[0], C[1] - gate[1]) || 1, inBy = Math.min(gd * 0.3, Math.max(4, 0.12 * R));
    const entry = [gate[0] + ((C[0] - gate[0]) / gd) * inBy, gate[1] + ((C[1] - gate[1]) / gd) * inBy];
    let at = idx(entry);
    if (!Number.isFinite(g.cost[at])) return null;
    const pts = [];
    let joined = -1;
    // (back along the cheapest way to the middle, a neighbor at a time: the one the way came from, whose cost and the
    // step from it add up to this point's)
    for (let t = 0; t < n && at !== s0; t++) {
      const i = at % nx, j = (at - i) / nx;
      let best = at, bv = g.cost[at];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
        const m = b * nx + a;
        if (!(g.cost[m] < g.cost[at])) continue;
        const v = g.cost[m] + (di && dj ? Math.SQRT2 : 1) * cell * (g.own[at] + g.own[m]) / 2;
        if (v < bv - 1e-9 || (best === at && v <= bv + 1e-9)) { bv = v; best = m; }
      }
      if (best === at) break;
      at = best; pts.push(P(at));
      const q = P(at);
      if (onRoad[at] >= 0 && Math.hypot(q[0] - gate[0], q[1] - gate[1]) > 0.2 * R + inBy) { joined = onRoad[at]; break; }
    }
    if (joined < 0 && at !== s0) return null;
    const end = joined >= 0 ? pt(nearestOnPath(pts.at(-1), laid[joined])) : C;
    // (points close enough that the road drawn smooth through them stays on its line, off what stands beside it)
    let inner = simplify(chaikin([entry, ...pts.slice(0, -1), end], 3), 0.12);
    inner = [gate, entry, ...inner.slice(1, -1), end];
    const path = [...[...inner].reverse(), ...rd.path.slice(4)].map(pt);
    if (!ok(path)) return null;
    // (and crossing no road laid in before it)
    if (laidBy.some((o) => crossesAway(path, o.path))) return null;
    return { path, joined, inner: inner.length };
  }
  // (each road and those that joined it, however far down, back to their straight ways; returns those that joined it)
  const straighten = (rd, joiners = []) => {
    rd.path = straight.get(rd); via.delete(rd); routedSet.delete(rd); outer.set(rd, Math.max(0, rd.path.length - 4));
    for (const o of roads) if (via.get(o) === rd) { joiners.push(o); straighten(o, joiners); }
    return joiners;
  };
  // (the roads that lost their junction look for their ways in again, in their order, over every other road as it now
  // lies; one another road has since joined keeps its straight way, as moving it would leave that junction behind)
  const again = (list) => {
    for (const rd of [...list].sort((a, b) => rank.get(a) - rank.get(b))) {
      if (roads.some((o) => via.get(o) === rd)) continue;
      onRoad.fill(-1); laid.length = 0; laidBy.length = 0;
      for (const o of [...roads].sort((a, b) => rank.get(a) - rank.get(b))) if (o !== rd) lay(o);
      route(rd);
    }
  };
  // (no two left crossing: of a pair that does, the later that found its own way goes back, and the roads that joined
  // it look again, until none cross; straight ways from the middle never cross, and a pair of straight ways that do is
  // passed over)
  const uncross = () => {
    for (let t = 0; t < roads.length * roads.length; t++) {
      let moved = null;
      for (let i = 0; i < roads.length && !moved; i++) for (let j = i + 1; j < roads.length && !moved; j++) {
        if (!crossesAway(roads[i].path, roads[j].path)) continue;
        moved = [roads[i], roads[j]].filter((rd) => routedSet.has(rd)).sort((a, b) => rank.get(b) - rank.get(a))[0] ?? null;
      }
      if (!moved) break;
      kept.add(moved);
      again(straighten(moved));
    }
  };
  uncross();
  const finish = () => {
    // (each junction put into the road it joins as a point of its own, and into each way from the middle that runs
    // past it: points are kept to a tenth, so a junction can lie up to a twentieth off the line it joins)
    for (const rd of roads) {
      const h = via.get(rd);
      if (!h) continue;
      const q = rd.path[0];
      // (the road it joined, or one that road joined in turn, whichever the junction lies on)
      for (let o = h; o; o = via.get(o)) if (nearPath(o.path, q) < 0.1) { o.path = withPoint(o.path, q); break; }
    }
    ctx.fromMiddle = new Map(roads.map((rd) => [rd, fromMiddle(rd)]));
  };
  finish();
  ctx.straightOf = (rd) => (routedSet.has(rd) ? straight.get(rd) : null);
  ctx.straighten = (rd) => { if (!routedSet.has(rd)) return; kept.add(rd); again(straighten(rd)); uncross(); finish(); };
}

/** True when two paths cross somewhere other than at either's start (where a road joins another). */
function crossesAway(a, b) {
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const x = segCross(a[i - 1], a[i], b[j - 1], b[j]);
    if (!x) continue;
    if (Math.hypot(x[0] - a[0][0], x[1] - a[0][1]) < 0.15 || Math.hypot(x[0] - b[0][0], x[1] - b[0][1]) < 0.15) continue;
    return true;
  }
  return false;
}

/** The nearest a path comes to q. */
function nearPath(path, q) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, segDistance(q, path[i - 1], path[i]));
  return best;
}

/** A point's distance to a segment. */
function segDistance(q, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]);
}

/** A path rounded by corner cutting (Chaikin), its ends kept. */
function chaikin(path, times = 1) {
  let p = path;
  for (let t = 0; t < times && p.length > 2; t++) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (i > 0) out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (i < p.length - 2) out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(p.at(-1));
    p = out;
  }
  return p;
}

/** A path with q put in as a point on its nearest stretch (unless it's a point of it already). */
function withPoint(path, q) {
  if (path.some((p) => p[0] === q[0] && p[1] === q[1])) return path;
  let bi = 1, bd = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
    const d = Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]);
    if (d < bd) { bd = d; bi = i; }
  }
  return [...path.slice(0, bi), q, ...path.slice(bi)];
}

/** A path from its start up to point q on it (the nearest point to q), q last. */
function upTo(path, q) {
  let bi = 1, bd = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
    const d = Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]);
    if (d < bd) { bd = d; bi = i; }
  }
  return [...path.slice(0, bi), q];
}

/** The nearest point on a path to q. */
function nearestOnPath(q, path) {
  let best = path[0], bd = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
    const p = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

