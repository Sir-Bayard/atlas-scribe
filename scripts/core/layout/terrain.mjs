/**
 * Height on a battle map: where the ground stands higher or lower, and the edges between. A height feature (a shape
 * at an elevation in feet, its edge a cliff, bank or slope) and each stream's bed (by its depth) become levels, later
 * ones over earlier (a bed cuts through a rise). Wherever the ground either side of a level's outline differs an edge
 * runs, its high side on its left (as FA's cliff and bank art is drawn), with the drop, style and rock. Pure; squares
 * and feet.
 */
import { shapeToPolygon, pointInPolygon, distanceToPath } from "../geom.mjs";
import { bands, difference, intersect, offset, union } from "../lots/poly.mjs";
import { makeNoise } from "../noise.mjs";
import { groundItem, bandLevels } from "./ground.mjs";

/**
 * Sizes in squares and feet. tier: feet of drop per tier of art; step: how far each tier lies past the one above;
 * shelf: ground between a stream's water and its banks' foot; sample: how finely an outline is walked; slope: a
 * slope's run per tier; bankMost: the deepest a stream's bank stays a bank (deeper, a cliff); bankTier, bankStep,
 * bankBand: a bank's tier (FA's woodland cliff art), its step toward the water and its art's band.
 */
export const TERRAIN = { tier: 5, step: 0.38, shelf: 0.2, sample: 0.25, slope: 1.2, bankMost: 10, bankTier: 5, bankStep: 0.45, bankBand: 0.62 };
export const EDGE_STYLES = ["cliff", "bank", "slope"];
export const ROCKS = ["earthy", "slate", "mossy"];

/** The shelf of stones between a bed's water and its banks (none for a bank: its earth comes down to the water). */
export const shelfOf = (style) => (style === "bank" ? 0 : TERRAIN.shelf);
/**
 * How many tiers of art an edge with this drop (feet) is drawn in, one for every TERRAIN.tier feet (a bank's every
 * TERRAIN.bankTier), at least one.
 */
export const tiersOf = (drop, style = "cliff") => Math.max(1, Math.round(Math.abs(drop) / (style === "bank" ? TERRAIN.bankTier : TERRAIN.tier)));
/** How far an edge reaches from its line toward its low side, in squares (its art and the ground it takes). */
export function edgeSpan(e) {
  const n = tiersOf(e.drop, e.style);
  if (e.style === "slope") return n * TERRAIN.slope;
  if (e.style === "bank") return TERRAIN.bankBand + (n - 1) * TERRAIN.bankStep;
  return 0.45 + (n - 1) * TERRAIN.step;
}

/**
 * The ground a running water's band covers (share of its width), add squares past each edge, by its width at each
 * point where it varies. w: { path, width, widths }.
 */
export function waterBand(w, add = 0, share = 1) {
  const ws = Array.isArray(w?.widths) && w.widths.length === w.path?.length ? w.widths : null;
  if (!ws) return bands([{ path: w.path, half: ((w.width ?? 1) * share) / 2 + add }]);
  return bands(w.path.slice(1).map((q, i) => ({ path: [w.path[i], q], half: (Math.max(ws[i], ws[i + 1]) * share) / 2 + add })));
}

/**
 * Ice along a stream in winter: shelves along both banks with a narrower open channel between. The channel is channel
 * of the water's width, swelling by up to ragged over wave squares, its middle swinging up to sway, never under
 * least; a finer wobble (fine, fineWave) roughens its edges and now and then a bite (up to bite squares, over
 * biteWave) is broken out of a shelf. The shelves reach reach squares past the water's edge. All seeded.
 */
export const ICE = { channel: 0.42, ragged: 0.4, wave: 2.6, sway: 0.18, least: 0.6, fine: 0.16, fineWave: 0.45, bite: 0.9, biteWave: 1.7, reach: 0.45 };

/**
 * A running water's ice shelves: its band less the open channel down it. Returns { shelves: rings, channel: ring }
 * (squares), or null when the water is too short. w: { path, width, widths }.
 */
