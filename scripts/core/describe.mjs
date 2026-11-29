/**
 * The Describe box's reader: a description in plain words into a battle map's brief (brief.mjs), from a fixed set of
 * words with no AI, works offline, and shows what it understood as chips the GM can take out. "A wilderness map on a
 * cliff, in summer, littered with trees, stumps and logs" reads as a wilderness with a cliff, in summer, trees thick,
 * stumps and logs lots. Room words go into the building's Rooms, a cellar and floors above into its own. Pure.
 */
import { BRIEF_LABELS, SITE_LACKS, ENTRANCE_SITES, belowFits, normalizeBrief } from "./brief.mjs";

/** Words for each choice (single words or phrases, lowercase; a word's plural and -y forms are matched too). */
const WORDS = {
  season: { spring: ["spring", "springtime"], summer: ["summer", "summertime"], autumn: ["autumn", "fall", "autumnal"], winter: ["winter", "wintry", "wintertime"] },
  time: { day: ["by day", "day", "daytime", "daylight", "noon", "midday", "afternoon", "morning"], dawn: ["dawn", "sunrise", "daybreak"], dusk: ["dusk", "sunset", "twilight", "evening", "nightfall"], night: ["night", "nighttime", "midnight", "moonlit", "moonlight"], dark: ["dark night", "moonless", "pitch dark", "pitch black", "starless"] },
  weather: { rain: ["rain", "rainy", "raining", "storm", "stormy", "downpour", "drizzle"], overcast: ["overcast", "cloudy", "gray day", "dull day"], fog: ["fog", "foggy", "mist", "misty"], snow: ["snow", "snowing", "snowy", "blizzard", "snowfall"], none: ["clear"] },
  state: { ruined: ["ruined", "in ruins", "derelict", "crumbling"], burned: ["burned", "burned out", "burned down", "after a fire", "fire-gutted"], flooded: ["flooded", "floodwater", "under water"], deep: ["deep flood", "deeply flooded", "deep floodwater"], market: ["market day", "fair day", "busy market"], quiet: ["quiet day", "quiet street", "shuttered", "shops shut", "market closed"] },
  ground: { forest: ["forest", "woods", "woodland", "wooded", "jungle"], clearing: ["clearing", "glade"], open: ["open ground", "open country", "field", "fields", "meadow", "meadows", "plain", "plains", "grassland", "countryside"], hills: ["hills", "hilly", "hillside", "hilltop"] },
  features: { road: ["road", "path", "track", "trail", "highway", "lane", "roadside"], sunken: ["sunken road", "sunken lane", "sunken track", "sunken path", "sunken way", "holloway"], stream: ["stream", "creek", "brook", "river"], pond: ["pond", "lake", "pool"], cliff: ["cliff", "cliffs", "cliffside", "ledge", "bluff", "escarpment", "precipice"], sheer: ["sheer cliff", "sheer cliffs", "sheer drop", "sheer face", "unclimbable cliff", "cliff with no way up"], rise: ["rise", "hill", "knoll", "mound", "hillock", "ridge"], hollow: ["hollow", "dip", "ravine", "gully", "depression", "sinkhole", "pit"] },
  use: { inn: ["inn", "tavern", "alehouse", "roadhouse", "pub"], farmstead: ["manor farm", "farm", "farmstead", "farmhouse", "homestead"], shrine: ["shrine", "chapel", "temple"], smithy: ["smithy", "forge", "blacksmith", "smith"], watchtower: ["watchtower", "tower", "outpost", "lookout"], manor: ["manor house", "manor", "country house"] },
  place: { hamlet: ["hamlet"], village: ["village"], town: ["town"], city: ["city"] },
  quarter: { market: ["market", "marketplace", "bazaar"], merchants: ["merchants", "merchant"], crafts: ["crafts", "craftsmen", "artisans", "workshops"], docks: ["docks", "harbor", "wharf", "waterfront", "port"], nobles: ["nobles", "noble", "rich", "wealthy", "estates"], temple: ["temple", "temples", "cathedral"], poor: ["poor", "slum", "slums", "squalid"], garrison: ["garrison", "barracks"] },
  camp: { caravan: ["caravan", "wagons", "wagon"], soldiers: ["soldiers", "army", "military", "troops", "mercenaries", "warband", "legion"], campsite: ["campsite", "campfire"] },
  size: { small: ["small", "tiny", "little", "cramped"], medium: ["medium", "medium-sized", "mid-sized", "modest"], large: ["large", "big", "huge", "vast", "wide", "sprawling", "spacious", "grand", "great"] },
  towers: { roofed: ["roofed towers", "roofed tower", "tower roofs", "conical roofs", "cone roofs", "pointed roofs", "spires", "spire"], open: ["battlements", "crenellated", "crenelated", "crenellations", "open towers", "open tower"] },
};
/** Words that name the site: a wilderness, a camp, a street, a castle, a cave or a dungeon. */
/** Words for what's underground that can also be part of a building or a castle. */
const UNDER_PARTS = ["vault", "crypt", "undercroft", "lair", "grotto"];
/** A maze's words: a dungeon laid out as a maze, where nothing else said makes the site another. */
const MAZE_WORDS = ["labyrinth", "labyrinthine", "maze"];
/** A mine's own words (not "mine" alone, which is as often "of mine" or "it's mine"). */
/** A way down's words: a cave's mouth, a mine's entrance, a stair down into the ground. */
const WAY_DOWN = [
  ["cave", /\b(?:cave|cavern)\s+(?:mouth|entrance|opening)s?\b|\b(?:mouth|entrance|opening)\s+(?:of|to|into)\s+(?:a|an|the)\s+(?:dark\s+|old\s+)?(?:cave|cavern)\b/g],
  ["adit", /\b(?:mine|mineshaft)\s+(?:entrance|adit|mouth|opening)s?\b|\badits?\b|\b(?:entrance|mouth|opening)\s+(?:of|to|into)\s+(?:a|an|the)\s+(?:old\s+|abandoned\s+|disused\s+)?mine\b/g],
  ["stair", /\b(?:stairs?|steps|stairway|staircase)\s+(?:lead(?:ing|s)?\s+|going\s+)?down(?:ward)?\b/g],
];
const MINE_WORDS = ["a mine", "an old mine", "the mine", "mines", "mineshaft", "mine shaft", "mining tunnels", "colliery", "silver mine", "gold mine", "iron mine", "copper mine", "coal mine", "dwarven mine", "abandoned mine", "old mine", "ore mine"];
const SITE_WORDS = { wilderness: ["wilderness", "wild", "wilds"], camp: ["camp", "encampment", "bivouac", "tents", "tent"], street: ["street", "streets", "quarter", "square"], castle: ["castle", "fort", "fortress", "stronghold", "citadel", "bailey", "curtain wall", "ramparts", "rampart"], cave: ["cave", "caves", "cavern", "caverns", "grotto", "lair"], dungeon: ["megadungeon", "mega-dungeon", "dungeon", "dungeons", "crypt", "catacomb", "catacombs", "vault", "undercroft"] };
/**
 * A tower of its own: its words by what it's for. A watchtower, a lookout or a plain tower is a roadside building's
 * unless something only a tower site has is said with it: its floors, a balcony, an outside stair, a bridge, a ruin.
 */
