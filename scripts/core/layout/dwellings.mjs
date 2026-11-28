/**
 * Cliff dwellings on a battle map: ledges cut along a cliff's face, one behind and above another, each a level of the
 * scene, with rooms cut into the rock behind each ledge: dwellings with a fire pit, a granary, a shrine on the top
 * tier. Ladders climb from the canyon floor to the lowest ledge; a stair cut through the rock between two rooms climbs
 * from each ledge to the next.
 *
 * Laid out for a dwellings area (class "dwellings") whose `face` is the cliff's edge (two points along it, kept straight
 * and square to the map by the brief), `rock` a point on its high ground, and `tiers` how many ledges. Laid in the
 * face's own frame (x along it, y out from the rock, so the rock is at y < 0) and moved onto the map, so a plan turned
 * any of its eight ways keeps its dwellings in the cliff. Its items: an interior for each tier on its floor (the ledge
 * and its rooms, flagged ledge), its ladders and stairs. Pure; squares.
 */
import { rng } from "../rng.mjs";
import { alongWalls, boxAt } from "./castle.mjs";
import { FLOORS } from "./rooms.mjs";

/**
 * Sizes in squares: a ledge's depth and the rooms' behind it (so a tier's whole depth); a room's least and most width
 * and the rock between rooms; a stair's width; a ladder's length and width; how far in from the map's sides.
 */
export const DWELL = { ledge: 2.5, room: 4, least: 3, most: 5, rock: 1, stair: 1.5, ladder: [1.6, 1], side: 1.5 };

/** What each kind of room holds. */
const KIT = {
  dwelling: ["firepit", "bed.single", "rug", "chest", "shelf.goods"],
  granary: ["barrel", "barrel", "crate", "crate", "hay", "barrel"],
  shrine: ["altar", "brazier", "brazier"],
};

const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => [r3(p[0]), r3(p[1])];

/** How many tiers fit in rock `depth` squares deep behind a face, given the most asked. */
export function tiersFit(depth, asked) {
  return Math.max(0, Math.min(asked, Math.floor((depth - 1) / (DWELL.ledge + DWELL.room))));
}

/**
 * A dwellings area's works. items: the layout's, pushed onto; f: the area feature; seed: the plan's. Returns how many
 * tiers were laid.
 */
