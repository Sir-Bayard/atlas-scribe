/**
 * A designed dungeon's set pieces, each with working parts: a lever that opens a door elsewhere, a vault door to
 * the goal that opens only with two levers pulled, a pair of portals that carry a token each to the other. None, one or
 * two, from the stream given; each lever reachable from the entrance with the door it opens shut (and the goal's).
 * Squares are the plan's. Pure.
 */

import { pointInPolygon } from "../geom.mjs";
import { the } from "./dungeon.mjs";

/** The set pieces: a lever and its door, a vault door and its two levers, a portal pair. */
export const SET_PIECES = ["lever", "vault", "portal"];

/** The rooms a lever's door can shut: side rooms off the way. */
const SIDE = new Set(["shrine", "store", "cells", "quarters"]);
/** Rooms a lever or a portal never goes in: the way in (and a level's arrival), the goal, a lair. */
const KEEP_OUT = new Set(["entrance", "arrival", "goal", "lair", "descent"]);

/**
 * The set pieces laid in a carved dungeon. laid: layDungeon's or layMaze's; doors: the door items ({ id, a, b,
 * locked, secret, portcullis, shift }), changed in place where a lever works one (locked, needs: [lever ids], vault);
 * taken: squares ("x,y") already used (traps, their landings); avoid: boxes kept clear (stairs); count: none, one or
 * two. Returns { levers: [{ id, at, a, b, opens, name }], portals: [{ id, poly, to, note }], roomNotes, notes, keep:
 * [boxes furniture keeps clear of] }.
 */
