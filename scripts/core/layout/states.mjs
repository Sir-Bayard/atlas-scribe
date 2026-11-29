/**
 * States of one place: the same battle map in another state, so scenes made from one
 * plan in two states line up exactly. A plan's state changes only what stands on the ground it lays out, from its own
 * stream of the seed, after everything else is laid: the ground, the ways, the buildings' footprints and the trees
 * stay where they were.
 *
 * - Ruined: roofs fallen in and upper floors gone, breaches in walls with rubble spilled both sides, doors gone, most
 *   furniture and goods gone, weeds inside, no fire lit and no lamp.
 * - Burned: as ruined, and a wooden building's walls mostly burned away (a stone one's stand, sooted), charred beams
 *   where its roof came down, scorched ground around it and the trees beside it burned bare.
 * - Flooded (2 ft) and deep flood (5 ft): water over the ground outside the buildings, up to that depth, a rise above
 *   it dry.
 * - Market day: stalls along the ways and in the open ground, with carts and goods; quiet: stalls, awnings and carts
 *   taken in.
 *
 * Pure: items in, changed in place. All sizes in squares.
 */
import { rng } from "../rng.mjs";
import { pointInPolygon, distanceToPath } from "../geom.mjs";
import { footprint } from "./battle.mjs";
import { deckOf } from "../height.mjs";
import { union, difference, bands } from "../lots/poly.mjs";
import { FLOORS } from "./rooms.mjs";

/** The states a plan can be in, the first the default. */
export const STATES = ["intact", "ruined", "burned", "flooded", "deep", "market", "quiet"];

/** How each state reads in a scene's name and the dialog. */
export const STATE_NAMES = { intact: "Intact", ruined: "Ruined", burned: "Burned", flooded: "Flooded", deep: "Deep Flood", market: "Market Day", quiet: "Quiet" };

/**
 * How much of each: a ruin's breach chance on a wall long enough, a breach's length, how much furniture and goods are
 * left, rubble stones a square of floor and at a breach, weeds a square; a fire's wooden walls left standing, charred
 * beams a building, its scorch's reach and the reach at which a tree burns; a flood's depths in feet; a market's
 * stalls' spacing along a way and their most.
 */
export const STATE = {
  ruin: { breach: 0.4, longest: 1.2, len: [0.9, 2.2], inner: 0.35, furniture: 0.3, goods: 0.3, rubble: 0.08, spill: [3, 6], weeds: 0.05 },
  burn: { wood: 0.25, beams: [2, 4], beam: 3.2, scorch: 1.4, trees: 2.5, furniture: 0 },
  flood: { flooded: 2, deep: 5 },
  market: { step: 3, most: 18, room: 1.3 },
};

/** The battle map sites each state is for (a brief asking another site for one is told, and the map stays intact). */
export const STATE_SITES = {
  ruined: ["roadside", "street", "castle"], burned: ["roadside", "street", "castle"],
  flooded: ["wilderness", "roadside", "street", "camp", "castle", "cave", "dungeon", "tower", "mine"], deep: ["wilderness", "roadside", "street", "camp", "castle", "cave", "dungeon", "mine", "tower"],
  market: ["roadside", "street", "camp", "castle"], quiet: ["roadside", "street", "camp", "castle"],
};

const MOVABLE_GOODS = new Set(["barrel", "crate", "sacks", "pots", "firewood", "planks", "rack", "cogs", "hay", "trough"]);
const MARKET = new Set(["stall", "stall-long", "cart", "wagon"]);
const WOOD = new Set(["wood", "timber"]);

/**
 * Puts a battle layout's items into the plan's state, in place. ctx: { plan, W, H, notes }. Returns the state applied
 * ("intact" when none).
 */
