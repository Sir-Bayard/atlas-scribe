/**
 * A tower of its own on a battle map: a watchtower, a wizard's tower, a lighthouse, a
 * bell tower or a prison tower, round, square or many-sided, thick-walled, its floors one above another (each a level
 * of the scene, ten feet apart), a cellar under some, and one stair through all of them (painted curling around a round
 * or many-sided tower's wall, FA's flight against a square one's back wall, the same on every floor). Its top by its
 * use: an open roof inside battlements (a watchtower's, with its signal brazier; a prison's), a lantern room of glass
 * with a gallery around it under a cone (a lighthouse's), a belfry open on four sides (a bell tower's), or a top room
 * under a cone (a wizard's observatory). Now and then a balcony off a floor, an outside stair up to a door on the
 * second floor (and no door on the ground), its top floors fallen (the floor left on top open to the sky, its wall
 * breached, rubble at its foot), or a bridge across to a second tower.
 *
 * Laid out after the castle works and before the shells, as they are (castle.mjs): each tower gets its shell, an
 * interior for every floor and its stairs, and is marked castle so buildingShells and buildingInteriors leave it.
 * Its plan building carries towerUse (TOWER_USES), floors (above the ground floor), cellar, top, balcony (the floor
 * with one), outerStair, fallen (how many floors from the top) and bridge ({ to: the other tower's id, floor }). Pure.
 */
import { pointInPolygon, polygonsOverlap, shapeToPolygon, distanceToPath } from "../geom.mjs";
import { rng } from "../rng.mjs";
import { sides, atLength, lengthAt, ringWalls, boxAt, alongWalls } from "./castle.mjs";

/**
 * The tower's sizes, in squares: its walls' thickness (a small one's thinner), the stair's width, a balcony's length
 * along the wall and depth out from it, an outside stair's top landing, a bridge's width, a roof's parapet, a lantern
 * room's glass, how far its rubble spills; floors: the most and the least above the ground floor.
 */
export const TOWER = { wall: 1, smallWall: 0.8, stair: 1.05, balcony: [3, 1.5], landing: 1.2, bridge: 2, parapet: 0.55, glass: 0.25, rubble: [6, 10], floors: [2, 7] };

/** What a tower can be for: a watchtower, a wizard's tower, a lighthouse, a bell tower, a prison tower. */
export const TOWER_USES = ["watch", "wizard", "lighthouse", "bell", "prison"];
/** Its tops: an open roof inside battlements, a lantern room, a belfry, a top room under a cone (or pyramid). */
export const TOWER_TOPS = ["roof", "lantern", "belfry", "cone"];

/** By its use, when its plan doesn't say: its floors above the ground floor, its top, whether it has a cellar. */
export const TOWER_BY_USE = {
  watch: { up: 3, top: "roof", cellar: false },
  wizard: { up: 4, top: "cone", cellar: true },
  lighthouse: { up: 4, top: "lantern", cellar: false },
  bell: { up: 3, top: "belfry", cellar: false },
  prison: { up: 3, top: "roof", cellar: true },
};

/**
 * Each floor by its use: the ground floor, the floors between (taken in turn going up), the top floor, an open roof,
 * and a cellar. kind: what the room is; floor: its floor (stone, wood, earth); want: furniture along its walls; center:
 * a piece in its middle (a lighthouse's lamp, a belfry's bell, a wizard's telescope, a summoning circle, a brazier);
 * cells: a prison floor, cells along its far side behind bars.
 */
const PROGRAM = {
  watch: {
    ground: { kind: "store", floor: "stone", want: ["barrel", "barrel", "crate", "crate", "weapon.rack"] },
    middle: [
      { kind: "bunks", floor: "wood", want: ["bed.single", "bed.single", "bed.single", "chest", "chest"] },
      { kind: "mess", floor: "wood", want: ["table.square", "stool", "stool", "barrel", "chest"] },
    ],
    top: { kind: "armory", floor: "wood", want: ["weapon.rack", "weapon.rack", "armor.stand", "chest", "crate"] },
    roof: { kind: "roof", floor: "stone", want: ["crate"], center: "brazier" },
    cellar: { kind: "store", floor: "earth", want: ["barrel", "barrel", "barrel", "crate", "crate"] },
  },
  wizard: {
    ground: { kind: "hall", floor: "stone", want: ["bench", "chest", "shelf"] },
    middle: [
      { kind: "library", floor: "wood", want: ["shelf", "shelf", "shelf", "shelf", "desk", "chair"] },
      { kind: "laboratory", floor: "stone", want: ["table.work", "table.work", "shelf.goods", "shelf.goods", "barrel", "chest"] },
      { kind: "bedroom", floor: "wood", want: ["bed", "wardrobe", "chest", "desk"] },
      { kind: "study", floor: "wood", want: ["desk", "chair", "shelf", "shelf", "chest"] },
    ],
    top: { kind: "observatory", floor: "wood", want: ["desk", "chair", "chest"], center: "telescope" },
    roof: { kind: "roof", floor: "stone", want: ["chest"], center: "telescope" },
    cellar: { kind: "vault", floor: "stone", want: ["chest", "chest", "shelf.goods", "barrel"], center: "circle" },
  },
  lighthouse: {
    ground: { kind: "store", floor: "stone", want: ["barrel", "barrel", "barrel", "crate", "crate"] },
    middle: [
      { kind: "keeper", floor: "wood", want: ["bed.single", "table.square", "chair", "chest", "shelf"] },
      { kind: "store", floor: "wood", want: ["barrel", "barrel", "crate", "shelf.goods"] },
    ],
    top: { kind: "lantern", floor: "stone", want: [], center: "lamp.great" },
    roof: { kind: "roof", floor: "stone", want: [] },
    cellar: { kind: "store", floor: "earth", want: ["barrel", "barrel", "crate"] },
  },
  bell: {
    ground: { kind: "hall", floor: "stone", want: ["bench", "bench", "chest"] },
    middle: [
      { kind: "ringing room", floor: "wood", want: ["bench", "chest"] },
      { kind: "store", floor: "wood", want: ["crate", "crate", "barrel"] },
    ],
    top: { kind: "belfry", floor: "wood", want: [], center: "bell" },
    roof: { kind: "roof", floor: "stone", want: [] },
    cellar: { kind: "store", floor: "earth", want: ["crate", "barrel"] },
  },
  prison: {
    ground: { kind: "guardroom", floor: "stone", want: ["table.square", "stool", "stool", "weapon.rack", "chest"] },
    middle: [{ kind: "cells", floor: "stone", want: ["stool"], cells: true }],
    top: { kind: "warden", floor: "wood", want: ["desk", "chair", "bed.single", "chest", "weapon.rack"] },
    roof: { kind: "roof", floor: "stone", want: ["crate"] },
    cellar: { kind: "oubliette", floor: "earth", want: [], cells: true },
  },
};

