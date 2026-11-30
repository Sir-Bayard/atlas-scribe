/**
 * A dungeon from a graph: first what it's for (a mission graph: an entrance, a goal, a main way between them, and loops
 * that mean something: a locked door and the room with its key, a long safe way beside a short dangerous one, a hidden
 * shortcut back toward the entrance, a pit dropping one way to a lower room, side rooms off the way), then rooms laid
 * out on a grid to fit it (each node a room in a cell, corridors bending between them around the other rooms, a door
 * where a corridor meets a room). Each room has a role by where it stands (a guard post by the entrance, the goal at the
 * end of the main way, a key room off it) and a shape by its role and the dungeon's theme (crypt, prison, temple, sewer,
 * mine, vault). Squares are the plan's; from the stream given. Pure.
 */

import { union } from "../lots/poly.mjs";

/** The themes a dungeon can have; the seed picks one when the plan doesn't. */
export const THEMES = ["crypt", "prison", "temple", "sewer", "mine", "vault"];
export const THEME_LABELS = { crypt: "Crypt", prison: "Prison", temple: "Temple", sewer: "Sewer", mine: "Mine", vault: "Vault" };

/** What each loop means, as the GM's notes say it. */
export const LOOPS = ["lock", "hazard", "secret", "drop"];

/**
 * What each role is called in a theme, three or four names a role, the dungeon's seed picking one for each (roomNamer);
 * the first is the name with no seed to pick by: entrance, guard, key, goal, side rooms (shrine, store, cells,
 * quarters), lair, a level's stair down (descent) and its foot below (arrival).
 */
const ROLE_ROOMS = {
  crypt: { entrance: ["Entry Stair", "Stair Down", "Mourners' Stair"], guard: ["Ossuary", "Bone Room", "Charnel House", "Watch Crypt"], key: ["Priest's Niche", "Sexton's Room", "Warden's Crypt"], goal: ["Tomb of the First", "Founder's Tomb", "The High Tomb", "Sealed Sepulcher"], shrine: ["Chapel of Rest", "Mortuary Chapel", "Prayer Crypt"], store: ["Charnel Store", "Coffin Store", "Lamp Store"], cells: ["Burial Niches", "Niche Gallery", "Wall Tombs"], quarters: ["Mourners' Room", "Gravediggers' Room", "Embalmers' Room"], lair: ["Sealed Tomb", "Broken Tomb", "Plague Pit"], descent: ["The Lower Stair", "The Deep Stair", "The Burial Shaft"], arrival: ["Stair Foot", "Lower Landing", "Stair Landing"] },
  prison: { entrance: ["Gatehouse", "Sally Port", "Prison Gate"], guard: ["Warders' Room", "Guardroom", "Turnkeys' Post"], key: ["Keyroom", "Warden's Office", "Records Room"], goal: ["The Oubliette", "The Deep Cell", "The Black Cell"], shrine: ["Chapel", "Penitents' Chapel", "Prayer Cell"], store: ["Storeroom", "Supply Room", "Ration Store"], cells: ["Cell Block", "Holding Cells", "Common Cells", "The Cages"], quarters: ["Guards' Bunks", "Warders' Barracks", "Turnkeys' Quarters"], lair: ["Warden's Hall", "Torture Chamber", "Jailer's Den"], descent: ["The Pit Stair", "The Lower Stair", "The Dungeon Stair"], arrival: ["Stair Foot", "Lower Landing", "Pit Landing"] },
  temple: { entrance: ["Narthex", "Vestibule", "Porch"], guard: ["Temple Guard", "Guardians' Hall", "Wardens' Post"], key: ["Sacristy", "Treasurer's Room", "Scriptorium"], goal: ["Inner Sanctum", "Holy of Holies", "High Altar"], shrine: ["Side Chapel", "Lady Chapel", "Votive Chapel"], store: ["Vestry", "Candle Store", "Offering Store"], cells: ["Cloister Cells", "Novices' Cells", "Monks' Cells"], quarters: ["Priests' Quarters", "Acolytes' Dormitory", "Clergy House"], lair: ["Reliquary", "Profaned Chapel", "Hidden Shrine"], descent: ["The Undercroft Stair", "The Crypt Stair", "The Lower Stair"], arrival: ["Undercroft", "Crypt Landing", "Stair Foot"] },
  sewer: { entrance: ["Outfall", "Grate Entry", "Storm Drain"], guard: ["Sluice Room", "Valve Room", "Flood Gate"], key: ["Toshers' Den", "Ratcatchers' Room", "Smugglers' Nook"], goal: ["The Cistern", "The Great Drain", "The Reservoir"], shrine: ["Drowned Shrine", "Toshers' Shrine", "Forgotten Shrine"], store: ["Junk Heap", "Salvage Pile", "Lost Goods"], cells: ["Overflow Vaults", "Silt Traps", "Side Culverts"], quarters: ["Squatters' Room", "Beggars' Rest", "Toshers' Bunks"], lair: ["Rat King's Nest", "Sludge Pool", "Ooze Hollow"], descent: ["The Deep Drain", "The Old Culvert", "The Lower Sluice"], arrival: ["Drain Foot", "Culvert Mouth", "Sluice Foot"] },
  mine: { entrance: ["Adit Mouth", "Pithead", "Entry Drift"], guard: ["Lamp Room", "Tally Room", "Powder Room"], key: ["Foreman's Office", "Assay Office", "Overseer's Room"], goal: ["The Deep Seam", "The Mother Lode", "The Rich Vein"], shrine: ["Miners' Shrine", "Lamp Shrine", "Shrine of the Deep"], store: ["Ore Store", "Ore Bin", "Timber Store"], cells: ["Worked-Out Stopes", "Old Workings", "Abandoned Stopes"], quarters: ["Bunkhouse", "Miners' Rest", "Miners' Bunks"], lair: ["Flooded Stope", "Collapsed Drift", "Bad-Air Pocket"], descent: ["The Shaft Head", "The Lower Shaft", "The Deep Shaft"], arrival: ["Shaft Bottom", "Shaft Landing", "Sump Landing"] },
  vault: { entrance: ["Antechamber", "Outer Door", "Entry Hall"], guard: ["Guard Hall", "Gatekeepers' Post", "Watch Room"], key: ["Warden's Office", "Keeper's Office", "Key Vault"], goal: ["The Strongroom", "The Inner Vault", "The Treasure Vault"], shrine: ["Shrine of Locks", "Shrine of Coin", "Oath Chamber"], store: ["Strong Store", "Lockbox Room", "Deposit Room"], cells: ["Coffers", "Safe Boxes", "Deposit Vaults"], quarters: ["Guards' Bunks", "Warders' Quarters", "Night Watch Room"], lair: ["Treasury", "Hoard Room", "Gold Vault"], descent: ["The Lower Gate", "The Deep Stair", "The Lower Vault Door"], arrival: ["Gate Landing", "Lower Landing", "Stair Foot"] },
};
/** The names the halls of the main way take, by theme: in this order with no seed to pick by, else in the seed's. */
const HALLS = {
  crypt: ["Burial Hall", "Hall of Bones", "Long Gallery", "Hall of Urns", "Lower Gallery", "Hall of Effigies", "Sarcophagus Hall", "Silent Gallery"],
  prison: ["Guard Corridor", "Mess Hall", "Exercise Yard", "Interrogation Room", "Lower Ward", "Shackle Hall", "Long Corridor", "Muster Room"],
  temple: ["Processional", "Hall of Pillars", "Cloister", "Hall of Echoes", "Ambulatory", "Hall of Saints", "Pillared Nave", "Hall of Offerings"],
  sewer: ["Junction", "Settling Tank", "Pump Room", "Overflow Chamber", "Brick Gallery", "Brick Culvert", "Spillway", "Catch Basin"],
  mine: ["Crosscut", "Winding Room", "Main Gallery", "Pillar Chamber", "Deep Drift", "Haulage Way", "Main Drift", "Timbered Gallery"],
  vault: ["Counting Hall", "Gallery of Coin", "Weighing Room", "Ledger Hall", "Inner Gallery", "Hall of Scales", "Inner Hall", "Gallery of Locks"],
};
/**
 * A dungeon's room names by its own stream: name(role, theme), the same each time it's asked for a role and theme, and
 * hall(theme, n), its nth hall's name (halls in an order of the seed's). With no stream, each role's first name and the
 * halls in their listed order.
 */
