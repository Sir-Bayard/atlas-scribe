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
import { edgeSpan } from "../terrain.mjs";
import { distanceToPath, pointInPolygon } from "../../geom.mjs";
import { marginFor } from "../../dressing.mjs";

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
    // (its ways down: each laid on the cliff it's cut into, scatter and trees cleared from in front of it)
    items.push(...waysDown(plan, items, notes));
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
  // (and its worn paths, from doors and fires to the road)
  if (battle && !items.some((i) => i.kind === "rock")) items.push(...wornPaths(items, W, H));
  // (a battle map in another state: ruined, burned, flooded, market day or quiet; what stands on its ground changed,
  // the ground, its worn paths, the footprints and the trees kept, so it lines up with the map intact; its lights put
  // out, not taken away)
  const state = battle ? applyState(items, { plan, W, H, notes }) : "intact";
  // (a dungeon of levels: each level walked on its own, its notes saying which level they're about)
  const levels = battle ? [...new Set(items.filter((i) => i.sublevel && i.kind === "rock").map((i) => i.floor))].sort((a, b) => b - a) : [];
  const play = battle ? playOf(levels.length ? items.filter((i) => !(i.floor < 0)) : items, [W, H], plan) : null;
  const onLevel = (f, m) => `On Level ${1 - f}, ${m[0].toLowerCase()}${m.slice(1)}`;
  if (play) notes.push(...(levels.length ? play.notes.map((n) => ({ ...n, message: onLevel(0, n.message) })) : play.notes));
  // (where a Large creature can't go, kept for the GM key rather than said on every map)
  const routes = play ? (levels.length ? play.routes.map((m) => onLevel(0, m)) : [...play.routes]) : [];
  for (const f of levels) {
    const lp = playOf(items.filter((i) => i.floor === f || i.kind === "ground").map((i) => (i.floor === f ? { ...i, floor: 0 } : i)), [W, H], plan);
    notes.push(...lp.notes.map((n) => ({ ...n, message: onLevel(f, n.message) })));
    routes.push(...lp.routes.map((m) => onLevel(f, m)));
  }
  // (a map under the ground all over, a dungeon, cave or mine, its rock spanning nine tenths of it or more: the same in
  // every season, no snow on its rubble)
  const coveredBy = (r) => Math.abs(r.reduce((t, p, k) => { const q = r[(k + 1) % r.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2 >= 0.9 * W * H;
  const underground = battle && items.some((i) => i.kind === "rock" && !i.sublevel && !(i.floor < 0) && Array.isArray(i.ring) && i.ring.length > 2 && coveredBy(i.ring));
  const layout = {
    atlasScribe: LAYOUT_VERSION,
    plan: plan.id ?? null,
    kind: plan.kind,
    ...(routes.length ? { routes } : {}),
    seed: plan.seed, // (for a style's own noise, which must be the same in every tile)
    size: { squares: [W, H], ftPerSquare: sq },
    season: underground ? "summer" : seasonOf(plan),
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
  // (a dressed settlement map whose every corner is built over: its dressing in a margin of whole squares below it)
  const margin = marginFor(layout);
  if (margin) layout.margin = { squares: margin };
  progress(1, "Done");
  return layout;
}

/** How far a way down's knoll of rock reaches behind its opening when no cliff is by it, in squares; how near a cliff's
 * edge a cave's mouth or an adit is laid on it. */
const KNOLL = 1.4, SNAP = 2;

/**
 * A battle map's ways down (entrance features) as items: { kind: "entrance", id, from, class, name, at, rot,
 * width, depth, length, knoll }. A cave's mouth or an adit within SNAP of a cliff's edge is laid on it, facing its low
 * ground (an edge runs with its high side on its left), depth the face's reach; else in a knoll of rock behind it.
 * A stair's at is its middle, length 3 along the way it faces. Trees, scatter and props on it or in front of it go.
 */
function waysDown(plan, items, notes) {
  const out = [];
  for (const f of plan.features.filter((x) => x.type === "entrance" && isPoint(x.at))) {
    const cls = ["cave", "adit", "stair"].includes(f.class) ? f.class : "cave", width = Number.isFinite(f.width) ? f.width : cls === "cave" ? 3 : 2;
    let at = [...f.at], rot = Number.isFinite(f.rot) ? f.rot : 0, depth = 0, knoll = false;
    if (cls !== "stair") {
      // (the nearest cliff's edge, and its run there)
      let best = null;
      for (const e of items.filter((i) => i.kind === "edge" && i.style === "cliff" && Array.isArray(i.path))) {
        for (let k = 1; k < e.path.length; k++) {
          const a = e.path[k - 1], b = e.path[k], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / l2)), q = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(q[0] - at[0], q[1] - at[1]);
          if (d <= SNAP && (!best || d < best.d)) best = { d, q, e, n: [-dy / Math.sqrt(l2), dx / Math.sqrt(l2)] };
        }
      }
      if (best) {
        at = best.q.map((v) => Math.round(v * 1000) / 1000);
        rot = Math.round(((((Math.atan2(-best.n[0], best.n[1]) * 180) / Math.PI) % 360) + 360) % 360 * 100) / 100;
        depth = edgeSpan(best.e);
      } else { depth = 0; knoll = true; }
    }
    const it = { kind: "entrance", id: f.id, from: f.id, class: cls, name: f.name || { cave: "Cave Mouth", adit: "Mine Adit", stair: "Stair Down" }[cls], at, rot, width, depth, ...(cls === "stair" ? { length: 3 } : {}), ...(knoll ? { knoll: true } : {}) };
    out.push(it);
    // (what stands on it or in front of it cleared: the ground a token steps onto, the opening, a knoll's rock)
    const a = (rot * Math.PI) / 180, d = [-Math.sin(a), Math.cos(a)], n = [-d[1], d[0]];
    const back = cls === "stair" ? 1.7 : knoll ? KNOLL + 0.6 : 0.2, front = cls === "stair" ? 1.7 : depth + 2.2, half = width / 2 + (knoll ? 1.2 : 0.6);
    const foot = [[-back, -half], [front, -half], [front, half], [-back, half]].map(([u, v]) => [at[0] + d[0] * u + n[0] * v, at[1] + d[1] * u + n[1] * v]);
    const near = (p, r = 0) => pointInPolygon(p, foot) || distanceToPath(p, [...foot, foot[0]]) < r;
    for (let k = items.length - 1; k >= 0; k--) {
      const i = items[k];
      const p = i.kind === "tree" ? [i.x, i.y] : i.kind === "prop" ? [i.x, i.y] : null;
      if (!p || !p.every(Number.isFinite)) continue;
      // (a log by its length, a tree by its crown)
      if (near(p, i.kind === "tree" ? 0.6 : i.class === "log" ? 1.6 : 0.3)) items.splice(k, 1);
    }
    // (Quick Start's own way down: its brief says so already)
    if (knoll && cls !== "stair" && !(plan.brief && f.id === "way-down")) notes.push({ level: "info", id: f.id, message: `${it.name} has no cliff by it, so it's cut into a knoll of rock.` });
  }
  return out;
}
