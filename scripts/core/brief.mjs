/**
 * A battle map's brief: what Quick Start's Battle map tab asks and the Describe box reads from words. A brief in, an
 * ordinary battle plan out (roads, water, heights, woods, buildings, props), so everything after it works on it as on
 * any plan. Every choice left out has a default, and the same brief and seed always give the same plan. Pure; battle
 * squares (5 ft).
 *
 * The sites:
 *   - wilderness: the ground and its features, scattered as thickly as asked;
 *   - roadside: a road with one building (an inn, a farmstead, a shrine, a smithy or a watchtower) set back from it;
 *   - street: a hamlet's, village's, town's or city's street at battle size, the district building the rest;
 *   - camp: tents around a fire (a campsite), inside a ring of wagons (a caravan), or in rows (soldiers);
 *   - castle: a curtain wall with towers and a gatehouse, a keep and buildings around its yard (layout/castle.mjs
 *     builds their floors and the wall walk); a fort, a castle or a great castle by size.
 */
import { titleCase } from "./titles.mjs";
import { rng, hash128 } from "./rng.mjs";
import { placeBetween, softRound, waysFrom } from "./squares.mjs";
import { PLAN_VERSION, normalize } from "./plan.mjs";
import { CHARACTERS } from "./character.mjs";
import { turnOf, turnPlan, turner } from "./turn.mjs";
import { edgeSpan } from "./layout/terrain.mjs";
import { layWall } from "./layout/walls.mjs";
import { STATES, STATE_NAMES, STATE_SITES } from "./layout/states.mjs";
import { shapeToPolygon, pointInPolygon, distanceToPath, segmentNearPath } from "./geom.mjs";
import { THEMES, THEME_LABELS } from "./layout/dungeon.mjs";
import { TOWER_USES, TOWER_BY_USE } from "./layout/tower.mjs";
import { SHIP_KINDS } from "./layout/ship.mjs";

/** The choices, the first of each the default. features and scatter levels as below. */
export const BRIEF = {
  site: ["wilderness", "roadside", "street", "camp", "castle", "cave", "dungeon", "tower", "ship", "mine", "grove", "cliffs", "arena"],
  size: ["medium", "small", "large", "huge"],
  season: ["summer", "spring", "autumn", "winter"],
  time: ["day", "dawn", "dusk", "night", "dark"],
  weather: ["season", "none", "rain", "overcast", "fog", "snow"],
  state: STATES,
  ground: ["forest", "clearing", "open", "hills"],
  features: ["road", "sunken", "stream", "pond", "cliff", "sheer", "rise", "hollow"],
  trees: ["open", "none", "sparse", "thick", "dense"],
  litter: ["some", "none", "few", "lots"],
  rocks: ["few", "none", "some", "lots"],
  brush: ["some", "none", "few", "lots"],
  use: ["inn", "farmstead", "shrine", "smithy", "watchtower", "manor"],
  buildingSize: ["medium", "small", "large"],
  place: ["village", "hamlet", "town", "city"],
  quarter: CHARACTERS,
  neighbors: ["roofs", "inside"],
  castleSite: ["seed", "level", "rise", "crag"],
  camp: ["campsite", "caravan", "soldiers"],
  towers: ["open", "roofed"],
  moat: ["none", "moat"],
  openness: ["medium", "tight", "open"],
  light: ["seed", "none", "fungus", "crystals"],
  corridors: ["narrow", "wide"],
  doors: ["some", "none", "all"],
  mapSize: ["fit", "small", "medium", "large", "huge"],
  levels: ["size", "1", "2", "3", "4", "5"],
  layout: ["graph", "maze", "rooms"],
  theme: ["seed", ...THEMES],
  secrets: ["some", "none", "many"],
  traps: ["few", "none", "some", "many"],
  setPieces: ["none", "one", "two"],
  hazard: ["none", "one"],
  towerUse: ["seed", "watch", "wizard", "lighthouse", "bell", "prison"],
  towerFloors: ["use", "3", "4", "5", "6", "7", "8"],
  towerShape: ["seed", "round", "square", "many"],
  towerRuin: ["seed", "yes", "no"],
  towerBalcony: ["seed", "yes", "no"],
  towerOutside: ["seed", "yes", "no"],
  shipKind: ["seed", "cog", "warship", "galley"],
  shipSetting: ["seed", "docked", "sea"],
  // (a cliff's dwellings: how many ledges, one above another, two or three by the seed)
  tiers: ["seed", "1", "2", "3"],
  // (what's under the map: a town's or city's street's sewer, the subject building's crypt under a temple or cellar and
  // attic in a manor, or both)
  below: ["none", "sewers", "building", "both"],
  story: ["one", "none", "two"],
  // (a way down into a place under the map: a cave's mouth or a mine's adit at a cliff's foot, a stair down)
  entrance: ["none", "cave", "adit", "stair"],
  // (the side a map made behind a way through opens on, from the map it leads from: not a Quick Start choice)
  face: ["n", "e", "s", "w"],
};
/** The sites a way down can be cut into. */
export const ENTRANCE_SITES = ["wilderness", "roadside", "camp"];

/** How each choice reads in the dialog (and on the Describe box's chips). */
export const BRIEF_LABELS = {
  site: { wilderness: "Wilderness", roadside: "Roadside building", street: "Village or town street", camp: "Camp", castle: "Castle", cave: "Cave", dungeon: "Dungeon", tower: "Tower", ship: "Ship", mine: "Mine", grove: "Tree village", cliffs: "Cliff dwellings", arena: "Arena" },
  shipKind: { seed: "By the seed", cog: "Merchant cog", warship: "Warship", galley: "Galley" },
  shipSetting: { seed: "By the seed", docked: "Docked at a quay", sea: "At sea" },
  tiers: { seed: "By the seed", 1: "One", 2: "Two", 3: "Three" },
  below: { none: "None", sewers: "Sewers", building: "Crypt, or cellar and attic", both: "Sewers and the building's" },
  towerUse: { seed: "By the seed", watch: "Watchtower", wizard: "Wizard's tower", lighthouse: "Lighthouse", bell: "Bell tower", prison: "Prison tower" },
  towerFloors: { use: "By its use", 3: "Three", 4: "Four", 5: "Five", 6: "Six", 7: "Seven", 8: "Eight" },
  openness: { tight: "Tight passages", medium: "Passages and chambers", open: "Wide caverns" },
  light: { seed: "By the seed", none: "None", fungus: "Glowing fungus", crystals: "Glowing crystals" },
  corridors: { narrow: "One square", wide: "Two squares" },
  doors: { some: "Some", none: "None", all: "Every one" },
  size: { small: "Small (30 by 24)", medium: "Medium (45 by 34)", large: "Large (60 by 45)", huge: "Huge (80 by 60)" },
  // (a dungeon's size names the dungeon, its map sized to hold it unless its Map Size is set)
  mineSize: { small: "Small mine (4 to 6 workings)", medium: "Mine (8 to 12 workings)", large: "Great mine (15 to 25 workings, in wings)", huge: "Deep mine (levels of wings)" },
  dungeonSize: { small: "Lair (4 to 6 rooms)", medium: "Complex (8 to 12 rooms)", large: "Sprawling (15 to 25 rooms, in wings)", huge: "Megadungeon (levels of wings)" },
  mapSize: { fit: "To fit it", small: "Small (30 by 24)", medium: "Medium (45 by 34)", large: "Large (60 by 45)", huge: "Huge (80 by 60)" },
  levels: { size: "By its size", 1: "One", 2: "Two", 3: "Three", 4: "Four", 5: "Five" },
  layout: { graph: "Graph (from what it's for)", maze: "Maze", rooms: "Rooms (split from the ground)" },
  theme: { seed: "By seed", ...THEME_LABELS },
  secrets: { some: "Some", none: "None", many: "Many" },
  traps: { few: "Few", none: "None", some: "Some", many: "Many" },
  setPieces: { none: "None", one: "One", two: "Two" },
  hazard: { none: "None", one: "One" },
  season: { spring: "Spring", summer: "Summer", autumn: "Autumn", winter: "Winter" },
  time: { day: "Day", dawn: "Dawn", dusk: "Dusk", night: "Night (moonlit)", dark: "Dark night" },
  weather: { season: "Season's own", none: "None", rain: "Rain", overcast: "Overcast", fog: "Fog", snow: "Snow" },
  state: STATE_NAMES,
  ground: { forest: "Forest", clearing: "Clearing", open: "Open", hills: "Hills" },
  features: { road: "Road", sunken: "Sunken road", stream: "Stream", pond: "Pond", cliff: "Cliff", sheer: "Sheer cliff", rise: "Rise", hollow: "Hollow" },
  trees: { none: "None", sparse: "Sparse", open: "Open", thick: "Thick", dense: "Dense" },
  litter: { none: "None", few: "A few", some: "Some", lots: "Lots" },
  rocks: { none: "None", few: "A few", some: "Some", lots: "Lots" },
  brush: { none: "None", few: "A few", some: "Some", lots: "Lots" },
  use: { inn: "Inn", farmstead: "Farmstead", shrine: "Shrine", smithy: "Smithy", watchtower: "Watchtower", manor: "Manor house" },
  buildingSize: { small: "Small", medium: "Medium", large: "Large" },
  place: { hamlet: "Hamlet", village: "Village", town: "Town", city: "City quarter" },
  neighbors: { roofs: "Roofs only", inside: "Full interiors" },
  castleSite: { seed: "By seed", level: "Level ground", rise: "On a rise, ditched", crag: "On a crag" },
  quarter: { homes: "Homes", market: "Market", merchants: "Merchants", crafts: "Crafts", docks: "Docks", nobles: "Nobles", temple: "Temple", poor: "Poor quarter", garrison: "Garrison" },
  camp: { campsite: "Campsite", caravan: "Caravan", soldiers: "Soldiers" },
  towers: { open: "Open, with battlements", roofed: "Roofed" },
  moat: { none: "None", moat: "A moat (map 12 squares larger each way)" },
  // (a castle's size names the castle, its map sized to hold it)
  // (a ship's size is the water around it: its map is the ship's length and beam and that much more)
  shipSize: { small: "Small (a little water around the ship)", medium: "Medium (water around the ship)", large: "Large (open water around the ship)" },
  castleSize: { small: "Fort (40 by 38)", medium: "Castle (48 by 46)", large: "Great castle (58 by 54)" },
  story: { none: "None", one: "One", two: "Two" },
  entrance: { none: "None", cave: "Cave mouth", adit: "Mine adit", stair: "Stair down" },
};

/**
 * The features a site never has room for (its castle's walls, a street's houses fill the map), offered grayed out for
 * it, with why.
 */
export const SITE_LACKS = {
  castle: { pond: "A castle's walls and yard leave no room for a pond", cliff: "A castle's walls and yard leave no room for a cliff", sheer: "A castle's walls and yard leave no room for a cliff", sunken: "A castle's gate road runs at the ground's level" },
  street: { rise: "A street's houses leave no room for a rise", hollow: "A street's houses leave no room for a hollow", sunken: "A street's houses front it at the ground's level" },
  roadside: { sunken: "Its building fronts the road at the ground's level" },
  tower: { sunken: "Its path meets the road at the ground's level" },
  ship: Object.fromEntries(["road", "sunken", "stream", "pond", "cliff", "sheer", "rise", "hollow"].map((k) => [k, "A ship's map is its decks and the water around it"])),
  cave: Object.fromEntries(["road", "sunken", "stream", "pond", "cliff", "sheer", "rise", "hollow"].map((f) => [f, "Underground, in solid rock"])),
  dungeon: Object.fromEntries(["road", "sunken", "stream", "pond", "cliff", "sheer", "rise", "hollow"].map((f) => [f, "Underground, in solid rock"])),
  mine: Object.fromEntries(["road", "sunken", "stream", "pond", "cliff", "sheer", "rise", "hollow"].map((f) => [f, "Underground, in solid rock"])),
  grove: { cliff: "A tree village stands in a forest, its great trees on level ground", sheer: "A tree village stands in a forest, its great trees on level ground", sunken: "Its paths meet the road at the ground's level" },
  cliffs: { cliff: "Its own cliff holds the dwellings", sheer: "Its own cliff holds the dwellings", sunken: "Its canyon floor is level" },
  arena: Object.fromEntries(["road", "sunken", "stream", "pond", "cliff", "sheer", "rise", "hollow"].map((k) => [k, "An arena and its square fill its map"])),
};
/** How far in from a set map's west and east edges its road's crossings stay, in squares. */
const ALONG_EDGE = 12;
/** A sunken road's depth, in feet. */
const SUNKEN_FT = 10;
/** The room a sunken road's cut faces take beside it, in squares, past the road's own edge (a site keeps off them). */
const SUNKEN_ROOM = 2;
/** A battle map's roads across, in feet: wide enough to fight on. */
export const ROAD_FT = { track: 15, highway: 25 };
/**
 * A Quick Start cave: chambers joined by tunnels (layout/cave.mjs), its glow as asked or by the seed (none, fungus,
 * crystals about evenly), its water by the seed (pools mostly, a stream now and then, both, or none).
 */
const caveOf = (u, seed) => {
  // (both drawn every time, so choosing the light leaves the water as the seed made it)
  const r = rng(seed, "brief", "cave"), byLight = r.pick(["none", "fungus", "crystals"]), water = r.pick(["pool", "pool", "stream", "both", "none"]);
  const light = u.light && u.light !== "seed" ? u.light : byLight;
  return { openness: u.openness, design: "chambers", light, water };
};

/**
 * What a brief's plan id is worked out from: the brief, less a dungeon's map size and levels at their defaults, so a
 * brief made before they were choices keeps its plan's id (and its plan file).
 */
const idOf = (b) => {
  const { mapSize, levels, layout, theme, secrets, traps, setPieces, light, ...u } = b.underground ?? {};
  const set = { light: b.site === "cave" && light !== "seed" && light, mapSize: mapSize !== "fit" && mapSize, levels: levels !== "size" && levels, layout: layout !== "graph" && layout, theme: theme !== "seed" && theme, secrets: secrets !== "some" && secrets, traps: traps !== "few" && traps, setPieces: setPieces !== "none" && setPieces };
  if (b.site !== "dungeon") delete set.setPieces;
  // (a mine's galleries are always wide, its layout always from its graph, its theme always a mine's)
  if (b.site === "mine") { delete set.layout; delete set.theme; delete u.corridors; }
  const { hazard, tower, ship, dwellings, ...rest } = b;
  return { ...(b.site === "tower" ? { tower } : {}), ...(b.site === "ship" ? { ship } : {}), ...(b.site === "cliffs" ? { dwellings } : {}), ...rest, ...(hazard && hazard !== "none" && b.site === "wilderness" ? { hazard } : {}), underground: { ...u, ...Object.fromEntries(Object.entries(set).filter(([, v]) => v)) } };
};

/** The map in squares, by size. */
export const BRIEF_SIZES = { small: [30, 24], medium: [45, 34], large: [60, 45], huge: [80, 60] };
/** A dungeon's map by its size, when its Map Size is to fit: a lair's small, a complex's medium, wings' huge. */
export const DUNGEON_MAPS = { small: "small", medium: "medium", large: "huge", huge: "huge" };
/** A dungeon's size in its plan (an area's scale) by the brief's Size. */
export const DUNGEON_SCALES = { small: "lair", medium: "complex", large: "sprawling", huge: "mega" };

/**
 * A castle site by size, in squares: its map; its curtain wall's middle line (across, down) and where its top left
 * corner stands; its keep; the towers' spacing along the wall in feet (a fort none between its corners, a castle one
 * on each wall, a great castle two); and the buildings around its yard, in order (each [use, length, depth, roof]).
 */
export const CASTLES = {
  small: { map: [40, 38], wall: [26, 22], at: [7, 6], keep: [7, 6], spacing: 1000, yard: [["barracks", 8, 4, "slate"], ["stable", 7, 4, "thatch"], ["store", 5, 4, "slate"]] },
  medium: { map: [48, 46], wall: [34, 30], at: [7, 6], keep: [13, 8], spacing: 100, yard: [["barracks", 10, 5, "slate"], ["stable", 9, 5, "thatch"], ["chapel", 7, 5, "slate"], ["smithy", 6, 5, "slate"], ["store", 6, 4, "slate"]] },
  large: { map: [58, 54], wall: [44, 38], at: [7, 6], keep: [17, 10], spacing: 80, yard: [["barracks", 12, 5, "slate"], ["stable", 10, 5, "thatch"], ["chapel", 8, 5, "slate"], ["smithy", 6, 5, "slate"], ["store", 8, 5, "slate"], ["armory", 6, 5, "slate"], ["barracks", 9, 5, "slate"]] },
};

/**
 * A castle's site, picked by the seed by weight unless asked: how high a rise and a crag stand (feet), how far
 * their edges run out past the curtain (squares; a rise's past its dry ditch, which lies beyond the towers), the squares
 * each one's map is wider on every side, how far each one's corners are cut back on the slant, the spacing of its
 * outline's points, the rise's dry ditch (feet), and the half width of the ramp up a crag to its gate (squares).
 */
export const CASTLE_SITE = { weights: [["level", 0.4], ["rise", 0.35], ["crag", 0.25]], rise: 10, crag: 20, riseOut: 10.5, riseRoom: 8, riseCut: 2.5, cragOut: 8, cragRoom: 7, cragCut: 5, step: 2, ditch: 10, ramp: 2.5 };

/**
 * A castle's yard ranges: how far in from the curtain's middle line they stand (past its inner face) and how far they
 * keep off its towers and gatehouse, in squares; the farthest in one stands, just inside the line of the towers, where no
 * stretch of wall has room for it; the least share of its length a range is shortened to; the bay of wall kept clear for
 * a flight of wall stairs and how many are kept; how far the keep keeps off a tower (a way past the tower's door) and
 * the least room it leaves between its foot and the south wall when it moves off one (keepRoom).
 */
export const CASTLE_YARD = { inner: 1.25, free: 4.4, offTower: 0.6, shortest: 0.6, bay: 7, flights: 2, keepOff: 1.5, keepRoom: 8 };
/** A castle's shape: its depth from the gate's wall to the keep's drawn in to this share (its gate's wall kept whole, for
 * the wall stairs either side of the gatehouse), the gate this share of the wall's length off the middle of the south
 * wall (kept gateRoom squares from either corner, so a flight of wall stairs still fits between the gatehouse and the
 * nearer corner tower), the keep (at the back of the yard) off the middle by this share of the room either side when it
 * isn't in a corner, and how far below the keep the gate's road turns across to its door. */
export const CASTLE_SHAPE = { squeeze: [0.8, 0.92], gate: [0.04, 0.1], gateRoom: 16.5, keepOff: [0.35, 1], turn: 2.5 };

/** A castle moat's width in feet, and the squares added around the map for it on every side. */
const MOAT_FT = 15, MOAT_ROOM = 6;
/** A castle's map size and where its wall's corner stands: wider all around by MOAT_ROOM with a moat. */
/** A castle's site as asked, or by the seed (its own stream) by CASTLE_SITE's weights; a moat's water keeps it level. */
export function castleSiteOf(b) {
  const asked = b.castle?.site ?? "seed";
  if (asked !== "seed") return asked;
  if (b.castle?.moat === "moat") return "level";
  const W8 = CASTLE_SITE.weights, total = W8.reduce((a, x) => a + x[1], 0);
  let u = rng(b.seed ?? 1, "brief", "castle-site").next() * total;
  for (const [k, w] of W8) { if (u < w) return k; u -= w; }
  return W8.at(-1)[0];
}
const castleFrame = (b) => { const C = CASTLES[b.size], site = castleSiteOf(b), m = b.castle?.moat === "moat" && site === "level" ? MOAT_ROOM : { crag: CASTLE_SITE.cragRoom, rise: CASTLE_SITE.riseRoom }[site] ?? 0; return { map: [C.map[0] + 2 * m, C.map[1] + 2 * m], at: [C.at[0] + m, C.at[1] + m] }; };

/** Each site's own defaults where the brief leaves a choice out (a camp in a clearing, a roadside by its road). */
const SITE_DEFAULTS = {
  wilderness: { ground: "forest", trees: "thick" },
  roadside: { ground: "open", trees: "open", features: ["road"] },
  street: { ground: "open", trees: "sparse", litter: "none", rocks: "none", brush: "few" },
  camp: { ground: "clearing", trees: "thick" },
  castle: { ground: "open", trees: "sparse", litter: "few", rocks: "few", brush: "few" },
  cave: { ground: "open", trees: "none", litter: "none", rocks: "none", brush: "none", features: [] },
  dungeon: { ground: "open", trees: "none", litter: "none", rocks: "none", brush: "none", features: [] },
  mine: { ground: "open", trees: "none", litter: "none", rocks: "none", brush: "none", features: [] },
  tower: { ground: "open", trees: "sparse", features: ["road"] },
  ship: { ground: "open", trees: "none", litter: "none", rocks: "none", brush: "none", features: [] },
  grove: { ground: "forest", trees: "thick", litter: "some", rocks: "few", brush: "some", features: [] },
  cliffs: { ground: "open", trees: "sparse", litter: "few", rocks: "some", brush: "few", features: ["stream"] },
  arena: { ground: "open", trees: "sparse", litter: "few", rocks: "few", brush: "few", features: [] },
};

/** Scattered props per 100 square squares, by level: stumps and logs, rocks and boulders, bushes and ferns. */
export const SCATTER = { litter: { none: 0, few: 0.3, some: 0.6, lots: 1.6 }, rocks: { none: 0, few: 0.3, some: 0.9, lots: 2 }, brush: { none: 0, few: 0.8, some: 2, lots: 4 } };
/** A level's woods (a wood's density); none means no woods. */
const WOOD = { none: null, sparse: "sparse", open: "open", thick: "thick", dense: "dense" };

/** A building by use and size: its footprint in squares (length along the road, depth), the plan's use, its outbuildings. */
const BUILDINGS = {
  inn: { dims: { small: [10, 7], medium: [14, 8], large: [18, 10] }, use: "inn", roof: "thatch", out: [{ use: "stable", dims: [7, 6] }] },
  farmstead: { dims: { small: [8, 6], medium: [10, 7], large: [12, 8] }, use: "house", roof: "thatch", out: [{ use: "stable", dims: [9, 6], name: "Barn" }, { use: "shed", dims: [4, 3] }] },
  shrine: { dims: { small: [5, 6], medium: [6, 8], large: [8, 11] }, use: "shrine", roof: "slate", out: [] },
  smithy: { dims: { small: [6, 5], medium: [8, 6], large: [10, 7] }, use: "smithy", roof: "slate", out: [{ use: "shed", dims: [4, 3] }] },
  watchtower: { dims: { small: [6, 6], medium: [7, 7], large: [8, 8] }, use: "watch", roof: "slate", tower: true, out: [{ use: "shed", dims: [4, 3] }] },
  manor: { dims: { small: [11, 8], medium: [13, 9], large: [16, 10] }, use: "mansion", roof: "slate", out: [{ use: "stable", dims: [7, 5], name: "Coach House" }] },
};

/** How many tents each kind of camp gets when the brief doesn't say; the most it takes. */
const TENTS = { campsite: 3, caravan: 4, soldiers: 8, most: 16 };

const oneOf = (list, v, fallback) => (list.includes(v) ? v : fallback ?? list[0]);
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const r2 = (v) => Math.round(v * 100) / 100;
const pt = (p) => [r2(p[0]), r2(p[1])];

/**
 * A brief with every choice filled in: those it gives (unknown values dropped), else its site's defaults, else the
 * first of each list. building: { use, size, rooms, name, floors (above the ground floor, null by its use), cellar (null
 * by its use), upstairs and cellarRooms (rooms in words) }; street: { place, quarter }; camp: { kind, tents }.
 */
