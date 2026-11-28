/**
 * A street map's dressing (the 1.5 plan's chunk 7, B7 and L3's quarter dressing and street furniture): what a town's
 * street has besides its houses, laid once the houses' walls are (battleYards) and before the lights (lightsOf).
 *
 * - Market stalls inside the square's edge, facing in, gaps left where the streets come in (more in a market quarter).
 * - A cart or wagon pulled in at a street's curb, clear of the crossing and of doors.
 * - Heaps of the quarter's goods against the backs of its houses, in the yards and alleys behind (crates, barrels and
 *   sacks; planks and firewood where things are made; sacks and crates by the docks).
 * - Awnings over shop fronts, striped or plain, a sign hung out beside a working building's front, steps before the
 *   subject building's street door, and a gutter down the middle of a paved street.
 *
 * Only on a plan whose district says how its neighbors stand (a street site's: brief.mjs). Its own stream of the seed.
 * Pure: items in, items added. All sizes in squares.
 */
import { rng } from "../rng.mjs";
import { distanceToPath, pointInPolygon } from "../geom.mjs";
import { footprint } from "./battle.mjs";
import { walkGrid } from "./play.mjs";

/**
 * How much of each a quarter has: stalls in its square, a cart's chance on each street, its houses with a heap of goods
 * behind, with an awning, and with a sign (working buildings always have their sign), and what its heaps are of.
 */
export const DRESSING = {
  homes: { stalls: 2, carts: 0.5, heaps: 0.25, awnings: 0.1, signs: 0.08, goods: ["barrel", "crate", "firewood"] },
  market: { stalls: 6, carts: 0.9, heaps: 0.4, awnings: 0.45, signs: 0.3, goods: ["crate", "sacks", "barrel", "pots"] },
  merchants: { stalls: 3, carts: 0.8, heaps: 0.35, awnings: 0.35, signs: 0.3, goods: ["crate", "barrel", "sacks"] },
  crafts: { stalls: 2, carts: 0.7, heaps: 0.45, awnings: 0.3, signs: 0.3, goods: ["planks", "firewood", "barrel", "rack", "cogs"] },
  docks: { stalls: 2, carts: 0.9, heaps: 0.5, awnings: 0.15, signs: 0.15, goods: ["sacks", "crate", "barrel"] },
  nobles: { stalls: 0, carts: 0.4, heaps: 0.1, awnings: 0.05, signs: 0.05, goods: ["barrel", "crate"] },
  temple: { stalls: 2, carts: 0.3, heaps: 0.15, awnings: 0.1, signs: 0.05, goods: ["pots", "barrel"] },
  poor: { stalls: 1, carts: 0.4, heaps: 0.45, awnings: 0.05, signs: 0.05, goods: ["planks", "barrel", "crate", "firewood"] },
  garrison: { stalls: 0, carts: 0.6, heaps: 0.35, awnings: 0, signs: 0.05, goods: ["crate", "barrel", "rack"] },
};

/** Each piece's room on the ground, as a radius in squares (a long piece's half length). */
export const PROP_ROOM = { crate: 0.5, barrel: 0.38, sacks: 0.5, pots: 0.4, planks: 0.9, firewood: 0.6, rack: 0.7, cogs: 0.45, cart: 1.1, wagon: 1.5, stall: 0.8, "stall-long": 1.25, trough: 0.7 };

/** The uses that hang out a sign; an awning's colors (cloth, and its stripe). */
const SIGN_USES = new Set(["inn", "tavern", "shop", "bakery", "butcher", "smithy", "farrier", "alchemist", "magic-shop", "guildhall", "brewery", "workshop", "carpenter", "cooper", "wheelwright", "pottery", "tannery", "dyeworks"]);
const AWNING_COLORS = [["#8c2f2a", "#e8dcc0"], ["#2f5a7a", "#e8dcc0"], ["#3f6b3a", "#e0d6b8"], ["#a0742a", "#efe4c8"], ["#6a3a6a", "#e2d6c6"], ["#7a6a52", null], ["#9a4a2a", null]];

