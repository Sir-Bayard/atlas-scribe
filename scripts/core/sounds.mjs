/**
 * Sound for a battle map: where its ambient sounds go and what each is, from its layout; and which of
 * the GM's sound files fits each kind, by the words in its name. AtlasScribe ships no audio: the files come from the
 * folders the GM sets (foundry/sounds.mjs), and with none nothing is placed. Squares throughout. Pure.
 */
import { pointInPolygon } from "./geom.mjs";

/** The kinds of sound, in the order the Sounds tab lists them, with what each is for. */
export const SOUND_KINDS = {
  stream: "Running water: a stream or a river",
  waterfall: "A waterfall",
  sea: "The sea: waves on a shore, water around a ship",
  fire: "A fire: a campfire, a hearth, a fire pit",
  tavern: "An inn's common room: voices, mugs",
  forge: "A smithy: a forge, an anvil",
  market: "A market: a crowd, stalls",
  wind: "Wind on a clifftop",
  forest: "A wood by day: birds, leaves",
  night: "A wood at night: crickets, owls",
  cave: "Under the ground: dripping water, echoes",
  ship: "A ship: timbers, rigging, a deck",
};

/** Each kind's name, as the Sounds tab and a publish's warnings give it. */
export const SOUND_NAMES = { stream: "Running Water", waterfall: "Waterfall", sea: "Sea", fire: "Fire", tavern: "Common Room", forge: "Forge", market: "Market", wind: "Wind", forest: "Wood by Day", night: "Wood by Night", cave: "Drips", ship: "Ship" };

/**
 * Words in a file's name that say what it's of (a file can fit more than one kind). Matched whole, against the name
 * split into words at anything that isn't a letter or a digit, and for words of two or more, against the words in turn.
 */
export const SOUND_WORDS = {
  stream: ["stream", "streams", "river", "rivers", "brook", "brooks", "creek", "creeks", "babbling", "rapids", "running water", "flowing water"],
  waterfall: ["waterfall", "waterfalls", "falls", "cascade", "cascades"],
  sea: ["sea", "ocean", "waves", "surf", "shore", "beach", "harbor", "harbour", "coast", "seagulls", "gulls"], // (read in British spelling too)
  fire: ["fire", "campfire", "bonfire", "hearth", "fireplace", "crackling", "embers"],
  tavern: ["tavern", "inn", "pub", "common room", "alehouse", "taproom"],
  forge: ["forge", "smithy", "smith", "blacksmith", "anvil"],
  market: ["market", "bazaar", "marketplace", "crowd", "crowds", "bustling"],
  wind: ["wind", "windy", "gust", "gusts", "breeze", "howling"],
  forest: ["forest", "woods", "woodland", "bird", "birds", "birdsong", "jungle"],
  night: ["night", "cricket", "crickets", "owl", "owls", "nighttime", "insects"],
  cave: ["cave", "caves", "cavern", "caverns", "drip", "drips", "dripping", "underground", "dungeon", "mine"],
  ship: ["ship", "boat", "rigging", "sails", "galleon", "deck"],
};
/** A kind a file's name says that takes the place of another it also says: a tavern's crowd, a forest at night. */
export const SOUND_OVER = { tavern: ["market"], night: ["forest"] };
/**
 * Words in a file's name that say it isn't a place's sound, whatever else it says: music, a battle's or a spell's
 * effects, one blow or one thing (a door, a cart, chimes), a voice line.
 */
export const NOT_SOUND_WORDS = ["music", "theme", "battle", "combat", "spell", "spells", "sfx", "impact", "hit", "hits", "damage", "chime", "chimes", "door", "doors", "cart", "synth", "npc", "stinger", "jingle"];

/** Audio files the module reads from a folder. */
export const AUDIO = /\.(ogg|oga|mp3|wav|webm|m4a|flac|opus)$/i;

/**
 * Each sound's reach in squares, how loud (0 to 1), and spacing where a kind repeats: a stream every 14 squares along
 * it, a cave's drips every 15 squares over its floor (at most 6); a fire within 3 squares of another is one sound.
 */