export function normalizeBrief(input = {}) {
  const b = input ?? {};
  const site = oneOf(BRIEF.site, b.site);
  const d = SITE_DEFAULTS[site];
  const seed = Number.isFinite(Number(b.seed)) && Number(b.seed) >= 1 ? Math.floor(Number(b.seed)) : 1;
  // (a sheer cliff is a cliff: asking for it alone asks for the cliff)
  const asked = Array.isArray(b.features) ? b.features : d.features ?? [];
  // (a cave's mouth or a mine's adit is cut into a cliff's foot: asking for one asks for the cliff)
  const entrance = ENTRANCE_SITES.includes(site) ? oneOf(BRIEF.entrance, b.entrance) : "none";
  // (one map of a set along a road has its road, never sunken)
  const along = ENTRANCE_SITES.includes(site) && b.along && typeof b.along === "object";
  const features = BRIEF.features.filter((f) => (asked.includes(f) || (f === "cliff" && (asked.includes("sheer") || entrance === "cave" || entrance === "adit")) || (f === "road" && along)) && !(f === "sunken" && along));
  const bl = b.building ?? {};
  return {
    site,
    size: oneOf(BRIEF.size, b.size),
    season: oneOf(BRIEF.season, b.season),
    time: oneOf(BRIEF.time, b.time),
    weather: oneOf(BRIEF.weather, b.weather),
    ground: oneOf(BRIEF.ground, b.ground, d.ground),
    features,
    trees: oneOf(BRIEF.trees, b.trees, d.trees),
    litter: oneOf(BRIEF.litter, b.litter, d.litter),
    rocks: oneOf(BRIEF.rocks, b.rocks, d.rocks),
    brush: oneOf(BRIEF.brush, b.brush, d.brush),
    story: oneOf(BRIEF.story, b.story),
    hazard: oneOf(BRIEF.hazard, b.hazard),
    // (what's under the map: kept only when there's something, so a brief from before keeps its plan's id)
    ...(oneOf(BRIEF.below, b.below) !== "none" && (site === "street" || site === "roadside") ? { below: oneOf(BRIEF.below, b.below) } : {}),
    // (a way down and the side a map made behind one opens on: kept only when there's one, so a brief from
    // before keeps its plan's id)
    ...(entrance !== "none" ? { entrance } : {}),
    ...(BRIEF.face.includes(b.face) && (entrance !== "none" || site === "cave" || site === "mine") ? { face: b.face } : {}),
    // (one map of a set along a road: where its road meets its west and east edges and what class it is,
    // the map not turned; not a Quick Start choice)
    ...(along ? { along: { ends: Array.isArray(b.along.ends) && b.along.ends.length === 2 && b.along.ends.every(Number.isFinite) ? [...b.along.ends] : null, cls: b.along.cls === "highway" ? "highway" : "track" } } : {}),
    // (its state: kept only when it isn't intact, so a brief from before keeps its plan's id)
    ...(oneOf(BRIEF.state, b.state) !== "intact" && STATE_SITES[oneOf(BRIEF.state, b.state)]?.includes(site) ? { state: oneOf(BRIEF.state, b.state) } : {}),
    building: {
      use: oneOf(BRIEF.use, bl.use), size: oneOf(BRIEF.buildingSize, bl.size), rooms: typeof bl.rooms === "string" ? bl.rooms.trim() : "", name: typeof bl.name === "string" ? bl.name.trim() : "",
      // (its floors above and cellar, null for by its use; their rooms in words)
      floors: bl.floors === null || bl.floors === undefined || bl.floors === "" || !Number.isFinite(Number(bl.floors)) ? null : Math.max(0, Math.min(3, Math.round(Number(bl.floors)))),
      cellar: bl.cellar === true || bl.cellar === "yes" ? true : bl.cellar === false || bl.cellar === "no" ? false : null,
      upstairs: typeof bl.upstairs === "string" ? bl.upstairs.trim() : "", cellarRooms: typeof bl.cellarRooms === "string" ? bl.cellarRooms.trim() : "",
    },
    street: { place: oneOf(BRIEF.place, b.street?.place), quarter: oneOf(BRIEF.quarter, b.street?.quarter), neighbors: oneOf(BRIEF.neighbors, b.street?.neighbors) },
    camp: { kind: oneOf(BRIEF.camp, b.camp?.kind), tents: Number.isFinite(Number(b.camp?.tents)) && Number(b.camp.tents) > 0 ? Math.min(TENTS.most, Math.round(Number(b.camp.tents))) : null },
    castle: { towers: oneOf(BRIEF.towers, b.castle?.towers), moat: oneOf(BRIEF.moat, b.castle?.moat === true ? "moat" : b.castle?.moat), site: oneOf(BRIEF.castleSite, b.castle?.site) },
    // (a tower's: what it's for and how many floors, Quick Start's; its shape, a ruin, a balcony, an outside stair and a
    // bridge to a second tower as Describe asks, else by the seed, the bridge only when asked)
    ship: { kind: oneOf(BRIEF.shipKind, b.ship?.kind), setting: oneOf(BRIEF.shipSetting, b.ship?.setting) },
    dwellings: { tiers: oneOf(BRIEF.tiers, b.dwellings?.tiers == null ? undefined : String(b.dwellings.tiers)) },
    tower: { use: oneOf(BRIEF.towerUse, b.tower?.use), floors: oneOf(BRIEF.towerFloors, b.tower?.floors == null ? undefined : String(b.tower.floors)), shape: oneOf(BRIEF.towerShape, b.tower?.shape), ruin: oneOf(BRIEF.towerRuin, b.tower?.ruin), balcony: oneOf(BRIEF.towerBalcony, b.tower?.balcony), outside: oneOf(BRIEF.towerOutside, b.tower?.outside), bridge: b.tower?.bridge === true },
    underground: { openness: oneOf(BRIEF.openness, b.underground?.openness), light: oneOf(BRIEF.light, b.underground?.light), corridors: oneOf(BRIEF.corridors, b.underground?.corridors), doors: oneOf(BRIEF.doors, b.underground?.doors), mapSize: oneOf(BRIEF.mapSize, b.underground?.mapSize), levels: oneOf(BRIEF.levels, b.underground?.levels == null ? undefined : String(b.underground.levels)), layout: oneOf(BRIEF.layout, b.underground?.layout), theme: oneOf(BRIEF.theme, b.underground?.theme), secrets: oneOf(BRIEF.secrets, b.underground?.secrets), traps: oneOf(BRIEF.traps, b.underground?.traps), setPieces: oneOf(BRIEF.setPieces, b.underground?.setPieces) },
    name: typeof b.name === "string" ? b.name.trim() : "",
    seed,
  };
}

/**
 * A battle plan from a brief. Returns { plan, brief, notes } (brief: as used, every choice filled in, which the plan
 * keeps as `brief` so the window can show what it was made from; notes: what couldn't be made as asked).
 */
export function briefPlan(input = {}, opts = {}) {
  const flat = [];
  input = flatChoices(input ?? {}, flat);
  const b = normalizeBrief(input);
  // (a huge map is a dungeon's only: another site's is large, said below)
  const hugeOff = b.size === "huge" && b.site !== "dungeon" && b.site !== "mine";
  if (hugeOff) b.size = "large";
  const [W, H] = b.site === "ship" ? shipTraits(b).map : b.site === "castle" ? castleFrame(b).map : b.site === "dungeon" || b.site === "mine" ? BRIEF_SIZES[b.underground.mapSize === "fit" ? DUNGEON_MAPS[b.size] : b.underground.mapSize] : BRIEF_SIZES[b.size];
  // (each part from a stream of its own: adding or leaving out one, a stream say, moves only what was in its way)
  const base = rng(b.seed, "brief", b.site);
  let r = base;
  const features = [];
  const notes = []; // (what couldn't be made as asked, for the window to say)
  // (a seed or a choice the brief doesn't know, replaced: said, so a script doesn't get a default with no word)
  if (input.seed !== undefined && input.seed !== null && input.seed !== "" && Number(input.seed) !== b.seed) notes.push(`The seed ${JSON.stringify(input.seed)} isn't a whole number of 1 or more, so ${b.seed} was used.`);
  for (const k of ["site", "size", "season", "time", "weather", "ground", "trees", "litter", "rocks", "brush"]) {
    const v = input[k];
    if (v !== undefined && v !== null && v !== "" && v !== b[k] && !(k === "size" && hugeOff)) notes.push(`"${v}" isn't a ${k} the brief knows (${BRIEF[k].join(", ")}), so ${b[k]} was used.`);
  }
  if (input.state !== undefined && input.state !== null && input.state !== "" && input.state !== (b.state ?? "intact")) notes.push(STATES.includes(input.state) ? `${/^[aeiou]/.test(b.site) ? "An" : "A"} ${b.site} map can't be ${STATE_NAMES[input.state].toLowerCase()} (that's for ${STATE_SITES[input.state].join(", ")}), so it's intact.` : `"${input.state}" isn't a state the brief knows (${BRIEF.state.join(", ")}), so the map is intact.`);
  if (input.entrance !== undefined && input.entrance !== null && input.entrance !== "" && input.entrance !== "none" && input.entrance !== b.entrance) notes.push(BRIEF.entrance.includes(input.entrance) ? `A way down is cut into a wilderness, a roadside or a camp map, so this ${b.site} map has none.` : `"${input.entrance}" isn't a way down the brief knows (${BRIEF.entrance.join(", ")}), so there's none.`);
  notes.push(...flat, ...unknownKeys(input, b));
  if (hugeOff) notes.push(`A huge map is for a dungeon only, so this ${b.site} map is large.`);
  notes.push(...belowNotes(b, input));
  // A cave or dungeon: the whole map solid rock with its floor carved out (layout/underground.mjs), dark, torches at
  // its door or its mouth left to the GM
  // A mine: a dungeon laid from its graph as a mine, its galleries wide, an adit out to the daylight, a cart track along
  // its main way (layout/mine.mjs), its doors as a dungeon's
  if (b.site === "mine") {
    const u = b.underground;
    features.push({ id: "mine", type: "area", class: "dungeon", shape: { rect: [0, 0, W, H] }, corridors: "wide", doors: u.doors, design: "graph", theme: "mine", track: true, scale: DUNGEON_SCALES[b.size], ...(u.levels !== "size" ? { levels: Number(u.levels) } : {}), secrets: u.secrets, traps: u.traps, setPieces: "none", ...(b.face ? { mouth: b.face } : {}) });
    return finish(b, features, notes, W, H, null, opts);
  }
  if (b.site === "cave" || b.site === "dungeon") {
    const u = b.underground;
    features.push({ id: b.site, type: "area", class: b.site, shape: { rect: [0, 0, W, H] }, ...(b.site === "cave" ? { ...caveOf(u, b.seed), ...(b.face ? { mouth: b.face } : {}) } : { corridors: u.corridors, doors: u.doors, design: u.layout, scale: DUNGEON_SCALES[b.size], ...(u.levels !== "size" ? { levels: Number(u.levels) } : {}), ...(u.theme !== "seed" ? { theme: u.theme } : {}), secrets: u.secrets, traps: u.traps, setPieces: u.setPieces }) });
    return finish(b, features, notes, W, H, null, opts);
  }
  const taken = []; // (places kept clear of scatter, woods and each other: { at, r } circles, or { path, half } bands)
  const free = (p, pad = 0) => p[0] > 1 && p[1] > 1 && p[0] < W - 1 && p[1] < H - 1 && !taken.some((t) => (t.path ? nearPath(p, t.path) < t.half + pad : Math.hypot(p[0] - t.at[0], p[1] - t.at[1]) < t.r + pad));
  // (a feature a tree village, cliff dwellings or an arena never have room for left out, and said; other sites handle theirs
  // where they lay them)
  const lacks = (f) => (b.site === "grove" || b.site === "cliffs" || b.site === "arena") && !!SITE_LACKS[b.site]?.[f];
  const has = (f) => b.features.includes(f) && !lacks(f);
  for (const f of b.features.filter(lacks)) notes.push(`${SITE_LACKS[b.site][f]}, so ${BRIEF_LABELS.features[f].toLowerCase()} is left out.`);
  // (what's said of a feature left out for want of room: beside what, on which map, and whether a bigger one may have it)
  const SITE_WORD = { roadside: "the building", camp: "the camp", castle: "the castle", street: "the streets", tower: "the tower", ship: "the ship", grove: "the tree village", cliffs: "the cliff", arena: "the arena" };
  // (a castle's walls and a street's houses fill the map whatever its size: no bigger one is offered as having room)
  const biggest = b.size === "large" || b.site === "castle" || b.site === "street";
  const mapWord = b.site === "castle" ? `on a ${BRIEF_LABELS.castleSize[b.size].replace(/ \(.*$/, "").toLowerCase()}'s map` : `on a ${b.size} map`;
  const noRoom = (what) => notes.push(`There's no room for ${what}${SITE_WORD[b.site] ? ` clear of ${SITE_WORD[b.site]}` : " clear of the rest"} ${mapWord}, so it's left out${biggest ? "" : ": a bigger one may have room"}.`);

  r = base.fork("road");
  // 1. The road: across the map's long way, a little below its middle, wandering gently (a roadside's and a camp's by
  // it; a street's is the district's main street, below)
  let road = null;
  // (a camp's road low enough to leave room above it; under a cliff the camp squashes into the room between, as long
  // as its smallest ring still fits at half its width, else no cliff)
  let campTop = 0;
  if (b.site === "camp" && has("cliff")) {
    const d = campDims(b, W, H), least = d.kind === "soldiers" ? 2 * d.span : 2 * (d.span - d.R + RING_LEAST);
    // (a sunken road's cut faces take another two squares beside it)
    const cut = has("sunken") && !SITE_LACKS[b.site]?.sunken ? SUNKEN_ROOM : 0;
    campTop = Math.min(H * 0.2 + 4.5, (has("road") || cut ? H - 3 - 1.4 - 3.5 - cut : H - 2) - least);
    if (campTop < 8.5) campTop = 0;
  }
  // (a roadside's road low enough for its building behind it, and for a cliff above that when one's asked for)
  const roadsideY = () => { const dep = BUILDINGS[b.building.use].dims[b.building.size][1]; return Math.min(H - 2.5, Math.max(H * 0.66, (has("cliff") ? 1 + 3.5 + 4.5 : 1) + dep + 3.5 + 2 + 1.4)); };
  // (cliff dwellings' road along the canyon floor below the face)
  // (lower, near the map's foot, when a stream is asked too, so the stream has the floor under the face)
  const roadY = b.site === "cliffs" ? (() => { const { yF } = cliffFace(b, H), k = r.range(0.45, 0.6); return Math.min(H - 2.5, yF + Math.max(4, (H - yF) * (has("stream") ? k + 0.2 : k))); })() : b.site === "tower" ? H * r.range(0.74, 0.82) : b.site === "roadside" ? roadsideY() : b.site === "camp" ? Math.min(H - 3, Math.max(H * 0.5, campTop + 2 * campDims(b, W, H).span + 4.5 + (has("sunken") && !SITE_LACKS[b.site]?.sunken ? SUNKEN_ROOM : 0) + (b.along?.cls === "highway" ? 1 : 0) + r.range(0, 2))) : H * r.range(0.42, 0.6);
  // (a sunken road is a road in a cut ten feet deep, its faces either side kept clear too)
  const sunken = has("sunken") && !SITE_LACKS[b.site]?.sunken;
  // (a wilderness's road, cliff and stream are composed together, around where they meet)
  const wild = b.site === "wilderness" ? composeWild(b, base, W, H, has, noRoom) : null;
  if (wild) { features.push(...wild.features); taken.push(...wild.taken); notes.push(...(wild.notes ?? [])); road = wild.road; }
  // (a roadside building's or a camp's road composed too: straight, a track forking off it, or the road bending away,
  // past the site, where the map's features meet)
  let composed = null;
  const siteMeets = []; // (where a roadside building's or a camp's features meet: its road's fork or bend, its bridge)
  if ((has("road") || sunken) && b.site !== "street" && b.site !== "castle" && !wild) {
    const cls = b.along?.cls ?? (b.site === "roadside" ? "highway" : "track");
    // (wide enough to fight on: a track three squares, a highway five; one of a set's meets the next at its edge)
    road = { path: toEnds(wander(r, roadY, W, 1.4), b.along?.ends, W), cls, width: cls === "highway" ? ROAD_FT.highway : ROAD_FT.track, sunken };
    if ((b.site === "roadside" || b.site === "camp") && !b.along && !sunken) {
      composed = composeRoad(base.fork("compose"), road.path, W, H);
      road.path = composed.main;
      if (composed.at) siteMeets.push({ kind: composed.arrangement, at: composed.at });
    }
    features.push({ id: "road", type: "road", class: cls, surface: "dirt", width: road.width, path: road.path.map(pt), ruts: true, ...(sunken ? { sunken: SUNKEN_FT } : {}) });
    taken.push({ path: road.path, half: road.width / 10 + 0.8 + (sunken ? 1 : 0) });
    if (composed?.second) {
      features.push({ id: "road-2", type: "road", class: "track", surface: "dirt", width: ROAD_FT.track, path: composed.second.map(pt), ruts: true });
      taken.push({ path: composed.second, half: ROAD_FT.track / 10 + 0.8 });
    }
  }

  r = base.fork("site");
  // 2. The site's own, by its road and before the cliff and the water, which keep clear of it: a building set back from
  // its road, a camp (a street's district comes after them, since its houses keep off them themselves)
  let site = null;
  const before = features.length, takenBefore = taken.length;
  if (b.site === "roadside") site = roadside(b, r, W, H, road, features, taken);
  if (b.site === "camp") site = camp(b, r, W, H, road, features, taken, campTop);
  if (b.site === "castle") site = castle(b, r, W, H, features, taken, has("road"));
  if (b.site === "tower") site = towerSite(b, r, W, H, road, features, taken);
  if (b.site === "ship") site = shipSite(b, r, W, H, features, taken);
  if (b.site === "grove") site = groveSite(b, r, W, H, features, taken);
  if (b.site === "cliffs") site = cliffSite(b, r, W, H, features, taken);
  if (b.site === "arena") site = arenaSite(b, r, W, H, features, taken);
  if (site?.notes) notes.push(...site.notes);
  // (what the site keeps clear for itself: a story beside it may come closer than that, its props kept off its walls)
  const siteTaken = new Set(taken.slice(takenBefore));
  const sitePts = pointsOf(features.slice(before));
  if (site?.pts) sitePts.push(...site.pts); // (a castle's walls and towers, all around)
  const clearOfSite = (path, d) => sitePts.every((q) => nearPath(q, path) > d + (q[2] ?? 0));
  // (the room above the site and its road, and below them)
  const roadBand = road ? road.width / 10 + 1 : 0;
  const ys = [...sitePts.map((q) => q[1]), ...[road?.path, composed?.second].filter(Boolean).flatMap((path) => path.filter((q) => q[0] > -1 && q[0] < W + 1).flatMap((q) => [q[1] - roadBand, q[1] + roadBand]))];
  const roomTop = ys.length ? Math.min(...ys) : H, roomBottom = ys.length ? H - Math.max(...ys) : H;

  r = base.fork("cliff");
  // 3. A cliff: high ground along the map's top, its edge wandering across it (along the bottom when the site leaves
  // more room there; left out when there's room for neither)
  let cliffEdge = null, cliffTop = true, cliffFt = 0, cliffFeat = null, streamPool = null;
  if (has("cliff") && !wild) {
    // (top or foot by a coin of its own when both have room, else the side with more)
    const want = H * r.range(0.24, 0.34), both = roomTop >= want + 4.5 && roomBottom >= want + 4.5;
    const top = both ? r.fork("cliff-side").chance(0.5) : roomTop >= roomBottom || roomTop >= want + 3.5, room = top ? roomTop : roomBottom;
    cliffTop = top;
    // (its height first: the art of a higher cliff's face reaches farther onto the low ground, kept off the site too)
    cliffFt = 5 * r.int(3) + 15;
    const depth = Math.min(want, room - 4.5 - edgeSpan({ drop: cliffFt, style: "cliff" }));
    if (depth < 3.5) noRoom("a cliff");
    else {
      const edge = wander(r, top ? depth : H - depth, W, Math.max(0.5, Math.min(2.2, (room - 3.5 - depth) / 2)));
      cliffEdge = edge;
      const shape = cliffShape(edge, [], top, W, H).shape;
      cliffFeat = { id: "cliff", type: "height", name: "The Cliff", height: cliffFt, edge: "cliff", shape: shape.map(pt), ...(has("sheer") ? { sheer: true } : {}) };
      features.push(cliffFeat);
      taken.push({ path: edge, half: 2.5, cliff: true });
      const mid = top ? depth * 0.5 : H - depth * 0.5;
      for (let x = 0; x <= W; x += 2) taken.push({ at: [x, mid], r: depth * 0.5 + 0.5, cliff: true });
    }
  }

  r = base.fork("stream");
  // 4. Water: a stream across the other way (along the map when a camp has the middle), clear of the site and its
  // crossing where it meets the road, falling over the cliff into a pool below it where there's room; a pond in open
  // ground
  if (has("stream") && !wild) {
    const down = !(b.site === "camp" && !road);
    // (a stream down the map may cross the cliff, falling over it, and the road; one along it keeps off both)
    // (from its points on the map: a road bent away down the map runs off its foot)
    const roadLow = road ? Math.max(...road.path.filter((q) => q[0] > -1 && q[0] < W + 1 && q[1] < H).map((q) => q[1])) + roadBand : 0;
    // (a set's road crossed well in from the map's edges, so the bridge's straight deck doesn't move where it meets
    // the next map's road)
    const farFromEdge = (path) => { if (!b.along || !road) return true; const hit = crossingOf(road.path, path); return !hit || (hit[0] > ALONG_EDGE && hit[0] < W - ALONG_EDGE); };
    // (on a street map, crossing its streets well clear of the square where they meet, and never running along one)
    const lines = b.site === "street" ? streetLines(b, base.fork("street"), W, H) : null;
    const alongStreet = (path) => [lines.main, lines.cross].some((l) => {
      let near = 0;
      for (let k = 1; k < l.length; k++) { const a = l[k - 1], c = l[k], n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.5); for (let j = 0; j <= n; j++) { const q = [a[0] + ((c[0] - a[0]) * j) / n, a[1] + ((c[1] - a[1]) * j) / n]; if (q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H && nearPath(q, path) < 2.5) near++; } }
      return near > 10;
    });
    // (and clear of where the quarter's notable building stands, toward the far end of the main street)
    const notableAt = lines && roadAt(lines.main, lines.x < W / 2 ? W * 0.76 : W * 0.24).p;
    const streetOk = (path) => !lines || (nearPath(lines.at.p, path) > 8 && nearPath(notableAt, path) > 10 && !alongStreet(path));
    const offSecond = (path) => !composed?.second || composed.second.every((q) => q[1] > H || nearPath(q, path) > roadBand + 2.5);
    const ok = (path, isDown) => clearOfSite(path, 3.2) && farFromEdge(path) && streetOk(path) && offSecond(path) && (isDown || ((!cliffEdge || cliffEdge.every((q) => nearPath(q, path) > 3)) && (!road || road.path.every((q) => q[0] < 0 || q[0] > W || nearPath(q, path) > roadBand + 3))));
    const downs = Array.from({ length: 10 }, (_, k) => () => wanderDown(r, W * (k < 4 ? r.range(0.25, 0.4) : r.range(0.12, 0.88)), H, 2));
    // (a roadside building's or a camp's stream crosses its road once, by a bridge, where its features meet: past
    // where the road forks, or across the leg where it bends away, under the road's run to the bend; else off either
    // end of the site; from a stream of its own)
    const meetings = [];
    if (composed) {
      const rm = base.fork("stream-meets"), bend = composed.arrangement === "bend";
      if (bend) {
        const runY = composed.at[1] + roadBand + 3.5;
        for (let t = 0; t < 6; t++) meetings.push(() => wander(rm, rm.range(Math.min(H - 3, runY), H - 3), W, 1.2));
      }
      const xs = [...(composed.arrangement === "fork" ? [() => composed.at[0] + rm.range(4.5, 8)] : []), () => W * rm.range(0.1, 0.22), ...(bend ? [] : [() => W * rm.range(0.84, 0.92)])];
      for (const x of xs) for (let t = 0; t < 4; t++) meetings.push(() => wanderDown(rm, Math.min(W - 3, x()), H, 1.4));
    }
    // (every point where the stream crosses the road, a segment crossing it twice counted twice)
    const cut = (p, q, a, c) => { const d = (q[0] - p[0]) * (c[1] - a[1]) - (q[1] - p[1]) * (c[0] - a[0]); if (Math.abs(d) < 1e-12) return false; const t = ((a[0] - p[0]) * (c[1] - a[1]) - (a[1] - p[1]) * (c[0] - a[0])) / d, u = ((a[0] - p[0]) * (q[1] - p[1]) - (a[1] - p[1]) * (q[0] - p[0])) / d; return t >= 0 && t <= 1 && u >= 0 && u <= 1; };
    const crossings = (path) => { let n = 0; for (let i = 1; i < path.length; i++) for (let j = 1; j < road.path.length; j++) if (cut(path[i - 1], path[i], road.path[j - 1], road.path[j])) n++; return n; };
    // (and nowhere lying along the road: away from the crossing it keeps a road's breadth and more off it)
    const notAlong = (path, hit) => road.path.every((q) => q[0] < 0 || q[0] > W || q[1] > H || Math.hypot(q[0] - hit[0], q[1] - hit[1]) < roadBand + 4 || nearPath(q, path) > roadBand + 2);
    const meetsOnce = (path) => {
      if (!clearOfSite(path, 3.2) || !offSecond(path) || crossings(path) !== 1) return false;
      const hit = crossingOf(road.path, path);
      return hit[0] > 3 && hit[0] < W - 3 && hit[1] > 2.5 && hit[1] < H - 2.5 && notAlong(path, hit);
    };
    // (cliff dwellings' stream along their canyon floor, between the face's foot and the road when there's room there)
    const face = b.site === "cliffs" && road ? cliffFace(b, H).yF : null, roadHigh = road ? Math.min(...road.path.filter((q) => q[0] > -1 && q[0] < W + 1).map((q) => q[1])) - roadBand : 0;
    // (a narrow verge either side: the canyon floor is narrow, and the stream runs close under the face)
    const canyon = face !== null && roadHigh - 1.4 - (face + 2.4) > 0 ? Array.from({ length: 8 }, () => () => wander(r, r.range(face + 2.4, roadHigh - 1.4), W, 0.4)) : [];
    const inCanyon = (path) => farFromEdge(path) && path.every((q) => q[0] < 0 || q[0] > W || q[1] > face + 2.2) && road.path.every((q) => q[0] < 0 || q[0] > W || nearPath(q, path) > roadBand + 1.1);
    const alongs = [
      ...Array.from({ length: 8 }, () => () => wander(r, road ? r.range(Math.min(H - 2.5, roadLow + 3.5), H - 2.5) : r.range(H * 0.6, H - 2.5), W, 1.6)),
      ...Array.from({ length: 6 }, () => () => wander(r, r.range(2.5, H * 0.4), W, 1.6)),
    ];
    // (the preferred way first, then the other)
    const order = [...canyon.map((t) => [t, "canyon"]), ...(down ? [...downs.map((t) => [t, true]), ...alongs.map((t) => [t, false])] : [...alongs.map((t) => [t, false]), ...downs.map((t) => [t, true])])];
    let path = null;
    for (const t of meetings) { const q = t(); if (meetsOnce(q)) { path = q; break; } }
    if (!path) for (const [t, isDown] of order) { const q = t(); if (isDown === "canyon" ? inCanyon(q) : ok(q, isDown)) { path = q; break; } }
    if (!path) noRoom("a stream");
    else {
      // (where it falls over the cliff, a pool at the cliff's foot, on its low side, when it's clear of the site and
      // the road: the stream runs through it)
      const fall = cliffEdge && crossingOf(path, cliffEdge);
      let pool = null;
      if (fall) {
        const P = awayFrom([fall[0], fall[1] + (cliffTop ? 1 : -1) * poolOff(cliffFt, POOL.r)], cliffEdge, poolOff(cliffFt, POOL.r), cliffTop ? 1 : -1);
        const clear = P[1] > POOL.r + 0.5 && P[1] < H - POOL.r - 0.5 && sitePts.every((q) => Math.hypot(q[0] - P[0], q[1] - P[1]) > POOL.r + 3 + (q[2] ?? 0)) && (!road || nearPath(P, road.path) > roadBand + POOL.r + 0.8);
        if (clear) pool = streamPool = P;
      }
      // (it rises on the high ground: a cliff along the map's foot has its stream run up the map)
      if (fall && !cliffTop) path = path.slice().reverse();
      const w = pool ? poolStream(path, pool, POOL.r) : null;
      if (w) path = w.path;
      features.push({ id: "stream", type: "water", class: "stream", path: path.map(pt), ...(w ? { widths: w.widths } : {}) });
      taken.push({ path, half: 2.4 });
      if (pool) taken.push({ at: pool, r: POOL.r + 1 });
      const hit = road && crossingOf(road.path, path);
      if (hit) { features.push({ id: "crossing", type: "crossing", class: road.cls === "highway" ? "bridge" : "footbridge", at: pt(hit) }); if (composed) siteMeets.unshift({ kind: "crossing", at: hit }); }
    }
  }
  // Ways up: a cliff not asked to be sheer can be climbed somewhere, by a ramp clear of the site, the stream and
  // its pool; a wide map gets two, far apart, so the first isn't the only way (a wilderness's climbing road counts)
  const cliff = wild?.cliff ?? (cliffFeat ? { feature: cliffFeat, edge: cliffEdge, top: cliffTop, ways: [] } : null);
  // (a street map's streets climb the cliff where they meet it, by a ramp: its first ways up)
  if (cliff && !has("sheer") && b.site === "street") {
    const lines = streetLines(b, base.fork("street"), W, H);
    for (const path of [lines.main, lines.cross]) {
      const hit = crossingOf(path, cliff.edge);
      if (hit && !cliff.ways.some((w) => Math.abs(w.x - hit[0]) < WAY.apart)) cliff.ways.push({ x: hit[0], hw: WAY.hw, gully: false, foot: [hit[0], hit[1] + (cliff.top ? 3 : -3)] });
    }
    if (cliff.ways.length) {
      const { shape, edges } = cliffShape(cliff.edge, cliff.ways, cliff.top, W, H);
      cliff.feature.shape = shape.map(pt);
      if (edges.length) cliff.feature.edges = edges;
      for (const w of cliff.ways) taken.push({ at: w.foot, r: 3.5 });
    }
  }
  if (cliff && !has("sheer")) {
    const streamF = features.find((f) => f.id === "stream"), poolAt = wild?.pool ?? streamPool;
    const added = moreWays(cliff, W, H, base.fork("ways"), (foot, x, top) =>
      sitePts.every((q) => Math.hypot(q[0] - foot[0], q[1] - foot[1]) > 4 + (q[2] ?? 0)) &&
      (!streamF || nearPath(foot, streamF.path) > WAY.hw + 3.5 && nearPath(top, streamF.path) > WAY.hw + 3) &&
      (!poolAt || (Math.hypot(poolAt[0] - foot[0], poolAt[1] - foot[1]) > POOL.r * 1.3 + WAY.hw + 2.5 && Math.abs(poolAt[0] - x) > POOL.r * 1.3 + WAY.hw + 2)));
    for (const w of added) taken.push({ at: w.foot, r: 3.5 });
    // (and each ramp's flanks, where the painter turns the cliff down beside it: kept clear of logs and the like)
    // (the flank's face reaches as far out as the cliff's, and a log laid near it reaches a way further)
    const ft = cliff.feature.height ?? 20, run = edgeSpan({ drop: ft, style: "slope" }), face = edgeSpan({ drop: ft, style: "cliff" }), low = cliff.top ? 1 : -1;
    for (const w of cliff.ways.filter((x) => !x.gully)) for (const x of [w.x - w.hw, w.x + w.hw]) {
      const y = roadAt(cliff.edge, x).p[1];
      taken.push({ path: [[x, y], [x, y + low * run]], half: face + 1 });
    }
    // (no room for any way up: said, and the cliff is sheer, so the layout doesn't say its top can't be reached)
    if (!cliff.ways.length) { cliff.feature.sheer = true; notes.push(`There's no room for a way up the cliff clear of the ${b.site === "camp" ? "camp" : b.site === "roadside" ? "building" : "stream"} on a ${b.size} map, so it's sheer: a bigger one may have room.`); }
  }
  // 4b. A way down: a cave's mouth or a mine's adit cut into the cliff's foot, clear of its ways up, the
  // water and the site; a stair down in open ground. The window's Make the Place Behind makes the map it leads to
  const askedCliff = (Array.isArray(input.features) ? input.features : SITE_DEFAULTS[b.site].features ?? []).some((f) => f === "cliff" || f === "sheer");
  if (b.entrance) notes.push(...wayDown(b, rng(b.seed, "brief", "entrance"), W, H, features, taken, cliff, askedCliff));
  // (a copse may stand at the map's edge, half off it, and come nearer what's placed: the woods keep their trees off
  // roads and buildings themselves)
  // (avoid: circles { at, r } it mustn't reach into, a tree village's platforms for raised or sunken ground)
  const blob = (id, type, rad, extra, { edge = false, lobed = false, loose = false, off = false, avoid = [] } = {}) => {
    for (let k = 0; k < 60; k++) {
      const m = edge ? -rad * 0.4 : rad + 2;
      let c = [r.range(m, W - m), r.range(m, H - m)];
      // (off: its middle near one of the map's sides, so it runs off the map there)
      if (off) { const side = r.int(4), t = r.range(-rad * 0.3, rad * 0.3); c = side === 0 ? [t, c[1]] : side === 1 ? [W - t, c[1]] : side === 2 ? [c[0], t] : [c[0], H - t]; }
      const inside = [Math.min(W - 1.5, Math.max(1.5, c[0])), Math.min(H - 1.5, Math.max(1.5, c[1]))];
      // (loose: smooth ground may run up to things and under a road, so only its middle keeps clear; a lobed shore
      // reaches farther than a round one)
      if (!free(inside, edge || loose ? rad * 0.5 : rad * (lobed ? 1.4 : 1) + 1) || (!edge && sitePts.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < rad * 1.15 + 1.5))) continue;
      if (avoid.some((a) => Math.hypot(a.at[0] - c[0], a.at[1] - c[1]) < a.r + rad * 1.15)) continue;
      // (lobed: a pond's shore in bays and points, two and three waves around it, not a round blob)
      const [p2, p3, a2, a3] = lobed ? [r.next() * 6.3, r.next() * 6.3, r.range(0.12, 0.24), r.range(0.06, 0.14)] : [0, 0, 0, 0];
      const n = lobed ? 16 : 10;
      const shape = Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI, d = rad * (lobed ? (1 + a2 * Math.sin(2 * a + p2) + a3 * Math.sin(3 * a + p3)) * r.range(0.93, 1.07) : r.range(0.8, 1.15)); return pt([c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d]); });
      features.push({ id, type, ...extra, shape });
      // (smooth ground stays open to scatter and cover: it's walked on like any ground)
      if (!loose) taken.push({ at: c, r: rad + 1 });
      return c;
    }
    return null;
  };
  // (a smaller pond where a full one won't go)
  r = base.fork("pond");
  const pondR = r.range(3, 4.5);
  if (has("pond") && !wild?.pond && ![1, 0.8, 0.65].some((k) => blob("pond", "water", pondR * k, { class: "pond" }, { lobed: true }))) noRoom("a pond");

  // (a street's main street, cross street and district)
  r = base.fork("street");
  // (its notable building kept off the cliff: a little way below the cliff's face, or above its edge; the quarter's
  // houses keep off it themselves)
  const quarterShape = cliffFeat ? (() => {
    const off = edgeSpan({ drop: cliffFt, style: "cliff" }) + 0.8, d = cliffTop ? 1 : -1;
    const line = cliffEdge.map(([x, y]) => [x, y + d * off]);
    return (cliffTop ? [...line, [W + 2, H + 2], [-2, H + 2]] : [[-2, -2], [W + 2, -2], ...line.slice().reverse()]).map(pt);
  })() : null;
  if (b.site === "street") street(b, r, W, H, features, taken, has, quarterShape, { cliff, stream: features.find((f) => f.id === "stream") });
  // (the quarter's notable building, with what was asked under it, needs room on the map)
  if (b.site === "street" && (b.below === "building" || b.below === "both") && belowFits(b).building && !features.some((f) => f.id === "notable")) notes.push(`The quarter's ${STREET_NOTABLE[b.street.quarter]} found no room on this map, so nothing was added under it.`);

  r = base.fork("rises");
  // 5. Rises and hollows (hills bring a few low rises of their own), kept off what's placed
  // (smaller where a full one won't go, and said when none will)
  const riseR = r.range(5, 7.5), hollowR = r.range(4, 6);
  const raised = { avoid: site?.platforms ?? [] };
  if (has("rise") && ![1, 0.8, 0.6].some((k) => blob("rise", "height", riseR * k, { height: 10, edge: "slope" }, raised))) noRoom("a rise");
  if (has("hollow") && ![1, 0.8, 0.6].some((k) => blob("hollow", "height", hollowR * k, { height: -10, edge: "bank" }, raised))) noRoom("a hollow");
  // (hills: low smooth ground over much of the map, some running off its sides, 5 to 15 ft)
  // (smaller where a full one won't go)
  if (b.ground === "hills") for (let k = 0; k < HILLS.count; k++) {
    const rad = r.range(...HILLS.r), height = 5 * r.int(3) + 5;
    [1, 0.75, 0.55].some((f) => blob(`hill-${k + 1}`, "height", rad * f, { height, edge: "slope" }, { off: k >= HILLS.count - HILLS.off, loose: true, ...raised }));
  }

  r = base.fork("woods");
  // 6. Woods by the ground: a forest all over (cleared around a site), a clearing's ring around an open middle, a few
  // copses on open ground or hills
  const density = WOOD[b.trees];
  if (density) {
    // (a tree village's forest runs all through it: its trees are cleared from under the platforms when they're laid)
    if (b.ground === "forest" && (!site || site.woods)) features.push({ id: "woods", type: "area", class: "woods", density, shape: [[-2, -2], [W + 2, -2], [W + 2, H + 2], [-2, H + 2]] });
    else if (b.ground === "forest" || b.ground === "clearing") {
      // (the clearing kept inside the map, so its rim needn't be cut at the edge and the woods' outlines stay simple)
      // (a tree village's clearing is the map's middle, its platforms standing in the trees around it)
      const cs = site?.woods ? null : site;
      const c = cs?.at ?? [W / 2, H / 2], fit = (want, i, size) => Math.max(2, Math.min(want, (Math.min(c[i], size - c[i]) - 0.6) / 1.15));
      const rx = fit(cs ? cs.r + 3 : W * 0.3, 0, W), ry = fit(cs ? cs.r + 3 : H * 0.3, 1, H);
      ring(r, c, rx, ry, W, H).forEach((shape, k) => features.push({ id: `woods-${k + 1}`, type: "area", class: "woods", density, shape: shape.map(pt) }));
    } else {
      const n = b.size === "large" ? 4 : 3;
      for (let k = 0; k < n; k++) blob(`copse-${k + 1}`, "area", r.range(3.5, 6), { class: "woods", density: density === "dense" || density === "thick" ? density : "open" }, { edge: true });
    }
  }

  // 6b. Stories: something that happened here, out of doors, with a line for the GM
  // (a story's tracks, its camp, its ruts aren't laid under a deep flood: said, when one was asked for)
  if (STORY_SITES.includes(b.site) && b.story !== "none" && b.state === "deep" && input.story && input.story !== "none") notes.push("A deep flood covers the ground, so no story props are laid.");
  if (STORY_SITES.includes(b.site) && b.story !== "none" && b.state !== "deep") notes.push(...stories(b, rng(b.seed, "brief", "story", b.site), W, H, features, taken, free, wild?.meets ?? siteMeets, site?.at ? { at: site.at, r: site.r ?? 3, own: siteTaken, foot: site.id ? features.find((f) => f.id === site.id && f.type === "building") : null } : null));
  // 6c. A wilderness's centerpiece hazard, where its features meet, asked for
  if (b.site === "wilderness" && b.hazard === "one") notes.push(...centerpiece(rng(b.seed, "brief", "hazard"), W, H, features, taken, free, wild?.meets ?? []));

  r = base.fork("scatter");
  // 7. Scatter: stumps and logs, rocks and boulders, bushes and ferns, on top of what the woods have, kept off roads,
  // water, buildings and each other
  const area = W * H;
  // (thicker toward what the map is about: where its features meet, else its site; thinner toward its edges)
  const foci = wild?.meets.length ? wild.meets.map((m) => m.at) : siteMeets.length ? [...siteMeets.map((m) => m.at), ...(site?.at ? [site.at] : [])] : site?.at ? [site.at] : [];
  const sigma = 0.25 * Math.max(W, H);
  const keep = (p) => !foci.length ? 1 : SCATTER_FOCUS.least + (1 - SCATTER_FOCUS.least) * Math.exp(-Math.min(...foci.map((f) => (p[0] - f[0]) ** 2 + (p[1] - f[1]) ** 2)) / (2 * sigma * sigma));
  // (each kind where it belongs: litter by the trees it fell from, rocks under the cliff, brush by water and the
  // woods' edge; thinner away from them, and anywhere when the map has none)
  const outlines = (pred) => features.filter(pred).map((f) => (f.path ? { path: f.path } : { ring: shapeToPolygon(f.shape, f.rot ?? 0) })).filter((o) => (o.path ?? o.ring).length >= 2);
  const woodsAt = outlines((f) => f.type === "area" && f.class === "woods"), cliffsAt = outlines((f) => f.type === "height" && f.edge === "cliff");
  const wetAt = outlines((f) => f.type === "water");
  // (how far from a list's shapes: 0 inside one, else to its outline; a cliff's by its outline, where its rubble lies)
  const away = (list, p, edge = false) => Math.min(...list.map((o) => (o.ring ? (!edge && pointInPolygon(p, o.ring) ? 0 : distanceToPath(p, [...o.ring, o.ring[0]])) : distanceToPath(p, o.path))));
  const PLACE = { litter: [woodsAt], rocks: [cliffsAt], brush: [wetAt, woodsAt] };
  const fits = (key, p) => {
    const lists = PLACE[key].filter((l) => l.length);
    if (!lists.length) return 1;
    const d = Math.min(...lists.map((l) => away(l, p, l === cliffsAt)));
    return d <= SCATTER_PLACE.near ? 1 : Math.max(SCATTER_PLACE.least, 1 - (d - SCATTER_PLACE.near) / SCATTER_PLACE.fade);
  };
  // (a felled log lies at the wood's edge or in it, never out on open ground: elsewhere it's a stump or a branch)
  const byWoods = (p) => woodsAt.length > 0 && away(woodsAt, p) <= LOG_REACH;
  const scatter = (level, kinds, key) => {
    const n = Math.round((SCATTER[key][level] * area) / 100);
    const s = rng(b.seed, "brief", "scatter", key);
    for (let k = 0, made = 0; made < n && k < n * 16; k++) {
      const p = [s.range(1, W - 1), s.range(1, H - 1)];
      if (s.next() > keep(p) * fits(key, p) || !free(p, 0.6)) continue;
      const pick = s.pick(kinds), cls = pick === "log" && !byWoods(p) ? (made % 2 ? "branch" : "stump") : pick;
      features.push({ id: `${key}-${made + 1}`, type: "prop", class: cls, at: pt(p), rot: Math.round(s.next() * 360) });
      taken.push({ at: p, r: cls === "log" ? 1.2 : 0.7 });
      made++;
    }
  };
  scatter(b.litter, ["stump", "log", "log", "stump", "branch"], "litter");
  scatter(b.rocks, ["rock", "rock", "rock", "boulder"], "rocks");
  scatter(b.brush, b.season === "winter" ? ["bush"] : ["bush", "fern", "fern"], "brush");

  // 8. Cover: no open ground far from something to stand behind. Where a square lies more than a gap from cover
  // (a rock, boulder, log, stump or bush; woods; a building, tent or wagon; the foot of the cliff), a cluster of two or
  // three of the scatter asked for is laid there, rocks before bushes before logs, until none is that far or enough
  // clusters are laid; with none of the three asked for, none
  // (a street's houses and a castle's walls are its cover: they're laid after the brief, so none is laid there)
  if (b.site !== "street" && b.site !== "castle") coverFill(b, features, taken, free, W, H, rng(b.seed, "brief", "cover"));

  return finish(b, features, notes, W, H, site, opts);
}

