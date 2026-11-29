/**
 * A battle map read as an encounter: which squares a walker can reach from the main ground, and which a
 * creature two squares wide (Large) can, as the scene plays. Squares are open unless they're deep water (the deep
 * water the scene's regions lay, on whole squares as they're laid), solid rock underground, or a closed building's
 * inside (a castle's curtain and towers, a house the map's edge cuts); a step between two squares is stopped by what
 * the scene's walls and the height hook stop: a ground-floor wall or window, a fence, a stone wall, a palisade or a
 * curtain, or a cliff's top line (a bank or a slope is walked). A Large creature stands on two by two squares, all
 * open, with nothing between them, and moves a square at a time.
 *
 * Returns { open, share, areas, large, notes, routes }: open squares; the share of them in the largest area reached; areas
 * of four squares or more; the share of that area a Large creature can also reach; and notes saying what can't be
 * reached (high ground with no way up, unless its height is sheer) and where a Large creature misses much of the open
 * ground; routes, the smaller places outside buildings or within them a Large creature can't reach (for a GM key).
 */
import { pointInPolygon } from "../geom.mjs";
import { heightRegions, deepSquares } from "../height.mjs";
import { trunkRing } from "./trunks.mjs";

/** Steps are tested between points a hair off the squares' middles, so a wall's end never lies exactly on one. */
const OFF = [0.5137, 0.5071];
/** The least area a note names, in squares; the most places a note lists. */
export const PLAY = { least: 6, list: 4 };

const crosses = (a, b, c, d) => {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
};
const segCross = (a, b, c, d) => crosses(a, b, c, d);
const inRing = (p, ring) => Array.isArray(ring) && ring.length >= 3 && pointInPolygon(p, ring);

/** On the ground floor: an interior's or shell's floor 0 or none; a ship's shell (its `floor` its deck's polygon). */
const onGround = (i) => (i.floor ?? 0) === 0 || (i.kind === "shell" && !!i.ship);

/** The lines that stop a walker, as segments. */
function barriers(items) {
  const segs = [], line = (path) => { for (let k = 1; k < path.length; k++) segs.push([path[k - 1], path[k]]); };
  for (const i of items) {
    if ((i.kind === "shell" || i.kind === "interior") && onGround(i)) for (const w of i.walls ?? []) if ((w.type === "wall" || w.type === "window") && w.a && w.b) segs.push([w.a, w.b]);
    if (i.kind === "edge" && i.style === "cliff" && Array.isArray(i.path)) line(i.path);
    // (the walls that stop movement on the scene: a stone wall of any height, a palisade, a curtain, a fence; a garden
    // wall or a hedge is stepped over)
    if (i.kind === "wall" && Array.isArray(i.path) && (["stone", "palisade"].includes(i.class) || i.curtain || (i.height ?? 0) >= 1)) line(i.path);
    if (i.kind === "boundary" && i.class === "fence" && Array.isArray(i.path)) line(i.path);
    if (i.kind === "cliff" && Array.isArray(i.path)) line(i.path);
    // (a tree's trunk, large or small: both stop movement on the scene)
    if (i.kind === "tree" && i.trunk) { const r = trunkRing(i); line([...r, r[0]]); }
    // (a tree village's great trunk likewise)
    if (i.kind === "greattree" && Number.isFinite(i.r)) { const r = Array.from({ length: 8 }, (_, k) => [i.x + Math.cos(((k + 0.5) / 8) * 2 * Math.PI) * i.r, i.y + Math.sin(((k + 0.5) / 8) * 2 * Math.PI) * i.r]); line([...r, r[0]]); }
  }
  return segs;
}

