/**
 * A ship on a battle map: a merchant cog, a sailing warship or a galley, docked at a quay or at sea, its decks as levels
 * of the scene. A cog: its hold under the main deck, a castle raised fore and aft over a cabin each. A warship: its hold,
 * a gun deck of cannon behind gunports, the main deck, a quarterdeck aft over the great cabin and a forecastle. A galley:
 * long and low, one deck of rowing benches either side of a raised gangway, its oars out over the water, a ram at its
 * bow, a small sterncastle. Masts stand through every deck; one ladder runs down through the hatches to the lowest deck,
 * another up to each castle. Docked, a gangplank crosses from a gap in the rail to the quay.
 *
 * Laid out after the castle works and the towers (tidyUp), for every building with a shipKind: its shell (the deck's
 * rail, the cabins' sides), an interior for each deck, its ladders, masts, furniture and lanterns; the building is
 * marked castle so buildingShells and buildingInteriors leave it. The hull lies along the building's turn, its bow
 * that way. Pure.
 */
import { shapeToPolygon, polygonsOverlap } from "../geom.mjs";
import { rng } from "../rng.mjs";
import { ringWalls, lengthAt, alongWalls, boxAt } from "./castle.mjs";

/**
 * Each kind: its length and beam in squares; where its stern narrows (share of its length from the stern) and how
 * wide its transom is (share of the beam); where its bow starts to narrow; its castles' lengths aft and fore (shares);
 * its masts (shares from the stern); the decks under the main deck, top down; where its hatch is; a galley's ram.
 */
export const SHIP_KINDS = {
  cog: { L: 17, B: 5.6, stern: 0.12, transom: 0.72, bow: 0.62, aft: 0.22, fore: 0.17, masts: [0.5], below: ["hold"], hatch: 0.4 },
  warship: { L: 26, B: 7.2, stern: 0.1, transom: 0.8, bow: 0.66, aft: 0.28, fore: 0.16, masts: [0.34, 0.54, 0.75], below: ["gun", "hold"], hatch: 0.42 },
  galley: { L: 28, B: 5, stern: 0.16, transom: 0.35, bow: 0.74, aft: 0.13, fore: 0, masts: [0.56], below: [], hatch: null, ram: 1.6 },
};

/** Sizes in squares: the rail's inset from the hull's edge, the hull's thickness below deck, a mast's radius, a ladder. */
export const SHIP = { rail: 0.12, deck: 0.25, hull: 0.4, mast: 0.32, ladder: [1.6, 1], gangway: 1.2, plank: 2.6, cannons: 2.6 };

/** What each deck's rooms hold, by kind. */
const KIT = {
  cog: { deck: ["crate", "crate", "barrel", "barrel"], aft: ["bed.single", "desk", "chair", "chest"], fore: ["bed.single", "bed.single", "chest", "barrel"], hold: ["crate", "crate", "crate", "barrel", "barrel", "barrel", "crate", "barrel"], store: ["barrel", "barrel", "shelf.goods", "chest"], castle: ["barrel"] },
  warship: { deck: ["crate", "barrel", "barrel"], aft: ["bed", "desk", "chair", "table.square", "chair", "chest"], fore: ["bed.single", "bed.single", "bed.single", "chest"], gun: ["table.square", "bench", "bench", "chest", "chest"], hold: ["barrel", "barrel", "barrel", "barrel", "crate", "crate", "crate"], store: ["barrel", "barrel", "chest", "shelf.goods"], castle: [] },
  galley: { deck: ["barrel"], aft: ["bed.single", "chest", "desk"], fore: [], hold: [], store: [], castle: ["chest"] },
};

const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => [r3(p[0]), r3(p[1])];

/** A kind's half-beam at x along its length (x from -L/2 at the stern to L/2 at the bow), in squares. */
export function halfBeam(K, x) {
  const s = (x + K.L / 2) / K.L, h = K.B / 2;
  if (s < 0 || s > 1) return 0;
  if (s < K.stern) return h * (K.transom + (1 - K.transom) * Math.sqrt(s / K.stern));
  if (s > K.bow) return h * Math.sqrt(Math.max(0, 1 - ((s - K.bow) / (1 - K.bow)) ** 2));
  return h;
}