export function iceShelves(w, { seed = 1, id = "water" } = {}) {
  if (!Array.isArray(w?.path) || w.path.length < 2) return null;
  const ws = Array.isArray(w.widths) && w.widths.length === w.path.length ? w.widths : null;
  // (its path every quarter square, each point with its width and its distance along)
  const pts = [], wid = [], at = [];
  let s0 = 0;
  for (let i = 1; i < w.path.length; i++) {
    const a = w.path[i - 1], b = w.path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.25));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const t = k / n;
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      wid.push(ws ? ws[i - 1] + (ws[i] - ws[i - 1]) * t : w.width ?? 1);
      at.push(s0 + L * t);
    }
    s0 += L;
  }
  if (pts.length < 3) return null;
  const swell = makeNoise(seed, `ice-${id}`, { scale: ICE.wave, octaves: 2 }), sway = makeNoise(seed, `ice-sway-${id}`, { scale: ICE.wave * 2.5, octaves: 2 });
  const fine = makeNoise(seed, `ice-fine-${id}`, { scale: ICE.fineWave, octaves: 2 });
  const bite = makeNoise(seed, `ice-bite-${id}`, { scale: ICE.biteWave, octaves: 2 });
  // (a bite only where the noise runs high: most of an edge has none)
  const bitten = (v) => Math.max(0, v - 0.35) / 0.65 * ICE.bite;
  const left = [], right = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, W = wid[i];
    const half = Math.max(ICE.least / 2, ((W * ICE.channel) / 2) * (1 + swell(at[i], 0.3) * ICE.ragged));
    // (its middle kept far enough in that the channel never reaches the bank)
    const room = Math.max(0, W / 2 - half - 0.25), mid = Math.max(-room, Math.min(room, sway(at[i], 0.6) * ICE.sway * W));
    const l = mid + half + fine(at[i], 1.1) * ICE.fine + bitten(bite(at[i], 3.7)), r = mid - half + fine(at[i], 2.3) * ICE.fine - bitten(bite(at[i], 8.9));
    left.push([p[0] + nx * l, p[1] + ny * l]);
    right.push([p[0] + nx * r, p[1] + ny * r]);
  });
  const channel = [...left, ...right.reverse()];
  const shelves = difference(waterBand(w, ICE.reach), [channel]).filter((r) => r.length >= 3);
  return { shelves, channel };
}

/**
 * A height's given outline as sides, each with the edge its stretches give it (its edges field: [{ from, to, edge }]
 * by its outline's point numbers, running from one to the other in the outline's order, past the last point to the
 * first) or null for the height's own. given: its outline as placed (turned). Returns [{ a, b, style }].
 */
function sidesOf(f, given) {
  const n = given.length, style = new Array(n).fill(null);
  if (Array.isArray(f.edges) && Array.isArray(f.shape) && f.shape.length === n) {
    for (const x of f.edges) {
      if (!x || !EDGE_STYLES.includes(x.edge) || !Number.isInteger(x.from) || !Number.isInteger(x.to) || x.from < 0 || x.to < 0 || x.from >= n || x.to >= n || x.from === x.to) continue;
      for (let i = x.from; i !== x.to; i = (i + 1) % n) style[i] = x.edge;
    }
  }
  return given.map((a, i) => ({ a, b: given[(i + 1) % n], style: style[i] }));
}

/**
 * Each side of a level's final rings (rounded, or joined from several shapes) with the edge of the given side it lies
 * nearest: [[style or null for each side of ring k]]. Null when no given side has an edge of its own.
 */
function ringStyles(rings, sides) {
  if (!sides.some((x) => x.style)) return null;
  return rings.map((ring) => ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    let best = Infinity, style = null;
    for (const sd of sides) { const d = distanceToPath(m, [sd.a, sd.b]); if (d < best) { best = d; style = sd.style; } }
    return style;
  }));
}

/**
 * Whether a laid way is a sunken road's (its road's sunken feet, on any class but a street, whose houses front it at
 * the ground's level): the way the road itself became, not a district's streets.
 */
export const isSunken = (f, w) => f?.type === "road" && f.class !== "street" && w.id === f.id && Number.isFinite(f.sunken) && f.sunken > 0;

/** The most a sunken road climbs between two pieces of its cut as a walkable slope; a bigger step keeps the cut's edge. */
const CUT_RAMP = 10;

/**
 * Ways down into a sunken road (B3): every CUT_WAYS.every squares along it, starting half that in, both its faces a
 * walkable slope for CUT_WAYS.half squares either side (and a cliff's face more, for the notch its faces turn back
 * into), so the ground beside it and its floor are joined.
 */
export const CUT_WAYS = { every: 16, half: 1.2 };

/** How far along a path the point on it nearest p lies, in squares. */
function alongPath(path, p) {
  let best = Infinity, at = 0, run = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (L * L))), d = Math.hypot(ax + dx * t - p[0], ay + dy * t - p[1]);
    if (d < best) { best = d; at = run + t * L; }
    run += L;
  }
  return at;
}

/** The side of a ring nearest a point: its number (side i runs from point i to point i + 1). */
function nearestSide(ring, p) {
  let best = Infinity, at = 0;
  for (let i = 0; i < ring.length; i++) { const d = distanceToPath(p, [ring[i], ring[(i + 1) % ring.length]]); if (d < best) { best = d; at = i; } }
  return at;
}

/** Whether a point is in a level: inside an odd number of its rings (so a ring inside another is a hole). */
function inLevel(L, p) {
  let n = 0;
  for (const ring of L.rings) if (ring.length >= 3 && pointInPolygon(p, ring)) n++;
  return n % 2 === 1;
}

