// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { add, densify, distToPath, distToRing, harborRun, inside, mul, pathLen, pathOutside, pt, r1 } from "../quick-city.mjs";
import { insidePolygon } from "../geom.mjs";
import { rng } from "../rng.mjs";

const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

/**
 * A harbor's works, once its quay and piers are laid (wallsAndHarbor): a mole, a stone breakwater out from one end of
 * the quay and curving back along it, so the quay looks onto a sheltered basin; a lighthouse at its head on the sea; a
 * customs house behind the middle of the quay; and a shipyard on the shore outside the wall, a slipway with a hull on
 * it, a shed and timber in a fenced yard. Each from a stream of its own, and each left out where it has no room.
 */
export function harborWorks(ctx) {
  const shore = ctx.sea ?? ctx.lake, quay = ctx.docks?.find((d) => d.id === "quay");
  ctx.works = [];
  if (!shore || !quay || quay.path.length < 2) return;
  mole(ctx, shore, quay);
  customsHouse(ctx, shore, quay);
  shipyard(ctx, shore);
}

/** How long a headland's harbor runs along its shore, in squares: a share of the city's reach, within these bounds. */
export const HEADLAND_QUAY = { share: 0.8, least: 24, most: 70 };
/** How much a headland harbor's nearness to the neck weighs against its shelter (shelter runs 0 to 1). */
export const NECK_PULL = 0.1;

/**
 * Where a city's harbor lies along its shore: the longest run of shore inside the wall street (points half a square
 * apart, harborRun), or null. A headland's shore runs all the way around it, so its harbor takes the most sheltered
 * stretch of it, about HEADLAND_QUAY long: the one whose water has land nearest across it (the mainland beside the
 * neck, or the headland's own curve), each point looking out over the water in nine directions as far as the map goes.
 */
export function harborSite(ctx) {
  const shore = ctx.sea ?? ctx.lake;
  const run = harborRun({ shore, ringPoly: ctx.ringPoly, river: ctx.river, W: ctx.W, H: ctx.H });
  if (!run || !ctx.headland) return run;
  const { W, H, R } = ctx, want = Math.round(2 * Math.max(HEADLAND_QUAY.least, Math.min(HEADLAND_QUAY.most, R * HEADLAND_QUAY.share)));
  if (run.length <= want + 4) return run;
  const D = Math.hypot(W, H), step = 1.5;
  // (how sheltered the water off point i is: across nine directions out over the water, a fifth of a turn either side,
  // land met nearer counts for more; water running off the map's edge is open sea)
  const shelter = (i) => {
    const n = seaward(run, i, shore);
    let sum = 0;
    for (let k = -4; k <= 4; k++) {
      const a = (k * Math.PI) / 10, u = [n[0] * Math.cos(a) - n[1] * Math.sin(a), n[0] * Math.sin(a) + n[1] * Math.cos(a)];
      for (let t = 1.5; t <= D; t += step) {
        const q = [run[i][0] + u[0] * t, run[i][1] + u[1] * t];
        if (q[0] < 0 || q[1] < 0 || q[0] > W || q[1] > H) break;
        if (!insidePolygon(q, shore)) { sum += 1 - t / D; break; }
      }
    }
    return sum / 9;
  };
  const at = run.map((_, i) => (i % 4 === 0 ? shelter(i) : null));
  // (each stretch its points' mean shelter, and a little more the nearer its middle lies to the wall across the neck,
  // which settles it where the open water off every flank runs to the map's edge; kept a few squares off the edge)
  const neck = pathOutside([...ctx.wallPoly, ctx.wallPoly[0]], [shore], 2).sort((p, q) => pathLen(q) - pathLen(p))[0] ?? null;
  let best = null, any = null;
  for (let s0 = 0; s0 + want <= run.length; s0 += 4) {
    const part = run.slice(s0, s0 + want), edge = part.some((p) => p[0] < 6 || p[1] < 6 || p[0] > W - 6 || p[1] > H - 6);
    const vals = at.slice(s0, s0 + want).filter((v) => v !== null), m = part[Math.floor(part.length / 2)];
    const near = neck ? Math.max(0, 1 - distToPath(m, neck) / (R * 1.5)) : 0;
    const score = vals.reduce((x, y) => x + y, 0) / (vals.length || 1) + NECK_PULL * near;
    // (one near the map's edge only if every stretch is)
    if (!any || score > any.score + 1e-9) any = { s0, score };
    if (!edge && (!best || score > best.score + 1e-9)) best = { s0, score };
  }
  const pick = best ?? any;
  return pick ? run.slice(pick.s0, pick.s0 + want) : run;
}

