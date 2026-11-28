/**
 * An arena on a battle map: an oval of sand inside a podium wall, tiered stands rising around it to the outer wall, a
 * box for its patron on one side of the stands, two great gates at the ends of its long axis, stair halls up through
 * the stands' vaults, and below the sand an undercroft of pens and cells along a corridor, a lift up to the sand and a
 * stair down from one gate's passage.
 *
 * Laid out for an arena area (class "arena") whose shape is an ellipse (its outer wall), `stands` how deep the stands
 * are, `boxAt` a point on the side the box faces from, `downAt` a point at the end whose gate has the stair down. Laid
 * in the oval's own frame (x along its long axis, y across, the box at y > 0) and moved onto the map, so a plan turned
 * any of its eight ways keeps its arena. Its items: an interior on the ground (the sand, the gate passages, the stair
 * halls, and the walls of the podium, the outer wall and the vaults), one on floor 1 (the stands and the box), one on
 * floor -1 (the undercroft), each flagged arena; stairs, the lift, and torches and braziers. Pure; squares.
 */
import { alongWalls, boxAt, ringWalls, lengthAt } from "./castle.mjs";
import { FLOORS } from "./rooms.mjs";
import { rng } from "../rng.mjs";

/**
 * Sizes in squares: a gate's width; a stair hall's width and depth; a stair's length and width; the box's width,
 * depth and how far it stands out over the sand; the undercroft's corridor and cells; the lift's length and width; how
 * many sides the ovals have; the stands' step; where the stair halls stand (degrees around the oval from the end of its
 * long axis); the least depth of stands that holds a stair hall and the undercroft's corridor.
 */
export const ARENA = { gate: 3, hall: [3.2, 3.6], stair: [2.4, 1.6], box: [5, 3.2, 1], corridor: 2.4, cell: [3, 2.4], lift: [2, 1.3], sides: 64, step: 0.75, halls: [60, 120, 240, 300], least: 5 };

const KIT = { box: ["chair", "chair", "chair", "table.long"], pen: ["hay", "trough"], cell: ["bench", "bones"], ready: ["weapon.rack", "armor.stand", "weapon.rack"] };

const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => [r3(p[0]), r3(p[1])];

/**
 * An arena area's works. items: pushed onto; f: the feature; seed: the plan's. Returns true when laid.
 */