/**
 * A battle plan's rises and hollows as the ground they make, in the plan's order: [{ f (the first shape's feature), h,
 * style, rings (rounded unless straight), styles (each ring side's own edge, or null), joined (the features joined) }].
 * Heights of one height, edge and straightness that touch or overlap are one piece of ground: their outlines joined
 * before their corners are rounded, so no notch opens where they meet; the first of them names it (never past another
 * height between them in the plan's order that overlaps either, which would end up under or over the joined piece
 * wrongly). The plan check reads the same ground.
 */
export function heightGround(plan) {
  const heights = [];
  for (const f of plan.features.filter((x) => x?.type === "height" && x.shape)) {
    let given;
    try { given = shapeToPolygon(f.shape, f.rot ?? 0); } catch { continue; }
    if (!given || given.length < 3) continue;
    const h = Number.isFinite(f.height) ? f.height : 10;
    const style = EDGE_STYLES.includes(f.edge) ? f.edge : Math.abs(h) <= TERRAIN.tier ? "bank" : "cliff";
    heights.push({ f, given, h, style });
  }
  const sameGround = (a, b) => a.h === b.h && a.style === b.style && !!a.f.straight === !!b.f.straight;
  const meet = (a, b) => intersect(offset([a.given], 0.05), offset([b.given], 0.05)).length > 0;
  const groups = [];
  for (const H of heights) {
    const hi = heights.indexOf(H);
    const touching = groups.filter((g) => sameGround(g[0], H) && g.some((o) => meet(o, H)) && !heights.some((o, k) => k > heights.indexOf(g[0]) && k < hi && !g.includes(o) && (meet(o, H) || g.some((m) => meet(o, m)))));
    const merged = [H, ...touching.flat()];
    for (const g of touching) groups.splice(groups.indexOf(g), 1);
    groups.push(merged.sort((a, b) => heights.indexOf(a) - heights.indexOf(b)));
  }
  return groups.sort((a, b) => heights.indexOf(a[0]) - heights.indexOf(b[0])).map((g) => {
    const { f, h, style } = g[0];
    // (its outline: one shape's own, or the joined shapes' outer rings and holes)
    const outlines = g.length === 1 ? [g[0].given] : offset(union(offset(g.map((x) => x.given), 0.02)), -0.02).filter((r) => r.length >= 3);
    // (its corners rounded, as ground lies, unless the plan wants it straight: a quarry's cut, a built terrace)
    const rings = outlines.map((r) => (f.straight ? r : roundCorners(r, 2)));
    // (each side of its rings with the edge its nearest given side has: a stretch of its own, else the height's)
    const styles = ringStyles(rings, g.flatMap((x) => sidesOf(x.f, x.given)));
    return { f, h, style, rings, styles, joined: g.map((x) => x.f) };
  });
}

/**
 * The levels and edges of a battle plan's ground. plan: smoothed; items: the layout's so far (water as laid); sq:
 * feet a square; pick(id): a feature's random stream. Returns { levels: [{ id, from, name, rings, elevation, style,
 * rock, bed, water, waterClass, within, styles, cut, grade }], edges, elevAt(p), notes, ground } (within: the hollow a
 * stream's pool fills; styles: each side of each ring's own edge where a height's stretches give one; cut: a sunken
 * road's cut; grade: a band of smooth ground; ground: the smooth ground's slopes item, or null).
 */