/** The side of a run along the shore that the water lies on, at point i. */
function seaward(path, i, shore) {
  const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], u = unit([b[0] - a[0], b[1] - a[1]]);
  const n = [-u[1], u[0]];
  return inside(add(path[i], mul(n, 1.5)), shore) ? n : mul(n, -1);
}

/**
 * The mole: from one end of the quay straight out past the piers, then curving back along the quay for about half
 * its length; all of it in the water, clear of the piers, the shore and the map's edge. A lighthouse stands at its
 * head on the sea.
 */
function mole(ctx, shore, quay) {
  const { H, W } = ctx, r = rng(ctx.seed, "quick", "mole"), path = quay.path;
  const piers = ctx.docks.filter((d) => d.class === "pier" || d.class === "jetty");
  const reach = Math.max(4, ...piers.map((d) => Math.hypot(d.path[1][0] - d.path[0][0], d.path[1][1] - d.path[0][1]))) + r.range(3, 5);
  const len = path.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - path[i - 1][0], q[1] - path[i - 1][1]) : 0), 0);
  const ends = r.chance(0.5) ? [0, path.length - 1] : [path.length - 1, 0];
  for (const [k, end] of ends.flatMap((e) => [[1, e], [0.75, e]])) {
    const E = path[end], inner = path[end === 0 ? Math.min(1, path.length - 1) : Math.max(0, path.length - 2)];
    const back = unit([inner[0] - E[0], inner[1] - E[1]]), n = seaward(path, end, shore);
    const out = reach * k, along = Math.min(len * r.range(0.45, 0.6), 28) * k;
    // (a quarter of a turn: straight out, then round toward the quay's other end, its head a little out past the bend)
    const P0 = E, P1 = add(E, mul(n, out * 1.15)), P2 = add(add(E, mul(n, out)), mul(back, along));
    const curve = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [(1 - t) ** 2 * P0[0] + 2 * (1 - t) * t * P1[0] + t * t * P2[0], (1 - t) ** 2 * P0[1] + 2 * (1 - t) * t * P1[1] + t * t * P2[1]]; });
    const wet = curve.slice(2).every((p) => inside(p, shore) && distToRing(p, shore) > 1.2 && p[0] > 3 && p[1] > 3 && p[0] < W - 3 && p[1] < H - 3);
    const clear = densify(curve.slice(2), 0.5).every((p) => piers.every((d) => distToPath(p, d.path) > 2) && distToPath(p, path) > 2.5);
    if (!wet || !clear) continue;
    const mole = { id: "mole", type: "dock", class: "mole", path: curve.map(pt) };
    ctx.docks.push(mole);
    // (on the sea, or a great lake a headland stands out into)
    if (ctx.sea || ctx.headland) {
      const head = curve.at(-1);
      ctx.works.push({ id: "lighthouse", type: "building", use: "watch", name: "The Lighthouse", tower: true, shape: { circle: [r1(head[0]), r1(head[1]), 0.7] }, roof: "slate", roofStyle: "flat", height: 50, chimney: false });
    }
    return;
  }
}

/**
 * The customs house: behind the quay, along it, a little back from the water, as near its middle as it fits wholly in
 * one ward and clear of every street.
 */
function customsHouse(ctx, shore, quay) {
  const r = rng(ctx.seed, "quick", "customs"), path = quay.path, mid = Math.floor(path.length / 2);
  const len = r.range(2.2, 2.8), dep = r.range(1.5, 1.8);
  const ways = [...ctx.roads, ...(ctx.features ?? []).filter((f) => f.type === "road")].filter((rd) => Array.isArray(rd.path));
  const order = Array.from({ length: path.length }, (_, k) => mid + (k % 2 ? 1 : -1) * Math.ceil(k / 2)).filter((i) => i >= 1 && i < path.length - 1);
  for (const i of order) {
    for (const back of [0, 0.9, 1.8]) {
    const n = seaward(path, i, shore), land = mul(n, -1), a = path[i - 1], b = path[i + 1], u = unit([b[0] - a[0], b[1] - a[1]]);
    const c = add(path[i], mul(land, 0.6 + 0.3 + back + dep / 2));
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => add(c, add(mul(u, (x * len) / 2), mul(land, (y * dep) / 2))));
    const ward = ctx.districts.find((d) => inside(c, d.shape ?? d.poly));
    if (!ward || inside(c, shore) || !ring.every((q) => inside(q, ward.shape ?? ward.poly) && distToRing(q, ward.shape ?? ward.poly) > 0.4)) continue;
    if (ways.some((rd) => [c, ...ring].some((q) => distToPath(q, rd.path) < 1.2))) continue;
    // (and off an institution's compound, laid already)
    if ((ctx.compounds ?? []).some((cp) => [c, ...ring].some((q) => inside(q, cp.ring) || distToRing(q, cp.ring) < 0.5) || cp.ring.some((q) => inside(q, ring)))) continue;
    const rot = Math.round((((Math.atan2(u[1], u[0]) * 180) / Math.PI) % 180 + 180) % 180);
    return customsAt(ctx, c, len, dep, rot);
    }
  }
}
function customsAt(ctx, c, len, dep, rot) {
  ctx.works.push({ id: "customs-house", type: "building", use: "customs", name: "The Customs House", shape: { rect: [r1(c[0] - len / 2), r1(c[1] - dep / 2), r1(c[0] + len / 2), r1(c[1] + dep / 2)] }, ...(rot ? { rot } : {}), roof: "slate", roofStyle: "hip" });
}