export function roomNamer(r = null) {
  const picks = new Map(), orders = new Map();
  const name = (role, theme) => {
    const list = ROLE_ROOMS[theme]?.[role];
    if (!list) return roleName(role);
    const k = `${theme}/${role}`;
    if (!picks.has(k)) picks.set(k, r ? r.fork(theme, role).int(list.length) : 0);
    return list[picks.get(k)];
  };
  const hall = (theme, n) => {
    const list = HALLS[theme];
    if (!list) return `Hall ${n + 1}`;
    if (!orders.has(theme)) orders.set(theme, r ? r.fork(theme, "halls").shuffle(list) : list);
    return orders.get(theme)[n] ?? `Hall ${n + 1}`;
  };
  return { name, hall };
}
/** The furniture by role, along the room's walls (alongWalls): pieces the art has. */
const ROLE_FURNITURE = {
  entrance: [], arrival: [], guard: ["table.square", "bench", "weapon.rack", "barrel"], key: ["desk", "chair", "chest", "shelf"], goal: ["chest", "chest", "altar"], lair: ["chest", "bed.single", "barrel"], descent: [],
  shrine: ["altar", "pew", "pew", "candles"], store: ["crate", "barrel", "crate", "shelf.goods", "barrel"], cells: ["bed.single", "bed.single", "bed.single", "chest"], quarters: ["bed.single", "bed.single", "table.square", "chest", "barrel"],
};
/** A theme's own touch on its rooms: what its goal holds, and pieces its side rooms trade for theirs. */
const THEME_FURNITURE = {
  crypt: { goal: ["altar", "candles", "chest"], store: ["crate", "barrel", "shelf"] },
  prison: { goal: ["chest"], cells: ["bed.single", "bed.single", "bed.single", "bed.single"] },
  temple: { goal: ["altar", "candles", "pew", "pew", "pew"] },
  sewer: { goal: ["barrel", "crate"], store: ["crate", "barrel", "crate", "crate"] },
  // (a mine's worked-out stopes hold its spoil heap, not beds; a flooded or fallen stope no bed either)
  mine: { goal: ["crate", "barrel", "table.work"], store: ["crate", "crate", "barrel", "table.work"], cells: [], lair: ["barrel", "crate"] },
  vault: { goal: ["chest", "chest", "chest", "chest", "shelf.goods"] },
};
/** The room kind an interior floor paints for a role (rooms.mjs ROOMS kinds). */
const ROLE_KIND = { entrance: "hall", arrival: "hall", guard: "armory", key: "office", goal: "hall", lair: "hall", descent: "hall", shrine: "nave", store: "store", cells: "bunks", quarters: "bunks" };

/** A deeper level's theme by the one above: a dungeon changes its character going down. */
export const DEEPER = { crypt: "vault", temple: "crypt", prison: "crypt", sewer: "mine", mine: "mine", vault: "vault" };

/**
 * A dungeon's size: Lair (a short main way, a side room), Complex (one main way with its loops and side rooms),
 * Sprawling (wings off a hub, each with its own lock, key and loops), Megadungeon (a sprawling level on each of its
 * levels). main: the main way's rooms (a wing's for sprawling); wings: 0 for one main way.
 */
export const SCALES = {
  lair: { main: 4, sides: 1, wings: 0, rooms: [4, 6] },
  complex: { main: 6, sides: null, wings: 0, rooms: [8, 12] },
  sprawling: { main: 5, sides: 1, wings: 3, rooms: [15, 25] },
  mega: { main: 5, sides: 1, wings: 3, rooms: [15, 25] },
};

/**
 * A level of wings off a hub (Sprawling, Megadungeon): the hub is the entrance (or a level's arrival from the stair
 * above); each wing a main way of m rooms out from it, its far room behind a locked door (the last wing's the goal,
 * the others' lairs worth guarding), the key to each wing in a room off another wing's way, so a party goes out and
 * back; a trapped short way in each wing long enough; a secret passage from deep in one wing back to the hub; a side
 * room in each wing;
 * a pit from one side room dropping one way into another wing.
 */
