/**
 * Changing a plan from the window: what each feature's settings are (in plain words, with their defaults), setting
 * one, and deleting a feature. Every function returns a new plan and never changes the one it's given. The settings
 * come from TYPES in plan.mjs, so a field added there shows up here; FIELD_TEXT gives each its words.
 * Pure: runs in the worker, on the page and under node.
 */
import { USES, TRADES, useLabel } from "./uses.mjs";
import { TYPES, SURFACES, SEASONS, STYLES, ROOFS, OLD_PROFILES, RUNNING, BODIES, fieldDefault, isObj, normalize, isConifer } from "./plan.mjs";
import { nameLabelsOf, cleanFont } from "./labels.mjs";
import { CHARACTERS, CHARACTER_LABELS, characterOf } from "./character.mjs";
import { BLOCKS } from "./layout/anchors.mjs";
import { NAME_STYLES, LAND_TYPES, LAND_AGES, LAND_AMOUNTS, GEN, landSeedOf, terrainGeometry } from "./land/schema.mjs";
import { SCALES, gridFor, extentOf, MILE_FT } from "./land/units.mjs";
import { untouched, stillNeeded, madeMark } from "./land/places.mjs";
import { REALM_COLORS } from "./land/realms.mjs";
import { BIOMES } from "./land/biome.mjs";

/** The characters that have a centerpiece. */
const ANCHORED = new Set(Object.keys(BLOCKS));

/** What the window calls each use, trade and district character. */
const USE_NAMES = Object.fromEntries(USES.map((u) => [u, useLabel(u).toLowerCase()]));
const TRADE_NAMES = Object.fromEntries(TRADES.map((u) => [u, useLabel(u).toLowerCase()]));
const CHARACTER_NAMES = Object.fromEntries(CHARACTERS.map((c) => [c, CHARACTER_LABELS[c].toLowerCase()]));
/** The district types the window offers (an old plan's "roadside" reads as a hamlet, "core" as a city). */
export const PROFILE_CHOICES = ["hamlet", "village", "town", "city"];

/**
 * Each field's words: label, help (a tooltip), auto (what happens when it's left empty, when that isn't a plain
 * value), more (shown under "More" as less used), values and kind (when the window shows it differently from its
 * spec), names (words for enum values), hidden (never shown: a field the generator ignores for now).
 * Keyed by "<type>.<field>", or "*.<field>" for every type.
 */
/** A formal garden's own fields. */
const FORMAL_FIELDS = new Set(["layout", "center", "beds", "edging", "planting"]);