/** The brief's plan, its features made: named, marked with its choices. Returns { plan, brief, notes }. */
function finish(b, features, notes, W, H, site, opts = {}) {
  // (a state's map named for it, so its scene sits beside the map intact)
  const name = `${b.name || defaultName(b, site)}${b.state ? ` (${STATE_NAMES[b.state]})` : ""}`;
  const plan = {
    atlasScribe: PLAN_VERSION,
    // (its name, and a short mark of all its choices, so two battle maps of the same site and seed but other choices
    // don't share a file or a scene)
    id: `battle-${b.site}-${String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "map"}-${b.seed}-${hash128(JSON.stringify(idOf(b)))[0].toString(36).slice(0, 4)}`,
    name,
    kind: "battle",
    seed: b.seed,
    season: b.season,
    ...(b.state ? { state: b.state } : {}),
    size: { squares: [W, H], ftPerSquare: 5 },
    features,
    brief: structuredClone(b),
    output: { pxPerSquare: 100, scene: { name, time: b.time, ...(b.site === "cave" || b.site === "dungeon" || b.site === "mine" ? { weather: "none" } : b.weather !== "season" ? { weather: b.weather } : {}) } },
  };
  // (turned or mirrored as a whole, one of the eight ways by the seed, so a site isn't always laid one way: a quarter
  // turn makes a wide map tall; opts.turn, 0 to 7, picks one, for a test)
  let k = Number.isInteger(opts.turn) && opts.turn >= 0 && opts.turn < 8 ? opts.turn : turnOf(rng(b.seed, "brief-turn", b.site));
  // (one of a set along a road isn't turned, so its road meets the next map's west to east)
  if (b.along) k = 0;
  // (a map made behind a way through, its way down facing the side the way through opens on: one of the turns that
  // face it that way, by the seed)
  const wd = features.find((f) => f.type === "entrance");
  if (!Number.isInteger(opts.turn) && b.face && wd && !b.along) {
    const side = (d) => (Math.abs(d[0]) > Math.abs(d[1]) ? (d[0] > 0 ? "e" : "w") : d[1] > 0 ? "s" : "n");
    const facing = (rot) => [-Math.sin((rot * Math.PI) / 180), Math.cos((rot * Math.PI) / 180)];
    const ok = [0, 1, 2, 3, 4, 5, 6, 7].filter((j) => side(facing(turner(j, W, H).rot(wd.rot ?? 0))) === b.face);
    if (ok.length) k = ok[rng(b.seed, "brief-face").int(ok.length)];
  }
  return { plan: k ? turnPlan(plan, k) : plan, brief: b, notes };
}

/**
 * Where each choice goes in a brief: its top keys, and the keys of each choice that holds others, with their lists in
 * BRIEF where they have one.
 */
const BRIEF_KEYS = {
  top: ["site", "size", "season", "time", "weather", "state", "below", "ground", "features", "trees", "litter", "rocks", "brush", "story", "hazard", "entrance", "face", "along", "building", "street", "camp", "castle", "tower", "dwellings", "ship", "underground", "name", "seed"],
  building: { use: "use", size: "buildingSize", rooms: null, name: null, floors: null, cellar: null, upstairs: null, cellarRooms: null },
  street: { place: "place", quarter: "quarter", neighbors: "neighbors" },
  camp: { kind: "camp", tents: null },
  castle: { towers: "towers", moat: "moat", site: "castleSite" },
  ship: { kind: "shipKind", setting: "shipSetting" },
  dwellings: { tiers: "tiers" },
  tower: { use: "towerUse", floors: "towerFloors", shape: "towerShape", ruin: "towerRuin", balcony: "towerBalcony", outside: "towerOutside", bridge: null },
  underground: { openness: "openness", light: "light", corridors: "corridors", doors: "doors", mapSize: "mapSize", levels: "levels", layout: "layout", theme: "theme", secrets: "secrets", traps: "traps", setPieces: "setPieces" },
};

/**
 * A brief with its choices named as BRIEF's table names them (towerUse, shipKind, castleSite, buildingSize) moved where
 * the brief holds them (tower: { use }, ship: { kind }). A nested one given too wins, and said (an array to push the
 * notes to) hears the flat one was let go; a group given as something other than its choices (tower: "lighthouse") is
 * left for unknownKeys to say. A key named for its own place (levels, place) stays out too, unknownKeys saying where it
 * belongs.
 */
export function flatChoices(input, said = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return input;
  const out = { ...input };
  for (const [g, keys] of Object.entries(BRIEF_KEYS)) {
    if (g === "top") continue;
    for (const [k, list] of Object.entries(keys)) {
      if (!list || list === k || BRIEF_KEYS.top.includes(list) || out[list] === undefined) continue;
      if (out[g] !== undefined && out[g] !== null && (typeof out[g] !== "object" || Array.isArray(out[g]))) continue;
      const held = out[g] ?? {};
      if (held[k] === undefined) out[g] = { ...held, [k]: out[list] };
      else if (held[k] !== out[list]) said?.push(`"${list}" and ${g}.${k} were both given, so ${g}.${k} was used.`);
      delete out[list];
    }
  }
  return out;
}

/**
 * What a brief has that it doesn't know, said: a key it doesn't know, a choice that holds others given as
 * something else, a feature or an inner choice's value it doesn't know. b: the brief as used.
 */
function unknownKeys(input, b) {
  const out = [];
  if (!input || typeof input !== "object") return out;
  const inner = Object.keys(BRIEF_KEYS).filter((k) => k !== "top");
  for (const k of Object.keys(input)) {
    if (BRIEF_KEYS.top.includes(k) || input[k] === undefined) continue;
    const home = inner.filter((g) => Object.hasOwn(BRIEF_KEYS[g], k));
    // (a choice by its table name whose group was given as something else: flatChoices left it here)
    const named = inner.flatMap((g) => Object.entries(BRIEF_KEYS[g]).filter(([c, l]) => l === k && l !== c).map(([c]) => `${g}.${c}`))[0];
    if (named) { out.push(`"${k}" is ${named}, and ${named.split(".")[0]} wasn't given as its choices, so it was left out.`); continue; }
    out.push(home.length ? `"${k}" belongs under ${home.join(" or ")} (as ${home[0]}: { ${k}: ... }), so it was left out.` : `"${k}" isn't something a brief knows, so it was left out.`);
  }
  for (const g of inner) {
    const v = input[g];
    if (v === undefined || v === null) continue;
    if (typeof v !== "object" || Array.isArray(v)) { out.push(`"${g}" holds its own choices (${Object.keys(BRIEF_KEYS[g]).join(", ")}), so its defaults were used.`); continue; }
    for (const k of Object.keys(v)) {
      if (v[k] === undefined) continue;
      if (!Object.hasOwn(BRIEF_KEYS[g], k)) { out.push(`"${g}.${k}" isn't something a brief knows, so it was left out.`); continue; }
      const list = BRIEF_KEYS[g][k], given = v[k], used = b[g]?.[k];
      // (a moat given as yes or no is read as one)
      if (list && given !== null && given !== "" && typeof given !== "boolean" && String(given) !== String(used)) out.push(`"${given}" isn't a value of ${g}.${k} the brief knows (${BRIEF[list].join(", ")}), so ${used} was used.`);
    }
  }
  if (input.features !== undefined && input.features !== null && !Array.isArray(input.features)) out.push(`"features" is a list (${BRIEF.features.join(", ")}), so the site's own were used.`);
  else for (const f of input.features ?? []) if (!BRIEF.features.includes(f)) out.push(`"${f}" isn't a feature the brief knows (${BRIEF.features.join(", ")}), so it was left out.`);
  return out;
}

/**
 * A pool on a stream (where it falls over a cliff, or a pond asked for): its radius and its gap below the cliff's edge
 * in squares, and the stream's own width in feet (the pool is the stream widened, so its bed, banks and water run on
 * unbroken); a gully's depth into the high ground and the least the high ground's depth for one; scatter's least share
 * kept far from the map's focus.
 */
/** The sites that get stories: out of doors, away from a street's or a castle's own business. */
const STORY_SITES = ["wilderness", "roadside", "camp"];

/**
 * Stories: each a few props telling what happened, a pin for the GM and a line. road: it lies on or by a road (on: on
 * it); tracks: prints across the map (a wilderness's); sites and states: only on those sites and in those states;
 * nearSite: beside the site itself (a roadside building's yard, a camp); room: how far it keeps clear (squares). make(at, u, r, add): lays its props (at: where;
 * u: a unit vector, along the road when by one); returns nothing.
 */
