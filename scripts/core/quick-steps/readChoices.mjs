// One step of making a plan from Quick Start's choices (quick.mjs, quickPlan): ctx holds what the steps share.
import { CENTERS, CITIES, PICK, QUICK, QUICK_ANY, QUICK_WALLS, SHORES, SIZES, VILLAGE_FORMS, cityQuick, placeName } from "../quick.mjs";
import { CITY_SHAPES, CITY_WATER, RIVER_FORMS, SHAPE_FORMS, SHAPE_WATER, shapeOf } from "../quick-city.mjs";
import { rng } from "../rng.mjs";
import { readDirections } from "../directions.mjs";
import { censusOf, peopleNumber } from "../census.mjs";
import { GROUNDS } from "../terrain.mjs";
import { LANDMARKS } from "../countryside.mjs";
import { CAMPS } from "../camps.mjs";
import { INSTITUTIONS } from "../uses.mjs";
import { GRADIENTS } from "../city-steps/gradientPoints.mjs";
import { PRECINCTS } from "../city-steps/precinct.mjs";

/** The choices: each one asked for, else picked from the seed; a city or metropolis is handed to cityQuick here. */
export function readChoices(ctx) {
  if (ctx.options.center === undefined && ctx.options.centre !== undefined) ctx.options = { ...ctx.options, center: ctx.options.centre }; // the name before 0.4.0, still read
  const seed = Number.isFinite(Number(ctx.options.seed)) && Number(ctx.options.seed) >= 1 ? Math.floor(Number(ctx.options.seed)) : 1; ctx.seed = seed;
  const pick = rng(seed, "quick", "choices");
  // (the way its roads, river and shore lie, when a region map gives them: Make This Town)
  ctx.dirs = readDirections(ctx.options.directions);
  const choices = {}; ctx.choices = choices;
  // (people, when given, set the size, as if it were asked for, and scale its ground by area; so a size's
  // own people make that size's own map)
  const people = peopleNumber(ctx.options.people);
  if (Number.isFinite(people) && people > 0) { ctx.census = censusOf(people, ctx.options.density, { least: ctx.options.sizeFloor }); ctx.options = { ...ctx.options, size: ctx.census.size }; }
  for (const [k, list] of Object.entries(QUICK)) if (!QUICK_ANY.includes(k)) choices[k] = list.includes(ctx.options[k]) ? ctx.options[k] : pick.pick(PICK[k] ?? list);
  if (ctx.census) {
    choices.people = ctx.census.people; choices.density = ctx.census.density;
    // (a town of a walled town's people is walled, unless asked not to be)
    if (ctx.census.counts.walls && ctx.census.size === "town" && ctx.options.has?.walled === undefined) ctx.options = { ...ctx.options, has: { ...(ctx.options.has ?? {}), walled: true } };
  }
  if (RIVER_FORMS.includes(ctx.options.river)) choices.river = ctx.options.river;
  // (its ground: gentle unless asked, terrain.mjs)
  choices.ground = GROUNDS.includes(ctx.options.ground) ? ctx.options.ground : "gentle";
  // (things worth a GM's notice out in the country: "none", those of countryside.mjs's LANDMARKS listed, else one to
  // three by the seed)
  // (a list written out, "quarry,gallows", read as a list)
  const marks = typeof ctx.options.landmarks === "string" && ctx.options.landmarks !== "none" ? ctx.options.landmarks.split(",").map((k) => k.trim()) : ctx.options.landmarks;
  if (marks === "none" || marks === false || (Array.isArray(marks) && !marks.length)) choices.landmarks = "none";
  else if (Array.isArray(marks) && LANDMARKS.some((k) => marks.includes(k))) choices.landmarks = LANDMARKS.filter((k) => marks.includes(k));
  const wantsHamlet = Array.isArray(choices.landmarks) && choices.landmarks.includes("hamlet") && !QUICK.water.includes(ctx.options.water);
  // (a gradient asked for: warmth or a scorched ruin; a city's wealth is its own)
  choices.gradient = GRADIENTS.includes(ctx.options.gradient) ? ctx.options.gradient : "none";
  // (temporary ground outside a gate: only when asked)
  choices.camp = CAMPS.includes(ctx.options.camp) ? ctx.options.camp : "none";
  // (a center the size can't have: a well or a landmark's square becomes a square)
  if (!CENTERS[choices.size].includes(choices.center)) choices.center = "square";
  // A city's water left out is any a city can have, a stream is a river there; its land the one asked for when it
  // goes with the water, else one that does
  if (CITIES.includes(choices.size)) {
    const asked = shapeOf(ctx.options.shape); // (an older name read as its new one)
    // (a river form asked for means a river)
    // (and a hamlet across the river asked for, a river, when the water's left to the seed)
    if (!QUICK.water.includes(ctx.options.water)) choices.water = RIVER_FORMS.includes(ctx.options.river) || wantsHamlet ? "river" : rng(seed, "quick", "city-water").pick(asked ? SHAPE_WATER[asked] : CITY_WATER);
    else if (choices.water === "stream") choices.water = "river";
    // (and with the river's form, when one is asked for)
    const fits = CITY_SHAPES.filter((k) => SHAPE_WATER[k].includes(choices.water) && !(["river", "estuary"].includes(choices.water) && RIVER_FORMS.includes(ctx.options.river) && SHAPE_FORMS[k] && !SHAPE_FORMS[k].includes(ctx.options.river)));
    choices.shape = asked && fits.includes(asked) ? asked : rng(seed, "quick", "city-shape-pick").pick(fits);
    // (its walls, when asked for: else by its rings, rings.mjs)
    if (QUICK_WALLS.includes(Number(ctx.options.walls))) choices.walls = Number(ctx.options.walls);
    // (its precinct, when asked: a palace, a sanctuary or none; else by its size and seed, city-steps/precinct.mjs)
    if (PRECINCTS.includes(ctx.options.precinct)) choices.precinct = ctx.options.precinct;
    // (its institutions: none, all, a list asked for, else by its size and people, city-steps/institutions.mjs)
    const inst = ctx.options.institutions === "all" ? [...INSTITUTIONS] : typeof ctx.options.institutions === "string" && ctx.options.institutions !== "none" ? ctx.options.institutions.split(",").map((k) => k.trim()) : ctx.options.institutions;
    if (inst === "none" || (Array.isArray(inst) && !inst.length)) choices.institutions = "none";
    else if (Array.isArray(inst) && inst.some((k) => INSTITUTIONS.includes(k))) choices.institutions = INSTITUTIONS.filter((k) => inst.includes(k));
    return cityQuick(choices, seed, ctx.options, ctx.census);
  }
  // (a village or town by the sea or a lake has its shore; a river mouth is a city's, so one asked for there is a
  // river, as before)
  if (!PICK.water.includes(choices.water) && !SHORES.includes(choices.water)) choices.water = "river";
  if (wantsHamlet && choices.water !== "river" && choices.water !== "stream") choices.water = "river";
  delete choices.river; // (a city's)
  delete choices.shape;
  villageForm(ctx);
  // (a size scaled by its people: its map and districts by the side's scale, its square a little, its farms by count)
  // (a hamlet of a few people no smaller than about half its ground: its handful of houses and its fields need room)
  const k = ctx.census ? Math.max(0.7, Math.min(2.4, ctx.census.scale)) : 1; ctx.k = k;
  const base = SIZES[choices.size];
  const S = Math.abs(k - 1) < 1e-9 ? base : { ...base, squares: base.squares.map((v) => Math.round(v * k)), square: base.square * Math.sqrt(k), green: base.green.map((v) => v * k), farms: ctx.census?.counts.farms ? base.farms.map((v) => Math.max(v, ctx.census.counts.farms + (v - base.farms[0]))) : base.farms, woods: base.woods.map((v) => Math.max(1, Math.round(v * k))) }; ctx.S = S;
  const [W, H] = S.squares; ctx.H = H; ctx.W = W;
  const r = rng(seed, "quick", "layout"); ctx.r = r;
  const name = String(ctx.options.name ?? "").trim() || placeName(rng(seed, "quick", "name"), choices.water); ctx.name = name;
  const winter = choices.season === "winter"; ctx.winter = winter;
  const features = []; ctx.features = features;
}