export const FIELD_TEXT = {
  "*.name": { label: "Name", help: "What the window calls it, in place of its id", auto: "its id" },
  "*.class": { label: "Kind" },

  "road.width": { label: "Width", help: "How wide it is, in feet" },
  "road.surface": { label: "Surface", names: { dirt: "dirt", slush: "slush", snow: "snow", trodden: "trodden earth", cobble: "cobbles", gravel: "gravel", grass: "grass", mud: "mud", flagstone: "flagstones", setts: "square setts", herringbone: "herringbone brick", brick: "brick", tiles: "stone tiles" } },
  "road.ruts": { label: "Cart ruts", help: "Two worn ruts along the middle" },
  "road.straight": { label: "Straight", help: "Straight lines between its points instead of a smooth curve through them" },
  "road.sewer": { label: "Sewer Below", help: "On a battle map: a sewer under it on the level below (the cellars' level), a channel of water between walkways, manholes in the road with ladders down, cellars close by broken through to it", more: true },
  "road.sunken": { label: "Sunken", help: "On a battle map: how many feet below the ground either side it runs, in a cut with a bank each side (a cliff past 5 ft)", auto: "at the ground's level", more: true },

  "water.width": { label: "Width", help: "How wide it is at its first point, in feet" },
  "water.endWidth": { label: "End width", help: "How wide it is at its last point, in feet: it widens or narrows smoothly along the way", auto: "the same all along" },
  "water.widths": { hidden: true }, // a width at each point, for plans written by hand
  "water.shore": { label: "Shore", names: { sand: "sand", pebbles: "pebbles", rocks: "rocks", grass: "grass", marsh: "marsh", reeds: "reeds" }, auto: "picked from its seed" },
  "water.frozen": { label: "Frozen" },
  "water.straight": { label: "Straight", help: "Straight lines between its points (a canal) instead of a smooth curve" },
  "water.depth": { label: "Depth", help: "On a battle map: how far below the ground its bed lies, in feet (0 for none). Its middle is deep water to swim on a river or canal; a stream is shallow all across" },
  "water.banks": { label: "Banks", names: { bank: "steep banks", cliff: "cliffs", slope: "walkable slopes" }, help: "On a battle map: how its banks come down to the water. A cliff stops walkers (they climb, leap or fly); a bank or slope slows them. A bank deeper than 10 ft (where a stream cuts through higher ground) is a cliff" },
  "water.rock": { label: "Bank rock", names: { earthy: "earthy brown stone", slate: "gray slate", mossy: "mossy stone" }, auto: "picked from its seed", more: true },
  "water.ice": { label: "Ice", names: { edges: "along its banks", none: "none" }, help: "On a battle map in winter: shelves of ice along both banks with an open channel between (ice is difficult terrain). Frozen covers it all", auto: "along its banks in winter", more: true },
  "water.climbDC": { label: "Climb DC", help: "On a battle map, where its banks are cliffs: the DC of the check to climb them, shown when a walker is stopped at one", auto: "15, natural rock's", more: true },

  "dock.width": { label: "Width", help: "How wide it is, in feet" },
  "dock.material": { label: "Built of", names: { stone: "stone", wood: "timber" } },

  "crossing.angle": { label: "Angle", help: "Bridges and fords are turned to their road when one crosses the water nearby", more: true },
  "crossing.length": { label: "Length", help: "In feet; a bridge is made long enough for its water whatever this says" },
  "crossing.width": { label: "Width", help: "In feet; a bridge is made at least as wide as its road" },
  "crossing.frozen": { label: "Frozen" },

  "square.surface": { label: "Paving", names: { dirt: "dirt", slush: "slush", snow: "snow", trodden: "trodden earth", cobble: "cobbles", gravel: "gravel", grass: "grass", mud: "mud", flagstone: "flagstones", setts: "square setts", herringbone: "herringbone brick", brick: "brick", tiles: "stone tiles" } },
  "square.radial": { label: "Streets ring it", help: "The district's streets circle the square and run out from it" },
  "square.market": { label: "Market stalls", help: "Stalls in rows across the square, with lanes between, clear of what stands in its middle" },
  "square.middle": { label: "In its middle", help: "A fountain or a market cross near its middle, clear of the roads through it", names: { fountain: "a fountain", cross: "a market cross", none: "nothing" }, auto: "picked from its seed" },

  "building.roof": { label: "Roof" },
  "building.use": { label: "Use", names: USE_NAMES, help: "What it's for: a notable use (an inn, a temple, a trade) gets a hidden label on the scene, for the GM", auto: "a house" },
  "building.rooms": { label: "Rooms", help: "Its rooms on a battle map, in words: \"common room with stage, kitchen, 2 bedrooms, storeroom\". The first meets the front door. Empty: rooms by its use", auto: "rooms by its use" },
  "building.floors": { label: "Floors above", help: "How many floors it has above the ground floor on a battle map, each a level of the scene (0 to 3; a tower of its own 2 to 7). Empty: by its use (an inn's guest floor, a keep's two, a big house's now and then)", auto: "by its use" },
  "building.crypt": { label: "Crypt", help: "On a battle map, a temple's or shrine's crypt: its cellar a hall of tombs and burial niches, and through a door in its wall a gallery of niches, an ossuary and a tomb reaching out under the ground around it", more: true },
  "building.attic": { label: "Attic", help: "On a battle map: a floor more above, under its roof, its floor in from the eaves where the roof comes down too low to stand", more: true },
  "building.cellar": { label: "Cellar", kind: "tristate", help: "Whether it has a cellar under it on a battle map, a level of its own. Empty: by its use (an inn's, a mansion's, a keep's)", auto: "by its use" },
  "building.upstairs": { label: "Upstairs rooms", help: "The rooms of each floor above, in words: \"7 bedrooms\". Three or more are laid off a corridor. Empty: by its use", auto: "by its use", more: true },
  "building.cellarRooms": { label: "Cellar rooms", help: "The cellar's rooms, in words: \"cellar, storeroom\". Empty: by its use", auto: "by its use", more: true },
  "building.roofStyle": { label: "Roof form" },
  "building.height": { label: "Height", help: "In feet; taller buildings cast longer shadows" },
  "building.chimney": { label: "Chimney", kind: "tristate", auto: "the generator decides" },
  "building.rot": { label: "Turned", help: "Degrees clockwise", more: true },
  "building.variant": { label: "Art piece", help: "Which of the roof art's pieces it uses; else picked from the seed", more: true },
  "building.subject": { label: "Subject", help: "On a street map whose neighbors are roofs only, this building is drawn in full", more: true },
  "building.tower": { label: "Tower", help: "Drawn as a tower: a flat roof inside a parapet (a round one too, if its roof form is flat)", more: true },
  "building.crenels": { label: "Battlements", help: "A tower's parapet notched as battlements", more: true },
  "building.ruin": { label: "Ruin", help: "Drawn as a roofless ruin: its walls broken, rubble inside", more: true },
  "building.towerUse": { label: "Tower of its own", names: { watch: "Watchtower", wizard: "Wizard's Tower", lighthouse: "Lighthouse", bell: "Bell Tower", prison: "Prison Tower" }, help: "On a battle map, a tower of its own: thick stone walls, its floors one above another with one stair through them, its rooms, top and cellar by what it's for. Empty: an ordinary building", auto: "an ordinary building" },
  "building.top": { label: "Tower top", names: { roof: "Open roof with battlements", lantern: "Lantern room with a gallery", belfry: "Belfry, open on four sides", cone: "Top room under a roof" }, help: "What a tower of its own has at the top, its own level of the scene when it's an open roof. Empty: by what it's for", auto: "by what it's for", more: true },
  "building.balcony": { label: "Balcony", help: "The floor of a tower of its own with a balcony off it (1 is the second floor). Empty: none", auto: "none", more: true },
  "building.outerStair": { label: "Outside stair", help: "A tower of its own entered up a stair outside its wall to a door on its second floor, with no door on the ground", more: true },
  "building.fallen": { label: "Floors fallen", help: "How many floors have fallen from a tower's top: the floor left on top open to the sky, its wall breached, rubble at its foot", more: true },
  "building.bridge": { hidden: true },
  "building.shipKind": { label: "Ship", names: { cog: "Merchant Cog", warship: "Warship", galley: "Galley" }, help: "On a battle map, a ship: its hull along the building's turn, the bow that way, its decks as levels of the scene. Empty: a building", auto: "a building" },
  "building.gangway": { label: "Gangway", names: { port: "Port (left of the bow)", starboard: "Starboard (right of the bow)" }, help: "A docked ship's gangplank, from a gap in the rail amidships across to the quay on that side. Empty: none, as at sea", auto: "none", more: true },
  "building.sides": { label: "Sides", help: "A round building drawn with this many sides instead (a tower of its own, say): 5 to 12. Empty: round", auto: "round", more: true },
  "building.chimneyAt": { hidden: true },
  "district.notables": { hidden: true }, // (Quick Start's: a temple, inn or smithy asked for or left out)
  "district.anchorToward": { hidden: true },
  "district.anchorForm": { hidden: true }, // set by Quick Start apart from its neighbors'; else its kind's forms in turn
  "building.join": { hidden: true },
  "building.cut": { hidden: true },

  "district.profile": { label: "Type", kind: "enum", values: PROFILE_CHOICES, help: "Hamlet: houses on the roads only. Village: a few lanes, deep plots. Town: long plots with back lanes. City: dense rows and alleys." },
  "district.character": { label: "Character", names: CHARACTER_NAMES, help: "What it's for: shifts its plots, house shapes, gardens, roofs and streets (homes changes nothing)" },
  "district.trades": { label: "Trades", names: TRADE_NAMES, help: "The trades worked there, each placed by its own rule (tanners by the water, smiths by the roads)", auto: "none, or a crafts district's mix" },
  "district.anchor": { label: "Centerpiece", help: "Its character's great building on its own square, placed first so the streets lead to it: a cathedral, a palace, the market square and hall, a guildhall, a customs house, a keep, a shrine" },
  "district.anchorAt": { label: "Centerpiece place", names: { middle: "In the middle", side: "Off to one side", edge: "At its edge" }, help: "Where its centerpiece stands: in the middle, its streets ringing it and leading out from it; off to one side; or at its edge, often on a main road", auto: "picked from the map's seed" },
  "district.notable": { label: "Notable buildings", help: "A temple, an inn and a smithy of its own, as a place its size would have" },
  "district.blocks": { label: "Block Level", help: "Drawn as blocks of roofs between its streets rather than house by house, as a city too big to draw house by house is. Make This Ward draws it house by house as a map of its own", more: true },
  "district.streets": { label: "Own streets", help: "Lays streets and lanes of its own between the roads through it. Off, it has only the roads and streets drawn in the plan (as on a battle map zoomed from an overview, whose streets came with it)", more: true },
  "district.uses": { label: "Uses", help: "Its character's buildings and trades: warehouses, mansions, workshops, shops. Off, its houses are all plain (as on a battle map zoomed from an overview, whose notable buildings came with it)", more: true },
  "district.gardens": { label: "Gardens", help: "The share of houses with a tended garden (0 to 1)", auto: "its character's" },
  "district.institutions": { label: "Institutions", help: "Buildings of its own it has besides its character's: a guildhall, a hospital, a bathhouse, an archive, an arsenal, an exchange, a college, an arena, a great inn or a mooring mast", auto: "none", names: { guildhall: "guildhall", hospital: "hospital", bathhouse: "bathhouse", archive: "archive", arsenal: "arsenal", exchange: "exchange", college: "college", arena: "arena", "great-inn": "great inn", "mooring-mast": "mooring mast" }, more: true },
  "district.ring": { label: "Ring", help: "Its ring in a city of rings, 1 the oldest: older rings have closer, crooked streets and narrower, taller houses", auto: "none", more: true },
  "district.rings": { label: "Rings", help: "How many rings its city has", auto: "none", more: true },
  "district.density": { label: "Built up", help: "Below 1, some plots are left empty (0 to 1)", more: true },
  "district.surface": { label: "Street surface", help: "Else the surface of a road through it", auto: "its road's" },
  "district.bend": { label: "Bend", help: "How much its streets wander, in degrees", auto: "its type's", more: true },
  "district.spacing": { label: "Street spacing", help: "How far apart its main streets run, in feet", auto: "its type's", more: true },
  "district.axis": { label: "Street direction", help: "Degrees; its main streets run this way where no road steers them", auto: "from its roads", more: true },
  "district.spacious": { label: "Spacious", help: "Wider plots, houses farther apart (0 to 1)" },
  "district.crofts": { label: "Crofts", help: "The share of plots with a small field behind (0 to 1)", auto: "its type's" },
  "district.croftDepth": { label: "Croft depth", help: "How far back a croft runs, as a share of the plot behind the yard", auto: "its type's" },
  "district.croftFence": { label: "Croft fence", names: { all: "all around", sides: "sides only", none: "none" }, auto: "its type's" },
  "district.dressing": { label: "Dressing", names: CHARACTER_NAMES, help: "On a battle map, the street furniture and stalls of another character than its houses' (a village's market place among its homes)", auto: "its character's", more: true },
  "district.rows": { label: "Rows", help: "On a battle map, a town's or city's houses side by side along its streets, wall to wall", more: true },
  "district.neighbors": { label: "Neighbors", names: { roofs: "Roofs only", inside: "Full interiors" }, help: "On a battle map, how its houses stand: roofs only (closed, no way in, their roofs painted on the map) or in full with their rooms", auto: "in full", more: true },
  "district.plotLines": { label: "Plot lines", help: "Fences around yards and crofts in hamlets and villages, faint walls between long plots elsewhere" },
  "district.roofs": { label: "Roofs", help: "The roof materials its houses choose from", auto: "a mix for its type" },
  "district.roofStyles": { label: "Roof forms", help: "The roof forms its houses choose from", auto: "its type's mix" },

  "area.surface": { label: "Surface", auto: "trodden ground" },
  "area.fence": { label: "Fence", auto: "none" },
  "area.rot": { label: "Turned", help: "Degrees; a turned area can't be reshaped by its corners yet", more: true },
  "area.density": { label: "Density", help: "Sparse: lone trees and small clumps. Open: big trees standing apart, like wood pasture. Thick: groves with clearings. Dense: crowns touching, a few gaps. A wood drawn bigger or smaller keeps its look", auto: "thick", names: { sparse: "sparse", open: "open", thick: "thick", dense: "dense" } },
  "area.trees": { label: "Tree count", help: "A set number of trees, in place of the density (setting one clears the other)", auto: "from its density and size", more: true },
  "area.mix": { label: "Leafy share", kind: "share", key: "bare", help: "The share of leafy trees; the rest are firs (0 to 1)", auto: "by density and season: outside winter half to three quarters leafy (0.5 sparse, 0.75 open, 0.7 thick, 0.6 dense), in winter mostly firs" },
  "area.style": { label: "Style", names: { green: "village green", formal: "formal garden" }, auto: "village green" },
  "water.shallows": { label: "Shallows", help: "Gravel bars on the inside of its bends" },
  "water.islands": { label: "Islands", help: "Small islands where it runs wide and straight, on a settlement map (0 to 6)" },
  "water.great": { label: "Great Lake", help: "A lake ships sail, its harbor built as the sea's (a headland city's lake)" },
  "area.cleared": { label: "Cleared near town", help: "Its trees thin toward the town: scattered trees, stumps, logs and woodpiles near it, thick woods farther off" },
  "area.light": { label: "Light", names: { none: "none", fungus: "glowing fungus", crystals: "glowing crystals" }, help: "A chambered cave's glow: patches of fungus or crystals along the walls, each a dim light" },
  "area.water": { label: "Water", names: { none: "none", pool: "pools", stream: "a stream", both: "pools and a stream" }, help: "A chambered cave's water: pools in a chamber or two, a stream along a tunnel" },
  "area.openness": { label: "Open ground", names: { tight: "tight passages", medium: "passages and chambers", open: "wide caverns" }, help: "How much of the cave is open ground" },
  "area.corridors": { label: "Corridors", names: { narrow: "one square", wide: "two squares" } },
  "area.doors": { label: "Doors", names: { none: "none", some: "some", all: "every one" }, help: "Where corridors meet rooms" },
  "area.secrets": { label: "Secrets", names: { none: "none", some: "some", many: "many" }, help: "A designed dungeon's secret doors: none; some (its secret passage, or one of a maze's rooms); many (its side rooms behind secret doors too, or every room of a maze)" },
  "area.traps": { label: "Traps", names: { none: "none", few: "few", some: "some", many: "many" }, help: "A designed dungeon's traps, each going off on its own as a token steps in: none; few (its pit and trapped short way, or a maze's false floor); some (up to two more); many (up to five more)" },
  "area.tells": { label: "Tells", names: { faint: "faint", shown: "shown", none: "none" }, help: "Marks painted near each trap (scratches, scorch, an odd flagstone, holes in the wall): faint, for a sharp eye; shown plainly; or none" },
  "area.setPieces": { label: "Set Pieces", names: { none: "none", one: "one", two: "two" }, help: "A designed dungeon's set pieces, from a lever that opens a far door, a vault door to the goal that opens only with two levers pulled, and a pair of portals that each carry a token to the other" },
  "region.trap": { label: "Hazard", names: { quicksand: "quicksand", scree: "loose scree", bridge: "rotten footbridge", web: "webs" }, help: "What the hazard is, going off as a token steps in: you're told in chat, with the system's hazard to roll" },
  "area.design": { label: "Design", names: { rooms: "split from its ground (a dungeon's rooms, a cave's smoothed rock)", graph: "from what it's for (a dungeon)", maze: "a maze (a dungeon)", chambers: "chambers and tunnels (a cave)" }, help: "For a cave, chambers and tunnels: chambers joined by winding tunnels, a mouth lit by daylight, water, a ledge, stalagmites and glow. For a dungeon, from what it's for: an entrance, a goal behind a locked door and its key, a trapped short way, a secret passage and a pit, then rooms laid out to fit. A maze: twisting passages with loops, a lair at its heart, small rooms and shifting doors" },
  "area.scale": { label: "Size", names: { lair: "a lair (4 to 6 rooms)", complex: "a complex (8 to 12 rooms)", sprawling: "sprawling (wings off a hub, 15 to 25 rooms)", mega: "a megadungeon (a sprawling level on each level)" }, help: "How big a designed dungeon is: a sprawling one is wings off a hub, each with its own lock and key; a maze's heart grows and it has 1, 3, 5 or 7 small rooms" },
  "area.levels": { label: "Levels", help: "How many levels a dungeon designed from what it's for has, each a level of the scene joined by stairs (three for a megadungeon if empty)", auto: "by its size" },
  "area.theme": { label: "Theme", names: { crypt: "crypt", prison: "prison", temple: "temple", sewer: "sewer", mine: "mine", vault: "vault" }, help: "What a designed dungeon or maze was built as: its rooms' names, shapes and furniture", auto: "by seed" },
  "area.wear": { label: "Wear", names: { some: "cracks, rubble, moss, puddles", none: "none" } },
  // (a tree village's great trees and a cliff's face, set by Quick Start; how many ledges a cliff's dwellings have)
  "area.perches": { hidden: true },
  "area.face": { hidden: true },
  "area.rock": { hidden: true },
  "area.tiers": { label: "Tiers", help: "Cliff dwellings: how many ledges, one behind and above another, each a level of the scene, as many as the cliff's rock has room for." },
  // (an arena's stands; the points saying where its box and its stair down are)
  "area.stands": { label: "Stands", help: "An arena: how deep its stands are from the sand's edge to the outer wall, in squares: five at least, for its stair halls, and as many as leave its sand three squares across." },
  "area.boxAt": { hidden: true },
  "area.downAt": { hidden: true },
  "area.mouth": { label: "Way Out", names: { n: "north", e: "east", s: "south", w: "west" }, help: "The side of the map a chambered cave's mouth or a mine's adit runs out to, when a chamber or the entrance is near enough to it; else the side nearest one" },
  "area.track": { label: "Mine Works", help: "A dungeon laid from its graph, as a working mine: a gallery from its entrance out to the map's edge, open to daylight; a cart track from there along its main way to its goal, a spur to its ore store; ore carts; timber props across its galleries. Best with the Mine theme and wide corridors", more: true },
  "place.name": { label: "Name" },
  "place.seed": { label: "Its map's seed", help: "The seed Make This Town gives the place's own map; else one from the region's", more: true },
  "*.made": { hidden: true }, // (the generator's fingerprint on a place, road or crossing it made: land/places.mjs)
  "place.site": { hidden: true }, // (on generated land: what its own map should know, from Quick Start)
  "terrain.class": { names: { range: "a range", peak: "a peak", land: "land", sea: "sea", basin: "a basin", plateau: "a plateau", lowland: "lowland", hardness: "hard or soft rock", climate: "wetter or warmer", biome: "a biome", lock: "kept as it is" } },
  "terrain.height": { label: "Height", help: "How high it rises: 1 is high mountains" },
  "terrain.width": { label: "Width", help: "The range's core, in miles; foothills reach about four and a half times as far" },
  "terrain.hard": { label: "Hard rock", help: "How slowly it wears: 1 stays sharp however old the land" },
  "terrain.ridges": { label: "Flanking ridges", help: "Lesser ridges beside the spine, 0 to 4", more: true },
  "terrain.age": { label: "Age", names: { young: "young and sharp", mature: "mature", old: "old and worn" } },
  "terrain.radius": { label: "Radius", help: "In miles" },
  "terrain.volcanic": { label: "A volcano", help: "A cone with a crater (a lake in it where it's wet)" },
  "terrain.strength": { label: "Strength", help: "How firmly the land follows it" },
  "terrain.depth": { label: "Depth", help: "How far it sinks: a lake where it's wet, a salt flat where it's dry" },
  "terrain.wetter": { label: "Wetter", help: "More rain here (below 0, less)" },
  "terrain.warmer": { label: "Warmer", help: "Warmer here (below 0, colder)" },
  "terrain.biome": { label: "Biome", kind: "enum", values: BIOMES, names: { "cold-steppe": "cold steppe", "temperate-forest": "temperate forest", "temperate-rainforest": "temperate rainforest", "hot-desert": "hot desert", "seasonal-forest": "seasonal forest", "salt-flat": "salt flat" }, help: "Painted here whatever the climate" },
  "terrain.color": { label: "Color", help: "For a biome of your own" },
  "terrain.reacts": { label: "The world reacts", help: "Off: paints this biome here and changes nothing else. On: changes the rain and temperature here, so rivers and nearby land follow. Regenerates the land." },
  "terrain.rot": { label: "Turned", help: "Degrees clockwise", more: true },
  "realm.class": { hidden: true },
  "realm.color": { label: "Color", kind: "color", help: "The band inside its border and its color in the political view. A realm the generator made never shares a color with a neighbor." },
  "realm.capital": { label: "Capital", kind: "enum", required: true, help: "The place it's ruled from: its crown moves there, and its land is grown again from it, so the borders move too" },
  "realm.kind": { label: "Kind", names: { naval: "a sea realm", river: "a river realm", highland: "a highland realm", nomadic: "nomads", generic: "a land realm" }, help: "How it grows: a sea realm across water, a river realm along its rivers, a highland realm over the hills, nomads across open country" },
  "realm.form": { label: "Rule", help: "How it's ruled; its name follows when the generator names it" },
  "realm.might": { label: "Might", help: "How far it grows against its neighbors (1 is even; 2 grows twice as far before it meets one)" },
  "realm.relations": { hidden: true },
  "realm.culture": { hidden: true },
  "culture.class": { hidden: true },
  "place.note": { label: "Notes", help: "For the GM: what it is and a use for it. The gazetteer writes it out." },
  "route.class": { names: { "sea-lane": "sea lane", ferry: "ferry", caravan: "caravan route", trail: "trail" } },
  "route.from": { hidden: true },
  "route.to": { hidden: true },
  "culture.name": { label: "Name", help: "The places and realms on its land are named in its way" },
  "culture.seed": { hidden: true },
  "culture.nameSet": { hidden: true },
  "area.feature": { label: "On the green", names: { pond: "a pond", well: "a well", maypole: "a maypole", cross: "a market cross", none: "nothing" }, help: "A village green's", auto: "by seed" },
  "area.layout": { label: "Walks", names: { quartered: "quartered", saltire: "saltire", "goose-foot": "goose foot", concentric: "concentric", canal: "long canal", compartments: "compartments" }, help: "A formal garden's", auto: "by seed" },
  "area.center": { label: "Center", names: { basin: "basin", fountain: "fountain", statue: "statue", sundial: "sundial", "rond-point": "rond-point" }, help: "A formal garden's", auto: "by seed" },
  "area.beds": { label: "Beds", names: { lawn: "lawn", parterre: "parterre", kitchen: "kitchen beds", orchard: "orchard" }, help: "A formal garden's", auto: "by seed" },
  "area.edging": { label: "Edging", names: { hedge: "hedge", wall: "low wall", none: "none" }, help: "Around a formal garden's beds", auto: "by seed" },
  "area.planting": { label: "Trees", names: { avenue: "avenue", quincunx: "quincunx", bosquets: "bosquets", none: "none" }, help: "A formal garden's", auto: "by seed" },
  "area.system": { label: "Field system", names: { patchwork: "hedged patchwork", strips: "open strips" }, help: "Else picked from its seed", auto: "by seed" },
  "area.fieldSize": { label: "Field size", help: "About how big a field (or a furlong of strips) is, in feet", auto: "by system" },
  "area.border": { label: "Border", help: "What bounds its fields, or a cemetery: a hedge, a drystone wall or nothing", auto: "by seed" },
  "area.margin": { label: "Margin", help: "The grass it keeps between itself and the houses, in feet", auto: "75 to 200" },
  "area.coverage": { label: "Cultivated", help: "The share of its fields that are farmed; the rest is grass (0 to 1)", auto: "0.65" },
  "area.grazed": { label: "Grazed", help: "Every enclosed field kept as pasture, none plowed or sown" },
  "area.form": { label: "Farmstead form", names: { ell: "house and barn at a right angle", row: "house and byre end to end", court: "around a yard", pair: "facing across a yard", long: "a longhouse and its shed", spread: "spread about the yard" }, help: "How its house and barns stand", auto: "house and barn at a right angle" },

  "height.height": { label: "Height", help: "In feet: how far its ground stands above the ground around it (below zero, a hollow). A token's elevation follows it on the scene" },
  "height.edge": { label: "Edge", names: { cliff: "a cliff", bank: "a steep bank", slope: "a walkable slope" }, help: "How its edge comes down. A cliff stops walkers (they climb, leap or fly); a bank or slope slows them", auto: "a bank for 5 ft or less, else a cliff" },
  "height.edges": { hidden: true },
  "region.class": { names: { difficult: "difficult terrain", greater: "greater difficult terrain", hazard: "a hazard", cover: "cover", squeeze: "a squeeze", note: "a note" } },
  "trail.class": { names: { foot: "footprints", hoof: "hoofprints", paw: "paw prints", wheel: "wheel ruts" } },
  "light.bright": { label: "Bright light", help: "How far its bright light reaches, in feet" },
  "light.dim": { label: "Dim light", help: "How far its dim light reaches, in feet (at least as far as its bright light)" },
  "light.color": { label: "Color", kind: "color", help: "Its light's color, like #ffc56b (a lantern's warm yellow)" },
  "light.alpha": { label: "Color strength", help: "How strongly its color tints what it lights, 0 to 1", more: true },
  "light.animation": { label: "Flicker", names: { none: "none", torch: "a torch's", flame: "a fire's", pulse: "a slow pulse", wave: "a wave", fog: "drifting fog" } },
  "light.dark": { label: "Lit after dark", help: "Lit only from dusk on (a lamp's); else always lit" },
  "gradient.class": { names: { wealth: "wealth (slate and tile roofs)", warmth: "warmth (no snow on roofs in winter)", ruin: "ruin (burned out, roofless)" } },
  "gradient.name": { label: "Name", help: "What it is, for the GM (\"The Burned Quarter\")" },
  "gradient.reach": { label: "Reach", help: "How far out it reaches, in squares, fading to nothing there" },
  "gradient.strength": { label: "Strength", help: "How strong it is at its point, 0 to 1" },
  "entrance.class": { names: { cave: "cave mouth", adit: "mine adit", stair: "stair down" } },
  "entrance.name": { label: "Name", help: "Its name, on the GM's pin once it's linked to the map behind it" },
  "entrance.rot": { label: "Facing", help: "The way it faces, in degrees (0 south, 90 west, 180 north, 270 east); a cave's mouth or an adit near a cliff faces the cliff's low ground whatever this says" },
  "entrance.width": { label: "Width", help: "How wide it is, in squares" },
  "story.name": { label: "Name", help: "A few words on its pin, which only the GM sees (\"Overturned cart\")" },
  "story.note": { label: "Note", help: "What happened here, for the GM: shown when its pin is opened, and in the map's notes" },
  "region.note": { label: "Note", help: "Shown to the GM when a token moves into it: what it is and what it does (\"Squeezing between the wagons\")" },
  "region.rot": { label: "Turned", help: "Degrees clockwise", more: true },
  "height.rock": { label: "Rock", names: { earthy: "earthy brown stone", slate: "gray slate", mossy: "mossy stone" }, auto: "picked from its seed" },
  "height.climbDC": { label: "Climb DC", help: "Where its edge is a cliff: the DC of the check to climb it, shown when a walker is stopped at it", auto: "15, or 20 with sharp corners (a cut or built face)", more: true },
  "height.rot": { label: "Turned", help: "Degrees clockwise; a turned rise can't be reshaped by its corners yet", more: true },
  "height.straight": { label: "Sharp corners", help: "Its corners kept sharp (a quarry's cut, a built terrace); else rounded as ground lies", more: true },
  "height.sheer": { label: "Sheer", help: "No way up is wanted. Otherwise, when no slope or ramp leads up to its top, the map's notes say its top can't be reached on foot", more: true },

  "wall.height": { label: "Height", help: "In feet" },
  "wall.straight": { label: "Straight", help: "Straight lines between its points (a town wall's runs) instead of a smooth curve" },
  "wall.thickness": { label: "Thickness", help: "How thick the wall is, in feet" },
  "wall.towers": { label: "Towers", names: { roofed: "roofed", open: "open, with battlements", mixed: "some of each" }, auto: "picked from its seed" },
  "wall.towerShape": { label: "Tower shape", names: { round: "round", square: "square", mixed: "some of each", corners: "round corners, square between" }, auto: "picked from its seed (a palisade's are square; on a battle map round at the corners, square between)" },
  "wall.towerSpacing": { label: "Tower spacing", help: "About how far apart its towers stand along a straight run, in feet; there's one at every corner too", more: true },
  "wall.outside": { label: "Outside", names: { none: "nothing", ditch: "a dry ditch", moat: "a moat" }, help: "What runs along its outside" },
  "wall.ditchWidth": { label: "Ditch width", help: "How wide its ditch or moat is, in feet" },
  "wall.side": { label: "Outside is on the", names: { left: "left", right: "right" }, help: "For a wall that isn't a closed loop: which side is outside, going along it from its first point (a closed loop's outside is outward)", more: true, byClass: { cliff: { label: "Drop is on the", help: "Which side of its line the low ground lies, going along it from its first point: its line is the top edge", more: false } } },
  "wall.rock": { label: "Rock", names: { earthy: "earthy brown stone", slate: "gray slate" }, auto: "picked from its seed" },
  "wall.climbDC": { label: "Climb DC", help: "On a battle map: the DC of the check to climb the cliff, shown when a walker is stopped at it", auto: "15, natural rock's" },

  "prop.rot": { label: "Turned", help: "Degrees clockwise. At 0 a cart, wagon, boat, bedroll or animal runs down the map (a wagon's shafts and an animal's head to the south); a sledge lies across it", notFor: ["tree"] }, // a tree is turned at random
  "prop.species": { label: "Tree", kind: "enum", values: ["conifer", "bare"], names: { conifer: "fir", bare: "leafy" }, auto: "leafy" },
  "prop.size": { label: "Size", help: "Its length in feet along its longest side (a wagon's with its shafts; a tree's crown across); else the usual size", more: true },
  "prop.variant": { label: "Look", help: "Which of its pictures it's drawn with, counting from 0 (a tent's cloth, say); else one picked from its seed", auto: "picked from its seed", more: true },

  "label.text": { label: "Text" },
  "label.show": { label: "Shown to", names: { gm: "the GM only", all: "everyone" } },
  "label.size": { label: "Size" },
  "label.angle": { label: "Turn", help: "Degrees clockwise. A label dropped on a road or water turns along it; drag the dot beside a picked label to turn it by hand" },
  "label.color": { label: "Color", kind: "color", help: "Left as the plan's label color unless set" },
  "label.font": { label: "Font", kind: "font", help: "Left as the plan's label font unless set" },
  "label.alpha": { label: "Opacity", help: "Lower for quiet labels, like a wood's or a field's name" },
  "label.of": { hidden: true },
  "label.offset": { hidden: true },
};