export function applyState(items, { plan, W, H, notes }) {
  const state = STATES.includes(plan?.state) ? plan.state : "intact";
  if (state === "intact") return state;
  const r = rng(plan.seed ?? 0, "state", state);
  // (a state with nothing to change on this map is said, not pretended)
  const none = (what) => { notes?.push({ level: "info", id: null, message: `${STATE_NAMES[state]}: this map has no ${what}, so it's as it was.` }); return state; };
  if ((state === "ruined" || state === "burned") && !items.some((i) => i.kind === "building")) return none("buildings");
  if (state === "market" && !items.some((i) => i.kind === "way" && !i.faint)) return none("roads or streets for stalls");
  if (state === "ruined" || state === "burned") ruin(items, r, state === "burned", notes);
  else if (state === "flooded" || state === "deep") flood(items, W, H, STATE.flood[state], notes);
  else if (state === "market") market(items, r, W, H, notes);
  else if (state === "quiet") quiet(items, notes);
  return state;
}

/** A polygon cut by the line through p across u: the part on u's side when keep > 0, else the other. */
function halfPlane(poly, p, u, keep) {
  const side = (q) => ((q[0] - p[0]) * u[0] + (q[1] - p[1]) * u[1]) * keep;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) { const t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

/** A wall from a to b split at t0 and t1 along it (squares): [before, breach, after], each with its own clip. */
function splitWall(w, t0, t1) {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L];
  const P = (t) => [w.a[0] + u[0] * t, w.a[1] + u[1] * t];
  const p0 = P(t0), p1 = P(t1);
  const clipped = (keep, p) => (Array.isArray(w.clip) && w.clip.length >= 3 ? halfPlane(w.clip, p, u, keep) : undefined);
  return [
    { ...w, b: p0, corner: [w.corner?.[0] ?? false, false], clip: clipped(-1, p0) },
    { type: "breach", a: p0, b: p1, inward: w.inward },
    { ...w, a: p1, corner: [false, w.corner?.[1] ?? false], clip: clipped(1, p1) },
  ];
}

/** The piece of a wall from t0 to t1 along it, still a wall, its clip cut to it. */
function pieceOf(w, t0, t1) {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L];
  const P = (t) => [w.a[0] + u[0] * t, w.a[1] + u[1] * t], p0 = P(t0), p1 = P(t1);
  const clip = Array.isArray(w.clip) && w.clip.length >= 3 ? halfPlane(halfPlane(w.clip, p0, u, 1), p1, u, -1) : undefined;
  return { ...w, a: p0, b: p1, corner: [t0 < 1e-6 && (w.corner?.[0] ?? false), t1 > L - 1e-6 && (w.corner?.[1] ?? false)], clip };
}

