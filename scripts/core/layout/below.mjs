/**
 * AtlasScribe's places under a battle map, on the level below the ground (floor -1, with the cellars): a sewer under
 * every road its plan marks, and a crypt reaching out from under a temple past its walls.
 *
 * A sewer: a stone tunnel under the road's middle, a channel of water down its middle with a walkway either side; it
 * runs on off the map's edges. A manhole in the street every so often, its ladder down to a walkway; a cellar close
 * by the street broken through to it by a short passage, a door at the cellar's end.
 *
 * A crypt: its hall under the temple's floor (laid as the building's cellar), and through a door in the hall's back
 * wall a gallery of burial niches, an ossuary off one side and a tomb at its end.
 *
 * Squares are the plan's. Pure.
 */
import { pointInPolygon, distanceToPath, pointsAlong, polygonsOverlap } from "../geom.mjs";
import { bands, difference, intersect, union, offset, area } from "../lots/poly.mjs";
import { rng } from "../rng.mjs";
import { boxAt } from "./castle.mjs";
import { footprint } from "./battle.mjs";
import { PROP_ROOM } from "./street.mjs";

/**
 * Sizes in squares. A sewer's tunnel (half its width), its channel (half), how far apart its manholes are, how far a
 * cellar may be from it to be broken through, a passage's width; a crypt's gallery (its length's least and most, its
 * width), its tomb and its ossuary (across and along), and the room kept from other cellars and the map's edge.
 */
export const BELOW = { tunnel: 1.5, channel: 0.5, manholes: 10, link: 4.5, passage: 1.2, gallery: [4.5, 9], galleryWide: 3, tomb: [5, 5], ossuary: [3, 3], keep: 0.6, edge: 1 };