const REALM_KINDS = ["none", "few", "some", "many"];

/** The places a realm can be ruled from: the map's cities, towns, castles and villages, biggest first, its own capital among them. */
function capitalChoices(plan, realm) {
  const rank = { city: 0, town: 1, castle: 2, village: 3 };
  // (not another realm's capital: two crowns on one place would be one realm)
  const ruled = new Set((plan?.features ?? []).filter((q) => isObj(q) && q.type === "realm" && q.id !== realm.id && typeof q.capital === "string").map((q) => q.capital));
  const seats = (plan?.features ?? []).filter((q) => isObj(q) && q.type === "place" && Array.isArray(q.at) && !ruled.has(q.id) && (rank[q.class] !== undefined || q.id === realm.capital));
  return seats.sort((a, b) => (rank[a.class] ?? 9) - (rank[b.class] ?? 9) || String(a.name ?? a.id).localeCompare(String(b.name ?? b.id)));
}

/** The settings a kept land holds (its shape and size): refused while it's kept; its rain, rivers and lakes still apply. */
export const KEPT_FIELDS = new Set(["land.type", "land.seaSide", "land.share", "land.mountains", "land.age", "land.plates", "land.plateaus", "land.volcanic", "land.coast", "land.seed", "@scale", "output.grid", "size.squares.0", "size.squares.1", "size.ftPerSquare"]);