export function wingGraph(r, { wings = 3, m = 5, sides = 1, entrance = "entrance" } = {}) {
  const nodes = [], edges = [];
  const add = (role, main = null, wing = null) => { const id = `n${nodes.length}`; nodes.push({ id, role, main, wing }); return id; };
  const hub = add(entrance, 0);
  const ways = [];
  for (let w = 0; w < wings; w++) {
    const way = [hub];
    for (let k = 1; k < m; k++) way.push(add(k === m - 1 ? (w === wings - 1 ? "goal" : "lair") : k === 1 ? "guard" : "hall", w === wings - 1 ? k : null, w));
    for (let k = 1; k < m; k++) edges.push({ a: way[k - 1], b: way[k], kind: k === m - 1 ? "locked" : "open" });
    ways.push(way);
  }
  // (each wing's key off another wing's way, before that wing's lock)
  for (let w = 0; w < wings; w++) {
    const other = ways[(w + wings - 1) % wings], from = other[1 + r.int(Math.max(1, m - 3))];
    const key = add("key", null, (w + wings - 1) % wings);
    nodes[nodes.length - 1].keyFor = w;
    edges.push({ a: from, b: key, kind: "open" });
  }
  // (a trapped short way in each wing of five rooms or more)
  for (const way of ways) if (m >= 5) { const i = 1 + r.int(m - 4); edges.push({ a: way[i], b: way[i + 2], kind: "hazard" }); }
  // (a secret passage from one wing's room before its lock back to the hub)
  if (m >= 4) { const a = r.int(wings); edges.push({ a: ways[a][m - 2], b: hub, kind: "secret" }); }
  const pool = ["shrine", "store", "cells", "quarters"];
  const sideIds = [];
  for (let w = 0; w < wings; w++) for (let k = 0; k < sides; k++) {
    const role = pool[r.int(pool.length)], at = ways[w][1 + r.int(Math.max(1, m - 2))], id = add(role, null, w);
    edges.push({ a: at, b: id, kind: "open" }); sideIds.push({ id, w });
  }
  // (a pit from one side room dropping one way into another wing's hall)
  if (sideIds.length && wings >= 2) {
    const s = sideIds[r.int(sideIds.length)], to = ways[(s.w + 1) % wings];
    edges.push({ a: s.id, b: to[Math.min(m - 2, 2)], kind: "drop" });
  }
  return { nodes, edges, wings };
}

/**
 * The mission graph: { nodes: [{ id, role, main (its place on the main way, or null) }], edges: [{ a, b, kind }] }.
 * kinds: open, locked (its key in the key room), hazard (the short dangerous way beside the long safe one), secret
 * (a hidden shortcut), drop (a pit, one way, from a down to b). n: the main way's rooms, entrance and goal included;
 * sides: how many side rooms (two or three by the stream when not given).
 */
