/**
 * Quick Start: a few choices in, a plan out. The plan is an ordinary plan (roads, water, crossings, a square or a
 * green, districts, farmsteads, woods, field systems and a label), so everything after it (the preview, rerolls,
 * reshaping, render and publish) works on it as on any other. Every choice left out is picked from the seed, and the
 * same choices and seed always give the same plan. Pure: runs anywhere. Numbers are in squares (25 ft).
 */
import { GROUNDS } from "./terrain.mjs";
import { LANDMARKS, LANDMARK_LABELS } from "./countryside.mjs";
import { readDirections } from "./directions.mjs";
import { rng } from "./rng.mjs";
import { PLAN_VERSION } from "./plan.mjs";
import { cityPlan, RIVER_FORMS, CITY_SHAPES, SHAPE_WATER, shapeOf } from "./quick-city.mjs";
import { DENSITIES, DENSITY, PEOPLE_RANGE, BUILDING_MOST, peopleNumber, peopleText } from "./census.mjs";
import { blockFeet, toBlockLevel } from "./blocks.mjs";
import { CAMPS, CAMP_LABELS } from "./camps.mjs";
import { GRADIENTS } from "./city-steps/gradientPoints.mjs";
import { PRECINCTS } from "./city-steps/precinct.mjs";
export { CAMPS, CAMP_LABELS };
import { readChoices, roadsAndDistricts, shoreSide, riverFirst, townGrowth, wallsAndCenter, townForms, waterBeyond, millsAndCemetery, countryMarks, farmsAndFields, woodsAndCliffs, finishPlan, highGround } from "./quick-steps/index.mjs";

/** The choices Quick Start offers, the first of each being the one shown first. */
export const QUICK = {
  size: ["village", "hamlet", "town", "city", "metropolis"],
  season: ["summer", "spring", "autumn", "winter"],
  water: ["river", "stream", "coast", "lake", "estuary", "none"],
  roads: ["crossroads", "through", "fork"],
  center: ["square", "green", "none", "well", "cathedral", "palace"],
  surroundings: ["mixed", "farmland", "woodland", "open"],
  river: RIVER_FORMS, // a city's river (left out, the seed picks; the dialog shows Any first)
  shape: CITY_SHAPES, // the land a city stands on (the same)
};

/** High ground along an edge of a village's or town's map: none unless asked (so older seeds make the same places). */
export const QUICK_HIGH = ["none", "hills", "mountains"];
export const QUICK_HIGH_LABELS = { none: "None", hills: "Hills", mountains: "Mountains" };

/**
 * A village's form, when asked for (left out, its seed and its land pick one): strung along its street with crofts
 * behind its houses, around a green with a pond, clustered at a crossroads, or around its church and a manor house.
 */
export const VILLAGE_FORMS = ["street", "green", "crossroads", "manor"];
export const VILLAGE_FORM_LABELS = { street: "Along Its Street", green: "Around a Green", crossroads: "At a Crossroads", manor: "By Its Church and Manor" };

/** A city's walls, when asked for (left out, its rings decide: rings.mjs). */
export const QUICK_WALLS = [1, 2, 3];

/** Choices the dialog leaves on Any unless they're picked, and that only some places use. */
export const QUICK_ANY = ["river", "shape"];

/**
 * What a choice left out is picked from: the sizes and water a village or town can have (a city only when asked, so
 * earlier seeds' plans stay the same).
 */
export const PICK = { size: ["village", "hamlet", "town"], water: ["river", "stream", "none"], center: ["square", "green", "none"] };
/** The shores a village or town can stand on when asked (never picked by the seed, so earlier seeds' plans stay the same). */
export const SHORES = ["coast", "lake"];
export const CITIES = ["city", "metropolis"];

/** The centers each size can have (the dialog grays out the rest). */
export const CENTERS = {
  hamlet: ["green", "well", "square", "none"],
  village: ["green", "square", "well", "none"],
  town: ["square", "green", "well", "none"],
  city: ["square", "cathedral", "palace", "green", "none"],
  metropolis: ["square", "cathedral", "palace", "green", "none"],
};

/** A village's or town's buildings and places that can be asked for or left out (has: { key: true | false }). */
export const HAS = ["temple", "inn", "smithy", "cemetery", "watermill", "windmill", "walled"];

/** A city's quarters (all of them unless some are left out), and what lies outside its walls. */
export const QUARTERS = ["docks", "market", "temple", "nobles", "crafts", "poor", "garrison", "merchants"];
export const OUTSIDE = ["citadel", "oldWall", "suburbs", "cemetery", "mills"];