/**
 * Whether a change moves an overland map's land, so the generator's towns, roads and realms are placed again on it:
 * the land's settings (not its names, name style, towns, realms, points of interest or whether it's kept), the seed, the size and grid,
 * and its painted terrain and drawn water. False for a map with no land.
 */
export function landMoved(before, after) {
  // (forgetting a kept land: it's made from its settings again, which moves it when terrain was painted while it was
  // kept, or it was kept by another generator)
  const keptBefore = isObj(before?.land?.keep), keptAfter = isObj(after?.land?.keep);
  if (keptBefore && !keptAfter) return (after.features ?? []).some((f) => isObj(f) && f.type === "terrain") || before.land.keep.gen !== GEN;
  // (painted terrain on a land kept in both: it waits until the land is forgotten, so it moves nothing yet)
  const sameKeep = keptBefore && keptAfter && before.land.keep.hash === after.land.keep.hash && before.land.keep.path === after.land.keep.path;
  const key = (plan) => {
    if (!isObj(plan?.land)) return null;
    const { names, keptNames, nameStyle, nameSet, towns, realms, sites, realmSizes, realmGrowth, troubles, gen, keep, ...landIn } = plan.land;
    // (the land's own seed, or the plan's when it has none: the same land either way)
    landIn.seed = landSeedOf(plan);
    return JSON.stringify([landIn, plan.size, plan.output?.grid ?? null, (plan.features ?? []).filter((f) => isObj(f) && ((f.type === "terrain" && !sameKeep) || f.type === "water"))]);
  };
  const a = key(before), b = key(after);
  return a !== null && b !== null && a !== b;
}