export function missionGraph(r, n = 6, { sides: few = null } = {}) {
  const nodes = [], edges = [];
  const add = (role, main = null) => { const id = `n${nodes.length}`; nodes.push({ id, role, main }); return id; };
  const way = [];
  for (let k = 0; k < n; k++) way.push(add(k === 0 ? "entrance" : k === n - 1 ? "goal" : k === 1 ? "guard" : "hall", k));
  for (let k = 1; k < n; k++) edges.push({ a: way[k - 1], b: way[k], kind: "open" });
  // (the lock: the door into the goal; its key in a room off the way before the guard's next room, never past the lock)
  edges.find((e) => e.b === way[n - 1]).kind = "locked";
  const keyFrom = way[1 + r.int(Math.max(1, n - 3))];
  const key = add("key");
  edges.push({ a: keyFrom, b: key, kind: "open" });
  // (the short dangerous way: across two rooms of the main way, a trapped passage beside the long safe one)
  if (n >= 5) { const i = 1 + r.int(n - 4); edges.push({ a: way[i], b: way[i + 2], kind: "hazard" }); }
  // (the hidden shortcut: from the room before the goal back to the guard's, behind a secret door; to the entrance when
  // the main way is five rooms, where the trapped way joins the guard's to the room before the goal)
  if (n >= 5) edges.push({ a: way[n - 2], b: way[n === 5 ? 0 : 1], kind: "secret" });
  // (side rooms off the way, and from one of them a pit that drops, one way, to a room further on)
  const pool = ["shrine", "store", "cells", "quarters"];
  for (let i = pool.length - 1; i > 0; i--) { const j = r.int(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const sides = pool.slice(0, few ?? 2 + r.int(2));
  const sideIds = [];
  for (const role of sides) { const at = way[1 + r.int(n - 2)], id = add(role); edges.push({ a: at, b: id, kind: "open" }); sideIds.push({ id, at }); }
  const early = sideIds.filter((s) => nodes.find((x) => x.id === s.at).main <= n - 3);
  if (early.length) {
    const s = early[r.int(early.length)], from = nodes.find((x) => x.id === s.at).main;
    edges.push({ a: s.id, b: way[Math.min(n - 2, from + 2)], kind: "drop" });
  }
  return { nodes, edges };
}

/**
 * The graph laid out in the box [x0, y0, x1, y1] (whole squares): { rooms: [{ id, role, name, shape, poly, door }],
 * corridors: [{ a, b, kind, cells: [[i, j]] }] (squares a corridor runs through), doors: [{ a, b, kind, room }],
 * zones: [{ poly, name, note, class }] (a hazard's trapped stretch, a pit), rubble: [[x, y]] (a fallen roof's squares),
 * theme, notes, roomNotes: { [room id]: notes about it }, missing: loops that couldn't be laid }, or null when it doesn't fit (its rooms, or a corridor of its open or locked ways). outside: a Set of
 * squares ("x,y") off the area, kept clear (an area that isn't a plain box). below: a level with one above it, its
 * entrance the foot of the stair down (arrival); above: a level with one below it, its goal the head of that stair
 * (descent). secrets: "none" (no secret passage), "some", "many" (each side room's door secret too). anchor: a point [x, y] the entrance room must hold (the foot of the stair from above): its cell is the one
 * holding it, the grid not spread. names: the dungeon's room names (roomNamer).
 */
export function layDungeon(graph, box, r, { theme, wide = false, outside = null, below = false, above = false, anchor = null, secrets = "some", names = roomNamer() } = {}) {
  // (Secrets: none takes the secret passage out; many hides each side room behind a secret door too)
  if (secrets === "none") graph = { ...graph, edges: graph.edges.filter((e) => e.kind !== "secret") };
  const [bx0, by0, bx1, by1] = box.map(Math.round);
  const W = bx1 - bx0, H = by1 - by0;
  const n = graph.nodes.length;
  // A grid of cells, one room in each; as square as the box, with a cell or two to spare
  // (more to spare under an anchor, where the entrance's cell is fixed and may be at the edge)
  const spare = anchor ? 1.8 : 1.4;
  let cols = Math.max(2, Math.round(Math.sqrt((n * spare * W) / H))), rows = Math.max(2, Math.ceil((n * spare) / cols));
  const cw = Math.floor(W / cols), ch = Math.floor(H / rows);
  if (cw < 7 || ch < 7) { cols = Math.max(2, Math.floor(W / 7)); rows = Math.max(2, Math.floor(H / 7)); }
  const CW = Math.floor(W / cols), CH = Math.floor(H / rows);
  if (CW < 6 || CH < 6 || cols * rows < n) return null;
  // Each node to a cell next to the node it hangs from, the entrance in a cell on the box's edge; tried a few times
  const adj = new Map(graph.nodes.map((x) => [x.id, []]));
  for (const e of graph.edges) if (e.kind === "open" || e.kind === "locked") { adj.get(e.a).push(e.b); adj.get(e.b).push(e.a); }
  // (a loop's two rooms placed near each other, so the trapped way and the secret passage are true shortcuts)
  const partners = new Map(graph.nodes.map((x) => [x.id, []]));
  for (const e of graph.edges) if (e.kind === "hazard" || e.kind === "secret") { partners.get(e.a).push(e.b); partners.get(e.b).push(e.a); }
  let cellOf = null;
  for (let tries = 0; tries < 40 && !cellOf; tries++) {
    const at = new Map(), used = new Set(), key = (i, j) => `${i},${j}`;
    const start = graph.nodes[0].id, edge = r.int(4);
    let si = edge === 0 ? 0 : edge === 1 ? cols - 1 : r.int(cols), sj = edge === 2 ? 0 : edge === 3 ? rows - 1 : r.int(rows);
    if (anchor) { si = Math.max(0, Math.min(cols - 1, Math.floor((anchor[0] - bx0) / CW))); sj = Math.max(0, Math.min(rows - 1, Math.floor((anchor[1] - by0) / CH))); }
    at.set(start, [si, sj]); used.add(key(si, sj));
    const queue = [start];
    let ok = true;
    while (queue.length && ok) {
      const id = queue.shift();
      for (const nb of adj.get(id)) {
        if (at.has(nb)) continue;
        const [i, j] = at.get(id);
        const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => [i + di, j + dj]).filter(([a, b]) => a >= 0 && b >= 0 && a < cols && b < rows && !used.has(key(a, b)));
        // (a diagonal neighbor where no side is free, so a crowded corner still fits)
        const pool = free.length ? free : [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([di, dj]) => [i + di, j + dj]).filter(([a, b]) => a >= 0 && b >= 0 && a < cols && b < rows && !used.has(key(a, b)));
        if (!pool.length) { ok = false; break; }
        const near = (c) => Math.min(99, ...partners.get(nb).filter((p) => at.has(p)).map((p) => Math.abs(at.get(p)[0] - c[0]) + Math.abs(at.get(p)[1] - c[1])));
        const best = Math.min(...pool.map(near)), closest = pool.filter((c) => near(c) === best);
        const c = closest[r.int(closest.length)];
        at.set(nb, c); used.add(key(...c)); queue.push(nb);
      }
    }
    if (ok && at.size === n) cellOf = at;
  }
  if (!cellOf) return null;
  // (the rows and columns used, spread over the box, their cells a little bigger if there's room, and the whole
  // centered: a dungeon that keeps to one side of the map leaves the rest blank rock)
  const ci = [...cellOf.values()].map((c) => c[0]), cj = [...cellOf.values()].map((c) => c[1]);
  const i0 = Math.min(...ci), j0 = Math.min(...cj), uc = Math.max(...ci) - i0 + 1, ur = Math.max(...cj) - j0 + 1;
  // (with an anchor the grid stays where it is, so the entrance's cell holds the anchor)
  const cw2 = anchor ? CW : Math.min(Math.floor(W / uc), Math.round(CW * 1.4)), ch2 = anchor ? CH : Math.min(Math.floor(H / ur), Math.round(CH * 1.4));
  const gx = anchor ? bx0 + i0 * CW : bx0 + Math.floor((W - uc * cw2) / 2), gy = anchor ? by0 + j0 * CH : by0 + Math.floor((H - ur * ch2) / 2);
  // Rooms: a size in their cell by role (the goal the largest), a shape by role and theme
  const rooms = [];
  let hallN = 0;
  const hallOf = {};
  for (const x of graph.nodes) {
    const [i, j] = [cellOf.get(x.id)[0] - i0, cellOf.get(x.id)[1] - j0];
    // (the goal the biggest room; none over ROOM_MOST squares across, however big the map)
    const big = x.role === "goal" ? 1.05 : x.role === "lair" ? 0.95 : x.role === "entrance" || x.role === "cells" || x.role === "hall" ? 0.85 : 0.78;
    const most = x.role === "goal" ? ROOM_MOST + 2 : ROOM_MOST;
    // (a room kept a corridor's width and a square in from its cell's edges, so a way and its clearance pass between)
    const m = wide ? 2 : 1;
    const size = (C, c2) => Math.max(Math.min(5, c2 - 2 * m), Math.min(c2 - 2 * m, most, Math.round(((C + c2) / 2 - 2) * (big - 0.08 + r.next() * 0.16))));
    const w = size(CW, cw2), h = size(CH, ch2);
    let ox = gx + i * cw2 + m + r.int(Math.max(1, cw2 - 2 * m - w + 1)), oy = gy + j * ch2 + m + r.int(Math.max(1, ch2 - 2 * m - h + 1));
    // (the entrance over the anchor, as near as its cell lets it, with a square of floor around it)
    if (anchor && x.id === graph.nodes[0].id) {
      const fit = (o, a, len, lo, hi) => Math.max(lo, Math.min(hi - len, Math.max(Math.floor(a) + 2 - len, Math.min(o, Math.floor(a) - 1))));
      ox = fit(ox, anchor[0], w, gx + i * cw2 + m, gx + (i + 1) * cw2 - m); oy = fit(oy, anchor[1], h, gy + j * ch2 + m, gy + (j + 1) * ch2 - m);
    }
    const rect = [ox, oy, ox + w, oy + h];
    const shape = shapeFor(x.role, theme, w, h, r);
    // (a wing's halls named afresh, each wing's names told apart below)
    const hn = x.role !== "hall" ? 0 : x.wing != null ? (hallOf[x.wing] = (hallOf[x.wing] ?? -1) + 1) : hallN++;
    const as = x.role === "goal" && above ? "descent" : x.role === "entrance" && below ? "arrival" : x.role;
    const name = x.role === "hall" ? names.hall(theme, hn) : names.name(as, theme);
    // (a big hall now and then held up by pillars of the rock left standing, in a row or two, clear of its walls)
    const pillars = x.role === "hall" && shape === "rect" && w >= 7 && h >= 5 && r.chance(PILLARED[theme] ?? 0.4) ? pillarsIn(rect) : [];
    rooms.push({ id: x.id, role: x.role, name, rect, shape, poly: roomPoly(rect, shape), ...(as !== x.role ? { as } : {}), ...(x.wing != null ? { wing: x.wing } : {}), ...(pillars.length ? { pillars } : {}) });
  }
  // (a wing's rooms named for where the wing lies from the hub, East Ossuary and West Ossuary, the goal alone as it is)
  if (graph.wings) {
    const hub = rooms.find((q) => q.role === "entrance" || q.role === "arrival"), mid = (q) => [(q.rect[0] + q.rect[2]) / 2, (q.rect[1] + q.rect[3]) / 2];
    const words = {}, used = new Set();
    for (let w = 0; w < graph.wings; w++) {
      const mine = rooms.filter((q) => q.wing === w);
      if (!mine.length) continue;
      const c = mine.map(mid).reduce((t, p) => [t[0] + p[0] / mine.length, t[1] + p[1] / mine.length], [0, 0]), h = mid(hub);
      const a = Math.atan2(c[1] - h[1], c[0] - h[0]), k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
      let word = COMPASS[k];
      for (let n2 = 2; used.has(word); n2++) word = `${COMPASS[k]} ${["", "", "Second", "Third", "Fourth"][n2] ?? n2}`;
      used.add(word); words[w] = word;
    }
    for (const q of rooms) if (q.wing != null && q.role !== "goal") q.name = /^The /.test(q.name) ? `The ${words[q.wing]} ${q.name.slice(4)}` : `${words[q.wing]} ${q.name}`;
  }
  // (the goal the most floor: a room with as much, a cross's or alcoves' lost corners counted, made a square smaller
  // along its longer way until it has less, never under five squares)
  const floorOf = (q) => Math.abs(q.poly.reduce((t, p, i) => { const o = q.poly[(i + 1) % q.poly.length]; return t + p[0] * o[1] - o[0] * p[1]; }, 0)) / 2;
  const goalQ = rooms.find((q) => q.role === "goal");
  if (goalQ) for (const q of rooms) for (let k = 0; k < 12 && q !== goalQ && floorOf(q) >= floorOf(goalQ); k++) {
    const [a, b, c, d] = q.rect, wide2 = c - a >= d - b;
    if ((wide2 ? c - a : d - b) <= 5) break;
    q.rect = wide2 ? [a, b, c - 1, d] : [a, b, c, d - 1];
    q.poly = roomPoly(q.rect, q.shape);
    if (q.pillars) q.pillars = pillarsIn(q.rect);
  }
  const roomById = new Map(rooms.map((q) => [q.id, q]));
  // The squares no corridor may take: each room's box and the ring of squares around it (a corridor there would open
  // into the room beside its door), and anything off the area
  const sqKey = (x, y) => `${x},${y}`;
  const ringOf = new Map(), inBox = new Set();
  for (const q of rooms) {
    const [a, b, c, d] = q.rect, ring = new Set();
    for (let y = b - 1; y <= d; y++) for (let x = a - 1; x <= c; x++) (x < a || y < b || x >= c || y >= d ? ring : inBox).add(sqKey(x, y));
    ringOf.set(q.id, ring);
  }
  const rings = new Set(), owners = new Map();
  for (const [id, ring] of ringOf) for (const k of ring) { rings.add(k); owners.set(k, [...(owners.get(k) ?? []), id]); }
  if (outside && rooms.some((q) => [...ringOf.get(q.id)].some((k) => outside.has(k)) || q.poly.some(([x, y]) => outside.has(sqKey(Math.min(Math.floor(x), q.rect[2] - 1), Math.min(Math.floor(y), q.rect[3] - 1)))))) return null;
  const corridors = [], doors = [], zones = [], notes = [], rubble = [];
  let missing = 0, lostTraps = 0;
  // (each note also kept by the rooms it's about, for their pins)
  const roomNotes = Object.fromEntries(rooms.map((q) => [q.id, []]));
  const say = (text, ...ids) => { notes.push(text); for (const id of ids) roomNotes[id]?.push(text); };
  const wideness = wide ? 2 : 1;
  // (the squares the open ways run through, a later open way running along them rather than beside them; and the
  // squares a loop must keep a square clear of, so a secret passage or a trapped way never joins another way)
  const worn = new Set(), apart = new Set();
  const spread = (cells, w, into) => { for (const [x, y] of cells) for (let dy = -1; dy <= w; dy++) for (let dx = -1; dx <= w; dx++) into.add(sqKey(x + dx, y + dy)); };
  // (the exits each room has given a corridor already, so no two doors share an opening or stand side by side)
  const exitsUsed = new Map(rooms.map((q) => [q.id, []]));
  const ctx = { sqKey, ringOf, inBox, rings, owners, outside, box: [bx0, by0, bx1, by1], wide: wideness, exitsUsed };
  // The ways the dungeon needs first (open and locked), then its loops, each clear of every other way; a drop is a pit
  // (a level of wings lays its secret passage before its trapped ways, which laid first leave it little room)
  const loops = graph.wings ? ["secret", "hazard"] : ["hazard|secret"];
  const order = [...graph.edges.filter((e) => e.kind === "open" || e.kind === "locked"), ...loops.flatMap((k) => graph.edges.filter((e) => k.split("|").includes(e.kind))), ...graph.edges.filter((e) => e.kind === "drop")];
  // (the walk in squares between two rooms over their floors and the open and locked ways laid so far)
  const walk = (A, B) => {
    const floor = new Set();
    for (const q of rooms) { const [a, b, c, d] = q.rect; for (let y = b; y < d; y++) for (let x = a; x < c; x++) floor.add(sqKey(x, y)); }
    for (const c of corridors) if (c.kind === "open" || c.kind === "locked") for (const [x, y] of c.cells) for (let dy = 0; dy < c.wide; dy++) for (let dx = 0; dx < c.wide; dx++) floor.add(sqKey(x + dx, y + dy));
    const [a, b, c, d] = A.rect, goalSet = new Set();
    for (let y = B.rect[1]; y < B.rect[3]; y++) for (let x = B.rect[0]; x < B.rect[2]; x++) goalSet.add(sqKey(x, y));
    let front = [], seen = new Set();
    for (let y = b; y < d; y++) for (let x = a; x < c; x++) { front.push([x, y]); seen.add(sqKey(x, y)); }
    for (let steps = 0; front.length && steps < 4000; steps++) {
      const next = [];
      for (const [x, y] of front) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nk = sqKey(x + dx, y + dy);
        if (seen.has(nk) || !floor.has(nk)) continue;
        if (goalSet.has(nk)) return steps + 1;
        seen.add(nk); next.push([x + dx, y + dy]);
      }
      front = next;
    }
    return Infinity;
  };
  for (const e of order) {
    const A = roomById.get(e.a), B = roomById.get(e.b);
    if (e.kind === "drop") {
      // (a pit in the upper room, a chute down to the room it drops to: one way)
      const [a, b, c, d] = A.rect, px = Math.round((a + c) / 2), py = Math.round((b + d) / 2);
      zones.push({ class: "hazard", to: B.id, poly: [[px - 1, py - 1], [px + 1, py - 1], [px + 1, py + 1], [px - 1, py + 1]], name: "Pit", note: `A pit dropping one way, down a chute, to ${the(B.name)}: no way back up.` });
      roomNotes[A.id].push(`A pit here drops one way to ${the(B.name)}.`);
      roomNotes[B.id].push(`A chute from the pit in ${the(A.name)} comes down here.`);
      A.pit = [px, py];
      continue;
    }
    const loop = e.kind === "hazard" || e.kind === "secret";
    let path = route(A, B, ctx, loop ? { keep: apart } : { worn });
    // (a loop that's no shortcut: the walk between its rooms by the ways already laid is under twice as long, and a
    // trapped "short way" or a secret shortcut must be the quicker way)
    let long = false;
    if (path && loop) {
      const safe = walk(A, B);
      if (Number.isFinite(safe) && !(path.cells.length + 2 < safe * SHORTER)) { path = null; long = true; }
    }
    // (a way the dungeon needs that can't be laid: this layout won't do; a loop that can't is left out, with a note)
    if (!path && !loop) return null;
    // (a level of wings counts its missing trapped ways and says them once, below)
    if (!path && graph.wings && e.kind === "hazard") { missing++; lostTraps++; continue; }
    if (!path) { missing++; say(`${long ? `A way between ${the(A.name)} and ${the(B.name)} clear of the others would be no shorter than the one there` : `No way clear of the others was found between ${the(A.name)} and ${the(B.name)}`}, so ${e.kind === "secret" ? "there's no secret passage" : "there's no trapped short way"}.`, A.id, B.id); continue; }
    corridors.push({ a: e.a, b: e.b, kind: e.kind, cells: path.cells, wide: wideness });
    spread(path.cells, wideness, apart);
    if (!loop) for (const c of path.cells) worn.add(sqKey(c[0], c[1]));
    exitsUsed.get(A.id).push(path.startSq); exitsUsed.get(B.id).push(path.endSq);
    // (the locked door at the goal's end, a prison's or a vault's a portcullis, seen through; a secret passage hidden
    // at both ends)
    const at = (end, room) => (e.kind === "secret" ? "secret" : e.kind === "locked" && room === e.b ? "locked" : secrets === "many" && room === e.b && SIDE_ROLES.has(B.role) ? "secret" : "door");
    for (const end of [path.startDoor, path.endDoor]) {
      const kind = at(end, end.room);
      doors.push({ ...end, kind, ...(kind === "locked" && PORTCULLIS.has(theme) ? { portcullis: true } : {}) });
    }
    if (e.kind === "hazard") {
      // (the trapped stretch: the middle third of the short way, square by square)
      const third = Math.floor(path.cells.length / 3), mid = path.cells.slice(third, Math.max(third + 1, Math.floor((2 * path.cells.length) / 3)));
      const sq = ([x, y]) => [[x, y], [x + wideness, y], [x + wideness, y + wideness], [x, y + wideness]];
      const outline = union(mid.map(sq)).filter((ring) => ring.length >= 3);
      if (outline.length) zones.push({ class: "hazard", poly: outline[0], name: "Trapped Passage", note: `The short way between ${the(A.name)} and ${the(B.name)}: trapped. The long way around is safe.` });
      for (const [q, o] of [[A, B], [B, A]]) roomNotes[q.id].push(`A trapped short way runs from here to ${the(o.name)}.`);
    }
  }
  // (a mine's, a crypt's or a sewer's roof come down across one long open passage: rubble, Difficult Terrain, the
  // middle two squares of it)
  if (COLLAPSES.has(theme)) {
    const long = corridors.filter((c) => c.kind === "open" && c.cells.length >= 7);
    if (long.length && r.chance(0.75)) {
      const c = long[r.int(long.length)], m = Math.floor(c.cells.length / 2);
      for (const [x, y] of c.cells.slice(m - 1, m + 1)) for (let dy = 0; dy < c.wide; dy++) for (let dx = 0; dx < c.wide; dx++) rubble.push([x + dx, y + dy]);
      say(`The roof has come down in the passage between ${the(roomById.get(c.a).name)} and ${the(roomById.get(c.b).name)}: rubble, Difficult Terrain.`, c.a, c.b);
    }
  }
  // The GM's notes on what the loops mean
  if (!graph.edges.some((e) => e.kind === "hazard" || e.kind === "secret")) say("Its main way is too short for a trapped short way or a secret passage.");
  if (lostTraps) say(lostTraps === graph.wings ? "No wing has a trapped short way: none would be shorter than the way there and clear of the others." : `${["", "One wing has", "Two wings have", "Three wings have", "Four wings have"][lostTraps] ?? "Some wings have"} no trapped short way: none would be shorter than the way there and clear of the others.`);
  // (each locked door and where its key is: a wing's key by the wing it opens)
  for (const lockE of graph.edges.filter((e) => e.kind === "locked")) {
    const wing = graph.nodes.find((x) => x.id === lockE.b).wing;
    const keyN = graph.nodes.find((x) => x.role === "key" && (wing == null || x.keyFor === wing));
    if (keyN) say(`The ${PORTCULLIS.has(theme) ? "portcullis" : "door"} into ${the(roomById.get(lockE.b).name)} is locked; its key is in ${the(roomById.get(keyN.id).name)}.`, lockE.b, keyN.id);
  }
  const sec = graph.edges.find((e) => e.kind === "secret");
  if (sec && corridors.some((c) => c.kind === "secret")) say(`A secret door in ${the(roomById.get(sec.a).name)} opens on a hidden passage back to ${the(roomById.get(sec.b).name)}.`, sec.a, sec.b);
  return { rooms, corridors, doors, zones, rubble, theme, notes, roomNotes, missing };
}

