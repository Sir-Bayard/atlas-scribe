// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { TAU, add, chain, crossings, densify, dirOf, distToPath, distToRing, inside, mergeSmall, mul, pathLen, pathOutside, pt, simplify, voronoiIn } from "../quick-city.mjs";
import { area, difference, intersect, offset, signedArea } from "../lots/poly.mjs";
import { cityRings } from "./rings.mjs";

/**
 * The street inside the wall: the wall drawn in by its reach (half its thickness and the clear strip) and half a
 * street, kept to the land
 */
export function wards(ctx) {
  const { C, H, R, S, W, choices, r, radiusAt, roads, wet } = ctx;
  const ringPoly = (offset([ctx.wallPoly], -((12 / 2 + 15 + 10) / 25 + 0.2)) ?? []).reduce((a, b) => (!a || area(b) > area(a) ? b : a), null); ctx.ringPoly = ringPoly;
  const ringPieces = ringPoly ? pathOutside([...ringPoly, ringPoly[0]], [ctx.sea, ctx.lake].filter(Boolean), 3) : [];
  const ringClosed = ringPieces.length === 1 && !ctx.sea && !ctx.lake;
  // (drawn straight between its points, so it never curves out into the wall's band)
  ringPieces.forEach((p, k) => roads.push({ id: ringPieces.length > 1 ? `wall-street-${k + 1}` : "wall-street", type: "road", class: "street", surface: "cobble", straight: true, path: (ringClosed ? [...ringPoly, ringPoly[0]] : p).map(pt) }));

  // The ground the wards cover: inside the wall street, off the water
  let land = ringPoly ? difference([ringPoly], wet) : [];
  // Its rings inside the wall (rings.mjs): inner walls or ring streets, the land cut along them
  land = cityRings(ctx, land);
  // (a main road that found its own way in crosses each ring's wall or street once at most: one that winds across an
  // old wall twice would have two gates in it side by side, so it goes back to its straight way when that does better;
  // only the stretches where a wall or street stands count, not a ring's edge along the water or a cliff)
  if (ctx.straighten && ctx.ringRuns?.length) {
    const times = (path, runs) => runs.flatMap((run) => crossings(path, run)).filter((x, i, all) => all.findIndex((y) => Math.hypot(x[0] - y[0], x[1] - y[1]) < 0.05) === i).length;
    // (nor runs beside one for longer than crossing it takes, where its wall would stand along the road: the longest
    // such stretch past 6 squares)
    const beside = (path, runs) => { let run = 0, most = 0; for (const p of densify(path, 0.5)) { run = runs.some((q) => distToPath(p, q) < 1.5) ? run + 0.5 : 0; most = Math.max(most, run); } return Math.max(0, most - 6); };
    // (how badly: ten for each crossing past the first, and a square for each square beside past six)
    const badness = (path) => ctx.ringRuns.reduce((n, runs) => n + Math.max(0, times(path, runs) - 1) * 10 + beside(path, runs), 0);
    for (const rd of roads.filter((q) => q.angle !== undefined)) { const s0 = ctx.straightOf?.(rd), b = s0 ? badness(rd.path) : 0; if (b > 0 && badness(s0) < b) ctx.straighten(rd); }
  }
  ctx.ringStreets.forEach((p, k) => roads.push({ id: ctx.ringStreets.length > 1 ? `ring-street-${k + 1}` : "ring-street", type: "road", class: "street", surface: "cobble", straight: true, path: p.map(pt) }));
  // (signed, so a ring's hole, the ground inside an inner ring the land wraps around, is taken away, not added)
  const landArea = Math.abs(land.reduce((s, p) => s + signedArea(p), 0));

  // Sectors between neighboring main roads, split by the water into pieces; an island in the river is a piece of its
  // own (cut into wedges it left slivers too small to build on)
  // (the main roads followed out past the wall, however far it stands from the middle, the wedges closed far beyond)
  const out = Math.max(R * 1.6, ...ctx.wallPoly.map((p) => Math.hypot(p[0] - C[0], p[1] - C[1]))) + 2, far = Math.max(R * 3, out * 1.6);
  const pieces = ctx.island ? intersect(land, [ctx.island]).filter((p) => area(p) > 4) : [];
  const mainland = ctx.island ? difference(land, [ctx.island]) : land;
  roads.filter((rd) => rd.angle !== undefined).forEach((rd, k, list) => {
    const next = list[(k + 1) % list.length];
    const cut = (path) => { const i = path.findIndex((p) => Math.hypot(p[0] - C[0], p[1] - C[1]) > out); return i < 0 ? path : path.slice(0, i + 1); };
    const a0 = rd.angle, a1 = next === rd ? rd.angle + TAU : next.angle + (next.angle <= rd.angle ? TAU : 0);
    const arc = [];
    for (let t = a0; t <= a1; t += 0.2) arc.push(add(C, mul(dirOf(t), far)));
    arc.push(add(C, mul(dirOf(a1), far)));
    // (a road that joined another on its way in is followed in along that one to the middle)
    const whole = (q) => (ctx.fromMiddle?.get(q) ?? q.path).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    // (two roads that share their way in, one having joined the other, start their wedge where they part: out and back
    // along the shared stretch is a spike the polygon library can't cut)
    const ra = cut(whole(rd)), rb = cut(whole(next));
    let shared = 0;
    while (shared < ra.length - 1 && shared < rb.length - 1 && ra[shared + 1][0] === rb[shared + 1][0] && ra[shared + 1][1] === rb[shared + 1][1]) shared++;
    const wedge = list.length === 1 ? null : [...ra.slice(shared), ...arc, ...rb.slice(shared).reverse().slice(0, -1)];
    for (const piece of wedge ? intersect([wedge], mainland) : mainland) if (area(piece) > 4) pieces.push(piece);
  });

  // Wards: each piece cut into Voronoi cells by its share of the wards wanted, the seeds spread out a little
  const [w0, w1] = S.wards;
  const wanted = w0 + r.int(w1 - w0 + 1);
  const target = landArea / wanted;
  const wards = []; ctx.wards = wards;
  const streets = [];
  for (const piece of pieces) {
    const k = Math.max(1, Math.round(area(piece) / target));
    if (area(piece) < target * 0.15) continue; // a scrap between the water and the wall stays open ground
    const cells = k === 1 ? [piece] : mergeSmall(voronoiIn(piece, k, r), target * 0.4);
    // Edges between two cells of this piece are streets; edges on the piece's own outline aren't
    const onEdge = (m) => distToRing(m, piece) < 0.05;
    const seen = new Map();
    for (const cell of cells) {
      wards.push(cell);
      for (let i = 0; i < cell.length; i++) {
        const a = cell[i], b = cell[(i + 1) % cell.length];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (onEdge(m) || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) continue;
        const key = [pt(a), pt(b)].map((p) => p.join(",")).sort().join("|");
        if (!seen.has(key)) seen.set(key, [a, b]);
      }
    }
    streets.push(...chain([...seen.values()]));
  }
  // (on strong ground, the ward the city was founded in kept apart from the market's: one ward holding both, the market
  // inside it rather than at its corner where the main roads meet, is cut across halfway between them, a street along
  // the cut, so the garrison can hold the one and the market the other)
  if (ctx.site && ctx.strong) {
    const S2 = ctx.site, k = wards.findIndex((w) => inside(C, w) && distToRing(C, w) > 1 && inside(S2, w)), d = Math.hypot(S2[0] - C[0], S2[1] - C[1]);
    if (k >= 0 && d > 2) {
      const u = [(S2[0] - C[0]) / d, (S2[1] - C[1]) / d], n = [-u[1], u[0]], m = [(C[0] + S2[0]) / 2, (C[1] + S2[1]) / 2], L = 4 * R;
      const half = [add(m, mul(n, L)), add(m, mul(n, -L)), add(add(m, mul(n, -L)), mul(u, L)), add(add(m, mul(n, L)), mul(u, L))];
      // (only a clean cut into two wards each big enough to stand as one)
      const nearAll = intersect([wards[k]], [half]), farAll = difference([wards[k]], [half]), near = nearAll[0], far = farAll[0];
      if (nearAll.length === 1 && farAll.length === 1 && area(near) > target * 0.4 && area(far) > target * 0.4) {
        wards.splice(k, 1, far, near);
        const on = near.filter((p) => Math.abs((p[0] - m[0]) * u[0] + (p[1] - m[1]) * u[1]) < 0.01).map((p) => (p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1]);
        if (on.length >= 2) streets.push([add(m, mul(n, Math.min(...on))), add(m, mul(n, Math.max(...on)))]);
      }
    }
  }
  // (a ward street never runs beside an inner wall: a stretch along one, within a square and a bit for longer than
  // crossing it takes, is left out, the street on either side of it kept)
  const inner = (ctx.innerWalls ?? []).map((w) => w.path).filter((q) => q?.length > 1);
  const offWalls = (path) => {
    if (!inner.length) return [path];
    const pts = densify(path, 0.5), near = pts.map((p) => inner.some((q) => distToPath(p, q) < 1.2)), out = [];
    let cur = [], run = [];
    for (let i = 0; i < pts.length; i++) {
      if (near[i]) { run.push(pts[i]); continue; }
      if (run.length) { if (run.length > 5) { if (cur.length > 1) out.push(cur); cur = []; } else cur.push(...run); run = []; }
      cur.push(pts[i]);
    }
    if (run.length && run.length <= 5) cur.push(...run);
    if (cur.length > 1) out.push(cur);
    return out.map((q) => simplify(q, 0.05));
  };
  streets.flatMap(offWalls).filter((p) => pathLen(p) >= 2).forEach((p, k) => roads.push({ id: `ward-street-${k + 1}`, type: "road", class: "street", surface: "cobble", straight: true, path: p.map(pt) }));
}