/** Whether a change paints the land: its painted terrain or drawn water differ (not its settings). */
export function drawnLandChanged(before, after) {
  const drawn = (plan) => JSON.stringify((plan?.features ?? []).filter((f) => isObj(f) && (f.type === "terrain" || f.type === "water")));
  return drawn(before) !== drawn(after);
}

/** The plan-wide settings, by path: what the "Plan" panel shows. */
export const PLAN_FIELDS = [
  { path: "name", label: "Name", kind: "string" },
  { path: "season", label: "Season", kind: "enum", values: SEASONS, help: "The season the map's art is drawn for: trees, crops, ground and snow" },
  { path: "style", label: "Style", kind: "enum", values: STYLES, names: { illustrated: "illustrated (drawn)", textured: "textured (map art)", ink: "ink (black and white)" }, help: "Illustrated draws the map in ink and color, with no art needed; ink the same in black ink on pale paper, as an engraved map; textured paints it from map art (your art folders, art you choose, or FA Nexus), made for battle maps" },
  { path: "output.dressing", label: "Map dressing", kind: "boolean", help: "A frame, a compass rose and a scale bar painted on the map; the map's name and a key to its notable buildings on hidden tiles (illustrated and ink styles)" },
  { path: "@scale", label: "Scale", kind: "enum", values: Object.keys(SCALES), overland: true, required: true, auto: "custom", names: { kingdom: "kingdom (240 by 160 mi)", realm: "realm (720 by 480 mi)", continent: "continent (2,400 by 1,600 mi)", world: "world (7,200 by 4,800 mi)", custom: "your own size" }, help: "Sets the map's size and its cells. The land is made again at the new size and the generator's towns, roads and realms are placed again on it; what you placed keeps its spot on the map" },
  { path: "output.grid", label: "Grid", kind: "enum", values: ["hex", "square"], overland: true, auto: "square", names: { hex: "hexes", square: "squares" }, help: "Hexes or squares, in the scene and for the map's size: the map keeps its miles" },
  { path: "land.towns", label: "Towns", kind: "enum", values: ["few", "some", "many"], overland: true, auto: "some", help: "How many towns, villages and castles Place Towns and Roads puts down" },
  { path: "land.sites", label: "Points of Interest", kind: "enum", values: ["none", "few", "some", "many"], overland: true, auto: "some", help: "How many inns, mines, watchtowers, forts, shrines, monasteries, lighthouses and the like Place Towns and Roads (or Reroll Places) puts down, each where the land, the roads and the realms put it, with a few of the wilds' secrets (lairs, caves, wrecks, standing stones, brigands, pirates, monsters). The bigger ones are labeled, and the wilds' are marks only. The secret ones (lairs, monsters, brigands, pirates and caves) are on a tile only the GM sees." },
  { path: "land.realms", label: "Realms", kind: "enum", values: ["none", "few", "some", "many"], overland: true, required: true, auto: "none", help: "How many realms Place Realms (or Reroll Realms) rules from the map's cities and towns, and Reroll Places keeps when it moves them (None: it takes the generator's away). It also sets how far each realm reaches, so changing it moves the borders of realms already placed" },
  { path: "land.realmSizes", label: "Realm Sizes", kind: "enum", values: ["varied", "even"], overland: true, auto: "varied", help: "Varied gives each realm its own might, so some grow great and others stay small; even grows them alike. Used when realms are placed again." },
  { path: "land.troubles", label: "Troubles", kind: "enum", values: ["none", "few", "some", "many"], overland: true, auto: "none", help: "Invasions, rebels, floods and plague are hatched on a tile only the GM sees." },
  { path: "land.realmGrowth", label: "Realm Growth", kind: "enum", values: ["slow", "normal", "fast"], overland: true, auto: "normal", help: "How far realms reach from their capitals: slow leaves more wild land between them, fast fills the land. The borders move at once; Reroll Realms puts the customs houses, forts and battlefields on the new borders." },
  { path: "land.nameStyle", label: "Names", kind: "enum", values: NAME_STYLES, overland: true, names: { english: "English countryside", mixed: "English places, older features", invented: "one invented tongue", custom: "the map's name set" }, help: "How the invented names of places, rivers, ranges, seas and the rest sound (a name set of your own: Name Sets). A name you give a place or feature is kept; the others are made from the land, so they change when the land is made again" },
  // The land itself (an overland map's Land group): changing one makes the land again, and the generator's towns,
  // roads and realms are placed again on it
  { path: "land.type", label: "Land", kind: "enum", values: LAND_TYPES, overland: true, group: "land", required: true, names: { continents: "continents", supercontinent: "one great continent", archipelago: "many islands", island: "an island", arc: "an island arc", coastal: "a coast", landlocked: "no sea", peninsula: "a peninsula", "inland-sea": "an inland sea" }, help: "What kind of land the map shows" },
  { path: "land.seaSide", label: "Sea side", kind: "enum", values: ["north", "south", "east", "west"], overland: true, group: "land", auto: "any, by the seed", help: "For a coast or a peninsula: the side the sea is on" },
  { path: "land.share", label: "Land share", kind: "number", min: 0.05, max: 0.97, overland: true, group: "land", auto: "by its kind", help: "How much of the map is land, from 0.05 to 0.97" },
  { path: "land.mountains", label: "Mountains", kind: "number", min: 0, max: 1, overland: true, group: "land", auto: 0.5, help: "From 0 (none) to 1 (many): how much of the land is hills and mountains" },
  { path: "land.age", label: "Age", kind: "enum", values: LAND_AGES, overland: true, group: "land", auto: "mature", names: { young: "young (sharp)", mature: "mature", old: "old (worn down)" }, help: "Young mountains are sharp and high; old ones worn round and low" },
  { path: "land.plates", label: "Plates", kind: "enum", values: LAND_AMOUNTS, numeric: true, overland: true, group: "land", auto: "by the map's size", help: "How many plates meet under the land: more plates, more ranges where they meet" },
  { path: "land.plateaus", label: "Plateaus", kind: "boolean", overland: true, group: "land", auto: false, help: "High flat land behind the ranges" },
  { path: "land.volcanic", label: "Volcanoes", kind: "boolean", overland: true, group: "land", auto: false, help: "Volcanic cones, with a lake in the crater where it's wet" },
  { path: "land.coast", label: "Coast", kind: "number", min: 0, max: 1, overland: true, group: "land", auto: 0.5, help: "From 0 (smooth) to 1 (rugged, with inlets and fjords)" },
  { path: "land.climate", label: "Climate", kind: "enum", values: ["temperate", "cold", "warm", "arid", "tropical", "auto"], overland: true, group: "land", auto: "temperate", names: { arid: "dry", auto: "by its latitude" }, help: "Sets the map's latitude and how wet it is (a world takes its span of latitudes instead)" },
  { path: "land.hemisphere", label: "Hemisphere", kind: "enum", values: ["north", "south"], overland: true, group: "land", auto: "north", names: { north: "northern", south: "southern" }, help: "Which side of the equator the map lies on: in the south, the cold is to the south" },
  { path: "land.wind", label: "Wind", kind: "enum", values: ["270", "90", "0", "180"], numeric: true, overland: true, group: "land", auto: "by the latitude", names: { 270: "from the west", 90: "from the east", 0: "from the north", 180: "from the south" }, help: "Where the rain comes from: the land past a range from it is drier" },
  { path: "land.rain", label: "Rain", kind: "enum", values: ["drier", "normal", "wetter"], overland: true, group: "land", auto: "normal" },
  { path: "land.rivers", label: "Rivers", kind: "enum", values: LAND_AMOUNTS, overland: true, group: "land", auto: "some", help: "How many rivers are drawn (the land's water is the same)" },
  { path: "land.lakes", label: "Lakes", kind: "enum", values: LAND_AMOUNTS, overland: true, group: "land", auto: "some" },
  { path: "land.seed", label: "Land seed", kind: "number", step: 1, whole: true, min: 1, overland: true, group: "land", auto: "the plan's seed", help: "The land's own seed: Reroll Land sets a new one. Changing the plan's seed changes the land only when this is left empty" },
  { path: "output.legend", label: "Key", kind: "boolean", overland: true, help: "A key in a corner of a dressed map: the symbols the map uses (towns, roads, bridges...), with the scale bar at its foot and the compass beside it. It's a tile of its own in the scene; the places it covers have no label" },
  { path: "output.scene.labelLook", label: "Label look", kind: "enum", values: ["bold", "ink"], overland: true, auto: "bold", names: { bold: "White with a black outline", ink: "Map ink: dark with a light outline" }, help: "How the made names look: white reads on any ground; map ink looks more like a printed map. Labels you place keep the Label Color" },
  { path: "output.places", label: "Places and roads", kind: "boolean", overland: true, help: "Show the towns, roads and bridges. They're saved as a layer of their own over the land: in the scene a tile you can hide or show, and the land is also saved without them" },
  { path: "output.realms", label: "Show realms", kind: "boolean", overland: true, auto: true, help: "Show the realms: their borders and color, their names and their capitals' crowns. Their borders, color and crowns are saved as a layer of their own under the places, in the scene a tile you can hide or show; their names are on the scene's labels layer, like the map's other names." },
  { path: "ground", label: "Ground", kind: "enum", values: SURFACES },
  { path: "size.squares.0", label: "Width", kind: "number", unit: "squares", min: 1, step: 1, required: true, help: "The map's width in squares" },
  { path: "size.squares.1", label: "Height", kind: "number", unit: "squares", min: 1, step: 1, required: true, help: "The map's height in squares" },
  { path: "size.ftPerSquare", label: "Feet a square", kind: "number", min: 1, max: 100, help: "25 suits a village or town, 5 a battle map" },
  { path: "output.pxPerSquare", label: "Pixels a square", kind: "number", min: 20, step: 1, whole: true, help: "The finished image's grid size, and so its size" },
  { path: "seed", label: "Seed", kind: "number", step: 1, whole: true, help: "Changing it redraws everything that has no seed of its own", more: true },
  { path: "output.format", label: "Image file", kind: "enum", values: ["auto", "webp", "jpeg"], names: { auto: "WebP, JPEG when big", webp: "WebP (smaller)", jpeg: "JPEG (saves faster)" }, more: true, help: "A big map saves several times faster as JPEG" },
  { path: "output.quality", label: "Image quality", kind: "number", min: 0.5, max: 1, step: 0.01, more: true, help: "From 0.5 to 1: higher keeps more detail and makes a bigger file" },
  { path: "output.scene.labelColor", label: "Label color", kind: "color", more: true, help: "Every label's color, unless a label sets its own (on an overland map the names it makes follow Label Look; with map ink, its place names take this color)" },
  { path: "output.scene.labelFont", label: "Label font", kind: "font", more: true, help: "Every label's font, unless a label sets its own" },
  { path: "output.scene.name", label: "Scene name", kind: "string", group: "scene" },
  { path: "output.scene.weather", label: "Weather", kind: "string", group: "scene", help: "A Foundry weather effect (snow, rain, fog...), or none; left empty, a battle map in winter snows. On a battle map rain also wets the painted ground, with puddles, and overcast (painted only, no Foundry effect) softens its shadows and dulls its colors" },
  { path: "output.scene.time", label: "Time of day", kind: "enum", values: ["day", "dawn", "dusk", "night", "dark"], names: { day: "day", dawn: "dawn", dusk: "dusk", night: "night, moonlit", dark: "a dark night" }, group: "scene", help: "Sets the scene's darkness and light (in place of Darkness and Global Light) and lights the lanterns and lamps after dark. A night is moonlit (dim light everywhere); a dark night has no moon" },
  { path: "output.scene.darkness", label: "Darkness", kind: "number", min: 0, max: 1, group: "scene" },
  { path: "output.scene.globalLight", label: "Global light", kind: "boolean", group: "scene" },
  { path: "output.scene.tokenVision", label: "Token vision", kind: "boolean", group: "scene" },
  { path: "output.scene.fog", label: "Fog of war", kind: "boolean", group: "scene" },
  { path: "output.scene.padding", label: "Padding", kind: "number", min: 0, max: 0.5, group: "scene" },
  { path: "output.scene.gridAlpha", label: "Grid strength", kind: "number", min: 0, max: 1, group: "scene" },
];