const TOWER_WORDS = {
  wizard: ["wizard's tower", "wizards tower", "wizard tower", "mage tower", "mage's tower", "mages tower", "sorcerer's tower", "sorcerer tower", "arcane tower", "magic tower"],
  lighthouse: ["lighthouse", "light house", "beacon tower"],
  bell: ["bell tower", "bell-tower", "belfry", "campanile"],
  prison: ["prison tower", "tower prison", "gaol tower", "jail tower"],
  watch: ["watchtower", "watch tower", "lookout tower", "signal tower"],
};
/** A ship: its words by kind ("a ship" alone leaves the kind to the seed), and where it lies, docked or at sea. */
const SHIP_WORDS = {
  cog: ["merchant ship", "merchantman", "merchant vessel", "trading ship", "cog", "carrack", "caravel", "sailing ship"],
  warship: ["warship", "war ship", "man-of-war", "man of war", "man o' war", "frigate", "galleon", "ship of the line"],
  galley: ["war galley", "galley", "longship", "trireme", "bireme"],
};
const SHIP_ANY = ["ship", "ships", "boat deck"];
/** A tree village's words, and cliff dwellings'. */
const GROVE_WORDS = ["tree village", "treehouse village", "tree-house village", "tree house village", "treehouse", "treetop village", "tree-top village", "treehouses", "tree houses", "tree platforms", "platforms in the trees", "village in the trees", "canopy village", "village in the canopy"];
const ARENA_WORDS = ["arena", "colosseum", "coliseum", "amphitheater", "gladiator pit", "gladiatorial", "fighting pit", "fighting arena"];
const CLIFF_WORDS = ["cliff dwellings", "cliff dwelling", "cliff houses", "cliff village", "cliffside village", "cliff-side village", "dwellings in the cliff", "dwellings cut into the cliff", "rooms cut into the cliff", "pueblo"];
const SHIP_SETTING = { docked: ["docked", "at the docks", "at the dock", "in the harbor", "in harbor", "in port", "moored", "at a quay", "at the quay", "by the quay", "alongside a quay", "tied up"], sea: ["at sea", "on the open sea", "open sea", "on the sea", "under sail", "sailing", "on the waves", "adrift", "at anchor"] };
const TOWER_SHAPES = { round: ["round tower", "round", "circular", "cylindrical"], square: ["square tower", "square", "four-sided"], many: ["octagonal", "hexagonal", "eight-sided", "six-sided", "many-sided", "polygonal"] };
/** A castle's size from its own word, when no size is said: a fort small, a fortress or great castle large. */
const CASTLE_SIZE_WORDS = { small: ["fort", "small castle"], large: ["fortress", "great castle", "great fortress", "citadel"] };
/** Scattered things, and how much. */
const SCATTER_ITEMS = { trees: ["trees", "tree"], litter: ["stumps", "stump", "logs", "log", "deadfall", "fallen"], rocks: ["rocks", "rock", "boulders", "boulder", "stones"], brush: ["bushes", "bush", "shrubs", "shrub", "undergrowth", "ferns", "fern", "brush", "brambles"] };
const AMOUNTS = { lots: ["lots", "lot", "many", "littered", "full", "plenty", "strewn", "covered", "dense", "thick", "overgrown", "heavy", "packed", "loads"], some: ["some", "several", "scattered", "occasional", "with"], few: ["few", "sparse", "sparsely", "handful", "couple", "light", "thin"], none: ["no", "without", "barren", "treeless"] };
/** A level per scattered thing, by amount (trees as a wood's density). */
const LEVEL = { trees: { lots: "thick", some: "open", few: "sparse", none: "none" }, litter: { lots: "lots", some: "some", few: "few", none: "none" }, rocks: { lots: "lots", some: "some", few: "few", none: "none" }, brush: { lots: "lots", some: "some", few: "few", none: "none" } };
/** Room words, into the Rooms setting. */
const ROOM_WORDS = {
  common: ["tavern area", "taproom", "common room", "bar room", "tavern room", "drinking hall", "hall"],
  stage: ["stage", "performing", "performance", "performances", "bard", "bards", "music"],
  bar: ["bar", "counter"],
  kitchen: ["kitchen", "kitchens"],
  store: ["storeroom", "store room", "storage", "pantry"],
  bedroom: ["rooms for rent", "rooms to rent", "guest rooms", "guest room", "bedrooms", "bedroom", "rooms to let"],
};
/** Words that put a room or a thing on another floor: a cellar, or floors above (each a level of the scene). */
const LATER = { cellar: ["cellar", "cellars", "basement", "undercroft"], upstairs: ["upstairs", "upper floor", "second floor", "first floor", "attic", "loft", "upper floors", "two floors", "three floors", "2 floors", "3 floors", "stories", "storeys", "story", "storey"] }; // (read in British spelling too)
const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, a: 1, an: 1, single: 1, pair: 2, dozen: 12 };
/** Words not worth reporting as not understood. */
const STOP = new Set(`among amid i me my we our you your it its a an the and or but of in on at by to for from with into onto over under near beside along across around between through up down out off is are be been being was were has have had having do does did need needs want wants like would could should can will make made makes give gives map battlemap battle scene place area spot set setting some any all this that these those there here where which who what when while then than so very really just also plus please something somewhere filled full lots lot sort kind type bit little more most much one ones side sides back front middle center centre edge edges top bottom left right north south east west inside outside around near far nearby next close open nice good cool interesting dark`.split(/\s+/)); // (read in British spelling too)

const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A phrase as a pattern over the text's words, its plurals too (inn, inns; pony, ponies). */
const pattern = (p) => new RegExp(`\\b${esc(p).replace(/ /g, "\\s+")}(?:s|es)?\\b`, "g");

/**
 * Reads a description. Returns { brief, chips, later, skipped, unknown }: brief, only the choices it found; chips,
 * what it understood, each { key, value, label } (key the brief's field, "building.use" and so on); later, always
 * empty (kept for the window); skipped, what it read but left out for the site ({ label, why }); unknown, the words
 * it didn't know.
 */