/**
 * The shipyard: on a stretch of shore outside the wall, clear of the roads and rivers and the map's edge, a fenced yard
 * along the shore with a slipway down into the water, a hull on it, a shed and timber stacked.
 */
function shipyard(ctx, shore) {
  const { H, W, roads } = ctx, r = rng(ctx.seed, "quick", "shipyard");
  const city = ctx.wallPoly, edge = densify([...shore, shore[0]], 0.5);
  const spots = edge.map((p, i) => ({ p, i })).filter(({ p }) => p[0] > 8 && p[1] > 8 && p[0] < W - 8 && p[1] < H - 8 && !inside(p, city) && distToRing(p, city) > 6
    && roads.every((rd) => distToPath(p, rd.path) > 6) && ctx.rivers.every((rv) => distToPath(p, rv.path) > 6));
  for (const { p, i } of r.shuffle(spots).slice(0, 40)) {
    const n = seaward(edge, i, shore), u = [n[1], -n[0]];
    const len = r.range(6, 7.5), dep = r.range(4, 5);
    const c = add(p, mul(n, -dep / 2 + 0.3));
    const at = (x, y) => add(c, add(mul(u, x), mul(n, y)));
    const ring = [at(-len / 2, -dep / 2), at(len / 2, -dep / 2), at(len / 2, dep / 2), at(-len / 2, dep / 2)];
    // (its back on dry land, its front at the water's edge, the land behind clear of the rest)
    if (ring.slice(0, 2).some((q) => inside(q, shore)) || !ring.every((q) => q[0] > 3 && q[1] > 3 && q[0] < W - 3 && q[1] < H - 3)) continue;
    // (the land behind its front clear of what's kept dry: the sea's own margin aside)
    if (ctx.wet.some((w) => [ring[0], ring[1], at(0, -dep / 2), c].some((q) => inside(q, w)))) continue;
    // (the hull on the slip, half up the shore, its stern to the water as a ship is launched)
    const slip = [at(len * 0.15, dep * 0.15), at(len * 0.15, dep / 2 + 3)], hull = at(len * 0.15, dep / 2 - 0.6);
    if (!inside(slip[1], shore) || distToRing(slip[1], shore) < 0.8) continue;
    const rot = Math.round((Math.atan2(n[1], n[0]) * 180) / Math.PI + 90);
    const shed = at(-len * 0.22, -dep * 0.2), sw = 2.2, sd = 1.4;
    ctx.works.push(
      { id: "shipyard", type: "area", class: "yard", name: "Shipyard", fence: "wood", surface: "dirt", shape: ring.map(pt) },
      { id: "slipway", type: "dock", class: "jetty", width: 20, material: "wood", path: slip.map(pt) },
      { id: "shipyard-shed", type: "building", use: "workshop", name: "Shipwright's Shed", shape: { rect: [r1(shed[0] - sw / 2), r1(shed[1] - sd / 2), r1(shed[0] + sw / 2), r1(shed[1] + sd / 2)] }, rot: ((Math.round((Math.atan2(u[1], u[0]) * 180) / Math.PI) % 180) + 180) % 180, roof: "wood-shingle" },
      { id: "shipyard-hull", type: "prop", class: "ship", at: pt(hull), rot, variant: r.int(16) },
      ...[0, 1, 2].map((k) => ({ id: `shipyard-timber-${k + 1}`, type: "prop", class: k ? "planks" : "log", at: pt(at(len * 0.05 + k * 0.7, -dep * 0.3)), rot: Math.round(Math.atan2(u[1], u[0]) * 180 / Math.PI) })),
    );
    // (kept clear by what's laid outside the walls)
    ctx.wet.push(ring.map(pt));
    return;
  }
}