/**
 * A ship's outline in its own frame (x along it, the bow at +x; y across, +y its starboard), inset from the hull's edge
 * by inset squares, and between x0 and x1 when given; the frame's points.
 */
export function hullLocal(K, inset = 0, x0 = -Infinity, x1 = Infinity, cuts = []) {
  const top = [], N = 48;
  const xs = [];
  for (let k = 0; k <= N; k++) xs.push(-K.L / 2 + (K.L * k) / N);
  // (the cut ends, where asked, among the points)
  if (x0 > -K.L / 2 && x0 < K.L / 2) xs.push(x0);
  if (x1 > -K.L / 2 && x1 < K.L / 2) xs.push(x1);
  for (const x of cuts) if (x > -K.L / 2 && x < K.L / 2) xs.push(x);
  xs.sort((a, b) => a - b);
  let tip = null;
  for (const x of xs) {
    if (x < x0 - 1e-9 || x > x1 + 1e-9) continue;
    const w = halfBeam(K, x) - inset;
    if (w > 0.02 && (x > -K.L / 2 + inset - 1e-9 || x0 > -K.L / 2)) top.push([x, w]);
    else if (top.length && !tip) tip = [x, 0];
  }
  if (!top.length) return [];
  const out = [...top.map(([x, w]) => [x, -w])];
  // (the bow's point, when the cut runs to it)
  if (x1 >= K.L / 2) out.push([Math.min(x1, top.at(-1)[0] + 0.3), 0]);
  out.push(...top.slice().reverse().map(([x, w]) => [x, w]));
  return out;
}

/** A frame point on the map: the ship's middle c, its turn u (along) and v (across). */
const toMap = (c, u, v) => ([x, y]) => pt([c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y]);

/** A ship's outline on the map, inset by inset squares: its kind, its middle, its turn in degrees. */
export function shipHull(kind, cx, cy, rot = 0, inset = 0) {
  const K = SHIP_KINDS[kind];
  if (!K) return null;
  const a = (rot * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]];
  return hullLocal(K, inset).map(toMap([cx, cy], u, v));
}

/** A small octagon around a point (a mast's step), on the map. */
const ring8 = (p, r) => shapeToPolygon({ circle: [p[0], p[1], r] }, 0, 8).map(pt);
/** Walls around a closed ring. */
const around = (ring, type) => ring.map((p, k) => ({ type, a: p, b: ring[(k + 1) % ring.length] }));

/**
 * The ships on the battle map: shell, decks, ladders and the rest for every building with a shipKind. W, H: the map;
 * seed: the plan's; notes: the layout's. Returns how many were built.
 */
