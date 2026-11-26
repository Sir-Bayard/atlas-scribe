// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { countryside, pt } from "../quick-city.mjs";
import { rng } from "../rng.mjs";

/**
 * Outside the walls: suburbs along the roads beyond some gates, then farms, fields and woods (the country)
 */
export function outsideTheWalls(ctx) {
  const { C, H, R, S, W, choices, citadel, crossingsOut, districts, docks, features, inWater, ringPoly, roads, seed, shape, wall, wet } = ctx;
  // (a city scaled by its people has at least its cemeteries by them: census.mjs)
  const counted = ctx.census && Math.abs(ctx.census.scale - 1) > 1e-9 ? ctx.census.counts : null;
  const report = {};
  const outside = countryside({ choices, counted, C, R, W, H, wallPoly: ctx.wallPoly, wall, roads: roads.filter((rd) => rd.angle !== undefined), wet, inWater, rivers: ctx.rivers, sea: ctx.sea, lake: ctx.lake, terrain: ctx.terrain, cliff: ctx.cliff ?? null, r: rng(seed, "quick", "city-country"), report });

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
      ...features.filter((f) => f.type === "square"),
      wall,
      ...ctx.innerWalls,
      ...(citadel ? citadel.features : []),
      ...districts,
      ...(ctx.greens ?? []),
      ...outside,
    ],
    label,
    landmarks: report.landmarks?.made ?? [], missedLandmarks: report.landmarks?.missed ?? [],
  };
}