export function placeSetPieces(laid, r, { doors = [], taken = new Set(), landings = [], avoid = [], count = "none" } = {}) {
  const out = { levers: [], portals: [], roomNotes: {}, notes: [], keep: [] };
  const want = count === "two" ? 2 : count === "one" ? 1 : 0;
  if (!want || !laid?.rooms?.length) return out;
  const roomOf = new Map(laid.rooms.map((q) => [q.id, q]));
  const roleOf = (q) => q.as ?? q.role;
  const sqIn = (q) => { const s = []; for (let y = q.rect[1]; y < q.rect[3]; y++) for (let x = q.rect[0]; x < q.rect[2]; x++) if (pointInPolygon([x + 0.5, y + 0.5], q.poly)) s.push([x, y]); return s; };
  const floor = new Map();
  for (const c of laid.corridors) if (c.kind !== "secret") for (const [x, y] of c.cells) for (let dy = 0; dy < c.wide; dy++) for (let dx = 0; dx < c.wide; dx++) if (!floor.has(`${x + dx},${y + dy}`)) floor.set(`${x + dx},${y + dy}`, null);
  for (const q of laid.rooms) for (const [x, y] of sqIn(q)) floor.set(`${x},${y}`, q.id);
  const used = new Set(taken);
  for (const b of avoid) for (let y = Math.floor(b[0][1]) - 1; y <= Math.ceil(b[2][1]); y++) for (let x = Math.floor(b[0][0]) - 1; x <= Math.ceil(b[2][0]); x++) used.add(`${x},${y}`);
  for (const q of laid.rooms) {
    for (const [px, py] of q.pillars ?? []) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) used.add(`${px + dx},${py + dy}`);
    if (q.pit) for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 1; dx++) used.add(`${Math.floor(q.pit[0]) + dx},${Math.floor(q.pit[1]) + dy}`);
  }
  // (the steps across a door's line: shut, a door blocks them)
  const cutOf = (d) => {
    const v = d.a[0] === d.b[0], lo = Math.min(v ? d.a[1] : d.a[0], v ? d.b[1] : d.b[0]), hi = Math.max(v ? d.a[1] : d.a[0], v ? d.b[1] : d.b[0]), o = [];
    for (let u = lo; u < hi; u++) o.push(v ? `${d.a[0] - 1},${u}|${d.a[0]},${u}` : `${u},${d.a[1] - 1}|${u},${d.a[1]}`);
    return o;
  };
  const entrance = laid.rooms.find((q) => q.role === "entrance") ?? laid.rooms[0];
  const start = sqIn(entrance)[0];
  // (the squares reached from the entrance with these doors shut, a maze's shifting doors of either group too)
  const shifting = { A: doors.filter((d) => d.shift === "A").flatMap(cutOf), B: doors.filter((d) => d.shift === "B").flatMap(cutOf) };
  // (a secret door counts as shut: a lever the goal needs is never behind one)
  const secret = doors.filter((d) => d.secret);
  // (all: the squares reached whichever group is shut; any: those reached with one group or the other shut)
  // (blocked: squares not stepped onto, as a portal's)
  const reached = (shutDoors, any = false, blocked = null) => {
    const groups = shifting.A.length ? [shifting.A, shifting.B] : [[]];
    let all = null;
    for (const g of groups) {
      const cut = new Set([...shutDoors.flatMap(cutOf), ...secret.flatMap(cutOf), ...g]), seen = new Set([`${start}`]), st = [start];
      while (st.length) {
        const [x, y] = st.pop();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = `${x + dx},${y + dy}`, step = dx + dy > 0 ? `${x},${y}|${k}` : `${k}|${x},${y}`;
          if (!seen.has(k) && floor.has(k) && !cut.has(step) && !blocked?.has(k)) { seen.add(k); st.push([x + dx, y + dy]); }
        }
      }
      all = all ? new Set(any ? [...all, ...seen] : [...all].filter((k) => seen.has(k))) : seen;
    }
    return all;
  };
  const box = (x, y, w = 1, h = 1) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const mid = (q) => [(q.rect[0] + q.rect[2]) / 2, (q.rect[1] + q.rect[3]) / 2];
  const roomUsed = new Set();
  // (a lever: a square of a room's floor against its wall, clear of what's used; its handle a short line across the
  // square, half a square long, a quarter in from the wall; the door's control Foundry shows is how it's pulled)
  const leverIn = (q, ok) => {
    const spots = [];
    for (const [x, y] of sqIn(q)) {
      if (used.has(`${x},${y}`) || !ok(`${x},${y}`)) continue;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (!floor.has(`${x + dx},${y + dy}`) && floor.get(`${x - dx},${y - dy}`) === q.id) spots.push({ x, y, dx, dy });
    }
    if (!spots.length) return null;
    const s = spots[r.int(spots.length)], cx = s.x + 0.5 + s.dx * 0.25, cy = s.y + 0.5 + s.dy * 0.25;
    const a = s.dx ? [cx, cy - 0.25] : [cx - 0.25, cy], b = s.dx ? [cx, cy + 0.25] : [cx + 0.25, cy];
    used.add(`${s.x},${s.y}`);
    out.keep.push(box(s.x - 0.2, s.y - 0.2, 1.4, 1.4));
    return { at: [s.x + 0.5, s.y + 0.5], a, b, wall: [s.dx, s.dy] };
  };
  const addLever = (q, spot, opens, what) => {
    const id = `lever${out.levers.length + 1}`;
    out.levers.push({ id, at: spot.at, a: spot.a, b: spot.b, wall: spot.wall, opens: opens.map((d) => d.id), name: "Lever" });
    roomUsed.add(q.id);
    (out.roomNotes[q.id] ??= []).push(`A lever here ${what}.`);
    return id;
  };
  const rooms = laid.rooms.filter((q) => !KEEP_OUT.has(q.role) && !KEEP_OUT.has(roleOf(q)));
  const order = SET_PIECES.filter((k) => k !== "vault" || !laid.maze).map((k) => [r.next(), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k);
  for (let t = 0, placed = 0; t < order.length * 3 && placed < want; t++) {
    const kind = order[t % order.length];
    let ok = false;
    if (kind === "lever" && !out.levers.some((l) => !l.vault)) {
      // (an ordinary door of a room off the way, shut until a lever pulled in another room reached without it)
      // (a side room's: never one on the way, nor one a lever, a portal or a trap's landing is in)
      const landed = (q) => landings.some((poly) => { const c = [(poly[0][0] + poly[2][0]) / 2, (poly[0][1] + poly[2][1]) / 2]; return pointInPolygon(c, q.poly); });
      const cands = doors.filter((d) => !d.locked && !d.secret && !d.portcullis && !d.shift && !d.needs).map((d) => ({ d, q: roomFor(d) })).filter(({ q }) => q && SIDE.has(q.role) && !roomUsed.has(q.id) && !landed(q));
      for (let k = 0; k < 8 && cands.length && !ok; k++) {
        const { d, q: T } = cands[r.int(cands.length)];
        const goalDoors = doors.filter((x) => x.locked);
        const seen = reached([d, ...goalDoors]);
        // (the door must truly shut the room: no other way in left open, whichever shifting group is shut)
        const anyWay = reached([d, ...goalDoors], true);
        if (sqIn(T).some((s) => anyWay.has(`${s}`))) continue;
        const R = rooms.filter((q) => q !== T && !roomUsed.has(q.id) && sqIn(q).some((s) => seen.has(`${s}`))).sort((a, b) => Math.hypot(mid(b)[0] - mid(T)[0], mid(b)[1] - mid(T)[1]) - Math.hypot(mid(a)[0] - mid(T)[0], mid(a)[1] - mid(T)[1]));
        const L = R[0];
        const spot = L && leverIn(L, (k2) => seen.has(k2));
        if (!spot) continue;
        const id = addLever(L, spot, [d], `opens the door of ${the(T.name)}`);
        d.locked = true; d.needs = [id];
        (out.roomNotes[T.id] ??= []).push(`Its door is locked until the lever in ${the(L.name)} is pulled.`);
        roomUsed.add(T.id);
        ok = true;
      }
    } else if (kind === "vault" && !out.levers.some((l) => l.vault)) {
      // (the goal's locked door a vault door: two levers in two rooms, each reached with it shut)
      const goal = laid.rooms.find((q) => q.role === "goal");
      const gd = goal && doors.filter((d) => d.locked && !d.needs && (d.room === goal.id || roomFor(d) === goal));
      if (gd?.length) {
        const seen = reached(doors.filter((x) => x.locked));
        const R = rooms.filter((q) => !roomUsed.has(q.id) && sqIn(q).some((s) => seen.has(`${s}`)));
        const picks = [], usedBefore = new Set(used), keepBefore = out.keep.length;
        for (const q of R.map((q) => [r.next(), q]).sort((a, b) => a[0] - b[0]).map(([, q]) => q)) { if (picks.length >= 2) break; const spot = leverIn(q, (k2) => seen.has(k2)); if (spot) picks.push([q, spot]); }
        // (one lever found, not two: given back)
        if (picks.length < 2) { used.clear(); for (const k of usedBefore) used.add(k); out.keep.length = keepBefore; }
        if (picks.length === 2) {
          const ids = picks.map(([q, spot]) => addLever(q, spot, gd, `is one of the two that open the vault door of ${the(goal.name)}`));
          for (const l of out.levers.filter((l) => ids.includes(l.id))) l.vault = true;
          for (const d of gd) { d.needs = ids; d.vault = true; }
          (out.roomNotes[goal.id] ??= []).push(`Its vault door opens when both levers are pulled, in ${the(picks[0][0].name)} and ${the(picks[1][0].name)}, and shuts when either is pushed back.`);
          // (its key no longer opens it: the lines saying so, and the key room's, say what it is now)
          const keyLine = (t) => t.includes(`into ${the(goal.name)} is locked; its key is in `);
          const said = (laid.notes ?? []).find(keyLine), keyName = said?.split("its key is in ")[1]?.replace(/\.$/, "");
          const keyRoom = keyName && laid.rooms.find((q) => the(q.name) === keyName);
          if (said) laid.notes = laid.notes.filter((t) => t !== said);
          for (const id of Object.keys(laid.roomNotes ?? {})) laid.roomNotes[id] = laid.roomNotes[id].filter((t) => t !== said);
          if (keyRoom) { keyRoom.keyVoid = true; (out.roomNotes[keyRoom.id] ??= []).push(`Its key once opened the door into ${the(goal.name)}; that door is a vault door now, opened by its levers alone.`); }
          out.notes.push(`${the(goal.name).replace(/^the/, "The")}'s door is a vault door: it opens when both levers are pulled, in ${the(picks[0][0].name)} and ${the(picks[1][0].name)}.`);
          ok = true;
        }
      }
    } else if (kind === "portal" && !out.portals.length) {
      // (two circles in two rooms far apart, each carrying a token to beside the other; each circle and its landing a
      // square in from the room's walls and openings, so no way through a doorway steps into it, and the dungeon still
      // walked whole around the circles; never in a room a trap already holds)
      const inner = ([a, b], q) => floor.get(`${a},${b}`) === q.id && !used.has(`${a},${b}`) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => floor.get(`${a + dx},${b + dy}`) === q.id);
      const spotIn = (q) => {
        const c = mid(q), cands = [];
        for (let y = q.rect[1]; y < q.rect[3] - 1; y++) for (let x = q.rect[0]; x < q.rect[2] - 1; x++) {
          const sq = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
          if (!sq.every((p) => inner(p, q))) continue;
          // (a landing beside it, two by two, clear too)
          for (const [lx, ly] of [[x + 2, y], [x - 2, y], [x, y + 2], [x, y - 2]]) {
            const ls = [[lx, ly], [lx + 1, ly], [lx, ly + 1], [lx + 1, ly + 1]];
            if (ls.every((p) => inner(p, q))) cands.push({ d: Math.hypot(x + 1 - c[0], y + 1 - c[1]), circle: box(x, y, 2, 2), land: box(lx, ly, 2, 2), sq: [...sq, ...ls], ring: sq });
          }
        }
        cands.sort((a, b) => a.d - b.d);
        return cands[0] ?? null;
      };
      const before = reached([]);
      const walkable = (sa, sb) => { const now = reached([], false, new Set([...sa.ring, ...sb.ring].map((p) => `${p}`))); return laid.rooms.every((q) => !sqIn(q).some((p) => before.has(`${p}`)) || sqIn(q).some((p) => now.has(`${p}`))) && [...before].every((k) => now.has(k) || [...sa.ring, ...sb.ring].some((p) => `${p}` === k)); };
      const trapped = (q) => sqIn(q).some(([a, b]) => taken.has(`${a},${b}`));
      const free = rooms.filter((q) => !roomUsed.has(q.id) && !q.pit && !trapped(q));
      const pairs = [];
      for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) pairs.push([free[i], free[j], Math.hypot(mid(free[i])[0] - mid(free[j])[0], mid(free[i])[1] - mid(free[j])[1])]);
      pairs.sort((a, b) => b[2] - a[2]);
      for (const [A, B] of pairs.slice(0, 6)) {
        const sa = spotIn(A), sb = sa && spotIn(B);
        if (!sa || !sb || !walkable(sa, sb)) continue;
        for (const s of [...sa.sq, ...sb.sq]) used.add(`${s}`);
        out.keep.push(sa.circle, sa.land, sb.circle, sb.land);
        out.portals.push({ id: "portal1", poly: sa.circle, to: { poly: sb.land }, note: `A portal in ${the(A.name)}: a creature stepping into it comes out beside its twin in ${the(B.name)}.` });
        out.portals.push({ id: "portal2", poly: sb.circle, to: { poly: sa.land }, note: `A portal in ${the(B.name)}: a creature stepping into it comes out beside its twin in ${the(A.name)}.` });
        (out.roomNotes[A.id] ??= []).push(`A portal here and its twin in ${the(B.name)} each carry a creature to the other.`);
        (out.roomNotes[B.id] ??= []).push(`A portal here and its twin in ${the(A.name)} each carry a creature to the other.`);
        roomUsed.add(A.id); roomUsed.add(B.id);
        ok = true;
        break;
      }
    }
    if (ok) placed++;
  }
  const lever = out.levers.filter((l) => !l.vault).length, vault = out.levers.some((l) => l.vault);
  const said = [lever && "a lever that opens a far door", vault && "a vault door opened by two levers", out.portals.length && "a pair of portals"].filter(Boolean);
  const placed = (lever ? 1 : 0) + (vault ? 1 : 0) + (out.portals.length ? 1 : 0);
  if (said.length) out.notes.unshift(`Set pieces: ${said.join(" and ")}.${lever || vault ? " A lever is pulled by opening its door control; the door it works opens and shuts with it." : ""}${placed < want ? " Only one fits this dungeon." : ""}`);
  else out.notes.push("No set piece fits this dungeon: its rooms are too few or too full.");
  return out;

  /** The room a door opens into, by the squares either side of it. */
  function roomFor(d) {
    const [s1, s2] = cutOf(d)[0].split("|");
    return roomOf.get(floor.get(s1)) ?? roomOf.get(floor.get(s2)) ?? null;
  }
}