export const SOUND = {
  stream: { radius: 7, volume: 0.5, every: 14 },
  waterfall: { radius: 10, volume: 0.7 },
  sea: { volume: 0.5 },
  fire: { radius: 3, volume: 0.4, merge: 3 },
  tavern: { volume: 0.5 },
  forge: { radius: 5, volume: 0.5 },
  market: { radius: 9, volume: 0.5 },
  wind: { radius: 10, volume: 0.35 },
  forest: { volume: 0.3 },
  night: { volume: 0.3 },
  cave: { radius: 8, volume: 0.35, every: 15, most: 6 },
  ship: { radius: 12, volume: 0.4 },
};
/**
 * A wood's sound needs this many trees a square over the map (a forest's ground has about 0.08, open ground with
 * some trees under 0.035); day and night swap at this darkness.
 */
export const WOOD_TREES = 0.04, NIGHT_AT = 0.55;
const FIRES = new Set(["campfire", "firepit", "hearth", "hearth.large", "brazier", "fire", "bonfire"]);

const r2 = (v) => Math.round(v * 100) / 100;
const middle = (poly) => [poly.reduce((t, p) => t + p[0], 0) / poly.length, poly.reduce((t, p) => t + p[1], 0) / poly.length];
const halfSpan = (poly) => { const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]); return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2; };

/**
 * At most `most` of the points, spread: the one nearest `from` first, then each the point farthest from those already
 * taken. In the order taken.
 */
function spread(points, most, from) {
  if (points.length <= most) return points;
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const out = [points.reduce((a, b) => (d2(b, from) < d2(a, from) ? b : a))];
  while (out.length < most) out.push(points.reduce((a, b) => (Math.min(...out.map((o) => d2(o, b))) > Math.min(...out.map((o) => d2(o, a))) ? b : a)));
  return out;
}

/** Points every `every` squares along a path, on the map (W by H), the first half a step in. */
function along(path, every, W, H) {
  const out = [];
  let carry = every / 2;
  for (let k = 1; k < path.length; k++) {
    const [ax, ay] = path[k - 1], [bx, by] = path[k], L = Math.hypot(bx - ax, by - ay);
    let t = carry;
    while (t <= L) { const p = [ax + ((bx - ax) * t) / L, ay + ((by - ay) * t) / L]; if (p[0] >= 0 && p[1] >= 0 && p[0] <= W && p[1] <= H) out.push(p); t += every; }
    carry = t - L;
  }
  return out;
}

/**
 * A battle map's ambient sounds: [{ id, kind, at, radius, volume, floor, walls, darkness }], at (squares) where it's
 * heard from, radius in squares, floor its level (0 the ground, below 0 a dungeon's or cave's deeper level), walls
 * whether walls muffle it, echo whether it's under the ground, darkness { min, max } when it plays only by day or by
 * night. None on a map with no battle layout. opts: { state } (the map's state: a ruined or burned one has no inn's
 * voices and no market).
 */