export function terrainOf({ plan, items, sq, pick }) {
  const levels = [], notes = [];
  // (a height whose whole edge is a walkable slope is smooth ground: a mound in the ground's field, cut into bands
  // for elevation, under the plan's other heights (ground.mjs). Not one standing on a height of hard edges before it
  // in the plan (mostly within it), which it would end up under, nor a hollow a stream runs into, which it fills as
  // a pool)
  const all = heightGround(plan), smooth = [], hard = [];
  const streams = items.filter((i) => i.kind === "water" && Array.isArray(i.path) && i.path.length >= 2).map((w) => resample(w.path, 0.5));
  for (const x of all) {
    let ok = isSmooth(x);
    if (ok && x.h < 0 && streams.some((pts) => pts.some((p) => inLevel(x, p)))) ok = false;
    if (ok && hard.some((o) => ringsArea(intersect(o.rings, x.rings)) > 0.5 * ringsArea(x.rings))) ok = false;
    (ok ? smooth : hard).push(x);
  }
  const [W, H] = plan.size?.squares ?? [0, 0];
  const ground = smooth.length && W > 0 && H > 0 ? groundItem(smooth.map(({ f, h, rings }) => ({ id: f.id, name: f.name ?? null, rings, h })), W, H) : null;
  if (ground) levels.push(...bandLevels(ground));
  for (const { f, h, style, rings, styles, joined } of all.filter((x) => !smooth.includes(x))) {
    const rock = ROCKS.includes(f.rock) ? f.rock : pick(f.id).fork("rock").pick(ROCKS);
    // (a joined piece takes its rock and name from its first shape, and the first Climb DC any of them gives)
    const climbDC = joined.find((x) => x.climbDC != null)?.climbDC;
    // (a cliff's Climb DC when the plan gives one; a straight one is a cut or built face, harder to climb)
    levels.push({ id: f.id, from: f.id, name: f.name ?? null, rings, elevation: h, style, rock, bed: false, ...(climbDC != null ? { climbDC } : {}), ...(f.straight ? { built: true } : {}), ...(styles ? { styles } : {}), ...(joined.length > 1 ? { joined: joined.map((x) => x.id) } : {}) });
  }
  // A sunken road: a cut along its way, as deep as it says below the ground beside it, wide enough that its faces
  // stand outside the road. Where it runs onto a rise or into a hollow its floor goes up or down with the ground, a
  // piece of cut for each height it crosses, the road climbing a slope between them
  const byPlanId = new Map(plan.features.map((f) => [f.id, f]));
  const grounds = levels.slice();
  for (const w of items.filter((i) => i.kind === "way" && Array.isArray(i.path) && i.path.length >= 2)) {
    const f = byPlanId.get(w.from);
    const depth = isSunken(f, w) ? f.sunken : 0;
    if (!depth) continue;
    const style = depth <= TERRAIN.tier ? "bank" : "cliff";
    const width = (w.width ?? 1) + 2 * (edgeSpan({ drop: depth, style }) + 0.05);
    const band = waterBand({ path: w.path, width }, 0).filter((r) => r.length >= 3);
    if (!band.length) continue;
    const rock = pick(f.id).fork("rock").pick(ROCKS);
    // (the open ground first, then each height where it's the ground seen, top ones over those under them)
    const pieces = [{ e: 0, rings: grounds.length ? difference(band, grounds.flatMap((L) => L.rings)) : band }];
    grounds.forEach((L, k) => {
      const over = grounds.slice(k + 1).flatMap((x) => x.rings);
      const seen = over.length ? difference(L.rings, over) : L.rings;
      pieces.push({ e: L.elevation, rings: intersect(band, seen) });
    });
    // (its ways down: each side of its outline whose middle lies by one, beside the road, not across its ends)
    const total = alongPath(w.path, w.path.at(-1)), at = [];
    for (let d = CUT_WAYS.every / 2; d < total; d += CUT_WAYS.every) at.push(d);
    const half = (w.width ?? 1) / 2;
    // (a cliff's way down is a notch its faces turn back into: wider by a face either side, so the way stays open)
    const wayHalf = CUT_WAYS.half + (style === "cliff" ? edgeSpan({ drop: depth, style }) : 0);
    const waysOf = (rings) => rings.map((ring) => ring.map((p, i) => {
      const q = ring[(i + 1) % ring.length], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if (distanceToPath(m, w.path) < half) return null;
      const d = alongPath(w.path, m);
      return at.some((x) => Math.abs(x - d) <= wayHalf) ? "slope" : null;
    }));
    pieces.filter((pc) => pc.rings.some((r) => r.length >= 3)).forEach((pc, k) => {
      const rings = pc.rings.filter((r) => r.length >= 3), styles = waysOf(rings);
      levels.push({ id: k ? `${w.id}/cut${k + 1}` : `${w.id}/cut`, from: f.id, name: null, rings, elevation: pc.e - depth, style, rock, bed: false, cut: true, ...(styles.some((r) => r.some(Boolean)) ? { styles } : {}) });
    });
  }
  // (the ground a point stands on, before the beds: a stream through a rise is sunk below the rise)
  const top = (p, upto = levels.length) => { for (let k = upto - 1; k >= 0; k--) if (inLevel(levels[k], p)) return k; return -1; };
  const elevAt = (p) => { const k = top(p); return k < 0 ? 0 : levels[k].elevation; };
  const byId = new Map(plan.features.map((f) => [f.id, f]));
  const before = levels.length;
  for (const w of items.filter((i) => i.kind === "water" && Array.isArray(i.path) && i.path.length >= 2)) {
    const f = byId.get(w.from) ?? {};
    // (a pond, lake or sea drawn along a path, and a moat, lie at the ground's level: no bed)
    const depth = Number.isFinite(f.depth) ? f.depth : ({ stream: 5, river: 10, canal: 5 }[w.class] ?? 0);
    if (!(depth > 0)) continue;
    // (its bed below the lowest ground it runs over: through a rise a gorge; a hollow it passes takes the bed down
    // below it)
    const along = resample(w.path, 0.5), ks = along.map((p) => top(p, before));
    const under = ks.map((k) => (k < 0 ? 0 : levels[k].cut ? null : levels[k].elevation)).filter((e) => e !== null);
    const level = under.filter((e) => e >= 0);
    const base = level.length ? Math.min(...level) : under.length ? Math.min(...under) : 0;
    const style = EDGE_STYLES.includes(f.banks) ? f.banks : "bank";
    // (the bed: the water, a shelf of stones each side below a cliff, and the banks coming down to it)
    const rings = waterBand(w, shelfOf(style) + edgeSpan({ drop: depth, style }));
    if (!rings.length) continue;
    const rock = ROCKS.includes(f.rock) ? f.rock : pick(w.from ?? w.id).fork("rock").pick(ROCKS);
    levels.push({ id: `${w.id}/bed`, from: w.from ?? w.id, name: null, rings, elevation: base - depth, style, rock, bed: true, water: w.id, waterClass: w.class, ...(f.climbDC != null ? { climbDC: f.climbDC } : {}) });
    // (where it rises on a height above the ground it runs over, its source (its first end) there, its bed runs on top,
    // its depth below the height, and falls over the height's edge to the bed below; a stream that crosses a height,
    // in at one side and out at the other, or runs onto one downstream, cuts a gorge through it as above)
    const source = along[Math.min(4, along.length - 1)];
    for (const k of [...new Set(ks.filter((k) => k >= 0 && !levels[k].cut && !levels[k].grade && levels[k].elevation > base))].sort((a, b) => a - b)) {
      const L = levels[k];
      if (top(source, before) !== k) continue;
      const over = levels.slice(k + 1, before).flatMap((x) => x.rings);
      const seen = intersect(rings, over.length ? difference(L.rings, over) : L.rings).filter((r) => r.length >= 3);
      if (seen.length) levels.push({ id: `${w.id}/top-${L.id}`, from: w.from ?? w.id, name: null, rings: seen, elevation: L.elevation - depth, style, rock, bed: true, water: w.id, waterClass: w.class, ...(f.climbDC != null ? { climbDC: f.climbDC } : {}) });
    }
    // (each hollow it runs through fills as a pool its depth below the hollow's floor, the hollow's edge its shore;
    // inner hollows over outer ones, and only where it's the ground seen)
    // (where it crosses a sunken road, its bed sinks its depth below the cut's floor, the road crossing it there)
    for (const k of [...new Set(ks.filter((k) => k >= 0 && levels[k].cut))].sort((a, b) => a - b)) {
      const C = levels[k], seen = intersect(rings, C.rings).filter((r) => r.length >= 3);
      // (it falls into the cut on its upstream side; where it leaves downstream it can't climb, so that step is a bank:
      // under, how far along its path the piece lies)
      const along = seen.length ? alongPath(w.path, seen.flat().reduce((a, p) => [a[0] + p[0] / seen.flat().length, a[1] + p[1] / seen.flat().length], [0, 0])) : 0;
      if (seen.length) levels.push({ id: `${w.id}/under-${C.id}`, from: w.from ?? w.id, name: null, rings: seen, elevation: Math.min(base, C.elevation) - depth, style, rock, bed: true, water: w.id, waterClass: w.class, under: { path: w.path, at: along }, ...(f.climbDC != null ? { climbDC: f.climbDC } : {}) });
    }
    for (const k of [...new Set(ks.filter((k) => k >= 0 && !levels[k].cut && !levels[k].grade && levels[k].elevation < base))].sort((a, b) => a - b)) {
      const H = levels[k], over = levels.slice(k + 1, before).flatMap((x) => x.rings);
      const seen = over.length ? difference(H.rings, over) : H.rings.map((r) => r.map((p) => [...p]));
      if (!seen.length) continue;
      levels.push({ id: `${w.id}/pool-${H.id}`, from: w.from ?? w.id, name: null, rings: seen, elevation: H.elevation - depth, style: H.style, rock: H.rock, bed: true, water: w.id, waterClass: w.class, within: H.id, shore: base - (H.elevation - depth), ...(H.climbDC != null ? { climbDC: H.climbDC } : {}), ...(H.built ? { built: true } : {}) });
    }
  }
  return { levels, edges: edgesOf(levels), elevAt, notes, ground };
}