const textOf = (type, name) => FIELD_TEXT[`${type}.${name}`] ?? FIELD_TEXT[`*.${name}`] ?? {};

/**
 * A culture given a name set of its own (set: { name, text, from }), or given back to the map's names (null). Returns
 * { plan } or { error }.
 */
export function setCultureNameSet(plan, id, set) {
  const f = featureOf(plan, id);
  if (!f || f.type !== "culture") return { error: `There's no culture "${id}".` };
  if (set && (typeof set.text !== "string" || !set.text.trim())) return { error: "That name set has no rules in it." };
  const next = structuredClone(plan), g = featureOf(next, id);
  if (set) g.nameSet = { name: typeof set.name === "string" && set.name.trim() ? set.name.trim() : "Name Set", text: set.text, ...(set.from ? { from: set.from } : {}) };
  else delete g.nameSet;
  return { plan: next };
}

/** The feature with this id, or null. */
export function featureOf(plan, id) {
  return (Array.isArray(plan?.features) ? plan.features : []).find((f) => isObj(f) && f.id === id) ?? null;
}

/**
 * A feature's settings as the window shows them: [{ name, label, help, kind, values, names, unit, min, max, value,
 * auto, more }]. value is what the plan says (undefined when left out); auto describes what's used when it's left
 * out (a default value, or words). Only the fields its class uses.
 */
