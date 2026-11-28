/**
 * Linked places (M6): the ways one map leads into another, where a token stands to go through each, and the brief of
 * the map behind one (Make the Place Behind). A battle map's ways through: a way down cut into it (an entrance: a
 * cave's mouth or a mine's adit at a cliff's foot, a stair down into the ground), a cave's daylit mouth, a mine's adit
 * and a dungeon's entrance room. A map made from another (a ward, a street, a town from its region, the place behind a
 * way through) remembers where it came from in its plan's `source`, and the two scenes are linked when both are made
 * (foundry/links.mjs). Squares throughout. Pure.
 */
import { briefPlan } from "./brief.mjs";
import { rng } from "./rng.mjs";

/** Sizes in squares: the ground in front of a way through a token steps onto, a cave's or an adit's mouth inward. */
export const LINK = { front: 1.5, mouth: 2 };
/** How far a knoll's painted rock reaches in front of its opening, in squares (battle style's entrancePass). */
const KNOLL_FRONT = 0.9;

/** What each kind of way through is called, and what the map behind it is. */
export const ENTRANCE_NAMES = { cave: "Cave Mouth", adit: "Mine Adit", stair: "Stair Down", mouth: "Cave Mouth", mine: "Adit", entrance: "Entrance" };

/** The way a rot faces (its front, as every rot in a plan): 0 south, 90 west, 180 north, 270 east. */
export const faceOf = (rot) => { const a = (rot * Math.PI) / 180; return [-Math.sin(a), Math.cos(a)]; };
/** A direction's compass side ("n", "e", "s", "w"), by its larger part. */
export const sideOf = ([dx, dy]) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "e" : "w") : dy > 0 ? "s" : "n");

const r3 = (v) => Math.round(v * 1000) / 1000;
/** A box around c, `along` long in the way d runs and `across` wide, as a polygon. */
function boxAt(c, d, along, across) {
  const n = [-d[1], d[0]], a = along / 2, b = across / 2;
  return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [r3(c[0] + d[0] * u + n[0] * v), r3(c[1] + d[1] * u + n[1] * v)]);
}
const middle = (poly) => [r3(poly.reduce((t, p) => t + p[0], 0) / poly.length), r3(poly.reduce((t, p) => t + p[1], 0) / poly.length)];

/**
 * A battle layout's ways through: [{ key, kind, name, at, poly, floor, walk }]. key: what a link names it by (an
 * entrance's id, a cave's or mine's mouth item's id, `<area>/entrance` for a dungeon's entrance room); kind: cave,
 * adit or stair (a way down on the map), mouth (a cave's, out), mine (a mine's adit, out), entrance (a dungeon's
 * entrance room); at: a point for the GM's pin; poly: where a token steps to go through (in front of a way down; at a
 * mouth just inside the map's edge; a stair's own steps; a dungeon's whole entrance room); floor: its level (0).
 */