/** The side rooms' roles: off the way, behind a secret door when a dungeon's Secrets are many. */
const SIDE_ROLES = new Set(["shrine", "store", "cells", "quarters"]);

/** The eight ways a wing can lie from the hub, east first and turning clockwise on the map (y down). */
const COMPASS = ["East", "Southeast", "South", "Southwest", "West", "Northwest", "North", "Northeast"];

/** How often a big hall is pillared, by theme; the themes whose locked way is a portcullis, and whose roofs fall in. */
const PILLARED = { temple: 0.8, mine: 0.7, crypt: 0.5, vault: 0.5, sewer: 0.3, prison: 0.2 };
const PORTCULLIS = new Set(["prison", "vault"]);
/** How much shorter a trapped way or a secret passage must be than the walk it cuts short (its share of that walk). */
const SHORTER = 0.85;
/** The most squares a room is across (the goal two more). */
const ROOM_MOST = 14;
/** A room's name in a sentence: "the Keyroom", "the Oubliette". */
export const the = (name) => (/^The /.test(name) ? `the ${name.slice(4)}` : `the ${name}`);
const COLLAPSES = new Set(["mine", "crypt", "sewer"]);

/**
 * The pillars of a hall [a, b, c, d]: squares [x, y] (each its corner) every third square along its long way, in two
 * rows a third of the way in from each long wall (one row down the middle when it's too narrow for two), none nearer
 * a wall than two squares.
 */