export function fieldsOf(plan, id) {
  const f = featureOf(plan, id);
  const t = f && TYPES[f.type];
  if (!t) return [];
  const out = [];
  // An unknown class is drawn as the type's first, so the window shows that
  const cls = t.classes ? (t.classes.includes(f.class) ? f.class : t.classes[0]) : undefined;
  // Water drawn along a path is a stream, river or canal; drawn as a shape, a pond, lake or sea
  // (painted terrain: kinds drawn the same way, a path, a point or a shape; a locked area waits for 1.4's brushes)
  const kinds = f.type === "water" ? t.classes.filter((c) => (Array.isArray(f.path) ? RUNNING : BODIES).includes(c))
    : f.type === "terrain" ? t.classes.filter((c) => c !== "lock" && terrainGeometry(c) === terrainGeometry(cls))
    : t.classes;
  // (a kind's words where it has them: a region's "squeeze" is "a squeeze")
  const kindNames = textOf(f.type, "class").names;
  if (t.classes && !textOf(f.type, "class").hidden) out.push({ name: "class", label: "Kind", kind: "enum", values: kinds, value: cls, auto: t.classes[0], ...(kindNames ? { names: kindNames } : {}) });
  // Water drawn as a shape (a pond, a lake) has no width and nothing to straighten
  const shaped = f.type === "water" && !Array.isArray(f.path);
  for (const [name, spec] of Object.entries(t.fields)) {
    if (spec.only && !spec.only.includes(cls)) continue;
    if (spec.kind === "stretches") continue; // (a height's edge stretches are set in the plan, by its outline's points)
    const base = textOf(f.type, name), txt = base.byClass?.[cls] ? { ...base, ...base.byClass[cls] } : base; // (a class's own words, a cliff's side, say)
    if (txt.hidden || txt.notFor?.includes(cls)) continue;
    // (a centerpiece only where the district's character has one, and not in a hamlet)
    if (f.type === "district" && (name === "anchor" || name === "anchorAt") && (!ANCHORED.has(characterOf(f)) || f.profile === "hamlet" || f.profile === "roadside")) continue;
    if (f.type === "district" && name === "anchorAt" && f.anchor === false) continue; // (no centerpiece, no place for it)
    if (shaped && (name === "width" || name === "straight")) continue;
    // (a way out's side only where there's one: a chambered cave's mouth, a mine's adit)
    if (f.type === "area" && name === "mouth" && !(f.class === "cave" ? f.design === "chambers" : f.track === true)) continue;
    // (a green's feature only on a green, a formal garden's parts only on one)
    if (f.type === "area" && f.class === "park" && (name === "feature" ? f.style === "formal" : FORMAL_FIELDS.has(name) && f.style !== "formal")) continue;
    const kind = txt.kind ?? (spec.kind === "enum" ? "enum" : spec.kind);
    const values = txt.values ?? spec.values;
    const dflt = fieldDefault(spec, cls);
    let value = f[name];
    if (kind === "share") value = isObj(f[name]) ? f[name][txt.key] : undefined;
    if (f.type === "district" && name === "gardens" && typeof value === "boolean") value = value ? null : 0; // older plans give true (its character's share)
    if (f.type === "district" && name === "profile" && Object.hasOwn(OLD_PROFILES, value)) value = OLD_PROFILES[value]; // an older plan's name for it
    if (f.type === "prop" && name === "species" && value !== undefined && value !== null) value = isConifer(value) ? "conifer" : "bare"; // "pine" is drawn, and shown, as a fir
    // (a realm's capital: any city, town, village or castle on the map, by name)
    if (f.type === "realm" && name === "capital") {
      const seats = capitalChoices(plan, f);
      // (a capital taken out of the plan, or none: shown as such, so picking any place is a change)
      const there = seats.some((q) => q.id === value);
      out.push({ name, label: txt.label, help: txt.help, kind: "enum", values: seats.map((q) => q.id), names: Object.fromEntries(seats.map((q) => [q.id, typeof q.name === "string" && q.name.trim() ? `${q.name} (${q.class})` : q.id])), unit: null, min: null, max: null, whole: false, value: there ? value : undefined, auto: value ? "Taken Out" : "None", more: false, required: true });
      continue;
    }
    let auto = txt.auto ?? (dflt === null || dflt === undefined ? null : dflt);
    // (a realm left without a color is drawn in its turn's: the one shown)
    if (f.type === "realm" && name === "color") { const k = (plan.features ?? []).filter((q) => isObj(q) && q.type === "realm" && Array.isArray(q.at)).indexOf(f); auto = REALM_COLORS[Math.max(0, k) % REALM_COLORS.length]; }
    if (f.type === "water" && name === "frozen" && dflt === null) auto = "in winter"; // a pond or lake left unset
    // A label's color and font fall back to the plan's; a name label's text to its feature's name
    if (f.type === "label" && name === "color") { const c = normalize(plan).output.scene.labelColor; auto = /^#[0-9a-f]{6}$/i.test(c ?? "") ? c : "#13202e"; }
    if (f.type === "label" && name === "font") auto = cleanFont(normalize(plan).output.scene.labelFont) ?? "Signika";
    if (f.type === "label" && name === "text" && f.of) { const o = featureOf(plan, f.of); auto = o ? `the name of ${o.name ?? o.id}` : null; }
    out.push({
      name, label: txt.label ?? name, help: txt.help ?? null, kind, values: values ?? null, names: txt.names ?? null,
      // (a building's floors: up to 3, but a tower of its own's)
      unit: spec.unit ?? null, min: spec.min ?? null, max: f.type === "building" && name === "floors" && !f.towerUse ? 3 : spec.max ?? null, whole: !!spec.integer,
      value, auto, more: !!txt.more,
    });
    // A landmark's roof, for all its buildings at once (blank when they differ); then, for a district, area or
    // landmark, its name on the map: a label that follows it (listed after its name)
    if (name === "name" && f.type === "landmark") {
      const roofs = new Set((Array.isArray(f.buildings) ? f.buildings : []).map((b) => b?.roof ?? "slate"));
      out.push({ name: ROOF_ALL, label: "Roof", help: "The roof of all its buildings", kind: "enum", values: ROOFS, names: null, unit: null, min: null, max: null, value: roofs.size === 1 ? [...roofs][0] : undefined, auto: roofs.size > 1 ? "mixed" : null, more: false, required: true });
    }
    if (name === "name" && (f.type === "district" || f.type === "area" || f.type === "landmark" || f.type === "place"))
      out.push({ name: NAME_LABEL, label: "Name on the map", help: "A label with its name that sits inside it and moves with it. Click the label to move it, turn it or change its look", kind: "boolean", values: null, names: null, unit: null, min: null, max: null, value: nameLabelsOf(plan, id).length > 0, auto: false, more: false, required: true });
  }
  return out;
}

/**
 * Checks and converts a value from the window for a field ({ kind, values, min, max }). Returns { value } (undefined
 * to leave the field out, so its default applies) or { error }.
 */
export function readValue(field, raw) {
  if (raw === undefined || raw === null || raw === "") return { value: undefined };
  switch (field.kind) {
    case "number":
    case "share": {
      const v = typeof raw === "number" ? raw : Number(String(raw).trim());
      if (!Number.isFinite(v)) return { error: `${field.label} should be a number.` };
      if (field.whole && !Number.isInteger(v)) return { error: `${field.label} should be a whole number.` };
      const min = field.kind === "share" ? 0 : field.min, max = field.kind === "share" ? 1 : field.max;
      if ((min !== null && min !== undefined && v < min) || (max !== null && max !== undefined && v > max))
        return { error: `${field.label} should be ${max !== null && max !== undefined ? `${min} to ${max}` : `at least ${min}`}.` };
      return { value: v };
    }
    case "boolean":
      return { value: raw === true || raw === "true" || raw === "on" };
    case "tristate":
      return raw === "yes" || raw === true ? { value: true } : raw === "no" || raw === false ? { value: false } : { value: undefined };
    case "enum":
      return field.values.includes(raw) ? { value: raw } : { error: `${field.label} can't be "${raw}".` };
    case "list": {
      const list = (Array.isArray(raw) ? raw : [raw]).filter((v) => field.values.includes(v));
      return { value: list.length ? field.values.filter((v) => list.includes(v)) : undefined };
    }
    case "string":
      return { value: String(raw).trim() || undefined };
    case "font":
      if (!String(raw).trim()) return { value: undefined };
      return cleanFont(String(raw)) ? { value: cleanFont(String(raw)) } : { error: `${field.label} should be a font's name (letters, numbers, spaces, dots and dashes).` };
    case "color":
      return /^#[0-9a-f]{6}$/i.test(String(raw).trim()) ? { value: String(raw).trim().toLowerCase() } : { error: `${field.label} should be a color like #13202e.` };
    default:
      return { error: `${field.label} can't be changed here.` };
  }
}

/**
 * The plan with one of a feature's fields set (value undefined leaves it out, so its default applies). Changing a
 * feature's class drops the settings the new class doesn't use. Returns { plan } or { error }.
 */
export function setField(plan, id, name, raw) {
  const f = featureOf(plan, id);
  if (!f) return { error: `There's no feature "${id}".` };
  const field = fieldsOf(plan, id).find((x) => x.name === name);
  if (!field) return { error: `"${id}" has no setting "${name}".` };
  const { value, error } = readValue(field, raw);
  if (error) return { error };
  if (name === NAME_LABEL) return { plan: withNameLabel(plan, id, value) };
  if (name === ROOF_ALL) {
    if (value === undefined) return { plan };
    const next = structuredClone(plan);
    for (const b of featureOf(next, id).buildings ?? []) if (isObj(b)) b.roof = value;
    return { plan: next };
  }
  // A placed label with no text couldn't be seen or picked again: it keeps its words (Delete takes it out)
  if (f.type === "label" && name === "text" && value === undefined && !f.of) return { error: "A label needs some text (Delete takes it out)." };
  const next = structuredClone(plan);
  const g = featureOf(next, id);
  if (field.kind === "share") {
    const key = textOf(f.type, name).key;
    const obj = isObj(g[name]) ? { ...g[name] } : {};
    if (value === undefined) delete obj[key];
    else obj[key] = value;
    if (Object.keys(obj).length) g[name] = obj;
    else delete g[name];
  } else if (value === undefined) delete g[name];
  else g[name] = value;
  // A river's width at each point (a Quick Start city's) gives way to a width or end width set in the window, which
  // would otherwise do nothing (not to one reset, or entered again as it was)
  if (g.type === "water" && (name === "width" || name === "endWidth") && value !== undefined && value !== f[name]) delete g.widths;
  // A realm's capital: its crown moves onto it (its land is grown from the crown at the next layout)
  if (g.type === "realm" && name === "capital" && value !== undefined) {
    const seat = featureOf(next, value);
    if (seat && Array.isArray(seat.at)) g.at = [...seat.at];
  }
  // A building no longer a tower of its own keeps to a building's floors (three above the ground)
  if (g.type === "building" && name === "towerUse" && value === undefined && Number.isInteger(g.floors) && g.floors > 3) g.floors = 3;
  // A wood's character and its tree count are two ways to say how thick it is: the one set last wins
  if (g.type === "area" && g.class === "woods" && value !== undefined) {
    if (name === "density") delete g.trees;
    if (name === "trees") delete g.density;
  }
  if (name === "class") {
    const t = TYPES[g.type];
    for (const [k, spec] of Object.entries(t.fields)) if (spec.only && !spec.only.includes(g.class ?? t.classes[0])) delete g[k];
  }
  return { plan: next };
}

/** The inspector's setting for a district's or area's name on the map (not a plan field: it adds or takes out a label). */
export const NAME_LABEL = "@nameLabel";

/** The inspector's setting for a landmark's roof (all its buildings at once). */
export const ROOF_ALL = "@roof";

/** The plan with a feature's name label added (on) or taken out (off). */
function withNameLabel(plan, id, on) {
  const had = nameLabelsOf(plan, id);
  if (!!on === had.length > 0) return plan;
  if (!on) return { ...structuredClone(plan), features: plan.features.filter((f) => !(isObj(f) && f.type === "label" && f.of === id)).map((f) => structuredClone(f)) };
  const next = structuredClone(plan);
  const f = featureOf(next, id);
  const taken = new Set(next.features.map((x) => x?.id));
  let lid = `${id}-name`;
  for (let n = 2; taken.has(lid); n++) lid = `${id}-name-${n}`;
  next.features.push({ id: lid, type: "label", of: id, size: f.type === "district" ? "large" : "normal", ...(f.type === "place" ? { offset: [0, 1.2] } : {}) });
  return next;
}

/** The plan without a feature: its seed and its lock go with it, and so do the name labels following it. */
export function deleteFeature(plan, id) {
  const next = structuredClone(plan);
  next.features = (Array.isArray(next.features) ? next.features : []).filter((f) => !(isObj(f) && (f.id === id || (f.type === "label" && f.of === id))));
  if (isObj(next.seeds)) delete next.seeds[id];
  if (Array.isArray(next.locked)) next.locked = next.locked.filter((x) => x !== id);
  return next;
}

const getPath = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);

/**
 * The plan-wide settings: PLAN_FIELDS with each one's value now (as written) and what applies when it's left out (a
 * region's style and dressing left out: it has its own; its scale in hundreds or thousands of feet).
 */
export function planFieldsOf(plan) {
  const full = normalize(plan);
  const region = plan?.kind === "region";
  const overland = region && plan?.land && typeof plan.land === "object";
  const fields = (!region ? PLAN_FIELDS : PLAN_FIELDS.filter((p) => p.path !== "style" && !(p.path === "output.dressing" && !overland) && !(overland && p.path === "ground"))
    .map((p) => (p.path === "season" && overland ? { ...p, help: "Snow down to where the season's air is cold enough, frozen lakes and rivers in a cold winter, bare woods in winter, turned leaves in autumn, new green and high rivers in spring; the land itself stays as it is" } : p))
    .map((p) => (p.path === "output.dressing" && overland ? { ...p, help: "A frame, a compass rose, a scale bar and the key painted on the map, and the map's name on a hidden tile" } : p))
    .map((p) => (p.path !== "size.ftPerSquare" ? p : overland ? { ...p, min: MILE_FT, max: 120 * MILE_FT, help: "A cell's width: 31680 is 6 miles (a kingdom), 211200 is 40 (a continent). Changing it changes the map's miles; Scale sets both" } : { ...p, min: 500, max: 26400, help: "2640 is half a mile, 5280 a mile" }))).filter((p) => (!p.overland || overland) && (!p.battle || plan?.kind === "battle"));
  // (Realms left unset: none, or some for a plan holding the generator's realms, as Reroll Places takes it)
  const realmsAuto = (plan?.features ?? []).some((f) => f?.type === "realm" && untouched(f)) ? "some" : "none";
  // (a numeric choice as text; a land choice that isn't in its list, such as an older plan's "auto", as left empty)
  const shown = (p, v) => (p.numeric && typeof v === "number" ? String(v) : p.group === "land" && p.kind === "enum" && !p.numeric && v !== undefined && !p.values.includes(v) ? undefined : v);
  return fields.map((p) => ({ ...p, name: p.path, ...(p.numeric && Number.isFinite(getPath(plan, p.path)) && !p.values.includes(String(getPath(plan, p.path))) ? { values: [...p.values, String(getPath(plan, p.path))] } : {}), value: p.path === "@scale" ? scaleOf(plan) : shown(p, getPath(plan, p.path)), auto: p.path === "@scale" ? "custom" : p.path === "land.realms" && !REALM_KINDS.includes(plan?.land?.realms) ? realmsAuto : p.group === "land" && p.auto !== undefined ? p.auto : shown(p, getPath(full, p.path)) ?? p.auto ?? null }));
}