/** The ground some rings cover (a ring inside another a hole), in squares. */
function ringsArea(rings) {
  const area = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
  return rings.filter((r) => r.length >= 3).reduce((t, r) => t + (rings.filter((o) => o !== r && o.length >= 3 && pointInPolygon(r[0], o)).length % 2 ? -1 : 1) * area(r), 0);
}

/** Whether a height is smooth ground: its edge a slope all around (no stretch of its own a cliff or bank), not straight. */
export const isSmooth = (x) => x.style === "slope" && !x.f.straight && !(x.styles ?? []).some((r) => r.some((st) => st && st !== "slope"));

/**
 * The edges between levels: each level's outline walked every TERRAIN.sample squares, and wherever the ground either
 * side of it differs (and this level is the one seen on its inner side), a piece of edge, joined into runs of one drop
 * and style. A boundary two levels share is drawn once, by the higher one. A sunken road's cut's edges are marked cut.
 */
export function edgesOf(levels) {
  const topAt = (p) => { for (let k = levels.length - 1; k >= 0; k--) if (inLevel(levels[k], p)) return k; return -1; };
  const elev = (k) => (k < 0 ? 0 : levels[k].elevation);
  const nearRing = (k, p) => levels[k].rings.some((ring) => distanceToPath(p, [...ring, ring[0]]) < 0.08);
  const out = [];
  levels.forEach((L, li) => {
    // (smooth ground's bands have no edge: where a band meets another or the plain ground the ground just slopes on;
    // a height over a band draws the edge between them)
    if (L.grade) return;
    let n = 0;
    L.rings.forEach((ring, ri) => {
      if (ring.length < 3) return;
      const pts = resample([...ring, ring[0]], TERRAIN.sample);
      const segs = [];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
        if (len < 0.01) continue;
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], lf = [dy / len, -dx / len];
        const pl = [m[0] + lf[0] * 0.06, m[1] + lf[1] * 0.06], pr = [m[0] - lf[0] * 0.06, m[1] - lf[1] * 0.06];
        const kl = topAt(pl), kr = topAt(pr);
        const inside = inLevel(L, pl) ? kl : kr, outside = inLevel(L, pl) ? kr : kl;
        if (inside !== li || elev(kl) === elev(kr)) { segs.push(null); continue; }
        // (a lower level whose outline runs along a higher one's: the higher draws it)
        if (elev(outside) > L.elevation && outside >= 0 && nearRing(outside, m)) { segs.push(null); continue; }
        // (a step between two stretches of one stream's bed, as where it falls into a hollow: a fall across its water)
        let fall = L.bed && outside >= 0 && levels[outside].bed && levels[outside].water === L.water;
        // (a stream falls into the deeper piece where it crosses a sunken road only on its upstream side)
        const deep = fall ? [L, levels[outside]].find((x) => x.under) : null;
        if (deep) fall = alongPath(deep.under.path, m) < deep.under.at;
        // (a side with an edge of its own, from a height's stretches; between two pieces of a sunken road's cut, where
        // the ground under the road changes height, a slope the road climbs)
        let style = L.styles?.[ri]?.[nearestSide(ring, m)] ?? null;
        if (L.cut && outside >= 0 && levels[outside].cut && Math.abs(elev(kl) - elev(kr)) <= CUT_RAMP) style = "slope";
        segs.push({ a, b, hiLeft: elev(kl) > elev(kr), hi: Math.max(elev(kl), elev(kr)), lo: Math.min(elev(kl), elev(kr)), fall, style });
      }
      // Runs of pieces with one drop (a ring's last run joined to its first when they meet)
      const runs = [];
      let cur = null;
      for (const s of segs) {
        if (s && cur && cur.hi === s.hi && cur.lo === s.lo && cur.hiLeft === s.hiLeft && cur.fall === s.fall && cur.style === s.style) cur.pts.push(s.b);
        else { if (cur) runs.push(cur); cur = s ? { pts: [s.a, s.b], hi: s.hi, lo: s.lo, hiLeft: s.hiLeft, fall: s.fall, style: s.style } : null; }
      }
      if (cur) runs.push(cur);
      const closedAll = runs.length === 1 && segs.every(Boolean);
      if (runs.length > 1 && segs[0] && segs.at(-1)) {
        const f = runs[0], l = runs.at(-1);
        if (f.hi === l.hi && f.lo === l.lo && f.hiLeft === l.hiLeft && f.fall === l.fall && f.style === l.style && l !== f) { l.pts.push(...f.pts.slice(1)); runs.shift(); }
      }
      for (const r of runs) {
        // (a run a hair long: a spike in the outline, not an edge)
        if (r.pts.length < 2 || pathLength(r.pts) < 0.3) continue;
        const path = r.hiLeft ? r.pts : [...r.pts].reverse();
        // (a bed's bank deeper than TERRAIN.bankMost, where it cuts through higher ground, is a cliff)
        // (a pool's shore is its hollow's own edge, kept as the hollow has it)
        const style = r.style ?? (L.bed && !L.within && L.style === "bank" && r.hi - r.lo > TERRAIN.bankMost ? "cliff" : L.style);
        out.push({ kind: "edge", id: `${L.id}/edge${++n}`, from: L.from, path, closed: closedAll, drop: r.hi - r.lo, high: r.hi, low: r.lo, style, rock: L.rock, bed: L.bed, ...(r.fall ? { fall: true, water: L.water } : {}), ...(L.shore ? { shore: L.shore } : {}), ...(L.within ? { pool: L.id } : {}), ...(L.climbDC != null ? { climbDC: L.climbDC } : {}), ...(L.built ? { built: true } : {}), ...(L.cut ? { cut: true } : {}) });
      }
    });
  });
  return out;
}