/** Why a choice can't be had for a size (the dialog's tooltips), by choice and value. */
export function quickLacks(size) {
  const city = CITIES.includes(size), lacks = {};
  for (const c of QUICK.center) if (!CENTERS[size]?.includes(c)) (lacks.center ??= {})[c] = city ? "A city's center is a square, a green or a landmark beside a square" : c === "well" ? "" : "A cathedral or a palace is a city's";
  if (!city) (lacks.water ??= {}).estuary = "A city's (a village or town by the sea is on its coast)";
  if (city) (lacks.water ??= {}).stream = "A city's water is a river at least";
  if (!city) { lacks.river = "A city's"; lacks.shape = "A city's"; lacks.walls = "A city's"; }
  if (size !== "village") lacks.form = "A village's";
  return lacks;
}

/** How each choice reads in the Quick Start dialog. */
export const QUICK_LABELS = {
  size: { hamlet: "A hamlet (a handful of houses)", village: "A village", town: "A town", city: "A walled city (wards)", metropolis: "A metropolis (walls in rings, many wards)" },
  season: { spring: "Spring", summer: "Summer", autumn: "Autumn", winter: "Winter" },
  water: { river: "A river", stream: "A stream", coast: "A sea coast", lake: "A lake shore", estuary: "A river meeting the sea (a city)", none: "No water" },
  roads: { crossroads: "A crossroads", through: "A road through", fork: "A fork in the road" },
  center: { square: "A market square", green: "A village green", none: "Neither", well: "A well", cathedral: "A cathedral by the square", palace: "A palace by the square" },
  surroundings: { mixed: "Farms and woods", farmland: "Farmland", woodland: "Woodland", open: "Open ground" },
  river: { meander: "Bending through", island: "Split around an island", loop: "Looping around the city", meeting: "Two rivers meeting" },
  shape: { open: "Open Ground", hill: "On a Hill", bend: "In a River Bend", headland: "On a Headland", shore: "Along a Shore", cliff: "On a Cliff Edge" },
};

/** Per size: the map in squares, the main and cross roads' classes, the square's radius, the green's size. */
export const SIZES = {
  hamlet: { squares: [50, 40], main: "street", cross: "lane", square: 2, green: [6, 4], farms: [2, 3], woods: [2, 3] },
  village: { squares: [70, 52], main: "street", cross: "lane", square: 2.6, green: [8, 5.5], farms: [3, 5], woods: [2, 4] },
  town: { squares: [100, 76], main: "highway", cross: "street", square: 3.6, green: [10, 7], farms: [4, 6], woods: [3, 5] },
};

export const ROAD_FT = { highway: 30, street: 20, lane: 15 };

// Small geometry helpers
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const mul = (a, k) => [a[0] * k, a[1] * k];
export const dirOf = (deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
export const r1 = (v) => Math.round(v * 10) / 10;
export const pt = (p) => [r1(p[0]), r1(p[1])];
/** An outline rounded to a tenth, without a point repeated straight after itself (or the last repeating the first). */
export function outline(poly) {
  const out = [];
  for (const p of poly.map(pt)) if (!out.length || out[out.length - 1][0] !== p[0] || out[out.length - 1][1] !== p[1]) out.push(p);
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  return out;
}

export function distToSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
}
export const distToPath = (p, path) => path.slice(1).reduce((m, q, i) => Math.min(m, distToSeg(p, path[i], q)), Infinity);
export function inside(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** Distance from a point to a polygon (0 inside). */
export const distToPoly = (p, poly) => (inside(p, poly) ? 0 : distToPath(p, [...poly, poly[0]]));

/** How far along dir from c to the map's edge (inset by m). */
function toEdge(c, dir, W, H, m = 0) {
  const ts = [];
  if (dir[0] > 1e-9) ts.push((W - m - c[0]) / dir[0]);
  if (dir[0] < -1e-9) ts.push((m - c[0]) / dir[0]);
  if (dir[1] > 1e-9) ts.push((H - m - c[1]) / dir[1]);
  if (dir[1] < -1e-9) ts.push((m - c[1]) / dir[1]);
  return Math.min(...ts.filter((t) => t > 0));
}

/** A polygon clipped to the box [m, W-m] x [m, H-m] (Sutherland-Hodgman). */
export function clipToMap(poly, W, H, m = 0.5) {
  const edges = [
    (p) => p[0] >= m, (p) => p[0] <= W - m, (p) => p[1] >= m, (p) => p[1] <= H - m,
  ];
  const cut = [
    (a, b) => { const t = (m - a[0]) / (b[0] - a[0]); return [m, a[1] + (b[1] - a[1]) * t]; },
    (a, b) => { const t = (W - m - a[0]) / (b[0] - a[0]); return [W - m, a[1] + (b[1] - a[1]) * t]; },
    (a, b) => { const t = (m - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, m]; },
    (a, b) => { const t = (H - m - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, H - m]; },
  ];
  let out = poly;
  for (let e = 0; e < 4 && out.length; e++) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[(i + inp.length - 1) % inp.length], b = inp[i];
      const ina = edges[e](a), inb = edges[e](b);
      if (inb) { if (!ina) out.push(cut[e](a, b)); out.push(b); }
      else if (ina) out.push(cut[e](a, b));
    }
  }
  return out;
}

