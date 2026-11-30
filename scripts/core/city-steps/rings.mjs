// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { TAU, add, biggest, densify, dirOf, distToPath, inside, mul, openRun, outline, pathLen, pathOutside, pt } from "../quick-city.mjs";
import { area, difference, intersect, offset, union } from "../lots/poly.mjs";
import { offsetLine } from "../cliffs.mjs";
import { rng } from "../rng.mjs";

/** How far land stays off an inner wall's line (half its thickness and its clear strip), and off a ring street's. */
export const WALL_REACH = (12 / 2 + 15) / 25 + 0.15;
const STREET_REACH = 15 / 2 / 25 + 0.12;
/** The share of inner walls left in pieces, stretches of them pulled down and made streets. */
export const IN_PIECES = 0.35;

/**
 * A city's rings and walls: { rings, walls }. Rings by its people (one for a walled city, one more each time it about
 * triples: census.mjs), else one for a city and two for a metropolis; walls as asked (1 to 3), else one for each ring.
 * An old wall left out (oldWall false) leaves one wall; asked for, two at least.
 */
export function ringsWanted(choices, census = null) {
  const byPeople = census ? Math.max(1, Math.min(3, census.counts.walls)) : choices.size === "metropolis" ? 2 : 1;
  const asked = [1, 2, 3].includes(choices.walls) ? choices.walls : choices.oldWall === false ? 1 : choices.oldWall === true ? Math.max(2, byPeople) : null;
  const walls = asked ?? byPeople;
  return { rings: Math.max(byPeople, walls), walls };
}

/** The open path's outside side, as openRun gives it: "right" when a point just left of its first stretch is inside poly. */
export function sideOf(path, poly) {
  const [a, b] = path, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const m = [(a[0] + b[0]) / 2 + ((b[1] - a[1]) / l) * 0.3, (a[1] + b[1]) / 2 - ((b[0] - a[0]) / l) * 0.3];
  return inside(m, poly) ? "right" : "left";
}

/** A path cut at lengths along it: the pieces between cuts, and the cut-out stretches (gaps: [from, to] lengths). */
function cutGaps(path, gaps) {
  const pts = densify(path, 0.5), at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const inGap = (s) => gaps.some(([a, b]) => s >= a && s <= b);
  const kept = [], gone = [];
  let cur = null, curGone = null;
  pts.forEach((p, i) => {
    if (inGap(at[i])) { cur = null; if (!curGone) { curGone = [...(i ? [pts[i - 1]] : [])]; gone.push(curGone); } curGone.push(p); return; }
    if (curGone) curGone.push(p);
    curGone = null;
    if (!cur) { cur = []; kept.push(cur); }
    cur.push(p);
  });
  return { kept: kept.filter((p) => p.length >= 2), gone: gone.filter((p) => p.length >= 2) };
}

/**
 * The rings inside the town wall: for a city grown over its land, the earlier stages of its growth (cityGrowth.mjs),
 * oldest around where it was founded; else each an outline of its own, off the middle toward the oldest quarters (the
 * river crossing, the harbor, a headland's tip) and shaped unlike the wall outside it. The land is cut along them. A ring
 * with a wall stands walled, in pieces now and then; one without has a ring street where its wall stood.
 * ctx gains rings, walls, ringPolys (innermost first), ringRuns (each ring's stretches where its wall or street stands,
 * off the water and the cliff), oldPoly (the innermost), innerWalls and ringStreets. Returns the land cut along the rings.
 */
