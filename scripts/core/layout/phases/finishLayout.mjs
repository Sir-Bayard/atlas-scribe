// One phase of laying out a plan (layout/index.mjs, layoutPlan): ctx holds what the phases share.
import { LAYOUT_VERSION } from "../index.mjs";
import { LIGHT_PROPS, lightsOf, mistOf } from "../lights.mjs";
import { characterOf } from "../../character.mjs";
import { groundPatches } from "../settlement.mjs";
import { rng } from "../../rng.mjs";
import { seasonOf } from "../../roles.mjs";
import { levelAt } from "../../height.mjs";
import { shapeToPolygon } from "../../geom.mjs";
import { playOf } from "../play.mjs";
import { trunkOf } from "../trunks.mjs";
import { wornPaths } from "../paths.mjs";
import { applyState } from "../states.mjs";

const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

/** The ground under everything, a battle map's lights and mist, and the layout put together. */
export function finishLayout(ctx) {
  const { H, W, battle, dfeats, dlist, items, labels, notes, plan, progress, sq } = ctx;
  progress(0.85, "Ground");
  items.unshift({ kind: "ground", id: "plan/ground", from: "plan", base: plan.ground, patches: groundPatches(rng(plan.seed, "ground"), W, H) },
    // (each district's outline, for a style that draws the built-up ground as one mass)
    ...dfeats.map((d) => ({ kind: "district", id: `${d.id}/outline`, from: d.id, profile: d.profile, character: characterOf(d), poly: dlist.find((x) => x.id === d.id).poly })));

  // A battle map's lights (its fires, candles, lanterns, torches and lamp posts) and the mist in its low places; a
  // plan's own fires and lamps become lights there. On a settlement map a campfire or brazier stays a small thing the
  // style draws (a camp's or a fair's), and torches, lamp posts and fire pits aren't drawn
  const lit = items.filter((i) => i.kind === "prop" && LIGHT_PROPS.includes(i.class) && (battle || (i.class !== "campfire" && i.class !== "brazier")));
  if (battle) {
    items.push(...lightsOf(items, plan.seed, { size: plan.size?.squares }));
    items.push(...mistOf(items, plan.seed, { fog: plan.output?.scene?.weather === "fog" }));
    // (the plan's own lights, each at the ground's height where it stands, and its own regions)
    for (const f of plan.features.filter((x) => x.type === "light" && isPoint(x.at))) {
      items.push({ kind: "light", id: f.id, from: f.id, class: "plan", at: [...f.at], elevation: levelAt(items, f.at), own: { bright: f.bright, dim: f.dim, color: f.color, alpha: f.alpha, animation: f.animation, dark: !!f.dark } });
    }
    for (const f of plan.features.filter((x) => (x.type === "trail" || x.type === "tether") && Array.isArray(x.path) && x.path.length >= 2 && x.path.every(isPoint))) {
      items.push({ kind: f.type, id: f.id, from: f.id, ...(f.type === "trail" ? { class: f.class } : {}), path: f.path.map((p) => [...p]) });
    }
    // (each story: the GM's pin and line, and the line in the map's notes)
    for (const f of plan.features.filter((x) => x.type === "story" && isPoint(x.at))) {
      items.push({ kind: "story", id: f.id, from: f.id, at: [...f.at], name: f.name ?? "", note: f.note ?? "" });
      if (f.note) notes.push({ level: "info", id: f.id, message: `${f.name ? `${f.name}: ` : "A story here: "}${f.note}` });
    }
    for (const f of plan.features.filter((x) => x.type === "region" && x.shape)) {
      const poly = shapeToPolygon(f.shape, f.rot ?? 0);
      if (poly.length >= 3) items.push({ kind: "zone", id: f.id, from: f.id, class: f.class, poly, name: f.name ?? null, note: f.note ?? "", ...(f.class === "hazard" && f.trap ? { trap: f.trap } : {}) });
    }
  } else if (lit.length) notes.push({ level: "info", id: lit[0].from ?? lit[0].id, message: `Torches, lamp posts and fire pits are drawn on battle maps only; ${lit.length === 1 ? "this one is" : `these ${lit.length} are`} left off.` });
  if (lit.length) for (let k = items.length - 1; k >= 0; k--) if (lit.includes(items[k])) items.splice(k, 1);

  // A battle map read as an encounter: where a walker and a Large creature can go, and its notes
  // (a battle map's trees each with a trunk: painted at the crown's foot, a wall on the scene)
  if (battle) for (const t of items) if (t.kind === "tree") t.trunk = trunkOf(t);
  // (and its worn paths, from doors and fires to the road: B6)
  if (battle && !items.some((i) => i.kind === "rock")) items.push(...wornPaths(items, W, H));
  // (a battle map in another state: ruined, burned, flooded, market day or quiet; what stands on its ground changed,
  // the ground, its worn paths, the footprints and the trees kept, so it lines up with the map intact; its lights put
  // out, not taken away)
  const state = battle ? applyState(items, { plan, W, H, notes }) : "intact";
  // (a dungeon of levels: each level walked on its own, its notes saying which level they're about)
  const levels = battle ? [...new Set(items.filter((i) => i.sublevel && i.kind === "rock").map((i) => i.floor))].sort((a, b) => b - a) : [];
  const play = battle ? playOf(levels.length ? items.filter((i) => !(i.floor < 0)) : items, [W, H], plan) : null;
  if (play) notes.push(...(levels.length ? play.notes.map((n) => ({ ...n, message: `On Level 1, ${n.message[0].toLowerCase()}${n.message.slice(1)}` })) : play.notes));
  for (const f of levels) {
    const lp = playOf(items.filter((i) => i.floor === f || i.kind === "ground").map((i) => (i.floor === f ? { ...i, floor: 0 } : i)), [W, H], plan);
    notes.push(...lp.notes.map((n) => ({ ...n, message: `On Level ${1 - f}, ${n.message[0].toLowerCase()}${n.message.slice(1)}` })));
  }
  const layout = {
    atlasScribe: LAYOUT_VERSION,
    plan: plan.id ?? null,
    kind: plan.kind,
    seed: plan.seed, // (for a style's own noise, which must be the same in every tile)
    size: { squares: [W, H], ftPerSquare: sq },
    season: seasonOf(plan),
    style: plan.style,
    title: typeof plan.name === "string" && plan.name.trim() ? plan.name.trim() : null,
    dressing: plan.output.dressing === true,
    sun: plan.sun,
    // (a battle map's time of day, when it isn't day: what the painter's daylight through windows waits for)
    ...(plan.output?.scene?.time && plan.output.scene.time !== "day" ? { time: plan.output.scene.time } : {}),
    // (and its weather, when the picture shows it: rain's wet ground, an overcast sky's soft light)
    ...(plan.kind === "battle" && ["rain", "overcast"].includes(plan.output?.scene?.weather) ? { weather: plan.output.scene.weather } : {}),
    ...(state !== "intact" ? { state } : {}),
    pxPerSquare: plan.output.pxPerSquare,
    // (a settlement's ground, for the styles to shade: render/ground.mjs)
    ...(ctx.terrain ? { ground: ctx.terrain.grid } : {}),
    items,
    labels,
    notes,
    ...(play ? { play: { open: play.open, share: play.share, areas: play.areas, large: play.large } } : {}),
  };
  progress(1, "Done");
  return layout;
}