/**
 * A wandering line from start in direction dir to the map's edge: a point every step squares, each pushed sideways
 * by a slow random walk (at most amp squares), the last one on the edge. The first `straight` squares stay straight.
 */
export function wander(r, start, dir, W, H, { step = 8, amp = 2, straight = 0 } = {}) {
  const len = toEdge(start, dir, W, H);
  const side = [-dir[1], dir[0]];
  const pts = [start];
  let off = 0;
  for (let s = Math.max(step, straight); s < len - step * 0.6; s += step) {
    off = Math.max(-amp, Math.min(amp, off + r.range(-amp * 0.6, amp * 0.6)));
    const p = add(add(start, mul(dir, s)), mul(side, off));
    pts.push([Math.max(0.5, Math.min(W - 0.5, p[0])), Math.max(0.5, Math.min(H - 0.5, p[1]))]);
  }
  pts.push(add(start, mul(dir, len)));
  return pts;
}

/** A name for a place: two parts of an English place name. */
export function placeName(r, water) {
  const first = ["Ash", "Elm", "Oak", "Thorn", "Mill", "Stone", "Fen", "Holt", "Lark", "Wren", "Bram", "Cold", "Bright", "Alder", "Heath", "Barrow", "Haw", "Rush", "Sedge", "Wold"];
  const last = water !== "none" ? ["ford", "bridge", "mere", "wick", "ton", "by", "brook"] : ["ton", "by", "stead", "field", "well", "cote", "ham", "dale"];
  return r.pick(first) + r.pick(last);
}

// (cut at 60 characters, so a long name still makes a file name a file system can save)
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-$/, "") || "quick-start";

/** What was asked of Quick Start that can't be used (a seed below 1 or not a number, a choice it doesn't know). */
/**
 * Notes on what quickPlan was asked that it couldn't use and replaced (a size it doesn't know, a seed that isn't a
 * whole number of 1 or more): a script would otherwise get the default with no word.
 */
function quickNotes(options) {
  const notes = [];
  const s = options.seed;
  if (s !== undefined && s !== null && s !== "") {
    const n = Number(s);
    if (!Number.isFinite(n) || n < 1) notes.push(`The seed ${JSON.stringify(s)} isn't a number of 1 or more, so 1 was used.`);
    else if (!Number.isInteger(n)) notes.push(`The seed ${n} was rounded down to ${Math.floor(n)}.`);
  }
  for (const [k, list] of Object.entries(QUICK)) {
    const v = options[k];
    if (v !== undefined && v !== null && v !== "" && !list.includes(v)) notes.push(`"${v}" isn't a ${k} Quick Start knows (${list.join(", ")}), so the seed picked one.`);
  }
  // (people: a number from 20 to 1,000,000 (PEOPLE_RANGE); a density from its list)
  const p = options.people;
  if (p !== undefined && p !== null && p !== "") {
    const n = peopleNumber(p);
    if (!Number.isFinite(n)) notes.push(`The people ${JSON.stringify(p)} isn't a number, so the size was used.`);
    else if (n <= 0) notes.push(`A place needs some people (${peopleText(n)} were asked for), so the size was used.`);
    else if (n < PEOPLE_RANGE[0] || n > PEOPLE_RANGE[1]) notes.push(`${peopleText(n)} people is outside what Quick Start makes (${peopleText(PEOPLE_RANGE[0])} to ${peopleText(PEOPLE_RANGE[1])}), so ${peopleText(Math.max(PEOPLE_RANGE[0], Math.min(PEOPLE_RANGE[1], n)))} were used.`);
  }
  if (options.density !== undefined && options.density !== null && options.density !== "" && !DENSITIES.includes(options.density)) notes.push(`"${options.density}" isn't a density Quick Start knows (${DENSITIES.join(", ")}), so usual was used.`);
  // (a density only turns people into ground)
  else if (DENSITIES.includes(options.density) && options.density !== "usual" && !(peopleNumber(p) > 0)) notes.push(`A density goes with a number of people, so ${options.density} was let go.`);
  return notes;
}