/** Which scale preset an overland plan is at (its size and cells as the preset makes them), or undefined. */
function scaleOf(plan) {
  const grid = plan?.output?.grid === "hex" ? "hex" : "square", sq = plan?.size?.squares;
  return Object.keys(SCALES).find((k) => { const s = SCALES[k]; const g = gridFor(s.miles, s.cell, grid); return plan?.size?.ftPerSquare === s.cell * MILE_FT && Array.isArray(sq) && sq[0] === g[0] && sq[1] === g[1]; });
}

/**
 * A feature's place, path and shape scaled (to keep a GM's feature where it was on a resized map): every [x, y], a
 * rect's corners, an ellipse's middle and radii, a circle's middle and radius (by the mean of the two scales), and a
 * label's offset from what it follows.
 */
function scaleFeature(f, sx, sy) {
  const r2 = (v) => Math.round(v * 100) / 100;
  const pt = (v) => (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? [r2(v[0] * sx), r2(v[1] * sy)] : Array.isArray(v) ? v.map(pt) : v);
  const shape = (s) => {
    if (Array.isArray(s)) return pt(s);
    if (!isObj(s)) return s;
    const o = { ...s };
    if (Array.isArray(o.rect) && o.rect.length === 4) o.rect = [r2(o.rect[0] * sx), r2(o.rect[1] * sy), r2(o.rect[2] * sx), r2(o.rect[3] * sy)];
    if (Array.isArray(o.ellipse) && o.ellipse.length === 4) o.ellipse = [r2(o.ellipse[0] * sx), r2(o.ellipse[1] * sy), r2(o.ellipse[2] * sx), r2(o.ellipse[3] * sy)];
    if (Array.isArray(o.circle) && o.circle.length === 3) o.circle = [r2(o.circle[0] * sx), r2(o.circle[1] * sy), r2(o.circle[2] * Math.sqrt(sx * sy))];
    return o;
  };
  const out = { ...f };
  if (out.at !== undefined) out.at = pt(out.at);
  if (out.path !== undefined) out.path = pt(out.path);
  if (out.offset !== undefined) out.offset = pt(out.offset);
  if (out.shape !== undefined) out.shape = shape(out.shape);
  return out;
}

/** The plan with one plan-wide setting changed. Returns { plan } or { error }. */
export function setPlanField(plan, path, raw) {
  const field = planFieldsOf(plan).find((p) => p.path === path);
  if (!field) return { error: `The plan has no setting "${path}".` };
  if (isObj(plan?.land?.keep) && KEPT_FIELDS.has(path)) return { error: `This map's land is kept, so its ${field.label.toLowerCase()} stays as it is. Forget the Kept Land to change it.` };
  const read = readValue(field, raw);
  if (read.error) return { error: read.error };
  // (a numeric choice, a wind's heading or a count of plates, is kept as a number)
  const value = field.numeric && typeof read.value === "string" && read.value.trim() !== "" && Number.isFinite(Number(read.value)) ? Number(read.value) : read.value;
  const keys = path.split(".");
  const next = structuredClone(plan);
  // An overland map's scale: its size and cells from the preset; the generator's places go, the GM's keep their spot
  if (path === "@scale") {
    if (value === undefined) return { error: "Pick a scale; the map's own size is set with Width, Height and Feet a Square." };
    const s = SCALES[value], grid = next.output?.grid === "hex" ? "hex" : "square";
    const [w0, h0] = extentOf(plan);
    next.size = isObj(next.size) ? next.size : {};
    next.size.squares = gridFor(s.miles, s.cell, grid);
    next.size.ftPerSquare = s.cell * MILE_FT;
    const [w1, h1] = extentOf(next);
    const need = stillNeeded(next.features ?? []);
    next.features = (next.features ?? []).filter((f) => !untouched(f) || need.has(f.id)).map((f) => scaleFeature(f, w1 / w0, h1 / h0));
    // (names kept for the land's features name other features on new land)
    if (isObj(next.land) && isObj(next.land.names)) next.land.names = {};
    if (isObj(next.land)) delete next.land.keptNames;
    return { plan: next };
  }
  // An overland map's grid: its cells are the same size, so it keeps its miles
  if (path === "output.grid" && next.land && typeof next.land === "object") {
    next.output = isObj(next.output) ? next.output : {};
    if (value === undefined) delete next.output.grid; else next.output.grid = value;
    // (the rows stay; the columns are worked out again for the map's width, so switching back and forth is the same map)
    const [w0] = extentOf(plan), rows = normalize(plan).size.squares[1];
    next.size = isObj(next.size) ? next.size : {};
    next.size.squares = [next.output.grid === "hex" ? Math.max(1, Math.round((w0 - 2 / Math.sqrt(3)) / (Math.sqrt(3) / 2) + 1)) : Math.max(1, Math.round(w0)), rows];
    return { plan: next };
  }
  // The map's size is two whole numbers, both always written
  if (path.startsWith("size.squares.")) {
    if (value === undefined || !Number.isInteger(value)) return { error: `${field.label} should be a whole number of squares.` };
    next.size = isObj(next.size) ? next.size : {};
    const sq = Array.isArray(next.size.squares) ? [...next.size.squares] : [...normalize(plan).size.squares];
    sq[Number(keys[2])] = value;
    next.size.squares = sq;
    return { plan: next };
  }
  // (a land setting changed: the land is made afresh, its try no longer pinned)
  if (path.startsWith("land.") && field.group === "land" && isObj(next.land)) delete next.land.attempt;
  let o = next;
  for (const k of keys.slice(0, -1)) {
    if (!isObj(o[k])) o[k] = {};
    o = o[k];
  }
  const last = keys[keys.length - 1];
  if (value === undefined) delete o[last];
  else o[last] = value;
  return { plan: next };
}

/** Which names an overland plan keeps from Keep the Names, still as kept: { places: Set of ids, land: Set of ids }. */
function keptIds(plan) {
  const k = isObj(plan?.land?.keptNames) ? plan.land.keptNames : {}, kp = isObj(k.places) ? k.places : {}, kl = isObj(k.land) ? k.land : {};
  const named = (n) => typeof n === "string" && n.trim();
  // (the generator's places that keep a name and haven't been changed since, and the GM's places Keep names named,
  // still with that name; a name the GM typed or changed is the GM's)
  const places = new Set((plan?.features ?? []).filter((f) => f?.type === "place" && named(f.name) && (untouched(f) || kp[f.id] === f.name)).map((f) => f.id));
  const names = isObj(plan?.land?.names) ? plan.land.names : {};
  const land = new Set(Object.keys(names).filter((id) => named(names[id]) && kl[id] === names[id]));
  return { places, land };
}

/**
 * The names an overland plan keeps (Keep the Names) that a name set could make again: { places, features }, how many.
 * Names the GM typed or changed aren't counted.
 */
export function keptNamesOf(plan) {
  const { places, land } = keptIds(plan);
  return { places: places.size, features: land.size };
}

/**
 * The plan with a name set of the GM's copied into it ({ name, text, from: its library id or null }), its names now
 * made by it. With rename, the names it kept (keptNamesOf) go too, so the set names those again; a place the GM
 * renamed or changed keeps its name. Returns { plan } or { error }.
 */
export function withNameSet(plan, set, { rename = false } = {}) {
  if (plan?.kind !== "region" || !isObj(plan.land)) return { error: "A name set is for an overland map (a region plan with land)." };
  if (!set || typeof set.text !== "string" || !set.text.trim()) return { error: "That name set is empty." };
  const next = structuredClone(plan);
  next.land.nameSet = { name: typeof set.name === "string" && set.name.trim() ? set.name.trim() : "Name Set", text: set.text, ...(set.from ? { from: set.from } : {}) };
  next.land.nameStyle = "custom";
  if (rename) {
    const { places, land } = keptIds(plan);
    for (const f of next.features ?? []) {
      if (f?.type !== "place" || !places.has(f.id)) continue;
      const generated = untouched(f);
      delete f.name;
      if (generated) f.made = madeMark(f);
    }
    if (isObj(next.land.names)) for (const id of land) delete next.land.names[id];
    delete next.land.keptNames;
  }
  return { plan: next };
}

/** Words for a value shown in the window ("hedged patchwork", "250 ft", "village green"). */
export function wordsFor(field, v) {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.join(", ");
  if (field.names && v in field.names) return field.names[v];
  if (typeof v === "boolean") return v ? "yes" : "no";
  return field.unit === "ft" ? `${v} ft` : String(v);
}