export function entrancesOf(layout) {
  const out = [], items = layout?.items ?? [];
  for (const i of items) {
    if (i.kind === "entrance" && Array.isArray(i.at)) {
      const d = faceOf(i.rot ?? 0), w = i.width ?? 2;
      if (i.class === "stair") out.push({ key: i.id, kind: "stair", name: i.name || ENTRANCE_NAMES.stair, at: [...i.at], poly: boxAt(i.at, d, i.length ?? 3, w), floor: 0, walk: true });
      else {
        // (in front of the opening, past the cliff's face or the knoll's rock)
        const foot = i.knoll ? KNOLL_FRONT : i.depth ?? 0;
        const c = [i.at[0] + d[0] * (foot + LINK.front / 2), i.at[1] + d[1] * (foot + LINK.front / 2)];
        out.push({ key: i.id, kind: i.class, name: i.name || ENTRANCE_NAMES[i.class], at: c.map(r3), poly: boxAt(c, d, LINK.front, w), floor: 0, walk: true });
      }
    }
    // (a cave's or a mine's daylit mouth: the ground just inside its area's edge it opens on, where a mine's adit
    // mouth stands and a square out from a cave's)
    if (i.kind === "daylight" && Array.isArray(i.at) && Array.isArray(i.dir)) {
      // (a mine's adit: its area has a cart track)
      const mine = items.some((t) => t.kind === "track" && t.from === i.from && i.from != null);
      const d = i.dir, e = mine ? i.at : [i.at[0] + d[0], i.at[1] + d[1]], c = [e[0] - d[0] * LINK.mouth / 2, e[1] - d[1] * LINK.mouth / 2];
      out.push({ key: i.id, kind: mine ? "mine" : "mouth", name: mine ? "Adit" : "Cave Mouth", at: c.map(r3), poly: boxAt(c, d, LINK.mouth, i.width ?? 2), floor: 0, walk: true, dir: [...d] });
    }
    // (a dungeon's entrance room, on its first level: the room whose pin says it's the way in, as the GM key finds it)
    if (i.kind === "interior" && !i.floor && typeof i.id === "string" && i.id.includes("/room-") && Array.isArray(i.rooms?.[0]?.poly) && items.some((p) => p.kind === "story" && !p.floor && p.id === i.id.replace("/room-", "/pin-") && /^The way in\./.test(p.note ?? ""))) {
      const poly = i.rooms[0].poly.map((p) => [r3(p[0]), r3(p[1])]);
      out.push({ key: `${i.from}/entrance`, kind: "entrance", name: "Entrance", at: middle(poly), poly, floor: 0, walk: true, ...(items.some((t) => t.kind === "track" && t.from === i.from) ? { mine: true } : {}) });
    }
  }
  // (a battle map's main road where it runs off the map: the ground just inside each edge it crosses, as wide as the
  // road, its key and kind "road-" and the side, a set's maps linked by them)
  const [W, H] = layout?.size?.squares ?? [0, 0], road = items.find((i) => i.kind === "way" && i.id === "road" && Array.isArray(i.path) && i.path.length >= 2);
  if (road && W && H) for (const end of [road.path[0], road.path.at(-1)]) {
    const side = end[0] < 0 ? "w" : end[0] > W ? "e" : end[1] < 0 ? "n" : end[1] > H ? "s" : null;
    if (!side) continue;
    // (where the road crosses that edge, by the run along the path from its end)
    const at = crossing(road.path, side, W, H, end === road.path[0]);
    if (!at) continue;
    const d = { w: [1, 0], e: [-1, 0], n: [0, 1], s: [0, -1] }[side], c = [at[0] + d[0] * LINK.mouth / 2, at[1] + d[1] * LINK.mouth / 2];
    out.push({ key: `road-${side}`, kind: `road-${side}`, name: "The Road", at: c.map(r3), poly: boxAt(c, d, LINK.mouth, (road.width ?? 3) + 1), floor: 0, walk: true, edge: true });
  }
  // (the way out of a place under the ground first: a mine's adit before its entrance room; a road's ends last)
  const rank = (e) => (e.edge ? 2 : e.kind === "entrance" ? 1 : 0);
  return out.sort((a, b) => rank(a) - rank(b));
}

/** Where a path first crosses one edge of a W by H map, walking from its start (or its end): [x, y], or null. */
function crossing(path, side, W, H, fromStart) {
  const pts = fromStart ? path : [...path].reverse();
  const v = (p) => (side === "w" ? p[0] : side === "e" ? W - p[0] : side === "n" ? p[1] : H - p[1]);
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], va = v(a), vb = v(b);
    if (va <= 0 && vb > 0) { const t = -va / (vb - va); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
  }
  return null;
}

/**
 * A settlement's or region's places a link can start from, by what made it: a region's place (Make This Town) or a
 * district (Make This Ward), each { key, kind, name, at }, at its point or its outline's middle. No token walks
 * through these: their links are the GM's pins only.
 */
export function spotsOf(plan) {
  const out = [];
  for (const f of plan?.features ?? []) {
    if (f.type === "place" && Array.isArray(f.at)) out.push({ key: f.id, kind: "place", name: f.name ?? f.id, at: [...f.at] });
    if (f.type === "district" && Array.isArray(f.shape) && f.shape.length >= 3) out.push({ key: f.id, kind: "district", name: f.name ?? f.id, at: middle(f.shape) });
  }
  return out;
}

/**
 * Where a map made from another links back to it, on each map: { from, back, walk } or null. from: the source's spot
 * ({ key } of a way through or a spot, or { rect } for a street's box on a town map); back: the kind of way through on
 * this map that leads back (null: a pin at its corner); walk: whether a token walks through.
 */
export function linkOf(plan) {
  const s = plan?.source;
  if (!s || typeof s !== "object" || typeof s.plan !== "string") return null;
  if (typeof s.entrance === "string") return { plan: s.plan, from: { key: s.entrance }, back: typeof s.back === "string" ? s.back : null, walk: true };
  if (typeof s.ward === "string") return { plan: s.plan, from: { key: s.ward }, back: null, walk: false };
  if (typeof s.place === "string") return { plan: s.plan, from: { key: s.place }, back: null, walk: false };
  if (Array.isArray(s.rect) && s.rect.length === 4) return { plan: s.plan, from: { rect: s.rect }, back: null, walk: false };
  return null;
}