export const STORIES = [
  { key: "cart", name: "Overturned Cart", road: true, note: "A cart lies on its side, its load spilled across the ground. The mule is gone, and its harness was cut, not broken.",
    make: (at, u, r, add) => { add("cart", at, deg(u) + 90 + r.range(-30, 30), { size: 15 }); ["crate", "barrel", "sacks", "crate"].forEach((c, k) => add(c, off(at, u, r.range(-2.2, 2.2), r.range(1.2, 2.6) * (k % 2 ? 1 : -1)), r.next() * 360)); } },
  { key: "felled", name: "Felled Tree", road: true, on: true, note: "A tree has been felled across the road, the cut fresh and clean: a toll, or an ambush.",
    make: (at, u, r, add, wide) => { add("log", at, deg(u) + 90 + r.range(-12, 12), { size: Math.round(wide * 5 + 10) }); add("stump", off(at, u, r.range(-1, 1), wide / 2 + 1.8), 0); } },
  { key: "camp", name: "Cold Camp", note: "A cold camp: the ashes are a day old, and a bedroll and a pack were left behind in a hurry.",
    make: (at, u, r, add) => { add("firepit", at, 0); add("bedroll", off(at, u, 1.4, 0.4), deg(u) + 80); add("sacks", off(at, u, -1.1, 0.9), r.next() * 360); add("branch", off(at, u, 0.4, -1.3), r.next() * 360); } },
  { key: "cairn", name: "Fresh Cairn", note: "A cairn of fresh stones, piled over something long and narrow. Someone buried a friend here, or wants it to look that way.",
    make: (at, u, r, add) => { add("cairn", at, deg(u)); add("rock", off(at, u, 1.3, 0.8), r.next() * 360); add("leaves", off(at, u, -1, -0.6), r.next() * 360); } },
  { key: "crates", name: "Abandoned Crates", road: true, note: "Crates stacked beside the way, one pried open and empty. The others are still nailed shut.",
    make: (at, u, r, add) => { add("crate", at, deg(u)); add("crate", off(at, u, 0.9, 0), deg(u) + 6); add("crate", off(at, u, 0.4, 0.9), deg(u) - 9); add("barrel", off(at, u, -1, 0.5), 0); add("planks", off(at, u, -0.6, -1), r.next() * 360); } },
  { key: "tracks", name: "Heavy Tracks", tracks: true, note: "Big prints come out of the undergrowth, cross here and go on. Whatever made them walks on two legs and is heavy.",
    make: () => {} },
  { key: "traveler", name: "Fallen Traveler", note: "A traveler lies face down, a few days dead, their pack beside them. Nothing was taken: whatever killed them wasn't after coin.",
    make: (at, u, r, add) => { add("body", at, deg(u) + r.range(-40, 40)); add("sacks", off(at, u, 0.9, 0.6), r.next() * 360); add("branch", off(at, u, -1.1, -0.7), r.next() * 360); } },
  { key: "picked", name: "Picked-Over Body", note: "A body stripped of its boots and coat, the pockets turned out. A ring is still on one hand, too tight to pull off, or missed.",
    make: (at, u, r, add) => { add("body", at, deg(u) + r.range(-60, 60)); add("crate", off(at, u, 1.3, -0.5), r.next() * 360); add("sacks", off(at, u, -1, 1), r.next() * 360); } },
  { key: "bones", name: "Old Bones", note: "Bones in the grass, picked clean and scattered a little by animals. A rusted buckle lies among them; no one ever came looking.",
    make: (at, u, r, add) => { add("skeleton", at, r.next() * 360); add("leaves", off(at, u, 1.2, -0.4), r.next() * 360); add("rock", off(at, u, -0.9, 1), r.next() * 360); } },
  { key: "horse", name: "Horse Bones", road: true, note: "A horse's bones, still in what's left of its harness. The cart it pulled is gone, and the traces were cut.",
    make: (at, u, r, add) => { add("horsebones", at, deg(u) + r.range(-30, 30)); add("planks", off(at, u, 1.4, 0.4), deg(u) + r.range(-20, 20)); } },
  { key: "cache", name: "Buried Cache", note: "Three flat stones laid over a patch of turned earth: something is buried a hand deep beneath them.",
    make: (at, u, r, add) => { add("rock", off(at, u, -0.3, 0), r.next() * 360); add("rock", off(at, u, 0.35, 0.3), r.next() * 360); add("rock", off(at, u, 0.2, -0.4), r.next() * 360); add("leaves", off(at, u, 1, 0.8), r.next() * 360); } },
  { key: "pack", name: "Abandoned Pack", note: "A pack and a rolled bedroll set neatly by a rock, as if their owner stepped away for a moment and never came back.",
    make: (at, u, r, add) => { add("rock", at, r.next() * 360); add("sacks", off(at, u, 0.8, 0.3), r.next() * 360); add("bedroll", off(at, u, 0.6, -0.9), deg(u) + r.range(-20, 20)); } },
  { key: "offerings", name: "Wayside Offerings", road: true, note: "A little cairn beside the way, with offerings at its foot: dried flowers and a strip of red cloth tied to a stick. Someone asks for safe passage here.",
    make: (at, u, r, add) => { add("cairn", at, deg(u)); add("ribbon", off(at, u, 0.9, 0.2), r.next() * 360); add("leaves", off(at, u, -0.8, 0.4), r.next() * 360); } },
  { key: "axle", name: "Broken Axle", road: true, note: "Splintered spokes and a cracked axle beside the road. Whoever lost the wheel took their load and walked on.",
    make: (at, u, r, add) => { add("planks", at, deg(u) + r.range(-30, 30)); add("planks", off(at, u, 0.9, 0.5), deg(u) + 90 + r.range(-30, 30)); add("crate", off(at, u, -1, -0.4), r.next() * 360); } },
  { key: "fight", name: "Last Night's Fight", sites: ["roadside"], nearSite: true, note: "A broken bench and a staved-in barrel out against the wall: last night's fight, not yet cleared away. Someone left without paying.",
    make: (at, u, r, add) => { add("planks", at, r.next() * 360); add("barrel", off(at, u, 0.9, 0.4), r.next() * 360); add("crate", off(at, u, -0.8, 0.6), r.next() * 360); } },
  { key: "wagon", name: "Stranger's Wagon", sites: ["roadside"], nearSite: true, room: 3.6, note: "A wagon left at the edge of the yard, its cover lashed down tight. No one here will say whose it is, or what's in it.",
    make: (at, u, r, add) => { add("wagon", at, deg(u) + r.range(-20, 20), { size: 30 }); add("sacks", off(at, u, 2.4, 1.2), r.next() * 360); } },
  { key: "tent", name: "Torn-Down Tent", sites: ["camp"], nearSite: true, room: 3, note: "A tent pulled down in the night, its pegs torn out of the ground. Whoever slept in it is missing, and their boots are still here.",
    make: (at, u, r, add) => { add("tent", at, r.next() * 360); add("bedroll", off(at, u, 1.6, 0.4), r.next() * 360); add("sacks", off(at, u, -1.4, 0.8), r.next() * 360); } },
  { key: "looters", name: "Looters' Leavings", sites: ["roadside"], states: ["ruined", "burned"], nearSite: true, note: "Crates dragged out of the ruin and broken open, the good things gone. The looters left in a hurry, or mean to come back.",
    make: (at, u, r, add) => { add("crate", at, r.next() * 360); add("crate", off(at, u, 0.9, -0.3), r.next() * 360); add("sacks", off(at, u, -0.7, 0.8), r.next() * 360); add("barrel", off(at, u, 0.4, 1.1), r.next() * 360); } },
];
const deg = (u) => (Math.atan2(u[1], u[0]) * 180) / Math.PI;
/** A point a along u and b across it from at. */
const off = (at, u, a, b) => [at[0] + u[0] * a - u[1] * b, at[1] + u[1] * a + u[0] * b];

/**
 * A wilderness's centerpiece hazard: one, where its features meet, by what's there: loose scree on the slope where
 * the road climbs a cliff, a footbridge gone rotten over the stream, quicksand beside water, webs strung in a wood, or
 * quicksand in a hollow of open ground. A region feature (class hazard, its trap the kind) the GM is told of as a token
 * steps in; kept off the road and what's placed. Returns notes when there's no room for one.
 */
function centerpiece(r, W, H, features, taken, free, meets) {
  const box = (c, w, h = w) => ({ rect: [Math.round((c[0] - w / 2) * 10) / 10, Math.round((c[1] - h / 2) * 10) / 10, Math.round((c[0] + w / 2) * 10) / 10, Math.round((c[1] + h / 2) * 10) / 10] });
  const wet = features.filter((f) => f.type === "water");
  const woods = features.filter((f) => f.type === "area" && f.class === "woods" && f.shape);
  const focus = meets[0]?.at ?? [W * 0.35, H * 0.5];
  const nearWater = (p) => wet.some((f) => (f.path ? distanceToPath(p, f.path) : Math.min(...shapeToPolygon(f.shape, f.rot ?? 0).map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])))) < 5);
  const inWater = (p) => wet.some((f) => (f.path ? distanceToPath(p, f.path) < (f.width ?? 5) / 10 + 1.5 : pointInPolygon(p, shapeToPolygon(f.shape, f.rot ?? 0))));
  const open = (p, pad) => free(p, pad) && !inWater(p);
  const ways = [];
  const climb = meets.find((m) => m.kind === "ramp" || m.kind === "gully");
  if (climb) ways.push({ kind: "scree", at: climb.at, size: 4, onWay: true });
  // (the stream's footbridge, the crossing feature: not a crossroads, which a meeting point of kind crossing may be)
  const bridge = features.find((f) => f.type === "crossing" && f.class === "footbridge" && Array.isArray(f.at));
  if (bridge) ways.push({ kind: "bridge", at: bridge.at, size: 2, onWay: true });
  if (wet.length) for (let t = 0; t < 60; t++) { const p = [focus[0] + r.range(-10, 10), focus[1] + r.range(-10, 10)]; if (open(p, 2.5) && nearWater(p)) { ways.push({ kind: "quicksand", at: p, size: 4 }); break; } }
  if (woods.length) for (let t = 0; t < 60; t++) {
    const ring = shapeToPolygon(woods[r.int(woods.length)].shape, 0), c = [ring.reduce((a, q) => a + q[0], 0) / ring.length + r.range(-2, 2), ring.reduce((a, q) => a + q[1], 0) / ring.length + r.range(-2, 2)];
    if (pointInPolygon(c, ring) && open(c, 2)) { ways.push({ kind: "web", at: c, size: 3 }); break; }
  }
  if (!ways.length) for (let t = 0; t < 60; t++) { const p = [focus[0] + r.range(-8, 8), focus[1] + r.range(-8, 8)]; if (open(p, 3)) { ways.push({ kind: "quicksand", at: p, size: 4 }); break; } }
  if (!ways.length) return ["There's no room for a hazard on this map: everything where its features meet is taken."];
  const w = ways[r.int(ways.length)];
  const NOTES = {
    scree: "Loose scree covers the slope up the cliff: a creature crossing it may slide back down.",
    bridge: "The footbridge is rotten: it gives way under a creature's weight, dropping it into the stream.",
    quicksand: "Quicksand lies under a dry-looking crust here: a creature stepping on it sinks.",
    web: "Webs are strung between the trees here, thick enough to hold a creature fast.",
  };
  const NAMES = { scree: "Loose Scree", bridge: "Rotten Footbridge", quicksand: "Quicksand", web: "Webs" };
  features.push({ id: "hazard", type: "region", class: "hazard", trap: w.kind, name: NAMES[w.kind], note: NOTES[w.kind], shape: box(w.at, w.size) });
  if (!w.onWay) taken.push({ at: w.at, r: w.size / 2 + 0.5 });
  return [];
}

/** A story beside a roadside building: its spot off a wall (wall: how far its props keep off any building; out: how far
 * past the main building's wall its spot lies; road, prop and edge: how far its props keep off the road's edge, the
 * yard's props and a rise's face, past the face's own span). */
export const SIDE = { wall: 0.7, out: [1.6, 3.4], road: 1, prop: 1.2, edge: 1.2 };
/** A spot just outside a building's footprint (a ring): a point on its outline, by length, pushed out past the wall. */
function besideWalls(ring, r) {
  const lens = ring.map((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  let s = r.next() * lens.reduce((a, b) => a + b, 0), i = 0;
  while (i < ring.length - 1 && s > lens[i]) s -= lens[i++];
  const p = ring[i], q = ring[(i + 1) % ring.length], L = lens[i] || 1, t = s / L;
  const at = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  let n = [(q[1] - p[1]) / L, -(q[0] - p[0]) / L];
  if (pointInPolygon([at[0] + n[0] * 0.1, at[1] + n[1] * 0.1], ring)) n = [-n[0], -n[1]];
  const d = r.range(...SIDE.out);
  return [at[0] + n[0] * d, at[1] + n[1] * d];
}

/**
 * A brief's stories: one or two, each where it fits (on or by the road for a road story, beside the site for a site's
 * own, else open ground, near where the map's features meet), kept off what's placed and apart. siteAt: the site's
 * middle and reach, { at, r, own, foot }: own the clearances the site keeps for itself, foot its main building (a story
 * beside the site lies just off that building's walls). Adds props, a trail and a story feature; returns
 * notes for any that found no room.
 */
function stories(b, r, W, H, features, taken, free, meets, siteAt = null) {
  const road = features.find((f) => f.type === "road" && f.id === "road");
  const want = b.story === "two" ? 2 : 1, out = [], placed = [];
  const order = r.shuffle(STORIES);
  const near = meets.map((m) => m.at);
  // (the water a story on the road keeps clear of: it lies across the road, so the road's own band can't tell)
  const wet = features.filter((f) => f.type === "water").map((f) => (f.path ? { path: f.path } : { ring: shapeToPolygon(f.shape, f.rot ?? 0) }));
  // (beside the site: just off its main building's walls, its props clear of every building, the road and the yard's props)
  const foot = siteAt?.foot ? shapeToPolygon(siteAt.foot.shape, siteAt.foot.rot ?? 0) : null;
  const walls = features.filter((f) => f.type === "building" && Array.isArray(f.shape)).map((f) => shapeToPolygon(f.shape, f.rot ?? 0));
  const yardProps = features.filter((f) => f.type === "prop" && f.at).map((f) => f.at);
  const offWalls = (p) => !walls.some((w) => pointInPolygon(p, w) || distanceToPath(p, [...w, w[0]]) < SIDE.wall);
  // (nor on a rise's face: the site keeps the cliff off its clearance, which a story beside it may come inside; and no
  // story's props on it)
  const edges = features.filter((f) => f.type === "height" && Array.isArray(f.shape)).map((f) => ({ ring: shapeToPolygon(f.shape, f.rot ?? 0), span: edgeSpan({ drop: f.height ?? 10, style: f.edge ?? "cliff" }) }));
  const offEdges = (p) => !edges.some((e) => distanceToPath(p, [...e.ring, e.ring[0]]) < e.span + SIDE.edge);
  // (the road's own bands among what's kept clear: those laid along its line)
  const roadBands = road ? taken.filter((q) => q.path && q.path.length >= 2 && nearPath(q.path[0], road.path) < 0.3 && nearPath(q.path.at(-1), road.path) < 0.3 && nearPath(road.path[Math.floor(road.path.length / 2)], q.path) < 0.3) : [];
  for (const S of order) {
    if (placed.length >= want) break;
    // (prints across a site would cross its buildings; a road story would lie on a sunken road's banks; a cold camp
    // beside a camp is no story)
    if ((S.road && !road) || (S.road && road.sunken) || (S.tracks && b.site !== "wilderness") || (S.key === "camp" && b.site === "camp") || (S.sites && !S.sites.includes(b.site)) || (S.states && !S.states.includes(b.state)) || (S.nearSite && !siteAt)) continue;
    let spot = null;
    for (let t = 0; t < 80 && !spot; t++) {
      let at, u;
      if (S.road) {
        const i = 1 + r.int(Math.max(1, road.path.length - 2)), a = road.path[i - 1], c = road.path[Math.min(road.path.length - 1, i)];
        const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, k = r.next();
        u = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
        const p = [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k], half = (road.width ?? 15) / 10;
        at = S.on ? p : off(p, u, 0, (r.next() < 0.5 ? -1 : 1) * (half + 2.6));
      } else {
        // (beside the site itself, a little past its reach; else near where the features meet, or anywhere)
        if (S.nearSite && foot) at = besideWalls(foot, r);
        else if (S.nearSite) { const sa = r.next() * 2 * Math.PI, sd = siteAt.r + r.range(0.5, 4); at = [siteAt.at[0] + Math.cos(sa) * sd, siteAt.at[1] + Math.sin(sa) * sd]; }
        else { const base = near.length && r.next() < 0.6 ? near[r.int(near.length)] : null; at = base ? [base[0] + r.range(-9, 9), base[1] + r.range(-9, 9)] : [r.range(4, W - 4), r.range(4, H - 4)]; }
        const a = r.next() * 2 * Math.PI; u = [Math.cos(a), Math.sin(a)];
      }
      if (at[0] < 4 || at[1] < 4 || at[0] > W - 4 || at[1] > H - 4) continue;
      // (on the road: clear of everything but the road; beside it: clear of everything but the road's own band, and
      // that far from its middle; elsewhere clear of all of it; every story clear of water and crossings too, its props
      // spread about it)
      const dry = !wet.some((w) => (w.ring ? pointInPolygon(at, w.ring) || distanceToPath(at, [...w.ring, w.ring[0]]) < 4 : distanceToPath(at, w.path) < 4)) && !features.some((f) => f.type === "crossing" && Math.hypot(at[0] - f.at[0], at[1] - f.at[1]) < 6);
      const half = (road?.width ?? 15) / 10;
      const clear = S.on ? !taken.some((q) => !q.path && Math.hypot(at[0] - q.at[0], at[1] - q.at[1]) < q.r + 3) && !near.some((m) => Math.hypot(at[0] - m[0], at[1] - m[1]) < 6) && dry
        : S.road ? dry && nearPath(at, road.path) >= half + 1.5 && !taken.some((q) => !roadBands.includes(q) && (q.path ? nearPath(at, q.path) < q.half + 2.6 : Math.hypot(at[0] - q.at[0], at[1] - q.at[1]) < q.r + 2.6))
        : S.nearSite && foot ? dry && offWalls(at) && !taken.some((q) => !siteAt.own.has(q) && (q.path ? nearPath(at, q.path) < q.half + SIDE.road : Math.hypot(at[0] - q.at[0], at[1] - q.at[1]) < q.r))
        : free(at, S.room ?? 2.6) && dry;
      if (!clear || placed.some((q) => Math.hypot(at[0] - q[0], at[1] - q[1]) < 10)) continue;
      // (its props laid out first, kept only when none of them lies in or by the water)
      const trial = [];
      S.make(at, u, r, (...a) => trial.push(a), (road?.width ?? 15) / 5);
      if (trial.some(([, p]) => wet.some((w) => (w.ring ? pointInPolygon(p, w.ring) || distanceToPath(p, [...w.ring, w.ring[0]]) < 2 : distanceToPath(p, w.path) < 2)))) continue;
      // (off the road: every prop clear of a rise's face and a sunken road's banks, as the site keeps its own)
      if (!S.road && trial.some(([, p]) => !offEdges(p) || (road?.sunken && nearPath(p, road.path) < half + edgeSpan({ drop: road.sunken, style: "bank" }) + SIDE.edge))) continue;
      // (beside the site: every prop off the walls, the road and the yard's own props)
      // (a sized prop, a wagon, along its whole length: its size in feet, laid along its turn as the plan's check lays it)
      const along = ([, p, rot, ex]) => { if (!ex?.size) return [p]; const len = ex.size / 5, a = (rot * Math.PI) / 180, u = [-Math.sin(a), Math.cos(a)]; return [-0.5, -0.25, 0, 0.25, 0.5].map((k) => [p[0] + u[0] * len * k, p[1] + u[1] * len * k]); };
      if (S.nearSite && foot && trial.flatMap(along).some((p) => !offWalls(p) || !offEdges(p) || (road && nearPath(p, road.path) < half + SIDE.road) || yardProps.some((y) => Math.hypot(p[0] - y[0], p[1] - y[1]) < SIDE.prop))) continue;
      spot = { at, u, trial };
    }
    if (!spot) continue;
    const n = placed.length + 1, id = `story-${n}`;
    let k = 0;
    const add = (cls, p, rot, extra = {}) => features.push({ id: `${id}-${++k}`, type: "prop", class: cls, at: pt(p), rot: Math.round(rot), ...extra });
    for (const a of spot.trial) add(...a);
    if (S.tracks) {
      // (a trail of prints from one side of the map to the other, through the spot, turned until it doesn't walk down
      // a cliff's face (it may climb a ramp); if no way does, along the cliff)
      const faces = features.filter((f) => f.type === "height" && (f.edge ?? "cliff") === "cliff" && Array.isArray(f.shape)).flatMap((f) => {
        const ring = shapeToPolygon(f.shape, f.rot ?? 0), slope = new Set((f.edges ?? []).filter((x) => x.edge && x.edge !== "cliff" && Number.isInteger(x.from) && Number.isInteger(x.to) && x.from >= 0 && x.to >= 0 && x.from < ring.length && x.to < ring.length).flatMap((x) => { const out = []; for (let i = x.from; i !== x.to && out.length < ring.length; i = (i + 1) % ring.length) out.push(i); return out; }));
        return ring.map((p, i) => (slope.has(i) ? null : [p, ring[(i + 1) % ring.length]])).filter(Boolean);
      });
      const reach = Math.max(W, H), endsAt = (a) => [-1, 1].map((sg) => [spot.at[0] + Math.cos(a) * reach * sg, spot.at[1] + Math.sin(a) * reach * sg].map((v, i) => Math.max(-1, Math.min(i ? H + 1 : W + 1, v))));
      // (nor comes within a square of one, so it climbs a ramp clear of its flanks)
      const crosses = (ends) => faces.some((f) => segmentNearPath(ends[0], spot.at, f, 1.2) || segmentNearPath(spot.at, ends[1], f, 1.2));
      const a0 = Math.atan2(spot.u[1], spot.u[0]);
      let ends = null;
      for (let t = 0; t < 12 && !ends; t++) { const e = endsAt(a0 + (t * Math.PI) / 12); if (!crosses(e)) ends = e; }
      if (!ends && faces.length) { const [p, q] = faces.reduce((b, f) => (distanceToPath(spot.at, f) < distanceToPath(spot.at, b) ? f : b)); ends = endsAt(Math.atan2(q[1] - p[1], q[0] - p[0])); }
      ends ??= endsAt(a0);
      features.push({ id: `${id}-trail`, type: "trail", class: "foot", path: [ends[0], spot.at, ends[1]].map(pt) });
    }
    features.push({ id, type: "story", name: S.name, note: S.note, at: pt(spot.at) });
    taken.push({ at: spot.at, r: 3 });
    placed.push(spot.at);
  }
  if (placed.length < want) out.push(`${placed.length ? "Only one story" : "No story"} fits this map: a story needs room clear of the ${b.site === "camp" ? "camp" : b.site === "roadside" ? "building" : "features"}, and some need a road.`);
  return out;
}

/**
 * Scatter by place: full where its place is within near squares (a band kept clear around water and a cliff's
 * face counts in it: litter by woods, rocks by a cliff, brush by
 * water or woods), fading over fade squares beyond to least.
 */
const SCATTER_PLACE = { near: 6, fade: 8, least: 0.15 };
/** How far from a wood's outline a felled log may lie, in squares: past it, open ground has stumps and branches. */
export const LOG_REACH = 2.5;
/** Hills ground: how many smooth hills, how many of them run off the map's sides, and their size (squares across, half). */
const HILLS = { count: 5, off: 2, r: [5, 9] };
const POOL = { r: 3, gap: 0.3, stream: 15, step: 0.5 };
/**
 * How far a pool's middle lies below a cliff's edge of ft feet: the cliff's art on its low side, the gap, the pool's
 * radius, and a step of the stream's path (the pool's width is held from one point of it to the next).
 */
const poolOff = (ft, rad) => edgeSpan({ drop: ft, style: "cliff" }) + POOL.gap + rad + POOL.step;
const GULLY = { depth: 6, least: 9.5 };
const SCATTER_FOCUS = { least: 0.3 };

/**
 * A stream through a pool at P of radius rad: its path through P with points every half square near it, and a width
 * in feet at each point, swelling from the stream's own to the pool's across. Returns { path, widths }.
 */
function poolStream(path, P, rad) {
  const through = poolOn(path, P, rad), out = [through[0]];
  for (let i = 1; i < through.length; i++) {
    const a = through[i - 1], b = through[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const near = nearPath(P, [a, b]) < rad + 1.5, n = near ? Math.max(1, Math.ceil(L / 0.5)) : 1;
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  // (a point's width reaches along the path as well as across it, so its half is no more than its way to the rim: the
  // pool reaches its radius every way)
  const widths = out.map((q) => { const d = Math.hypot(q[0] - P[0], q[1] - P[1]); return Math.round(Math.max(POOL.stream, d < rad ? 10 * Math.min(Math.sqrt(rad * rad - d * d), rad - d) : 0)); });
  return { path: out, widths };
}
/** P moved along y by dy steps until it lies at least need from a line (a cliff's edge winding back toward it). */
function awayFrom(P, line, need, dy) {
  const q = [...P];
  for (let k = 0; k < 40 && nearPath(q, line) < need; k++) q[1] += 0.2 * dy;
  return q;
}
/** A path through P: its points within rad of P dropped and P put where it falls along the path. */
function poolOn(path, P, rad) {
  const kept = path.filter((q) => Math.hypot(q[0] - P[0], q[1] - P[1]) > rad + 0.5);
  let best = 1, bestD = Infinity;
  for (let i = 1; i < kept.length; i++) {
    const d = Math.hypot(kept[i - 1][0] - P[0], kept[i - 1][1] - P[1]) + Math.hypot(kept[i][0] - P[0], kept[i][1] - P[1]) - Math.hypot(kept[i][0] - kept[i - 1][0], kept[i][1] - kept[i - 1][1]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return [...kept.slice(0, best), P, ...kept.slice(best)];
}
/** An open path's corners cut (Chaikin's method, twice), its ends kept. */
function smoothPath(p, times = 2) {
  for (let t = 0; t < times && p.length >= 3; t++) {
    const q = [p[0]];
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], c = p[i];
      if (i > 1) q.push([a[0] * 0.75 + c[0] * 0.25, a[1] * 0.75 + c[1] * 0.25]);
      if (i < p.length - 1) q.push([a[0] * 0.25 + c[0] * 0.75, a[1] * 0.25 + c[1] * 0.75]);
    }
    q.push(p.at(-1));
    p = q;
  }
  return p;
}
/** A path through some points, each stretch cut into pieces about step long nudged across by up to amp, then rounded. */
function through(r, pts, amp = 1, step = 7) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], c = pts[i], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, n = Math.max(1, Math.round(L / step));
    const nx = -(c[1] - a[1]) / L, ny = (c[0] - a[0]) / L;
    for (let k = 1; k <= n; k++) { const t = k / n, j = k < n ? r.range(-amp, amp) : 0; out.push([a[0] + (c[0] - a[0]) * t + nx * j, a[1] + (c[1] - a[1]) * t + ny * j]); }
  }
  return smoothPath(out);
}

/**
 * Cover on open ground: the farthest a square may lie from cover, by the most scatter asked for (a few, some, lots),
 * the most clusters laid, and the props that aren't cover (a branch and a fern are too low).
 */
export const COVER = { gap: { few: 8, some: 6, lots: 5 }, most: 14, low: ["branch", "fern"] };

/** Lays cover where open ground lies far from it (step 8 of briefPlan). free(p, r): whether p is clear of what's laid. */
function coverFill(b, features, taken, free, W, H, r) {
  const kinds = [...(b.rocks !== "none" ? [["boulder", "rock", "boulder"]] : []), ...(b.brush !== "none" ? [["bush"]] : []), ...(b.litter !== "none" ? [["log", "stump"]] : [])];
  if (!kinds.length) return;
  const level = ["lots", "some", "few"].find((l) => [b.rocks, b.brush, b.litter].includes(l)) ?? "few";
  const gap = COVER.gap[level];
  // (what's cover: points to measure from, a wood's or a building's outline sampled every square, inside one is 0)
  const pts = [], inside = [];
  const sample = (ring) => { for (let k = 0; k < ring.length; k++) { const a = ring[k], c = ring[(k + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]))); for (let t = 0; t < n; t++) pts.push([a[0] + ((c[0] - a[0]) * t) / n, a[1] + ((c[1] - a[1]) * t) / n]); } };
  for (const f of features) {
    if (f.type === "prop" && Array.isArray(f.at) && !COVER.low.includes(f.class)) pts.push(f.at);
    else if ((f.type === "area" && f.class === "woods") || f.type === "building") { const ring = shapeToPolygon(f.shape, f.rot ?? 0); if (ring.length >= 3) { inside.push(ring); sample(ring); } }
    else if (f.type === "height" && f.edge === "cliff" && Array.isArray(f.shape)) sample(f.shape);
  }
  const distTo = (p) => (inside.some((ring) => pointInPolygon(p, ring)) ? 0 : Math.min(Infinity, ...pts.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]))));
  // (a log only by the woods, as the scatter's: elsewhere a stump)
  const woods = features.filter((f) => f.type === "area" && f.class === "woods").map((f) => shapeToPolygon(f.shape, f.rot ?? 0)).filter((ring) => ring.length >= 3);
  const nearWoods = (p) => woods.some((ring) => pointInPolygon(p, ring) || distanceToPath(p, [...ring, ring[0]]) <= LOG_REACH);
  const open = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = [x + 0.5, y + 0.5]; if (free(p, 0.5)) open.push(p); }
  for (let n = 0; n < COVER.most; n++) {
    let far = null, farD = gap;
    for (const p of open) { const d = distTo(p); if (d > farD) { farD = d; far = p; } }
    if (!far) return;
    const set = kinds[n % kinds.length];
    let laid = 0;
    for (let k = 0; k < 12 && laid < 2 + (r.chance(0.5) ? 1 : 0); k++) {
      const q = laid ? [far[0] + r.range(-1.6, 1.6), far[1] + r.range(-1.6, 1.6)] : far;
      if (!free(q, 0.6)) continue;
      const pick = r.pick(set), cls = pick === "log" && !nearWoods(q) ? "stump" : pick;
      features.push({ id: `cover-${n + 1}-${laid + 1}`, type: "prop", class: cls, at: pt(q), rot: Math.round(r.next() * 360) });
      taken.push({ at: q, r: cls === "log" ? 1.2 : 0.7 });
      pts.push(q);
      laid++;
    }
    // (a spot nothing would go on is dropped from the open ground, so the next farthest is tried)
    if (!laid) open.splice(open.indexOf(far), 1);
  }
}