/**
 * A plan from Quick Start's choices: { size, season, water, roads, center, surroundings, river, shape, high, name, seed }
 * (any left out is picked from the seed; seed itself defaults to 1). Returns { plan, choices, notes }: choices are the
 * ones used; notes, what was asked that couldn't be used (an unknown size or a bad seed), replaced by the seed's pick.
 */
export function quickPlan(options = {}) {
  options ??= {};
  const notes = quickNotes(options);
  const out = quickPlanOf(options);
  // (a citadel is the garrison quarter walled in: asked for in a city with no garrison, it's said why there's none)
  const q = out.choices?.quarters;
  if (options.outside?.citadel === true && Array.isArray(q) && !q.includes("garrison")) notes.push("A citadel is the garrison quarter walled in, and this city has no garrison quarter, so it has no citadel. Add Garrison to its quarters for one.");
  else if (options.outside?.citadel === true && CITIES.includes(out.choices?.size) && !out.choices.outside?.citadel) notes.push("Its garrison quarter is too small or too cut off for a citadel's own wall, so it has none: another seed may have room.");
  if (QUICK_WALLS.includes(Number(options.walls)) && Number(options.walls) >= 2 && options.outside?.oldWall === false && CITIES.includes(out.choices?.size)) notes.push(`Walls asks for ${options.walls} walls, so its inner walls stand though the old wall was left out.`);
  if (out.stepNotes) { notes.push(...out.stepNotes); delete out.stepNotes; }
  // (a size asked for beside people: the people decide)
  if (out.choices?.people && options.size && QUICK.size.includes(options.size) && options.size !== out.choices.size) notes.push(`A place of ${peopleText(out.choices.people)} people is a ${out.choices.size}, so it was made one (not a ${options.size}).`);
  if (options.ground !== undefined && options.ground !== null && options.ground !== "" && !GROUNDS.includes(options.ground)) notes.push(`"${options.ground}" isn't ground Quick Start knows (${GROUNDS.join(", ")}), so it's gentle.`);
  if (options.high && options.high !== "none" && !QUICK_HIGH.includes(options.high)) notes.push(`"${options.high}" isn't high ground Quick Start knows (${QUICK_HIGH.join(", ")}), so the map has none.`);
  if (options.high && options.high !== "none" && CITIES.includes(out.choices?.size)) notes.push("A city's own ground makes its high ground; the High Ground choice is for a village or town.");
  if (options.form && options.form !== "any" && !VILLAGE_FORMS.includes(options.form)) notes.push(`"${options.form}" isn't a village form Quick Start knows (${VILLAGE_FORMS.join(", ")}), so the seed picks one.`);
  else if (VILLAGE_FORMS.includes(options.form) && out.choices?.size && out.choices.size !== "village") notes.push(`Village Form is for a village, and this place is a ${out.choices.size}, so it's left out.`);
  if (options.gradient && !GRADIENTS.includes(options.gradient)) notes.push(`"${options.gradient}" isn't a gradient Quick Start knows (${GRADIENTS.join(", ")}), so it has none${CITIES.includes(out.choices?.size) ? " besides its wealth" : ""}.`);
  if (options.precinct && !PRECINCTS.includes(options.precinct)) notes.push(`"${options.precinct}" isn't a precinct Quick Start knows (${PRECINCTS.join(", ")}), so its size decides.`);
  else if (options.precinct && options.precinct !== "none" && out.choices?.size && !CITIES.includes(out.choices.size)) notes.push(`A precinct is for a city, and this place is a ${out.choices.size}, so it has none.`);
  const markList = typeof options.landmarks === "string" && options.landmarks !== "none" ? options.landmarks.split(",").map((k) => k.trim()) : options.landmarks;
  const unknownMarks = Array.isArray(markList) ? markList.filter((k) => !LANDMARKS.includes(k)) : [];
  if (unknownMarks.length) notes.push(`${unknownMarks.map((k) => `"${k}"`).join(", ")} ${unknownMarks.length > 1 ? "aren't things" : "isn't a thing"} Quick Start puts out in the country (${LANDMARKS.join(", ")}), so ${unknownMarks.length > 1 ? "they're" : "it's"} left out${markList.some((k) => LANDMARKS.includes(k)) ? "" : " and the seed picks what stands there"}.`);
  // (choices asked for that the rest didn't allow, and what was used instead)
  const used = out.choices ?? {};
  if (CITIES.includes(used.size)) {
    // (land and water in a few words each, for the notes)
    const SHAPE_WORD = { open: "on open ground", hill: "on a hill", bend: "in a river bend", headland: "on a headland", shore: "along a shore", cliff: "on a cliff edge" };
    const WATER_WORD = { none: "no water", river: "a river", coast: "the sea", lake: "a lake", estuary: "a river mouth" };
    const shapeWord = (k) => SHAPE_WORD[k] ?? k;
    const askedShape = shapeOf(options.shape);
    if (askedShape && used.shape && used.shape !== askedShape) {
      // (a river's form is blamed only when the land takes a river but not that form)
      const formAt = used.water === "river" && options.river && SHAPE_WATER[askedShape]?.includes("river");
      const by = used.water === "none" ? "needs water" : `doesn't suit ${formAt ? `a river's ${options.river} form` : WATER_WORD[used.water] ?? used.water}`;
      notes.push(`A city ${shapeWord(askedShape)} ${by}, so this one stands ${shapeWord(used.shape)}.`);
    }
    if (RIVER_FORMS.includes(options.river) && used.water && !["river", "estuary"].includes(used.water)) notes.push(`A river's form (${options.river}) needs a river, and this city has ${WATER_WORD[used.water] ?? used.water}, so it's left out.`);
  } else if (used.size && options.water === "estuary") notes.push("A river mouth is a city's; a village or town gets a river instead (or ask for the sea coast).");
  return { ...out, notes };
}