const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => [r3(p[0]), r3(p[1])];
const deg = (a) => (a * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;
const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const mid = (poly) => poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]);
/** The ring's full length around. */
const around = (ring) => sides(ring).at(-1).s1;
/** How far apart two places around a ring are, the short way. */
const apart = (s, t, P) => Math.abs((((s - t) % P) + P * 1.5) % P - P / 2);

/** A polygon cut by the line through p square to n: the part on n's side (keep 1) or the other (keep -1). */
function half(poly, p, n, keep = 1) {
  const side = (q) => ((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1]) * keep;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) { const t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out.map(pt);
}

/** Where a ray from p along d leaves a convex polygon: its distance, or 0. */
function rayOut(poly, p, d) {
  let best = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], e = [b[0] - a[0], b[1] - a[1]];
    const den = d[0] * e[1] - d[1] * e[0];
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - p[0]) * e[1] - (a[1] - p[1]) * e[0]) / den, u = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den;
    if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.max(best, t);
  }
  return best;
}

/** Where the line through p along d crosses a convex polygon: its two ends, or null. */
function chord(poly, p, d) {
  const a = rayOut(poly, p, d), b = rayOut(poly, p, [-d[0], -d[1]]);
  return a > 0 && b > 0 ? [pt([p[0] - d[0] * b, p[1] - d[1] * b]), pt([p[0] + d[0] * a, p[1] + d[1] * a])] : null;
}

/**
 * A many-sided tower's outline: a regular polygon of n sides around [cx, cy], its corners R out, a flat side square to
 * its front (a quarter turn on from its turn, rot, in degrees).
 */
export function manySided(cx, cy, R, n, rot = 0) {
  const front = (rot ?? 0) + 90;
  return Array.from({ length: n }, (_, k) => { const t = rad(front + ((k + 0.5) * 360) / n); return pt([cx + R * Math.cos(t), cy + R * Math.sin(t)]); });
}

/**
 * A tower's outline and rings: its shape (round, square or many-sided, a flat side to its front), its front (where its
 * door faces: the building's turn, a quarter on), its wall's thickness, and its outline in from the outside by any
 * depth.
 */
function geometry(b) {
  const a = rad(b.rot ?? 0), u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]], c = [b.cx, b.cy];
  const shape = b.round ? (Number.isInteger(b.sides) && b.sides >= 5 ? "many" : "round") : "square";
  const R = Math.min(b.len, b.dep) / 2, n = b.sides ?? 8;
  const TW = R < 3 ? TOWER.smallWall : TOWER.wall;
  const front = deg(Math.atan2(v[1], v[0]));
  const outline = (inset) => {
    if (shape === "round") return shapeToPolygon({ circle: [c[0], c[1], R - inset] }, 0, 32).map(pt);
    if (shape === "square") return boxAt(c, u, b.len - 2 * inset, b.dep - 2 * inset);
    // (a regular polygon, a flat side square to its front: its corners half a side either way of the front)
    const ap = R * Math.cos(Math.PI / n) - inset;
    return manySided(c[0], c[1], ap / Math.cos(Math.PI / n), n, b.rot ?? 0);
  };
  // (the circle that fits inside its floor, which a curling stair keeps to)
  const inR = shape === "square" ? Math.min(b.len, b.dep) / 2 - TW : shape === "many" ? R * Math.cos(Math.PI / n) - TW : R - TW;
  // (the directions square to its sides, a square's or a many-sided one's: a door goes in the middle of a side)
  const normals = shape === "round" ? null : Array.from({ length: shape === "square" ? 4 : n }, (_, k) => front + (k * 360) / (shape === "square" ? 4 : n));
  const ring = outline(TW / 2);
  /** An angle (degrees) moved to the middle of the nearest side, for a square or many-sided tower. */
  const snap = (a) => (normals ? normals.reduce((best, x) => (Math.abs(apartDeg(x, a)) < Math.abs(apartDeg(best, a)) ? x : best), normals[0]) : a);
  /** Where around the ring a ray out from the middle at an angle crosses it. */
  const sAt = (a) => { const d = [Math.cos(rad(a)), Math.sin(rad(a))], t = rayOut(ring, c, d); return lengthAt(ring, [c[0] + d[0] * t, c[1] + d[1] * t]); };
  return { c, u, v, shape, R, TW, front, foot: outline(0), ring, floor: outline(TW), inR, outline, normals, snap, sAt, sOf: (dir) => sAt(snap(deg(Math.atan2(dir[1], dir[0])))) };
}
/** The signed difference between two angles in degrees, -180 to 180. */
function apartDeg(a, b) { return ((((a - b) % 360) + 540) % 360) - 180; }

