// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { countryside, distToRing, inside, pt } from "../quick-city.mjs";
import { offset, area } from "../lots/poly.mjs";
import { placeCamp } from "../camps.mjs";
import { gradientPoints } from "./gradientPoints.mjs";
import { rng } from "../rng.mjs";

/** A road's width in feet by its class (as quick.mjs has them; not imported from there, which imports this file's caller). */
const ROAD_FT = { highway: 30, street: 20, lane: 15 };

/**
 * Outside the walls: suburbs along the roads beyond some gates, then farms, fields and woods (the country)
 */
export function outsideTheWalls(ctx) {
  const { C, H, R, S, W, choices, citadel, crossingsOut, districts, docks, features, inWater, ringPoly, roads, seed, shape, wall, wet } = ctx;
  // (a city scaled by its people has at least its cemeteries by them: census.mjs)
  const counted = ctx.census && Math.abs(ctx.census.scale - 1) > 1e-9 ? ctx.census.counts : null;
  const report = {};
  // (a camp, a fair or a pilgrims' field asked for, beside a road just past the wall, before the country's laid)
  let camp = null;
  if (choices.camp && choices.camp !== "none") {
    const keep = offset([ctx.wallPoly], 3.2).reduce((a, b) => (!a || area(b) > area(a) ? b : a), ctx.wallPoly);
    const ways = roads.filter((rd) => rd.angle !== undefined).map((rd) => ({ path: rd.path, half: (ROAD_FT[rd.class] ?? 20) / 25 / 2 }));
    const clear = (p, m) => p[0] > 2 && p[1] > 2 && p[0] < W - 2 && p[1] < H - 2 && !inWater(p) && wet.every((w) => !inside(p, w) && distToRing(p, w) > m) && districts.every((d) => !inside(p, d.shape));
    camp = placeCamp({ kind: choices.camp, W, H, roads: ways, built: (p) => inside(p, keep), clear, r: rng(seed, "quick", "camp"), k: ctx.census ? ctx.census.scale : 1, season: choices.season, big: true });
    if (camp) wet.push(...camp.keep);
  }
  const outside = countryside({ choices, counted, C, R, W, H, wallPoly: ctx.wallPoly, wall, roads: roads.filter((rd) => rd.angle !== undefined), wet, inWater, rivers: ctx.rivers, sea: ctx.sea, lake: ctx.lake, terrain: ctx.terrain, cliff: ctx.cliff ?? null, laid: [...(camp ? camp.keep : []), ...(ctx.works ?? []).filter((f) => f.id === "shipyard").map((f) => f.shape)], r: rng(seed, "quick", "city-country"), report });

  // The name above the city
  const top = Math.min(...ctx.wallPoly.map((p) => p[1]));
  const label = { at: pt([Math.max(6, Math.min(W - 6, C[0])), Math.max(1.5, top - 3)]) };

  return {
    W, H, px: S.px, center: C, site: ctx.site ?? C, hill: ctx.hill ?? null, oldPoly: ctx.oldPoly ?? null, rings: ctx.rings, walls: ctx.walls, wallPoly: ctx.wallPoly, ringPoly, river: ctx.form, shape: ctx.cliff || shape !== "cliff" ? shape : "open",
    features: [
      ...(ctx.cliff ? [ctx.cliff] : []),
      ...roads.map(({ angle, ...rd }) => rd),
      ...features.filter((f) => f.type === "water"),
      ...crossingsOut,
      ...docks,
      ...(ctx.works ?? []).filter((f) => f.type === "dock"),
      ...features.filter((f) => f.type === "square"),
      wall,
      ...ctx.innerWalls,
      ...(citadel ? citadel.features : []),
      ...districts,
      ...(ctx.greens ?? []),
      ...(ctx.compounds ?? []).flatMap((c) => c.features),
      ...(ctx.precinct ? ctx.precinct.features : []),
      ...gradientPoints({ seed, city: true, choices, districts: districts.filter((d) => !/^suburb/.test(d.id)), C, R, precinct: ctx.precinct?.at ?? null, precinctKind: ctx.precinct?.kind ?? null, baths: (() => { const b = (ctx.compounds ?? []).flatMap((c) => c.features).find((f) => f.use === "bathhouse"); return b ? [(b.shape.rect[0] + b.shape.rect[2]) / 2, (b.shape.rect[1] + b.shape.rect[3]) / 2] : null; })() }),
      ...(ctx.works ?? []).filter((f) => f.type !== "dock"),
      ...outside,
      ...(camp ? camp.features : []),
    ],
    campMissed: !!choices.camp && choices.camp !== "none" && !camp,
    stepNotes: ctx.notes ?? [],
    label,
    landmarks: report.landmarks?.made ?? [], missedLandmarks: report.landmarks?.missed ?? [],
  };
}