export function arenaWorks(items, f, seed, notes = []) {
  const el = f.shape?.ellipse;
  if (!Array.isArray(el) || el.length < 4 || !el.slice(0, 4).every(Number.isFinite)) { notes.push({ level: "warning", id: f.id, message: "An arena's shape must be an ellipse (its outer wall), so this one isn't laid out." }); return false; }
  if (Number(f.rot)) notes.push({ level: "info", id: f.id, message: "An arena's oval lies square to the map, so its turn is left out." });
  const [cx, cy, rx, ry] = el, from = f.id, r = rng(seed ?? 1, "arena", from);
  // (the frame: e along the long axis, n across it toward the box)
  const long = rx >= ry, A = Math.max(rx, ry), B = Math.min(rx, ry);
  const e = long ? [1, 0] : [0, 1];
  let n = long ? [0, 1] : [1, 0];
  const bx = Array.isArray(f.boxAt) ? f.boxAt : [cx + n[0], cy + n[1]];
  if ((bx[0] - cx) * n[0] + (bx[1] - cy) * n[1] < 0) n = [-n[0], -n[1]];
  const dx = Array.isArray(f.downAt) ? f.downAt : [cx - e[0], cy - e[1]], sd = (dx[0] - cx) * e[0] + (dx[1] - cy) * e[1] >= 0 ? 1 : -1;
  // (stands deep enough for a stair hall and the undercroft's corridor under them; the sand at least 3 squares across
  // its short way)
  const S = Math.max(ARENA.least, Math.min(Number(f.stands) || 6, B - 3)), a = A - S, b = B - S;
  if (a < 4 || b < 3) { notes.push({ level: "warning", id: from, message: `The arena is too small for stands ${ARENA.least} squares deep and its sand, so it isn't laid out.` }); return false; }
  if (Number(f.stands) && Number(f.stands) !== S) notes.push({ level: "info", id: from, message: `The arena's stands are ${S} squares deep, not ${f.stands}: ${Number(f.stands) < S ? `a stair hall needs ${ARENA.least}` : "the sand needs room"}.` });
  const W = (x, y) => pt([cx + e[0] * x + n[0] * y, cy + e[1] * x + n[1] * y]);
  const angle = (u) => r3((Math.atan2(u[1], u[0]) * 180) / Math.PI);
  const dirW = (x, y) => [e[0] * x + n[0] * y, e[1] * x + n[1] * y];
  const oval = (p, q, k = ARENA.sides) => Array.from({ length: k }, (_, i) => { const t = (i / k) * 2 * Math.PI; return W(p * Math.cos(t), q * Math.sin(t)); });
  const seg = (type, p, q) => ({ type, a: W(...p), b: W(...q) });
  const rect = (x0, y0, x1, y1) => [W(x0, y0), W(x1, y0), W(x1, y1), W(x0, y1)];
  // (where a line y = h runs out of an oval p by q: its x, or 0)
  const xAt = (p, q, h) => p * Math.sqrt(Math.max(0, 1 - (h / q) ** 2));
  const mid = [cx, cy], g2 = ARENA.gate / 2;

  // The ground: the sand inside the podium, the two gate passages through the vaults, the stair halls
  const podium = oval(a, b), outer = oval(A, B);
  const at = (ring, x, y) => lengthAt(ring, W(x, y));
  const wallsG = [];
  // (the podium: solid but for its gates' portcullises at the ends of the long axis)
  wallsG.push(...ringWalls(podium, [{ s: at(podium, a, 0), w: ARENA.gate, type: "portcullis" }, { s: at(podium, -a, 0), w: ARENA.gate, type: "portcullis" }], mid).map(({ type, a: p, b: q }) => ({ type, a: p, b: q })));
  // (the outer wall: its great gates, double doors, and a door into each stair hall)
  const hallT = ARENA.halls.map((d) => (d * Math.PI) / 180);
  wallsG.push(...ringWalls(outer, [{ s: at(outer, A, 0), w: ARENA.gate, type: "door" }, { s: at(outer, -A, 0), w: ARENA.gate, type: "door" }, ...hallT.map((t) => ({ s: at(outer, A * Math.cos(t), B * Math.sin(t)), w: ARENA.hall[0] - 0.4, type: "door" }))], mid).map(({ type, a: p, b: q }) => ({ type, a: p, b: q, ...(type === "wall" ? { outer: true } : {}) })));
  // (each gate's passage: its two sides through the vaults)
  const rooms = [{ kind: "sand", poly: podium, floor: "sand", private: false }], passages = [];
  for (const s2 of [1, -1]) {
    // (its sides run a little past the podium's and the outer wall's lines, which are the ovals' chords, so no crack
    // is left where they meet)
    const x0 = s2 * xAt(a, b, g2), x1 = s2 * xAt(A, B, g2);
    wallsG.push(seg("wall", [x0 - s2 * 0.05, -g2], [x1 + s2 * 0.05, -g2]), seg("wall", [x0 - s2 * 0.05, g2], [x1 + s2 * 0.05, g2]));
    const poly = rect(Math.min(x0, x1), -g2, Math.max(x0, x1), g2);
    rooms.push({ kind: "passage", poly, floor: "stone", private: false });
    passages.push({ s2, x0, x1, poly });
  }
  // (each stair hall: square to the outer wall where it stands, a room of its own in the vaults with the stair up)
  const stairs = [];
  hallT.forEach((t, k) => {
    // (square to the oval's long axis, so a Large creature's two squares fit through it however the grid falls)
    const p = [A * Math.cos(t), B * Math.sin(t)], out = [0, Math.sign(Math.sin(t))], side = [-out[1], out[0]];
    const [hw, hd] = [ARENA.hall[0] / 2, ARENA.hall[1]];
    const inner = [p[0] - out[0] * hd, p[1] - out[1] * hd];
    // (its sides from the outer wall's face, where each meets the oval, in to its end)
    const hit = (o) => { let lo = 0, hi = hd + 4; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, q = [o[0] + out[0] * m, o[1] + out[1] * m]; if ((q[0] / A) ** 2 + (q[1] / B) ** 2 > 1) hi = m; else lo = m; } return [o[0] + out[0] * lo, o[1] + out[1] * lo]; };
    const l0 = [inner[0] + side[0] * hw, inner[1] + side[1] * hw], r0 = [inner[0] - side[0] * hw, inner[1] - side[1] * hw];
    const l1 = hit(l0), r1 = hit(r0);
    l1[1] += out[1] * 0.05; r1[1] += out[1] * 0.05;
    wallsG.push(seg("wall", l0, l1), seg("wall", r0, r1), seg("wall", l0, r0));
    rooms.push({ kind: "hall", poly: [W(...l0), W(...l1), W(...r1), W(...r0)], floor: "stone", private: false });
    // (its stair rising outward, toward the stands' upper rows)
    const c = [(inner[0] + p[0]) / 2, (inner[1] + p[1]) / 2], u = dirW(...out);
    const atS = W(...c);
    stairs.push({ kind: "stairs", id: `${from}/stair${k + 1}`, from, group: `${from}/ground`, at: atS, rot: angle(u), len: ARENA.stair[0], width: ARENA.stair[1], floors: [0, 1], material: "stone", arena: true, box: boxAt(atS, u, ARENA.stair[0], ARENA.stair[1]) });
  });
  // (the ready room's racks along one passage's walls: the one away from the stair down)
  const ready = passages.find((q) => q.s2 === -sd);
  const furnG = ready ? alongWalls(ready.poly, KIT.ready, { keep: [], doors: [W(ready.x0, 0), W(ready.x1, 0)], r: r.fork("ready") }) : [];
  items.push({ kind: "interior", id: `${from}/ground`, from, group: `${from}/ground`, use: "arena", arena: { level: 0, outer, podium, A, B, a, b, c: pt(mid), e, n }, rooms, walls: wallsG, thickness: 0.6, material: "masonry", furniture: furnG });

  // The stands: two half rings from the podium to the outer wall, a rail along the podium's edge, the outer wall solid;
  // the box over the podium on its side
  const half = (s2) => {
    const pts = [];
    for (let i = 0; i <= ARENA.sides / 2; i++) { const t = (i / (ARENA.sides / 2)) * Math.PI; pts.push(W(A * Math.cos(t), s2 * B * Math.sin(t))); }
    for (let i = ARENA.sides / 2; i >= 0; i--) { const t = (i / (ARENA.sides / 2)) * Math.PI; pts.push(W(a * Math.cos(t), s2 * b * Math.sin(t))); }
    return pts;
  };
  const [BW, BD, BO] = ARENA.box;
  const boxPoly = rect(-BW / 2, b - BO, BW / 2, b - BO + BD);
  const wallsU = [];
  // (the podium's rail, open where the box stands out over it but running on under its sides, so no crack is left; the
  // box's own rail along its front)
  wallsU.push(...ringWalls(podium, [{ s: at(podium, 0, b), w: BW - 0.2, type: "gap" }], mid).filter((w) => w.type === "wall").map(({ a: p, b: q }) => ({ type: "rail", a: p, b: q })));
  wallsU.push(...ringWalls(outer, [], mid).map(({ a: p, b: q }) => ({ type: "wall", a: p, b: q, outer: true })));
  wallsU.push(seg("rail", [-BW / 2, b - BO], [BW / 2, b - BO]), seg("wall", [-BW / 2, b - BO], [-BW / 2, b - BO + BD]), seg("wall", [BW / 2, b - BO], [BW / 2, b - BO + BD]));
  wallsU.push(seg("wall", [-BW / 2, b - BO + BD], [-0.6, b - BO + BD]), seg("door", [-0.6, b - BO + BD], [0.6, b - BO + BD]), seg("wall", [0.6, b - BO + BD], [BW / 2, b - BO + BD]));
  // (two braziers at its front corners, the seats and table kept off them)
  const braziers = [[-BW / 2 + 0.6, b - BO + 0.6], [BW / 2 - 0.6, b - BO + 0.6]].map(([x, y], k) => ({ f: "brazier", x: W(x, y)[0], y: W(x, y)[1], rot: 0, variant: k }));
  const furnU = [...braziers, ...alongWalls(boxPoly, KIT.box, { keep: braziers.map((q) => [[q.x - 0.6, q.y - 0.6], [q.x + 0.6, q.y - 0.6], [q.x + 0.6, q.y + 0.6], [q.x - 0.6, q.y + 0.6]]), doors: [W(0, b - BO + BD)], r: r.fork("box") })];
  items.push({ kind: "interior", id: `${from}/stands`, from, group: `${from}/stands`, use: "arena", floor: 1, arena: { level: 1, outer, podium, A, B, a, b, c: pt(mid), e, n, box: boxPoly }, rooms: [{ kind: "stands", poly: half(1), floor: "stone", private: false }, { kind: "stands", poly: half(-1), floor: "stone", private: false }, { kind: "box", poly: boxPoly, floor: "wood", private: true }], walls: wallsU, thickness: 0.4, material: "masonry", furniture: furnU });

  // The undercroft: a corridor along the long axis from under the stair down's gate, cells either side within the
  // oval, a lift up to the sand at its middle
  const [CW, CD] = ARENA.cell, hcw = ARENA.corridor / 2;
  const bound = (x, y) => (x / (A - 1.5)) ** 2 + (y / (B - 1.5)) ** 2 <= 1;
  const downX = sd * (a + 1.6), endX = sd * (a + 1.6 + ARENA.stair[0] / 2 + 0.4);
  const cells = [];
  for (const s2 of [1, -1]) for (let x = -CW / 2 - CW * 8; x <= CW * 8; x += CW) {
    const x0 = x, x1 = x + CW, y0 = s2 * hcw, y1 = s2 * (hcw + CD);
    if (![[x0, y1], [x1, y1]].every(([p, q]) => bound(p, q))) continue;
    // (none past the stair down, where the corridor runs on to it)
    if (sd > 0 ? x1 > a : x0 < -a) continue;
    cells.push({ s2, x0, x1, y0, y1 });
  }
  const xs = cells.flatMap((c) => [c.x0, c.x1]), far = xs.length ? (sd > 0 ? Math.min(...xs) : Math.max(...xs)) : -sd * 2;
  const c0 = Math.min(far, endX), c1 = Math.max(far, endX);
  const penOf = (c) => (sd > 0 ? c.x0 > 0 : c.x1 < 0);
  const wallsD = [], roomsD = [{ kind: "corridor", poly: rect(c0, -hcw, c1, hcw), floor: "stone", private: false }], furnD = [];
  // (the corridor's long sides, cut by each cell's barred door; its ends)
  for (const s2 of [1, -1]) {
    // (a pen's door two squares wide, so a Large beast comes out of it; a cell's one)
    const doors = cells.filter((c) => c.s2 === s2).map((c) => { const hw = penOf(c) ? 1 : 0.5; return [(c.x0 + c.x1) / 2 - hw, (c.x0 + c.x1) / 2 + hw]; }).sort((p, q) => p[0] - q[0]);
    let x = c0;
    for (const [d0, d1] of doors) { if (d0 > x + 1e-6) wallsD.push(seg("wall", [x, s2 * hcw], [d0, s2 * hcw])); wallsD.push(seg("cell", [d0, s2 * hcw], [d1, s2 * hcw])); x = d1; }
    if (x < c1 - 1e-6) wallsD.push(seg("wall", [x, s2 * hcw], [c1, s2 * hcw]));
  }
  wallsD.push(seg("wall", [c0, -hcw], [c0, hcw]), seg("wall", [c1, -hcw], [c1, hcw]));
  cells.forEach((c, k) => {
    // (pens for beasts toward the stair, cells for fighters toward the far end)
    const kind = penOf(c) ? "pen" : "cell";
    wallsD.push(seg("wall", [c.x0, c.y1], [c.x1, c.y1]), seg("wall", [c.x0, c.y0], [c.x0, c.y1]), seg("wall", [c.x1, c.y0], [c.x1, c.y1]));
    const poly = rect(c.x0, Math.min(c.y0, c.y1), c.x1, Math.max(c.y0, c.y1));
    roomsD.push({ kind, poly, floor: "stone", private: true });
    furnD.push(...alongWalls(rect(c.x0 + 0.05, Math.min(c.y0, c.y1) + 0.05, c.x1 - 0.05, Math.max(c.y0, c.y1) - 0.05), KIT[kind], { keep: [], doors: [W((c.x0 + c.x1) / 2, c.y0)], r: r.fork("cell", k) }));
  });
  items.push({ kind: "interior", id: `${from}/under`, from, group: `${from}/under`, use: "arena", floor: -1, arena: { level: -1, outer, podium, A, B, a, b, c: pt(mid), e, n }, rooms: roomsD, walls: wallsD, thickness: 0.4, material: "masonry", furniture: furnD });
  // (the stair down in its gate's passage; the lift from the corridor's middle up through the sand)
  const ud = dirW(sd, 0), atD = W(downX, 0);
  stairs.push({ kind: "stairs", id: `${from}/stair-down`, from, group: `${from}/under`, at: atD, rot: angle([-ud[0], -ud[1]]), len: ARENA.stair[0], width: ARENA.stair[1], floors: [-1, 0], material: "stone", arena: true, box: boxAt(atD, ud, ARENA.stair[0], ARENA.stair[1]) });
  // (the lift against one side of the corridor, so a walker passes it without riding it)
  const [LL, LW] = ARENA.lift, lx = Math.max(c0 + LL / 2 + 0.2, Math.min(c1 - LL / 2 - 0.2, 0)), atL = W(lx, -hcw + LW / 2 + 0.05);
  stairs.push({ kind: "stairs", id: `${from}/lift`, from, group: `${from}/under`, at: atL, rot: angle(e), len: LL, width: LW, floors: [-1, 0], material: "wood", painted: true, lift: true, arena: true, box: boxAt(atL, e, LL, LW) });
  items.push(...stairs);

  // (nothing scattered on the arena or its square, nor a tree)
  const inSquare = (x, y) => { const l = [(x - cx) * e[0] + (y - cy) * e[1], (x - cx) * n[0] + (y - cy) * n[1]]; return (l[0] / (A + 3.2)) ** 2 + (l[1] / (B + 3.2)) ** 2 <= 1; };
  for (let k = items.length - 1; k >= 0; k--) { const i = items[k]; if ((i.kind === "prop" || i.kind === "tree") && !(i.floor > 0 || i.floor < 0) && Number.isFinite(i.x) && inSquare(i.x, i.y)) items.splice(k, 1); }
  // Lights: torches either side of each great gate outside, along the undercroft's corridor, the box's braziers
  let li = 0;
  const light = (cls, p, floor) => items.push({ kind: "light", id: `${from}/light${++li}`, from, class: cls, at: pt(p), elevation: floor * FLOORS.height, ...(floor ? { floor } : {}), prop: null });
  for (const s2 of [1, -1]) for (const y of [-g2 - 0.6, g2 + 0.6]) light("torch", W(s2 * (xAt(A, B, Math.abs(y)) + 0.6), y), 0);
  // (along the corridor's wall, never on the lift)
  for (let x = c0 + 1.5; x < c1 - 1; x += 4) if (Math.abs(x - lx) > LL / 2 + 0.6) light("torch", W(x, hcw - 0.3), -1);
  for (const p of furnU.filter((q) => q.f === "brazier")) light("brazier", [p.x, p.y], 1);
  return true;
}