/**
 * The tower on the battle map: shell, interiors, stairs and the rest for every building with a towerUse. W, H: the map;
 * seed: the plan's; notes: the layout's. Returns how many were built.
 */
export function towerWorks(items, W, H, seed, notes = []) {
  const towers = items.filter((i) => i.kind === "building" && TOWER_USES.includes(i.towerUse));
  if (!towers.length) return 0;
  const geo = new Map(towers.map((b) => [b, geometry(b)]));
  const plans = new Map();
  // Each tower's floors: above the ground floor by its plan or its use (two to seven), those fallen from the top (the
  // top one left standing), its top, a roof over the top floor when it's open, a cellar
  for (const b of towers) {
    const by = TOWER_BY_USE[b.towerUse];
    const up = Math.max(TOWER.floors[0], Math.min(TOWER.floors[1], Number.isInteger(b.floors) ? b.floors : by.up));
    const fallen = Math.max(0, Math.min(up - 1, Number.isInteger(b.fallen) ? b.fallen : 0));
    const T = up - fallen;
    let top = TOWER_TOPS.includes(b.top) ? b.top : by.top;
    if (fallen) top = "open";
    const roof = top === "roof" ? T + 1 : null;
    const cellar = typeof b.cellar === "boolean" ? b.cellar : by.cellar;
    plans.set(b, { up, fallen, T, top, roof, cellar, ops: new Map(), extra: new Map(), walls: new Map() });
  }
  const r = rng(seed ?? 1, "tower");
  const say = (b, level, message) => notes.push({ level, id: b.from ?? b.id, message });
  const who = (b) => b.name ?? "The tower";

  // A bridge across to another tower: a door in each at that floor, facing the other, and the walk between them with a
  // railing down each side (on the first tower's floor)
  for (const b of towers.filter((x) => x.bridge && typeof x.bridge === "object")) {
    const o = towers.find((x) => x !== b && (x.id === b.bridge.to || x.from === b.bridge.to));
    const P = plans.get(b), k = Number.isInteger(b.bridge.floor) ? b.bridge.floor : 1;
    if (!o) { say(b, "warning", `${who(b)}: the tower its bridge goes to isn't on the map, so it has no bridge.`); continue; }
    // (one bridge between two towers: the other's back to this one is left out)
    if (o.bridged?.to === b.id) continue;
    const below = (X) => X.T - (X.top === "lantern" || X.top === "belfry" ? 1 : 0);
    const Q = plans.get(o), last = Math.min(below(P), below(Q));
    if (k < 1 || k > last) { say(b, "warning", `${who(b)}: its bridge can't be on floor ${k + 1}, as both towers need that floor below their tops; it has none.`); continue; }
    const A = geo.get(b), B = geo.get(o), d = norm([B.c[0] - A.c[0], B.c[1] - A.c[1]]);
    const ea = rayOut(A.foot, A.c, d), eb = rayOut(B.foot, B.c, [-d[0], -d[1]]);
    const gap = Math.hypot(B.c[0] - A.c[0], B.c[1] - A.c[1]) - ea - eb;
    if (gap < 1) { say(b, "warning", `${who(b)}: the other tower stands too close for a bridge, so it has none.`); continue; }
    const p0 = [A.c[0] + d[0] * (ea - 0.15), A.c[1] + d[1] * (ea - 0.15)], p1 = [B.c[0] - d[0] * (eb - 0.15), B.c[1] - d[1] * (eb - 0.15)];
    const n = [-d[1], d[0]], h = TOWER.bridge / 2;
    const deck = [[p0[0] + n[0] * h, p0[1] + n[1] * h], [p1[0] + n[0] * h, p1[1] + n[1] * h], [p1[0] - n[0] * h, p1[1] - n[1] * h], [p0[0] - n[0] * h, p0[1] - n[1] * h]].map(pt);
    const opA = { s: A.sOf(d), w: 1, type: "door" }, opB = { s: B.sOf([-d[0], -d[1]]), w: 1, type: "door" };
    const push = (m, key, x) => { if (!m.has(key)) m.set(key, []); m.get(key).push(x); };
    push(P.ops, k, opA); push(Q.ops, k, opB);
    push(P.extra, k, { kind: "bridge", poly: deck, floor: "stone", private: false, outside: true });
    // (its railings just inside its sides, from wall to wall)
    // (each from the middle line of one tower's wall to the other's, the walls Foundry stops a token at)
    const hr = h - 0.06;
    for (const sd of [1, -1]) {
      const oa = [A.c[0] + n[0] * sd * hr, A.c[1] + n[1] * sd * hr], ob = [B.c[0] + n[0] * sd * hr, B.c[1] + n[1] * sd * hr];
      const ta = rayOut(A.ring, oa, d), tb = rayOut(B.ring, ob, [-d[0], -d[1]]);
      push(P.walls, k, { type: "rail", a: pt([oa[0] + d[0] * ta, oa[1] + d[1] * ta]), b: pt([ob[0] - d[0] * tb, ob[1] - d[1] * tb]) });
    }
    b.bridged = { to: o.id, floor: k };
  }

  let built = 0;
  for (const b of towers) {
    const G = geo.get(b), P = plans.get(b), { c, u, v, shape, R, TW, foot, ring, floor, inR } = G;
    const prog = PROGRAM[b.towerUse];
    const fr = r.fork(b.id);
    b.castle = true; b.group ??= b.id; b.use = "tower";
    b.floorsAbove = P.roof ?? P.T;
    // (an open roof or a fallen top has no roof over it: its top is a floor of the scene, or open to the sky)
    if (P.top === "roof" || P.top === "open") b.roofless = true;
    else b.roofStyle = shape === "square" ? "hip" : "cone";
    const L = around(ring);
    const atS = (s) => atLength(ring, s);
    const { sOf, snap } = G;
    const doorS = sOf(v);
    const back = [-v[0], -v[1]];
    const angOf = (p) => deg(Math.atan2(p[1] - c[1], p[0] - c[0]));
    // (a door clear of a stair: a square or more from its box on the inside)
    const boxDist = (p, box) => (pointInPolygon(p, box) ? 0 : Math.min(...box.map((q, k) => distanceToPath(p, [q, box[(k + 1) % box.length]]))));
    const clearOf = (box, s) => boxDist(atS(s), box) > 1.1;
    // (every door known before the stair: the ground's front door (kept clear even under an outside stair, which may not
    // find room) and a bridge's)
    const known = [doorS, ...[...P.ops.values()].flat().map((o) => o.s)];

    // Its stair, through every floor from the cellar (or the ground) to the roof (or the top floor): curling around the
    // wall of a round or many-sided tower at its back, a quarter turn to one side or the other; up its back wall in FA's
    // flight in a square one
    const lowest = P.cellar ? -1 : 0, highest = P.roof ?? P.T;
    let stairs = null;
    const turn = fr.chance(0.5) ? 1 : -1;
    const arc = (rr, from, to) => Array.from({ length: 17 }, (_, k) => { const t = rad(from + ((to - from) * k) / 16); return pt([c[0] + rr * Math.cos(t), c[1] + rr * Math.sin(t)]); });
    if (shape === "square") {
      // (against its back wall toward one side, else the other, else against a side wall; clear of every door)
      const inner = Math.min(b.len, b.dep) / 2 - TW, slide = Math.max(0, inner - 1.5 - 0.15) * 0.6;
      const tries = [[back, turn], [back, -turn], [u, 1], [u, -1], [[-u[0], -u[1]], 1], [[-u[0], -u[1]], -1]];
      for (const [w, sg] of tries) {
        const along = [-w[1] * sg, w[0] * sg], at = [c[0] + w[0] * (inner - 0.5) + along[0] * slide, c[1] + w[1] * (inner - 0.5) + along[1] * slide], box = boxAt(at, along, 3, 1);
        const st = { kind: "stairs", id: `${b.id}/stairs`, from: b.from ?? b.id, group: b.group, at: pt(at), rot: r3(deg(Math.atan2(along[1], along[0]))), len: 3, width: 1, floors: [lowest, highest], material: "stone", box };
        stairs ??= st;
        if (known.every((s0) => clearOf(box, s0))) { stairs = st; break; }
      }
    } else {
      // (its arc's middle a third of a turn off the back, one way or the other, moved till it's clear of every door)
      const r1 = inR, r0 = Math.max(0.8, inR - TOWER.stair), backA = deg(Math.atan2(back[1], back[0]));
      for (const off of [30, -30, 60, -60, 0, 90, -90, 120, -120]) {
        const m0 = backA + turn * off, a0 = m0 - 60, a1 = m0 + 60;
        const st = { kind: "stairs", id: `${b.id}/stairs`, from: b.from ?? b.id, group: b.group, at: pt(c), rot: 0, len: 3, width: 1, floors: [lowest, highest], material: "stone", painted: true, curl: { c: pt(c), r0: r3(r0), r1: r3(r1), a0: r3(a0), a1: r3(a1), steps: 12 }, box: [...arc(r1 - 0.02, a0, a1), ...arc(r0, a1, a0)] };
        stairs ??= st;
        if (known.every((s0) => clearOf(st.box, s0))) { stairs = st; break; }
      }
    }
    items.push(stairs);
    const sMid = mid(stairs.box), toStair = norm([sMid[0] - c[0], sMid[1] - c[1]]);

    // An outside stair up to a door on the second floor, and then no door on the ground: curling up around the outside
    // of a round or many-sided tower from its front, along its front wall to a landing in a square one
    const ops = (f) => P.ops.get(f) ?? [];
    const pushOp = (f, op) => { if (!P.ops.has(f)) P.ops.set(f, []); P.ops.get(f).push(op); };
    const extra = (f, room) => { if (!P.extra.has(f)) P.extra.set(f, []); P.extra.get(f).push(room); };
    const railOn = (f, w) => { if (!P.walls.has(f)) P.walls.set(f, []); P.walls.get(f).push(w); };
    let outside = null, outsideArc = null;
    if (b.outerStair && P.T >= 1) {
      const busy = ops(1).map((o) => o.s);
      for (const tn of [turn, -turn]) {
        if (shape === "square") {
          const half = b.len / 2, side = [u[0] * tn, u[1] * tn], out = v;
          // (the flight against the front wall, its foot toward the middle of the front, its top toward the corner, a
          // landing past its top before the second floor's door, the door clear of the corner)
          const fc = [c[0] + out[0] * (b.dep / 2 + 0.5) + side[0] * (half - 3.3), c[1] + out[1] * (b.dep / 2 + 0.5) + side[1] * (half - 3.3)];
          const lc = [fc[0] + side[0] * (1.5 + TOWER.landing / 2), fc[1] + side[1] * (1.5 + TOWER.landing / 2)];
          const sDoor = lengthAt(ring, [lc[0] - out[0] * 1, lc[1] - out[1] * 1]);
          if (!clearOf(stairs.box, sDoor) || busy.some((x) => apart(x, sDoor, L) < 1.6)) continue;
          outside = { kind: "stairs", id: `${b.id}/outside`, from: b.from ?? b.id, group: b.group, at: pt(fc), rot: r3(deg(Math.atan2(side[1], side[0]))), len: 3, width: 1, floors: [0, 1], levels: [0, 1], material: "stone", outside: true, box: boxAt(fc, side, 3, 1) };
          const land = boxAt(lc, side, TOWER.landing, 1).map(pt);
          extra(1, { kind: "landing", poly: land, floor: "stone", private: false, outside: true });
          // (its railing along its outer edge and its far end, found by where the corners lie: the edge away from the
          // wall, and the end away from the flight; the end's railing run on into the wall, to its middle line, the wall
          // Foundry stops a token at)
          const along = (q, d) => (q[0] - c[0]) * d[0] + (q[1] - c[1]) * d[1];
          const outer = [...land].sort((p, q) => along(q, out) - along(p, out)).slice(0, 2), far = [...land].sort((p, q) => along(q, side) - along(p, side)).slice(0, 2);
          const corner = outer.find((q) => far.includes(q)), farIn = far.find((q) => q !== corner), outerNear = outer.find((q) => q !== corner);
          railOn(1, { type: "rail", a: outerNear, b: corner });
          railOn(1, { type: "rail", a: corner, b: pt([farIn[0] - out[0] * TW / 2, farIn[1] - out[1] * TW / 2]) });
          pushOp(1, { s: sDoor, w: 1, type: "door" });
          // (the flight's foot, where a path comes to it)
          outside.foot = pt([fc[0] - side[0] * 1.6, fc[1] - side[1] * 1.6]);
        } else {
          // (curling up from its front a quarter turn or so, to a door in the middle of a side on a many-sided one)
          // (the side's middle taken the near way around from its foot, not a turn away)
          const a0 = G.front, a1 = a0 + apartDeg(snap(a0 + tn * 100), a0), sDoor = G.sAt(a1);
          if (!clearOf(stairs.box, sDoor) || busy.some((x) => apart(x, sDoor, L) < 1.6)) continue;
          // (against a many-sided tower's flat sides, its corners' masonry over the stair's edge)
          const face = shape === "many" ? R * Math.cos(Math.PI / (b.sides ?? 8)) : R;
          const lo = Math.min(a0, a1), hi = Math.max(a0, a1), r0 = face + 0.05, r1 = face + 0.05 + TOWER.stair;
          outside = { kind: "stairs", id: `${b.id}/outside`, from: b.from ?? b.id, group: b.group, at: pt(c), rot: 0, len: 3, width: 1, floors: [0, 1], levels: [0, 1], material: "stone", painted: true, outside: true, curl: { c: pt(c), r0: r3(r0), r1: r3(r1), a0: r3(lo), a1: r3(hi), steps: 14, up: tn }, box: [...arc(r1, lo, hi), ...arc(r0, hi, lo)] };
          pushOp(1, { s: sDoor, w: 1, type: "door" });
          outside.foot = pt([c[0] + Math.cos(rad(a0 - tn * 8)) * (face + 0.6), c[1] + Math.sin(rad(a0 - tn * 8)) * (face + 0.6)]);
          outsideArc = [lo, hi];
        }
        break;
      }
      if (outside) items.push(outside);
      else say(b, "info", `${who(b)}: no side is clear for its outside stair, so it has a door on the ground instead.`);
    }

    // A balcony off a floor: out from the wall on the side away from its stair, with a railing, a door out to it
    const balcony = Number.isInteger(b.balcony) && b.balcony >= 1 && b.balcony <= P.T - (P.top === "lantern" || P.top === "belfry" ? 1 : 0) ? b.balcony : null;
    if (b.balcony != null && balcony === null) say(b, "info", `${who(b)}: there's no floor ${Number(b.balcony) + 1} below its top for a balcony, so it has none.`);
    if (balcony !== null) {
      // (facing a side square to the front, or the front, away from its stair, its door clear of the stair, of any other
      // door on that floor, and of an outside stair climbing past on the second floor)
      const nearOutside = (d) => {
        if (balcony !== 1 || !outside) return false;
        if (!outsideArc) return d === v;
        const a = snap(deg(Math.atan2(d[1], d[0])));
        return apartDeg(a, outsideArc[0] - 35) >= 0 && apartDeg(outsideArc[1] + 35, a) >= 0;
      };
      const sideDirs = [u, [-u[0], -u[1]], v].filter((d) => d[0] * toStair[0] + d[1] * toStair[1] < 0.3 && clearOf(stairs.box, sOf(d)) && !nearOutside(d));
      const taken = ops(balcony).map((o) => o.s);
      const dir = sideDirs.find((d) => taken.every((s) => apart(sOf(d), s, L) > 3)) ?? null;
      if (!dir) say(b, "info", `${who(b)}: no side of floor ${balcony + 1} is free for a balcony, so it has none.`);
      else {
        // (out from the side its door is on: the face's own normal, which on a six-sided tower isn't u or v)
        const fa = rad(snap(deg(Math.atan2(dir[1], dir[0])))), face = [Math.cos(fa), Math.sin(fa)];
        const [bl, bd] = TOWER.balcony, n = [-face[1], face[0]];
        // (its deck from the wall's middle line, the wall Foundry stops a token at, so its railings meet that wall; on a
        // round face the line nearest the middle of the tower across the deck's width, so both back corners reach it)
        const e0 = rayOut(foot, c, face), e1 = Math.min(...[-bl / 2, 0, bl / 2].map((s) => rayOut(ring, [c[0] + n[0] * s, c[1] + n[1] * s], face)));
        const p = (s, t) => pt([c[0] + face[0] * (e1 + t) + n[0] * s, c[1] + face[1] * (e1 + t) + n[1] * s]);
        const deck = [p(-bl / 2, 0), p(bl / 2, 0), p(bl / 2, bd + (e0 - e1)), p(-bl / 2, bd + (e0 - e1))];
        extra(balcony, { kind: "balcony", poly: deck, floor: "wood", private: false, outside: true });
        railOn(balcony, { type: "rail", a: deck[1], b: deck[2] });
        railOn(balcony, { type: "rail", a: deck[2], b: deck[3] });
        railOn(balcony, { type: "rail", a: deck[3], b: deck[0] });
        pushOp(balcony, { s: sOf(dir), w: 1, type: "door" });
        b.balconyAt = balcony;
      }
    }

    // Arrow slits around the wall, clear of its doors (and of where an outside stair climbs the wall, on its floors)
    const slits = (taken, k) => {
      const out = [], n = shape === "square" ? 8 : 6;
      const at = shape === "many" ? G.normals.map((a) => G.sAt(a)) : Array.from({ length: n }, (_, j) => ((j + 0.5 + (shape === "round" ? (k % 2) * 0.5 : 0)) * L) / n);
      for (const s of at) {
        if (taken.some((o) => apart(s, o.s, L) < o.w / 2 + 0.8)) continue;
        out.push({ s, w: 0.5, type: "window" });
      }
      return out;
    };
    const groundOps = b.outerStair && outside ? [] : [{ s: doorS, w: 1, type: "door", side: "front" }];
    const shellWalls = ringWalls(ring, [...groundOps, ...ops(0), ...slits([...groundOps, ...ops(0)], 0)], c);
    items.push({ kind: "shell", id: `${b.group}/shell`, from: b.from, group: b.group, use: "tower", material: "masonry", works: "tower", thickness: TW, variant: Math.floor(fr.next() * 1000), walls: shellWalls, ring, holes: [], foot, floor });

    const doorPts = (list) => list.filter((o) => o.type === "door").map((o) => atS(o.s));
    // (a piece in the room's middle, a little away from the stair, moved farther till it's clear of it)
    const centered = (f, kind, room) => {
      const F = { "lamp.great": [1.6, 1.6], bell: [1.6, 1.6], telescope: [1.4, 0.6], circle: [2.6, 2.6], brazier: [0.9, 0.9] }[kind] ?? [1, 1];
      const m0 = mid(room);
      for (const sh of [0.2, 0.5, 0.8, 1.1, 1.4]) {
        const p = [m0[0] - toStair[0] * sh, m0[1] - toStair[1] * sh];
        const body = boxAt(p, u, F[0], F[1]);
        if (kind !== "circle" && polygonsOverlap(body, stairs.box)) continue;
        if (!body.every((q) => pointInPolygon(q, room))) continue;
        return { f: kind, x: r3(p[0]), y: r3(p[1]), rot: r3(b.rot ?? 0), variant: fr.int(8) };
      }
      return null;
    };

    // Each floor: its room (a prison's cells), what's along its walls and in its middle, its own outer wall (a cellar's
    // solid, a lantern room's glass, a belfry's open arches, a roof's battlements)
    const floors = [];
    for (let f = lowest; f <= highest; f++) floors.push(f);
    for (const f of floors) {
      const isRoof = P.roof !== null && f === P.roof, isTop = f === P.T;
      // (under an open roof whose middle holds the same piece, the top floor's own is left out: one telescope)
      const topSpec = P.roof !== null && prog.roof.center === prog.top.center ? { ...prog.top, center: undefined } : prog.top;
      // (a lantern room or a belfry only under its own top: a second tower's under a roof is a floor like the rest)
      const ownTop = !["lantern", "belfry"].includes(TOWER_BY_USE[b.towerUse].top) || P.top === TOWER_BY_USE[b.towerUse].top;
      const spec = f < 0 ? prog.cellar : f === 0 ? prog.ground : isRoof ? prog.roof : isTop && !P.fallen && ownTop ? topSpec : prog.middle[(Math.max(1, f) - 1) % prog.middle.length];
      const ffr = rng(seed ?? 1, "tower", b.id, f);
      const myOps = f === 0 ? [...groundOps, ...ops(0)] : ops(f);
      const lantern = isTop && P.top === "lantern", belfry = isTop && P.top === "belfry";
      const rooms = [], walls = [...(P.walls.get(f) ?? [])];
      let mainPoly = isRoof ? G.outline(TOWER.parapet) : lantern ? G.outline(TW) : floor;
      const mainFloor = f < 0 ? (spec.floor === "earth" ? "earth" : "stone") : spec.floor;
      let furniture = [];
      const keep = [stairs.box];
      if (spec.cells) {
        // (bars across the floor, cells behind them each with a barred door, solid walls between the cells: on the side
        // away from the stair, turned as far as it takes to keep every door on the floor and the stair out of the cells)
        // (the bars nearer the wall, the cells shallower, when a door or the stair is in the way; cells at least 1.4 deep)
        let dc = null, off = 0.25;
        const doorsHere0 = doorPts(myOps);
        search: for (const t of [0.25, 0.8, 1.4].filter((x) => inR - x >= 1.4)) for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]) {
          const a0 = Math.atan2(-toStair[1], -toStair[0]) + (k * Math.PI) / 8, d = [Math.cos(a0), Math.sin(a0)];
          const side = (q) => (q[0] - c[0]) * d[0] + (q[1] - c[1]) * d[1];
          if (stairs.box.every((q) => side(q) < t - 0.15) && doorsHere0.every((q) => side(q) < t - 0.9)) { dc = d; off = t; break search; }
        }
        const ts = dc ? [-dc[0], -dc[1]] : toStair;
        const cut = [c[0] - ts[0] * off, c[1] - ts[1] * off], along = [-ts[1], ts[0]];
        const line = dc ? chord(floor, cut, along) : null;
        const span = line ? Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) : 0;
        const nc = span >= 7 ? 3 : span >= 4.5 ? 2 : span >= 2.4 ? 1 : 0;
        if (nc) {
          const corridor = half(floor, cut, ts, 1), behind = half(floor, cut, ts, -1);
          rooms.push({ kind: "hall", poly: corridor, floor: mainFloor, private: true });
          const t0 = line[0], w = span / nc;
          for (let k = 0; k < nc; k++) {
            let cell = behind;
            const a = [t0[0] + along[0] * w * k, t0[1] + along[1] * w * k], b2 = [t0[0] + along[0] * w * (k + 1), t0[1] + along[1] * w * (k + 1)];
            if (k > 0) cell = half(cell, a, along, 1);
            if (k < nc - 1) cell = half(cell, b2, along, -1);
            if (cell.length >= 3) rooms.push({ kind: "cell", poly: cell, floor: mainFloor, private: true });
            // (its front: bars either side of its door, a door a square wide in its middle)
            const m = [(a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2], dh = Math.min(0.5, w / 2 - 0.15);
            const d0 = pt([m[0] - along[0] * dh, m[1] - along[1] * dh]), d1 = pt([m[0] + along[0] * dh, m[1] + along[1] * dh]);
            // (the end bars and the walls between cells run on into the tower's wall, to its middle line, which is the
            // wall Foundry stops a token at: no slot along the wall's thickness from cell to cell)
            const ends = chord(ring, cut, along) ?? line;
            walls.push({ type: "bars", a: pt(k === 0 ? ends[0] : a), b: d0 }, { type: "cell", a: d0, b: d1 }, { type: "bars", a: d1, b: pt(k === nc - 1 ? ends[1] : b2) });
            if (k > 0) { const e = rayOut(ring, a, [-ts[0], -ts[1]]); if (e > 0.2) walls.push({ type: "wall", a: pt(a), b: pt([a[0] - ts[0] * e, a[1] - ts[1] * e]) }); }
          }
          mainPoly = corridor;
        } else rooms.push({ kind: spec.kind, poly: mainPoly, floor: mainFloor, private: true });
      } else rooms.push({ kind: spec.kind, poly: mainPoly, floor: mainFloor, private: true });
      // (the lantern room's gallery around it: from the glass out to the tower's edge, a railing at the edge)
      let outer;
      if (lantern) {
        const glassAt = G.outline(TW - TOWER.glass / 2);
        const ga = rad(snap(G.front)), gd = [Math.cos(ga), Math.sin(ga)], gt = rayOut(glassAt, c, gd);
        const gdoor = { s: lengthAt(glassAt, [c[0] + gd[0] * gt, c[1] + gd[1] * gt]), w: 1, type: "door" };
        // (no sliver of glass a hair long beside the door)
        outer = ringWalls(glassAt, [gdoor], c).map((w) => (w.type === "wall" ? { ...w, type: "glass" } : w)).filter((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 0.05);
        const edge = G.outline(0.08), inner = G.outline(TW);
        rooms.push({ kind: "gallery", poly: [...edge, edge[0], inner[0], ...inner.slice().reverse()].map(pt), floor: "stone", private: false, outside: true });
        for (let k = 0; k < edge.length; k++) walls.push({ type: "rail", a: edge[k], b: edge[(k + 1) % edge.length] });
      } else if (isRoof) {
        // (battlements around the roof: they stop a body, not sight)
        const pa = G.outline(TOWER.parapet);
        outer = pa.map((p, k) => ({ type: "parapet", a: p, b: pa[(k + 1) % pa.length] }));
      } else if (f !== 0) {
        const open = belfry ? [0, 1, 2, 3].map((k) => ({ s: G.sAt(snap(G.front + k * 90)), w: shape === "square" ? 2 : 1.6, type: "opening" })).filter((o) => myOps.every((x) => apart(o.s, x.s, L) > o.w / 2 + x.w / 2 + 0.4)) : [];
        const holes = f < 0 ? [] : [...myOps, ...open, ...(belfry ? [] : slits([...myOps], f))];
        outer = ringWalls(ring, holes, c);
        if (f < 0) outer = outer.map((w) => ({ ...w, type: "wall" }));
      }
      rooms.push(...(P.extra.get(f) ?? []));
      // (the fallen top: open to the sky, its wall breached in a place or two, rubble on its floor)
      let open = false;
      if (P.fallen && isTop) {
        open = true;
        const nb = 1 + fr.int(2);
        const ringL = around(ring);
        const breaches = [];
        for (let k = 0; k < 30 && breaches.length < nb; k++) {
          const s = fr.range(0, ringL), w = fr.range(1.2, 2.2);
          if ([...myOps, ...breaches].some((o) => apart(s, o.s, ringL) < (o.w + w) / 2 + 0.6)) continue;
          breaches.push({ s, w, type: "breach" });
        }
        outer = ringWalls(ring, [...myOps, ...breaches], c);
        P.breaches = breaches;
      }
      // (what's along its walls, then in its middle)
      const roomPoly = rooms[0].poly;
      const mids = [];
      if (spec.center && !open) { const m = centered(f, spec.center, roomPoly); if (m) { mids.push(m); keep.push(boxAt([m.x, m.y], u, ...({ "lamp.great": [1.8, 1.8], bell: [1.8, 1.8], telescope: [1.6, 0.8], circle: [2, 2], brazier: [1.1, 1.1] }[spec.center] ?? [1, 1]))); } }
      const doorsHere = [...doorPts(myOps), ...[...(outer ?? []), ...walls].filter((w) => w.type === "door" || w.type === "cell").map((w) => [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2])];
      if (!open) furniture = alongWalls(roomPoly, spec.want ?? [], { keep, doors: doorsHere, r: ffr });
      else furniture = alongWalls(roomPoly, (spec.want ?? []).slice(0, 1), { keep, doors: doorsHere, r: ffr });
      furniture.push(...mids);
      const it = {
        kind: "interior", id: f === 0 ? `${b.group}/shell/interior` : `${b.group}/shell/interior${f < 0 ? "-cellar" : `-floor${f}`}`, from: b.from, group: b.group, use: "tower", ...(f ? { floor: f } : {}),
        rooms, walls, thickness: 0.3, material: "masonry", outerThickness: TW, ...(outer ? { outer } : {}), furniture, foot, inner: floor,
        tower: b.towerUse, ...(isRoof ? { roof: true } : {}), ...(lantern ? { lantern: true } : {}), ...(belfry ? { belfry: true } : {}), ...(open ? { open: true } : {}),
      };
      items.push(it);
      // (the lights a tower's top carries: a lighthouse's great lamp, a watchtower's signal brazier on its roof)
      const lamp = mids.find((m) => m.f === "lamp.great"), fire = mids.find((m) => m.f === "brazier");
      if (lamp) items.push({ kind: "light", id: `${b.id}/beacon`, from: b.from ?? b.id, class: "beacon", at: [lamp.x, lamp.y], elevation: f * 10, floor: f, prop: null });
      if (fire) items.push({ kind: "light", id: `${b.id}/signal`, from: b.from ?? b.id, class: "brazier", at: [fire.x, fire.y], elevation: f * 10, floor: f, prop: null });
    }

    // A fallen top's rubble at the tower's foot, under its breaches, spilled out from the wall (rough ground): off the
    // ways, a door's step, an outside stair and a wall
    const ways = items.filter((i) => i.kind === "way" && Array.isArray(i.path) && i.path.length >= 2), fences = items.filter((i) => (i.kind === "wall" || i.kind === "boundary") && Array.isArray(i.path) && i.path.length >= 2);
    const steps = [...(groundOps.length ? [atS(doorS)] : []), ...(outside?.foot ? [outside.foot] : [])];
    const clearGround = (p) => ways.every((w) => distanceToPath(p, w.path) > (w.width ?? 1) / 2 + 0.4) && fences.every((w) => distanceToPath(p, w.path) > 0.5) && steps.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.6) && !(outside && boxDist(p, outside.box) < 0.4);
    if (P.fallen && P.breaches?.length) {
      let k = 0;
      for (const br of P.breaches) {
        const at = atS(br.s), out = norm([at[0] - c[0], at[1] - c[1]]), n = [-out[1], out[0]];
        const count = TOWER.rubble[0] + fr.int(TOWER.rubble[1] - TOWER.rubble[0] + 1);
        for (let j = 0; j < count; j++) {
          const d = TW / 2 + 0.3 + fr.range(0, 2.6), s = fr.range(-1.4, 1.4);
          const p = [at[0] + out[0] * d + n[0] * s, at[1] + out[1] * d + n[1] * s];
          if (p[0] < 0.4 || p[1] < 0.4 || p[0] > W - 0.4 || p[1] > H - 0.4 || pointInPolygon(p, foot) || !clearGround(p)) continue;
          items.push({ kind: "prop", id: `${b.id}/rubble${++k}`, from: b.from ?? b.id, class: j % 4 === 0 ? "boulder" : "rock", x: r3(p[0]), y: r3(p[1]), rot: fr.int(360), variant: fr.int(8), scale: 0.35 + fr.next() * 0.35 });
        }
      }
      say(b, "info", `${who(b)}: its top ${P.fallen === 1 ? "floor has" : `${P.fallen} floors have`} fallen; floor ${P.T + 1} is open to the sky, its wall breached, rubble at its foot.`);
    }
    b.towerFloors = { lowest, highest, top: P.top, roof: P.roof, T: P.T, fallen: P.fallen };
    built++;
  }
  return built;
}