/** A closed ring with its corners cut (Chaikin's method, `times` over): each corner becomes a curve. */
export function roundCorners(ring, times = 2) {
  let pts = ring;
  for (let t = 0; t < times; t++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    pts = out;
  }
  return pts;
}

/** The point halfway along a path, by its length. */
export function halfway(path) {
  let left = pathLength(path) / 2;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l >= left && l > 0) return [a[0] + ((b[0] - a[0]) * left) / l, a[1] + ((b[1] - a[1]) * left) / l];
    left -= l;
  }
  return [...path[path.length - 1]];
}

const pathLength = (p) => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; };

/** A path with its points spaced about `step` apart (its own points kept). */
export function resample(path, step) {
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(L / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/** A path moved d squares to its right (its low side, as edges run), each point along the mean of its sides' normals. */
export function shiftRight(path, d) {
  if (!d) return path.map((p) => [...p]);
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / L) * d, p[1] + (dx / L) * d];
  });
}

/**
 * Where a stream falls over a cliff it runs down through a gap in the cliff as a cascade (painted by the battle
 * style): the cliff turns down both sides of the gap (rampFlanks, as beside a ramp), and between them the stream steps
 * down through it, as wide as it is, its banks running on beside it. spill: how far past the cliff's face the cascade
 * runs, in squares; step: feet a step (a band of white water each); wander: how far each step's line wanders back and
 * forth across the stream, in squares; bow: how far the brink and each step curve downstream in the middle, where the
 * current runs fastest, as a share of the water's width (0.35 squares at most); flare: how far past its banks the water
 * spreads over the lower part of the drop, in squares.
 */
