/**
 * A designed dungeon's traps (a graph's or a maze's): where a designer would put them, each with what sets it off (the
 * squares it lies on), what it does (a fall, a drop to a room or level below, doors that seal, a carrying circle, an
 * alarm, or harm the GM rolls), whether it resets, and a tell painted near it. How many: none; few (a graph's pit and
 * trapped short way, a maze's false floor); some (a few more); many. The goal, its key, a lair and the stair down stay
 * reachable from the entrance with the traps on the floor walked around (the trapped short way has its long safe way;
 * a side room can lie past a trap; a secret passage is no way around). Squares are the plan's; from the stream given.
 * Pure.
 */

import { pointInPolygon } from "../geom.mjs";
import { the } from "./dungeon.mjs";

/**
 * The traps: their names, the tell painted near each, whether a creature stepping on one stops there (a fall), whether
 * it works again (always) or until the GM resets it (once), and the kind of hazard the rules adapter links.
 */
export const TRAPS = {
  pit: { name: "Pit", tell: "flagstone", stop: true, reset: "always", hazard: "pit" },
  false: { name: "False Floor", tell: "flagstone", stop: true, reset: "always", hazard: "pit" },
  blades: { name: "Blade Trap", tell: "scratches", stop: false, reset: "once", hazard: "blades" },
  darts: { name: "Dart Trap", tell: "holes", stop: false, reset: "once", hazard: "darts" },
  rune: { name: "Rune Trap", tell: "scorch", stop: true, reset: "once", hazard: "rune" },
  slam: { name: "Sealing Room", tell: "scratches", stop: false, reset: "once", hazard: "slam" },
  gas: { name: "Gas Trap", tell: "bones", stop: false, reset: "once", hazard: "gas" },
  flood: { name: "Flooding Room", tell: "stain", stop: false, reset: "once", hazard: "flood" },
  teleport: { name: "Teleport Circle", tell: "circle", stop: true, reset: "always", hazard: null },
  alarm: { name: "Alarm", tell: "wire", stop: false, reset: "once", hazard: null },
  // (a set piece's portal, setpieces.mjs; and an outdoor map's centerpiece hazards, a region feature's trap)
  portal: { name: "Portal", tell: "circle", stop: true, reset: "always", hazard: null },
  quicksand: { name: "Quicksand", tell: null, stop: true, reset: "always", hazard: "quicksand" },
  scree: { name: "Loose Scree", tell: null, stop: false, reset: "always", hazard: "scree" },
  bridge: { name: "Rotten Footbridge", tell: null, stop: true, reset: "once", hazard: null },
  web: { name: "Webs", tell: null, stop: true, reset: "always", hazard: "web" },
};

/** How many traps beyond the few a dungeon has: a graph's, a maze's (whose few is one). */
export const TRAP_COUNTS = { none: 0, few: 0, some: 2, many: 5 };

/** Rooms a trap never goes in (by what a room is, or what it's for on a level: its arrival, its stair down). */
const NO_TRAP = new Set(["entrance", "arrival", "descent"]);
/** Rooms a party must be able to reach without crossing a trap on the floor: the goal (a level's stair down), its key, a lair. */
const MUST = new Set(["goal", "key", "lair"]);
/** Rooms whose doors can seal: side rooms and a key's room (never a room on the way, the guards' among them, which would shut it). */
const SEALABLE = new Set(["shrine", "store", "cells", "quarters", "key"]);
/** What a room is for, by its role or, on a level, its arrival or stair down. */
const roleOf = (q) => q.as ?? q.role;

/**
 * The traps laid in a carved dungeon. laid: layDungeon's or layMaze's ({ rooms, corridors, doors, zones }); doorIds:
 * the door items' ids by their sides ("x,y,x,y"); avoid: boxes kept clear (a level's stairs); amount: none, few, some
 * or many; tells: shown, faint or none; say: whether its note says how traps go off (a level below the first doesn't). Returns { traps: [{ id, trap, name, poly, note, doors, to, room }], tells:
 * [{ class, x, y, rot, s }], roomNotes: { room id: [lines] }, notes }.
 */