/**
 * A village's form: the one asked for, else one its seed picks (from a stream of its own), weighed by its water and by
 * the roads and center asked for: along its street most by a shore, at a crossroads least, never a green when another
 * center is asked for. Its roads and center, when left to the seed, then follow it: a street village's road runs
 * through (or now and then forks) with a well, a square or nothing where it meets, a green village's middle is its
 * green, a crossroads village has a crossroads with a square or a well, and a church-and-manor village has its temple.
 */
function villageForm(ctx) {
  const { choices, options } = ctx;
  delete choices.form;
  if (choices.size !== "village") return;
  const fr = rng(ctx.seed, "quick", "village-form");
  const roadsAsked = QUICK.roads.includes(options.roads), centerAsked = QUICK.center.includes(options.center);
  let form = VILLAGE_FORMS.includes(options.form) ? options.form : null;
  if (!form) {
    const shore = choices.water === "coast" || choices.water === "lake", wet = choices.water === "river" || choices.water === "stream";
    const w = shore ? { street: 5, green: 2, crossroads: 1, manor: 2 } : wet ? { street: 3.5, green: 3, crossroads: 1.5, manor: 2 } : { street: 2.5, green: 3, crossroads: 3, manor: 1.5 };
    if (roadsAsked && options.roads !== "crossroads") w.crossroads = 0;
    if (roadsAsked && options.roads === "crossroads") w.crossroads *= 2;
    if (centerAsked && choices.center === "green") w.green *= 3;
    else if (centerAsked) w.green = 0;
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    let roll = fr.next() * total;
    form = VILLAGE_FORMS.find((k) => (roll -= w[k]) < 0) ?? "street";
  }
  choices.form = form;
  // (a form asked for beside a center or roads that go against it: those asked for stand, and a note says so)
  if (VILLAGE_FORMS.includes(options.form)) {
    if (form === "green" && centerAsked && choices.center !== "green") (ctx.notes ??= []).push(`A green village's middle is its green, and Center asks for ${choices.center === "none" ? "neither a square nor a green" : `a ${choices.center}`}, so it has no green.`);
    if (form === "crossroads" && roadsAsked && options.roads !== "crossroads") (ctx.notes ??= []).push(`A crossroads village stands where two roads cross, and Roads asks for ${options.roads === "fork" ? "a fork" : "a road through"}, so it clusters where its roads meet.`);
  }
  const pick = fr.fork("follow");
  if (form === "street") {
    if (!roadsAsked) choices.roads = pick.chance(0.25) ? "fork" : "through";
    if (!centerAsked) choices.center = pick.pick(["none", "well", "well", "square"]);
  } else if (form === "green") {
    if (!centerAsked) choices.center = "green";
  } else if (form === "crossroads") {
    if (!roadsAsked) choices.roads = "crossroads";
    if (!centerAsked) choices.center = pick.chance(0.6) ? "square" : "well";
  } else if (form === "manor" && options.has?.temple === undefined) ctx.options = { ...options, has: { ...(options.has ?? {}), temple: true } };
}