/** How far past the map's edges a cliff's outline runs, in squares (its corners rounded off the map). */
const CLIFF_OFF = 6;

/** A ramp up a cliff with no road: its half width along the edge in squares (its slope runs about five squares out). */
const WAY = { hw: 2, apart: 10 };

/**
 * A cliff's outline from its edge line (left to right, past both map edges) and its ways up, each { x, hw, gully,
 * depth }: a ramp, a stretch of the edge 2 hw wide made a slope, or a gully, a notch depth squares into the high
 * ground with a slope across its head. top: the high ground above the line (it runs off the map's top), else below.
 * Returns { shape, edges (the slope stretches, by the outline's point numbers), line (the edge as drawn) }.
 */
function cliffShape(edge, ways, top, W, H) {
  const yAt = (x) => roadAt(edge, x).p[1], d = top ? -1 : 1;
  const sorted = [...ways].sort((a, b) => a.x - b.x);
  const within = (x) => sorted.some((w) => x >= w.x - w.hw && x <= w.x + w.hw);
  const parts = edge.filter((p) => !within(p[0])).map((p) => ({ x: p[0], pts: [p], slope: null }));
  for (const w of sorted) {
    const x0 = w.x - w.hw, x1 = w.x + w.hw, A = [x0, yAt(x0)], B = [x1, yAt(x1)], hy = yAt(w.x) + d * (w.depth ?? GULLY.depth);
    const pts = w.gully ? [A, [x0 + 0.4, hy], [x1 - 0.4, hy], B] : [A, B];
    // (the slope: A to B for a ramp, across the gully's head)
    parts.push({ x: x0, pts, slope: w.gully ? 1 : 0 });
  }
  parts.sort((a, b) => a.x - b.x);
  const line = [], stretches = [];
  for (const p of parts) { if (p.slope !== null) stretches.push(line.length + p.slope); line.push(...p.pts); }
  // (the line carried on level past both map edges, and the outline's far corners well off the map, so the rounding of
  // its corners never reaches onto it)
  const O = CLIFF_OFF, run = [[-O, line[0][1]], ...line, [W + O, line.at(-1)[1]]], n = run.length;
  // (along the top the line runs reversed in the outline, its point j the outline's 2 + n - 1 - j; along the foot it
  // runs forward, its point j the outline's 1 + j; the line's own points are one on in the run)
  const shape = top ? [[-O, -O], [W + O, -O], ...run.slice().reverse()] : [[-O, H + O], ...run, [W + O, H + O]];
  const edges = stretches.map((j) => j + 1).map((j) => (top ? { from: 2 + n - 1 - (j + 1), to: 2 + n - 1 - j, edge: "slope" } : { from: 1 + j, to: 2 + j, edge: "slope" }));
  return { shape, edges, line };
}

/**
 * More ways up a cliff: one when it has none, two in all on a map 40 squares or more wide, each a ramp at least
 * WAY.apart squares from the others (the second as far from them as it can be), where ok(foot, x, top) says the ground at
 * its foot is clear. cliff: { feature, edge, top, ways }, its feature's shape and edges rebuilt. Returns the ways added.
 */
function moreWays(cliff, W, H, r, ok) {
  const want = W >= 40 ? 2 : 1, added = [];
  const yAt = (x) => roadAt(cliff.edge, x).p[1], d = cliff.top ? 1 : -1;
  for (let k = cliff.ways.length; k < want; k++) {
    const xs = [];
    for (let x = 4; x <= W - 4; x += 0.5) {
      const foot = [x, yAt(x) + d * 3];
      if (foot[1] < 1 || foot[1] > H - 1) continue;
      const far = Math.min(Infinity, ...cliff.ways.map((w) => Math.abs(w.x - x)));
      // (its top: a little way onto the high ground, kept clear too)
      if (far < Math.max(WAY.apart, cliff.ways.length ? W * 0.3 : 0) || !ok(foot, x, [x, yAt(x) - d * 1.5])) continue;
      xs.push({ x, foot, far });
    }
    if (!xs.length) break;
    const best = cliff.ways.length ? xs.reduce((a, b) => (b.far > a.far ? b : a)) : r.pick(xs);
    const w = { x: best.x, hw: WAY.hw, gully: false, foot: best.foot };
    cliff.ways.push(w);
    added.push(w);
  }
  if (added.length) {
    const { shape, edges } = cliffShape(cliff.edge, cliff.ways, cliff.top, W, H);
    cliff.feature.shape = shape.map(pt);
    if (edges.length) cliff.feature.edges = edges;
  }
  return added;
}

/** How a roadside building's or a camp's road is composed, by the seed: the odds of each way, and how far along the map
 * (a share of its width) a fork or a bend comes. */
export const ROAD_COMPOSE = { straight: 0.2, fork: 0.45, bend: 0.35, at: [0.66, 0.78] };

/**
 * A roadside building's or a camp's road composed past its site (which stands above the road, about two fifths along
 * it): straight across; with a track forking off it down off the map's foot, about seven tenths along; or bending down
 * off the foot there. main: the road as it would run straight across. Returns { main, second, arrangement, at } (at:
 * where the fork or the bend is, null when straight).
 */
function composeRoad(r, main, W, H) {
  const odds = ROAD_COMPOSE, roll = r.next();
  const arrangement = roll < odds.straight ? "straight" : roll < odds.straight + odds.fork ? "fork" : "bend";
  if (arrangement === "straight") return { main, second: null, arrangement, at: null };
  const fx = W * r.range(...odds.at), F = roadAt(main, fx).p;
  // (down to the foot, wandering a little, its last point past the map's edge)
  const down = (from) => smoothPath([from, [from[0] + r.range(-2, 2), (from[1] + H) / 2], [from[0] + r.range(-3, 3), H + 2]]);
  if (arrangement === "fork") return { main, second: down(F), arrangement, at: F };
  const left = main.filter((q) => q[0] < fx - 3);
  return { main: smoothPath([...left, [fx - 0.5, F[1]], ...down([fx, F[1]]).slice(1)]), second: null, arrangement, at: F };
}

/**
 * A wilderness's road, cliff and stream composed around a focus about a third along the map, the whole
 * map turned or mirrored later:
 *   - the road straight across, on a diagonal, bending off the map's top or foot, forking there, or crossed by a
 *     second road; with a cliff it always climbs it (a fork, a crossing or a bend going up), by a ramp (a stretch of the
 *     cliff's edge a slope) or a gully (a notch into the high ground with a slope at its head);
 *   - the cliff along the map's top, deep enough to leave room under it;
 *   - the stream down the map, rising on the cliff and falling over its edge into a pool, then crossing the road (a
 *     footbridge) at the focus, or past a fork's or a crossing's second road; the pool is the stream widened; a pond
 *     asked for is the pool made bigger, or a pool on the stream.
 * Returns { road, features, taken, meets: [{ kind, at }], pond (whether the pond is made) }; noRoom(what) says what
 * was left out.
 */
function composeWild(b, base, W, H, has, noRoom) {
  const out = { road: null, features: [], taken: [], meets: [], pond: false };
  const r = base.fork("focus");
  const sunken = has("sunken") && !SITE_LACKS[b.site]?.sunken;
  const wantRoad = has("road") || sunken, wantStream = has("stream"), wantCliff = has("cliff"), sheer = has("sheer");
  const fx = W * r.range(0.3, 0.4);
  const width = b.along?.cls === "highway" ? ROAD_FT.highway : ROAD_FT.track, half = width / 10, band = half + 0.8 + (sunken ? 1 : 0);
  const roadY = wantCliff ? H * r.range(0.6, 0.68) : H * r.range(0.42, 0.6);
  // (a sunken road runs straight or on a diagonal: a second road would meet its cut at its bank, and its cut can't climb
  // a cliff)
  // (with a sheer cliff a road never climbs it: no crossing, and a fork or a bend leaves by the map's foot)
  // (one of a set's roads runs on to the next map: never a bend off its top or foot)
  const arrangement = wantRoad ? r.fork("arrangement").pick(b.along ? (wantCliff && !sheer ? ["fork", "crossing"] : sheer ? ["straight", "diagonal", "fork"] : ["straight", "diagonal", "fork", "crossing"]) : sunken ? ["straight", "diagonal"] : sheer ? ["straight", "diagonal", "bend", "fork"] : wantCliff ? ["fork", "crossing", "bend"] : ["straight", "diagonal", "bend", "fork", "crossing"]) : null;
  // (a fork's or a bend's road leaves by the map's top, up the cliff when there's one, else by a coin)
  const up = !sheer && ((wantCliff && !sunken) || r.fork("up").chance(0.5));
  // (where the stream crosses the road: at the focus, or past a fork's or a crossing's second road)
  // (a set's road keeps its bridges well in from the map's edges, where the next map's road must meet it)
  const sx = Math.min(W - (b.along ? ALONG_EDGE : 4), arrangement === "fork" || arrangement === "crossing" ? fx + r.range(7, 11) : fx);
  const bendX = Math.min(W - 5, fx + r.range(6, 10));

  // The cliff's edge along the map's top, room left under it for a pool over the road
  const rc = base.fork("cliff");
  let edge = null, depth = 0, gully = false, cliffFt = 0;
  if (wantCliff) {
    cliffFt = 5 * rc.int(3) + 15;
    const roomAbove = (wantRoad ? roadY - band - 1 : H * 0.75) - (wantStream ? poolOff(cliffFt, POOL.r) + POOL.r + 1 : 3);
    depth = Math.min(H * rc.range(0.24, 0.32), roomAbove);
    if (depth < 3.5) noRoom("a cliff");
    else {
      edge = wander(rc, depth, W, Math.max(0.5, Math.min(1.4, depth - 3.5)));
      gully = wantRoad && !sunken && !sheer && depth >= GULLY.least && rc.fork("gully").chance(0.5);
    }
  }
  const yE = (x) => roadAt(edge, x).p[1];
  // (a way up the cliff at x: straight through its edge, so a ramp or a gully can take it; without one, off the top)
  const rr = base.fork("road");
  // (a gully's walls stand clear of the road by their art's reach into it)
  const hw = (b.along ? ROAD_FT.track / 10 : half) + (gully ? 0.7 + edgeSpan({ drop: cliffFt, style: "cliff" }) : 1.5);
  const upTo = (x, from) => edge ? [[x, Math.min(yE(x) + 5.5, from[1] - 1)], [x, yE(x) - (gully ? GULLY.depth + 1.5 : 3.5)], [x + rr.range(-2, 2), -2]] : [[x + rr.range(-3, 3), from[1] / 2], [x + rr.range(-3, 3), -2]];
  const downTo = (x, from) => [[x + rr.range(-3, 3), (from[1] + H) / 2], [x + rr.range(-3, 3), H + 2]];

  // The road (and a second: a fork's branch, a crossing road)
  let main = null, second = null, climb = null;
  if (wantRoad) {
    const straight = () => toEnds(wander(rr, roadY, W, 1.4), b.along?.ends, W);
    if (arrangement === "straight") main = straight();
    else if (arrangement === "diagonal") {
      let k = ((H * rr.range(0.3, 0.5)) / W) * (rr.chance(0.5) ? 1 : -1);
      const ends = () => [roadY - k * (fx + 2), roadY + k * (W + 2 - fx)];
      while (ends().some((y) => y < 3 || y > H - 3)) k *= 0.85;
      const [yA, yB] = ends();
      main = toEnds(through(rr, [[-2, yA], [fx, roadY], [W + 2, yB]], 1.2), b.along?.ends, W);
    } else if (arrangement === "bend") {
      const left = straight().filter((p) => p[0] < bendX - 3), last = left.at(-1);
      main = smoothPath([...left, [bendX - 0.5, last[1]], ...(up ? upTo(bendX, [bendX, last[1]]) : downTo(bendX, [bendX, last[1]]))]);
      if (up && edge) climb = main;
    } else {
      main = straight();
      const F = roadAt(main, fx).p;
      second = arrangement === "fork" ? smoothPath([F, ...(up ? upTo(fx, F) : downTo(fx, F))]) : smoothPath([...upTo(fx, F).reverse(), F, ...downTo(fx, F)]);
      if (edge) climb = second;
    }
    const cls = b.along?.cls ?? "track";
    out.road = { path: main, cls, width };
    out.features.push({ id: "road", type: "road", class: cls, surface: "dirt", width, path: main.map(pt), ruts: true, ...(sunken ? { sunken: SUNKEN_FT } : {}) });
    out.taken.push({ path: main, half: band });
    if (second) {
      // (a branch off a set's highway is a track)
      const w2 = b.along ? ROAD_FT.track : width;
      out.features.push({ id: "road-2", type: "road", class: "track", surface: "dirt", width: w2, path: second.map(pt), ruts: true });
      out.taken.push({ path: second, half: w2 / 10 + 0.8 });
      out.meets.push({ kind: arrangement, at: roadAt(main, fx).p });
    } else if (arrangement === "bend") out.meets.push({ kind: "bend", at: [bendX, roadAt(main, bendX - 1).p[1]] });
  }

  // The cliff, its edge with a ramp or a gully where the road climbs it
  if (edge) {
    const hit = climb && crossingOf(climb, edge);
    const ways = hit ? [{ x: hit[0], hw, gully, depth: GULLY.depth, foot: hit }] : [];
    if (hit) out.meets.push({ kind: gully ? "gully" : "ramp", at: hit });
    const { shape, edges, line } = cliffShape(edge, ways, true, W, H);
    const feature = { id: "cliff", type: "height", name: "The Cliff", height: cliffFt, edge: "cliff", shape: shape.map(pt), ...(edges.length ? { edges } : {}), ...(sheer ? { sheer: true } : {}) };
    out.features.push(feature);
    out.cliff = { feature, edge, top: true, ways };
    out.taken.push({ path: line, half: 2.5, cliff: true });
    for (let x = 0; x <= W; x += 2) out.taken.push({ at: [x, depth * 0.5], r: depth * 0.5 + 0.5, cliff: true });
    edge = line;
  }

  // The stream, down the map through the focus
  if (wantStream) {
    const rs = base.fork("stream");
    const S = main ? roadAt(main, sx).p : [sx, H * rs.range(0.5, 0.65)];
    let pts, pool = null, poolR = POOL.r;
    if (edge) {
      // (falling over the edge clear of the climbing road's ramp or gully, into a pool when there's room over the road)
      const ramp = out.meets.find((m) => m.kind === "ramp" || m.kind === "gully");
      let xE = sx + rs.range(-1.5, 1.5);
      if (ramp && Math.abs(xE - ramp.at[0]) < hw + POOL.r + 2.5) xE = ramp.at[0] + Math.sign(xE - ramp.at[0] || 1) * (hw + POOL.r + 2.5);
      xE = Math.max(3, Math.min(W - 3, xE));
      if (has("pond")) poolR = POOL.r * 1.3;
      const room = (R) => { const P = awayFrom([xE, yE(xE) + poolOff(cliffFt, R)], edge, poolOff(cliffFt, R), 1); return P[1] + R + 0.8 < (main ? S[1] - band : H - 1) ? P : null; };
      pool = room(poolR) ?? (poolR > POOL.r ? room((poolR = POOL.r)) : null);
      pts = [[xE + rs.range(-2, 2), -2], [xE, yE(xE) - 2], ...(pool ? [pool] : [[xE, yE(xE) + 2]]), ...(main ? [S] : []), [sx + rs.range(-4, 4), H + 2]];
    } else pts = [[sx + rs.range(-4, 4), -2], ...(main ? [S] : [[sx, H / 2]]), [sx + rs.range(-4, 4), H + 2]];
    let path = through(rs, pts, 0.9);
    // (a pond asked for with no cliff to fall from lies on the stream, clear of the road)
    if (!edge && has("pond")) {
      const R = rs.range(3.2, 4.2);
      const at = path.filter((p) => p[1] > R + 1.5 && p[1] < H - R - 1.5 && p[0] > R + 1 && p[0] < W - R - 1 && (!main || nearPath(p, main) > band + R + 2) && (!second || nearPath(p, second) > half + R + 2));
      if (at.length) { pool = rs.pick(at); poolR = R; }
    }
    const w = pool ? poolStream(path, pool, poolR) : null;
    if (w) path = w.path;
    out.features.push({ id: "stream", type: "water", class: "stream", path: path.map(pt), ...(w ? { widths: w.widths } : {}) });
    out.taken.push({ path, half: 2.4 });
    if (pool) {
      out.taken.push({ at: pool, r: poolR + 1 });
      out.pond = has("pond");
      out.pool = pool;
    }
    const fall = edge && crossingOf(path, edge);
    if (fall) out.meets.push({ kind: "fall", at: fall });
    [main, second].filter(Boolean).forEach((road, k) => {
      const at = crossingOf(road, path);
      if (!at) return;
      // (a set's highway crosses on a bridge, as a roadside's does; a track or a branch on a footbridge)
      out.features.push({ id: k ? "crossing-2" : "crossing", type: "crossing", class: !k && b.along?.cls === "highway" ? "bridge" : "footbridge", at: pt(at) });
      out.meets.push({ kind: "crossing", at });
    });
  }
  // (two or more of them asked for and none meeting: said)
  if ([wantRoad, wantStream, !!edge].filter(Boolean).length >= 2 && !out.meets.some((m) => ["ramp", "gully", "fall", "crossing"].includes(m.kind)))
    out.notes = [sheer && edge && !wantStream ? "A sheer cliff has no way up, so the road keeps below it." : sunken && edge && !wantStream ? "A sunken road can't climb a cliff, so the road and the cliff run apart." : `The ${[wantRoad && "road", wantStream && "stream", edge && "cliff"].filter(Boolean).join(" and the ")} couldn't be brought together on a ${b.size} map, so they run apart.`];
  return out;
}

/** A road's path across the map at about y, wandering by amp, from past its left edge to past its right. */
function wander(r, y, W, amp) {
  const pts = [], n = Math.max(3, Math.round(W / 9));
  for (let i = 0; i <= n; i++) pts.push([-2 + ((W + 4) * i) / n, y + (i === 0 || i === n ? 0 : r.range(-amp, amp))]);
  return pts;
}
/** The same down the map at about x. */
function wanderDown(r, x, H, amp) {
  const pts = [], n = Math.max(3, Math.round(H / 8));
  for (let i = 0; i <= n; i++) pts.push([x + (i === 0 || i === n ? 0 : r.range(-amp, amp)), -2 + ((H + 4) * i) / n]);
  return pts;
}
/** How far a point lies from a path. */
function nearPath(p, path) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], c = path[i], dx = c[0] - a[0], dy = c[1] - a[1], L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    best = Math.min(best, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t));
  }
  return best;
}
/** The points a site's features cover, for keeping the cliff and the water clear: every square of a building's
 * footprint (its corners and edges too), a prop's place. */
function pointsOf(feats) {
  const out = [];
  for (const f of feats) {
    // (a tree village's and a cliff's dwellings' areas cover the map: their sites give their own points)
    if (f.type === "area" && (f.class === "grove" || f.class === "dwellings" || f.class === "arena")) continue;
    // (a wagon or a cart reaches farther from its middle than the rest)
    if (f.type === "prop") out.push([f.at[0], f.at[1], f.class === "wagon" || f.class === "cart" ? 2 : 0]);
    else if (Array.isArray(f.shape)) {
      const xs = f.shape.map((q) => q[0]), ys = f.shape.map((q) => q[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      for (let x = x0; x <= x1 + 1e-9; x += Math.max(0.5, (x1 - x0) / Math.ceil(x1 - x0 || 1))) for (let y = y0; y <= y1 + 1e-9; y += Math.max(0.5, (y1 - y0) / Math.ceil(y1 - y0 || 1))) out.push([x, y]);
    }
  }
  return out;
}
/** Where two paths first cross, or null. */
function crossingOf(a, b) {
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const p = a[i - 1], q = a[i], s = b[j - 1], t = b[j];
    const d = (q[0] - p[0]) * (t[1] - s[1]) - (q[1] - p[1]) * (t[0] - s[0]);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((s[0] - p[0]) * (t[1] - s[1]) - (s[1] - p[1]) * (t[0] - s[0])) / d, v = ((s[0] - p[0]) * (q[1] - p[1]) - (s[1] - p[1]) * (q[0] - p[0])) / d;
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
  }
  return null;
}
/** The road's point and direction at x (its path runs left to right). */
/**
 * A way down: a cave's mouth or a mine's adit cut into the cliff's foot, facing its low ground, clear of its
 * ways up, the water, the site and the map's edges; a stair down in open ground, square to the map. Pushes the feature
 * (id way-down, type entrance) and what it takes; returns what couldn't be made, said.
 */
function wayDown(b, r, W, H, features, taken, cliff, askedCliff = true) {
  const kind = b.entrance, word = { cave: "cave's mouth", adit: "mine's adit", stair: "stair down" }[kind];
  const name = { cave: "Cave Mouth", adit: "Mine Adit", stair: "Stair Down" }[kind];
  // (clear of what's taken but the cliff's own room, which a mouth is cut into)
  const clear = (p, pad) => p[0] > 2 && p[1] > 2 && p[0] < W - 2 && p[1] < H - 2 && !taken.some((t) => !t.cliff && (t.path ? nearPath(p, t.path) < t.half + pad : Math.hypot(p[0] - t.at[0], p[1] - t.at[1]) < t.r + pad));
  if (kind === "stair") {
    for (let k = 0; k < 300; k++) {
      const p = [r.range(4, W - 4), r.range(4, H - 4)];
      if (!clear(p, 2.6)) continue;
      features.push({ id: "way-down", type: "entrance", class: "stair", name, at: pt(p), rot: 90 * r.int(4), width: 2 });
      taken.push({ at: p, r: 2.6 });
      return [];
    }
    return [`There's no room in open ground for the stair down on this ${b.size} map, so there's no way down: a bigger one may have room.`];
  }
  const w = kind === "cave" ? 3 : 2;
  // (no cliff, as when the site leaves no room for one: cut into a knoll of rock in open ground, the layout's)
  if (!cliff) {
    for (let k = 0; k < 300; k++) {
      const p = [r.range(5, W - 5), r.range(5, H - 5)];
      if (!clear(p, w / 2 + 2.6)) continue;
      features.push({ id: "way-down", type: "entrance", class: kind, name, at: pt(p), rot: 90 * r.int(4), width: w });
      taken.push({ at: p, r: w / 2 + 2.6 });
      return [`With no cliff on the map, the ${word} is cut into a knoll of rock.`];
    }
    return [`There's no room for the ${word} on this ${b.size} map, so there's no way down: a bigger one may have room.`];
  }
  const face = edgeSpan({ drop: cliff.feature.height ?? 20, style: "cliff" }), low = cliff.top ? 1 : -1;
  const xs = r.shuffle(Array.from({ length: Math.max(0, Math.floor((W - 8) * 2)) + 1 }, (_, k) => 4 + k / 2));
  for (const x of xs) {
    const e = roadAt(cliff.edge, x).p, a = roadAt(cliff.edge, x - 0.5).p, c = roadAt(cliff.edge, x + 0.5).p;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, t = [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
    let n = [-t[1], t[0]];
    if (n[1] * low < 0) n = [-n[0], -n[1]];
    const front = [e[0] + n[0] * (face + 1.2), e[1] + n[1] * (face + 1.2)];
    if (!clear(front, 1.6)) continue;
    // (both sides of the opening at the face's foot clear too: no way up's flank or the stream beside it)
    if (![-1, 1].every((s) => clear([e[0] + t[0] * s * (w / 2 + 0.6) + n[0] * face, e[1] + t[1] * s * (w / 2 + 0.6) + n[1] * face], 0.4))) continue;
    const rot = r2((((Math.atan2(-n[0], n[1]) * 180) / Math.PI) % 360 + 360) % 360);
    features.push({ id: "way-down", type: "entrance", class: kind, name, at: pt(e), rot, width: w });
    taken.push({ at: front, r: 2 }, { at: [e[0] + n[0] * face * 0.5, e[1] + n[1] * face * 0.5], r: w / 2 + 0.6 });
    return askedCliff ? [] : [`A ${word} is cut into the foot of a cliff, so the map has one.`];
  }
  return [`There's no room along the cliff's foot for the ${word} clear of its ways up and the water on this ${b.size} map, so there's no way down: a bigger one may have room.`];
}

/**
 * A road bent to meet a set's neighbors: moved up or down along its length, by a share that runs from all
 * of the change at the map's west edge to all of it at the east edge, so it crosses the west edge at ends[0] and the
 * east edge at ends[1], level from a square and a half inside each edge to its end past the map. The same road when there are no ends.
 */
function toEnds(path, ends, W) {
  if (!Array.isArray(ends) || path.length < 2) return path;
  // (its height where it crosses the map's west and east edges, x 0 and W, made the ends; moved by a share along x)
  const yAt = (x) => { for (let k = 1; k < path.length; k++) { const [ax, ay] = path[k - 1], [bx, by] = path[k]; if ((ax - x) * (bx - x) <= 0 && ax !== bx) return ay + ((by - ay) * (x - ax)) / (bx - ax); } return x <= path[0][0] ? path[0][1] : path.at(-1)[1]; };
  const a = ends[0] - yAt(0), c = ends[1] - yAt(W);
  // (a point exactly on each edge, and the road level past it, so the drawn curve crosses the edge where the next
  // map's does)
  // (level for a square and a half inside each edge too, so smoothing the road, or straightening it at a bridge near
  // the edge, doesn't move where it crosses)
  const inside = path.filter(([x]) => x > 2.5 && x < W - 2.5).map(([x, y]) => { const t = x / (W || 1); return [x, y + a * (1 - t) + c * t]; });
  return [[path[0][0] < 0 ? path[0][0] : -2, ends[0]], [0, ends[0]], [1.5, ends[0]], ...inside, [W - 1.5, ends[1]], [W, ends[1]], [path.at(-1)[0] > W ? path.at(-1)[0] : W + 2, ends[1]]];
}

function roadAt(path, x) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], c = path[i];
    if (x >= a[0] && x <= c[0]) {
      const t = (x - a[0]) / (c[0] - a[0] || 1), L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      return { p: [x, a[1] + (c[1] - a[1]) * t], u: [(c[0] - a[0]) / L, (c[1] - a[1]) / L] };
    }
  }
  return { p: [x, path[0][1]], u: [1, 0] };
}
/**
 * Woods all around an oval clearing: two pieces (above and below), each a simple shape from past the map's edge to
 * the clearing's wandering rim.
 */