/**
 * Awning and sign sizes: how far an awning reaches out over the street and how far in from the front's ends it stops,
 * its longest; how far a sign hangs out; a step's depth and how much wider than its door; a gutter's width.
 */
export const STREET_FURNITURE = { awningOut: [0.6, 0.85], awningIn: 0.35, awningLongest: 3.2, signOut: 0.55, stepDeep: 0.4, stepWider: 0.4, gutter: 0.14 };

/** Dresses a street map's items in place. W, H: the map's size; seed: the plan's. Returns how many things it added. */
export function streetDressing(items, districts, W, H, seed) {
  const d = districts.find((x) => x.neighbors);
  if (!d) return 0;
  const D = DRESSING[d.character] ?? DRESSING.homes;
  const r = rng(seed ?? 0, "street-dressing");
  const ways = items.filter((i) => i.kind === "way" && !i.faint && !i.approach && Array.isArray(i.path) && i.path.length >= 2);
  const feet = items.filter((i) => i.kind === "building").map(footprint);
  const shells = items.filter((i) => i.kind === "shell" && Array.isArray(i.walls));
  const doors = shells.flatMap((sh) => sh.walls.filter((w) => w.type === "door").map((w) => { const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]; return [m[0] - (w.inward?.[0] ?? 0) * 0.8, m[1] - (w.inward?.[1] ?? 0) * 0.8]; }));
  const lines = items.filter((i) => (i.kind === "boundary" || i.kind === "wall") && Array.isArray(i.path) && i.path.length >= 2);
  const squares = items.filter((i) => i.kind === "surface" && i.class === "square" && Array.isArray(i.poly));
  const props = items.filter((i) => i.kind === "prop" && Number.isFinite(i.x));
  const taken = props.map((p) => [p.x, p.y, PROP_ROOM[p.class] ?? 0.6]);
  let n = 0;
  // (clear ground for a piece of room rad at p: on the map, off buildings, fences, doors' fronts and other pieces;
  // onStreet: whether it may stand on a way's paving)
  const clear = (p, rad, onStreet = false) => p[0] > rad && p[1] > rad && p[0] < W - rad && p[1] < H - rad
    && !feet.some((f) => pointInPolygon(p, f) || f.some((q, i) => distanceToPath(p, [q, f[(i + 1) % f.length]]) < rad * 0.8))
    && !lines.some((l) => distanceToPath(p, l.path) < rad * 0.8)
    && !doors.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < rad + 1)
    && !taken.some(([x, y, t]) => Math.hypot(p[0] - x, p[1] - y) < (rad + t) * 0.85)
    && (onStreet || !ways.some((w) => distanceToPath(p, w.path) < (w.width ?? 1) / 2 + rad * 0.6))
    && (onStreet || !squares.some((sq) => pointInPolygon(p, sq.poly)));
  const put = (cls, p, rot, extra = {}) => { items.push({ kind: "prop", id: `${d.id}/dress-${++n}`, from: d.id, class: cls, x: p[0], y: p[1], rot: Math.round(rot) % 360, variant: r.int(12), ...extra }); taken.push([p[0], p[1], PROP_ROOM[cls] ?? 0.6]); };
  // Stalls: inside each square's edge facing its middle, out of the streets' mouths
  for (const sq of squares) {
    const c = sq.poly.reduce((a, p) => [a[0] + p[0] / sq.poly.length, a[1] + p[1] / sq.poly.length], [0, 0]);
    const rad = sq.poly.reduce((a, p) => a + Math.hypot(p[0] - c[0], p[1] - c[1]), 0) / sq.poly.length;
    const want = Math.max(0, Math.round(D.stalls * Math.min(1, rad / 5)));
    const spots = Array.from({ length: 16 }, (_, k) => (k / 16) * 2 * Math.PI + r.range(-0.08, 0.08));
    for (let k = spots.length - 1; k > 0; k--) { const j = r.int(k + 1); [spots[k], spots[j]] = [spots[j], spots[k]]; }
    let made = 0;
    for (const a of spots) {
      if (made >= want) break;
      const cls = r.chance(0.35) ? "stall-long" : "stall", inset = PROP_ROOM[cls] * 0.7 + 0.5, p = [c[0] + Math.cos(a) * (rad - inset), c[1] + Math.sin(a) * (rad - inset)];
      // (out of the streets' mouths: no street's middle line within reach of it, past the square's edge)
      const mouth = ways.some((w) => distanceToPath(p, w.path) < PROP_ROOM[cls] + 0.6 && distanceToPath([c[0] + Math.cos(a) * (rad + 1.5), c[1] + Math.sin(a) * (rad + 1.5)], w.path) < (w.width ?? 1) / 2 + 0.5);
      if (mouth || !clear(p, PROP_ROOM[cls], true) || Math.hypot(p[0] - c[0], p[1] - c[1]) < 1.8) continue;
      put(cls, p, (a * 180) / Math.PI + 90);
      made++;
    }
  }
  // Carts at a street's curb: along it, a little in from its edge, away from the square and from where streets meet
  for (const w of ways.filter((x) => (x.width ?? 0) >= 2.8)) {
    if (!r.chance(D.carts)) continue;
    const cls = r.chance(0.3) ? "wagon" : "cart";
    for (let tries = 0; tries < 12; tries++) {
      const i = 1 + r.int(Math.max(1, w.path.length - 2)), a = w.path[i - 1], b = w.path[i], t = r.range(0.2, 0.8);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], side = r.chance(0.5) ? 1 : -1;
      const off = (w.width ?? 3) / 2 - 0.75, p = [a[0] + (b[0] - a[0]) * t - u[1] * off * side, a[1] + (b[1] - a[1]) * t + u[0] * off * side];
      if (ways.some((o) => o !== w && distanceToPath(p, o.path) < (o.width ?? 1) / 2 + 2.5) || squares.some((sq) => pointInPolygon(p, sq.poly) || sq.poly.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 2))) continue;
      if (!clear(p, PROP_ROOM[cls], true)) continue;
      put(cls, p, (Math.atan2(u[1], u[0]) * 180) / Math.PI + (r.chance(0.5) ? 180 : 0));
      break;
    }
  }
  // Heaps of goods against the backs of houses: a few pieces of the quarter's goods, close against a wall that no
  // street runs along
  const backs = shells.filter((sh) => sh.roofed || sh.closed || sh.use === "house").flatMap((sh) => sh.walls.filter((w) => w.type === "wall" && Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) >= 1.5).map((w) => ({ sh, w })));
  for (const { w } of backs) {
    if (!r.chance(D.heaps / 2)) continue;
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L], o = [-(w.inward?.[0] ?? 0), -(w.inward?.[1] ?? 0)];
    const mid = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    if (ways.some((x) => distanceToPath(mid, x.path) < (x.width ?? 1) / 2 + 2)) continue;
    const k = 1 + r.int(3);
    let s0 = r.range(0.6, Math.max(0.7, L - 0.6));
    for (let j = 0; j < k; j++) {
      const cls = D.goods[r.int(D.goods.length)], rad = PROP_ROOM[cls] ?? 0.5, at = Math.min(L - 0.4, s0);
      const p = [w.a[0] + u[0] * at + o[0] * (0.2 + rad), w.a[1] + u[1] * at + o[1] * (0.2 + rad)];
      if (clear(p, rad)) put(cls, p, (Math.atan2(u[1], u[0]) * 180) / Math.PI + r.range(-15, 15));
      s0 += rad * 2 + 0.1;
    }
  }
  // Awnings and signs on the street fronts (a roofed neighbor's front, else a door's side facing a street)
  for (const sh of shells) {
    const working = SIGN_USES.has(sh.use);
    const f = sh.front ?? (() => {
      const door = sh.walls.find((w) => w.type === "door" && w.side === "front");
      if (!door) return null;
      const m = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2];
      if (!ways.some((x) => distanceToPath(m, x.path) < (x.width ?? 1) / 2 + 1.5)) return null;
      const run = sh.walls.filter((w) => Math.abs((w.inward?.[0] ?? 0) - door.inward[0]) < 1e-3 && Math.abs((w.inward?.[1] ?? 0) - door.inward[1]) < 1e-3);
      const along = [door.b[0] - door.a[0], door.b[1] - door.a[1]], Lr = Math.hypot(...along), u = [along[0] / Lr, along[1] / Lr];
      const ts = run.flatMap((w) => [w.a, w.b]).map((q) => (q[0] - door.a[0]) * u[0] + (q[1] - door.a[1]) * u[1]);
      const lo = Math.min(...ts), hi = Math.max(...ts);
      return { a: [door.a[0] + u[0] * lo, door.a[1] + u[1] * lo], b: [door.a[0] + u[0] * hi, door.a[1] + u[1] * hi], inward: door.inward, door: true };
    })();
    if (!f) continue;
    const L = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), u = [(f.b[0] - f.a[0]) / L, (f.b[1] - f.a[1]) / L], o = [-f.inward[0], -f.inward[1]];
    const half = (sh.thickness ?? 0.3) / 2;
    let span = null;
    if (L > 2 * STREET_FURNITURE.awningIn + 1.2 && r.chance(working ? Math.min(1, D.awnings * 2) : D.awnings)) {
      const len = Math.min(STREET_FURNITURE.awningLongest, L - 2 * STREET_FURNITURE.awningIn), t0 = (L - len) / 2 + r.range(-0.3, 0.3) * (L - len) / 2;
      const a = [f.a[0] + u[0] * t0 + o[0] * half, f.a[1] + u[1] * t0 + o[1] * half], b = [a[0] + u[0] * len, a[1] + u[1] * len];
      const [cloth, stripe] = AWNING_COLORS[r.int(AWNING_COLORS.length)];
      span = [t0, t0 + len];
      items.push({ kind: "awning", id: `${sh.id}/awning`, from: sh.from ?? d.id, a, b, out: o, reach: r.range(...STREET_FURNITURE.awningOut), cloth, ...(stripe ? { stripe } : {}) });
      n++;
    }
    // (a sign clear of the awning, toward one end of the front: none where the awning leaves no room)
    const ends = [Math.min(L - 0.35, 0.55), Math.max(0.35, L - 0.55)].filter((t) => !span || t < span[0] - 0.25 || t > span[1] + 0.25);
    const pick = r.chance(0.5) ? 0 : 1;
    if ((working || r.chance(D.signs)) && ends.length) {
      const t = ends[Math.min(pick, ends.length - 1)], at = [f.a[0] + u[0] * t + o[0] * half, f.a[1] + u[1] * t + o[1] * half];
      items.push({ kind: "sign", id: `${sh.id}/sign`, from: sh.from ?? d.id, at, out: o, reach: STREET_FURNITURE.signOut, variant: r.int(8) });
      n++;
    }
  }
  // Steps before each street door of a building with a way in (the subject's)
  for (const sh of shells.filter((x) => !x.closed)) for (const w of sh.walls.filter((x) => x.type === "door" && Array.isArray(x.inward))) {
    const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    if (!ways.some((x) => distanceToPath(m, x.path) < (x.width ?? 1) / 2 + 1.2)) continue;
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L], o = [-w.inward[0], -w.inward[1]], half = (sh.thickness ?? 0.3) / 2, e = STREET_FURNITURE.stepWider / 2;
    const a = [w.a[0] - u[0] * e + o[0] * half, w.a[1] - u[1] * e + o[1] * half], b = [w.b[0] + u[0] * e + o[0] * half, w.b[1] + u[1] * e + o[1] * half];
    items.push({ kind: "step", id: `${sh.id}/step-${n}`, from: sh.from ?? d.id, a, b, out: o, deep: STREET_FURNITURE.stepDeep });
    n++;
  }
  // A gutter down the middle of each paved street
  for (const w of ways.filter((x) => x.class === "street" && ["cobble", "flagstone", "setts"].includes(x.surface))) { w.gutter = STREET_FURNITURE.gutter; n++; }
  return n;
}

