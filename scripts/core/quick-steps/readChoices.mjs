// One step of making a plan from Quick Start's choices (quick.mjs, quickPlan): ctx holds what the steps share.
import { CENTERS, CITIES, PICK, QUICK, QUICK_ANY, QUICK_WALLS, SHORES, SIZES, cityQuick, placeName } from "../quick.mjs";
import { CITY_SHAPES, CITY_WATER, RIVER_FORMS, SHAPE_FORMS, SHAPE_WATER, shapeOf } from "../quick-city.mjs";
import { rng } from "../rng.mjs";
import { readDirections } from "../directions.mjs";
import { censusOf } from "../census.mjs";
import { GROUNDS } from "../terrain.mjs";
import { LANDMARKS } from "../countryside.mjs";

/** The choices: each one asked for, else picked from the seed; a city or metropolis is handed to cityQuick here. */
export function readChoices(ctx) {
  if (ctx.options.center === undefined && ctx.options.centre !== undefined) ctx.options = { ...ctx.options, center: ctx.options.centre }; // the name before 0.4.0, still read
  const seed = Number.isFinite(Number(ctx.options.seed)) && Number(ctx.options.seed) >= 1 ? Math.floor(Number(ctx.options.seed)) : 1; ctx.seed = seed;
  const pick = rng(seed, "quick", "choices");
  // (the way its roads, river and shore lie, when a region map gives them: Make This Town)
  ctx.dirs = readDirections(ctx.options.directions);
  const choices = {}; ctx.choices = choices;
  // (people, when given, set the size, as if it were asked for, and scale its ground by area: chunk 12's T1; so a size's
  // own people make that size's own map)
  const people = Number(ctx.options.people);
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
    return cityQuick(choices, seed, ctx.options, ctx.census);
  }
  // (a village or town by the sea or a lake has its shore; a river mouth is a city's, so one asked for there is a
  // river, as before)
  if (!PICK.water.includes(choices.water) && !SHORES.includes(choices.water)) choices.water = "river";
  if (wantsHamlet && choices.water !== "river" && choices.water !== "stream") choices.water = "river";
  delete choices.river; // (a city's)
  delete choices.shape;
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