/**
 * The way through on a map that a link's `back` names: the first of that kind (a mine with no adit, its entrance
 * room).
 */
export const backOf = (entrances, back) => (back ? entrances.find((e) => e.kind === back) ?? (back === "mine" ? entrances.find((e) => e.kind === "entrance") : null) ?? null : null);

/** What the map behind each kind of way through is, and the kind of way on it that leads back. */
const BEHIND = {
  cave: { site: "cave", back: "mouth", word: "Cave" },
  adit: { site: "mine", back: "mine", word: "Mine" },
  stair: { site: "dungeon", back: "entrance", word: "Below" },
  mouth: { site: "wilderness", back: "cave", word: "Outside" },
  mine: { site: "wilderness", back: "adit", word: "Outside" },
  entrance: { site: "wilderness", back: "stair", word: "Outside" },
};

/**
 * The map behind one of a battle map's ways through (Make the Place Behind): { plan, notes } or { error }. The map
 * behind a way down is a cave, a mine or a dungeon, its own way out on the side the way down faces (a stair's dungeon
 * is entered in its entrance room); behind a cave's mouth, a mine's adit or a dungeon's entrance, the ground outside
 * with the way down to match, facing the same way. Seeded from the map and the way through, so it comes out the same;
 * its season, time of day and weather the map's. key: the way
 * through's, or its area's (a cave's, a dungeon's), else the map's first.
 */
export function behindPlan(plan, layout, key = null) {
  // (a key: a way through's own, or a cave's or a dungeon's area, whose first way out is taken)
  // (only ways into another place: a road's ends lead on to a set's next map, not behind)
  const all = entrancesOf(layout).filter((x) => BEHIND[x.kind]), e = key ? all.find((x) => x.key === key) ?? all.find((x) => x.key.startsWith(`${key}/`)) : all[0];
  if (!e) return { error: key ? `"${key}" isn't a way into another place on this map.` : "This map has no way into another place: a way down (Draw, Ground), a cave's mouth, a mine's adit or a dungeon's entrance." };
  // (a mine with no adit: the ground outside it has an adit all the same)
  const B = BEHIND[e.kind === "entrance" && e.mine ? "mine" : e.kind], b0 = plan.brief ?? {};
  const seed = 1 + (Math.abs([...`${plan.seed ?? 1}:${e.key}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 999999);
  const base = String(plan.name ?? "Map").replace(/ \((Cave|Mine|Below|Outside)\)$/, "");
  const name = `${base} (${B.word})`;
  // (the side the way through opens on: a way down faces it; a mouth or an adit runs out to it)
  const d = e.dir ?? (layout.items.find((i) => i.id === e.key)?.rot != null ? faceOf(layout.items.find((i) => i.id === e.key).rot) : null);
  const face = d ? sideOf(d) : null;
  // (the season, time of day and weather carried through, so a winter's night outside a cave is one inside it and out
  // again: the plan's own as it is now, else its brief's; a map under the ground keeps no weather of its own, so its
  // brief's is carried out of it)
  const sc = plan.output?.scene ?? {}, under = ["cave", "dungeon", "mine"].includes(b0.site);
  const keep = { season: plan.season ?? b0.season, time: sc.time ?? b0.time, weather: under ? b0.weather : sc.weather ?? b0.weather };
  for (const k of Object.keys(keep)) if (keep[k] == null) delete keep[k];
  let brief;
  if (B.site === "cave") brief = { site: "cave", seed, name, ...keep, ...(face ? { face } : {}) };
  else if (B.site === "mine") brief = { site: "mine", seed, name, ...keep, ...(face ? { face } : {}) };
  else if (B.site === "dungeon") brief = { site: "dungeon", seed, name, ...keep, underground: { theme: rng(seed, "behind", "theme").pick(["crypt", "temple", "vault", "prison"]) } };
  else brief = { site: "wilderness", seed, name, ...keep, ...(e.kind === "entrance" ? {} : { features: ["cliff"] }), entrance: B.back, ...(face && e.kind !== "entrance" ? { face } : {}) };
  const made = briefPlan(brief);
  const out = { ...made.plan, source: { plan: plan.id ?? null, name: plan.name ?? null, entrance: e.key, back: B.back } };
  const notes = [...made.notes];
  if (B.site === "wilderness" && !out.features.some((f) => f.type === "entrance")) notes.push("No room was found for its way down on this map; the two scenes are still linked by the GM's pins.");
  return { plan: out, notes };
}