/** Ruined, or burned: roofs, upper floors, breaches, rubble, weeds, and for a fire charred beams, scorch and bare trees. */
function ruin(items, r, burned, notes) {
  const R = STATE.ruin, B = STATE.burn;
  const add = [], drop = new Set();
  const buildings = items.filter((i) => i.kind === "building");
  const groups = new Map();
  for (const b of buildings) { const k = b.group ?? b.id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
  // (every roof fallen in: no roof tile, the inside open to the sky; the roofs-only neighbors of a street map too)
  for (const b of buildings) { b.roofless = true; delete b.roofed; delete b.chimney; }
  // (upper floors gone, and the stairs up to them; a cellar stays with its stairs down, cut to it; a castle wall's
  // flights up to its walk stay, with the walk)
  for (const i of items) {
    if (i.kind === "interior" && (i.floor ?? 0) > 0) drop.add(i);
    if (i.kind === "stairs" && Array.isArray(i.floors) && !Array.isArray(i.levels) && i.floors[1] > 0) { if (i.floors[0] < 0) i.floors = [i.floors[0], 0]; else drop.add(i); }
    if (i.kind === "smoke" || i.kind === "awning") drop.add(i);
    if (i.kind === "prop" && (i.class === "stall" || i.class === "stall-long")) drop.add(i);
    if (i.kind === "prop" && MOVABLE_GOODS.has(i.class) && r.next() > R.goods) drop.add(i);
  }
  const ways = items.filter((i) => i.kind === "way" && Array.isArray(i.path));
  const stones = (cx, cy, spread, n, id) => { for (let k = 0; k < n; k++) add.push({ kind: "prop", id: `${id}-${k + 1}`, from: "state", class: "rock", x: cx + r.range(-spread, spread), y: cy + r.range(-spread, spread), rot: r.int(360), variant: r.int(8), scale: 0.3 + r.next() * 0.25 }); };
  for (const sh of items.filter((i) => i.kind === "shell" && Array.isArray(i.walls))) {
    const wasClosed = !!sh.closed;
    sh.ruined = true; delete sh.roofed; delete sh.closed;
    const wood = WOOD.has(sh.material);
    const out = [];
    let k = 0;
    for (const w of sh.walls) {
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      // (a door burned or rotted away: an open doorway)
      if (w.type === "door") { out.push({ type: "doorway", a: w.a, b: w.b, inward: w.inward }); continue; }
      if (w.type !== "wall") { out.push(burned && wood ? { type: "breach", a: w.a, b: w.b, inward: w.inward } : w); continue; }
      // (a wooden wall burned away but for a stub here and there; any other wall breached now and then)
      if (burned && wood) {
        if (r.next() < B.wood && L > 0.8) {
          const t = r.range(0, L - 0.6), [before] = splitWall(w, t, t + 0.6), [, , after] = splitWall(w, t, t + 0.6);
          out.push({ type: "breach", a: w.a, b: before.b, inward: w.inward }, { ...pieceOf(w, t, t + 0.6), charred: true }, { type: "breach", a: after.a, b: w.b, inward: w.inward });
        } else out.push({ type: "breach", a: w.a, b: w.b, inward: w.inward });
        continue;
      }
      if (L >= R.longest && r.next() < R.breach) {
        const len = Math.min(L - 0.4, r.range(R.len[0], R.len[1])), t0 = r.range(0.2, L - 0.2 - len);
        const [a, gap, b] = splitWall(w, t0, t0 + len);
        out.push(a, gap, b);
        const m = [(gap.a[0] + gap.b[0]) / 2, (gap.a[1] + gap.b[1]) / 2], n = R.spill[0] + r.int(R.spill[1] - R.spill[0] + 1);
        stones(m[0], m[1], len / 2, n, `${sh.id}/spill${++k}`);
      } else out.push(w);
    }
    // (a roofs-only neighbor, opened now, has no door: its longest wall onto open ground breached in the middle when no
    // breach fell on one, so its empty rooms can be reached; a wall shared with the next house in a row isn't one)
    const span = (w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    // (onto open ground; onto a street, near it, better still: a yard behind may be walled all around)
    const outside = (w) => {
      const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], L = span(w), n = [-(w.b[1] - w.a[1]) / L, (w.b[0] - w.a[0]) / L];
      return [1, -1].map((k) => [m[0] + n[0] * k * 0.7, m[1] + n[1] * k * 0.7]).find((q) => !(Array.isArray(sh.ring) && pointInPolygon(q, sh.ring)) && !buildings.some((b) => pointInPolygon(q, footprint(b))));
    };
    const ontoOpen = (w) => !!outside(w);
    const ontoStreet = (w) => { const q = outside(w); return !!q && ways.some((x) => distanceToPath(q, x.path) < (x.width ?? 2) / 2 + 2.5); };
    const by = ways.length && out.some((w) => w.type === "wall" && span(w) >= R.longest && ontoStreet(w)) ? ontoStreet : ontoOpen;
    // (a breach of two squares or so, which crosses a square's side whichever way the wall runs)
    if (wasClosed && !out.some((w) => (w.type === "breach" || w.type === "doorway") && span(w) >= 1.8 && by(w))) {
      const long = out.filter((w) => w.type === "wall" && span(w) >= R.longest && by(w)).sort((a, b) => span(b) - span(a))[0];
      if (long) { const L = span(long), len = Math.min(L - 0.4, 2), t0 = (L - len) / 2; out.splice(out.indexOf(long), 1, ...splitWall(long, t0, t0 + len)); }
    }
    sh.walls = out.filter((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 0.02);
    if (burned) sh.sooted = true;
    // (a wooden building burned to its sills casts next to no shadow)
    if (burned && wood) for (const b of groups.get(sh.group) ?? []) b.razed = true;
  }
  // (walls between rooms: some gone; most of the furniture taken or broken up)
  for (const it of items.filter((i) => i.kind === "interior" && !drop.has(i))) {
    it.walls = it.walls.flatMap((w) => (w.type === "door" ? [{ ...w, type: "doorway" }] : w.type === "wall" && (burned || r.next() < R.inner) ? [{ ...w, type: "breach" }] : [w]));
    it.furniture = it.furniture.filter(() => r.next() < (burned ? B.furniture : R.furniture));
  }
  for (const [g, parts] of groups) {
    for (const b of parts) {
      const f = footprint(b), area = (b.len ?? 1) * (b.dep ?? 1);
      // (rubble on the floor, weeds coming up through it)
      const n = Math.round(area * R.rubble), wn = burned ? 0 : Math.round(area * R.weeds);
      for (let k = 0; k < n + wn; k++) {
        const u = r.range(-0.4, 0.4) * (b.len ?? 1), v = r.range(-0.4, 0.4) * (b.dep ?? 1), a = ((b.rot ?? 0) * Math.PI) / 180;
        const p = [b.cx + u * Math.cos(a) - v * Math.sin(a), b.cy + u * Math.sin(a) + v * Math.cos(a)];
        if (!pointInPolygon(p, f)) continue;
        if (k < n) add.push({ kind: "prop", id: `${b.id}/rubble${k + 1}`, from: "state", class: "rock", x: p[0], y: p[1], rot: r.int(360), variant: r.int(8), scale: 0.3 + r.next() * 0.3 });
        else add.push({ kind: "prop", id: `${b.id}/weed${k + 1}`, from: "state", class: r.next() < 0.5 ? "fern" : "bush", x: p[0], y: p[1], rot: r.int(360), variant: r.int(8), scale: 0.6 + r.next() * 0.3 });
      }
      if (!burned) continue;
      // (the roof's beams come down charred across the floor)
      const nb = B.beams[0] + r.int(B.beams[1] - B.beams[0] + 1);
      for (let k = 0; k < nb; k++) {
        const u = r.range(-0.3, 0.3) * (b.len ?? 1), v = r.range(-0.3, 0.3) * (b.dep ?? 1), a = ((b.rot ?? 0) * Math.PI) / 180;
        const along = r.next() < 0.5, span = along ? (b.len ?? 2) : (b.dep ?? 2);
        add.push({ kind: "prop", id: `${b.id}/beam${k + 1}`, from: "state", class: "log", charred: true, x: b.cx + u * Math.cos(a) - v * Math.sin(a), y: b.cy + u * Math.sin(a) + v * Math.cos(a), rot: (b.rot ?? 0) + (along ? 0 : 90) + r.range(-25, 25), variant: r.int(4), size: Math.max(1.2, Math.min(B.beam, span * r.range(0.4, 0.7))) });
      }
    }
    if (burned) add.push({ kind: "scorch", id: `${g}/scorch`, from: "state", rings: union(parts.map((b) => footprint(b))), reach: B.scorch });
  }
  // (after a fire, the trees beside a building burned bare and black)
  if (burned) {
    const feet = buildings.map(footprint);
    for (const t of items.filter((i) => i.kind === "tree")) if (feet.some((f) => pointInPolygon([t.x, t.y], f) || f.some((p, i) => distanceToPath([t.x, t.y], [p, f[(i + 1) % f.length]]) < B.trees))) t.charred = true;
  }
  // (no fire lit and no lamp: a lamp or candle inside goes with the furniture, one outside, a campfire, a brazier or a
  // lamp post, stands cold; the plan's own lights stay as the plan has them)
  const feetAll = buildings.map(footprint);
  for (const l of items.filter((i) => i.kind === "light" && i.class !== "plan" && Array.isArray(i.at))) {
    if (feetAll.some((f) => pointInPolygon(l.at, f)) || (l.floor ?? 0) !== 0) drop.add(l); else l.cold = true;
  }
  for (let k = items.length - 1; k >= 0; k--) if (drop.has(items[k])) items.splice(k, 1);
  items.push(...add);
  notes?.push({ level: "info", id: null, message: burned ? "Burned: roofs and upper floors gone, wooden walls burned away, charred beams and scorched ground; no fire or lamp lit." : "Ruined: roofs and upper floors gone, walls breached, rubble and weeds inside; no fire or lamp lit." });
}

/**
 * Flooded: water over the ground outside the buildings, as deep as depth feet over the base ground; a rise as high as
 * the water stays dry, a hollow lies deeper under it. Kept off the buildings, walls (a castle's curtain, a town's or a
 * yard's stone wall, a palisade), bridges' decks and a cave's or dungeon's solid rock (only its floor floods). Its
 * rings (the regions' water) leave out the water already there, which keeps its own; its paint covers that too, so
 * the flood lies over a stream's channel. A fire or lamp at the ground under the water goes out.
 */
function flood(items, W, H, depth, notes) {
  const map = [[0, 0], [W, 0], [W, H], [0, H]];
  // (a dungeon of levels floods level by level, each over its own floor)
  const below = [...new Set(items.filter((i) => i.kind === "rock" && i.sublevel).map((i) => i.floor))].sort((a, b) => b - a);
  for (const f of below) {
    const rk = items.filter((i) => i.kind === "rock" && i.floor === f && Array.isArray(i.ring) && i.ring.length >= 3);
    const drySub = rk.flatMap((r) => difference([r.ring], (r.holes ?? []).filter((h) => h.length >= 3)));
    const paint = drySub.length ? difference([map], union(drySub)) : [map];
    if (!paint.length) continue;
    items.push({ kind: "flood", id: `state/flood-level${1 - f}`, from: "state", rings: paint, paint, depth, floor: f, sublevel: true });
    const wetHere = (p) => paint.filter((r) => pointInPolygon(p, r)).length % 2 === 1;
    // (its lights low enough, over that floor's own height, put out)
    for (const l of items.filter((i) => i.kind === "light" && Array.isArray(i.at) && i.floor === f && (i.elevation ?? f * FLOORS.height) - f * FLOORS.height < depth)) if (wetHere(l.at)) l.cold = true;
  }
  const dry = [];
  for (const L of items.filter((i) => i.kind === "level" && !i.bed && (i.elevation ?? 0) >= depth)) dry.push(...L.rings.filter((r) => r.length >= 3));
  for (const b of items.filter((i) => i.kind === "building")) dry.push(footprint(b));
  for (const w of items.filter((i) => i.kind === "wall" && Array.isArray(i.path) && i.path.length >= 2 && i.class !== "cliff")) dry.push(...bands([{ path: w.path, half: Math.max(0.25, (w.thickness ?? 0.45) / 2) }]));
  for (const c of items.filter((i) => i.kind === "crossing" && i.class !== "ford" && Array.isArray(i.at))) dry.push(deckOf(c));
  for (const rk of items.filter((i) => i.kind === "rock" && !i.sublevel && Array.isArray(i.ring) && i.ring.length >= 3)) dry.push(...difference([rk.ring], (rk.holes ?? []).filter((h) => h.length >= 3)));
  const water = [];
  for (const w of items.filter((i) => i.kind === "water")) {
    if (Array.isArray(w.path) && w.path.length >= 2) water.push(...bands([{ path: w.path, half: Math.max(...(Array.isArray(w.widths) ? w.widths : [w.width ?? 1])) / 2 }]));
    else if (Array.isArray(w.poly) && w.poly.length >= 3) water.push(w.poly);
  }
  const paint = dry.length ? difference([map], union(dry)) : [map];
  if (!paint.length) return;
  const rings = water.length ? difference(paint, union(water)) : paint;
  items.push({ kind: "flood", id: "state/flood", from: "state", rings, paint, depth });
  // (its fires and lamps on the ground put out: the plan's own too, if under water)
  const wet = (p) => paint.filter((r) => pointInPolygon(p, r)).length % 2 === 1;
  for (const l of items.filter((i) => i.kind === "light" && Array.isArray(i.at) && !(i.floor > 0) && !(i.floor < 0 && below.length) && (i.elevation ?? 0) < depth)) if (wet(l.at)) l.cold = true;
  // (under the ground there's no building: the water lies over the floor)
  const under = items.some((i) => i.kind === "rock"), built = items.some((i) => i.kind === "building");
  const how = depth >= 5 ? " (deep enough to swim)" : " (difficult terrain; deeper over a hollow)";
  notes?.push({ level: "info", id: null, message: under && !built ? `Flooded: water ${depth} ft deep over the floor${below.length ? " of every level" : ""}${how}.` : `Flooded: water ${depth} ft deep over the ground outside the buildings${how}; the buildings' floors stay dry.` });
}

/**
 * Market day: stalls (and now and then a cart) set out where there's room: on a wide street's paving along its sides,
 * leaving a lane down its middle, beside a narrower way off its edge, and in rows across a square.
 */
function market(items, r, W, H, notes) {
  const M = STATE.market;
  const ways = items.filter((i) => i.kind === "way" && !i.faint && Array.isArray(i.path) && i.path.length >= 2);
  const squares = items.filter((i) => i.kind === "surface" && (i.class === "square" || i.class === "plaza" || i.class === "market") && Array.isArray(i.poly));
  const feet = items.filter((i) => i.kind === "building").map(footprint);
  const water = items.filter((i) => i.kind === "water");
  const lines = items.filter((i) => (i.kind === "boundary" || i.kind === "wall" || i.kind === "edge") && Array.isArray(i.path) && i.path.length >= 2);
  const doors = items.filter((i) => i.kind === "shell" && Array.isArray(i.walls)).flatMap((sh) => sh.walls.filter((w) => w.type === "door" || w.type === "doorway").map((w) => [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]));
  const taken = items.filter((i) => (i.kind === "prop" || i.kind === "tree") && Number.isFinite(i.x)).map((p) => [p.x, p.y]);
  // (an awning's cloth over the street, as a box out from its wall; the worn paths people walk)
  const awnings = items.filter((i) => i.kind === "awning" && Array.isArray(i.a)).map((aw) => [aw.a, aw.b, [aw.b[0] + aw.out[0] * aw.reach, aw.b[1] + aw.out[1] * aw.reach], [aw.a[0] + aw.out[0] * aw.reach, aw.a[1] + aw.out[1] * aw.reach]]);
  const worn = items.filter((i) => i.kind === "worn" && Array.isArray(i.path) && i.path.length >= 2);
  // (clear ground for a stall at p: off buildings, water, walls, doors, awnings, worn paths and other things; on a way
  // only where allowed)
  const clear = (p, onWay) => p[0] > 1 && p[1] > 1 && p[0] < W - 1 && p[1] < H - 1
    && !feet.some((f) => pointInPolygon(p, f) || f.some((q, i) => distanceToPath(p, [q, f[(i + 1) % f.length]]) < 0.7))
    && !water.some((w) => (w.path ? distanceToPath(p, w.path) < (w.width ?? 1) / 2 + M.room : w.poly && pointInPolygon(p, w.poly)))
    && !lines.some((l) => distanceToPath(p, l.path) < M.room)
    && !doors.some((d) => Math.hypot(p[0] - d[0], p[1] - d[1]) < 1.6)
    && !taken.some(([x, y]) => Math.hypot(p[0] - x, p[1] - y) < M.room)
    && !awnings.some((q) => pointInPolygon(p, q) || q.some((a, i) => distanceToPath(p, [a, q[(i + 1) % 4]]) < 0.9))
    && !worn.some((w) => distanceToPath(p, w.path) < (w.width ?? 0.9) / 2 + 0.8)
    && (onWay || !ways.some((w) => distanceToPath(p, w.path) < (w.width ?? 1) / 2 + 0.6));
  let n = 0;
  const put = (p, rot, cls) => {
    items.push({ kind: "prop", id: `state/market-${++n}`, from: "state", class: cls, x: p[0], y: p[1], rot: Math.round(((rot % 360) + 360) % 360), variant: r.int(12) });
    taken.push(p);
  };
  const pick = () => (r.next() < 0.15 ? "cart" : r.next() < 0.3 ? "stall-long" : "stall");
  for (const w of ways) {
    // (a street wide enough keeps a lane two squares wide down its middle, stalls on its paving either side; a
    // narrower way has them beside it)
    const wide = (w.width ?? 1) >= 3.6, off = wide ? (w.width ?? 1) / 2 - 0.8 : (w.width ?? 1) / 2 + 1.1;
    let t = r.range(0, M.step);
    for (let i = 1; i < w.path.length && n < M.most; i++) {
      const a = w.path[i - 1], b = w.path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-6) continue;
      const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (; t < L && n < M.most; t += M.step) {
        for (const side of r.next() < 0.5 ? [-1, 1] : [1, -1]) {
          const p = [a[0] + u[0] * t - u[1] * off * side, a[1] + u[1] * t + u[0] * off * side];
          if (!clear(p, wide)) continue;
          // (its front toward the way's middle)
          put(p, (Math.atan2(u[1], u[0]) * 180) / Math.PI + (side > 0 ? 180 : 0), pick());
          break;
        }
      }
      t -= L;
    }
  }
  // (rows across each square, a stall every step, facing alternate ways)
  for (const sq of squares) {
    const xs = sq.poly.map((p) => p[0]), ys = sq.poly.map((p) => p[1]);
    for (let y = Math.min(...ys) + 1.5, row = 0; y < Math.max(...ys) - 1; y += M.step * 0.8, row++) for (let x = Math.min(...xs) + 1.5; x < Math.max(...xs) - 1 && n < M.most + 8; x += M.step * 0.75) {
      const p = [x, y];
      if (!pointInPolygon(p, sq.poly) || sq.poly.some((q, i) => distanceToPath(p, [q, sq.poly[(i + 1) % sq.poly.length]]) < 1.2) || !clear(p, true)) continue;
      put(p, row % 2 ? 180 : 0, r.next() < 0.3 ? "stall-long" : "stall");
    }
  }
  // (goods by about half of them)
  for (const st of items.filter((i) => i.from === "state" && /^stall/.test(i.class ?? ""))) {
    if (r.next() > 0.5) continue;
    const a = ((st.rot + 90) * Math.PI) / 180, q = [st.x + Math.cos(a) * 1.1, st.y + Math.sin(a) * 1.1];
    if (clear(q, true)) { items.push({ kind: "prop", id: `${st.id}-goods`, from: "state", class: ["crate", "sacks", "barrel", "pots"][r.int(4)], x: q[0], y: q[1], rot: r.int(360), variant: r.int(12) }); taken.push(q); }
  }
  notes?.push({ level: "info", id: null, message: n ? `Market day: ${n} stalls and carts set out along the ways${squares.length ? " and in the square" : ""}.` : "Market day: there was no room for stalls." });
}

/** Quiet: stalls, carts and awnings taken in. */
function quiet(items, notes) {
  let n = 0;
  for (let k = items.length - 1; k >= 0; k--) {
    const i = items[k];
    // (a stall, an awning, and a cart or wagon pulled in at a curb to sell from: a camp's or an inn's wagons stay)
    if (i.kind === "awning" || (i.kind === "prop" && (i.class === "stall" || i.class === "stall-long" || (MARKET.has(i.class) && /\/dress-\d+$/.test(i.id ?? ""))))) { items.splice(k, 1); n++; }
  }
  notes?.push({ level: "info", id: null, message: n ? `Quiet: ${n} stalls, carts and awnings taken in.` : "Quiet: there were no stalls, carts or awnings to take in." });
}
