/**
 * People as a settlement's input: how many people live in a place sets its size, how much
 * ground it covers and how many of its main parts it has, by rule per thousand people with floors.
 *
 * The size names are presets: each is the people today's Quick Start place of that size houses (read off its building
 * count at about six and a half people a building). A number of people in between picks the size it
 * falls in and scales that size's ground by area, so a town of 4,000 is a town twice the ground of one of 2,000.
 * Density turns people into ground: a crowded place packs more people into its ground, an open one fewer, so it is
 * sized as the usual people its ground would hold.
 *
 * Pure: runs anywhere.
 */

/**
 * Each size's people (its preset): today's Quick Start place of that size, at about six and a half people a building
 * (its building count read off a few seeds), so a size's own people make its own map, unchanged.
 */
export const PEOPLE = { hamlet: 110, village: 400, town: 2000, city: 5700, metropolis: 21000 };
/**
 * The people a size holds up to (not counting the top itself): from a village up, the next size's preset. A town or
 * city is only ever scaled up from its preset to meet the next (a city made smaller than its own layout builds thinly,
 * its wards and walls not shrinking with it), at the same people a building on both sides, so the building count runs
 * on from one size to the next. A hamlet grows thinly as it scales up, so a village starts below its preset, at 250
 * (still a step up in buildings there: a village's layout is closer built than a hamlet's).
 */
export const SIZE_TOP = { hamlet: 250, village: 2000, town: 5700, city: 21000, metropolis: 250001 };
/**
 * How a size's ground grows with its people, as a power of their share of its preset, so its people a building stay
 * about the same as it grows: a city's buildings come closer as its ground grows (its buildings a power 1.27 of its
 * ground, measured), a village's a little closer; a town's grow as its ground does, a hamlet's slower (left at 1).
 */
export const GROW = { hamlet: 1, village: 0.85, town: 1, city: 0.79, metropolis: 0.79 };
/** The fewest people a place can have, and the most Quick Start makes. */
export const PEOPLE_RANGE = [20, 1000000];
/** The most people drawn building by building; a bigger city is drawn at block level (blocks.mjs). */
export const BUILDING_MOST = 250000;

/** How many people an acre of the place's ground holds, against usual. */
export const DENSITY = { usual: 1, crowded: 1.4, open: 0.7 };
export const DENSITIES = ["usual", "crowded", "open"];

/**
 * The counts by rule: each a share per thousand people with a floor (and for some a most), for the size it applies
 * to; wards by a power of the people instead. Walls are rings: one for a walled city, one more for each tripling past it.
 */
export const RULES = {
  // (wards grow a little slower than people: a big city's wards are bigger; 12 at a city's preset 5,700, as its own
  // map has, about 34 at a metropolis's 21,000, as its has)
  // (and no more than 250: a city at block level, past 250,000 people, has bigger wards still)
  wards: { at: 5700, of: 12, exp: 0.8, least: 6, most: 250, sizes: ["city", "metropolis"] },
  // (and at least the gates its Roads choice gives: quick-city.mjs)
  gates: { per: 0.15, least: 2, most: 12, sizes: ["city", "metropolis"] },
  // (a market from a village up: a hamlet's people go to the next village's)
  markets: { per: 0.06, least: 1, most: 12, from: 400 },
  temples: { per: 0.35, least: 1, most: 40 },
  guildhalls: { per: 0.12, least: 0, most: 30, from: 1500 },
  cemeteries: { per: 0.08, least: 1, most: 10, from: 800 },
  // (bridges, for a place with water to cross: from a village up)
  bridges: { per: 0.08, least: 1, most: 10, from: 400 },
  suburbs: { per: 0.05, least: 0, most: 10, from: 8000 },
  farms: { per: 2.5, least: 2, most: 30, sizes: ["hamlet", "village", "town"] },
};
/** A ring of wall for a walled city of this many people, and one more for each tripling past it. */
export const WALL_RING = { first: 4000, each: 3, most: 3 };

/** The larger of two sizes (either may be null). */
export function largerSize(a, b) {
  const order = Object.keys(PEOPLE);
  return order.indexOf(b) > order.indexOf(a) ? b : a;
}

/**
 * The size a number of people makes, at a density: by the ground they take, as usual people (a crowded place's
 * people take less ground, so it's the size of fewer people at usual density), so each size runs on to the next at
 * every density.
 */
export function sizeOf(people, density = "usual") {
  const n = Math.max(PEOPLE_RANGE[0], Math.min(PEOPLE_RANGE[1], Number(people) || 0)) / (DENSITY[density] ?? 1);
  return Object.keys(SIZE_TOP).find((k) => n < SIZE_TOP[k]) ?? "metropolis";
}

/**
 * What a number of people makes: { people (as used), size, density, area (its size's ground scaled by area: 1 is the
 * preset's), scale (its side's scale, the area's square root), counts: { wards, gates, markets, temples, guildhalls,
 * cemeteries, bridges, suburbs, farms, walls }, fields (how far its fields reach from its edge, in feet) }. Counts that
 * don't apply to its size are 0. people: a number (clamped to PEOPLE_RANGE); density: usual, crowded or open.
 */
export function censusOf(people, density = "usual", { least = null } = {}) {
  const n = Math.round(Math.max(PEOPLE_RANGE[0], Math.min(PEOPLE_RANGE[1], Number(people) || PEOPLE.village)));
  const dens = DENSITY[density] ? density : "usual";
  // (least: a size it is at least, whatever its people, as a region map's city stays a city: then at least that size's
  // own ground, its counts still by its people)
  // (its ground as usual people's: g)
  const g = n / DENSITY[dens], own = sizeOf(n, dens), size = PEOPLE[least] ? largerSize(own, least) : own;
  const area = (Math.max(g, size !== own ? PEOPLE[size] : 0) / PEOPLE[size]) ** GROW[size];
  const counts = {};
  for (const [k, rule] of Object.entries(RULES)) {
    if (rule.sizes && !rule.sizes.includes(size)) { counts[k] = 0; continue; }
    if (rule.from && n < rule.from) { counts[k] = 0; continue; }
    const v = rule.exp ? rule.of * (n / rule.at) ** rule.exp : (n / 1000) * rule.per;
    counts[k] = Math.min(rule.most ?? Infinity, Math.max(rule.least, Math.round(v)));
  }
  counts.walls = n < WALL_RING.first ? 0 : Math.min(WALL_RING.most, 1 + Math.floor(Math.log(n / WALL_RING.first) / Math.log(WALL_RING.each)));
  // (a place's fields reach about a day's walk out and back for its farmers: farther for more people, as ground grows)
  const fields = Math.round(Math.min(26400, 1200 + 900 * Math.sqrt(n / 100)));
  return { people: n, size, density: dens, area, scale: Math.sqrt(area), counts, fields };
}

/** A people count as given: a number, or a string that may carry separators ("12,000", "12 000", "12_000"). NaN when it isn't one. */
export function peopleNumber(p) {
  if (typeof p === "number") return p;
  if (typeof p !== "string") return NaN;
  const t = p.trim().replace(/(\d)[,\s_](?=\d{3}(\D|$))/g, "$1");
  return t === "" ? NaN : Number(t);
}

/** A number of people as a GM would say it: "2,400". */
export function peopleText(n) {
  const v = Math.round(Number(n) || 0);
  return v.toLocaleString("en-US");
}