/**
 * A court shut in by a street map's rows (roofed neighbors, closed all around) opened to the street: while some open
 * ground holding COURTS.least squares or more clear of buildings by COURTS.clear can't be walked to from the main
 * ground, the smallest roofed neighbor that stands between it and the main ground (within a square of both) is taken
 * out, with its yard, leaving a way in.
 * Changes items in place; returns how many were taken out. size: the map's [width, height] in squares.
 */
export const COURTS = { least: 4, most: 6, clear: 0.5 };
export function openCourts(items, size) {
  let removed = 0;
  for (let round = 0; round < COURTS.most; round++) {
    const { W, H, open, right, down } = walkGrid(items, size);
    // (a court is open ground: a square whose middle lies in a building or within COURTS.clear of one, a crack between
    // two walls, doesn't count toward one)
    const feet = items.filter((i) => i.kind === "building").map(footprint);
    const clearAt = (k) => { const c = [(k % W) + 0.5, Math.floor(k / W) + 0.5]; return !feet.some((f) => pointInPolygon(c, f) || distanceToPath(c, [...f, f[0]]) < COURTS.clear); };
    const comp = new Int32Array(W * H).fill(-1), sizes = [], clearN = [];
    for (let s0 = 0; s0 < W * H; s0++) {
      if (!open[s0] || comp[s0] >= 0) continue;
      const id = sizes.length, q = [s0]; comp[s0] = id; let n = 0;
      while (q.length) {
        const c = q.pop(); n++;
        const x = c % W, y = (c - x) / W;
        const go = (k, stop) => { if (!stop && open[k] && comp[k] < 0) { comp[k] = id; q.push(k); } };
        if (x + 1 < W) go(c + 1, right[c]); if (x > 0) go(c - 1, right[c - 1]);
        if (y + 1 < H) go(c + W, down[c]); if (y > 0) go(c - W, down[c - W]);
      }
      sizes.push(n);
    }
    for (let k = 0; k < W * H; k++) if (comp[k] >= 0 && clearAt(k)) clearN[comp[k]] = (clearN[comp[k]] ?? 0) + 1;
    if (sizes.length < 2) break;
    const main = sizes.indexOf(Math.max(...sizes));
    const shut = sizes.map((n, i) => i).filter((i) => i !== main && (clearN[i] ?? 0) >= COURTS.least);
    if (!shut.length) break;
    const cellsOf = (id) => { const out = []; for (let k = 0; k < W * H; k++) if (comp[k] === id) out.push([(k % W) + 0.5, Math.floor(k / W) + 0.5]); return out; };
    const mainCells = cellsOf(main);
    const shells = items.filter((i) => i.kind === "shell" && i.roofed && Array.isArray(i.ring));
    const near = (ring, cells) => cells.some((c) => distanceToPath(c, [...ring, ring[0]]) < 1);
    let took = false;
    for (const id of shut) {
      const cells = cellsOf(id);
      const between = shells.filter((sh) => near(sh.ring, cells) && near(sh.ring, mainCells));
      if (!between.length) continue;
      const area = (r) => Math.abs(r.reduce((a, p, i) => a + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2);
      const pick = between.reduce((a, b) => (area(b.ring) < area(a.ring) ? b : a));
      const ids = new Set(items.filter((i) => i.kind === "building" && (i.group ?? i.id) === pick.group).map((b) => b.id));
      for (let k = items.length - 1; k >= 0; k--) {
        const i = items[k];
        // (with what's its own: its shell, its yard and fences, its chimney smoke, anything under its id)
        if ((i.kind === "building" && ids.has(i.id)) || (i.kind === "shell" && i.group === pick.group) || (typeof i.id === "string" && [...ids].some((b) => i.id.startsWith(`${b}/`)))) items.splice(k, 1);
      }
      removed++; took = true;
      break;
    }
    if (!took) break;
  }
  return removed;
}