export function soundsOf(layout, { state = null } = {}) {
  const out = [], items = layout?.items ?? [], [W, H] = layout?.size?.squares ?? [0, 0];
  if (layout?.kind !== "battle" || !W) return out;
  const under = items.some((i) => i.kind === "rock"), wrecked = state === "ruined" || state === "burned";
  const add = (kind, at, extra = {}) => out.push({ id: `${kind}-${out.filter((s) => s.kind === kind).length + 1}`, kind, at: at.map(r2), radius: r2(extra.radius ?? SOUND[kind].radius ?? 8), volume: SOUND[kind].volume, floor: extra.floor ?? 0, walls: true, echo: under || (extra.floor ?? 0) < 0, ...(extra.darkness ? { darkness: extra.darkness } : {}) });
  // (water: a waterfall where a stream falls over a cliff; running water along streams and rivers, but near a fall)
  const falls = items.filter((i) => i.kind === "edge" && i.fall && Array.isArray(i.path)).map((i) => i.path[Math.floor(i.path.length / 2)]);
  for (const f of falls) add("waterfall", f);
  for (const w of items.filter((i) => i.kind === "water" && (i.class === "stream" || i.class === "river") && Array.isArray(i.path))) {
    for (const p of along(w.path, SOUND.stream.every, W, H)) if (!falls.some((f) => Math.hypot(f[0] - p[0], f[1] - p[1]) < SOUND.waterfall.radius * 0.8)) add("stream", p, { floor: w.floor ?? 0 });
  }
  // (the sea: one sound over the part of it on the map, reaching across it)
  const sea = items.find((i) => i.kind === "water" && (i.class === "sea" || i.class === "ocean") && Array.isArray(i.poly));
  if (sea) {
    const on = [];
    for (let x = 1; x < W; x += 2) for (let y = 1; y < H; y += 2) if (pointInPolygon([x, y], sea.poly)) on.push([x, y]);
    if (on.length) { const c = middle(on); add("sea", c, { radius: Math.max(8, Math.max(...on.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) * 0.8) }); }
  }
  // (a ship: one sound on its deck)
  const ship = items.find((i) => i.kind === "building" && i.shipKind && Number.isFinite(i.cx));
  if (ship) add("ship", [ship.cx, ship.cy]);
  // (fires: each campfire, hearth or fire pit that's lit, those close together as one; a smithy's forge its own)
  const fires = [], lit = (i) => i.kind === "light" && Array.isArray(i.at) && !i.cold;
  for (const l of items.filter((i) => lit(i) && FIRES.has(i.class))) {
    const fl = l.floor ?? 0;
    if (fires.some((f) => f.floor === fl && Math.hypot(f.at[0] - l.at[0], f.at[1] - l.at[1]) < SOUND.fire.merge)) continue;
    fires.push({ at: l.at, floor: fl });
    add("fire", l.at, { floor: fl, radius: l.class === "hearth.large" ? 3.5 : SOUND.fire.radius });
  }
  for (const l of items.filter((i) => lit(i) && i.class === "forge")) add("forge", l.at, { floor: l.floor ?? 0 });
  // (an inn's common room: its voices, as far as its walls; none in a ruin)
  for (const it of items.filter((i) => !wrecked && i.kind === "interior" && i.use === "inn" && !(i.floor > 0) && !(i.floor < 0))) {
    const room = (it.rooms ?? []).find((r) => r.kind === "common" && Array.isArray(r.poly));
    if (room) add("tavern", middle(room.poly), { radius: Math.max(3, halfSpan(room.poly) + 0.5) });
  }
  // (a market: where its stalls stand, three or more)
  const stalls = items.filter((i) => i.kind === "prop" && /^stall/.test(i.class ?? "") && Number.isFinite(i.x));
  if (stalls.length >= 3 && !wrecked) add("market", middle(stalls.map((s) => [s.x, s.y])));
  // (wind on the high ground at the longest cliff, above its middle)
  const cliffs = items.filter((i) => i.kind === "edge" && i.style === "cliff" && !i.fall && (i.drop ?? 0) >= 15 && Array.isArray(i.path) && i.path.length >= 2);
  if (cliffs.length && !under) {
    const len = (p) => p.reduce((t, q, k) => (k ? t + Math.hypot(q[0] - p[k - 1][0], q[1] - p[k - 1][1]) : 0), 0);
    // (the middle of its stretch on the map)
    const c = cliffs.reduce((a, b) => (len(b.path) > len(a.path) ? b : a)), on = c.path.map((q, i) => i).filter((i) => c.path[i][0] >= 1 && c.path[i][0] <= W - 1 && c.path[i][1] >= 1 && c.path[i][1] <= H - 1);
    const k = on.length ? on[Math.floor(on.length / 2)] : Math.floor(c.path.length / 2), a = c.path[Math.max(0, k - 1)], b = c.path[Math.min(c.path.length - 1, Math.max(k, 1))];
    // (an edge runs with its high side on its left: the clifftop is that way)
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], m = c.path[k];
    const at = [Math.max(0, Math.min(W, m[0] + n[0] * 3)), Math.max(0, Math.min(H, m[1] + n[1] * 3))];
    add("wind", at);
  }
  // (a wood: birds by day and crickets by night, over the whole map, Foundry swapping them as the scene's darkness
  // changes, so a map made by day and darkened later, or the other way, plays the right one; dusk is dark enough for
  // the night's)
  const trees = items.filter((i) => i.kind === "tree").length;
  if (trees >= WOOD_TREES * W * H && !under) {
    const c = [W / 2, H / 2], reach = Math.hypot(W, H) / 2;
    add("forest", c, { radius: reach, darkness: { min: 0, max: NIGHT_AT } });
    add("night", c, { radius: reach, darkness: { min: NIGHT_AT + 0.01, max: 1 } });
  }
  // (under the ground: drips here and there on each level's open floor, spread over it: the nearest open floor to each
  // point of a grid, within a few squares, then as many as are kept, each as far as can be from those already kept)
  for (const rock of items.filter((i) => i.kind === "rock" && Array.isArray(i.holes))) {
    const fl = rock.floor ?? 0, opens = (p) => rock.holes.filter((h) => pointInPolygon(p, h)).length % 2 === 1, spots = [];
    for (let y = SOUND.cave.every / 2; y < H; y += SOUND.cave.every) for (let x = SOUND.cave.every / 2; x < W; x += SOUND.cave.every) {
      let best = null;
      for (let d = 0; d <= 4 && !best; d += 1) for (const [dx, dy] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]]) if (!best && opens([x + dx, y + dy])) best = [x + dx, y + dy];
      if (best) spots.push(best);
    }
    for (const p of spread(spots, SOUND.cave.most, [W / 2, H / 2])) add("cave", p, { floor: fl });
  }
  return out;
}

