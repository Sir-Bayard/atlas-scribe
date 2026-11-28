/**
 * A tree village on a battle map: platforms built around the trunks of great trees, a level above the forest floor,
 * joined by rope bridges, ladders up their trunks from the ground. Each platform is a deck of planks around its trunk
 * with a rail at its edge, open where a bridge comes in; some have a hut around the trunk with a door onto the deck;
 * the rest are a lookout, a hearth with a brazier and benches, or a store. The great trees' crowns spread around the
 * platforms on their level.
 *
 * Laid out for a grove area (class "grove") whose `perches` give each great tree's trunk and platform: [x, y, trunk
 * radius, platform radius, hut (1 or 0)]. Its rings (a platform's sixteen sides, a hut's eight, a trunk's eight) are set
 * so a quarter turn or a mirror of the map gives the same rings. Its items: a greattree for each (its trunk and roots on the ground, a wall
 * through both levels, its crown on the upper level), an interior on floor 1 for each platform and each bridge, and
 * stairs for each ladder. Pure; squares.
 */
import { pointInPolygon, distanceToPath } from "../geom.mjs";
import { rng } from "../rng.mjs";
import { ringWalls, lengthAt, alongWalls, boxAt } from "./castle.mjs";
import { summerCrown } from "./trunks.mjs";
import { FLOORS } from "./rooms.mjs";

/**
 * Sizes in squares: a bridge's width and its most and least length rim to rim, how far it comes onto a platform; the
 * room a hut leaves around the trunk (ladder and all) and the deck outside it; the sides of a platform's ring and a
 * trunk's; a ladder's length and width; how far a crown reaches past its platform.
 */
export const GROVE = { bridge: 1.2, longest: 11, shortest: 1, onto: 0.35, hut: 1.9, deck: 1.2, sides: 16, trunkSides: 8, ladder: [1.6, 1], crown: 3.2 };

/** What each kind of platform holds. */
const KIT = {
  hut: ["bed.single", "chest", "rug", "stool"],
  lookout: ["telescope", "bench"],
  hearth: ["bench", "bench", "table.round"],
  store: ["barrel", "barrel", "crate", "crate", "chest"],
};

const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => [r3(p[0]), r3(p[1])];
const ringOf = (c, r, n, a0 = 0) => Array.from({ length: n }, (_, k) => { const a = a0 + (k / n) * 2 * Math.PI; return pt([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); });
/**
 * A ring started at its point farthest from every direction given (toward a bridge, a door), so no opening there
 * straddles where the ring starts and ends: cut across that point, a wall would cut its corner.
 */
const startAway = (ring, c, dirs) => {
  if (!dirs.length) return ring;
  const score = (q) => Math.max(...dirs.map((d) => ((q[0] - c[0]) * d[0] + (q[1] - c[1]) * d[1]) / Math.hypot(q[0] - c[0], q[1] - c[1])));
  let k = 0;
  ring.forEach((q, i) => { if (score(q) < score(ring[k]) - 1e-9) k = i; });
  return [...ring.slice(k), ...ring.slice(0, k)];
};
const segsOf = (ring, type) => ring.map((a, k) => ({ type, a, b: ring[(k + 1) % ring.length] }));

/**
 * The bridges between platforms: rim to rim no longer than GROVE.longest, clear of every other platform and crossing no
 * other bridge; the shortest joining every platform it can (Kruskal), then one more short one for a second way around
 * where there's one. P: [{ c, R }]. Returns [[i, j]].
 */
export function groveBridges(P) {
  const cand = [];
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i].c, b = P[j].c, d = Math.hypot(b[0] - a[0], b[1] - a[1]), L = d - P[i].R - P[j].R;
    if (L < GROVE.shortest || L > GROVE.longest) continue;
    // (clear of every other platform by the bridge's half width and a little)
    const u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
    const clear = P.every((q, k) => { if (k === i || k === j) return true; const t = Math.max(0, Math.min(d, (q.c[0] - a[0]) * u[0] + (q.c[1] - a[1]) * u[1])); return Math.hypot(a[0] + u[0] * t - q.c[0], a[1] + u[1] * t - q.c[1]) > q.R + GROVE.bridge / 2 + 0.4; });
    if (clear) cand.push({ i, j, L });
  }
  cand.sort((x, y) => x.L - y.L);
  const crosses = (e, f) => {
    if (e.i === f.i || e.i === f.j || e.j === f.i || e.j === f.j) return false;
    const [a, b, c, d] = [P[e.i].c, P[e.j].c, P[f.i].c, P[f.j].c];
    const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
  };
  const root = P.map((_, k) => k), find = (k) => (root[k] === k ? k : (root[k] = find(root[k])));
  const out = [];
  for (const e of cand) {
    if (find(e.i) === find(e.j) || out.some((f) => crosses(e, f))) continue;
    root[find(e.i)] = find(e.j);
    out.push(e);
  }
  // (one more, the shortest left that crosses none: a second way around)
  const extra = cand.find((e) => !out.includes(e) && !out.some((f) => crosses(e, f)) && e.L <= GROVE.longest * 0.7);
  if (extra && P.length >= 4) out.push(extra);
  return out.map((e) => [e.i, e.j]);
}