export function pillarsIn([a, b, c, d]) {
  const across = c - a >= d - b;
  const [l0, l1, s0, s1] = across ? [a, c, b, d] : [b, d, a, c];
  const along = [];
  for (let v = l0 + 2; v <= l1 - 3; v += 3) along.push(v);
  if (!along.length) return [];
  const shift = Math.floor((l1 - 3 - along[along.length - 1]) / 2);
  const span = s1 - s0, r0 = s0 + Math.max(2, Math.floor(span / 3)), r1 = s1 - Math.max(2, Math.floor(span / 3)) - 1;
  const rows = r1 - r0 >= 2 ? [r0, r1] : [Math.floor((s0 + s1 - 1) / 2)];
  return along.flatMap((v) => rows.map((w) => (across ? [v + shift, w] : [w, v + shift])));
}

/** A room's shape by its role and the theme: a shrine round or with an apse, a goal a cross or with alcoves, else square-cornered. */
function shapeFor(role, theme, w, h, r) {
  if (role === "shrine") return theme === "temple" || theme === "crypt" ? "apse" : w >= 5 && h >= 5 ? "round" : "rect";
  if (role === "goal") return theme === "temple" ? "cross" : theme === "crypt" || theme === "vault" ? "alcoves" : theme === "mine" ? "round" : r.chance(0.5) ? "cross" : "alcoves";
  if (role === "cells" && theme === "crypt") return "alcoves";
  if (role === "lair") return w >= 5 && h >= 5 && r.chance(0.5) ? "round" : "rect";
  return "rect";
}
/** A role's name in a theme (a goal's, an arrival's), as a room of that role is named by names (roomNamer). */
export const nameOf = (role, theme, names = roomNamer()) => names.name(role, theme);
/** A role's name when the theme has none. */
const roleName = (role) => ({ entrance: "Entrance", arrival: "Stair Foot", guard: "Guard Room", key: "Key Room", goal: "The Goal", lair: "Lair", descent: "Stairs Down", hall: "Hall", shrine: "Shrine", store: "Store", cells: "Cells", quarters: "Quarters" })[role] ?? "Room";