export function readDescription(text = "") {
  const raw = String(text ?? "");
  const lower = raw.toLowerCase().replace(/[’']/g, "'");
  const brief = {}, chips = [], later = [];
  const used = []; // ([start, end] spans of the text read)
  const chip = (key, value, label) => { if (!chips.some((c) => c.key === key && c.value === value)) chips.push({ key, value, label }); };
  /** Every place a phrase occurs: [{ at, end }]. */
  // (words inside a quoted name aren't read as anything else: "The Night Market" isn't night)
  // (nor in or touching a way down said of a map out of doors, "a forest with an old mine entrance": not a cave's or a
  // mine's site)
  const wayOut = [];
  const find = (p) => [...lower.matchAll(pattern(p))].map((m) => ({ at: m.index, end: m.index + m[0].length })).filter((m) => !inName(m) && !wayOut.some(([s, e]) => m.at < e && m.end > s));
  // (a size said of a road, water or a dungeon's passages, "a wide road", "a big river", "wide corridors", isn't the
  // map's or the building's)
  const ofWay = (m) => /^\s+(?:dirt\s+|stone\s+|old\s+)?(?:road|roads|street|streets|lane|track|path|highway|river|stream|creek|brook|pond|lake|corridor|corridors|passage|passages|tunnel|tunnels)\b/.test(lower.slice(m.end, m.end + 24));
  /** The first value of a group whose words occur, marking them read; null if none. */
  const first = (group) => {
    let best = null;
    // ("great" before a room, "a great hall", is the room's name, not a size)
    const roomName = (m, w) => w === "great" && /^\s+(?:hall|halls|room|chamber)\b/.test(lower.slice(m.end, m.end + 12));
    for (const [value, words] of Object.entries(group)) for (const w of words) for (const m of find(w)) if ((!best || m.at < best.m.at) && !(group === WORDS.size && (ofWay(m) || roomName(m, w)))) best = { value, m, w };
    if (!best) return null;
    for (const words of Object.values(group)) for (const w of words) for (const m of find(w)) used.push([m.at, m.end]);
    return best.value;
  };
  const all = (group) => Object.entries(group).filter(([, words]) => words.some((w) => find(w).length)).map(([v, words]) => { words.forEach((w) => find(w).forEach((m) => used.push([m.at, m.end]))); return v; });
  const mentions = (words) => words.some((w) => find(w).length);
  const mark = (words) => words.forEach((w) => find(w).forEach((m) => used.push([m.at, m.end])));

  // A name in quotes after "called" or "named": the building's (or the map's)
  // (in double quotes, or single ones: "Edric's Holding", 'The Gray Gull')
  // (a phrase in double quotes said alone, "The Night Market" by day, is the name too)
  const quoted = [...raw.matchAll(/["“]([^"”]{1,60})["”]/g)];
  const named = raw.match(/\b(?:called|named)\s+(?:["“]([^"”]{1,60})["”]|['‘]((?:[^'’]|['’]\w){1,60})['’](?!\w))/i) ?? quoted[0] ?? null;
  if (named && named[1] === undefined) named[1] = named[2];
  if (named) used.push([named.index, named.index + named[0].length]);
  for (const q of quoted) used.push([q.index, q.index + q[0].length]);
  function inName(m) {
    const inside = (x) => m.at >= x.index && m.end <= x.index + x[0].length;
    return (!!named && inside(named)) || quoted.some(inside);
  }

  // A cellar and floors above, and the rooms said to be there ("a cellar filled with casks", "an upstairs with 7 rooms
  // for rent"): each clause read on its own, for the building's cellar and floors (a building by a road's)
  const laterSpans = [], floorsSaid = [];
  for (const [what, words] of Object.entries(LATER)) for (const w of words) for (const m of find(w)) {
    // (the clause it's in: to the nearest comma, "and" or period either side)
    const before = lower.slice(0, m.at), after = lower.slice(m.end);
    const s = Math.max(before.lastIndexOf(","), before.lastIndexOf(" and "), before.lastIndexOf("."), before.lastIndexOf(";")) + 1;
    const e0 = after.search(/,|\.|;|\band\b/); const e = e0 < 0 ? lower.length : m.end + e0;
    const clause = (raw.length === lower.length ? raw : lower).slice(s, e).trim().replace(/^(?:and|with)\s+/i, "").replace(/^(?:a|an|the)\s+/i, "");
    laterSpans.push([s, e]);
    used.push([s, e]);
    // (every clause of a kind read together: "upstairs rooms, three floors" says both how many floors and what's there)
    // ("no cellar", "without an upstairs", "a single-story inn": none, said so)
    const no = /\b(?:no|without|not|never|nor)\s+(?:(?:has|had|have|having|got)\s+)?(?:a\s+|an\s+|any\s+|the\s+)?$/.test(before.slice(-28)) || (what === "upstairs" && /\b(?:single|one)[\s-]+stor(?:y|ey)\b/.test(lower.slice(Math.max(0, m.at - 8), m.end)));
    const had = floorsSaid.find((l) => l.what === what), text = lower.slice(s, e);
    if (!had) floorsSaid.push({ what, word: w, text, label: clause, no });
    else { if (!had.text.includes(text)) had.text += ` ; ${text}`; had.no = had.no && no; }
  }
  const inLater = (m) => laterSpans.some(([s, e]) => m.at >= s && m.end <= e);

  // What kind of site: a building's words make a roadside, a camp's a camp, a place's a street, else a wilderness (a
  // caravan or soldiers make a camp only with no building or place said; "a village inn" is an inn by its road, the
  // village skipped)
  // A way down: a cave's mouth, a mine's entrance or a stair down, said of a map out of doors (a wilderness,
  // a building, a camp, its ground or its features said too); not said with "no", nor a stair down to a cellar
  const wayKind = (() => {
    // (or said with no site at all, "steps leading down": a wilderness's, as a map with no site is)
    const outdoors = mentions(SITE_WORDS.wilderness) || mentions(SITE_WORDS.camp) || mentions(Object.values(WORDS.use).flat()) || mentions(Object.values(WORDS.ground).flat()) || mentions(Object.values(WORDS.features).flat()) || !mentions([...Object.values(SITE_WORDS).flat(), "tower", "towers", "ship", "boat", "mine", "village", "town", "city", "hamlet"]);
    if (!outdoors) return null;
    for (const [k, re] of WAY_DOWN) for (const m of lower.matchAll(re)) {
      // (one said with "no" isn't a cave's or a mine's site either, and is read)
      if (/\b(?:no|not|without|never)\s+(?:a\s+|an\s+|any\s+)?$/.test(lower.slice(Math.max(0, m.index - 16), m.index))) { wayOut.push([m.index, m.index + m[0].length]); used.push([m.index, m.index + m[0].length]); continue; }
      // (a stair down to a cellar or to water isn't one, nor one in a temple or a chapel, whose crypt it leads to)
      if (k === "stair" && (/\b(?:cellar|cellars|basement|crypt|undercroft|vault|river|stream|water|shore|beach|lake|sea|docks?|quay|harbou?r|valley|ford|road)\b/.test(lower.slice(m.index + m[0].length, m.index + m[0].length + 28)) || mentions(["temple", "chapel", "church", "shrine", "cathedral", "abbey"]))) continue;
      wayOut.push([m.index, m.index + m[0].length]);
      used.push([m.index, m.index + m[0].length]);
      return k;
    }
    return null;
  })();
  const useHits = Object.values(WORDS.use).flat().flatMap((w) => find(w));
  const use = first(WORDS.use);
  const place = first(WORDS.place);
  const camp = mentions(SITE_WORDS.camp) || (!use && !place && (mentions(WORDS.camp.caravan) || mentions(WORDS.camp.soldiers)));
  const streetWords = mentions(SITE_WORDS.street);
  // (a castle's words make a castle, whatever else is said: its towers, yard and keep are its own)
  const castle = mentions(SITE_WORDS.castle);
  // (a cave or dungeon is underground: its words win, as a castle's do; but a vault, a crypt, an undercroft or a lair
  // can be part of a building or castle said, "an inn with a wine vault", so those make one only on their own)
  const below = (words) => mentions(words.filter((w) => !UNDER_PARTS.includes(w))) || (!use && !castle && mentions(words.filter((w) => UNDER_PARTS.includes(w))));
  // (a maze or labyrinth is a dungeon's only on its own: not "a castle with a hedge maze", "a maze of canyons" or "a
  // wilderness, a maze of trails"; "a maze of tunnels" is)
  const mazes = MAZE_WORDS.flatMap((w) => find(w)).filter((m) => !/hedge\s+$|corn\s+$/.test(lower.slice(Math.max(0, m.at - 8), m.at)) && !/^\s+of\s+(?!(?:twisting\s+|winding\s+|dark\s+)?(?:passages|tunnels|corridors|halls|chambers|rooms|cells)\b)/.test(lower.slice(m.end, m.end + 40)));
  const maze = mazes.length > 0 && !castle && !camp && !streetWords && !mentions(SITE_WORDS.wilderness) && !mentions(SITE_WORDS.cave);
  // (a tower of its own: by its words, or a plain tower or watchtower with something only a tower site has said)
  const towerUse = (() => { let best = null; for (const [k, words] of Object.entries(TOWER_WORDS)) for (const w of words) for (const m of find(w)) if (!best || m.at < best.at) best = { k, at: m.at }; return best?.k ?? null; })();
  const towerFloors = lower.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|[1-9]|10)[\s-]+(?:floors?|stor(?:y|ey|ies|eys))\b/);
  // (a bridge only when it's said to join towers: "twin towers", "a second tower", "a bridge between", "joined by a
  // walkway"; not "a tower by a bridge over the river")
  const BRIDGE_RE = /\b(?:twin towers|two towers|pair of towers|second tower)\b|\b(?:bridge|skybridge|sky bridge|walkway)\s+(?:between|to|joining|linking|connecting)\b|\b(?:joined|linked|connected)\s+by\s+(?:a\s+|an\s+)?(?:bridge|skybridge|sky bridge|walkway)\b/;
  const towerBridge = BRIDGE_RE.test(lower);
  const OUTSIDE_RE = /\b(?:outside|outer|external|exterior)\s+(?:stair|stairs|staircase|stairway)\b|\bstairs?\s+(?:up\s+)?(?:the\s+)?outside\b/;
  const outsideM = lower.match(OUTSIDE_RE);
  const outsideNo = !!outsideM && /\b(?:no|without|not)\s+(?:a\s+|an\s+|any\s+)?$/.test(lower.slice(Math.max(0, outsideM.index - 16), outsideM.index));
  const towerOutside = !!outsideM;
  const towerCue = !!towerFloors || mentions(["balcony"]) || towerOutside || towerBridge || /\b(?:ruined|broken|fallen|crumbling|tumbledown)\s+(?:watch\s?)?tower\b|\btower\s+in\s+ruins\b/.test(lower);
  // ("square" as a tower's shape isn't a street's square; a building of another kind said, an inn or a chapel, or a
  // wilderness said, keeps the old reading: its tower is part of it)
  const squareShape = /\bsquare\s+(?:stone\s+|old\s+)?(?:watch\s?tower|tower|lighthouse|belfry|bell tower|campanile)\b/.test(lower);
  const streetish = mentions(SITE_WORDS.street.filter((w) => w !== "square")) || (mentions(["square"]) && !squareShape);
  const otherUse = useHits.some((m) => !WORDS.use.watchtower.some((w) => lower.slice(m.at, m.end).startsWith(w)));
  // (a ship: by its kind's words or a plain ship, not said with "not" or "no", and said before any building or tower,
  // so "a tavern full of sailors from the ships" stays an inn and "a warship with a lookout aloft" is a ship; not a
  // harbor street's ships or a castle's)
  const unsaid = (m) => /\b(?:no|not|without|never|nor|isn't|wasn't)\s+(?:a\s+|an\s+|any\s+|the\s+)?$/.test(lower.slice(Math.max(0, m.at - 24), m.at));
  const said = (w) => find(w).filter((m) => !unsaid(m));
  const shipKind = (() => { let best = null; for (const [k, words] of Object.entries(SHIP_WORDS)) for (const w of words) for (const m of said(w)) if (!best || m.at < best.at) best = { k, at: m.at }; return best?.k ?? null; })();
  const shipAt = Math.min(...[...Object.values(SHIP_WORDS).flat(), ...SHIP_ANY].flatMap((w) => said(w).map((m) => m.at)));
  const otherAt = Math.min(...[...useHits, ...Object.values(TOWER_WORDS).flat().flatMap((w) => find(w))].map((m) => m.at));
  const isShip = !castle && !camp && !streetish && Number.isFinite(shipAt) && shipAt < otherAt;
  // (a mine: by its own words, or "mine" after a word a mine's name takes ("an abandoned mine", "the silver mine"), not
  // "of mine", "it's mine" or "a mine of information"; said before any ship or wilderness word, so "a ship carrying ore
  // from the mines" stays a ship and "a wilderness with an old mine entrance" a wilderness)
  const mineFig = (m) => /^\s+of\s+(?:information|knowledge|facts|stories|wisdom|gossip|rumou?rs|news|ideas|lore)\b/.test(lower.slice(m.end));
  const mineBare = (m) => /\b(?:a|an|the|my|our|his|her|their|old|abandoned|disused|deep|flooded|small|little|large|big|great|huge|vast|haunted|collapsed|worked-out|dwarven|silver|gold|iron|copper|coal|salt|gem|tin|ore|crystal|forgotten|ruined|lost)\s+$/.test(lower.slice(Math.max(0, m.at - 14), m.at));
  const mineAt = Math.min(...[...MINE_WORDS.flatMap((w) => said(w)), ...said("mine").filter(mineBare)].filter((m) => !mineFig(m)).map((m) => m.at));
  const wildAt = Math.min(...SITE_WORDS.wilderness.flatMap((w) => find(w)).map((m) => m.at));
  const arenaAt = Math.min(...ARENA_WORDS.flatMap((w) => said(w)).map((m) => m.at));
  const groveAt = Math.min(...GROVE_WORDS.flatMap((w) => said(w)).map((m) => m.at)), cliffAt = Math.min(...CLIFF_WORDS.flatMap((w) => said(w)).map((m) => m.at));
  const useAt = Math.min(...useHits.map((m) => m.at));
  const isTower = !isShip && !castle && !camp && !streetish && !otherUse && !mentions(SITE_WORDS.wilderness) && (towerUse && towerUse !== "watch" || ((towerUse === "watch" || mentions(["tower", "lookout"])) && towerCue));
  if (below(SITE_WORDS.dungeon) || maze) { brief.site = "dungeon"; mark(SITE_WORDS.dungeon); }
  else if (below(SITE_WORDS.cave)) { brief.site = "cave"; mark(SITE_WORDS.cave); }
  else if (castle) { brief.site = "castle"; mark(SITE_WORDS.castle); }
  else if (Number.isFinite(mineAt) && mineAt < shipAt && mineAt < wildAt && !use && !streetish && !camp) { brief.site = "mine"; mark([...MINE_WORDS, "mine", "abandoned", "disused", "worked-out", "deep", "flooded", "haunted", "collapsed"]); }
  else if (isShip) { brief.site = "ship"; mark([...Object.values(SHIP_WORDS).flat(), ...SHIP_ANY]); }
  else if (isTower) { brief.site = "tower"; mark([...Object.values(TOWER_WORDS).flat(), ...WORDS.use.watchtower]); }
  // (a tree village or cliff dwellings after a ship and a tower: "a ship docked at a cliff village" is a ship's map)
  // (said before any building's use: "a tree village with a lookout tower" is the village, "an inn by the cliff
  // dwellings" the inn)
  else if (Number.isFinite(groveAt) && groveAt < useAt && !streetish && !camp) { brief.site = "grove"; mark([...GROVE_WORDS, "rope bridges", "rope bridge"]); }
  else if (Number.isFinite(cliffAt) && cliffAt < useAt && !streetish && !camp) { brief.site = "cliffs"; mark([...CLIFF_WORDS, "canyon", "ledges"]); }
  else if (Number.isFinite(arenaAt) && arenaAt < useAt && !streetish && !camp) { brief.site = "arena"; mark([...ARENA_WORDS, "gladiator", "gladiators", "stands", "sand", "undercroft", "pens", "cells"]); }
  else if (camp) { brief.site = "camp"; mark(SITE_WORDS.camp); }
  else if ((streetWords && !squareShape) || (place && !use)) { brief.site = "street"; mark(SITE_WORDS.street); }
  // (a wilderness said outright wins over a building word: a wilderness map has no building)
  else if (mentions(SITE_WORDS.wilderness)) { brief.site = "wilderness"; mark(SITE_WORDS.wilderness); }
  else if (use) brief.site = "roadside";
  for (const k of ["season", "time", "weather", "state", "ground"]) { const v = first(WORDS[k]); if (v) brief[k] = v; }
  // (a wilderness's centerpiece hazard: "quicksand", "loose scree", "a hazard", "webs")
  if ((brief.site ?? "wilderness") === "wilderness") { const m = lower.match(/(?<!\b(?:no|not|without)\s(?:\w+\s)?)\b(?:quicksand|loose scree|scree|a hazard|webs|spider ?webs)\b/); if (m) { used.push([m.index, m.index + m[0].length]); brief.hazard = "one"; chip("hazard", "one", "A hazard"); } }
  // ("a camp at night, pitch dark": a dark night's words, said anywhere, make the night a dark one)
  if (brief.time === "night" && WORDS.time.dark.some((w) => find(w).length)) brief.time = "dark";
  if (!brief.site && (brief.ground || mentions(Object.values(WORDS.features).flat()))) brief.site = "wilderness";
  if (brief.site) chip("site", brief.site, BRIEF_LABELS.site[brief.site]);
  if (wayKind && ENTRANCE_SITES.includes(brief.site ?? "wilderness")) { brief.entrance = wayKind; chip("entrance", wayKind, BRIEF_LABELS.entrance[wayKind]); }
  // (a cave's open ground, a dungeon's corridors, from their own words)
  if (brief.site === "cave") {
    const o = mentions(["tight", "cramped", "narrow", "twisting"]) ? "tight" : mentions(["wide", "vast", "huge", "open caverns", "wide open", "great caverns"]) ? "open" : null;
    // (its glow: glowing fungus or mushrooms, crystals or gems)
    // (not "no glowing fungus", "a crystal clear pool" or "a hoard of gems")
    const negated = /\b(?:no|without|not)\s+(?:any\s+)?(?:glowing\s+)?(?:fungus|mushrooms?|crystals?)\b/.test(lower);
    const glow = negated ? null : mentions(["fungus", "mushroom", "mushrooms", "glowing fungus"]) ? "fungus" : mentions(["crystals", "crystal cave", "crystal cavern", "glowing crystals", "geode"]) ? "crystals" : null;
    if (glow) { brief.underground = { ...(brief.underground ?? {}), light: glow }; mark(["fungus", "mushroom", "mushrooms", "glowing fungus", "crystals", "crystal cave", "crystal cavern", "glowing crystals", "geode", "glowing"]); chip("underground.light", glow, BRIEF_LABELS.light[glow]); }
    if (o) { brief.underground = { ...(brief.underground ?? {}), openness: o }; mark(["tight", "cramped", "narrow", "twisting", "wide", "vast", "huge", "open caverns", "wide open", "great caverns"]); chip("underground.openness", o, BRIEF_LABELS.openness[o]); }
  }
  if (brief.site === "dungeon" && mentions(["narrow corridors", "narrow passages", "tight corridors"])) { brief.underground = { ...(brief.underground ?? {}), corridors: "narrow" }; mark(["narrow corridors", "narrow passages", "tight corridors", "corridors", "passages"]); chip("underground.corridors", "narrow", BRIEF_LABELS.corridors.narrow); }
  if (brief.site === "dungeon" && mentions(["wide corridors", "wide halls", "broad corridors"])) { brief.underground = { ...(brief.underground ?? {}), corridors: "wide" }; mark(["wide corridors", "wide halls", "broad corridors", "corridors", "halls"]); chip("underground.corridors", "wide", BRIEF_LABELS.corridors.wide); }
  // (what's under it: a street's sewers, a building's crypt or attic; not "no sewers")
  if (brief.site === "street" || brief.site === "roadside") {
    const SEWER = ["sewer", "sewers", "storm drains"], UNDER = ["crypt", "crypts", "undercroft", "burial vault", "attic", "attics", "garret"];
    const sew = SEWER.some((w) => said(w).length), bld = UNDER.some((w) => said(w).length);
    const v = sew && bld ? "both" : sew ? "sewers" : bld ? "building" : null;
    if (v) { brief.below = v; mark([...SEWER, ...UNDER, "below", "beneath", "under the street", "under the streets", "underneath"]); chip("below", v, BRIEF_LABELS.below[v]); }
  }
  const skipped = [];
  // (a ship's kind and where it lies)
  if (brief.site === "ship") {
    const sh = {};
    if (shipKind) { sh.kind = shipKind; chip("ship.kind", shipKind, BRIEF_LABELS.shipKind[shipKind]); }
    let where = null, at = Infinity;
    // ("sailing" in "a sailing ship" is its kind, not where it is; "not docked" says nothing)
    for (const [k, words] of Object.entries(SHIP_SETTING)) for (const w of words) for (const m of said(w)) if (m.at < at && !(w === "sailing" && /^\s+ships?\b/.test(lower.slice(m.end)))) { where = k; at = m.at; }
    if (where) { sh.setting = where; mark(Object.values(SHIP_SETTING).flat()); mark(["harbor", "docks", "dock", "quay", "port", "sea", "anchor"]); chip("ship.setting", where, BRIEF_LABELS.shipSetting[where]); }
    if (Object.keys(sh).length) brief.ship = sh;
  }
  // (cliff dwellings' tiers: "three tiers", "two ledges")
  if (brief.site === "cliffs") {
    const m = lower.match(/\b(one|two|three|a single|[1-3])[\s-]+(?:tiers?|ledges?|levels?|stor(?:y|ey|ies|eys))\b/);
    if (m) { const n = { one: 1, "a single": 1, two: 2, three: 3 }[m[1]] ?? Number(m[1]); used.push([m.index, m.index + m[0].length]); brief.dwellings = { tiers: String(n) }; chip("dwellings.tiers", String(n), `${BRIEF_LABELS.tiers[n]} tier${n > 1 ? "s" : ""}`); }
  }
  // (a tower's own: what it's for, its shape, how many floors, a ruin, a balcony, an outside stair, a bridge to a second)
  if (brief.site === "tower") {
    const t = {};
    const said = (re) => { const m = lower.match(re); if (m) used.push([m.index, m.index + m[0].length]); return m; };
    if (towerUse) { t.use = towerUse; chip("tower.use", towerUse, BRIEF_LABELS.towerUse[towerUse]); }
    let shape = null, at = Infinity;
    for (const [k, words] of Object.entries(TOWER_SHAPES)) for (const w of words) for (const m of find(w)) if (m.at < at && (k !== "square" || !/\bsquare\s+(?:of|in)\b/.test(lower.slice(m.at, m.at + 12)))) { shape = k; at = m.at; }
    if (shape) { t.shape = shape; mark(Object.values(TOWER_SHAPES).flat()); chip("tower.shape", shape, { round: "Round", square: "Square", many: "Many-sided" }[shape]); }
    if (towerFloors) {
      const n = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }[towerFloors[1]] ?? Number(towerFloors[1]);
      const k = Math.max(3, Math.min(8, n));
      t.floors = String(k); used.push([towerFloors.index, towerFloors.index + towerFloors[0].length]);
      chip("tower.floors", String(k), `${BRIEF_LABELS.towerFloors[k]} floors`);
      if (k !== n) skipped.push({ label: towerFloors[0], why: `A tower has three to eight floors, so it has ${BRIEF_LABELS.towerFloors[k].toLowerCase()}` });
    }
    // ("ruined", "a broken tower", "in ruins": its top fallen; the state is the tower's own)
    // ("not ruined", "unruined", "an intact tower": its top intact)
    if (said(/\bnot\s+(?:\w+\s+)?ruined\b|\bunruined\b|\b(?:intact|unbroken|whole|well-kept|well kept)\s+(?:watch\s?)?tower\b/)) { t.ruin = "no"; if (brief.state === "ruined") delete brief.state; chip("tower.ruin", "no", "Its top intact"); }
    else if (brief.state === "ruined" || said(/\b(?:ruined|broken|fallen|crumbling|tumbledown)\s+(?:watch\s?)?tower\b|\btower\s+in\s+ruins\b/)) { t.ruin = "yes"; delete brief.state; chip("tower.ruin", "yes", "Its top fallen"); }
    const bal = find("balcony");
    if (bal.length) { const no = bal.every((m) => /\b(?:no|without|not)\s+(?:a\s+|any\s+)?$/.test(lower.slice(Math.max(0, m.at - 16), m.at))); t.balcony = no ? "no" : "yes"; mark(["balcony"]); chip("tower.balcony", t.balcony, no ? "No balcony" : "A balcony"); }
    if (towerOutside) { t.outside = outsideNo ? "no" : "yes"; said(OUTSIDE_RE); chip("tower.outside", t.outside, outsideNo ? "No outside stair" : "An outside stair"); }
    if (towerBridge) { t.bridge = true; mark(["twin towers", "two towers", "pair of towers", "second tower", "bridge", "skybridge", "sky bridge", "walkway", "joined", "linked", "connected", "between"]); chip("tower.bridge", true, "A bridge to a second tower"); }
    if (Object.keys(t).length) brief.tower = t;
    mark(["tower", "towers", "lookout"]);
  }
  // (a tree village's or cliff village's "village" is the site's own word)
  const ownVillage = (brief.site === "grove" || brief.site === "cliffs") && /village/.test(place ?? "");
  if (place && brief.site !== "street" && !ownVillage) skipped.push({ label: place, why: brief.site === "camp" ? "A camp stands in the country" : brief.site === "castle" ? "A castle stands on its own" : brief.site === "cave" || brief.site === "dungeon" ? "It's underground" : brief.site === "arena" ? "An arena's map is the arena and its square" : "A building by a road stands on its own: pick Village or town street for a street" });
  if (brief.weather === "snow" && !brief.season) brief.season = "winter";

  // Size: of the building when there is one ("a wide open tavern area", "a big inn"), else of the map
  const size = first(WORDS.size);
  if (size && brief.site === "roadside") { brief.building = { ...brief.building, size }; chip("building.size", size, `${BRIEF_LABELS.buildingSize[size]} building`); }
  else if (brief.site === "castle") {
    // (a castle's size is the castle's: a fort, a castle, a great castle; said, or from its own word)
    const own = size ?? Object.keys(CASTLE_SIZE_WORDS).find((k) => CASTLE_SIZE_WORDS[k].some((w) => find(w).length));
    if (own) { brief.size = own; chip("size", own, BRIEF_LABELS.castleSize[own].replace(/ \(.*$/, "")); }
    mark(Object.values(CASTLE_SIZE_WORDS).flat());
    const towers = first(WORDS.towers);
    if (towers) { brief.castle = { towers }; chip("castle.towers", towers, towers === "open" ? "Towers open, with battlements" : "Towers roofed"); }
    mark(Object.values(WORDS.towers).flat());
    // (a moat said: "moated", "with a moat"; "no moat" says none)
    const moats = [...find("moat"), ...find("moated")];
    if (moats.length) { const m = moats.some((x) => !/\b(?:no|without|not|never)\s+(?:a\s+|any\s+)?$/.test(lower.slice(Math.max(0, x.at - 16), x.at))) ? "moat" : "none"; brief.castle = { ...(brief.castle ?? {}), moat: m }; chip("castle.moat", m, m === "moat" ? "A moat" : "No moat"); mark(["moat", "moated"]); }
    // (where it stands: "on a crag", "on a rise", "on a hill"; the rise is its own, not a rise on the map besides)
    const sayRe = (re) => { const m = lower.match(re); if (m) used.push([m.index, m.index + m[0].length]); return !!m; };
    const site = sayRe(/\b(?:on|atop|upon)\s+(?:a\s+|the\s+)?(?:rocky\s+|high\s+)?(?:crag|outcrop|rock|bluff)\b/) ? "crag" : sayRe(/\b(?:on|atop|upon)\s+(?:a\s+|the\s+)?(?:low\s+|small\s+)?(?:rise|hill|mound|knoll|motte)\b|\bditched\b/) ? "rise" : sayRe(/\bon\s+(?:level|flat|open)\s+ground\b/) ? "level" : null;
    if (site) {
      brief.castle = { ...(brief.castle ?? {}), site };
      chip("castle.site", site, BRIEF_LABELS.castleSite[site]);
    }
    // (a bell tower or a wizard's tower said with a castle: one of its own towers, read but not placed)
    const tw = Object.values(TOWER_WORDS).flat().flatMap((w) => find(w)).filter((m) => !WORDS.use.watchtower.some((w) => lower.slice(m.at, m.end).startsWith(w)))[0];
    if (tw) { mark(Object.values(TOWER_WORDS).flat()); skipped.push({ label: lower.slice(tw.at, tw.end), why: "A castle's towers come with its walls: pick Tower for a tower of its own" }); }
    // (its towers are its own; any other building is one of its yard's, which come with its size)
    const other = useHits.filter((m) => !WORDS.use.watchtower.some((w) => lower.slice(m.at, m.end).startsWith(w)));
    mark(WORDS.use.watchtower);
    if (other.length) skipped.push({ label: lower.slice(other[0].at, other[0].end), why: "A castle's yard buildings come with its size" });
  }
  else if (brief.site === "dungeon" || brief.site === "mine") {
    // (a dungeon's size is the dungeon's: a megadungeon said, a sprawling or big one, a small one a lair; levels said
    // as "three levels" or "3 levels")
    // (a mine's own size words, as Quick Start names them: a great mine large, a deep mine of levels)
    const own = find("megadungeon").length || find("mega-dungeon").length || (brief.site === "mine" && find("deep mine").length) ? "huge" : brief.site === "mine" && find("great mine").length ? "large" : size;
    if (own) { brief.size = own; chip("size", own, BRIEF_LABELS[brief.site === "mine" ? "mineSize" : "dungeonSize"][own].replace(/ \(.*$/, "")); }
    // (a number before levels, floors or stories, "three levels deep", "a two-story dungeon"; not "two deep pools")
    // (a maze or labyrinth; a theme by its words; secrets said: "no secret doors", "full of secrets")
    if (maze || (brief.site === "dungeon" && mazes.length)) { mark(MAZE_WORDS); brief.underground = { ...(brief.underground ?? {}), layout: "maze" }; chip("underground.layout", "maze", "Maze"); }
    const THEME_WORDS = { crypt: ["crypt", "crypts", "catacomb", "catacombs", "tomb", "tombs", "ossuary"], prison: ["prison", "jail", "gaol", "cells", "oubliette"], temple: ["temple", "sanctum", "sanctuary"], sewer: ["sewer", "sewers", "drains", "cistern"], mine: ["a mine", "the mine", "old mine", "abandoned mine", "mines", "mineshaft", "diggings"], vault: ["vault", "vaults", "treasury", "strongroom"] };
    let th = null, at = Infinity;
    if (brief.site === "dungeon") for (const [k, words] of Object.entries(THEME_WORDS)) for (const w of words) for (const m of find(w)) if (m.at < at) { th = k; at = m.at; }
    if (th) { brief.underground = { ...(brief.underground ?? {}), theme: th }; mark(Object.values(THEME_WORDS).flat()); chip("underground.theme", th, BRIEF_LABELS.theme[th]); }
    // (a phrase found and marked read, so it isn't listed as words not known)
    const said = (re) => { const m = lower.match(re); if (m) used.push([m.index, m.index + m[0].length]); return !!m; };
    const sec = said(/(?<!\bnot\s)\b(?:no|without)\s+(?:any\s+)?secret(?:s| doors?| passages?)?\b/) ? "none" : said(/\b(?:full of|lots of|many|riddled with|plenty of)\s+(?:hidden\s+|secret\s+)?(?:secrets|secret doors|hidden doors|secret passages)\b/) ? "many" : null;
    if (sec) { brief.underground = { ...(brief.underground ?? {}), secrets: sec }; chip("underground.secrets", sec, sec === "none" ? "No secrets" : "Many secrets"); }
    // (traps said: "no traps", "full of traps", "a deathtrap", "several traps", "a trapped crypt")
    const trp = said(/(?<!\bnot\s)\b(?:no|without)\s+(?:any\s+)?traps?\b(?![\s-]*doors?)|\b(?:trap-free|untrapped)\b|\bnot\s+trapped\b/) ? "none" : said(/\b(?:full of|lots of|many|riddled with|plenty of)\s+traps\b|\b(?:deathtrap|death trap|trap-filled|heavily trapped)\b/) ? "many" : said(/\b(?:some|several|a few more)\s+traps\b|\b(?:a|an|the)\s+trapped\b/) ? "some" : null;
    if (trp) { brief.underground = { ...(brief.underground ?? {}), traps: trp }; chip("underground.traps", trp, { none: "No traps", some: "Some traps", many: "Many traps" }[trp]); }
    // (set pieces said: "a lever", "a vault door", "portals")
    // ("set pieces" said as such: two; "a set piece": one)
    const named = brief.site !== "dungeon" ? 0 : said(/(?<!\b(?:no|without)\s(?:\w+\s)?)\bset[\s-]pieces\b/) ? 2 : said(/(?<!\b(?:no|without)\s(?:\w+\s)?)\bset[\s-]piece\b/) ? 1 : 0;
    const pieces = brief.site !== "dungeon" ? 0 : Math.max(named, ["lever", "vault door", "portal"].filter((w) => said(new RegExp(`(?<!\\b(?:no|without)\\s(?:\\w+\\s)?)\\b${w}s?\\b`))).length);
    if (pieces && brief.site === "dungeon") { const sp = pieces > 1 ? "two" : "one"; brief.underground = { ...(brief.underground ?? {}), setPieces: sp }; chip("underground.setPieces", sp, pieces > 1 ? "Two set pieces" : "A set piece"); }
    const lv = lower.match(/\b(one|two|three|four|five|[1-5])[\s-]+(?:levels?|floors?|stor(?:y|ey|ies|eys))\b/);
    if (lv) { const n = { one: 1, two: 2, three: 3, four: 4, five: 5 }[lv[1]] ?? Number(lv[1]); brief.underground = { ...(brief.underground ?? {}), levels: String(n) }; used.push([lv.index, lv.index + lv[0].length]); chip("underground.levels", String(n), `${BRIEF_LABELS.levels[n]} level${n > 1 ? "s" : ""}`); }
  }
  else if (size) { brief.size = size; chip("size", size, `${BRIEF_LABELS.size[size].split(" ")[0]} map`); }

  // The site's own: the building's use, the place and quarter, the camp's kind and tents
  if (brief.site === "roadside" && use) { brief.building = { ...brief.building, use }; chip("building.use", use, BRIEF_LABELS.use[use]); }
  if (brief.site === "street") {
    brief.street = { place: place ?? "village" };
    chip("street.place", brief.street.place, BRIEF_LABELS.place[brief.street.place]);
    const q = first(WORDS.quarter);
    if (q) { brief.street.quarter = q; chip("street.quarter", q, `${BRIEF_LABELS.quarter[q]} quarter`); }
    // (a building's word that isn't the quarter's, "an inn on a town street", can't be placed yet)
    const qHits = q ? WORDS.quarter[q].flatMap((w) => find(w)) : [];
    const own = useHits.filter((m) => !qHits.some((x) => x.at <= m.at && x.end >= m.end));
    if (use && own.length) skipped.push({ label: lower.slice(own[0].at, own[0].end), why: "A street's buildings are its quarter's own: a building of your choosing stands by a road" });
  }
  if (brief.site !== "camp") {
    const cw = [...WORDS.camp.caravan, ...WORDS.camp.soldiers].flatMap((w) => find(w)).sort((a, b) => a.at - b.at)[0];
    if (cw) { mark([...WORDS.camp.caravan, ...WORDS.camp.soldiers]); skipped.push({ label: lower.slice(cw.at, cw.end), why: "Wagons or soldiers make a camp only when it's said to be a camp (\"a caravan camp\"), with no building or place" }); }
  }
  if (brief.site === "wilderness" && use) skipped.push({ label: lower.slice(useHits[0].at, useHits[0].end), why: "A wilderness map has no building: pick Roadside building for one" });
  if (brief.site === "camp" && use) skipped.push({ label: lower.slice(useHits[0].at, useHits[0].end), why: "A camp has no buildings" });
  if (brief.site === "camp") {
    const kind = first(WORDS.camp) ?? "campsite";
    brief.camp = { kind };
    chip("camp.kind", kind, `${BRIEF_LABELS.camp[kind]} camp`);
    const n = lower.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a dozen|dozen)\s+tents?\b/);
    const v = n ? (/^\d+$/.test(n[1]) ? Number(n[1]) : NUMBERS[n[1].replace(/^a /, "")]) : 0;
    if (v > 0) { brief.camp.tents = Math.min(16, v); chip("camp.tents", brief.camp.tents, `${brief.camp.tents} tents`); }
  }
  if (brief.season) chip("season", brief.season, BRIEF_LABELS.season[brief.season]);
  if (brief.time) chip("time", brief.time, BRIEF_LABELS.time[brief.time]);
  if (brief.weather) chip("weather", brief.weather, `Weather: ${BRIEF_LABELS.weather[brief.weather].toLowerCase()}`);
  if (brief.state) chip("state", brief.state, BRIEF_LABELS.state[brief.state]);
  if (brief.ground) chip("ground", brief.ground, `Ground: ${BRIEF_LABELS.ground[brief.ground].toLowerCase()}`);

  // Features: a road (a roadside site always has one), a stream, a pond, a cliff, a rise, a hollow
  // (hills as the ground aren't a rise as well: "on hills" isn't "with a hill")
  // (a feature said with "no" or "without" just before it, "no road", is left out)
  const negated = (m) => /\b(?:no|without|not|never|nor)\s+(?:(?:has|had|have|having|got)\s+)?(?:a\s+|an\s+|any\s+)?$/.test(lower.slice(Math.max(0, m.at - 24), m.at));
  const features = all(WORDS.features).filter((f) => WORDS.features[f].some((w) => find(w).some((m) => !negated(m)))).filter((f) => (f !== "road" || brief.site !== "street") && !(brief.site === "cliffs" && (f === "cliff" || f === "sheer")) && !(brief.site === "arena" && f === "hollow") && !(f === "rise" && brief.ground === "hills" && !/\b(?:rise|knoll|mound|hillock|ridge)s?\b/.test(lower)) && !(f === "rise" && brief.castle?.site === "rise"));
  const noRoad = WORDS.features.road.some((w) => find(w).some((m) => negated(m)));
  if (brief.site === "roadside" && !features.includes("road") && !noRoad) features.unshift("road");
  // (one its site never has room for is read but left out, and said so)
  for (const f of features.filter((f) => SITE_LACKS[brief.site]?.[f])) skipped.push({ label: BRIEF_LABELS.features[f].toLowerCase(), why: SITE_LACKS[brief.site][f] });
  const kept = features.filter((f) => !SITE_LACKS[brief.site]?.[f]);
  if (kept.length) { brief.features = kept; kept.forEach((f) => chip("features", f, BRIEF_LABELS.features[f])); }

  // Scattered things: each takes the nearest amount word before it in its part of the sentence, carried back over a
  // list ("littered with trees, stumps and logs" makes all three lots); else some
  const items = Object.values(SCATTER_ITEMS).flat().map(esc).join("|");
  const ITEM = new RegExp(`\\b(?:${items})\\b`, "g"), ENDS_WITH_ITEM = new RegExp(`\\b(?:${items})\\s*$`);
  const reach = (at) => {
    const start = Math.max(lower.lastIndexOf(".", at - 1), lower.lastIndexOf(";", at - 1)) + 1;
    let from = Math.max(start, lower.lastIndexOf(",", at - 1) + 1);
    while (from > start && !lower.slice(from, at).replace(ITEM, " ").replace(/\b(?:and|or|a|an|the)\b/g, " ").replace(/[\s,]+/g, "")) {
      const prevFrom = Math.max(start, lower.lastIndexOf(",", from - 2) + 1);
      if (!ENDS_WITH_ITEM.test(lower.slice(prevFrom, from - 1))) break;
      from = prevFrom;
    }
    return lower.slice(from, at);
  };
  // (a tree village's own words aren't trees said: "a tree village" leaves its forest as it is)
  const groveSpans = GROVE_WORDS.flatMap((w) => find(w));
  for (const [key, words] of Object.entries(SCATTER_ITEMS)) {
    const hits = words.flatMap((w) => find(w)).filter((m) => !groveSpans.some((g) => m.at < g.end && m.end > g.at));
    if (!hits.length) continue;
    const m = hits.sort((a, b) => a.at - b.at)[0];
    const before = reach(m.at);
    // (the nearest amount word wins; a "with" straight after another one, "littered with", is that word's)
    const said0 = [];
    for (const [a, aw] of Object.entries(AMOUNTS)) for (const w of aw) for (const x of before.matchAll(pattern(w))) said0.push({ a, w, at: x.index, end: x.index + x[0].length });
    said0.sort((x, y) => y.at - x.at);
    let pick = said0[0];
    if (pick?.w === "with") { const prev = said0.find((x) => x.w !== "with" && before.slice(x.end, pick.at).trim() === ""); if (prev) pick = prev; }
    const amount = pick?.a ?? null, said = pick?.w ?? null;
    const level = LEVEL[key][amount ?? "some"];
    brief[key] = key === "trees" && said === "dense" ? "dense" : level;
    mark(words);
    const label = { trees: "Trees", litter: "Stumps and logs", rocks: "Rocks", brush: "Bushes and ferns" }[key];
    chip(key, brief[key], `${label}: ${BRIEF_LABELS[key === "trees" ? "trees" : key][brief[key]].toLowerCase()}`);
  }
  // (a forest said with how thick it is, "a dense forest", "sparse woods", its trees so, when no trees were said)
  if (!("trees" in brief) && brief.ground === "forest") {
    for (const w of WORDS.ground.forest) for (const m of find(w)) {
      const said = lower.slice(Math.max(0, m.at - 14), m.at).match(/\b(\w+)\s+$/)?.[1];
      const amount = said && Object.keys(AMOUNTS).find((a) => a !== "none" && AMOUNTS[a].includes(said) && said !== "with");
      if (amount && !("trees" in brief)) {
        brief.trees = said === "dense" ? "dense" : LEVEL.trees[amount];
        chip("trees", brief.trees, `Trees: ${BRIEF_LABELS.trees[brief.trees].toLowerCase()}`);
      }
    }
  }
  for (const aw of Object.values(AMOUNTS)) mark(aw.filter((w) => w !== "with"));

  // Rooms, for a building that has them (an inn, a farmstead): its common room with a stage and a bar, a kitchen, a
  // storeroom, bedrooms; those said to be in a cellar or upstairs come with levels
  if (brief.site === "roadside" || brief.site === "street") {
    const here = (words) => words.some((w) => find(w).some((m) => !inLater(m)));
    const parts = [];
    const stage = here(ROOM_WORDS.stage), bar = here(ROOM_WORDS.bar), common = here(ROOM_WORDS.common) || stage || bar;
    if (common) parts.push(`common room${stage || bar ? ` with ${[stage ? "a stage" : null, bar ? "a bar" : null].filter(Boolean).join(" and ")}` : ""}`);
    if (here(ROOM_WORDS.kitchen)) parts.push("kitchen");
    if (here(ROOM_WORDS.store)) parts.push("storeroom");
    const beds = ROOM_WORDS.bedroom.flatMap((w) => find(w)).filter((m) => !inLater(m));
    if (beds.length) {
      const n = lower.slice(Math.max(0, beds[0].at - 14), beds[0].at).match(/\b(\d+|a|an|no|one|single|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen)\s*$/);
      const k = !n ? 2 : n[1] === "no" ? 0 : /^\d+$/.test(n[1]) ? Number(n[1]) : NUMBERS[n[1]] ?? 2;
      if (k > 0) parts.push(k === 1 ? "bedroom" : `${k} bedrooms`);
    }
    Object.values(ROOM_WORDS).forEach(mark);
    if (parts.length && brief.site === "roadside") {
      brief.building = { ...brief.building, rooms: parts.join(", ") };
      chip("building.rooms", brief.building.rooms, `Rooms: ${brief.building.rooms}`);
    }
  }
  // The cellar and the floors above: a building's (by a road), with the rooms said to be there
  for (const f of floorsSaid) {
    // (a tower's floors are read with it, above; its cellar comes with what it's for)
    if (brief.site === "tower") { if (f.what === "cellar") skipped.push({ label: f.label, why: "A tower's cellar comes with what it's for (a wizard's or a prison's has one)" }); continue; }
    // (a street's attic asked for as what's below its notable building, kept below: not a floor left out)
    if (brief.site === "street" && (brief.below === "building" || brief.below === "both") && /\b(?:attics?|garret)\b/.test(f.text ?? f.label) && belowFits(normalizeBrief(brief)).building) continue;
    if (brief.site !== "roadside") { skipped.push({ label: f.label, why: brief.site === "castle" ? "A castle's keep, towers and gatehouse have their floors and the keep its cellar already" : "A cellar or floors above go with a building: pick a building by a road" }); continue; }
    const t = f.text;
    const count = (re) => { const m = t.match(re); return m ? (/^\d+$/.test(m[1]) ? Number(m[1]) : NUMBERS[m[1]] ?? null) : null; };
    if (f.no) {
      brief.building = { ...brief.building, ...(f.what === "cellar" ? { cellar: false } : { floors: 0 }) };
      if (f.what === "cellar") chip("building.cellar", false, "No cellar");
      else chip("building.floors", 0, "No floor above");
    } else if (f.what === "cellar") {
      brief.building = { ...brief.building, cellar: true };
      chip("building.cellar", true, "A cellar");
      const rooms = [/\b(cask|casks|barrel|barrels|wine|ale|beer|kegs?)\b/.test(t) ? "cellar" : null, /\b(store ?rooms?|storage|pantry|stores)\b/.test(t) ? "storeroom" : null].filter(Boolean);
      if (rooms.length) { brief.building.cellarRooms = rooms.join(", "); chip("building.cellarRooms", brief.building.cellarRooms, `In the cellar: ${rooms.map((r) => (r === "cellar" ? "casks" : "a storeroom")).join(" and ")}`); }
    } else {
      // (floors above: "upstairs" or an attic one; "three floors" or "three stories" the ground floor and two more)
      const total = count(/\b(\d+|two|three|four)[\s-]+(?:floors?|stor(?:ies|eys|ey|y))\b/);
      const up = Math.max(1, Math.min(3, total ? total - 1 : 1));
      brief.building = { ...brief.building, floors: up };
      chip("building.floors", up, up === 1 ? "A floor above" : `${up} floors above`);
      const beds = t.match(/\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen)?\s*(?:guest\s+)?(?:bed)?rooms?(?:\s+(?:for|to)\s+(?:rent|let))?\b/);
      // (only a number of rooms said sets them: "upstairs rooms" alone leaves them to its use, an inn's whole corridor)
      if (beds && /rooms?/.test(beds[0]) && beds[1]) {
        const n = /^\d+$/.test(beds[1]) ? Number(beds[1]) : NUMBERS[beds[1]] ?? 2;
        brief.building.upstairs = n === 1 ? "bedroom" : `${Math.min(8, n)} bedrooms`;
        chip("building.upstairs", brief.building.upstairs, `Upstairs: ${brief.building.upstairs}`);
      }
    }
  }

  if (named) {
    if (brief.site === "roadside") { brief.building = { ...brief.building, name: named[1].trim() }; chip("building.name", named[1].trim(), `Named ${named[1].trim()}`); }
    else { brief.name = named[1].trim(); chip("name", brief.name, `Named ${brief.name}`); }
  }

  // The words it didn't know: those of the text outside every span read, but small words and numbers
  const unknown = [];
  for (const m of lower.matchAll(/[a-z][a-z-]*/g)) {
    const w = m[0], at = m.index, end = at + w.length;
    if (STOP.has(w) || w.length < 3 || NUMBERS[w] || used.some(([s, e]) => at >= s && end <= e)) continue;
    if (!unknown.includes(w)) unknown.push(w);
  }
  // (what's below kept to what its site can have: an inn's attic is just a floor above, a village street has no sewer)
  if (brief.below) {
    const fits = belowFits(normalizeBrief(brief));
    const sew = (brief.below === "sewers" || brief.below === "both") && fits.sewers, bld = (brief.below === "building" || brief.below === "both") && fits.building;
    const v = sew && bld ? "both" : sew ? "sewers" : bld ? "building" : null;
    if ((brief.below === "sewers" || brief.below === "both") && !fits.sewers) skipped.push({ label: "Sewers", why: "Sewers are under a town's or a city's street" });
    // (a crypt said of an inn: only a temple's or a shrine's, as a cellar and attic are a manor's)
    const under = lower.match(/\b(?:crypts?|undercroft|burial vault|attics?|garret)\b/)?.[0];
    if ((brief.below === "building" || brief.below === "both") && !fits.building && under && !/attic|garret/.test(under)) skipped.push({ label: under, why: "Only a temple or a shrine has a crypt (and a manor a cellar and attic)" });
    chips.splice(0, chips.length, ...chips.filter((c) => c.key !== "below"));
    if (v) { brief.below = v; chip("below", v, BRIEF_LABELS.below[v]); } else delete brief.below;
  }
  // (a manor's attic asked for is its attic, a floor more on its own: not also a floor above said)
  if (brief.building?.use === "manor" && (brief.below === "building" || brief.below === "both") && brief.building.floors === 1 && /\b(?:attics?|garret|loft)\b/.test(lower) && !/\b(?:upstairs|upper floors?|second floor|first floor|floors?|stor(?:y|ey|ies|eys))\b/.test(lower)) {
    delete brief.building.floors;
    chips.splice(0, chips.length, ...chips.filter((c) => c.key !== "building.floors"));
  }
  return { brief, chips, later: later.map(({ label }) => ({ label })), skipped, unknown: unknown.slice(0, 8) };
}

/**
 * A brief with a chip taken out: its choice back to the brief's default (a feature, just that feature; the rooms, the
 * name, empty). brief: a brief (whole or partial); chip: { key, value }. Returns a new brief.
 */
export function withoutChip(brief, chip) {
  const out = structuredClone(brief ?? {});
  const [k, sub] = String(chip.key).split(".");
  if (k === "features") out.features = (out.features ?? []).filter((f) => f !== chip.value);
  else if (sub) { if (out[k]) delete out[k][sub]; }
  else delete out[k];
  return out;
}