export function placeTraps(laid, r, { amount = "few", tells = "faint", avoid = [], doorIds = new Map(), say = true } = {}) {
  const out = { traps: [], tells: [], roomNotes: {}, notes: [] };
  if (amount === "none" || !laid?.rooms?.length) return out;
  // (a passage's width across: a maze's cells are single squares, its passages one or two wide)
  const wide = laid.corridors[0]?.span ?? laid.corridors[0]?.wide ?? 1;
  const roomOf = new Map(laid.rooms.map((q) => [q.id, q]));
  const sqIn = (q) => { const s = []; for (let y = q.rect[1]; y < q.rect[3]; y++) for (let x = q.rect[0]; x < q.rect[2]; x++) if (pointInPolygon([x + 0.5, y + 0.5], q.poly)) s.push([x, y]); return s; };
  // The floor, square by square, and which room each of a room's squares is in
  const floor = new Map();
  for (const c of laid.corridors) for (const [x, y] of c.cells) for (let dy = 0; dy < c.wide; dy++) for (let dx = 0; dx < c.wide; dx++) if (!floor.has(`${x + dx},${y + dy}`)) floor.set(`${x + dx},${y + dy}`, null);
  for (const q of laid.rooms) for (const [x, y] of sqIn(q)) floor.set(`${x},${y}`, q.id);
  // (squares not to put a trap on: stairs, pits, pillars, and what's taken)
  const taken = new Set();
  for (const b of avoid) for (let y = Math.floor(b[0][1]) - 1; y <= Math.ceil(b[2][1]); y++) for (let x = Math.floor(b[0][0]) - 1; x <= Math.ceil(b[2][0]); x++) taken.add(`${x},${y}`);
  for (const q of laid.rooms) for (const [px, py] of q.pillars ?? []) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) taken.add(`${px + dx},${py + dy}`);
  // (a secret passage is painted as rock: no trap in it, nor a square from its ends; nor is it a way around a trap)
  const blocked = new Set();
  for (const c of laid.corridors.filter((c) => c.kind === "secret")) for (const [x, y] of c.cells) for (let dy = -1; dy <= c.wide; dy++) for (let dx = -1; dx <= c.wide; dx++) {
    taken.add(`${x + dx},${y + dy}`);
    if (dx >= 0 && dy >= 0 && dx < c.wide && dy < c.wide && floor.get(`${x + dx},${y + dy}`) === null) blocked.add(`${x + dx},${y + dy}`);
  }
  const entrance = laid.rooms.find((q) => q.role === "entrance") ?? laid.rooms[0];
  const start = sqIn(entrance)[0];
  // (the rooms that matter reached from the entrance with these squares walked around, as well as the traps laid)
  // (a maze's shifting doors, each group shut in turn: the steps across a group's doors)
  const shut = { A: new Set(), B: new Set() };
  for (const d of laid.doors.filter((d) => d.shift)) {
    const v = d.a[0] === d.b[0], lo = Math.min(v ? d.a[1] : d.a[0], v ? d.b[1] : d.b[0]), hi = Math.max(v ? d.a[1] : d.a[0], v ? d.b[1] : d.b[0]);
    for (let u = lo; u < hi; u++) shut[d.shift].add(v ? `${d.a[0] - 1},${u}|${d.a[0]},${u}` : `${u},${d.a[1] - 1}|${u},${d.a[1]}`);
  }
  const groups = shut.A.size || shut.B.size ? [shut.A, shut.B] : [new Set()];
  const reachAll = (extra) => groups.every((cut) => {
    if (!start) return false;
    const seen = new Set([`${start}`]), st = [start];
    while (st.length) {
      const [x, y] = st.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${x + dx},${y + dy}`, step = dx + dy > 0 ? `${x},${y}|${k}` : `${k}|${x},${y}`;
        if (!seen.has(k) && floor.has(k) && !blocked.has(k) && !extra.has(k) && !cut.has(step)) { seen.add(k); st.push([x + dx, y + dy]); }
      }
    }
    return laid.rooms.filter((q) => MUST.has(q.role)).every((q) => sqIn(q).some((s) => seen.has(`${s}`)));
  });
  const box = (x, y, w = 1, h = 1) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  // (a room's middle, a square in from its walls: the whole of a plain box's, or two squares by two at a round or
  // cross-shaped room's middle, null when that isn't all floor)
  const inset = (q) => {
    const [a, b, c, d] = q.rect;
    if (q.pillars?.length) return null;
    const plain = q.poly.length === 4 && q.poly.every(([x, y]) => (x === a || x === c) && (y === b || y === d));
    if (plain) return c - a > 2 && d - b > 2 ? box(a + 1, b + 1, c - a - 2, d - b - 2) : null;
    const mx = Math.floor((a + c) / 2) - 1, my = Math.floor((b + d) / 2) - 1;
    return [[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => floor.get(`${mx + dx},${my + dy}`) === q.id) ? box(mx, my, 2, 2) : null;
  };
  // (where a carried token lands in a room: its middle if that's clear, else two squares by two of its floor nearest the
  // middle, clear of its pillars, its pit and the traps in it; null for a room with none)
  const landIn = (q) => {
    const clear = (x, y) => floor.get(`${x},${y}`) === q.id && !taken.has(`${x},${y}`) && !(q.pit && Math.abs(q.pit[0] - x - 0.5) < 2 && Math.abs(q.pit[1] - y - 0.5) < 2);
    const m = inset(q);
    if (m && !q.pit && squaresOf(m).every(([x, y]) => clear(x, y))) return m;
    const c = mid(q.poly);
    let best = null;
    for (let y = q.rect[1]; y < q.rect[3] - 1; y++) for (let x = q.rect[0]; x < q.rect[2] - 1; x++) {
      if (![[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => clear(x + dx, y + dy))) continue;
      const dd = Math.hypot(x + 1 - c[0], y + 1 - c[1]);
      if (!best || dd < best[0]) best = [dd, box(x, y, 2, 2)];
    }
    return best?.[1] ?? null;
  };
  const squaresOf = (poly) => { const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), o = []; for (let y = Math.min(...ys); y < Math.max(...ys); y++) for (let x = Math.min(...xs); x < Math.max(...xs); x++) o.push([x, y]); return o; };
  const mid = (poly) => [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
  const roomUsed = new Set();
  const add = (trap, poly, note, { doors = [], to = null, room = null, tell = null, pin = true } = {}) => {
    const T = TRAPS[trap];
    out.traps.push({ id: `trap${out.traps.length + 1}`, trap, name: T.name, poly, note, doors, to, room });
    if (room) { roomUsed.add(room); if (pin) (out.roomNotes[room] ??= []).push(`${T.name}: ${note}`); }
    if (tells !== "none" && T.tell) {
      const at = tell ?? mid(poly);
      out.tells.push({ class: T.tell, x: at[0], y: at[1], rot: r.int(360), s: 0.8 + r.next() * 0.4, ...(tells === "faint" ? { faint: true } : {}) });
    }
  };
  // The few: a graph's pit (dropping one way to a room further on, or to the level below) and its trapped short way
  for (const z of laid.zones ?? []) {
    if (z.name === "Pit") {
      const A = laid.rooms.find((q) => q.pit && pointInPolygon(q.pit, z.poly));
      const B = z.to ? roomOf.get(z.to) : null;
      const land = B ? landIn(B) : null;
      const to = z.down != null ? { poly: z.poly, down: z.down } : land ? { poly: land } : null;
      // (its room's pin already says where it drops; a pit with nowhere to land a token is a plain pit)
      add("pit", z.poly, to ? z.note : "A covered pit: a creature stepping on it falls in.", { to, room: A?.id ?? null, pin: false });
      if (land) for (const s of squaresOf(land)) taken.add(`${s}`);
      for (const k of floor.keys()) { const [x, y] = k.split(",").map(Number); if (pointInPolygon([x + 0.5, y + 0.5], z.poly)) taken.add(k); }
    } else if (z.class === "hazard" && z.name === "Trapped Passage") {
      add("blades", z.poly, "Blades sweep the short way when a creature steps on the hidden plate. The long way around is safe.");
      // (the short way is a trap: no way around another one)
      for (const k of floor.keys()) { const [x, y] = k.split(",").map(Number); if (pointInPolygon([x + 0.5, y + 0.5], z.poly)) { taken.add(k); blocked.add(k); } }
    }
  }
  // (a maze's few: one false floor in a passage)
  const extra = TRAP_COUNTS[amount] ?? 0;
  const pool = laid.maze ? ["false", ...(extra ? ["teleport", "darts", "alarm", "slam", "gas", "false", "rune"] : [])] : ["rune", "darts", "slam", "false", "gas", "teleport", "alarm", "flood"];
  const want = laid.maze ? 1 + extra : extra;
  // Passage squares a trap can lie on: open floor outside the rooms, clear of what's taken, not by the entrance
  const near = (k, q, d) => { const [x, y] = k.split(",").map(Number); return x >= q.rect[0] - d && x < q.rect[2] + d && y >= q.rect[1] - d && y < q.rect[3] + d; };
  const passage = [...floor.entries()].filter(([k, room]) => room === null && !taken.has(k) && !near(k, entrance, 3)).map(([k]) => k);
  const pickRun = (len) => {
    // (a straight run of len passage squares, a passage's width across)
    for (let t = 0; t < 40 && passage.length; t++) {
      const [x, y] = passage[r.int(passage.length)].split(",").map(Number);
      for (const [dx, dy] of r.chance(0.5) ? [[1, 0], [0, 1]] : [[0, 1], [1, 0]]) {
        const sq = [];
        for (let i = 0; i < len; i++) for (let j = 0; j < wide; j++) sq.push(dx ? [x + i, y + j] : [x + j, y + i]);
        // (a passage wider than one square: the run spans it, wall on either side, never lying along it)
        const spans = wide < 2 || [...Array(len).keys()].every((i) => [-1, wide].every((j) => !floor.has(dx ? `${x + i},${y + j}` : `${x + j},${y + i}`)));
        if (spans && sq.every(([a, b]) => floor.get(`${a},${b}`) === null && !taken.has(`${a},${b}`)) && reachAll(new Set(sq.map((s) => `${s}`)))) return { sq, dx, dy, x, y };
      }
    }
    return null;
  };
  const takeRun = (run) => { for (const s of run.sq) { taken.add(`${s}`); blocked.add(`${s}`); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) taken.add(`${s[0] + dx},${s[1] + dy}`); } };
  // (a room's doors, as the door items' ids: only a room whose every way in has a door can be sealed)
  const doorsOf = (q) => {
    const ds = laid.doors.filter((d) => d.room === q.id);
    const ids = ds.map((d) => doorIds.get([...d.a, ...d.b].join(",")));
    return ds.length && ids.every(Boolean) ? ids : null;
  };
  const pickRoom = (ok) => {
    const rooms = laid.rooms.filter((q) => !NO_TRAP.has(q.role) && !NO_TRAP.has(roleOf(q)) && !roomUsed.has(q.id) && ok(q) && !avoid.some((b) => pointInPolygon([(b[0][0] + b[2][0]) / 2, (b[0][1] + b[2][1]) / 2], q.poly)));
    return rooms.length ? rooms[r.int(rooms.length)] : null;
  };
  const counts = {};
  // (a graph's extras in an order by the seed; a maze's false floor first)
  const order = laid.maze ? pool : pool.map((k) => [r.next(), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k);
  for (let t = 0, placed = 0; t < want * 6 && placed < want && order.length; t++) {
    const kind = order[t % order.length];
    if ((counts[kind] ?? 0) >= (kind === "false" ? 2 : 1)) continue;
    let ok = false;
    if (kind === "false" || kind === "alarm" || kind === "darts") {
      const run = pickRun(kind === "darts" ? 3 : 1);
      if (run) {
        const xs = run.sq.map((s) => s[0]), ys = run.sq.map((s) => s[1]), poly = box(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1);
        const guard = laid.rooms.filter((q) => q.role === "goal" || q.role === "lair").sort((a, b) => Math.hypot(mid(a.poly)[0] - xs[0], mid(a.poly)[1] - ys[0]) - Math.hypot(mid(b.poly)[0] - xs[0], mid(b.poly)[1] - ys[0]))[0];
        const note = kind === "false" ? "A false floor over a shallow pit: a creature stepping on it falls in." : kind === "darts" ? "Darts fire from holes in the walls when a creature crosses this stretch." : `A tripwire across the passage: it rings a bell in ${guard ? the(guard.name) : "the dungeon"}, warning whatever waits there.`;
        add(kind, poly, note);
        takeRun(run);
        ok = true;
      }
    } else if (kind === "rune") {
      // (on the door to the goal or a lair, a locked door: the squares outside it)
      const doors = laid.doors.filter((d) => d.kind === "locked" && (roomOf.get(d.room)?.role === "goal" || roomOf.get(d.room)?.role === "lair") && !roomUsed.has(`rune:${d.room}`));
      for (const d of doors) {
        const q = roomOf.get(d.room), v = d.a[0] === d.b[0], lo = Math.min(v ? d.a[1] : d.a[0], v ? d.b[1] : d.b[0]), hi = Math.max(v ? d.a[1] : d.a[0], v ? d.b[1] : d.b[0]);
        const sq = [];
        for (let u = lo; u < hi; u++) { const s1 = v ? [d.a[0] - 1, u] : [u, d.a[1] - 1], s2 = v ? [d.a[0], u] : [u, d.a[1]]; sq.push(floor.get(`${s1}`) === d.room ? s2 : s1); }
        if (!sq.every((s) => floor.get(`${s}`) === null && !taken.has(`${s}`))) continue;
        const xs = sq.map((s) => s[0]), ys = sq.map((s) => s[1]);
        add("rune", box(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1), `A rune on the door of ${the(q.name)}: it goes off when a creature comes up to the door.`);
        roomUsed.add(`rune:${d.room}`);
        for (const s of sq) taken.add(`${s}`);
        ok = true;
        break;
      }
    } else if (kind === "slam" || kind === "gas" || kind === "flood") {
      const q = pickRoom((q) => SEALABLE.has(q.role) && doorsOf(q) && inset(q) && !q.pit);
      if (q) {
        const what = { slam: "slam shut and lock", gas: "lock and the room fills with gas", flood: "lock and water pours in" }[kind];
        const poly = inset(q), xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
        add(kind, poly, `The doors of ${the(q.name)} ${what} when a creature reaches the middle of the room.`, { doors: doorsOf(q), room: q.id, tell: [Math.min(...xs) + r.next() * (Math.max(...xs) - Math.min(...xs)), Math.min(...ys) + r.next() * (Math.max(...ys) - Math.min(...ys))] });
        ok = true;
      }
    } else if (kind === "teleport") {
      // (a circle in one room carrying a creature to another, far off: the entrance now and then)
      const A = pickRoom((q) => q.role !== "goal" && q.role !== "lair" && inset(q) && !q.pit);
      if (A) {
        const far = laid.rooms.filter((q) => q !== A && q.role !== "goal" && q.role !== "lair" && !q.pit && !roomUsed.has(q.id) && landIn(q) && !avoid.some((b) => pointInPolygon([(b[0][0] + b[2][0]) / 2, (b[0][1] + b[2][1]) / 2], q.poly))).sort((a, b) => Math.hypot(mid(b.poly)[0] - mid(A.poly)[0], mid(b.poly)[1] - mid(A.poly)[1]) - Math.hypot(mid(a.poly)[0] - mid(A.poly)[0], mid(a.poly)[1] - mid(A.poly)[1]));
        const B = far[r.int(Math.min(2, far.length))];
        if (B) {
          const c = mid(inset(A)), poly = box(Math.floor(c[0]) - 1, Math.floor(c[1]) - 1, 2, 2);
          if ([[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => { const k = `${Math.floor(c[0]) - 1 + dx},${Math.floor(c[1]) - 1 + dy}`; return floor.get(k) === A.id && !taken.has(k); })) {
            const land = landIn(B);
            add("teleport", poly, `A circle carved in the floor of ${the(A.name)}: a creature stepping on it is carried to ${the(B.name)}.`, { to: { poly: land }, room: A.id });
            for (const s of [...squaresOf(poly), ...squaresOf(land)]) taken.add(`${s}`);
            roomUsed.add(B.id);
            (out.roomNotes[B.id] ??= []).push(`The teleport circle in ${the(A.name)} brings a creature here.`);
            ok = true;
          }
        }
      }
    }
    if (ok) { counts[kind] = (counts[kind] ?? 0) + 1; placed++; }
  }
  if (out.traps.length) {
    const names = out.traps.map((t) => t.name.toLowerCase());
    const tally = [...new Set(names)].map((n) => { const k = names.filter((x) => x === n).length; return k > 1 ? `${k} ${n === "false floor" ? "false floors" : `${n}s`}` : `${/^[aeiou]/.test(n) ? "an" : "a"} ${n}`; });
    out.notes.push(`Traps: ${tally.length > 1 ? `${tally.slice(0, -1).join(", ")} and ${tally.at(-1)}` : tally[0]}.${say ? " Each goes off on its own as a token steps in and tells you in chat." : ""}`);
  }
  return out;
}