const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => [r3(p[0]), r3(p[1])];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
/** Points every step along a path, by the distance walked along it (not a point a segment). */
const everyAlong = (path, step) => {
  const out = [];
  let left = step;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = left;
    while (t <= L) { out.push([a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]); t += step; }
    left = t - L;
  }
  return out;
};
const biggest = (polys) => polys.reduce((a, p) => (!a || area(p) > area(a) ? p : a), null);
/** The walls along a polygon's sides, but those keep() refuses (a map edge's, a cellar wall's). */
const outline = (poly, keep = () => true) => poly.map((a, k) => ({ type: "wall", a: pt(a), b: pt(poly[(k + 1) % poly.length]) })).filter((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 1e-3 && keep(w));

/**
 * The places under the map: its sewers and its crypts. items: the layout's (buildings, interiors, roads laid); W, H:
 * the map; seed: the plan's; notes: the layout's.
 */
export function belowWorks(items, W, H, seed, notes = []) {
  crypts(items, W, H, seed, notes);
  sewers(items, W, H, seed, notes);
}

/** The ground a cellar or a crypt already takes on the level below: each floor -1 interior's rooms, joined. */
const takenBelow = (items) => items.filter((i) => i.kind === "interior" && i.floor === -1).flatMap((i) => i.rooms.map((r) => r.poly));

function sewers(items, W, H, seed, notes) {
  const roads = items.filter((i) => i.kind === "way" && i.sewer && Array.isArray(i.path) && i.path.length >= 2);
  if (!roads.length) return;
  const map = [[0, 0], [W, 0], [W, H], [0, H]];
  const feet = items.filter((i) => i.kind === "building" && !i.shipKind).map((b) => footprint(b));
  const r = rng(seed ?? 1, "sewer");
  // The tunnel: under each road's middle, clear of the buildings above (their cellars), on the map
  const half = (w) => Math.max(1.2, Math.min(BELOW.tunnel, (w.width ?? 3) / 2));
  let tunnel = intersect(bands(roads.map((w) => ({ path: w.path, half: half(w) }))), [map]);
  if (feet.length) tunnel = difference(tunnel, offset(feet, 0.15));
  // (and of a crypt reaching out under the ground)
  const crypts = items.filter((i) => i.kind === "interior" && i.below === "crypt").flatMap((i) => i.rooms.map((q) => q.poly));
  if (crypts.length) tunnel = difference(tunnel, offset(crypts, 0.8));
  tunnel = tunnel.filter((p) => area(p) > 4);
  if (!tunnel.length) { notes.push({ level: "info", id: roads[0].from ?? roads[0].id, message: "No room for a sewer under the street: its houses stand over all of it." }); return; }
  const channel = intersect(bands(roads.map((w) => ({ path: w.path, half: BELOW.channel }))), tunnel);

  // Cellars broken through: a building's cellar near enough, by a short passage from its wall straight to the tunnel
  // (a crypt's hall stays sealed from it)
  const cellars = items.filter((i) => i.kind === "interior" && i.floor === -1 && !i.below && !i.crypt && Array.isArray(i.outer));
  const cryptRooms = items.filter((i) => i.kind === "interior" && i.below === "crypt").flatMap((i) => i.rooms.map((q) => q.poly));
  const passages = [], links = [];
  const inTunnel = (p) => tunnel.some((q) => pointInPolygon(p, q));
  for (const it of cellars) {
    const sh = items.find((i) => i.kind === "shell" && i.group === it.group);
    if (!sh) continue;
    let best = null;
    for (const e of ringSides(sh.ring, ringMid(sh.ring))) {
      if (e.L < BELOW.passage + 1.2) continue;
      const { u, n } = e;
      for (let t = 0.6 + BELOW.passage / 2; t <= e.L - 0.6 - BELOW.passage / 2 + 1e-9; t += 0.25) {
        const p = [e.a[0] + u[0] * t, e.a[1] + u[1] * t];
        // (not where a wall between its rooms meets the outer wall: the doorway would open into two rooms)
        if (it.walls.some((w) => [w.a, w.b].some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < BELOW.passage / 2 + 0.35))) continue;
        let d = null;
        for (let s = 0.3; s <= BELOW.link; s += 0.1) if (inTunnel([p[0] + n[0] * s, p[1] + n[1] * s])) { d = s; break; }
        if (d != null && (!best || d < best.d)) best = { it, w: e.w, p, u, n, d };
      }
    }
    if (!best) continue;
    const { p, u, n, d } = best, hw = BELOW.passage / 2, len = d + 0.4;
    const box = [[p[0] - u[0] * hw, p[1] - u[1] * hw], [p[0] + u[0] * hw, p[1] + u[1] * hw], [p[0] + u[0] * hw + n[0] * len, p[1] + u[1] * hw + n[1] * len], [p[0] - u[0] * hw + n[0] * len, p[1] - u[1] * hw + n[1] * len]].map(pt);
    // (clear of every other building above, and of the passages already cut)
    if (feet.some((f) => polygonsOverlap(f, box) && !pointInPolygon(p, offset([f], 0.3)[0] ?? f)) || passages.some((q) => polygonsOverlap(q, box)) || cryptRooms.some((q) => polygonsOverlap(q, box))) continue;
    passages.push(box);
    links.push(best);
  }

  const rooms = biggest(tunnel) ? union([...tunnel, ...passages]) : [];
  const cellarWalls = links.map((l) => l.w);
  // (no wall where the tunnel runs off the map, nor across a passage's end at its cellar, whose door is there)
  const onEdge = (w) => [0, 1].some((ax) => [0, ax ? H : W].some((v) => Math.abs(w.a[ax] - v) < 0.02 && Math.abs(w.b[ax] - v) < 0.02));
  const atCellar = (w) => cellarWalls.some((cw) => distanceToPath(mid(w.a, w.b), [cw.a, cw.b]) < 0.05);
  const walls = rooms.flatMap((poly) => outline(poly, (w) => !onEdge(w) && !atCellar(w)));
  for (const l of links) cutDoor(l.it, l.p, l.u, BELOW.passage);

  // Manholes: in the street over a walkway, every so often along it, clear of the map's edge, a building and each other
  const stairs = [], props = [], lights = [], furniture = [];
  for (const w of roads) {
    const along = pointsAlong(w.path, 0.5);
    let since = BELOW.manholes * (0.4 + 0.3 * r.next());
    for (let k = 1; k < along.length; k++) {
      since += Math.hypot(along[k][0] - along[k - 1][0], along[k][1] - along[k - 1][1]);
      if (since < BELOW.manholes) continue;
      const u = norm([along[k][0] - along[k - 1][0], along[k][1] - along[k - 1][1]]), side = r.chance(0.5) ? 1 : -1;
      const c = pt([along[k][0] - u[1] * side * (BELOW.channel + 0.5), along[k][1] + u[0] * side * (BELOW.channel + 0.5)]);
      if (c[0] < BELOW.edge + 1 || c[1] < BELOW.edge + 1 || c[0] > W - BELOW.edge - 1 || c[1] > H - BELOW.edge - 1) continue;
      const box = boxAt(c, u, 1, 0.6);
      if (!box.every((q) => rooms.some((poly) => pointInPolygon(q, poly))) || channel.some((q) => polygonsOverlap(q, box))) continue;
      if (stairs.some((s) => Math.hypot(s.at[0] - c[0], s.at[1] - c[1]) < BELOW.manholes * 0.6)) continue;
      if (items.some((i) => i.kind === "prop" && Number.isFinite(i.x) && Math.hypot(i.x - c[0], i.y - c[1]) < 0.6 + (PROP_ROOM[i.class] ?? 0.6))) continue;
      const n = stairs.length + 1;
      stairs.push({ kind: "stairs", id: `sewer/ladder${n}`, from: w.from ?? w.id, group: "sewer", at: c, rot: r3((Math.atan2(u[1], u[0]) * 180) / Math.PI), len: 1, width: 0.6, floors: [-1, 0], material: "stone", painted: true, ladder: true, manhole: true, box });
      props.push({ kind: "prop", id: `sewer/manhole${n}`, from: w.from ?? w.id, class: "manhole", x: c[0], y: c[1], rot: 0, variant: r.int(4) });
      // (daylight down its shaft: none at night, as a cave mouth's)
      lights.push({ kind: "light", id: `sewer/shaft${n}`, from: w.from ?? w.id, class: "shaft", at: c, floor: -1, prop: null });
      since = 0;
    }
  }
  // (a drain's grate in the walkway here and there; a cache of crates by a cellar's passage)
  for (const poly of tunnel) for (const q of everyAlong(poly.concat([poly[0]]), 6)) {
    const p = pt(q);
    const inward = rooms.some((x) => pointInPolygon(p, x));
    if (!inward || onMapEdge(p, W, H) || channel.some((x) => pointInPolygon(p, x) || distanceToPath(p, [...x, x[0]]) < 0.6) || stairs.some((s) => Math.hypot(s.at[0] - p[0], s.at[1] - p[1]) < 1.5)) continue;
    if (r.chance(0.4)) furniture.push({ f: "grate", x: p[0], y: p[1], rot: 0, variant: r.int(4) });
  }
  for (const l of links) {
    const q = pt([l.p[0] + l.n[0] * (l.d + 0.9) + l.u[0] * 1.1, l.p[1] + l.n[1] * (l.d + 0.9) + l.u[1] * 1.1]);
    if (rooms.some((x) => pointInPolygon(q, x)) && !channel.some((x) => distanceToPath(q, [...x, x[0]]) < 0.7 || pointInPolygon(q, x)) && r.chance(0.6)) furniture.push({ f: "crate", x: q[0], y: q[1], rot: r.int(4) * 90, variant: r.int(8) });
  }
  items.push({ kind: "interior", id: "sewer", from: roads[0].from ?? roads[0].id, group: "sewer", use: "sewer", below: "sewer", floor: -1,
    rooms: rooms.map((poly) => ({ kind: "sewer", poly: poly.map(pt), floor: "stone", private: false })), walls, thickness: 0.35, material: "stone", furniture,
    channel: channel.map((poly) => poly.map(pt)), passages });
  items.push(...stairs, ...props, ...lights);
  if (links.length) notes.push({ level: "info", id: roads[0].from ?? roads[0].id, message: `The sewer under the street runs past ${links.length === 1 ? "a cellar" : `${links.length} cellars`} broken through to it, a door at the cellar's end.` });
}