function quickPlanOf(options) {
  const ctx = { options };
  const readChoicesDone = readChoices(ctx);
  if (readChoicesDone !== undefined) return readChoicesDone;
  roadsAndDistricts(ctx);
  shoreSide(ctx);
  // (a village or town grows over its land: its river first, then the ground it covers from where its roads meet)
  riverFirst(ctx);
  townGrowth(ctx);
  wallsAndCenter(ctx);
  // (what a village's form or a walled town adds: crofts, a manor, gardens and paddocks inside the wall, a postern, suburbs)
  townForms(ctx);
  waterBeyond(ctx);
  millsAndCemetery(ctx);
  countryMarks(ctx);
  farmsAndFields(ctx);
  woodsAndCliffs(ctx);
  highGround(ctx);
  return finishPlan(ctx);
}

/** What a plan keeps of its people: the people, density and counts, for the window and later steps to read. */
export const censusNote = (c) => ({ people: c.people, density: c.density, counts: { ...c.counts }, fields: c.fields });

/** A Quick Start city or metropolis (quick-city.mjs), as a plan like the others. */
export function cityQuick(choices, seed, options, census = null) {
  // (quarters: the ones it may have, all unless a list is given; outside: { citadel, oldWall, suburbs, cemetery, mills },
  // each true or false, else as the seed has it)
  const quarters = Array.isArray(options.quarters) ? QUARTERS.filter((q) => options.quarters.includes(q)) : null;
  const outside = Object.fromEntries(OUTSIDE.filter((k) => options.outside?.[k] === true || options.outside?.[k] === false).map((k) => [k, options.outside[k]]));
  const made = cityPlan({ ...choices, ...(quarters ? { quarters } : {}), ...outside }, seed, readDirections(options.directions), census);
  const name = String(options.name ?? "").trim() || placeName(rng(seed, "quick", "name"), choices.water);
  const winter = choices.season === "winter";
  const plan = {
    atlasScribe: PLAN_VERSION,
    id: `${slug(name)}-${seed}${census ? `-${census.people}` : ""}`,
    name,
    kind: "settlement",
    ...(census ? { census: censusNote(census) } : {}),
    size: { squares: [made.W, made.H], ftPerSquare: 25 },
    season: choices.season,
    sun: winter ? "low-south" : "high-south",
    seed,
    ground: winter ? "snow" : "grass",
    terrain: { ground: choices.ground, ...(made.hill ? { hill: made.hill } : {}) },
    features: [...made.features, { id: "name", type: "label", text: name, at: made.label.at, show: "gm", size: "huge" }],
    output: { pxPerSquare: made.px, dressing: true, scene: { name, weather: winter ? "snow" : null } }, // (dressed: frame, compass, scale, its name and key)
  };
  const has = (id) => made.features.some((f) => f.id === id || f.id?.startsWith?.(`${id}-`));
  // (the quarters made, inside the walls)
  const madeQuarters = QUARTERS.filter((q) => made.features.some((f) => f.type === "district" && f.character === q && !f.id?.startsWith?.("suburb")));
  const kept = { ...choices, quarters: madeQuarters, outside: { citadel: has("citadel"), oldWall: made.walls >= 2, suburbs: has("suburb"), cemetery: has("cemetery"), mills: has("watermill") || has("windmill") }, seed, name };
  kept.shape = made.shape;
  kept.walls = made.walls; kept.rings = made.rings;
  if (made.river) kept.river = made.river;
  else delete kept.river;
  const missed = made.missedLandmarks ?? [];
  const notes = [...(made.stepNotes ?? []), ...(missed.length ? missedNotes(missed) : []), ...(made.campMissed ? [`No room was found beside a road just past the wall for ${CAMP_LABELS[choices.camp].toLowerCase()}, so there's none.`] : [])];
  // (more people than a map draws building by building: drawn at block level, 50 or 100 feet a square)
  // (by the ground its people cover, as its size is: an open city's people spread over more, crowded over less)
  const ground = census ? census.people / (DENSITY[census.density] ?? 1) : 0;
  if (ground > BUILDING_MOST) {
    const ft = blockFeet(ground);
    notes.push(`A city of ${peopleText(census.people)} people is drawn at block level, ${ft} feet a square: its streets and blocks, with its landmarks, squares, walls, water and institutions in full. Make This Ward (a district's settings) draws a ward building by building.`);
    // (wealth and warmth read its blocks; a ruin reads buildings, which block level hasn't: said)
    if (plan.features.some((f) => f.type === "gradient" && f.class === "ruin")) notes.push("At block level a scorched ruin changes nothing on the map: it burns out buildings, and its blocks have none of their own.");
    return { plan: toBlockLevel(plan, ft), choices: kept, stepNotes: notes };
  }
  return { plan, choices: kept, ...(notes.length ? { stepNotes: notes } : {}) };
}