export function shipWorks(items, W, H, seed, notes = []) {
  const ships = items.filter((i) => i.kind === "building" && SHIP_KINDS[i.shipKind]);
  let built = 0;
  for (const b of ships) {
    const K = SHIP_KINDS[b.shipKind], kit = KIT[b.shipKind];
    const a = ((b.rot ?? 0) * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]], c = [b.cx, b.cy];
    const M = toMap(c, u, v), fr = rng(seed ?? 1, "ship", b.id);
    const g = (b.group ??= b.id), from = b.from ?? b.id;
    b.castle = true; b.use = "ship"; b.roofless = true;
    const xa = -K.L / 2 + K.aft * K.L, xf = K.fore ? K.L / 2 - K.fore * K.L : Infinity;
    const lowest = -K.below.length, top = 1;
    b.floorsAbove = 1;
    // (the deck's rail, the hull's edge on the decks below)
    const foot = hullLocal(K, 0).map(M), railRing = hullLocal(K, SHIP.rail, -Infinity, Infinity, [xa, xf]).map(M), deckPoly = hullLocal(K, SHIP.deck).map(M);
    const inside = (x) => x < xa || x > xf;
    const lx = (p) => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1], ly = (p) => (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1];
    const atLocal = (x, y) => M([x, y]);

    // Masts: through every deck (a pillar on the decks below, a wall ring a body can't pass on the deck)
    const masts = K.masts.map((s) => [-K.L / 2 + s * K.L, 0]);
    const mastWalls = masts.flatMap((m) => around(ring8(atLocal(...m), SHIP.mast), "mast"));
    const mastKeeps = masts.map((m) => boxAt(atLocal(...m), u, 1.2, 1.2));

    // Ladders: one down through the hatches to the lowest deck, one up to each castle (on the deck just forward of the
    // sterncastle, just aft of the forecastle, on opposite sides)
    const side = fr.chance(0.5) ? 1 : -1;
    const ladder = (id, x0, x1, y, floors, up) => {
      const at = atLocal((x0 + x1) / 2, y), along = up > 0 ? u : [-u[0], -u[1]];
      return { kind: "stairs", id: `${b.id}/${id}`, from, group: g, at, rot: r3((Math.atan2(along[1], along[0]) * 180) / Math.PI), len: Math.abs(x1 - x0), width: SHIP.ladder[1], floors, material: "wood", painted: true, ladder: true, box: boxAt(at, u, Math.abs(x1 - x0), SHIP.ladder[1]) };
    };
    const stairs = [];
    const [LL, LW] = SHIP.ladder;
    const yAt = (x, s2) => s2 * Math.max(0.6, halfBeam(K, x) - SHIP.deck - 0.25 - LW / 2);
    stairs.push(ladder("ladder-aft", xa + 0.05, xa + 0.05 + LL, yAt(xa + 1, side), [0, 1], -1));
    if (Number.isFinite(xf)) stairs.push(ladder("ladder-fore", xf - 0.05 - LL, xf - 0.05, yAt(xf - 1, -side), [0, 1], 1));
    const hx = K.hatch == null ? null : -K.L / 2 + K.hatch * K.L;
    // (beside the hatch, clear of the masts fore and aft of it)
    if (lowest < 0) stairs.push(ladder("ladder-down", hx - LL / 2, hx + LL / 2, -side * (1 + 0.35 + LW / 2), [lowest, 0], 1));
    items.push(...stairs);
    const hatch = hx == null ? null : { f: "hatch", x: atLocal(hx, 0)[0], y: atLocal(hx, 0)[1], rot: r3(b.rot ?? 0), variant: 0 };
    const keepsOn = (f) => [...stairs.filter((s) => f >= s.floors[0] && f <= s.floors[1]).map((s) => s.box), ...mastKeeps, ...(hatch && f >= lowest && f <= 0 ? [boxAt([hatch.x, hatch.y], u, 2.2, 2.2)] : [])];

    // A docked ship's gangway: a gap in the rail amidships on the quay's side, the plank out across the water
    let gangway = null;
    if (b.gangway === "port" || b.gangway === "starboard") {
      const sy = b.gangway === "starboard" ? 1 : -1, gx = 0, hb = halfBeam(K, gx);
      // (as long as it takes to reach a quay's edge out that way, a little onto it; else its usual length)
      const from = atLocal(gx, sy * hb), dir = [v[0] * sy, v[1] * sy];
      let reach = Infinity;
      for (const d of items.filter((i) => i.kind === "dock" && Array.isArray(i.edge))) for (let k = 1; k < d.edge.length; k++) {
        const a2 = d.edge[k - 1], b2 = d.edge[k], e = [b2[0] - a2[0], b2[1] - a2[1]], den = dir[0] * e[1] - dir[1] * e[0];
        if (Math.abs(den) < 1e-9) continue;
        const t = ((a2[0] - from[0]) * e[1] - (a2[1] - from[1]) * e[0]) / den, w = ((a2[0] - from[0]) * dir[1] - (a2[1] - from[1]) * dir[0]) / den;
        if (t > 0 && t < 8 && w >= 0 && w <= 1) reach = Math.min(reach, t);
      }
      const len = Number.isFinite(reach) ? reach + 0.35 : SHIP.plank - 0.3;
      const plank = [[gx - 0.5, sy * (hb - 0.3)], [gx + 0.5, sy * (hb - 0.3)], [gx + 0.5, sy * (hb + len)], [gx - 0.5, sy * (hb + len)]].map(M);
      gangway = { s: lengthAt(railRing, atLocal(gx, sy * hb)), w: SHIP.gangway, type: "gangway", plank };
      b.gangplank = plank;
    }

    // The shell: the deck's rail (the cabins' sides solid under the castles, windows in the stern), the gangway's gap
    const sternWindows = K.aft ? [-0.6, 0.6].map((y) => ({ s: lengthAt(railRing, atLocal(-K.L / 2 - 1, y)), w: 0.6, type: "window" })) : [];
    const shellWalls = ringWalls(railRing, [...(gangway ? [gangway] : []), ...sternWindows], c).map((w) => (w.type === "wall" && !inside(lx([(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2])) ? { ...w, type: "rail" } : w));
    items.push({ kind: "shell", id: `${g}/shell`, from: b.from, group: g, use: "ship", material: "ship", works: "ship", ship: b.shipKind, thickness: 0.2, variant: fr.int(1000), walls: shellWalls, ring: railRing, holes: [], foot, floor: deckPoly });

    const push = (f, rooms, walls, outer, furniture, extra = {}) => items.push({
      kind: "interior", id: f === 0 ? `${g}/shell/interior` : `${g}/shell/interior${f < 0 ? `-deck${-f}` : "-castles"}`, from: b.from, group: g, use: "ship", ...(f ? { floor: f } : {}),
      rooms, walls, thickness: 0.2, material: "ship", ...(outer ? { outer } : {}), furniture, foot, ship: b.shipKind, ...extra,
    });
    // (a bulkhead from rail to rail, where the shell's solid sides under the castles begin)
    const bulk = (x) => { const w = halfBeam(K, x) - SHIP.rail; return [atLocal(x, -w), atLocal(x, w)]; };
    const doorIn = (x, type = "door") => { const [p, q] = bulk(x); const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; const d = [(q[0] - p[0]), (q[1] - p[1])], l = Math.hypot(...d), e = [d[0] / l, d[1] / l]; return [{ type: "wall", a: p, b: pt([m[0] - e[0] * 0.5, m[1] - e[1] * 0.5]) }, { type, a: pt([m[0] - e[0] * 0.5, m[1] - e[1] * 0.5]), b: pt([m[0] + e[0] * 0.5, m[1] + e[1] * 0.5]) }, { type: "wall", a: pt([m[0] + e[0] * 0.5, m[1] + e[1] * 0.5]), b: q }]; };
    const doorAt = (x) => { const [p, q] = bulk(x); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };

    // The main deck: open between the castles, a cabin under each (a door in its bulkhead), its masts, its hatch, a
    // galley's benches along both sides; a warship's capstan
    {
      const rooms = [{ kind: "deck", poly: hullLocal(K, SHIP.deck, xa, xf).map(M), floor: "wood", private: false }];
      if (K.aft) rooms.push({ kind: "cabin", poly: hullLocal(K, SHIP.deck, -Infinity, xa).map(M), floor: "wood", private: true });
      if (Number.isFinite(xf)) rooms.push({ kind: "crew", poly: hullLocal(K, SHIP.deck, xf, Infinity).map(M), floor: "wood", private: true });
      const walls = [...mastWalls, ...(K.aft ? doorIn(xa) : []), ...(Number.isFinite(xf) ? doorIn(xf) : [])];
      const doors = [...(K.aft ? [doorAt(xa)] : []), ...(Number.isFinite(xf) ? [doorAt(xf)] : []), ...(gangway ? [atLocal(0, (b.gangway === "starboard" ? 1 : -1) * halfBeam(K, 0))] : [])];
      const keep = keepsOn(0);
      const furniture = [];
      if (b.shipKind === "galley") {
        // (the rowers' benches across each side, the gangway clear between them)
        for (let x = xa + 1.4; x < K.L / 2 - 4; x += 1.4) for (const s2 of [-1, 1]) {
          const y = s2 * (halfBeam(K, x) - SHIP.deck - 1.05);
          // (none where the ladder up to the sterncastle stands, nor at the gangway's landing)
          if (stairs.some((st) => polygonsOverlap(st.box, boxAt(atLocal(x, y), u, 0.7, 2)))) continue;
          if (gangway && Math.abs(x) < SHIP.gangway / 2 + 0.75 && s2 === (b.gangway === "starboard" ? 1 : -1)) continue;
          furniture.push({ f: "bench", x: atLocal(x, y)[0], y: atLocal(x, y)[1], rot: r3((b.rot ?? 0) + 90), variant: fr.int(8) });
        }
        // (its oars out on both sides at sea; docked, shipped on the quay's side)
        const quaySide = b.gangway === "starboard" ? 1 : b.gangway === "port" ? -1 : 0;
        b.oars = furniture.map((p) => ({ at: [p.x, p.y], side: Math.sign(ly([p.x, p.y])) })).filter((o) => o.side !== quaySide);
      } else {
        if (b.shipKind === "warship") { const p = atLocal(-K.L / 2 + 0.62 * K.L, 0); furniture.push({ f: "capstan", x: p[0], y: p[1], rot: r3(b.rot ?? 0), variant: 0 }); keep.push(boxAt(p, u, 1.6, 1.6)); }
        furniture.push(...alongWalls(rooms[0].poly, kit.deck, { keep, doors, r: rng(seed ?? 1, "ship", b.id, 0) }));
      }
      if (hatch) furniture.push(hatch);
      if (K.aft) furniture.push(...alongWalls(rooms[1].poly, kit.aft, { keep, doors, r: rng(seed ?? 1, "ship", b.id, "aft") }));
      if (Number.isFinite(xf)) furniture.push(...alongWalls(rooms.at(-1).poly, kit.fore, { keep, doors, r: rng(seed ?? 1, "ship", b.id, "fore") }));
      push(0, rooms, walls, null, furniture);
    }

    // The castles: their tops at the level above the deck, railed along the hull's edge and across their fronts (a gap
    // where the ladder comes up); a warship's wheel at the front of its quarterdeck; a lantern at the stern
    {
      const rooms = [], walls = [];
      const railOf = (x0, x1) => ringWalls(hullLocal(K, SHIP.rail, x0, x1).map(M), [], c).filter((w) => { const cut = x0 === -Infinity ? x1 : x0; return !(Math.abs(lx(w.a) - cut) < 0.01 && Math.abs(lx(w.b) - cut) < 0.01); }).map((w) => ({ ...w, type: "rail" }));
      const frontRail = (x, st) => { const [p, q] = bulk(x); const ly0 = ly(st.at); const ends = [p, q].sort((m, n) => ly(m) - ly(n)); const g0 = atLocal(x, ly0 - LW / 2 - 0.05), g1 = atLocal(x, ly0 + LW / 2 + 0.05); return [{ type: "rail", a: ends[0], b: g0 }, { type: "rail", a: g1, b: ends[1] }]; };
      if (K.aft) { rooms.push({ kind: "castle", poly: hullLocal(K, SHIP.rail, -Infinity, xa).map(M), floor: "wood", private: false }); walls.push(...railOf(-Infinity, xa), ...frontRail(xa, stairs[0])); }
      if (Number.isFinite(xf)) { rooms.push({ kind: "castle", poly: hullLocal(K, SHIP.rail, xf, Infinity).map(M), floor: "wood", private: false }); walls.push(...railOf(xf, Infinity), ...frontRail(xf, stairs[1])); }
      const furniture = [];
      if (b.shipKind === "warship") { const p = atLocal(xa - 1.2, 0); furniture.push({ f: "wheel", x: p[0], y: p[1], rot: r3((b.rot ?? 0) + 90), variant: 0 }); }
      rooms.forEach((rm, k) => furniture.push(...alongWalls(rm.poly, kit.castle, { keep: keepsOn(1), doors: [], r: rng(seed ?? 1, "ship", b.id, "castle", k) })));
      if (rooms.length) push(top, rooms, walls, null, furniture);
      const lamp = atLocal(-K.L / 2 + 0.5, 0);
      items.push({ kind: "light", id: `${b.id}/stern-lantern`, from, class: "lantern", at: lamp, elevation: K.aft ? 10 : 0, floor: K.aft ? 1 : 0, prop: null });
    }

    // The decks below: a warship's gun deck (cannon at gunports along both sides, the crew's mess between), the hold
    // (cargo, a store aft behind a bulkhead)
    K.below.forEach((what, k) => {
      const f = -(k + 1), inset = SHIP.hull + 0.1 * k;
      const ring = hullLocal(K, inset - 0.15).map(M), floorPoly = hullLocal(K, inset).map(M);
      const furniture = [], walls = [...masts.flatMap((m) => around(ring8(atLocal(...m), SHIP.mast + 0.05), "mast"))];
      let ops = [];
      if (what === "gun") {
        for (let x = -K.L / 2 + 0.16 * K.L; x < K.L / 2 - 0.22 * K.L; x += SHIP.cannons) for (const s2 of [-1, 1]) {
          const y = s2 * (halfBeam(K, x) - inset - 0.8), p = atLocal(x, y);
          if (keepsOn(f).some((box) => Math.hypot(...[box.reduce((s, q) => s + q[0], 0) / 4 - p[0], box.reduce((s, q) => s + q[1], 0) / 4 - p[1]]) < 1.4)) continue;
          furniture.push({ f: "cannon", x: p[0], y: p[1], rot: r3((b.rot ?? 0) + (s2 > 0 ? 90 : -90)), variant: 0 });
          ops.push({ s: lengthAt(ring, atLocal(x, s2 * K.B)), w: 0.7, type: "window" });
        }
        const rooms = [{ kind: "gun deck", poly: floorPoly, floor: "wood", private: false }];
        const keep = [...keepsOn(f), ...furniture.map((p) => boxAt([p.x, p.y], u, 1.6, 1.6))];
        furniture.push(...alongWalls(floorPoly, kit.gun, { keep, doors: [], r: rng(seed ?? 1, "ship", b.id, f) }));
        push(f, rooms, walls, ringWalls(ring, ops, c), furniture, { below: what, inner: floorPoly });
      } else {
        // (a store aft behind a bulkhead with a door)
        const xs = -K.L / 2 + 0.2 * K.L, hw = halfBeam(K, xs) - (inset - 0.15);
        const hold = hullLocal(K, inset, xs, Infinity).map(M), store = hullLocal(K, inset, -Infinity, xs).map(M);
        const dm = atLocal(xs, 0);
        walls.push({ type: "wall", a: atLocal(xs, -hw), b: atLocal(xs, -0.5) }, { type: "door", a: atLocal(xs, -0.5), b: atLocal(xs, 0.5) }, { type: "wall", a: atLocal(xs, 0.5), b: atLocal(xs, hw) });
        const rooms = [{ kind: "hold", poly: hold, floor: "wood", private: false }, { kind: "store", poly: store, floor: "wood", private: true }];
        const keep = keepsOn(f);
        furniture.push(...alongWalls(hold, kit.hold, { keep, doors: [dm], r: rng(seed ?? 1, "ship", b.id, f) }));
        furniture.push(...alongWalls(store, kit.store, { keep, doors: [dm], r: rng(seed ?? 1, "ship", b.id, f, "store") }));
        push(f, rooms, walls, ringWalls(ring, [], c), furniture, { below: what, inner: hullLocal(K, inset).map(M) });
      }
    });
    b.shipFloors = { lowest, top, xa: r3(xa), xf: Number.isFinite(xf) ? r3(xf) : null };
    void W; void H; void notes;
    built++;
  }
  return built;
}