const onMapEdge = (p, W, H) => p[0] < BELOW.edge || p[1] < BELOW.edge || p[0] > W - BELOW.edge || p[1] > H - BELOW.edge;

/**
 * A door cut in a cellar's outer walls at p, width wide, along u: the wall pieces on that line cut back from it (its
 * windows above don't split a cellar's wall, but its pieces still end where they did), its furniture kept clear.
 */
function cutDoor(it, p, u, width) {
  const half = Math.min(width, 1.2) / 2;
  const d0 = pt([p[0] - u[0] * half, p[1] - u[1] * half]), d1 = pt([p[0] + u[0] * half, p[1] + u[1] * half]);
  const along = (q) => (q[0] - p[0]) * u[0] + (q[1] - p[1]) * u[1], off = (q) => Math.abs((q[0] - p[0]) * u[1] - (q[1] - p[1]) * u[0]);
  const out = [];
  for (const w of it.outer) {
    if (off(w.a) > 0.02 || off(w.b) > 0.02) { out.push(w); continue; }
    const [sa, sb] = [along(w.a), along(w.b)];
    if (Math.max(sa, sb) <= -half + 1e-6 || Math.min(sa, sb) >= half - 1e-6) { out.push(w); continue; }
    // (the piece's parts either side of the door)
    const at = (t) => pt([p[0] + u[0] * t, p[1] + u[1] * t]);
    const lo = Math.min(sa, sb), hi = Math.max(sa, sb), fwd = sb >= sa;
    // (a piece cut at the door: no corner at its cut end, and no clip of the whole piece's)
    const cut = (piece, end) => { const { clip, ...rest } = piece; void clip; return w.corner ? { ...rest, corner: end === "a" ? [false, w.corner[1]] : [w.corner[0], false] } : rest; };
    if (lo < -half - 1e-3) out.push(fwd ? cut({ ...w, b: at(-half) }, "b") : cut({ ...w, a: at(-half) }, "a"));
    if (hi > half + 1e-3) out.push(fwd ? cut({ ...w, a: at(half) }, "a") : cut({ ...w, b: at(half) }, "b"));
  }
  out.push({ type: "door", a: d0, b: d1, below: true });
  it.outer = out;
  it.furniture = it.furniture.filter((f) => Math.hypot(f.x - p[0], f.y - p[1]) > 1.4);
}