/**
 * A grove area's works. items: the layout's, pushed onto; f: the area feature; seed: the plan's. Notes what it can't
 * make. Returns how many platforms were laid.
 */
export function groveWorks(items, f, seed, notes = []) {
  const perches = (Array.isArray(f.perches) ? f.perches : []).filter((p) => Array.isArray(p) && p.length >= 4 && p.every((v) => Number.isFinite(Number(v))));
  if (!perches.length) return 0;
  const r = rng(seed ?? 1, "grove", f.id);
  const from = f.id;
  const P = perches.map(([x, y, tr, R, hut], k) => ({ k, c: [Number(x), Number(y)], tr: Number(tr), R: Number(R), hut: !!Number(hut) && Number(R) >= Number(tr) + GROVE.hut + GROVE.deck - 1e-6 }));
  const bridges = groveBridges(P);
  // (the platforms in a piece of their own, each piece with a ladder: every platform reached from the ground)
  const root = P.map((_, k) => k), find = (k) => (root[k] === k ? k : (root[k] = find(root[k])));
  for (const [i, j] of bridges) root[find(i)] = find(j);
  const pieces = new Map();
  for (const p of P) { const k = find(p.k); if (!pieces.has(k)) pieces.set(k, []); pieces.get(k).push(p); }
  // (each piece's ladder at its platform nearest the map's middle, a second on the biggest piece's farthest one)
  const ladders = new Set();
  const mid = P.reduce((a, p) => [a[0] + p.c[0] / P.length, a[1] + p.c[1] / P.length], [0, 0]);
  const dist = (p) => Math.hypot(p.c[0] - mid[0], p.c[1] - mid[1]);
  const biggest = [...pieces.values()].sort((a, b) => b.length - a.length)[0];
  for (const ps of pieces.values()) ladders.add([...ps].sort((a, b) => dist(a) - dist(b))[0].k);
  if (biggest.length >= 3) ladders.add([...biggest].sort((a, b) => dist(b) - dist(a))[0].k);
  // (what each is: huts where there's room for one, then a hearth, a lookout, stores)
  const others = ["hearth", "lookout", "store"];
  let o = r.int(3);
  for (const p of P) p.use = p.hut ? "hut" : others[o++ % 3];

  // The great trees: a trunk through both levels, roots on the ground, a crown above
  for (const p of P) items.push({ kind: "greattree", id: `${from}/tree${p.k + 1}`, from, x: r3(p.c[0]), y: r3(p.c[1]), r: r3(p.tr), crown: r3(p.R + GROVE.crown), rot: r.int(360), variant: r.int(1000) });

  // The bridges: rim to rim, planks with a rail either side. Each side's rope ends exactly where its line crosses the
  // platform's rim, and the platform's rail is cut between those two points, so the ropes meet with no gap.
  const rimOf = (p) => ringOf(p.c, p.R, GROVE.sides, Math.PI / GROVE.sides);
  // (where a line from o along u leaves a ring: the nearest crossing ahead)
  const leave = (ring, o, u) => {
    let best = null;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length], e = [b[0] - a[0], b[1] - a[1]], den = u[0] * e[1] - u[1] * e[0];
      if (Math.abs(den) < 1e-12) continue;
      const t = ((a[0] - o[0]) * e[1] - (a[1] - o[1]) * e[0]) / den, w = ((a[0] - o[0]) * u[1] - (a[1] - o[1]) * u[0]) / den;
      if (t > 0 && w >= -1e-9 && w <= 1 + 1e-9 && (!best || t < best.t)) best = { t, at: [o[0] + u[0] * t, o[1] + u[1] * t] };
    }
    return best;
  };
  const ends = P.map(() => []);
  bridges.forEach(([i, j], n) => {
    const A = P[i], B = P[j], d = Math.hypot(B.c[0] - A.c[0], B.c[1] - A.c[1]), u = [(B.c[0] - A.c[0]) / d, (B.c[1] - A.c[1]) / d], v = [-u[1], u[0]], hw = GROVE.bridge / 2;
    const at = (t, s) => pt([A.c[0] + u[0] * t + v[0] * s, A.c[1] + u[1] * t + v[1] * s]);
    // (each side's crossings of the two rims: from A's middle out along u, from B's back along -u)
    const sides = [-hw, hw].map((s) => {
      const oa = [A.c[0] + v[0] * s, A.c[1] + v[1] * s], ob = [B.c[0] + v[0] * s, B.c[1] + v[1] * s];
      return { s, a: leave(rimOf(A), oa, u), b: leave(rimOf(B), ob, [-u[0], -u[1]]) };
    });
    const inA = Math.max(...sides.map((x) => x.a.t)), inB = Math.max(...sides.map((x) => x.b.t));
    const t0 = inA - GROVE.onto, t1 = d - inB + GROVE.onto;
    const poly = [at(t0, -hw), at(t1, -hw), at(t1, hw), at(t0, hw)];
    const walls = sides.map((x) => ({ type: "rail", a: pt(x.a.at), b: pt(x.b.at) }));
    ends[i].push({ toward: u, cut: sides.map((x) => x.a.at) });
    ends[j].push({ toward: [-u[0], -u[1]], cut: sides.map((x) => x.b.at) });
    items.push({ kind: "interior", id: `${from}/bridge${n + 1}`, from, group: `${from}/bridge${n + 1}`, use: "grove", floor: 1, grove: true, bridge: [at(t0, 0), at(t1, 0)], rooms: [{ kind: "bridge", poly, floor: "wood", private: false }], walls, thickness: 0.12, material: "wood", furniture: [] });
  });

  // The platforms: a deck around the trunk, its rail open where a bridge comes in; a hut's walls around the trunk
  const stairs = [];
  const waters = items.filter((i) => i.kind === "water");
  const wet = (q) => waters.some((w) => (Array.isArray(w.poly) && pointInPolygon(q, w.poly)) || (Array.isArray(w.path) && distanceToPath(q, w.path) < (w.width ?? 1) / 2 + 0.6));
  for (const p of P) {
    const id = `${from}/platform${p.k + 1}`;
    const rim = startAway(ringOf(p.c, p.R, GROVE.sides, Math.PI / GROVE.sides), p.c, ends[p.k].map((e) => e.toward)), trunk = ringOf(p.c, p.tr, GROVE.trunkSides, Math.PI / GROVE.trunkSides);
    // (cut between the two points where the bridge's ropes cross the rim, the short way around)
    const per = lengthAt(rim, rim[0]) + rim.reduce((t, q, k) => t + Math.hypot(rim[(k + 1) % rim.length][0] - q[0], rim[(k + 1) % rim.length][1] - q[1]), 0);
    const openings = ends[p.k].map((e) => {
      let [s0, s1] = e.cut.map((q) => lengthAt(rim, q));
      if (s1 < s0) [s0, s1] = [s1, s0];
      if (s1 - s0 > per / 2) [s0, s1] = [s1, s0 + per];
      return { s: (s0 + s1) / 2, w: s1 - s0, type: "gap" };
    });
    const walls = ringWalls(rim, openings, p.c).filter((w) => w.type === "wall").map(({ a, b }) => ({ type: "rail", a, b }));
    walls.push(...segsOf(trunk, "trunk"));
    const rooms = [{ kind: "platform", poly: rim, floor: "wood", private: false }];
    // (its ladder up the trunk, on the side away from its bridges, the opening in the deck at its top)
    let ladder = null;
    if (ladders.has(p.k)) {
      const away = ends[p.k].reduce((a, e) => [a[0] - e.toward[0], a[1] - e.toward[1]], [0, 0]), a0 = Math.hypot(...away) > 0.1 ? Math.atan2(away[1], away[0]) : Math.hypot(mid[0] - p.c[0], mid[1] - p.c[1]) > 0.5 ? Math.atan2(mid[1] - p.c[1], mid[0] - p.c[0]) : Math.PI / 2;
      // (its foot on dry ground: turned around the trunk from there, a twelfth at a time, out of any water, and clear of
      // where a bridge comes in above)
      const foot = (a) => [p.c[0] + Math.cos(a) * (p.tr + GROVE.ladder[0] + 0.3), p.c[1] + Math.sin(a) * (p.tr + GROVE.ladder[0] + 0.3)];
      const offBridge = (a) => ends[p.k].every((e) => Math.cos(a) * e.toward[0] + Math.sin(a) * e.toward[1] < 0.8);
      const turns = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].map((k) => a0 + (k * Math.PI) / 6);
      const la = turns.find((a) => !wet(foot(a)) && offBridge(a)) ?? turns.find((a) => !wet(foot(a))) ?? a0;
      const u = [Math.cos(la), Math.sin(la)], [LL, LW] = GROVE.ladder, at = pt([p.c[0] + u[0] * (p.tr + 0.05 + LL / 2), p.c[1] + u[1] * (p.tr + 0.05 + LL / 2)]);
      ladder = { kind: "stairs", id: `${id}/ladder`, from, group: id, at, rot: r3((la * 180) / Math.PI + 180), len: LL, width: LW, floors: [0, 1], material: "wood", painted: true, ladder: true, grove: true, box: boxAt(at, u, LL, LW) };
      stairs.push(ladder);
    }
    // (a hut: a ring of walls around the trunk, its door toward its first bridge, else toward its ladder, else toward the
    // village's middle; a window either side)
    let hutRing = null, door = null, doorIn = null;
    if (p.hut) {
      const Rh = p.tr + GROVE.hut;
      const toMid = Math.hypot(mid[0] - p.c[0], mid[1] - p.c[1]) > 0.5 ? [(mid[0] - p.c[0]) / Math.hypot(mid[0] - p.c[0], mid[1] - p.c[1]), (mid[1] - p.c[1]) / Math.hypot(mid[0] - p.c[0], mid[1] - p.c[1])] : [0, 1];
      const toward = ends[p.k][0]?.toward ?? (ladder ? [Math.cos(((ladder.rot - 180) * Math.PI) / 180), Math.sin(((ladder.rot - 180) * Math.PI) / 180)] : toMid);
      hutRing = startAway(ringOf(p.c, Rh, 8, Math.PI / 8), p.c, [toward]);
      const ds = lengthAt(hutRing, [p.c[0] + toward[0] * Rh, p.c[1] + toward[1] * Rh]), side = (2 * Math.PI * Rh) / 8;
      const hw = ringWalls(hutRing, [{ s: ds, w: 1, type: "door" }, { s: ds + 2 * side, w: 0.6, type: "window" }, { s: ds - 2 * side, w: 0.6, type: "window" }], p.c).map(({ type, a, b }) => ({ type, a, b }));
      walls.push(...hw);
      rooms.push({ kind: "hut", poly: hutRing, floor: "wood", private: true });
      door = [p.c[0] + toward[0] * (Rh + 0.6), p.c[1] + toward[1] * (Rh + 0.6)];
      doorIn = [p.c[0] + toward[0] * (Rh - 0.6), p.c[1] + toward[1] * (Rh - 0.6)];
    }
    // (furniture: in a hut along its walls, clear of the trunk and the ladder; on an open deck along the rail, clear of
    // where the bridges come in)
    const fr = r.fork("kit", p.k);
    const trunkKeep = ringOf(p.c, p.tr + 0.35, 10);
    const keep = [trunkKeep, ...(ladder ? [boxAt(ladder.at, [Math.cos(((ladder.rot - 180) * Math.PI) / 180), Math.sin(((ladder.rot - 180) * Math.PI) / 180)], GROVE.ladder[0] + 0.4, GROVE.ladder[1] + 0.4)] : [])];
    const doorsAt = ends[p.k].map((e) => [p.c[0] + e.toward[0] * p.R, p.c[1] + e.toward[1] * p.R]);
    let furniture = [];
    if (p.hut) {
      furniture = alongWalls(ringOf(p.c, p.tr + GROVE.hut - 0.08, 8, Math.PI / 8), KIT.hut, { keep, doors: door ? [doorIn] : [], r: fr });
      // (and on its deck, outside the hut, a barrel or two)
      const deckKeep = [...keep, ringOf(p.c, p.tr + GROVE.hut + 0.2, 8, Math.PI / 8)];
      furniture.push(...alongWalls(ringOf(p.c, p.R - 0.1, GROVE.sides, Math.PI / GROVE.sides), ["barrel", "crate"], { keep: deckKeep, doors: [...doorsAt, ...(door ? [door] : [])], r: fr.fork("deck") }));
    } else furniture = alongWalls(ringOf(p.c, p.R - 0.1, GROVE.sides, Math.PI / GROVE.sides), KIT[p.use], { keep, doors: doorsAt, r: fr });
    // (a hearth's brazier out on its deck, clear of the trunk)
    // (tried around the deck from an angle by the seed, clear of the trunk, the ladder, what's placed and where the
    // bridges come in)
    if (p.use === "hearth") {
      const a0 = fr.next() * 2 * Math.PI, d = (p.tr + p.R) / 2 + 0.1;
      for (let k = 0; k < 12; k++) {
        const a = a0 + (k * Math.PI) / 6, c = [p.c[0] + Math.cos(a) * d, p.c[1] + Math.sin(a) * d];
        if (keep.some((q) => pointInPolygon(c, q)) || furniture.some((q) => Math.hypot(q.x - c[0], q.y - c[1]) < 1.2) || doorsAt.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < 1.6)) continue;
        furniture.push({ f: "brazier", x: r3(c[0]), y: r3(c[1]), rot: 0, variant: 0 });
        break;
      }
    }
    items.push({ kind: "interior", id, from, group: id, use: "grove", floor: 1, grove: true, platform: { c: pt(p.c), R: r3(p.R), trunk: r3(p.tr), use: p.use, ...(hutRing ? { hut: hutRing } : {}) }, rooms, walls, thickness: 0.15, material: "wood", furniture });
    // (light: a lantern by a hut's door, the brazier's fire)
    if (door) items.push({ kind: "light", id: `${id}/lantern`, from, class: "lantern", at: pt(door), elevation: FLOORS.height, floor: 1, prop: null });
    const brazier = furniture.find((q) => q.f === "brazier");
    if (brazier) items.push({ kind: "light", id: `${id}/fire`, from, class: "brazier", at: [brazier.x, brazier.y], elevation: FLOORS.height, floor: 1, prop: null });
  }
  items.push(...stairs);
  // (the forest's own trees cleared from under the platforms and the bridges, and from where their crowns would reach
  // over them; scatter cleared from the trunks and the ladders' feet)
  const under = (x, y, pad) => P.some((p) => Math.hypot(x - p.c[0], y - p.c[1]) < p.R + pad) || bridges.some(([i, j]) => { const a = P[i].c, b = P[j].c, L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.max(0, Math.min(L, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / L)); return Math.hypot(a[0] + ((b[0] - a[0]) * t) / L - x, a[1] + ((b[1] - a[1]) * t) / L - y) < GROVE.bridge / 2 + pad; });
  for (let k = items.length - 1; k >= 0; k--) {
    const i = items[k];
    // (a tree whose crown would spread over a platform or a bridge too: its crown is drawn above the ground's level)
    if (i.kind === "tree" && under(i.x, i.y, Math.max(0.6, summerCrown(i) / 2))) items.splice(k, 1);
    // (each by its reach: a log lies two squares and more either side of its middle)
    else if (i.kind === "prop" && !(i.floor > 0) && Number.isFinite(i.x)) {
      const reach = i.class === "log" ? 2.6 : i.class === "boulder" ? 0.7 : 0.4;
      if (P.some((p) => Math.hypot(i.x - p.c[0], i.y - p.c[1]) < p.tr + 0.4 + reach) || stairs.some((st) => Math.hypot(i.x - st.at[0], i.y - st.at[1]) < 1.2 + reach)) items.splice(k, 1);
    }
  }
  if (pieces.size > 1) notes.push({ level: "info", id: from, message: `The tree village's platforms stand in ${pieces.size} groups too far apart for a bridge between them; each group has its own ladder.` });
  return P.length;
}