export function dwellingWorks(items, f, seed, notes = []) {
  const ok = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const face = Array.isArray(f.face) ? f.face.filter(ok) : [];
  if (face.length < 2 || !ok(f.rock)) return 0;
  const r = rng(seed ?? 1, "dwellings", f.id), from = f.id;
  // (the frame: o the face's first point, e along it, n out from the rock; the rock's depth behind the face)
  const o = face[0], L = Math.hypot(face.at(-1)[0] - o[0], face.at(-1)[1] - o[1]);
  if (L < 8) return 0;
  const e = [(face.at(-1)[0] - o[0]) / L, (face.at(-1)[1] - o[1]) / L];
  let n = [-e[1], e[0]];
  if ((f.rock[0] - o[0]) * n[0] + (f.rock[1] - o[1]) * n[1] > 0) n = [-n[0], -n[1]];
  // (the rock point is halfway back across the high ground: the rock's depth behind the face is twice its distance)
  const depth = -2 * ((f.rock[0] - o[0]) * n[0] + (f.rock[1] - o[1]) * n[1]);
  const W = (x, y) => pt([o[0] + e[0] * x + n[0] * y, o[1] + e[1] * x + n[1] * y]);
  const rect = (x0, y0, x1, y1) => [W(x0, y0), W(x1, y0), W(x1, y1), W(x0, y1)];
  const seg = (type, a, b) => ({ type, a: W(...a), b: W(...b) });
  const up = [-n[0], -n[1]], rotUp = r3((Math.atan2(up[1], up[0]) * 180) / Math.PI);
  const yF = 0, x0 = DWELL.side, x1 = L - DWELL.side;
  const asked = Math.max(1, Math.min(3, Number(f.tiers) || 2)), tiers = tiersFit(depth, asked);
  if (!tiers) { notes.push({ level: "warning", id: from, message: "The cliff has no room above its face for a ledge and the rooms behind it, so it has no dwellings." }); return 0; }
  if (tiers < asked) notes.push({ level: "info", id: from, message: `The cliff has room for ${tiers === 1 ? "one tier" : `${tiers} tiers`} of dwellings above its face, not ${asked}.` });
  const D = DWELL.ledge + DWELL.room;
  // (each tier's rooms along its ledge: widths by the seed, rock between; the gap where its stair up goes, near the
  // middle, a different place on each tier)
  const out = [], carry = [];
  let ladders = [];
  for (let t = 1; t <= tiers; t++) {
    const tr = r.fork("tier", t);
    const front = yF - (t - 1) * D, back = front - DWELL.ledge, top = back - DWELL.room;
    const ledge = rect(x0, back, x1, front);
    // (the stair's gap: a third to two thirds along, moved on each tier so the stairs don't stack)
    const upX = t < tiers ? x0 + (x1 - x0) * (0.3 + 0.4 * tr.next()) : null;
    const rooms = [], walls = [], furniture = [], stairs = [], spans = [];
    // (the passage up from the tier below, on this tier's level: its sides and its foot closed, open onto this ledge)
    for (const c of carry.splice(0)) {
      rooms.push({ kind: "passage", poly: rect(c.sx, c.head, c.sx + DWELL.stair, c.foot), floor: "stone", private: false, below: true });
      walls.push(seg("wall", [c.sx, c.foot], [c.sx, c.head]), seg("wall", [c.sx + DWELL.stair, c.foot], [c.sx + DWELL.stair, c.head]), seg("wall", [c.sx, c.foot], [c.sx + DWELL.stair, c.foot]));
    }
    const doors = [];
    let x = x0 + DWELL.rock;
    const kinds = [];
    while (x + DWELL.least <= x1 - DWELL.rock + 1e-6) {
      let w = Math.min(DWELL.most, DWELL.least + tr.int(DWELL.most - DWELL.least + 1));
      if (x + w > x1 - DWELL.rock) w = Math.floor(x1 - DWELL.rock - x);
      if (w < DWELL.least) break;
      // (the stair's gap instead, where it falls)
      if (upX != null && !stairs.length && x + w > upX - DWELL.stair / 2 && x <= upX + DWELL.stair / 2) {
        const sx = Math.max(x, Math.min(upX - DWELL.stair / 2, x1 - DWELL.rock - DWELL.stair));
        const at = W(sx + DWELL.stair / 2, (back + top) / 2);
        stairs.push({ kind: "stairs", id: `${from}/stair${t}`, from, group: `${from}/tier${t}`, at, rot: rotUp, len: DWELL.room, width: DWELL.stair, floors: [t, t + 1], material: "stone", ledge: true, box: boxAt(at, up, DWELL.room, DWELL.stair) });
        // (the passage's rock sides, up to the next ledge, and the rock across its head: on this level it ends there;
        // the next tier has the passage too, closed at its foot, open onto its ledge)
        walls.push(seg("wall", [sx, back], [sx, top]), seg("wall", [sx + DWELL.stair, back], [sx + DWELL.stair, top]), seg("wall", [sx, top], [sx + DWELL.stair, top]));
        carry.push({ sx, foot: back, head: top });
        rooms.push({ kind: "passage", poly: rect(sx, top, sx + DWELL.stair, back), floor: "stone", private: false });
        spans.push([sx, sx + DWELL.stair]);
        x = sx + DWELL.stair + DWELL.rock;
        continue;
      }
      const kind = t === tiers && !kinds.includes("shrine") && tr.chance(0.5) ? "shrine" : t === 1 && !kinds.includes("granary") && tr.chance(0.5) ? "granary" : "dwelling";
      kinds.push(kind);
      const poly = rect(x, top, x + w, back);
      rooms.push({ kind, poly, floor: kind === "shrine" ? "stone" : "earth", private: true });
      spans.push([x, x + w]);
      // (its rock walls on three sides; its front on the ledge with a door and a window)
      walls.push(seg("wall", [x, top], [x + w, top]), seg("wall", [x, top], [x, back]), seg("wall", [x + w, top], [x + w, back]));
      const dx = x + (w >= 4 ? 1 + tr.int(Math.floor(w - 2)) : w / 2 - 0.5);
      // (a window to the door's right where there's wall enough, else to its left, a fifth of a square clear of it)
      const door = [dx, dx + 1], win = dx + 1 + 0.2 <= x + w - 1.2 ? [x + w - 1.2, x + w - 0.6] : x + 1.2 + 0.2 <= dx ? [x + 0.6, x + 1.2] : null;
      const cuts = [door, ...(win ? [win] : [])].sort((a, b) => a[0] - b[0]);
      let cx = x;
      for (const c of cuts) {
        if (c[0] > cx + 1e-6) walls.push(seg("wall", [cx, back], [c[0], back]));
        walls.push(seg(c === door ? "door" : "window", [c[0], back], [c[1], back]));
        cx = c[1];
      }
      if (cx < x + w - 1e-6) walls.push(seg("wall", [cx, back], [x + w, back]));
      doors.push(W(dx + 0.5, back));
      furniture.push(...alongWalls(rect(x + 0.05, top + 0.05, x + w - 0.05, back - 0.05), KIT[kind], { doors: [W(dx + 0.5, back)], r: tr.fork("kit", rooms.length) }));
      x += w + DWELL.rock;
    }
    // (the rock face behind the ledge between rooms, and at its ends)
    const openings = spans.sort((a, b) => a[0] - b[0]);
    let bx = x0;
    for (const [a, b] of openings) { if (a > bx + 1e-6) walls.push(seg("wall", [bx, back], [a, back])); bx = b; }
    if (bx < x1 - 1e-6) walls.push(seg("wall", [bx, back], [x1, back]));
    walls.push(seg("wall", [x0, back], [x0, front]), seg("wall", [x1, back], [x1, front]));
    // (the ledge's lip stops nothing: a step off it is a fall the GM rules on)
    // (what the painter needs: the tier's band from its lip back to its rooms' backs, the cliff's rock rising behind it
    // to the higher tiers and beyond, and which way is out)
    const band = rect(x0 - DWELL.side, top - 0.6, x1 + DWELL.side, front);
    const rock = rect(-6, -depth - 6, L + 6, top - 0.6);
    out.push({ kind: "interior", id: `${from}/tier${t}`, from, group: `${from}/tier${t}`, use: "dwellings", floor: t, ledge: { t, tiers, ledge, band, rock, lip: [W(x0, front), W(x1, front)], out: pt(n) }, rooms: [{ kind: "ledge", poly: ledge, floor: "stone", private: false }, ...rooms], walls, thickness: 0.3, material: "masonry", furniture });
    items.push(...stairs);
    // (light: a fire pit's, a shrine's braziers)
    for (const p of furniture.filter((q) => q.f === "firepit" || q.f === "brazier")) items.push({ kind: "light", id: `${from}/tier${t}-${p.f}${items.length}`, from, class: p.f, at: [p.x, p.y], elevation: t * FLOORS.height, floor: t, prop: null });
    // (from the canyon floor to the lowest ledge: two ladders against the face, apart)
    if (t === 1) {
      const [LL, LW] = DWELL.ladder;
      const spots = [0.2, 0.8, 0.35, 0.65, 0.5].map((s) => x0 + 1 + (x1 - x0 - 2) * s);
      for (const sx of spots) {
        if (ladders.length >= 2) break;
        if (ladders.some((l) => l.x - sx < 4 && sx - l.x < 4)) continue;
        const at = W(sx, front + 0.05);
        ladders.push({ x: sx, kind: "stairs", id: `${from}/ladder${ladders.length + 1}`, from, group: `${from}/tier1`, at, rot: rotUp, len: LL, width: LW, floors: [0, 1], material: "wood", painted: true, ladder: true, ledge: true, box: boxAt(at, up, LL, LW) });
      }
    }
  }
  items.push(...out, ...ladders.map(({ x, ...l }) => l));
  // (nothing scattered on the cliff's rock, under the ledges, nor at a ladder's foot)
  const onRock = (q) => (q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1] < 0.2;
  const feet = ladders.map((l) => [l.at[0] + n[0] * DWELL.ladder[0] / 2, l.at[1] + n[1] * DWELL.ladder[0] / 2]);
  for (let k = items.length - 1; k >= 0; k--) {
    const i = items[k];
    if ((i.kind !== "prop" && i.kind !== "tree") || i.floor > 0 || !Number.isFinite(i.x) || !Number.isFinite(i.y)) continue;
    if (onRock([i.x, i.y]) || feet.some((f) => Math.hypot(f[0] - i.x, f[1] - i.y) < 1.8)) items.splice(k, 1);
  }
  return tiers;
}