function ring(r, c, rx, ry, W, H) {
  // (the rim's points: 0 to its right, 6 below, 12 to its left, 18 above; y runs down)
  // (kept inside the map, so the two pieces' shapes stay simple)
  const rim = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * 2 * Math.PI, k = r.range(0.85, 1.15); return [Math.min(W - 0.5, Math.max(0.5, c[0] + Math.cos(a) * rx * k)), Math.min(H - 0.5, Math.max(0.5, c[1] + Math.sin(a) * ry * k))]; });
  const above = [rim[0], ...rim.slice(12).reverse()], below = rim.slice(0, 13);
  return [
    [[-2, -2], [W + 2, -2], [W + 2, rim[0][1]], ...above.slice(0, -1), rim[12], [-2, rim[12][1]]],
    [[-2, H + 2], [W + 2, H + 2], [W + 2, rim[0][1]], ...below, [-2, rim[12][1]]],
  ];
}

/**
 * What a brief's site can have below it: { sewers, building } (a town's or city's street a sewer; a temple's or
 * shrine's crypt, a manor's or mansion's cellar and attic, as the street's notable building or the roadside one).
 * belowNotes: what a brief's Below asks for that its site can't have, said: a sewer is under a town's or city's street; a crypt is a
 * temple's or a shrine's, a cellar and attic a manor's or a mansion's.
 */
export function belowFits(b) {
  const use = b.site === "street" ? STREET_NOTABLE[b.street?.quarter] ?? "inn" : b.site === "roadside" ? BUILDINGS[b.building?.use]?.use : null;
  return { sewers: b.site === "street" && (b.street?.place === "town" || b.street?.place === "city"), building: (b.site === "street" || b.site === "roadside") && !!BELOW_OF[use] };
}

function belowNotes(b, input = {}) {
  const out = [], want = b.below ?? "none";
  if (b.site !== "street" && b.site !== "roadside" && BRIEF.below.includes(input?.below) && input.below !== "none") return [`What's below the map is for a street or a roadside building, so this ${b.site} map has none.`];
  if (want === "none") return out;
  const sewers = want === "sewers" || want === "both", building = want === "building" || want === "both";
  if (b.site !== "street" && b.site !== "roadside") return [`What's below the map is for a street or a roadside building, so this ${b.site} map has none.`];
  if (sewers && b.site === "roadside") out.push("A roadside building has no sewer under it.");
  if (sewers && b.site === "street" && b.street.place !== "town" && b.street.place !== "city") out.push(`A ${b.street.place}'s street has no sewer under it: sewers are a town's or a city's.`);
  const use = b.site === "street" ? STREET_NOTABLE[b.street.quarter] ?? "inn" : BUILDINGS[b.building.use]?.use;
  // (named as the GM picked it: a roadside's by its choice's label, "a watchtower", "a farmstead")
  const said = b.site === "roadside" ? BRIEF_LABELS.use[b.building.use]?.toLowerCase() ?? use : use;
  if (building && !BELOW_OF[use]) out.push(`Its ${b.site === "street" ? "quarter's notable building" : "building"} is ${/^[aeiou]/.test(said) ? "an" : "a"} ${said}: only a temple or a shrine has a crypt, and a manor a cellar and attic, so nothing is added under it.`);
  return out;
}

/** What a building has under it (and over it) when a brief asks for the building's below: a temple's crypt, a manor's cellar and attic. */
const BELOW_OF = { shrine: { crypt: true }, chapel: { crypt: true }, temple: { crypt: true }, mansion: { cellar: true, attic: true } };

/** A roadside building's props: an inn's wagon and barrels and well, a farm's cart, a smithy's barrels and crates. */
const PROPS = { inn: ["wagon", "barrel", "barrel", "well"], farmstead: ["cart", "barrel", "crate"], smithy: ["barrel", "crate", "crate"], shrine: [], watchtower: ["crate", "barrel"], manor: ["cart", "well"] };
/**
 * Its yard things, against its end walls: an inn's woodpile, trough and hay for the horses, a farm's hay, sacks
 * and woodpile, a smithy's woodpile, quench trough and sacks of charcoal, a watchtower's woodpile and stores.
 */
const YARD = { inn: ["firewood", "trough", "hay"], farmstead: ["hay", "hay", "sacks", "firewood"], smithy: ["firewood", "trough", "sacks"], shrine: [], watchtower: ["firewood", "sacks"], manor: ["firewood"] };

/** A roadside site: the building set back above the road, square to it, its outbuildings along beside it, a few props. */
function roadside(b, r, W, H, road, features, taken) {
  const B = BUILDINGS[b.building.use], [len, dep] = B.dims[b.building.size];
  const path = road?.path ?? wander(r, H * 0.66, W, 1.4);
  const at = roadAt(path, W * r.range(0.36, 0.46)), u = at.u, n = [u[1], -u[0]]; // (n: away from the road, upward)
  // (set back farther where a wagon or a cart stands in front: they're long, and need room from the walls and the road)
  const wheeled = (PROPS[b.building.use] ?? []).some((p) => p === "wagon" || p === "cart");
  // (as far as the map's top edge allows: on a small map the building keeps on it, and a wagon may find no room)
  const rot = r2((Math.atan2(u[1], u[0]) * 180) / Math.PI), th = (rot * Math.PI) / 180;
  const base = (road ? road.width / 10 : 2) + 3.5 + dep / 2, halfY = (Math.abs(Math.sin(th)) * len + Math.abs(Math.cos(th)) * dep) / 2;
  const room = n[1] < 0 ? (at.p[1] + n[1] * base - halfY - 0.6) / -n[1] : 1.5;
  const back = base + (wheeled ? Math.min(1.5, Math.max(0, room)) : 0);
  const c = add(at.p, mul(n, back));
  const rect = (cx, cy, l, d) => [[cx - l / 2, cy - d / 2], [cx + l / 2, cy - d / 2], [cx + l / 2, cy + d / 2], [cx - l / 2, cy + d / 2]].map(pt);
  const id = b.building.use;
  const name = b.building.name || (b.building.use === "inn" ? innName(r) : "");
  // (under it, asked: a shrine's crypt, a manor's cellar and attic)
  const under = BELOW_OF[B.use] && (b.below === "building" || b.below === "both") ? BELOW_OF[B.use] : {};
  features.push({ id, type: "building", use: B.use, roof: B.roof, ...under, ...(B.tower ? { tower: true, height: 30 } : {}), rot, ...(name ? { name } : {}), ...(b.building.rooms ? { rooms: b.building.rooms } : {}), ...(b.building.floors !== null ? { floors: b.building.floors } : {}), ...(b.building.cellar !== null ? { cellar: b.building.cellar } : {}), ...(b.building.upstairs ? { upstairs: b.building.upstairs } : {}), ...(b.building.cellarRooms ? { cellarRooms: b.building.cellarRooms } : {}), shape: rect(c[0], c[1], len, dep) });
  taken.push({ at: c, r: Math.hypot(len, dep) / 2 + 3 });
  // (outbuildings to its right along the road, a gap between)
  let x = len / 2 + 3;
  for (const [k, o] of B.out.entries()) {
    const [ol, od] = o.dims, oc = add(c, add(mul(u, x + ol / 2), mul(n, (od - dep) / 2)));
    if (oc[0] + ol / 2 > W - 1) break;
    features.push({ id: `${id}-out${k + 1}`, type: "building", use: o.use, roof: B.roof === "slate" ? "wood-shingle" : B.roof, rot, ...(o.name ? { name: o.name } : {}), shape: rect(oc[0], oc[1], ol, od) });
    taken.push({ at: oc, r: Math.hypot(ol, od) / 2 + 2 });
    x += ol + 3;
  }
  // (a few props by it, PROPS)
  const placed = [];
  for (const [k, cls] of (PROPS[b.building.use] ?? []).entries()) {
    // (in front, between the buildings and the road, clear of the middle of the front where the door and its path are,
    // and of each other)
    // (a wagon or a cart, 3 to 6 squares long with its shafts as its art draws it, lying along the front: its middle 2
    // squares out from the walls at the least, and as far from the road and the rest)
    const big = cls === "wagon" || cls === "cart", out = big ? [-dep / 2 - 3, -dep / 2 - 2] : [-dep / 2 - 2.5, -dep / 2 - 1];
    for (let t = 0; t < 30; t++) {
      const along = r.range(-len / 2 - 4, len / 2 + 6), p = add(c, add(mul(u, along), mul(n, r.range(out[0], out[1]))));
      if (Math.abs(along) < (big ? 4.5 : 2.5) || (road && nearPath(p, road.path) < road.width / 10 + (big ? 2 : 1)) || placed.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < (big || q.big ? 2.6 : 1.6))) continue;
      p.big = big;
      placed.push(p);
      features.push({ id: `${id}-prop${k + 1}`, type: "prop", class: cls, at: pt(p), rot: Math.round(rot + (big ? 90 : 0) + r.range(-25, 25)) });
      break;
    }
  }
  // (its yard things beside its end walls, long side along the wall, clear of each other, the props and the road)
  for (const [k, cls] of (YARD[b.building.use] ?? []).entries()) {
    for (let t = 0; t < 30; t++) {
      const side = r.next() < 0.5 ? -1 : 1, along = side * (len / 2 + r.range(0.9, 1.7)), off = r.range(-dep / 2 + 0.6, dep / 2 - 0.6);
      const p = add(c, add(mul(u, along), mul(n, off)));
      if ((road && nearPath(p, road.path) < road.width / 10 + 1.5) || placed.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < (q.big ? 2.6 : 1.5)) || p[0] < 1 || p[0] > W - 1 || p[1] < 1 || p[1] > H - 1) continue;
      placed.push(p);
      // (the art lies across the map at a turn of 0: a quarter more lays its long side along the end wall)
      features.push({ id: `${id}-yard${k + 1}`, type: "prop", class: cls, at: pt(p), rot: Math.round(rot + 90 + r.range(-8, 8)) });
      break;
    }
  }
  return { at: c, r: Math.max(len, dep) / 2 + x / 2, name, id };
}

/**
 * A ship's map: its kind and setting as asked, else by the seed (a merchant cog most often); its sea room around it in
 * squares by the map's size; the quay's gap and depth, and the land behind it, when it's docked; invented names by kind.
 */
const SHIP_SITE = {
  kinds: ["cog", "cog", "warship", "galley"], room: { small: 3, medium: 5, large: 8 }, gap: 1.6, quay: 3, land: 2, ahead: 3.5,
  names: {
    cog: ["The Gray Gull", "Morning Wren", "The Salt Lantern", "Patient Otter", "The Brass Heron", "Windward Rose"],
    warship: ["The Iron Gannet", "Vigilant", "The Storm Petrel", "Resolute Kestrel", "The Long Watch", "Thunder at Dawn"],
    galley: ["The Red Mallard", "Swift Oar", "The Sea Hound", "Tidecutter", "The Bronze Pike", "Mira's Pride"],
  },
  quayProps: ["crate", "crate", "barrel", "barrel", "cart", "barrel"],
};

/**
 * A tree village's sizes in squares: great trees by map size; a trunk's radius; an open platform's radius; the deck a
 * hut leaves around its walls (a hut's platform is its trunk, the hut's room and this); the gap between platforms' rims;
 * how far a platform keeps in from the map's edge.
 */
const GROVE_SITE = { trees: { small: 4, medium: 6, large: 8 }, trunk: [0.8, 1], open: [2.8, 3.4], hut: 3.2, gap: [2.5, 7], edge: 1.2, hutShare: 0.5 };

/**
 * A tree village: great trees across a forest, the first near the middle, each next a bridge's length from one already
 * placed, a platform around each (half of them with a hut). Its trees are an area's perches (layout/grove.mjs lays
 * the platforms, bridges and ladders); the forest runs all through, cleared from under the platforms when they're
 * laid. Returns { woods, at, r, pts, notes }.
 */
function groveSite(b, r, W, H, features, taken) {
  const notes = [], want = GROVE_SITE.trees[b.size] ?? 6;
  const clear = (c, R) => c[0] > R + GROVE_SITE.edge && c[1] > R + GROVE_SITE.edge && c[0] < W - R - GROVE_SITE.edge && c[1] < H - R - GROVE_SITE.edge && taken.every((t) => (t.path ? nearPath(c, t.path) > t.half + R : Math.hypot(c[0] - t.at[0], c[1] - t.at[1]) > t.r + R));
  const perches = [];
  const draw = (hut) => { const tr = r.range(...GROVE_SITE.trunk); return { tr, R: hut ? tr + GROVE_SITE.hut + r.range(0, 0.3) : r.range(...GROVE_SITE.open), hut }; };
  // (the first near the middle, else anywhere clear: a road across the middle pushes it aside)
  for (let k = 0; k < 120 && !perches.length; k++) { const d = draw(true), spread = k < 40 ? [0.38, 0.62] : [0.1, 0.9], c = [W * r.range(...spread), H * r.range(...spread)]; if (clear(c, d.R)) perches.push({ c, ...d }); }
  for (let k = 0; k < 600 && perches.length && perches.length < want; k++) {
    const p = perches[r.int(perches.length)], d = draw(r.chance(GROVE_SITE.hutShare)), a = r.next() * 2 * Math.PI, gap = r.range(...GROVE_SITE.gap);
    const c = [p.c[0] + Math.cos(a) * (p.R + d.R + gap), p.c[1] + Math.sin(a) * (p.R + d.R + gap)];
    if (!clear(c, d.R) || perches.some((q) => Math.hypot(q.c[0] - c[0], q.c[1] - c[1]) < q.R + d.R + GROVE_SITE.gap[0])) continue;
    perches.push({ c, ...d });
  }
  if (!perches.length) { notes.push(`There's no room for a tree village's great trees on a ${b.size} map clear of the rest.`); return { woods: true, notes }; }
  if (perches.length < want) notes.push(`There's room for ${perches.length} of the tree village's ${want} great trees on a ${b.size} map.`);
  features.push({ id: "grove", type: "area", class: "grove", name: "The Tree Village", shape: [[0, 0], [W, 0], [W, H], [0, H]].map(pt), perches: perches.map((p) => [...pt(p.c), r2(p.tr), r2(p.R), p.hut ? 1 : 0]) });
  // (what comes after keeps off the trunks only: a stream, a pond or a rise may lie under a platform or a bridge, and
  // the forest's trees are cleared from under them when they're laid)
  for (const p of perches) taken.push({ at: p.c, r: p.tr + 1.2 });
  const mid = perches.reduce((a, p) => [a[0] + p.c[0] / perches.length, a[1] + p.c[1] / perches.length], [0, 0]);
  return { woods: true, platforms: perches.map((p) => ({ at: p.c, r: p.R + 0.5 })), at: mid, r: Math.max(...perches.map((p) => Math.hypot(p.c[0] - mid[0], p.c[1] - mid[1]) + p.R)), pts: perches.map((p) => [p.c[0], p.c[1], p.tr - 1.3]), notes };
}

/**
 * An arena's sizes in squares by map size: its outer wall's half lengths (long, short) and how deep its stands are; the
 * square paved around it.
 */
const ARENA_SITE = { small: [12, 9.5, 5], medium: [16.5, 13, 6.5], large: [21, 16.5, 8], square: 3 };
/**
 * An arena: an oval in the middle of the map, its long way along the map's, a paved square around it, its box on the
 * side by the seed and its stair down at one gate (layout/arena.mjs lays it). Returns { at, r, pts }.
 */
function arenaSite(b, r, W, H, features, taken) {
  const [A0, B0, S] = ARENA_SITE[b.size] ?? ARENA_SITE.medium;
  // (as big as the map holds, a square and a half to spare each side: on a small map its square runs off the edges)
  const k = Math.min(1, (W / 2 - 1.5) / A0, (H / 2 - 1.5) / B0), A = r2(A0 * k), B = r2(B0 * k);
  const cx = r2(W / 2), cy = r2(H / 2), tr = rng(b.seed, "brief", "arena"), boxSide = tr.chance(0.5) ? 1 : -1, downSide = tr.chance(0.5) ? 1 : -1;
  features.push({ id: "arena", type: "area", class: "arena", name: "The Arena", shape: { ellipse: [cx, cy, A, B] }, stands: r2(S * k), boxAt: [cx, r2(cy + boxSide * B)], downAt: [r2(cx + downSide * A), cy] });
  // (the oval and its square kept clear of trees, scatter and the rest)
  for (let y = cy - B; y <= cy + B + 1e-9; y += 2) for (let x = cx - A; x <= cx + A + 1e-9; x += 2) if (((x - cx) / A) ** 2 + ((y - cy) / B) ** 2 <= 1.2) taken.push({ at: [x, y], r: 2 + ARENA_SITE.square });
  const pts = Array.from({ length: 24 }, (_, i) => { const t = (i / 24) * 2 * Math.PI; return [cx + A * Math.cos(t), cy + B * Math.sin(t), ARENA_SITE.square]; });
  return { at: [cx, cy], r: A, pts };
}

/**
 * Cliff dwellings: a straight cliff along the map's top, a floor's height (10 ft) to its first ledge, its rock deep enough for the tiers
 * asked (two or three by the seed, as many as fit with a canyon floor below at least CLIFF_SITE.canyon deep); the
 * dwellings an area on its rock (layout/dwellings.mjs). Returns { at, r, pts, notes }.
 */
const CLIFF_SITE = { canyon: 8, tier: 6.5, back: 2.5, ft: 10 };
/** Cliff dwellings' tiers (asked, or two or three by the seed, as many as fit) and their face's y. */
function cliffFace(b, H) {
  const tr = rng(b.seed, "brief", "cliffs"), byseed = tr.chance(0.5) ? 3 : 2;
  const asked = b.dwellings?.tiers && b.dwellings.tiers !== "seed" ? Number(b.dwellings.tiers) : byseed;
  const fit = Math.max(1, Math.floor((H - CLIFF_SITE.canyon - CLIFF_SITE.back) / CLIFF_SITE.tier));
  const tiers = Math.min(asked, fit);
  return { asked, fit, tiers, yF: r2(tiers * CLIFF_SITE.tier + CLIFF_SITE.back) };
}
function cliffSite(b, r, W, H, features, taken) {
  const notes = [];
  const { asked, tiers } = cliffFace(b, H);
  if (tiers < asked && b.dwellings?.tiers && b.dwellings.tiers !== "seed") notes.push(`A ${b.size} map has room for ${tiers === 1 ? "one tier" : `${tiers} tiers`} of cliff dwellings with a canyon floor below, not ${asked}: a bigger one may have room.`);
  const { yF } = cliffFace(b, H);
  features.push({ id: "cliff", type: "height", name: "The Cliff", height: CLIFF_SITE.ft, edge: "cliff", sheer: true, straight: true, shape: [[-40, -40], [W + 40, -40], [W + 40, yF], [-40, yF]].map(pt) });
  features.push({ id: "dwellings", type: "area", class: "dwellings", name: "The Cliff Dwellings", shape: [[0, 0], [W, 0], [W, yF], [0, yF]].map(pt), face: [[0, yF], [W, yF]], rock: [r2(W / 2), r2(yF / 2)], tiers });
  // (its rock and the foot of its face kept clear of trees, scatter and water: the ladders stand there)
  taken.push({ path: [[-1, yF], [W + 1, yF]], half: 3 });
  for (let x = 0; x <= W; x += 2) taken.push({ at: [x, yF / 2], r: yF / 2 + 0.5 });
  const pts = [];
  for (let x = 0; x <= W; x += 2) pts.push([x, yF, 0.5], [x, yF / 2, yF / 2]);
  return { at: [W / 2, yF / 2], r: W / 2, pts, notes };
}

/** A ship's traits and its map's size: { kind, docked, name, map }. Every trait drawn every time, in one order. */
function shipTraits(b) {
  const tr = rng(b.seed, "brief", "ship");
  const d = { kind: tr.pick(SHIP_SITE.kinds), docked: tr.next(), name: tr.next() };
  const kind = b.ship.kind === "seed" ? d.kind : b.ship.kind;
  const docked = b.ship.setting === "seed" ? d.docked < 0.5 : b.ship.setting === "docked";
  const K = SHIP_KINDS[kind], m = SHIP_SITE.room[b.size] ?? SHIP_SITE.room.medium;
  const names = SHIP_SITE.names[kind], name = names[Math.floor(d.name * names.length)];
  const map = [Math.ceil(K.L + 2 * m + SHIP_SITE.ahead), Math.ceil(K.B + 2 * m + (docked ? SHIP_SITE.gap + SHIP_SITE.quay + SHIP_SITE.land - m : 0))];
  return { kind, docked, name, map, m, K };
}

/**
 * A ship's map: the sea all around it, or docked, the sea to a stone quay along its starboard side with its gangway
 * across and a few crates and barrels on the quay; the ship along the map, its bow toward the room left ahead of it.
 * Returns { at, r, pts, name, notes }.
 */
function shipSite(b, r, W, H, features, taken) {
  const { kind, docked, name, m, K } = shipTraits(b);
  const cx = m + K.L / 2, cy = m + K.B / 2;
  features.push({ id: "ship", type: "building", rot: 0, shipKind: kind, name, shape: { rect: [r2(cx - K.L / 2), r2(cy - K.B / 2), r2(cx + K.L / 2), r2(cy + K.B / 2)] }, ...(docked ? { gangway: "starboard" } : {}) });
  const quayY = cy + K.B / 2 + SHIP_SITE.gap;
  const seaBottom = docked ? quayY : H + 2;
  features.push({ id: "sea", type: "water", class: "sea", shore: "rocks", shape: [[-2, -2], [W + 2, -2], [W + 2, seaBottom], [-2, seaBottom]].map(pt) });
  for (let x = 0; x <= W; x += 2) for (let y = 0; y < seaBottom; y += 2) taken.push({ at: [x, y], r: 1.6 });
  if (docked) {
    features.push({ id: "quay", type: "dock", class: "quay", width: SHIP_SITE.quay * 5, path: [[-1, quayY], [W + 1, quayY]].map(pt) });
    // (a few things on the quay, clear of the gangplank's landing)
    for (const [k, cls] of SHIP_SITE.quayProps.entries()) {
      for (let t = 0; t < 20; t++) {
        const p = [r.range(1.5, W - 1.5), quayY + r.range(0.9, SHIP_SITE.quay - 0.5)];
        if (Math.abs(p[0] - cx) < 2 || features.some((f) => f.type === "prop" && Math.hypot(f.at[0] - p[0], f.at[1] - p[1]) < 1.6)) continue;
        features.push({ id: `quay-prop${k + 1}`, type: "prop", class: cls, at: pt(p), rot: Math.round(r.range(0, 360)) });
        break;
      }
    }
  }
  return { at: [cx, cy], r: K.L / 2, pts: [[cx - K.L / 2, cy - K.B / 2], [cx + K.L / 2, cy + K.B / 2]], name, notes: [] };
}

/** A tower's grounds by its use: the outbuilding beside it (its use, name, roof and size in squares) and the wall around
 * its yard (a wall class, or none); apart: the gap between the tower and the outbuilding, in squares. */
export const TOWER_GROUNDS = {
  watch: { out: { use: "shed", name: "Watchman's Shed", roof: "wood-shingle", dims: [4, 3] }, wall: "fence", apart: 2 },
  wizard: { out: { use: "house", name: "Study", roof: "slate", dims: [5, 4] }, wall: "drystone", apart: 2.5 },
  lighthouse: { out: { use: "house", name: "Keeper's Cottage", roof: "slate", dims: [6, 4] }, wall: null, apart: 3 },
  bell: { out: { use: "shed", name: "Ringers' Store", roof: "slate", dims: [4, 3] }, wall: "drystone", apart: 2 },
  prison: { out: { use: "house", name: "Jailer's House", roof: "slate", dims: [5, 4] }, wall: null, apart: 2 },
};
/** How far a tower's yard wall stands out from it and its outbuilding, in squares. */
export const TOWER_SITE_YARD = 2.5;

/**
 * A tower site: its traits as asked, else by the seed (what it's for, its shape and floors, a cellar, its top; a
 * fallen top, a balcony, an outside stair now and then), its across by its use, its sizes in squares; a share of each
 * trait by the seed; the gap to a second tower and the rocky shore below a lighthouse.
 */
const TOWER_SITE = {
  across: { watch: 7, wizard: 8, lighthouse: 7, bell: 7, prison: 9 },
  shapes: { watch: ["round", "square", "many"], wizard: ["round", "many", "many"], lighthouse: ["round", "round", "many"], bell: ["square", "square", "many"], prison: ["round", "square", "many"] },
  floors: { watch: [3, 4], wizard: [4, 6], lighthouse: [4, 5], bell: [3, 4], prison: [3, 5] },
  cellar: { watch: 0.4, wizard: 1, lighthouse: 0, bell: 0.2, prison: 1 },
  outside: { watch: 0.35, wizard: 0.2, lighthouse: 0.1, bell: 0.1, prison: 0.35 },
  ruin: 0.18, balcony: 0.3, open: 0.35,
  names: { watch: "Watchtower", wizard: "Wizard's Tower", lighthouse: "Lighthouse", bell: "Bell Tower", prison: "Prison Tower" },
  yard: { watch: ["firewood", "crate", "barrel"], wizard: ["barrel"], lighthouse: ["barrel", "barrel", "crate"], bell: [], prison: ["barrel", "crate"] },
  path: 4, gap: [4, 6], shore: 2.5, yardGap: 3,
};

/**
 * A tower site: the tower set back above its road with a path down to it from its front (a lighthouse on its rocky
 * shore, the sea beyond it; a prison tower in its walled yard), a few things by its foot; a second tower beside it and
 * a bridge between them when asked. Returns { at, r, pts, name, notes }.
 */
