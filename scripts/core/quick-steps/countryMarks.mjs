// One step of making a plan from Quick Start's choices (quick.mjs, quickPlan): ctx holds what the steps share.
import { avenue, countryClear, landmarks } from "../countryside.mjs";
import { densify, distToPoly, inside, missedNotes } from "../quick.mjs";
import { rng } from "../rng.mjs";
import { CAMP_LABELS, placeCamp } from "../camps.mjs";

/**
 * Things worth a GM's notice out in the country (countryside.mjs): one to three by the seed, or those asked for, clear
 * of the place, its roads, water, mills and cemetery; and now and then a town's avenue of trees along a road in. The
 * farms, fields and woods laid after keep off them
 */
export function countryMarks(ctx) {
  const { H, W, choices, cluster, features, has, roadHalf, roads, seed } = ctx;
  const asRoads = roads.map((rd) => ({ path: rd.path, half: roadHalf(rd) }));
  const others = () => [...features, ...asRoads.map((rd) => ({ type: "road", path: rd.path, width: rd.half * 50 })), ...(ctx.millKeep ?? []).filter((k) => k.path).map((k) => ({ type: "road", path: k.path, width: k.half * 50 }))];
  const place = [...cluster, ...(ctx.green ? [ctx.green] : []), ...(ctx.cemetery ? [ctx.cemetery] : [])];
  const built = () => [...place, ...(ctx.millKeep ?? []).filter((k) => k.poly).map((k) => k.poly)];
  // (a camp, a fair or a pilgrims' field asked for, beside a road just past the place, before the rest out there)
  if (choices.camp && choices.camp !== "none") {
    const made = placeCamp({ kind: choices.camp, W, H, roads: asRoads, built: (p) => cluster.some((q) => inside(p, q)) || (!!ctx.green && inside(p, ctx.green)), clear: (p, m) => ctx.clearOf(p, m), r: rng(seed, "quick", "camp"), k: ctx.k ?? 1, season: choices.season });
    if (made) { features.push(...made.features); for (const poly of made.keep) ctx.millKeep.push({ poly }); }
    else (ctx.notes ??= []).push(`No room was found beside a road just past the place for ${CAMP_LABELS[choices.camp].toLowerCase()}, so there's none.`);
  }
  const want = Array.isArray(choices.landmarks) ? choices.landmarks : choices.landmarks === "none" ? [] : null;
  if (!want || want.length) {
    // (no windmill on a hill when it's to have none)
    const made = landmarks({ W, H, r: rng(seed, "quick", "landmarks"), features: others(), roads: asRoads, built: built(), place, terrain: ctx.terrain, want, skip: has?.windmill === false ? ["windmill-hill"] : [], surroundings: choices.surroundings });
    features.push(...made.features);
    for (const poly of made.keep) ctx.millKeep.push({ poly });
    if (made.missed.length) (ctx.notes ??= []).push(...missedNotes(made.missed));
  }
  // A town's avenue: trees in pairs along a road out, from just past its houses (a road runs through the town from edge
  // to edge, so each way out from where it leaves the houses), the way with the most room for one
  const ar = rng(seed, "quick", "avenue");
  if (choices.size === "town" && choices.surroundings !== "woodland" && ar.chance(0.5)) {
    const outside = (p) => !cluster.some((q) => inside(p, q) || distToPoly(p, q) < 2);
    const clear = countryClear({ features: others(), built: built(), W, H });
    const ways = [];
    for (const rd of roads) {
      const pts = densify(rd.path, 0.5);
      for (let j = 1; j < pts.length; j++) {
        if (!outside(pts[j - 1]) && outside(pts[j])) ways.push({ rd, pts: pts.slice(j) });
        if (outside(pts[j - 1]) && !outside(pts[j])) ways.push({ rd, pts: pts.slice(0, j).reverse() });
      }
    }
    const tries = ways.map((w, k) => avenue({ path: w.pts, half: roadHalf(w.rd), from: 1, len: ar.fork("len", k).range(8, 14), clear, r: ar.fork(k), id: "avenue" }));
    const trees = tries.reduce((x, y) => (y.length > x.length ? y : x), []);
    if (trees.length >= 6) {
      features.push(...trees);
      for (const t of trees) ctx.millKeep.push({ path: [t.at, t.at], half: 0.8 });
    }
  }
}