export const CASCADE = { spill: 0.6, step: 8, wander: 0.07, bow: 0.08, flare: 0.18 };

/** A path's length, and the point dist along it (its last point past its end). */
const lengthOf = (path) => path.reduce((n, q, i) => (i ? n + Math.hypot(q[0] - path[i - 1][0], q[1] - path[i - 1][1]) : 0), 0);
export function pointAlong(path, dist) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (dist <= L && L > 0) return [a[0] + ((b[0] - a[0]) * dist) / L, a[1] + ((b[1] - a[1]) * dist) / L];
    dist -= L;
  }
  return path.at(-1);
}

/**
 * Which way a fall's water runs through its gap, and how far: the stream's own way where it crosses the fall's
 * middle (so a stream crossing a cliff aslant runs down a gap as aslant as it), turned toward the low side, and the
 * cascade's run along it to reach past the face. e: the fall's edge; w: its water. Returns { down (unit), normal (the
 * fall's own low side, square to it at its middle), len }.
 */
export function fallFlow(e, w) {
  const L = lengthOf(e.path), p0 = pointAlong(e.path, L * 0.4), p1 = pointAlong(e.path, L * 0.6), m = pointAlong(e.path, L * 0.5);
  const ul = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, normal = [-(p1[1] - p0[1]) / ul, (p1[0] - p0[0]) / ul];
  let down = normal;
  if (Array.isArray(w?.path) && w.path.length >= 2) {
    let best = Infinity, dir = null;
    for (let i = 1; i < w.path.length; i++) { const d = distanceToPath(m, [w.path[i - 1], w.path[i]]); if (d < best) { best = d; dir = [w.path[i][0] - w.path[i - 1][0], w.path[i][1] - w.path[i - 1][1]]; } }
    const dl = dir ? Math.hypot(dir[0], dir[1]) : 0;
    if (dl > 0) { const f = [dir[0] / dl, dir[1] / dl], s = f[0] * normal[0] + f[1] * normal[1]; if (Math.abs(s) > 0.5) down = s > 0 ? f : [-f[0], -f[1]]; }
  }
  const cos = Math.max(0.5, down[0] * normal[0] + down[1] * normal[1]);
  return { down, normal, len: (edgeSpan(e) + CASCADE.spill) / cos };
}