function towerSite(b, r, W, H, road, features, taken) {
  const T = b.tower, notes = [];
  // (every trait drawn every time, in one order, so choosing one leaves the others as the seed made them)
  const tr = rng(b.seed, "brief", "tower");
  const d = { use: tr.pick(TOWER_USES), shape: tr.next(), floors: tr.next(), cellar: tr.next(), open: tr.next(), ruin: tr.next(), fallen: tr.next(), balcony: tr.next(), balconyAt: tr.next(), outside: tr.next(), sides: tr.next(), side: tr.next(), gap: tr.next() };
  const use = T.use === "seed" ? d.use : T.use;
  const shapes = TOWER_SITE.shapes[use];
  const shape = T.shape !== "seed" ? T.shape : shapes[Math.floor(d.shape * shapes.length)];
  const [lo, hi] = TOWER_SITE.floors[use];
  const up = (T.floors !== "use" ? Number(T.floors) : lo + Math.floor(d.floors * (hi - lo + 1))) - 1;
  const cellar = d.cellar < TOWER_SITE.cellar[use];
  const top = use === "wizard" && d.open < TOWER_SITE.open ? "roof" : TOWER_BY_USE[use].top;
  const ruined = T.ruin === "yes" || (T.ruin === "seed" && d.ruin < TOWER_SITE.ruin);
  const fallen = ruined ? 1 + Math.floor(d.fallen * Math.min(2, up - 1)) : 0;
  const standing = up - fallen, tall = (lantern) => !fallen && (lantern === "lantern" || lantern === "belfry");
  // (a balcony on a floor between the ground and its top, not a lighthouse's, whose gallery goes around its lantern)
  const lastBalcony = standing - (tall(top) ? 1 : 0);
  const wantsBalcony = T.balcony === "yes" || (T.balcony === "seed" && d.balcony < TOWER_SITE.balcony && use !== "lighthouse");
  const balcony = wantsBalcony && lastBalcony >= 1 ? 1 + Math.floor(d.balconyAt * lastBalcony) : null;
  if (T.balcony === "yes" && balcony === null) notes.push("The tower has no floor between its ground floor and its top for a balcony, so it has none.");
  const outerStair = T.outside === "yes" || (T.outside === "seed" && d.outside < TOWER_SITE.outside[use]);
  // (eight sides with a bridge, so its door comes in the middle of a side facing the other tower)
  const sides = shape === "many" ? (d.sides < 0.7 || T.bridge ? 8 : 6) : null;
  const name = `${fallen ? "Ruined " : ""}${TOWER_SITE.names[use]}`;

  // Where it stands: above the road, a path's length back from it, across the map's middle; a lighthouse's shore and
  // sea above it, a prison's yard around it
  const R = TOWER_SITE.across[use] / 2;
  const cx = W * r.range(0.4, 0.6);
  const roadHalf = road ? road.width / 10 : 0, roadY = road ? roadAt(road.path, cx).p[1] : H * 0.8;
  const yard = use === "prison" ? TOWER_SITE.yardGap : 0;
  const least = R + 1.5 + (use === "lighthouse" ? TOWER_SITE.shore + 2.5 : 0) + yard;
  const cy = Math.max(least, Math.min(H - R - 2, roadY - roadHalf - TOWER_SITE.path - R - yard));
  const shapeOf = (x, y, rr) => (shape === "square" ? { rect: [r2(x - rr), r2(y - rr), r2(x + rr), r2(y + rr)] } : { circle: [r2(x), r2(y), rr] });
  // (a turn of its own, so the map's turn takes its front, its door, around with the rest)
  const tower = { id: "tower", type: "building", rot: 0, towerUse: use, name, roof: "slate", tower: true, height: (standing + 2) * 10, floors: up, cellar, top, ...(balcony ? { balcony } : {}), ...(outerStair ? { outerStair: true } : {}), ...(fallen ? { fallen } : {}), ...(sides ? { sides } : {}), shape: shapeOf(cx, cy, R) };
  features.push(tower);
  taken.push({ at: [cx, cy], r: R + 2 });
  const pts = Array.from({ length: 16 }, (_, k) => [cx + Math.cos((k * Math.PI) / 8) * R, cy + Math.sin((k * Math.PI) / 8) * R, 1]);

  // (a second tower beside it, the bridge between them: its floors one fewer, a top room under a roof, the bridge on
  // the second floor or the third)
  if (T.bridge) {
    const R2 = Math.max(3.5, R - 0.5), gap = TOWER_SITE.gap[0] + d.gap * (TOWER_SITE.gap[1] - TOWER_SITE.gap[0]);
    const xs = [cx + R + gap + R2, cx - R - gap - R2];
    if (d.side < 0.5) xs.reverse();
    const x2 = xs.find((x) => x - R2 >= 1.5 && x + R2 <= W - 1.5);
    const up2 = Math.max(2, standing - 1), top2 = top === "roof" ? "roof" : "cone";
    const last = Math.min(standing - (tall(top) ? 1 : 0), up2);
    if (x2 === undefined) notes.push(`There's no room for a second tower beside it on a ${b.size} map, so it has no bridge${b.size === "large" ? "" : ": a bigger one may have room"}.`);
    else if (last < 1) notes.push("The tower is too low for a bridge below its top, so it has none.");
    else {
      features.push({ id: "tower2", type: "building", rot: 0, towerUse: use, name: "Second Tower", roof: "slate", tower: true, height: (up2 + 2) * 10, floors: up2, cellar: false, top: top2, ...(sides ? { sides } : {}), shape: shapeOf(x2, cy, R2) });
      tower.bridge = { to: "tower2", floor: Math.min(2, last) };
      taken.push({ at: [x2, cy], r: R2 + 2 }, { path: [[cx, cy], [x2, cy]], half: 1.5 });
      for (let k = 0; k < 16; k++) pts.push([x2 + Math.cos((k * Math.PI) / 8) * R2, cy + Math.sin((k * Math.PI) / 8) * R2, 1]);
    }
  }

  // A lighthouse's sea: above it past a rocky shore, the coast pushed out around the tower's headland
  if (use === "lighthouse") {
    const yc = cy - R - TOWER_SITE.shore, coast = [];
    for (let x = -2; x <= W + 2 + 1e-9; x += 2) {
      const head = 1.6 * Math.exp(-(((x - cx) / (R + 4)) ** 2));
      coast.push(pt([x, Math.max(1.5, yc - head + r.range(-0.6, 0.6))]));
    }
    features.push({ id: "sea", type: "water", class: "sea", shore: "rocks", shape: [[-2, -2], [W + 2, -2], ...coast.slice().reverse()] });
    for (let x = 0; x <= W; x += 2) for (let y = 0; y < yc + 0.5; y += 2) taken.push({ at: [x, y], r: 1.6 });
    for (const q of coast) pts.push([q[0], q[1]]);
  }
  // A prison's walled yard around it, its gate onto the path
  if (yard) {
    const h = R + yard, x0 = Math.max(0.6, cx - h), x1 = Math.min(W - 0.6, cx + h), y0 = Math.max(0.6, cy - h), y1 = Math.min(H - 0.6, cy + h);
    features.push({ id: "yard-wall", type: "wall", class: "stone", height: 10, straight: true, path: [[cx + 1.5, y1], [x1, y1], [x1, y0], [x0, y0], [x0, y1], [cx - 1.5, y1]].map(pt) });
    taken.push({ path: [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], half: 0.8 });
    pts.push([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
  }
  // Its grounds: an outbuilding beside it (a watchman's shed, a wizard's study, a keeper's cottage, a ringers' store, a
  // jailer's house), and a low wall around its yard and the outbuilding, a gap where its path goes out (not a
  // lighthouse's, on its shore, nor a prison's, walled already)
  const G = TOWER_GROUNDS[use], gr = rng(b.seed, "brief", "tower-grounds");
  let out = null;
  if (G.out) {
    const [ol, od] = G.out.dims, sides = gr.chance(0.5) ? [1, -1] : [-1, 1];
    for (const sd of sides) {
      const ox = cx + sd * (R + G.apart + ol / 2), oy = cy + R - od / 2;
      if (ox - ol / 2 < 1.5 || ox + ol / 2 > W - 1.5 || oy - od / 2 < 1 || oy + od / 2 > H - 1) continue;
      if (features.some((f) => f.id === "tower2" && Math.abs(shapeToPolygon(f.shape)[0][0] - ox) < ol / 2 + 8)) continue;
      if (road && roadAt(road.path, ox).p[1] - roadHalf - 1.5 < oy + od / 2) continue;
      out = { x: ox, y: oy, l: ol, d: od };
      features.push({ id: "tower-out", type: "building", use: G.out.use, name: G.out.name, roof: G.out.roof, rot: 0, shape: { rect: [r2(ox - ol / 2), r2(oy - od / 2), r2(ox + ol / 2), r2(oy + od / 2)] } });
      taken.push({ at: [ox, oy], r: Math.hypot(ol, od) / 2 + 1.2 });
      pts.push([ox - ol / 2, oy - od / 2], [ox + ol / 2, oy - od / 2], [ox + ol / 2, oy + od / 2], [ox - ol / 2, oy + od / 2]);
      break;
    }
  }
  if (G.wall && !yard) {
    // (around a bridged second tower too, so the bridge doesn't cross the wall and the second tower's door opens inside)
    const t2 = features.find((f) => f.id === "tower2"), t2box = t2 ? shapeToPolygon(t2.shape) : [];
    const m = TOWER_SITE_YARD, xs = [cx - R, cx + R, ...(out ? [out.x - out.l / 2, out.x + out.l / 2] : []), ...t2box.map((q) => q[0])];
    const x0 = Math.max(0.6, Math.min(...xs) - m), x1 = Math.min(W - 0.6, Math.max(...xs) + m), y0 = Math.max(0.6, cy - R - m);
    // (its front short of the road and its verge; where that leaves no room before the tower, the yard open to the road,
    // its wall along the back and sides only)
    const y1 = Math.min(H - 0.6, cy + R + m, road ? Math.min(...[x0, (x0 + x1) / 2, x1].map((x) => roadAt(road.path, x).p[1])) - roadHalf - 1.2 : H);
    if (y1 - y0 > 2) {
      const front = y1 - (cy + R) >= 1.2;
      features.push({ id: "tower-wall", type: "wall", class: G.wall, straight: true, path: (front ? [[cx + 1.5, y1], [x1, y1], [x1, y0], [x0, y0], [x0, y1], [cx - 1.5, y1]] : [[x1, y1], [x1, y0], [x0, y0], [x0, y1]]).map(pt) });
      taken.push({ path: [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], half: 0.6 });
      pts.push([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
    }
  }
  // Its path down to the road from its front (to the foot of an outside stair, which climbs from its front)
  if (road) {
    const top0 = [cx, cy + R + 0.3], end = [cx + r.range(-1.5, 1.5), roadY - roadHalf + 0.3];
    if (end[1] - top0[1] > 1) {
      const m = [(top0[0] + end[0]) / 2 + r.range(-0.6, 0.6), (top0[1] + end[1]) / 2];
      features.push({ id: "tower-path", type: "road", class: "path", surface: "dirt", width: 5, path: [top0, m, end].map(pt) });
      taken.push({ path: [top0, m, end], half: 0.9 });
      // (the yard wall's gap opened where the path passes its front, so the path keeps clear of the wall's ends)
      const wall = features.find((f) => f.id === "tower-wall");
      if (wall && wall.path.length === 6) {
        const yw = wall.path[0][1], P = [top0, m, end];
        let xw = cx;
        for (let i = 1; i < P.length; i++) { const a = P[i - 1], c = P[i]; if ((a[1] - yw) * (c[1] - yw) <= 0 && a[1] !== c[1]) { xw = a[0] + ((c[0] - a[0]) * (yw - a[1])) / (c[1] - a[1]); break; } }
        wall.path[0] = pt([xw + 1.5, yw]); wall.path[5] = pt([xw - 1.5, yw]);
      }
    }
  }
  // (a few things by its foot, off its front: clear of the tower, its outbuilding and its yard's wall)
  const builtHere = features.filter((f) => f.type === "building" && f.shape).map((f) => shapeToPolygon(f.shape, f.rot ?? 0)).filter((q) => q.length >= 3);
  const lowWalls = features.filter((f) => f.type === "wall" && Array.isArray(f.path) && f.path.length >= 2).map((f) => f.path);
  // (a stack of firewood laid along the wall, around the tower rather than out from it: its length's points; else the
  // thing's own spot)
  const along = (a, p) => (cls0 === "firewood" ? [-1.2, -0.6, 0, 0.6, 1.2].map((d) => [p[0] - Math.sin(a) * d, p[1] + Math.cos(a) * d]) : [p]);
  let cls0 = null;
  const onBuilt = (p, pad) => builtHere.some((q) => pointInPolygon(p, q) || distanceToPath(p, [...q, q[0]]) < pad) || lowWalls.some((w) => distanceToPath(p, w) < 0.8);
  for (const [k, cls] of TOWER_SITE.yard[use].entries()) {
    cls0 = cls;
    for (let t = 0; t < 30; t++) {
      // (off the front either side, or round toward the back past where an outside stair climbs)
      const a = (r.chance(0.5) ? 1 : -1) * (outerStair ? r.range(2.3, 2.9) : r.range(1.1, 2.6)) + Math.PI / 2, out = R + r.range(1, 1.8);
      const p = [cx + Math.cos(a) * out, cy + Math.sin(a) * out];
      if (p[0] < 1 || p[1] < 1 || p[0] > W - 1 || p[1] > H - 1 || taken.some((q) => q.path && nearPath(p, q.path) < q.half + 0.4) || features.some((f) => f.type === "prop" && Math.hypot(f.at[0] - p[0], f.at[1] - p[1]) < 1.4) || along(a, p).some((q) => onBuilt(q, cls === "firewood" ? 0.5 : 0.9))) continue;
      const rot = Math.round(r.range(0, 360));
      features.push({ id: `tower-yard${k + 1}`, type: "prop", class: cls, at: pt(p), rot: cls === "firewood" ? Math.round((a * 180) / Math.PI - 90) : rot });
      break;
    }
  }
  return { at: [cx, cy], r: R + 3, pts, name, notes };
}

/**
 * A castle: its curtain wall around the map's middle (a closed loop, its towers by the wall's spacing, open or roofed as
 * asked), its road in from the map's foot through the gate in its south wall to its keep, the keep at the back of the
 * yard (against its north wall, or moved off a tower) and its buildings against the curtain, a well and a few things
 * about the yard; with a road asked for, a track
 * across the map's foot that the gate's road comes off. Returns { at, r, pts } (pts: points all over the castle, kept
 * clear by what's placed after it).
 */
function castle(b, r, W, H, features, taken, crossRoad) {
  const C = CASTLES[b.size];
  // (its shape by a stream of its own: shallower than asked, by a share of its own; its gate off the middle of its
  // south wall; its keep at the back, in a corner or off to one side)
  const cs = rng(b.seed, "brief", "castle-shape"), S = CASTLE_SHAPE;
  const squeeze = cs.range(...S.squeeze);
  // (whole squares, an even number, so the wall's corners and middle stay on the grid)
  const even = (v) => 2 * Math.round(v / 2), cw = C.wall[0], ch = even(C.wall[1] * squeeze);
  const [FX, FY] = castleFrame(b).at, X0 = r2(FX + (C.wall[0] - cw) / 2), Y0 = r2(FY + (C.wall[1] - ch) / 2), X1 = X0 + cw, Y1 = Y0 + ch;
  const cx = r2((X0 + X1) / 2);
  // (never so far off that the stretch of wall to the nearer corner tower has no room for a flight: a small or middling
  // castle's gate stays in the middle)
  const gx = cx + (cs.chance(0.5) ? 1 : -1) * Math.min(Math.max(0, Math.floor(cw / 2 - S.gateRoom)), Math.round(cs.range(...S.gate) * cw));
  const keepAt = cs.pick(["corner", "side"]), keepWest = cs.chance(0.5), keepOff = cs.range(...S.keepOff);
  // Its site: level ground, a rise with a dry ditch around the wall, or a crag with a ramp up to the gate; by the
  // seed unless asked (a moat's water wants level ground), each by a stream of its own
  const notes = [];
  const wet = b.castle.moat === "moat", site = castleSiteOf(b);
  if (wet && site !== "level") notes.push(`A moat's water can't stand ${site === "rise" ? "on a rise" : "on a crag"}, so the castle has ${site === "rise" ? "a dry ditch" : "its cliffs"} instead.`);
  const moat = wet && site === "level" ? { outside: "moat", ditchWidth: MOAT_FT } : site === "rise" ? { outside: "ditch", ditchWidth: CASTLE_SITE.ditch } : {};
  features.push({ id: "curtain", type: "wall", class: "town", path: [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1], [X0, Y0]], straight: true, towers: b.castle.towers, towerSpacing: C.spacing, ...moat });
  const out = site === "rise" ? CASTLE_SITE.riseOut : CASTLE_SITE.cragOut;
  // (its outline: a box out past the wall, its corners cut back on the slant, the ramp's two points on its south side,
  // and a point every CASTLE_SITE.step squares between, so the ground's rounding takes off only a little at each corner
  // and leaves the corner towers, and a rise's ditch, standing on top. Returns { shape, edges })
  const siteOutline = (half, cut) => {
    const a = X0 - out, b = Y0 - out, c = X1 + out, d = Y1 + out;
    const corners = [[a + cut, b], [c - cut, b], [c, b + cut], [c, d - cut], [c - cut, d], [gx + half, d], [gx - half, d], [a + cut, d], [a, d - cut], [a, b + cut]];
    const shape = [];
    let from = 0, to = 0;
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % corners.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = i === 5 ? 1 : Math.max(1, Math.round(L / CASTLE_SITE.step));
      if (i === 5) from = shape.length;
      if (i === 6) to = shape.length;
      for (let k = 0; k < n; k++) shape.push(pt([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]));
    });
    return { shape, edges: [{ from, to, edge: "slope" }] };
  };
  // (a rise's steep banks all around, flat on top, and a slope where the gate's road comes up: a slope all around would
  // make it a smooth dome)
  if (site === "rise") features.push({ id: "castle-rise", type: "height", name: "Castle Rise", height: CASTLE_SITE.rise, edge: "bank", ...siteOutline(CASTLE_SITE.ramp * 2, CASTLE_SITE.riseCut) });
  // (a crag's cliffs all around but where the gate's road comes up: a ramp there, the way a cliff gives a road)
  if (site === "crag") features.push({ id: "castle-crag", type: "height", name: "Castle Crag", height: CASTLE_SITE.crag, edge: "cliff", ...siteOutline(CASTLE_SITE.ramp, CASTLE_SITE.cragCut) });
  // (the gate's road: up from the map's foot, or off a track across it, through the gate to the keep's door)
  // (the curtain's towers and gatehouse, laid as the wall will lay them (only where the gate's road meets the wall
  // matters to it), so the keep and the yard's buildings keep off them: boxes [x0, y0, x1, y1])
  const towers = (() => {
    try {
      const P = normalize({ kind: "battle", seed: b.seed, size: { squares: [W, H], ftPerSquare: 5 }, features: [features.find((f) => f.id === "curtain"), { id: "gate-road", type: "road", class: "track", width: 10, path: [[gx, H + 2], [gx, Y1 - 2]], straight: true }] });
      const c = P.features.find((f) => f.id === "curtain"), gr = P.features.find((f) => f.id === "gate-road");
      return layWall(c, { roads: gr ? [{ id: gr.id, path: gr.path, width: (gr.width ?? 10) / 5 }] : [], sq: 5, r: rng(b.seed, "brief", "castle-towers"), battle: true }).towers.map((t) => { const q = shapeToPolygon(t.shape, t.rot ?? 0); return [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))]; });
    } catch { return []; }
  })();
  const meets = (a, q, pad) => a[0] < q[2] + pad && a[2] > q[0] - pad && a[1] < q[3] + pad && a[3] > q[1] - pad;
  const [kl, kd] = C.keep, inner = CASTLE_YARD.inner;
  // (against the north wall's inner face: in a corner, against a side wall too, or off the middle to one side; moved
  // clear of any tower it would meet, down off the wall or along it, whichever is the shorter move inside the yard)
  let kx0 = r2(keepAt === "corner" ? (keepWest ? X0 + inner : X1 - inner - kl) : cx - kl / 2 + (keepWest ? -1 : 1) * keepOff * (cw / 2 - kl / 2 - inner)), ky0 = r2(Y0 + inner);
  for (let k = 0; k < 6; k++) {
    const off = CASTLE_YARD.keepOff, hit = towers.find((t) => meets([kx0, ky0, kx0 + kl, ky0 + kd], t, off));
    if (!hit) break;
    const moves = [[0, hit[3] + off - ky0], [hit[2] + off - kx0, 0], [hit[0] - off - (kx0 + kl), 0]]
      .filter(([dx, dy]) => kx0 + dx >= X0 + inner - 1e-9 && kx0 + kl + dx <= X1 - inner + 1e-9 && ky0 + dy + kd <= Y1 - CASTLE_YARD.keepRoom && !towers.some((t) => t !== hit && meets([kx0 + dx, ky0 + dy, kx0 + kl + dx, ky0 + kd + dy], t, off)));
    const [dx, dy] = moves.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]))[0] ?? [0, hit[3] + off - ky0];
    kx0 = r2(kx0 + dx); ky0 = r2(ky0 + dy);
  }
  const ky1 = ky0 + kd, kcx = r2(kx0 + kl / 2);
  const foot = crossRoad ? H - 2.6 : H + 2;
  if (crossRoad) features.push({ id: "road", type: "road", class: "track", surface: "dirt", width: ROAD_FT.track, path: wander(r, foot, W, 0.6).map(pt), ruts: true });
  // (up through the gate, then across the yard to the keep's door when the keep stands off the gate's line)
  const turnY = r2(ky1 + S.turn);
  features.push({ id: "gate-road", type: "road", class: "track", surface: "dirt", width: 10, path: Math.abs(kcx - gx) < 1 ? [[gx, foot], [gx, ky1 + 1.5]] : [[gx, foot], [gx, turnY], [kcx, turnY], [kcx, ky1 + 1.5]], straight: true });
  features.push({ id: "bailey", type: "square", name: "Bailey", surface: "trodden", middle: "none", shape: { rect: [X0 + 1.2, Y0 + 1.2, X1 - 1.2, Y1 - 1.2] } }); // (the yard up to the wall's inner face)
  features.push({ id: "keep", type: "building", use: "keep", name: "Keep", roof: "slate", height: 40, roofStyle: "hip", shape: { rect: [kx0, ky0, r2(kx0 + kl), ky1] } });
  // (the yard's buildings: ranges against the curtain's inner face, down its sides from the top, west and east in
  // turn, then along the south and north walls, each half of the wall from its corner to the middle; clear of the
  // towers and gatehouse (laid as the wall will lay them), the keep, the road, the stairs' bays and each other)
  const gap = 1.5;
  let yard = [X0 + inner, Y0 + inner, X1 - inner, Y1 - inner];
  const keepBox = [kx0, ky0, kx0 + kl, ky1], roadBoxes = [[gx - 1, turnY - 1, gx + 1, Y1], [Math.min(gx, kcx) - 1, turnY - 1, Math.max(gx, kcx) + 1, turnY + 1], [kcx - 1, ky1, kcx + 1, turnY]];
  // (the yard's well kept a place: the things about the yard come after the buildings)
  const wellAt = [gx + (kcx >= gx ? -4 : 4), (turnY + 1.5 + Y1) / 2], wellBox = [wellAt[0] - 0.6, wellAt[1] - 0.6, wellAt[0] + 0.6, wellAt[1] + 0.6];
  let placed = [keepBox, wellBox];
  const fits = (q) => q[0] >= yard[0] - 1e-9 && q[1] >= yard[1] - 1e-9 && q[2] <= yard[2] + 1e-9 && q[3] <= yard[3] + 1e-9 && !roadBoxes.some((rb) => meets(q, rb, gap)) && !placed.some((o) => meets(q, o, gap)) && !towers.some((t) => meets(q, t, CASTLE_YARD.offTower));
  // (how far the towers along the walls, not the corners' or the gatehouse, stand into the yard from the wall's line)
  const towerLine = Math.min(CASTLE_YARD.free, CASTLE_YARD.offTower + Math.max(inner, ...towers.map((t) => {
    const c = [(t[0] + t[2]) / 2, (t[1] + t[3]) / 2], nearCorner = [X0, X1].some((x) => Math.abs(c[0] - x) < 4) && [Y0, Y1].some((y) => Math.abs(c[1] - y) < 4);
    if (nearCorner || (t[0] <= gx && t[2] >= gx && t[3] >= Y1 - 0.5)) return 0;
    return Math.abs(c[0] - X0) < 1 ? t[2] - X0 : Math.abs(c[0] - X1) < 1 ? X1 - t[0] : Math.abs(c[1] - Y0) < 1 ? t[3] - Y0 : Math.abs(c[1] - Y1) < 1 ? Y1 - t[1] : 0;
  })));
  // (bays of wall kept clear for the wall stairs up to the walk, CASTLE_YARD.flights of them, each in a stretch between
  // towers long enough for a flight and clear of the keep and the road: the gate's wall first, then the side walls,
  // nearer the gate first, then the keep's wall)
  const bays = [], bayDeep = 1.5, offT = CASTLE_YARD.offTower;
  for (const [side, rank] of [["s", 0], ["w", 1], ["e", 1], ["n", 2]]) {
    const alongX = side === "s" || side === "n", line = { s: Y1 - inner, n: Y0 + inner, w: X0 + inner, e: X1 - inner }[side];
    const [lo, hi] = alongX ? [X0, X1] : [Y0, Y1];
    const blocks = towers.filter((t) => (alongX ? t[1] <= line && t[3] >= line : t[0] <= line && t[2] >= line)).map((t) => (alongX ? [t[0], t[2]] : [t[1], t[3]])).sort((a, b) => a[0] - b[0]);
    const boxAt = (u) => side === "s" ? [u, line - bayDeep, u + CASTLE_YARD.bay, line] : side === "n" ? [u, line, u + CASTLE_YARD.bay, line + bayDeep] : side === "w" ? [line, u, line + bayDeep, u + CASTLE_YARD.bay] : [line - bayDeep, u, line, u + CASTLE_YARD.bay];
    // (where along the stretch the bay is wanted: by the gate on its wall, toward the gate's end of a side wall)
    const want = side === "s" ? gx : side === "n" ? (X0 + X1) / 2 : Y1;
    let from = lo;
    for (const [a, b] of [...blocks, [hi, hi]]) {
      const u0 = from + offT, u1 = a - offT - CASTLE_YARD.bay;
      const us = [];
      for (let u = u0; u <= u1 + 1e-9; u += 0.5) us.push(u);
      us.sort((p, q) => Math.abs(p + CASTLE_YARD.bay / 2 - want) - Math.abs(q + CASTLE_YARD.bay / 2 - want));
      const u = us.find((v) => { const q = boxAt(v); return !meets(q, keepBox, gap) && !roadBoxes.some((rb) => meets(q, rb, 0.5)); });
      if (u !== undefined) bays.push({ box: boxAt(u), rank, far: Math.hypot((alongX ? u + CASTLE_YARD.bay / 2 : line) - gx, (alongX ? line : u + CASTLE_YARD.bay / 2) - Y1) });
      from = Math.max(from, b);
    }
  }
  bays.sort((p, q) => p.rank - q.rank || p.far - q.far);
  const slots = (len, dep, west) => {
    const out = [];
    for (let y = yard[1]; y + len <= yard[3]; y += 0.5) out.push(west ? [yard[0], y, yard[0] + dep, y + len] : [yard[2] - dep, y, yard[2], y + len]);
    for (let x = west ? yard[0] : yard[2] - len; west ? x + len <= cx : x >= cx; x += west ? 0.5 : -0.5) out.push([x, yard[3] - dep, x + len, yard[3]]);
    for (let x = west ? yard[0] : yard[2] - len; west ? x + len <= cx : x >= cx; x += west ? 0.5 : -0.5) out.push([x, yard[1], x + len, yard[1] + dep]);
    return out;
  };
  // (the ranges laid with this many bays kept: returns each one's box, null for one left out)
  const layRanges = (nb) => {
    placed = [keepBox, wellBox, ...bays.slice(0, nb).map((bay) => bay.box)];
    // (a range shortened, down to CASTLE_YARD.shortest of its length, to fit a stretch of wall between towers)
    return C.yard.map(([use, len0, dep, roof], k) => {
      let q = null;
      // (where no stretch of wall has room, just inside the line of the towers along the walls, a narrow way left behind
      // it; never standing free in the yard)
      for (const ins of [inner, towerLine]) {
        yard = [X0 + ins, Y0 + ins, X1 - ins, Y1 - ins];
        for (let len = len0; !q && len >= Math.max(5, len0 * CASTLE_YARD.shortest) - 1e-9; len -= 0.5) q = [...slots(len, dep, k % 2 === 0), ...slots(len, dep, k % 2 === 1)].find(fits);
        if (q) break;
      }
      // (else built on against the keep or a range already there, sharing its wall: a lean-to, which may touch the ranges
      // beside it, rather than a building standing free in the yard)
      if (!q) {
        yard = [X0 + inner, Y0 + inner, X1 - inner, Y1 - inner];
        const hosts = [keepBox, ...placed.filter((o) => o.range)];
        // (boxes len along and dp out from a side of the host, outside it, sharing at least a square of that side)
        const beside = (o, len, dp) => {
          const out = [];
          for (let t = o[0] - len + 1; t <= o[2] - 1; t += 0.5) out.push([t, o[3], t + len, o[3] + dp], [t, o[1] - dp, t + len, o[1]]);
          for (let t = o[1] - len + 1; t <= o[3] - 1; t += 0.5) out.push([o[2], t, o[2] + dp, t + len], [o[0] - dp, t, o[0], t + len]);
          return out;
        };
        // (touching a range beside it, or a way's width from it: never a slit between them too narrow to pass)
        const slit = (c, x) => { const g = Math.max(c[0] - x[2], x[0] - c[2], c[1] - x[3], x[1] - c[3]); return g > 0.01 && g < gap; };
        const fitsBy = (o) => (c) => c[0] >= yard[0] - 1e-9 && c[1] >= yard[1] - 1e-9 && c[2] <= yard[2] + 1e-9 && c[3] <= yard[3] + 1e-9 && !roadBoxes.some((rb) => meets(c, rb, gap)) &&
          !placed.some((x) => x !== o && (x.range ? meets(c, x, -0.01) || slit(c, x) : meets(c, x, gap))) && !(o !== keepBox && meets(c, keepBox, gap)) && !towers.some((t) => meets(c, t, CASTLE_YARD.offTower));
        for (let len = len0; !q && len >= Math.max(5, len0 * CASTLE_YARD.shortest) - 1e-9; len -= 0.5) for (const o of hosts) { q = [...beside(o, len, dep), ...beside(o, dep, len)].find(fitsBy(o)); if (q) break; }
      }
      if (q) { q.range = true; placed.push(q); }
      return q;
    });
  };
  // (every range kept before a flight's bay: the most bays with which the most ranges are kept)
  let best = null, bestPlaced = null;
  for (let nb = Math.min(CASTLE_YARD.flights, bays.length); nb >= 0; nb--) {
    const got = layRanges(nb);
    if (!best || got.filter(Boolean).length > best.filter(Boolean).length) { best = got; bestPlaced = placed; }
    if (got.every(Boolean)) break;
  }
  placed = bestPlaced;
  best.forEach((q, k) => { if (q) features.push({ id: `yard-${k + 1}`, type: "building", use: C.yard[k][0], roof: C.yard[k][3], shape: { rect: q.map(r2) } }); });
  // (a well and a few things about the yard)
  const inset = 4.4;
  const things = [["well", wellAt], ["cart", [kcx + (kcx >= cx ? -1 : 1) * (kl / 2 + 2.5), turnY + 2]], ["barrel", [gx + 4, Y1 - inset - 3]], ["barrel", [gx + 4.6, Y1 - inset - 2.6]], ["crate", [gx - 4.5, Y1 - inset - 3]]];
  // (each where no building stands)
  things.forEach(([cls, at], k) => { if (!placed.some((o) => o !== wellBox && meets([at[0], at[1], at[0], at[1]], o, 1.2)) && !roadBoxes.some((rb) => meets([at[0], at[1], at[0], at[1]], rb, 1.2))) features.push({ id: `${cls}-${k + 1}`, type: "prop", class: cls, at: pt(at), rot: Math.round(r.range(-30, 30)) }); });
  // (kept clear: the castle and a little around it)
  const pts = [];
  // (with a moat, out past it: nothing scattered in the water or on its banks)
  const m = moat.outside ? MOAT_ROOM + 5 : 4;
  for (let x = X0 - m; x <= X1 + m; x += 1.5) for (let y = Y0 - m; y <= Y1 + m + 0.5; y += 1.5) { pts.push([x, y]); taken.push({ at: [x, y], r: 1.2 }); }
  return { at: [cx, (Y0 + Y1) / 2], r: Math.hypot(cw, ch) / 2 + 4, pts, notes };
}

