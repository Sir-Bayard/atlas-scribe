// One step of making a plan from Quick Start's choices (quick.mjs, quickPlan): ctx holds what the steps share.
import { PLAN_VERSION } from "../plan.mjs";
import { distToPath, pt, slug, censusNote } from "../quick.mjs";
import { placeGreen } from "../city-steps/cityGreens.mjs";
import { pointInPolygon } from "../geom.mjs";
import { area } from "../lots/poly.mjs";
import { rng } from "../rng.mjs";
import { gradientPoints } from "../city-steps/gradientPoints.mjs";

/**
 * The name, above the districts and off the cross road
 */
export function finishPlan(ctx) {
  const { C, H, V, W, at, choices, cluster, districts, features, has, name, notables, paved, roadHalf, roads, seed, winter } = ctx;
  const top = Math.max(...cluster.flat().map((p) => -((p[0] - C[0]) * V[0] + (p[1] - C[1]) * V[1])));
  const spot = (u) => { const q = at(u, -(top + 1.3)); return [Math.max(3, Math.min(W - 3, q[0])), Math.max(1.5, Math.min(H - 1.5, q[1]))]; };
  const tries = [0, 6, -6, 10, -10, 14, -14, 18, -18].map(spot);
  const labelAt = tries.find((q) => roads.every((rd) => distToPath(q, rd.path) > roadHalf(rd) + 1.2) && !(ctx.water && distToPath(q, ctx.water.path) < ctx.water.width / 25 / 2 + 1) && !(ctx.shore && ctx.inShore(q, 1))) ?? tries.find((q) => !(ctx.shore && ctx.inShore(q, 1))) ?? tries[1];

  // A town with no green at its middle now and then keeps one in a district away from it (from a stream of its own)
  if (choices.size === "town" && choices.center !== "green") {
    const gr = rng(seed, "quick", "town-green");
    const away = districts.filter((d) => d.poly.length >= 3 && !pointInPolygon(C, d.poly)).sort((a, b) => area(b.poly) - area(a.poly));
    if (gr.next() < 0.4 && away.length) {
      // (in the biggest district away from it that has room: a grown town's may be narrow)
      const len = gr.range(6, 8), dep = gr.range(4, 5.5), inWater = (q) => (!!ctx.water && distToPath(q, ctx.water.path) < ctx.water.width / 25 / 2 + 1) || (!!ctx.shore && ctx.inShore(q, 1));
      let at = null;
      for (const [k, d] of away.entries()) for (let t = 0; t < 4 && !at; t++) at = placeGreen({ poly: d.poly, len, dep, roads, inWater, r: gr.fork(k || t ? `place-${k}-${t}` : "place"), clear: 2 });
      if (at) features.push({ id: "town-green", type: "area", class: "park", style: "green", name: "The Green", ...at });
    }
  }

  // Roads first, then the rest, so the plan reads from the outside in
  const plan = {
    atlasScribe: PLAN_VERSION,
    id: `${slug(name)}-${seed}${ctx.census ? `-${ctx.census.people}` : ""}`, // the seed too, so two Quick Starts that drew the same name don't share a file or a scene (and the people, when given)
    name,
    kind: "settlement",
    ...(ctx.census ? { census: censusNote(ctx.census) } : {}),
    size: { squares: [W, H], ftPerSquare: 25 },
    season: choices.season,
    sun: winter ? "low-south" : "high-south",
    seed,
    ground: winter ? "snow" : "grass",
    terrain: { ground: choices.ground },
    features: [
      // (a paved place's main and cross roads are cobbled)
      ...roads.map((rd) => ({ id: rd.id, type: "road", class: rd.class, ...(paved && rd.class !== "lane" ? { surface: "cobble" } : {}), path: rd.path.map(pt) })),
      ...features.filter((f) => f.type === "road"), // (a lane out to a hamlet across the river: countryside.mjs)
      ...features.filter((f) => f.type === "water" || f.type === "crossing" || f.type === "dock"),
      ...features.filter((f) => f.type === "square"),
      ...districts.map((d) => ({ id: d.id, type: "district", profile: d.profile, ...(Object.keys(notables).length ? { notables } : {}), shape: d.poly })),
      ...features.filter((f) => f.type === "district"), // (that hamlet)
      ...(ctx.walled ? [ctx.walled] : []),
      ...features.filter((f) => f.type === "area" || f.type === "wall"),
      ...features.filter((f) => f.type === "building" || f.type === "prop"),
      // (warmth or a scorched ruin asked for, among its districts)
      ...gradientPoints({ seed, city: false, choices, districts: districts.map((d) => ({ id: d.id, shape: d.poly })), C, R: Math.max(8, ...cluster.flat().map((p) => Math.hypot(p[0] - C[0], p[1] - C[1]))) }),
      { id: "name", type: "label", text: name, at: pt(labelAt), show: "gm", size: "huge" },
    ],
    // (a place scaled by its people: its pixels a square kept so its image stays near 8,000 px a side, never under 20)
    // (dressed, as a city's map is: frame, compass, scale, its name and a key to its notable buildings)
    output: { ...(ctx.k && Math.abs(ctx.k - 1) > 1e-9 ? { pxPerSquare: Math.max(20, Math.min(50, Math.floor(8000 / Math.max(W, H)))) } : {}), dressing: true, scene: { name, weather: winter ? "snow" : null } },
  };
  // (what it has, for the dialog: what was asked, else what a place of its size gets)
  const got = (id) => features.some((f) => f.id === id || f.id?.startsWith?.(`${id}-`));
  const hasOut = {
    temple: has.temple ?? choices.size !== "hamlet",
    inn: has.inn ?? choices.size !== "hamlet",
    smithy: has.smithy ?? (choices.size !== "hamlet" || null), // (a hamlet: now and then, null for the dialog)
    cemetery: got("cemetery"),
    watermill: got("watermill"),
    windmill: got("windmill"),
    walled: !!ctx.walled,
  };
  return { plan, choices: { ...choices, has: hasOut, seed, name }, ...(ctx.notes?.length ? { stepNotes: ctx.notes } : {}) };
}