/** A battle layout's squares and steps: { W, H, open, right, down } (right and down: the step to the next square is stopped). */
export function walkGrid(items, size) {
  const W = Math.ceil(size[0]), H = Math.ceil(size[1]);
  const segs = barriers(items), grid = new Map();
  for (const s of segs) {
    const x0 = Math.floor(Math.min(s[0][0], s[1][0])), x1 = Math.floor(Math.max(s[0][0], s[1][0]));
    const y0 = Math.floor(Math.min(s[0][1], s[1][1])), y1 = Math.floor(Math.max(s[0][1], s[1][1]));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = y * 100000 + x; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); }
  }
  // (deep water as the scene lays it: whole squares)
  const deep = new Set(deepSquares(heightRegions({ items, size: { squares: size } }), W, H).map(([x, y]) => y * W + x));
  // (a secret way painted as rock, a secret room's doorstep, is floor: found, it's walked)
  const rocks = items.filter((i) => i.kind === "rock"), holes = rocks.flatMap((r) => [...(r.holes ?? []), ...(r.hidden ?? [])]);
  const closed = items.filter((i) => i.kind === "shell" && i.closed && onGround(i));
  // (an arena's vaults under its stands: solid but for its gate passages and stair halls)
  const vaults = items.filter((i) => i.kind === "interior" && i.arena?.level === 0 && Array.isArray(i.arena.outer));
  const inVault = (c) => vaults.some((v) => inRing(c, v.arena.outer) && !v.rooms.some((r) => inRing(c, r.poly)));
  // (a ship's hull outside its rail: its planking's edge, not a place to stand, but where its gangplank crosses)
  const hulls = items.filter((i) => i.kind === "shell" && i.ship && Array.isArray(i.foot) && Array.isArray(i.ring));
  const planks = items.filter((i) => i.kind === "building" && Array.isArray(i.gangplank)).map((i) => i.gangplank);
  const open = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = [x + 0.5, y + 0.5];
    open[y * W + x] = deep.has(y * W + x) || (rocks.length && !holes.some((h) => inRing(c, h))) || closed.some((s) => inRing(c, s.ring)) || inVault(c) || hulls.some((s) => inRing(c, s.foot) && !inRing(c, s.ring)) && !planks.some((p) => inRing(c, p)) ? 0 : 1;
  }
  const stopped = (x, y, nx, ny) => {
    const a = [x + OFF[0], y + OFF[1]], b = [nx + OFF[0], ny + OFF[1]];
    for (const k of new Set([y * 100000 + x, ny * 100000 + nx])) for (const s of grid.get(k) ?? []) if (crosses(a, b, s[0], s[1])) return true;
    return false;
  };
  const right = new Uint8Array(W * H), down = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x + 1 < W) right[y * W + x] = stopped(x, y, x + 1, y) ? 1 : 0;
    if (y + 1 < H) down[y * W + x] = stopped(x, y, x, y + 1) ? 1 : 0;
  }
  return { W, H, open, right, down, deep };
}

/** Connected parts of a grid of cells: comp (a part's number per cell, -1 where closed) and each part's cells. */
function parts(n, ok, steps) {
  const comp = new Int32Array(n).fill(-1), list = [];
  for (let s = 0; s < n; s++) {
    if (!ok(s) || comp[s] >= 0) continue;
    const id = list.length, q = [s], cells = [];
    comp[s] = id;
    while (q.length) { const c = q.pop(); cells.push(c); for (const k of steps(c)) if (comp[k] < 0 && ok(k)) { comp[k] = id; q.push(k); } }
    list.push(cells);
  }
  return { comp, list };
}