/** The notable building a street map's quarter stands around. */
const STREET_NOTABLE = { homes: "inn", market: "inn", poor: "inn", crafts: "inn", merchants: "guildhall", docks: "warehouse", nobles: "mansion", temple: "temple", garrison: "barracks" };

/**
 * A street map's main street across and its cross street (a town's or city's right across, a lane's from the main
 * street to the map's foot), from the stream given: { main, x, at, cross, big }. Laid again from a fresh stream of the
 * same keys, it's the same, so the cliff's ways up can meet them before the street is made.
 */
/** How far a street map's square keeps its corners off its streets' middles, in squares (a 20 ft street's half and more). */
const STREET_CLEAR = 2.6;

function streetLines(b, r, W, H) {
  const big = b.street.place === "town" || b.street.place === "city";
  const main = wander(r, H * r.range(0.45, 0.55), W, 1);
  const x = W * r.range(0.4, 0.6), at = roadAt(main, x);
  const cross = big ? [[x + r.range(-2, 2), -2], at.p, [x + r.range(-2, 2), H + 2]] : [at.p, [x + r.range(-3, 3), H * 0.75], [x + r.range(-4, 4), H + 2]];
  return { main, x, at, cross, big };
}

/**
 * A street site: the main street across, a lane or cross street off it, a square where a town's meet, the district over
 * all. cliff: the map's cliff ({ feature, edge, top, ways }), whose ways up already include a ramp where a street meets
 * a cliff that isn't sheer; a street meeting a sheer one ends at its foot. stream: the map's stream feature, crossed
 * by a bridge (a hamlet's main street by a ford, a lane by a footbridge).
 */
function street(b, r, W, H, features, taken, has, quarterShape = null, { cliff = null, stream = null } = {}) {
  const { place, quarter, neighbors } = b.street;
  const surface = place === "city" ? "flagstone" : place === "town" ? "cobble" : b.season === "winter" ? "slush" : "dirt";
  const { main: laid, x, at, cross: crossLine, big } = streetLines(b, r, W, H);
  // (a sheer cliff: a street meeting it stops a little way out from its face, on the low ground)
  const toFoot = (path) => {
    if (!cliff?.feature.sheer) return path;
    const hit = crossingOf(path, cliff.edge);
    if (!hit) return path;
    const d = cliff.top ? 1 : -1, off = edgeSpan({ drop: cliff.feature.height ?? 20, style: "cliff" }) + 0.5, low = (q) => (q[1] - roadAt(cliff.edge, q[0]).p[1]) * d > off;
    const foot = [hit[0], roadAt(cliff.edge, hit[0]).p[1] + d * off], kept = path.filter(low);
    // (the end of the path that lies on the low ground, from the foot outward)
    return low(path[0]) ? [...kept, foot] : [foot, ...kept];
  };
  const main = toFoot(laid), cross = toFoot(crossLine);
  // (a town's or city's street has a sewer under it when asked, under its cross street too)
  const sewers = big && (b.below === "sewers" || b.below === "both");
  features.push({ id: "street", type: "road", class: "street", surface, path: main.map(pt), ...(sewers ? { sewer: true } : {}) });
  features.push({ id: "cross", type: "road", class: big ? "street" : "lane", surface: big ? surface : b.season === "winter" ? "snow" : "dirt", path: cross.map(pt), ...(sewers ? { sewer: true } : {}) });
  // (the square where the streets meet shaped by them: a side across each, its corners between them; from a stream of
  // its own, so it moves nothing else)
  const sqR = r.fork("square-shape"), placeAt = (rad) => placeBetween({ r: sqR, C: at.p, rad, arms: waysFrom([main, cross], at.p), clear: STREET_CLEAR }) ?? softRound({ r: sqR, C: at.p, rad });
  if (big) features.push({ id: "square", type: "square", surface: "flagstone", middle: place === "city" ? "fountain" : r.chance(0.5) ? "cross" : "none", shape: placeAt(r2(r.range(4, 5.5))) });
  // (a hamlet's or village's market: its houses as homes around a market place at the crossing, its stalls, carts and
  // goods a market's; a market quarter's narrow frontages and paved ground are a town's)
  const villageMarket = !big && quarter === "market";
  if (villageMarket) features.push({ id: "square", type: "square", surface: place === "hamlet" ? "trodden" : "cobble", middle: r.chance(0.5) ? "cross" : "none", shape: placeAt(r2(r.range(3.5, 4.5))) });
  features.push({ id: "quarter", type: "district", profile: place, character: villageMarket ? "homes" : quarter, ...(villageMarket ? { dressing: "market" } : {}), ...(big ? { rows: true } : {}), neighbors, shape: { rect: [0, 0, W, H] } });
  taken.push({ path: main, half: 3 }, { path: cross, half: 3 });
  // (where a street crosses the stream: a bridge; a hamlet's main street fords it, a lane has a footbridge)
  // (each as long as the stream is wide and a little more, a ford as wide as its street)
  const span = (Number.isFinite(stream?.width) ? stream.width : 15) + 10;
  if (stream) [["street", main, place === "hamlet" ? "ford" : "bridge", big ? 20 : 15], ["cross", cross, big ? "bridge" : "footbridge", big ? 20 : 15]].forEach(([id, path, cls, wide]) => {
    const hit = crossingOf(path, stream.path);
    if (hit) features.push({ id: `crossing-${id}`, type: "crossing", class: cls, at: pt(hit), length: span, ...(cls === "ford" ? { width: wide } : {}) });
  });
  // The quarter's notable building on the main street, away from the crossing, at its full size (so it has its whole
  // inside: an inn's common room, kitchen, cellar and guest floor; a temple's nave and vestry; a mansion's floors)
  const use = STREET_NOTABLE[quarter] ?? "inn";
  if (W >= 30 && H >= 24) {
    const [len, dep] = use === "temple" ? [9, 14] : [13, 9];
    const nx = x < W / 2 ? W * 0.76 : W * 0.24;
    // (on the street's far side from the cliff when the near one runs onto it: inside the quarter, inside the map)
    // (and clear of the stream, by its banks, and of the cross street)
    const clearOf = (path, c, rot) => { const box = shapeToPolygon({ rect: [c[0] - len / 2, c[1] - dep / 2, c[0] + len / 2, c[1] + dep / 2] }, rot); return !box.some((q) => nearPath(q, path) < 2.5) && nearPath(c, path) > Math.min(len, dep) / 2 + 2.5 && !path.some((q) => pointInPolygon(q, box)); };
    const fits = (c, rot) => clearOf(cross, c, rot) && c[1] - dep / 2 > 1 && c[1] + dep / 2 < H - 1 && c[0] - len / 2 > 1 && c[0] + len / 2 < W - 1 &&
      (!quarterShape || shapeToPolygon({ rect: [c[0] - len / 2, c[1] - dep / 2, c[0] + len / 2, c[1] + dep / 2] }, rot).every((q) => pointInPolygon(q, quarterShape))) &&
      (!stream || clearOf(stream.path, c, rot));
    // (on the side of the map away from the crossing, else the near side, on whichever side of the street has room)
    const spots = [nx, W - nx].flatMap((sx) => { const a = roadAt(main, sx), r0 = r2((Math.atan2(a.u[1], a.u[0]) * 180) / Math.PI); return [1, -1].map((k) => ({ c: add(a.p, mul([k * a.u[1], -k * a.u[0]], 2.6 + dep / 2)), rot: r0 })); });
    const spot = spots.find((o) => fits(o.c, o.rot)), c = spot?.c, rot = spot?.rot ?? 0;
    if (c) {
      const name = use === "inn" ? innName(r) : "";
      // (under it, asked: a temple's crypt, a mansion's cellar and attic; a cellar for a sewer to break into)
      const under = { ...(sewers ? { cellar: true } : {}), ...(BELOW_OF[use] && (b.below === "building" || b.below === "both") ? BELOW_OF[use] : {}) };
      features.push({ id: "notable", type: "building", use, rot, subject: true, ...(name ? { name } : {}), ...under, shape: [[c[0] - len / 2, c[1] - dep / 2], [c[0] + len / 2, c[1] - dep / 2], [c[0] + len / 2, c[1] + dep / 2], [c[0] - len / 2, c[1] + dep / 2]].map(pt) });
      taken.push({ at: c, r: Math.hypot(len, dep) / 2 + 1 });
    }
  }
  // (the houses take the ground: woods, rises and scatter keep to its edges)
  for (let yy = 4; yy < H - 3; yy += 3) for (let xx = 4; xx < W - 3; xx += 3) taken.push({ at: [xx, yy], r: 2.2 });
  return null;
}

/** A camp: its fire and tents (a campsite's around the fire, a caravan's inside its ring of wagons, soldiers' in rows). */
function camp(b, r, W, H, road, features, taken, topFrom = 0) {
  const { kind, want, per, R, RW, span } = campDims(b, W, H);
  // (beside the road and above it when there's one, else the map's middle; a ring with too little room is squashed to
  // fit and takes as many tents as go around it)
  let c, room;
  if (road) {
    const x = W * 0.5;
    let top = Infinity;
    for (let dx = -span - 1; dx <= span + 1; dx += 1) top = Math.min(top, roadAt(road.path, x + dx).p[1]);
    room = top - road.width / 10 - 1.5 - 1 - (road.sunken ? SUNKEN_ROOM : 0) - topFrom;
    c = [x, 1 + topFrom + room / 2];
  } else {
    room = H - 2 - topFrom;
    c = [W / 2 + r.range(-2, 2), topFrom + (H - topFrom) / 2 + r.range(-1, 1)];
  }
  // (a squashed ring takes the room left once its outside, a caravan's wagons, is allowed for, no less than a tent's
  // room across from its middle)
  const extra = span - R;
  const ry = kind === "soldiers" ? R : Math.min(R, Math.max(RING_LEAST, room / 2 - extra));
  const sy = kind === "soldiers" ? 1 : ry / R;
  const reachY = kind === "soldiers" ? span : ry + extra;
  // (kept a square inside the map's sides)
  const sx = kind === "soldiers" ? (per * TENT_ROOM) / 2 + 5 : span;
  c[0] = Math.min(W - 1 - sx, Math.max(1 + sx, c[0]));
  if (!road) c[1] = Math.min(H - 1 - reachY, Math.max(1 + topFrom + reachY, c[1]));
  const around = (a, b2) => Math.PI * (3 * (a + b2) - Math.sqrt((3 * a + b2) * (a + 3 * b2))); // (an ellipse's perimeter)
  const tents = kind === "soldiers" ? Math.min(want, per * 2) : Math.max(1, Math.min(want, Math.floor(around(R, R * sy) / (TENT_ROOM + 0.1))));
  const notes = tents < want ? [`There's room for ${tents} tents in this camp on a ${b.size} map (${want} asked).`] : [];
  // (a ring's point at angle a, rad across and rady up and down)
  const ring = (a, rad, rady = rad * sy) => [c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rady];
  // (n angles spaced evenly along a squashed ring, not evenly around its middle, so its tents stand as far apart at
  // its ends as at its sides; from angle a0)
  const evenly = (n, rad, rady = rad * sy, a0 = 0) => {
    const steps = 360, len = [0];
    for (let i = 1; i <= steps; i++) { const p = ring(a0 + ((i - 1) / steps) * 2 * Math.PI, rad, rady), q = ring(a0 + (i / steps) * 2 * Math.PI, rad, rady); len.push(len[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
    return Array.from({ length: n }, (_, k) => { const want = (k / n) * len[steps]; let i = 1; while (i < steps && len[i] < want) i++; return a0 + ((i - 1 + (want - len[i - 1]) / (len[i] - len[i - 1] || 1)) / steps) * 2 * Math.PI; });
  };
  const put = (id, cls, p, rot = 0, extra = {}) => { features.push({ id, type: "prop", class: cls, at: pt(p), rot: Math.round(rot), ...extra }); };
  const facing = (p) => (Math.atan2(c[1] - p[1], c[0] - p[0]) * 180) / Math.PI - 90; // (a tent's front, the art's bottom, toward the fire)
  let reach;
  if (kind === "soldiers") {
    // Two rows of tents either side of a lane, a commander's tent at its head, braziers at the lane's ends, one cloth
    const gap = TENT_ROOM, len = Math.ceil(tents / 2) * gap, cloth = r.int(6);
    for (let i = 0; i < tents; i++) {
      const row = i % 2 ? 1 : -1, j = Math.floor(i / 2), p = [c[0] - len / 2 + gap / 2 + j * gap, c[1] + row * 3];
      put(`tent-${i + 1}`, "tent", p, row > 0 ? 0 : 180, { variant: cloth });
    }
    put("command", "tent", [c[0] + len / 2 + 3.2, c[1]], 90, { variant: cloth, size: 20 });
    put("fire", "firepit", [c[0] - len / 2 - 1.5, c[1]]);
    put("brazier-1", "brazier", [c[0] + len / 2 + 0.8, c[1] - 2.2]);
    put("brazier-2", "brazier", [c[0] + len / 2 + 0.8, c[1] + 2.2]);
    put("crates-1", "crate", [c[0] - len / 2 - 1.5, c[1] - 2.5]); put("crates-2", "crate", [c[0] - len / 2 - 2.2, c[1] - 2.2]); put("barrel-1", "barrel", [c[0] - len / 2 - 1.6, c[1] + 2.4]);
    // (firewood by the fire pit, sacks of stores by the commander's tent)
    put("firewood", "firewood", [c[0] - len / 2 - 3, c[1] + 0.2], 90); put("sacks-1", "sacks", [c[0] + len / 2 + 3.2, c[1] + 2.4]);
    reach = len / 2 + 5;
  } else {
    // Tents in a ring facing the fire; a caravan's wagons in a wider ring around them, bedrolls by the fire
    put("fire", "campfire", c);
    // (each a little off its place, by no more than leaves a tent's room between neighbors)
    const slack = Math.max(0, around(R, R * sy) / tents - TENT_ROOM) * 0.4, at = evenly(tents, R);
    for (let i = 0; i < tents; i++) {
      const a = at[i] + (r.range(-1, 1) * Math.min(0.15 * R, slack)) / R, p = ring(a, R);
      put(`tent-${i + 1}`, "tent", p, facing(p));
    }
    const rolls = kind === "campsite" ? Math.min(4, tents) : 2, rolled = [];
    for (let i = 0; i < rolls; i++) {
      const a = ((i + 0.5) / tents) * 2 * Math.PI, p = [c[0] + Math.cos(a) * 2, c[1] + Math.sin(a) * 2];
      put(`bedroll-${i + 1}`, "bedroll", p, facing(p) + 90);
      rolled.push(p);
    }
    // (a woodpile a little out from the fire, logs around the fire to sit on, where no bedroll or woodpile lies,
    // and a cooking pot beside it clear of them; a pack at a tent's door or two, clear of the rest. A log and a
    // woodpile lie across the map at a turn of 0, so a quarter more lays one along the ring)
    const seatAt = r.next() * 2 * Math.PI, near = [...rolled], ring12 = (i, rad) => { const a = seatAt + (i / 12) * 2 * Math.PI; return { a, p: [c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rad] }; };
    const spare = (p, d) => !near.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < d);
    const tentsAt = features.filter((f) => f.class === "tent").map((f) => f.at);
    // (on the tents' ring between two of them, else a little nearer the fire)
    if (kind === "campsite") for (let i = 0; i < 24; i++) {
      const { a, p } = ring12(i % 12 + 6, i < 12 ? R : 2.9);
      if (!spare(p, 1.4) || tentsAt.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3) || p[0] < 2 || p[1] < 2 || p[0] > W - 2 || p[1] > H - 2 || (road && nearPath(p, road.path) < road.width / 10 + 2)) continue;
      put("firewood", "firewood", p, (a * 180) / Math.PI + 90);
      near.push(p, [p[0] - Math.sin(a) * 1.2, p[1] + Math.cos(a) * 1.2], [p[0] + Math.sin(a) * 1.2, p[1] - Math.cos(a) * 1.2]);
      break;
    }
    const seats = [];
    for (let i = 0, k = 0; i < 12 && k < 3; i++) {
      const { a, p } = ring12(i, 1.5);
      if (!spare(p, 1.3)) continue;
      put(`seat-${++k}`, "log", p, (a * 180) / Math.PI + 90, { size: 7 });
      near.push(p); seats.push(p);
    }
    for (let i = 0; i < 12; i++) {
      const { p } = ring12(i + 0.5, 0.95);
      if (!spare(p, 0.9)) continue;
      put("pot", "cauldron", p);
      near.push(p);
      break;
    }
    for (let i = 0, k = 0; i < tents && k < 2; i += 2) {
      const p = ring(at[i], R - 2.1);
      if (near.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.1) || Math.hypot(p[0] - c[0], p[1] - c[1]) < 1.6) continue;
      put(`pack-${++k}`, "sacks", p, r.next() * 360);
      near.push(p);
    }
    reach = R + 2.5;
    if (kind === "caravan") {
      const n = Math.max(4, Math.min(Math.ceil(tents * 1.2), Math.floor(around(RW, ry + 4.2) / 3.4)));
      const wy = ry + 4.2, wat = evenly(n, RW, wy);
      for (let i = 0; i < n; i++) {
        const a = wat[i], p = ring(a, RW, wy);
        put(`wagon-${i + 1}`, "wagon", p, (Math.atan2((wy / RW) * Math.cos(a), -Math.sin(a)) * 180) / Math.PI - 90); // (along the ring)
      }
      put("barrel-1", "barrel", [c[0] + R * 0.5, c[1] - R * 0.6 * sy]); put("crate-1", "crate", [c[0] - R * 0.6, c[1] + R * 0.5 * sy]);
      reach = RW + 3;
    }
  }
  taken.push({ at: c, r: reach });
  return { at: c, r: reach, notes };
}

/** The room a tent takes around a ring or along a row: its 3 squares and a little between. */
const TENT_ROOM = 3.6;
/** The least a ring of tents is across its short way, from its middle: a tent's room and a little more. */
const RING_LEAST = 3.2;

/**
 * A camp's size on its map: its kind, the tents asked for, its ring of tents' radius R (a caravan's wagons' RW
 * outside it), how far it reaches from its middle (span; a ring is kept a square inside the map's sides), and a
 * soldiers' camp's tents to a row (per, as many as fit with the commander's tent at the head).
 */
function campDims(b, W, H) {
  const kind = b.camp.kind, want = b.camp.tents ?? TENTS[kind];
  if (kind === "soldiers") return { kind, want, R: 0, RW: 0, span: 5, per: Math.max(1, Math.min(Math.ceil(want / 2), Math.floor((W - 13) / TENT_ROOM))) };
  const extra = kind === "caravan" ? 7.2 : 2.5;
  const R = Math.max(3.6, Math.min(1.2 * want, W / 2 - 1 - extra));
  return { kind, want, R, RW: R + 4.2, span: R + extra, per: 0 };
}

/** An invented inn's name: "The Weary Fox". */
function innName(r) {
  return `The ${r.pick(["Wayside", "Gilded", "Crooked", "Weary", "Laughing", "Silver", "Red", "Drowsy", "Wandering", "Painted"])} ${r.pick(["Lantern", "Stag", "Kettle", "Goose", "Anchor", "Barrel", "Fox", "Wheel", "Hound", "Plow"])}`;
}

/** A plan's name from its brief: "Forest Cliff", the building's name (an inn's made up) or "Roadside Smithy", "Village Street", "Caravan Camp". */
function defaultName(b, site) {
  const feat = ["cliff", "stream", "pond", "hollow", "rise"].find((f) => b.features.includes(f));
  if (b.site === "wilderness") return titleCase(`${BRIEF_LABELS.ground[b.ground]}${feat ? ` ${feat}` : ""}`);
  if (b.site === "roadside") return site?.name || titleCase(`Roadside ${BRIEF_LABELS.use[b.building.use].toLowerCase()}`);
  if (b.site === "street") return titleCase(`${BRIEF_LABELS.place[b.street.place]} street`);
  if (b.site === "castle") return titleCase(BRIEF_LABELS.castleSize[b.size].replace(/ \(.*$/, ""));
  if (b.site === "cave") return b.underground.openness === "open" ? "Caverns" : "Cave";
  if (b.site === "tower") return site?.name || "Tower";
  if (b.site === "ship") return site?.name || "Ship";
  if (b.site === "grove") return "Tree Village";
  if (b.site === "cliffs") return "Cliff Dwellings";
  if (b.site === "arena") return "Arena";
  if (b.site === "dungeon") return { small: "Lair", medium: "Dungeon", large: "Sprawling Dungeon", huge: "Megadungeon" }[b.size] ?? "Dungeon";
  if (b.site === "mine") return { small: "Small Mine", medium: "Mine", large: "Great Mine", huge: "Deep Mine" }[b.size] ?? "Mine";
  return titleCase(`${BRIEF_LABELS.camp[b.camp.kind]} camp`);
}