/** The notes for things asked for out in the country and not made (countryside.mjs landmarks()'s missed). */
export function missedNotes(missed) {
  const words = (k) => LANDMARK_LABELS[k].toLowerCase();
  const room = missed.filter((m) => !m.why).map((m) => words(m.kind));
  const out = room.length ? [`No room was found for ${room.length > 1 ? `${room.slice(0, -1).join(", ")} or ${room.at(-1)}` : room[0]} out in the country (another seed may have room).`] : [];
  for (const m of missed.filter((m) => m.why)) out.push(`${words(m.kind)[0].toUpperCase()}${words(m.kind).slice(1)} ${m.why}, so there's none.`);
  return out;
}

/** A path with points dropped where it runs straight: none more than tol off the line kept (Douglas-Peucker). */
export function thin(path, tol) {
  if (path.length < 3) return path;
  const keep = path.map((_, i) => i === 0 || i === path.length - 1);
  const off = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
  };
  const stack = [[0, path.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let far = -1, d = tol;
    for (let k = i + 1; k < j; k++) { const e = off(path[k], path[i], path[j]); if (e > d) { d = e; far = k; } }
    if (far >= 0) { keep[far] = true; stack.push([i, far], [far, j]); }
  }
  return path.filter((_, k) => keep[k]);
}

/** Every point where path a crosses path b. */
export function crossings(a, b) {
  const out = [];
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const hit = segCross(a[i - 1], a[i], b[j - 1], b[j]);
    if (hit) out.push(hit);
  }
  return out;
}

/** A path with a point at least every step squares. */
export function densify(path, step) {
  return path.flatMap((p, i) => {
    if (!i) return [p];
    const q = path[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / step));
    return Array.from({ length: n }, (_, k) => [q[0] + ((p[0] - q[0]) * (k + 1)) / n, q[1] + ((p[1] - q[1]) * (k + 1)) / n]);
  });
}

/** Where segment a-b crosses segment c-d, or null. */
function segCross(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = c[0] - a[0], qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + rx * t, a[1] + ry * t] : null;
}