export function cityRings(ctx, land) {
  const { C, R, choices, radiusAt, seed } = ctx;
  const want = ringsWanted(choices, ctx.census);
  ctx.rings = 1; ctx.walls = Math.min(1, want.walls); ctx.ringPolys = []; ctx.ringRuns = []; ctx.innerWalls = []; ctx.ringStreets = []; ctx.oldPoly = null;
  if (want.rings < 2 || !ctx.ringPoly) return land;
  const r = rng(seed, "quick", "city-rings");
  // (the way the old town leans off the middle)
  let lean = r.next() * TAU;
  if (ctx.headland || ctx.sea || ctx.lake) lean = ctx.seaward + r.range(-0.4, 0.4);
  else if (ctx.river) {
    const near = densify(ctx.river.path, 1).reduce((a, p) => (!a || Math.hypot(p[0] - C[0], p[1] - C[1]) < Math.hypot(a[0] - C[0], a[1] - C[1]) ? p : a), null);
    if (near && Math.hypot(near[0] - C[0], near[1] - C[1]) > 0.5) lean = Math.atan2(near[1] - C[1], near[0] - C[0]) + r.range(-0.3, 0.3);
  }
  const leanBy = (ctx.headland ? 0.28 : 0.14) * R;
  const shore = [ctx.sea, ctx.lake].filter(Boolean);
  const made = [];
  let outer = ctx.ringPoly;
  // Outermost first, each nested in the last with room for a ward between
  for (let j = want.rings - 1; j >= 1; j--) {
    const f = 0.92 * (j / want.rings) ** 0.8 * r.range(0.95, 1.05);
    const Cj = add(C, mul(dirOf(lean), leanBy * (1 - j / want.rings) * r.range(0.7, 1.2)));
    const n = 9 + r.int(5), b1 = r.range(0.03, 0.1), q1 = r.next() * TAU, b2 = r.range(0.04, 0.12), q2 = r.next() * TAU, b3 = r.range(0.02, 0.07), q3 = r.next() * TAU;
    const laid = Array.from({ length: n }, (_, k) => {
      const a = (k + r.range(-0.3, 0.3)) * (TAU / n);
      return add(Cj, mul(dirOf(a), radiusAt(a) * f * (1 + b1 * Math.sin(a + q1) + b2 * Math.sin(2 * a + q2) + b3 * Math.sin(3 * a + q3))));
    });
    // (a grown city's ring: the stage of its growth that held about as much of its ground, so its old walls follow the
    // land as its outer wall does, oldest around where it was founded; else laid out around the middle)
    // (a stage a little bigger when the one asked for doesn't yet hold the middle)
    let raw = null;
    if (ctx.growth) for (const k of [1, 1.3, 1.7]) { const q = ctx.growth.stage(f * f * k, n); if (q && inside(C, q)) { raw = q; break; } }
    // (room left for a ward between it and the ring outside, but where the two meet the water or the cliff, which a
    // grown stage reaches as the town wall does: the site by the water or under the cliff stays in the old town)
    const edges = raw ? [...offset([ctx.sea, ctx.lake].filter(Boolean), 9), ...(ctx.beyond ? offset([ctx.beyond], 9) : [])] : [];
    const room = edges.length ? union([...offset([outer], -6), ...intersect([outer], edges)]) : offset([outer], -6);
    let poly = biggest(intersect([raw ?? laid], room));
    // (stopping short of a cliff, as the town wall does: a grown stage just inside the ring outside it, else well back)
    let cut = null;
    if (poly && ctx.cutLine) {
      const pulled = offsetLine(ctx.cutLine, raw ? -1.6 : -4.5), span = Math.hypot(ctx.W, ctx.H);
      const beyond = [...pulled, ...[...pulled].reverse().map((p) => add(p, mul(ctx.cliffAway, span)))];
      const kept = biggest(difference([poly], [beyond]));
      if (kept && densify([...kept, kept[0]], 1).some((p) => distToPath(p, pulled) < 0.2)) cut = pulled;
      poly = kept;
    }
    if (!poly || !inside(C, poly)) break;
    poly = outline(poly);
    made.push({ poly, cut, walled: want.rings - j <= want.walls - 1 });
    outer = poly;
  }
  // (a ring with no room for it, on its ground and water: fewer walls than asked, said)
  const walls = Math.min(want.walls, made.length + 1);
  if (walls < want.walls) (ctx.notes ??= []).push(`Its ground and water leave room for ${walls === 1 ? "only the town wall" : `only ${walls} walls`}, not the ${want.walls} ${Number.isInteger(choices?.walls) ? "asked for" : "its people would have"}.`);
  if (!made.length) return land;
  ctx.rings = made.length + 1; ctx.walls = walls;
  // Walls and ring streets, innermost first (the innermost wall is the old wall)
  made.reverse().forEach((b, k) => {
    ctx.ringPolys.push(b.poly);
    const ring = [...b.poly, b.poly[0]];
    // (off the water, and open at a cliff: the run that doesn't follow the cut)
    let runs = pathOutside(ring, shore, 3);
    if (b.cut) { const o = openRun(b.poly, b.cut); if (o) runs = pathOutside(o.path, shore, 3); }
    const closed = runs.length === 1 && !shore.length && !b.cut;
    ctx.ringRuns.push(closed ? [ring] : runs);
    const id = k === 0 ? "old-wall" : "inner-wall";
    if (b.walled) {
      let walls = closed ? [ring] : runs, streets = [];
      // (in pieces: one to three stretches pulled down, each a street now)
      if (r.chance(IN_PIECES)) {
        walls = walls.flatMap((p) => {
          const L = p.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
          if (L < 30) return [p];
          const gaps = [];
          for (let g = 1 + r.int(3), t = 0; gaps.length < g && t < 20; t++) {
            const s = r.range(4, L - 20), len = r.range(8, 16);
            if (!gaps.some(([a, e]) => s < e + 6 && s + len > a - 6)) gaps.push([s, s + len]);
          }
          const { kept, gone } = cutGaps(p, gaps);
          // (a closed ring's first and last pieces meet at its start: one piece)
          const same = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]) < 1e-6;
          if (closed && kept.length > 1 && same(kept[0][0], p[0]) && same(kept.at(-1).at(-1), p.at(-1))) kept[0] = [...kept.pop(), ...kept[0].slice(1)];
          streets.push(...gone);
          // (a stub left between two gaps or at an end is pulled down too)
          return kept.filter((q) => pathLen(q) >= 8);
        });
      }
      walls = walls.filter((p) => pathLen(p) >= 4);
      walls.forEach((p, i) => {
        const path = p.map(pt);
        ctx.innerWalls.push({ id: walls.length > 1 ? `${id}-${i + 1}` : id, type: "wall", class: "town", path, ...(closed && walls.length === 1 ? {} : { side: sideOf(path, b.poly) }), straight: true, outside: "none", towers: "roofed" });
      });
      streets.forEach((p) => ctx.ringStreets.push(p));
    } else (closed ? [ring] : runs).forEach((p) => ctx.ringStreets.push(p));
    // (the land kept off its line: a wall's reach, or a street's)
    const reach = b.walled ? WALL_REACH : STREET_REACH;
    land = [...intersect(land, offset([b.poly], -reach)), ...difference(land, offset([b.poly], reach))];
  });
  ctx.oldPoly = ctx.ringPolys[0];
  return land;
}

/** The ring a ward is in, by where most of it lies: 1 inside the innermost ring, one more than the rings outside them all. */
export function ringOf(poly, ringPolys) {
  const whole = area(poly) || 1;
  const k = ringPolys.findIndex((ring) => intersect([poly], [ring]).reduce((s, p) => s + area(p), 0) > whole * 0.5);
  return k < 0 ? ringPolys.length + 1 : k + 1;
}