/**
 * A ramp's flanks: where a cliff of the ground runs on in line into a ramp (a slope stretch of its edge) or into a
 * fall's gap, the battle style turns it at the gap's top and runs it down beside the gap, so a ramp stands out from
 * the cliff as a way up, not a gap cut in it, and a stream runs down through the cliff. edges: the layout's edges,
 * all of them (a tile's cliff finds its ramp off the tile); frozen: ids of frozen water, whose falls don't count;
 * waters: water items by id, for which way a fall's water runs; falls: if given, only these falls count (those with a
 * cascade). Returns a Map of each such cliff to { start, end }: each { corner, down (the way the flank runs, a unit
 * vector), span (its run, squares), notch (a sunken road's way down: the cut's cliff turns back into the high ground
 * beside it, facing in, down then the way back into it), wet (beside a fall's cascade) } or absent.
 */
export function rampFlanks(edges, { frozen = new Set(), waters = null, falls = null } = {}) {
  const land = (x) => !x.bed && !x.fall && !x.pool && !x.closed && Array.isArray(x.path) && x.path.length >= 2;
  const isFall = (x) => x.fall && !frozen.has(x.water) && !x.closed && Array.isArray(x.path) && x.path.length >= 2 && (!falls || falls.has(x));
  const ramps = edges.filter((x) => (x.style === "slope" && land(x)) || isFall(x)), out = new Map();
  if (!ramps.length) return out;
  for (const e of edges.filter((x) => x.style === "cliff" && land(x))) {
    const ends = {};
    for (const which of ["start", "end"]) {
      const run = which === "start" ? e.path : [...e.path].reverse(), p = run[0];
      for (const r of ramps) {
        const a = r.path[0], b = r.path.at(-1), L = Math.hypot(b[0] - a[0], b[1] - a[1]), atA = Math.hypot(a[0] - p[0], a[1] - p[1]) < 0.15;
        if (L < 0.5 || (!atA && Math.hypot(b[0] - p[0], b[1] - p[1]) >= 0.15)) continue;
        // (the ramp's way along its top, from its stretch next to the corner: a ramp the map's edge cuts off runs on
        // around the edge, and its whole chord would turn the flank askew)
        const from = atA ? r.path : [...r.path].reverse(), nx = from.find((x) => Math.hypot(x[0] - p[0], x[1] - p[1]) >= 0.8) ?? from.at(-1);
        const nl = Math.hypot(nx[0] - p[0], nx[1] - p[1]) || 1, along = atA ? [(nx[0] - p[0]) / nl, (nx[1] - p[1]) / nl] : [(p[0] - nx[0]) / nl, (p[1] - nx[1]) / nl];
        // (the cliff's way on from the corner, over its first square or so: in line with the ramp's top, not turned
        // as a gully's sides are)
        const q = run.find((x) => Math.hypot(x[0] - p[0], x[1] - p[1]) >= 0.8) ?? run.at(-1), ql = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        if (Math.abs(((q[0] - p[0]) * along[0] + (q[1] - p[1]) * along[1]) / ql) < 0.7) continue;
        // (a sunken road's way down is a notch: the cut's cliff turns back into the high ground beside it, facing in;
        // beside a fall, even one into a sunken road, the flank runs the way its water does)
        const notch = !r.fall && !!(e.cut || r.cut), flow = r.fall ? fallFlow(r, waters?.get(r.water)) : null;
        ends[which] = { corner: p, down: notch ? [along[1], -along[0]] : flow ? flow.down : [-along[1], along[0]], span: flow ? flow.len : edgeSpan(r), ...(notch ? { notch: true } : {}), ...(r.fall ? { wet: true } : {}) };
        break;
      }
    }
    // (a flank's rock reaches back along the cliff: a cliff too short for its flanks, a pillar between a ramp and a
    // fall, gets none, and stands as a plain short cliff)
    const flanked = (ends.start ? 1 : 0) + (ends.end ? 1 : 0), notches = (ends.start?.notch ? 1 : 0) + (ends.end?.notch ? 1 : 0);
    if (flanked && (notches === flanked || lengthOf(e.path) >= (flanked * edgeSpan(e)) / 2 + 1)) out.set(e, ends);
  }
  return out;
}

/**
 * Where a cliff's flank stands beside a ramp, a cascade or a notch: one outline each, from the corner down the gap's
 * run and out over the face, for keeping rocks and the like off them. Returns [outline, ...] in squares.
 */
export function flankZones(edges, opts) {
  const out = [];
  for (const [e, f] of rampFlanks(edges, opts)) for (const which of ["start", "end"]) {
    const c = f[which];
    if (!c) continue;
    // (a notch's floor between its walls too: the way down)
    const side = which === "start" ? [c.down[1], -c.down[0]] : [-c.down[1], c.down[0]], face = edgeSpan(e) + (c.notch ? 1.3 : 0.5);
    const at = (s, o) => [c.corner[0] + c.down[0] * s + side[0] * o, c.corner[1] + c.down[1] * s + side[1] * o];
    out.push([at(-0.2, -0.4), at(c.span + 0.3, -0.4), at(c.span + 0.3, face), at(-0.2, face)]);
  }
  return out;
}