/** A ring's sides: { a, b, L, u, n, m } (n outward, away from c). */
const ringSides = (ring, c) => ring.map((a, k) => {
  const b = ring[(k + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  let n = [-u[1], u[0]];
  const m = mid(a, b);
  if ((m[0] - c[0]) * n[0] + (m[1] - c[1]) * n[1] < 0) n = [-n[0], -n[1]];
  return { a, b, L, u, n, m, w: { a, b } };
});
const ringMid = (ring) => ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);

function crypts(items, W, H, seed, notes) {
  for (const it of items.filter((i) => i.kind === "interior" && i.floor === -1 && i.crypt && Array.isArray(i.outer))) {
    const sh = items.find((i) => i.kind === "shell" && i.group === it.group), b = items.find((i) => i.kind === "building" && (i.group ?? i.id) === it.group);
    if (!sh || !b) continue;
    const r = rng(seed ?? 1, "crypt", it.group);
    const c = ringMid(sh.ring);
    // (its front door's side: the crypt reaches out the other way first, then to either side)
    const front = (sh.walls ?? []).find((w) => w.type === "door" && w.side === "front");
    const fdir = front ? norm([mid(front.a, front.b)[0] - c[0], mid(front.a, front.b)[1] - c[1]]) : null;
    const hallWalls = ringSides(sh.ring, c).filter((e) => e.L >= BELOW.galleryWide + 0.6);
    // (not where the hall's stairs come down: its door kept a square and more from them)
    const st = items.find((i) => i.kind === "stairs" && i.group === it.group && Array.isArray(i.box));
    const clearOfStairs = (m) => !st || !pointInPolygon(m, offset([st.box], 1.2)[0] ?? st.box);
    // (each wall, its gallery from its middle or slid along it to clear the stairs)
    const order = hallWalls.flatMap((e) => [0, 1.5, -1.5, 3, -3].filter((t) => Math.abs(t) + BELOW.galleryWide / 2 <= e.L / 2 - 0.3).map((t) => ({ ...e, m: [e.m[0] + e.u[0] * t, e.m[1] + e.u[1] * t] }))).filter((e) => clearOfStairs(e.m)).sort((p, q) => (fdir ? p.n[0] * fdir[0] + p.n[1] * fdir[1] - (q.n[0] * fdir[0] + q.n[1] * fdir[1]) : 0));
    // (it may run under the houses around: only their cellars, and the map's edge, stop it)
    const taken = takenBelow(items).filter((p) => !it.rooms.some((x) => x.poly === p));
    // (and a sewer's tunnel to come, under its roads)
    const sewerRoads = items.filter((i) => i.kind === "way" && i.sewer && Array.isArray(i.path) && i.path.length >= 2);
    if (sewerRoads.length) taken.push(...bands(sewerRoads.map((w) => ({ path: w.path, half: BELOW.tunnel + 0.4 }))));
    const map = [[BELOW.edge, BELOW.edge], [W - BELOW.edge, BELOW.edge], [W - BELOW.edge, H - BELOW.edge], [BELOW.edge, H - BELOW.edge]];
    let laid = null;
    for (const o of order) {
      for (const len of [9, 8, 7, 6, 5, BELOW.gallery[0]].filter((x) => x <= BELOW.gallery[1] && x >= BELOW.gallery[0])) {
        if (laid) break;
        const plan = cryptPlan(o, len, r.chance(0.5) ? 1 : -1);
        const all = [plan.gallery, plan.tomb, plan.ossuary];
        if (all.every((p) => p.every((q) => pointInPolygon(q, map))) && !all.some((p) => taken.some((t) => polygonsOverlap(offset([p], BELOW.keep)[0] ?? p, t)))) laid = { o, ...plan };
        else {
          // (the ossuary on the gallery's other side)
          const flip = cryptPlan(o, len, -plan.side);
          const all2 = [flip.gallery, flip.tomb, flip.ossuary];
          if (all2.every((p) => p.every((q) => pointInPolygon(q, map))) && !all2.some((p) => taken.some((t) => polygonsOverlap(offset([p], BELOW.keep)[0] ?? p, t)))) laid = { o, ...flip };
        }
      }
      if (laid) break;
    }
    const who = b.name ?? "The temple";
    if (!laid) { notes.push({ level: "info", id: b.from ?? b.id, message: `${who}: no room under the ground around it for its crypt's galleries, so its crypt is its hall alone.` }); continue; }
    const { o, gallery, tomb, ossuary, ossuaryDoor, at } = laid;
    cutDoor(it, at, o.u, BELOW.passage);
    const rooms = [{ kind: "gallery", poly: gallery, floor: "stone", private: false }, { kind: "tomb", poly: tomb, floor: "stone", private: false }, { kind: "ossuary", poly: ossuary, floor: "stone", private: false }];
    const joined = union(laid.joins);
    const atHall = (w) => distanceToPath(mid(w.a, w.b), [o.w.a, o.w.b]) < 0.05;
    // (its outline's walls, but where it meets the hall, whose door is there; the ossuary's doorway left open)
    const wallsOut = joined.flatMap((poly) => outline(poly, (w) => !atHall(w)));
    const [g0, g1] = ossuaryDoor;
    // (the wall between the gallery and the ossuary, its doorway left open; the tomb opens off the gallery's end)
    const { u: ou, n: on } = o, side = laid.side, gw = BELOW.galleryWide / 2, G = laid.frame;
    const walls = [...wallsOut, { type: "wall", a: G(laid.s0, side * gw), b: g0 }, { type: "wall", a: g1, b: G(laid.s1, side * gw) }];
    // (a piece with its back to a wall facing d: its turn)
    const backTo = (d) => r3((Math.atan2(d[0], -d[1]) * 180) / Math.PI);
    const furniture = [];
    // (burial niches down both sides of the gallery; the tomb in its chamber's middle, an altar at its far wall; bones
    // in the ossuary)
    for (let s = 1.2; s <= laid.len - 0.9; s += 1.9) for (const sd of [-1, 1]) {
      const p = G(s, sd * (gw - 0.25));
      if (sd === side && Math.hypot(p[0] - mid(g0, g1)[0], p[1] - mid(g0, g1)[1]) < 1.6) continue;
      furniture.push({ f: "niche", x: p[0], y: p[1], rot: backTo([ou[0] * sd, ou[1] * sd]), variant: r.int(4) });
    }
    const t = G(laid.len + BELOW.tomb[1] / 2, 0);
    furniture.push({ f: "sarcophagus", x: t[0], y: t[1], rot: r3((Math.atan2(on[1], on[0]) * 180) / Math.PI + 90), variant: r.int(4), tomb: true });
    const al = G(laid.len + BELOW.tomb[1] - 0.55, 0);
    furniture.push({ f: "altar", x: al[0], y: al[1], rot: backTo(on), variant: r.int(4) });
    const om = laid.ossuaryMid;
    for (const [dx, dy] of [[-0.8, -0.7], [0.8, 0.6], [-0.7, 0.8], [0.9, -0.8]]) {
      const p = G(om[0] + dx * 0.9, om[1] + dy * 0.9);
      if (pointInPolygon(p, ossuary) && Math.hypot(p[0] - mid(g0, g1)[0], p[1] - mid(g0, g1)[1]) > 1.1) furniture.push({ f: "bones", x: p[0], y: p[1], rot: r.int(360), variant: r.int(4) });
    }
    items.push({ kind: "interior", id: `${it.group}/crypt`, from: it.from, group: `${it.group}/crypt`, use: "crypt", below: "crypt", floor: -1, rooms, walls, thickness: 0.35, material: "stone", furniture });
  }
}

/**
 * A crypt's rooms out from a hall's wall o ({ w, L, u, n, m }): the gallery len long from the wall's middle, the tomb
 * at its end, the ossuary off the gallery's side (1 or -1) with its doorway; and the frame they're laid in.
 */
function cryptPlan(o, len, side) {
  const { u, n, m } = o, gw = BELOW.galleryWide / 2, [tw, tl] = BELOW.tomb, [ow, ol] = BELOW.ossuary;
  // (the frame: s out from the hall's wall, t across, +t along the wall's own way)
  const G = (s, t) => pt([m[0] + n[0] * s + u[0] * t, m[1] + n[1] * s + u[1] * t]);
  const rect = (s0, s1, t0, t1) => [G(s0, t0), G(s1, t0), G(s1, t1), G(s0, t1)];
  const gallery = rect(0, len, -gw, gw);
  const tomb = rect(len, len + tl, -tw / 2, tw / 2);
  const s0 = Math.max(1.3, len * 0.3), s1 = s0 + ol;
  const ossuary = side > 0 ? rect(s0, s1, gw, gw + ow) : rect(s0, s1, -gw - ow, -gw);
  const dm = (s0 + s1) / 2, ossuaryDoor = [G(dm - 0.6, side * gw), G(dm + 0.6, side * gw)];
  // (the pieces as they're joined into one outline: with a strip across each joint, inside both pieces, so edges
  // rounded apart on a turned building still meet and no outline steps out past either)
  const nw = Math.min(gw, tw / 2);
  const joins = [gallery, tomb, ossuary, rect(len - 0.1, len + 0.1, -nw, nw), side > 0 ? rect(s0, s1, gw - 0.1, gw + 0.1) : rect(s0, s1, -gw - 0.1, -gw + 0.1)];
  return { gallery, tomb, ossuary, joins, ossuaryDoor, side, len, s0, s1, at: G(0, 0), frame: G, ossuaryMid: [dm, side * (gw + ow / 2)] };
}