/**
 * A room's outline from its box and shape: rect; round (an octagon a little in from the box's corners, read as round
 * walls); cross (the box less a quarter at each corner); apse (the box with a half round on its far end, inside it);
 * alcoves (the box with a niche a square deep cut into each long wall, in pairs).
 */
export function roomPoly([a, b, c, d], shape) {
  const w = c - a, h = d - b;
  if (shape === "round") {
    const k = Math.min(w, h) * 0.29;
    return [[a + k, b], [c - k, b], [c, b + k], [c, d - k], [c - k, d], [a + k, d], [a, d - k], [a, b + k]];
  }
  if (shape === "cross" && w >= 6 && h >= 6) {
    const kx = Math.floor(w / 3), ky = Math.floor(h / 3);
    return [[a + kx, b], [c - kx, b], [c - kx, b + ky], [c, b + ky], [c, d - ky], [c - kx, d - ky], [c - kx, d], [a + kx, d], [a + kx, d - ky], [a, d - ky], [a, b + ky], [a + kx, b + ky]];
  }
  if (shape === "apse" && w >= 5 && h >= 5) {
    // (the far end, its long way's end, rounded in a half octagon)
    if (w >= h) { const k = Math.min(h / 2, w / 3); return [[a, b], [c - k, b], [c - k * 0.3, b + k * 0.3], [c, b + h / 2 - k * 0.42], [c, b + h / 2 + k * 0.42], [c - k * 0.3, d - k * 0.3], [c - k, d], [a, d]]; }
    const k = Math.min(w / 2, h / 3); return [[a, b], [c, b], [c, d - k], [c - k * 0.3, d - k * 0.3], [a + w / 2 + k * 0.42, d], [a + w / 2 - k * 0.42, d], [a + k * 0.3, d - k * 0.3], [a, d - k]];
  }
  if (shape === "alcoves" && w >= 6 && h >= 5) {
    // (niches a square deep and wide, two in each long wall a square from its ends, the box shrunk a square that way
    // to hold them)
    if (w >= h) {
      const y0 = b + 1, y1 = d - 1, n1 = a + 1, n2 = c - 2;
      return [[a, y0], [n1, y0], [n1, b], [n1 + 1, b], [n1 + 1, y0], [n2, y0], [n2, b], [n2 + 1, b], [n2 + 1, y0], [c, y0], [c, y1], [n2 + 1, y1], [n2 + 1, d], [n2, d], [n2, y1], [n1 + 1, y1], [n1 + 1, d], [n1, d], [n1, y1], [a, y1]];
    }
    const x0 = a + 1, x1 = c - 1, n1 = b + 1, n2 = d - 2;
    return [[x0, b], [x1, b], [x1, n1], [c, n1], [c, n1 + 1], [x1, n1 + 1], [x1, n2], [c, n2], [c, n2 + 1], [x1, n2 + 1], [x1, d], [x0, d], [x0, n2 + 1], [a, n2 + 1], [a, n2], [x0, n2], [x0, n1 + 1], [a, n1 + 1], [a, n1], [x0, n1]];
  }
  return [[a, b], [c, b], [c, d], [a, d]];
}

/**
 * A room's exits for a corridor w squares wide: on each side of its box, every place a door w wide can stand on its
 * outline (a round room's or a cross's flat sides, an alcoved room's short walls and niches), as { sq: the corridor's
 * first square just outside, door: [a, b], squares: the corridor squares there }.
 */