/** A path decoded where it's URL-encoded (as a file browser gives it), as it is where it can't be. */
export function decodedPath(path) {
  const s = String(path ?? "");
  try { return decodeURIComponent(s); } catch { return s; }
}

/** A file name's words: decoded, lowercased, split at anything not a letter or digit and where letters meet digits. */
export function nameWords(path) {
  const base = decodedPath(String(path ?? "").split("?")[0]).split("/").pop().replace(/\.[^.]+$/, "");
  return base.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([a-zA-Z])(\d)/g, "$1 $2").replace(/(\d)([a-zA-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * The kinds a file's name says it's of (SOUND_WORDS), in SOUND_KINDS' order; none when it says it isn't one. A
 * tavern's crowd isn't a market's, and a wood at night isn't the wood by day (SOUND_OVER).
 */
export function kindsOfFile(path) {
  const words = nameWords(path), text = ` ${words.join(" ")} `;
  if (words.some((w) => NOT_SOUND_WORDS.includes(w))) return [];
  const kinds = Object.keys(SOUND_KINDS).filter((k) => SOUND_WORDS[k].some((w) => (w.includes(" ") ? text.includes(` ${w} `) : words.includes(w))));
  return kinds.filter((k) => !kinds.some((o) => SOUND_OVER[o]?.includes(k)));
}

/**
 * The files for each kind: { kind: [paths] }, a kind the GM set by hand (hand: { kind: [paths] }) taking those alone
 * (none, [], when the GM turned it off), else the folders' files whose names say they're of it, sorted.
 */
export function soundFiles(files, hand = {}) {
  const out = Object.fromEntries(Object.keys(SOUND_KINDS).map((k) => [k, []]));
  for (const f of [...files].filter((p) => AUDIO.test(decodedPath(String(p).split("?")[0]))).sort()) for (const k of kindsOfFile(f)) out[k].push(f);
  for (const [k, list] of Object.entries(hand ?? {})) if (k in out && Array.isArray(list)) out[k] = list.filter((p) => typeof p === "string" && p);
  return out;
}

/** The kinds the GM turned off (hand: { kind: [] }). */
export const soundsOff = (hand = {}) => Object.keys(SOUND_KINDS).filter((k) => Array.isArray(hand?.[k]) && !hand[k].length);

/** Which file a placed sound plays: one of its kind's, by its id and the map's seed, the same every time; or null. */
export function fileFor(sound, files, seed = 1) {
  const list = files?.[sound.kind] ?? [];
  if (!list.length) return null;
  const h = [...`${seed}:${sound.id}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return list[h % list.length];
}