/** The play check of a battle layout (see the file's head). plan: for names and sheer heights. */
export function playOf(items, size, plan) {
  const G = walkGrid(items, size), { W, H, open, right, down, deep } = G;
  // (a walker: four ways from each open square)
  const walk = parts(W * H, (s) => open[s] === 1, (c) => {
    const x = c % W, y = (c - x) / W, out = [];
    if (x + 1 < W && !right[c]) out.push(c + 1);
    if (x > 0 && !right[c - 1]) out.push(c - 1);
    if (y + 1 < H && !down[c]) out.push(c + W);
    if (y > 0 && !down[c - W]) out.push(c - W);
    return out;
  });
  const total = walk.list.reduce((a, l) => a + l.length, 0);
  if (!total) return { open: 0, share: 0, areas: 0, large: 0, notes: [], routes: [] };
  const main = walk.list.reduce((a, b) => (b.length > a.length ? b : a));
  const mainId = walk.comp[main[0]];

  // (a Large creature: a two by two block, its top left square named; every square of it open, nothing between them)
  const blockOk = (s) => {
    const x = s % W, y = (s - x) / W;
    if (x + 1 >= W || y + 1 >= H) return false;
    const a = s, b = s + 1, c = s + W, d = s + W + 1;
    return open[a] && open[b] && open[c] && open[d] && !right[a] && !right[c] && !down[a] && !down[b];
  };
  const large = parts(W * H, blockOk, (s) => {
    const x = s % W, y = (s - x) / W, out = [];
    // (moving a square: the two squares it steps into, each from its neighbor in the block)
    if (x + 2 < W && !right[s + 1] && !right[s + W + 1]) out.push(s + 1);
    if (x > 0 && !right[s - 1] && !right[s + W - 1]) out.push(s - 1);
    if (y + 2 < H && !down[s + W] && !down[s + W + 1]) out.push(s + W);
    if (y > 0 && !down[s - W] && !down[s - W + 1]) out.push(s - W);
    return out;
  });
  // (the Large creature's main area: the one covering most of the walker's)
  const covered = new Uint8Array(W * H);
  let best = null, bestN = -1;
  for (const cells of large.list) { const n = cells.filter((s) => walk.comp[s] === mainId).length; if (n > bestN) { bestN = n; best = cells; } }
  for (const s of best ?? []) for (const k of [s, s + 1, s + W, s + W + 1]) covered[k] = 1;
  const largeShare = main.filter((s) => covered[s]).length / main.length;

  // Notes: what can't be reached, by what it lies on or in
  const byId = new Map((plan?.features ?? []).map((f) => [f.id, f]));
  const levels = items.filter((i) => i.kind === "level" && !i.bed && !i.cut && !i.grade), cuts = items.filter((i) => i.kind === "level" && i.cut);
  const inLevel = (L, p) => { let n = 0; for (const r of L.rings ?? []) if (inRing(p, r)) n++; return n % 2 === 1; };
  const edgesOf = items.filter((i) => i.kind === "edge" && i.style === "cliff" && Array.isArray(i.path));
  const shells = items.filter((i) => i.kind === "shell" && !i.closed && onGround(i));
  // (a thing by its name, else what it is: "the stable"; a height by its name, else "the high ground")
  const nameOf = (id, what) => { const f = byId.get(id); return f?.name ? `"${f.name}"` : what ? `the ${String(what).replace(/-/g, " ")}` : "the high ground"; };
  const placeOf = (cells) => {
    const at = (s) => { const x = s % W; return [x + 0.5, (s - x) / W + 0.5]; };
    const mid = cells.map(at).reduce((a, p) => [a[0] + p[0] / cells.length, a[1] + p[1] / cells.length], [0, 0]);
    const sh = shells.find((b) => cells.filter((s) => inRing(at(s), b.ring)).length > cells.length / 2);
    if (sh) return { kind: "inside", what: sh.from, label: `the inside of ${nameOf(sh.from, sh.use ?? "building")}` };
    // (on a height: its top, or a hollow's bottom; a sunken road's floor; else ground below the height the main area
    // stands on)
    const on = (L, cs) => cs.filter((s) => inLevel(L, at(s))).length > cs.length / 2;
    let lv = null;
    for (const L of levels) if (L.elevation !== 0 && on(L, cells)) lv = L;
    if (lv) return lv.elevation > 0 ? { kind: "top", what: lv.from, label: `the top of ${nameOf(lv.from)}`, sheer: !!lv.sheer } : { kind: "bottom", what: lv.from, label: `the bottom of ${nameOf(lv.from)}` };
    const cutL = cuts.find((L) => on(L, cells));
    if (cutL) return { kind: "cut", what: cutL.from, label: "the sunken road" };
    const mainOn = levels.find((L) => L.elevation > 0 && on(L, main));
    if (mainOn) return { kind: "below", what: mainOn.from, label: `the ground below ${nameOf(mainOn.from)}` };
    // (ground by where it lies on the map, the top north: "the ground in the north-west", "the ground in the middle")
    const ns = ["north", "", "south"][Math.min(2, Math.floor((mid[1] / H) * 3))], ew = ["west", "", "east"][Math.min(2, Math.floor((mid[0] / W) * 3))];
    // (a ring of ground, a moat's berm say, whose middle lies off it: around what it rings)
    const ring = !cells.some((s) => { const p = at(s); return Math.hypot(p[0] - mid[0], p[1] - mid[1]) < 2; });
    const where = [ns, ew].filter(Boolean).join("-") || "middle";
    return { kind: "ground", what: null, label: ring ? `the ground ringing the ${where === "middle" ? "middle of the map" : `map's ${where}`}` : `the ground in the ${where}` };
  };
  const notes = [];
  // (a piece with deep water beside it: one a creature swims to, a flood's or a pond's, said as that)
  // (deep water across no wall: a sealed room beside a flood isn't swum to)
  const wet = (cells) => cells.some((s) => { const x = s % W; return (x + 1 < W && !right[s] && deep.has(s + 1)) || (x > 0 && !right[s - 1] && deep.has(s - 1)) || (!down[s] && deep.has(s + W)) || (s >= W && !down[s - W] && deep.has(s - W)); });
  const cut = walk.list.filter((l) => l !== main && l.length >= PLAY.least).map((l) => ({ ...placeOf(l), wet: wet(l) })).filter((p) => !(["top", "bottom", "below"].includes(p.kind) && (byId.get(p.what)?.sheer || p.sheer)));
  const seen = new Set(), unique = (ps) => ps.filter((p) => { const k = `${p.kind}:${p.what ?? p.label}`; if (seen.has(k)) return false; seen.add(k); return true; });
  for (const p of unique(cut).slice(0, PLAY.list)) {
    const sh = shells.find((b) => b.from === p.what);
    // (a building a cliff's edge runs through can't be walked into from one side: said as that)
    const split = sh && edgesOf.some((e) => e.path.some((q, k) => k && sh.ring.some((r, j) => segCross(e.path[k - 1], q, sh.ring[j], sh.ring[(j + 1) % sh.ring.length]))));
    const what = nameOf(p.what, sh?.use ?? "building");
    const Label = p.label.replace(/^./, (c) => c.toUpperCase());
    notes.push({ level: "info", id: p.what, message:
      p.wet ? `${Label} can be reached only by swimming: deep water closes it off.` :
      p.kind === "top" ? `The top of ${nameOf(p.what)} can't be reached on foot: no slope or ramp leads up to it. Give its edge a slope stretch, or mark it sheer.` :
      p.kind === "bottom" ? `The bottom of ${nameOf(p.what)} can't be reached on foot: no slope or ramp leads down into it. Give its edge a slope stretch, or mark it sheer.` :
      p.kind === "below" ? `The ground below ${nameOf(p.what)} can't be reached on foot from its top: no slope or ramp leads down. Give its edge a slope stretch, or mark it sheer.` :
      p.kind === "cut" ? `The sunken road can't be reached on foot from the ground beside it: its faces are cliffs with no way down.` :
      p.kind === "inside" ? (split ? `A cliff's edge runs through ${what}, so part of its inside can't be reached on foot. Move one of them.` : `Inside ${what} can't be reached on foot: no door on its ground floor opens onto the rest of the map.`) :
      `Part of the map, ${p.label}, can't be reached on foot: a cliff, wall or water closes it off.` });
  }
  // (where the walker goes and a Large creature can't: places of a few squares or more, by what they lie in)
  const miss = parts(W * H, (s) => walk.comp[s] === mainId && !covered[s], (c) => {
    const x = c % W, y = (c - x) / W, out = [];
    if (x + 1 < W) out.push(c + 1);
    if (x > 0) out.push(c - 1);
    if (y + 1 < H) out.push(c + W);
    if (y > 0) out.push(c - W);
    return out;
  }).list.filter((l) => l.length >= PLAY.least);
  seen.clear();
  const missed = unique(miss.map(placeOf));
  // (most of the map shut to it, as a dungeon's passages a square wide: said once in the notes; else each place, names
  // said once: a note when the ground outside it can't reach is a fifth of the map or more, else a route for the GM key
  // only)
  const routes = [];
  if (largeShare < 0.5) notes.push({ level: "info", id: null, message: deep.size > total * 0.25 ? `A Large creature (two squares wide) can't walk through most of the map: deep water cuts it into pieces, and it swims between them.` : `A Large creature (two squares wide) can't get through most of the map: its doors and passages are one square wide.` });
  else if (missed.length) {
    const labels = [...new Set(missed.map((p) => p.label))], named = labels.slice(0, PLAY.list);
    const more = labels.length > PLAY.list ? ` and ${labels.length - PLAY.list} more ${labels.length - PLAY.list === 1 ? "place" : "places"}` : "";
    const list = named.length > 1 && !more ? `${named.slice(0, -1).join(", ")} or ${named.at(-1)}` : `${named.join(", ")}${more}`;
    const message = `A Large creature (two squares wide) can't reach ${list}: a door, gap or path there is one square wide.`;
    // (a building's inside, a ship's deck included, never counts: its door is a square wide on nearly every map)
    const outdoors = miss.filter((l) => placeOf(l).kind !== "inside").reduce((t, l) => t + l.length, 0);
    if (outdoors >= total * 0.2) notes.push({ level: "info", id: null, message }); else routes.push(message);
  }
  return { open: total, share: main.length / total, areas: walk.list.filter((l) => l.length >= PLAY.least).length, large: largeShare, notes, routes };
}