export function exitsOf(q, w) {
  const [a, b, c, d] = q.rect, out = [];
  // (a square in from each corner at least)
  for (let x = a + 1; x + w <= c - 1; x++) {
    out.push({ sq: [x, b - w], door: [[x, b], [x + w, b]] });
    out.push({ sq: [x, d], door: [[x, d], [x + w, d]] });
  }
  for (let y = b + 1; y + w <= d - 1; y++) {
    out.push({ sq: [a - w, y], door: [[a, y], [a, y + w]] });
    out.push({ sq: [c, y], door: [[c, y], [c, y + w]] });
  }
  const onEdge = (p, q2, m) => { const len = Math.hypot(q2[0] - p[0], q2[1] - p[1]); return len > 0 && Math.abs((q2[0] - p[0]) * (m[1] - p[1]) - (q2[1] - p[1]) * (m[0] - p[0])) / len < 1e-6 && (m[0] - p[0]) * (q2[0] - p[0]) + (m[1] - p[1]) * (q2[1] - p[1]) >= -1e-9 && Math.hypot(m[0] - p[0], m[1] - p[1]) <= len + 1e-9; };
  const onOutline = (m) => q.poly.some((p, i) => onEdge(p, q.poly[(i + 1) % q.poly.length], m));
  return out.filter((e) => onOutline(e.door[0]) && onOutline(e.door[1]) && onOutline([(e.door[0][0] + e.door[1][0]) / 2, (e.door[0][1] + e.door[1][1]) / 2]));
}

/**
 * A corridor between two rooms on the grid of squares (A* over squares from every free exit of A to any of B's, a bend
 * costing half a square, a square an open way already runs through half one when worn is given, the corridor's
 * squares w wide kept off every room's box and ring and off the area's outside, and a loop's off keep). An exit is
 * free when its squares lie in its own room's ring or in the open, and it stands two squares at least from every exit
 * the room has given before. Returns { cells, startDoor, endDoor, startSq, endSq } or null.
 */
function route(A, B, ctx, { worn = null, keep = null } = {}) {
  const { sqKey, ringOf, inBox, rings, outside, box: [bx0, by0, bx1, by1], wide: w, exitsUsed } = ctx;
  const k = sqKey;
  const foot = (x, y) => { const out = []; for (let dy = 0; dy < w; dy++) for (let dx = 0; dx < w; dx++) out.push([x + dx, y + dy]); return out; };
  const inMap = (x, y) => x >= bx0 && y >= by0 && x + w <= bx1 && y + w <= by1;
  // (an open square: in the map, on the area, in no room's box or ring, clear of a loop's keep)
  const open = ([x, y]) => !inBox.has(k(x, y)) && !rings.has(k(x, y)) && !outside?.has(k(x, y)) && !keep?.has(k(x, y));
  const free = (x, y) => inMap(x, y) && foot(x, y).every(open);
  const exitOk = (q) => (e) => {
    const [x, y] = e.sq;
    if (!inMap(x, y)) return false;
    const ring = ringOf.get(q.id);
    if (!foot(x, y).every((s) => (ring.has(k(...s)) && !inBox.has(k(...s)) && !keep?.has(k(...s)) && !outside?.has(k(...s))) || open(s))) return false;
    // (only this room's ring: an exit that is also another room's ring would open into that room too)
    if (foot(x, y).some((s) => (ctx.owners.get(k(...s)) ?? []).some((id) => id !== q.id))) return false;
    return exitsUsed.get(q.id).every(([ux, uy]) => Math.max(Math.abs(ux - x), Math.abs(uy - y)) >= w + 1);
  };
  const starts = exitsOf(A, w).filter(exitOk(A)), ends = exitsOf(B, w).filter(exitOk(B));
  if (!starts.length || !ends.length) return null;
  const goal = new Map(ends.map((e) => [k(...e.sq), e]));
  const [ga, gb, gc, gd] = B.rect;
  const h = (x, y) => Math.max(0, ga - w - x, x - gc) + Math.max(0, gb - w - y, y - gd);
  // (a binary heap of [f, g, x, y, dir])
  const heap = [];
  const push = (n) => { heap.push(n); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= n[0]) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { const l = 2 * i + 1, r2 = l + 1; let m = i; if (l < heap.length && heap[l][0] < (m === i ? last[0] : heap[m][0])) m = l; if (r2 < heap.length && heap[r2][0] < (m === i ? last[0] : heap[m][0])) m = r2; if (m === i) break; heap[i] = heap[m]; i = m; } heap[i] = last; } return top; };
  const cost = new Map(), from = new Map(), startOf = new Map();
  for (const s of starts) { const key = k(...s.sq); cost.set(key, 0); startOf.set(key, s); push([h(...s.sq), 0, s.sq[0], s.sq[1], -1]); }
  let hit = null, steps = 0;
  while (heap.length && steps++ < 60000) {
    const [, g, x, y, dir] = pop();
    if (g > (cost.get(k(x, y)) ?? Infinity)) continue;
    if (goal.has(k(x, y))) { hit = [x, y]; break; }
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy], nd) => {
      const nx = x + dx, ny = y + dy, nk = k(nx, ny);
      if (!goal.has(nk) && !free(nx, ny)) return;
      const ng = g + (worn?.has(nk) ? 0.5 : 1) + (dir >= 0 && dir !== nd ? 0.5 : 0);
      if (ng < (cost.get(nk) ?? Infinity)) { cost.set(nk, ng); from.set(nk, [x, y]); push([ng + h(nx, ny), ng, nx, ny, nd]); }
    });
  }
  if (!hit) return null;
  const cells = [hit];
  let cur = hit;
  while (!startOf.has(k(...cur))) { cur = from.get(k(...cur)); cells.push(cur); }
  cells.reverse();
  const s = startOf.get(k(...cells[0])), t = goal.get(k(...hit));
  return { cells, startSq: s.sq, endSq: t.sq, startDoor: { a: s.door[0], b: s.door[1], room: A.id }, endDoor: { a: t.door[0], b: t.door[1], room: B.id } };
}

/** The furniture a room of a role gets in a theme (pieces in order of importance, for alongWalls to place what fits). */
export function furnitureFor(role, theme) {
  return THEME_FURNITURE[theme]?.[role] ?? ROLE_FURNITURE[role] ?? [];
}
/** The interior room kind a role's floor paints as. */
export const roleKind = (role) => ROLE_KIND[role] ?? "hall";
