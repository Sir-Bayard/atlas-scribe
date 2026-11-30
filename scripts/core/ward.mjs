/**
 * Make This Ward: one ward of a city drawn at block level (blocks.mjs), drawn again house by house at 25 feet a square
 * as a town map of its own, with what lies around it. Its streets, roads, walls, water, squares and centerpiece are
 * the block-level map's own, where they stand, so the two agree; its districts are filled again with plots and houses
 * along those streets (the ward's own temples, inns and trades with them). Fields, farmsteads and the ground's slope
 * aren't carried: a suburb's ward map has open ground about it. From there the Battle Map tool goes on to a street.
 * Pure.
 */
import { zoomPlan } from "./zoom.mjs";
import { shapeToPolygon, bbox, pathTouchesPolygon, pointInPolygon } from "./geom.mjs";
import { area, intersect } from "./lots/poly.mjs";
import { hash128 } from "./rng.mjs";

/** How far past the ward's own outline the ward map reaches, in 25 ft squares. */
const AROUND = 12;
/** The most squares a side a ward map has (a big ward is cut to its middle). */
const MOST = 700;
/** A neighbor's piece with less ground than this on the ward map (square squares) and no road into it is left out. */
const CORNER_MOST = 12;

/**
 * The ward map of one district of a block-level plan: { plan, notes } or { error }. plan: the block-level plan;
 * layout: its layout (layoutPlan's); id: the district's id.
 */
export function wardPlan(plan, layout, id) {
  const d = (plan?.features ?? []).find((f) => f?.id === id && f.type === "district");
  if (!d) return { error: `There's no district "${id}" to draw.` };
  const ft = plan?.size?.ftPerSquare ?? 25;
  if (!(ft > 25) || !d.blocks) return { error: "Make This Ward is for a city drawn at block level; this district is already drawn house by house." };
  const out = (layout?.items ?? []).find((i) => i.kind === "district" && i.from === id);
  const poly = Array.isArray(out?.poly) && out.poly.length >= 3 ? out.poly : shapeToPolygon(d.shape);
  if (!poly || poly.length < 3) return { error: `"${id}" has no outline to draw.` };
  const E = ft / 25, m = AROUND / E, [W, H] = plan.size.squares;
  let [x0, y0, x1, y1] = bbox(poly);
  [x0, y0, x1, y1] = [Math.max(0, x0 - m), Math.max(0, y0 - m), Math.min(W, x1 + m), Math.min(H, y1 + m)];
  // (a ward too big for one map: its middle, MOST squares a side)
  const most = MOST / E;
  if (x1 - x0 > most) { const c = (x0 + x1) / 2; [x0, x1] = [c - most / 2, c + most / 2]; }
  if (y1 - y0 > most) { const c = (y0 + y1) / 2; [y0, y1] = [c - most / 2, c + most / 2]; }
  const name = `${plan.name ?? "City"}: ${d.name ?? wardName(d)}`;
  const zoomed = zoomPlan(plan, layout, [x0, y0, x1, y1], { zoom: 1, to: 25, name, id: `${plan.id ?? "city"}-ward-${String(id).replace(/[^A-Za-z0-9_-]+/g, "-")}` });
  const p = zoomed.plan;
  // A town map: its districts building their own plots and houses (the ward's notable buildings and trades too) along
  // the streets carried over; dressed, with its name
  p.kind = "settlement";
  p.style = plan.style === "ink" ? "ink" : "illustrated";
  p.seed = 1 + (hash128(JSON.stringify([plan.seed ?? 1, "ward", id]))[0] % 2147483646);
  // (a neighbor's piece caught in a corner, almost all of it past the map's edge and no way into it, left out: there's
  // nothing to build along there)
  {
    const [mw0, mh0] = p.size.squares, frame = [[0, 0], [mw0, 0], [mw0, mh0], [0, mh0]];
    const ways = p.features.filter((f) => f.type === "road" && Array.isArray(f.path));
    p.features = p.features.filter((f) => {
      if (f.type !== "district" || f.id === id || !Array.isArray(f.shape)) return true;
      const onMap = intersect([f.shape], [frame]).reduce((t, q) => t + area(q), 0);
      return onMap >= CORNER_MOST || ways.some((w) => pathTouchesPolygon(w.path, f.shape));
    });
  }
  // (the ward's own temple, inn and smithy; the neighbors' pieces around it only their trades, as they're cut short)
  for (const f of p.features) if (f.type === "district") Object.assign(f, { notable: f.id === id, uses: true });
  const [mw, mh] = p.size.squares;
  // (its name toward the top of the ward, clear of a centerpiece in its middle)
  const P = ([x, y]) => [(x - x0) * E, (y - y0) * E], ring = poly.map(P), ys = ring.map((q) => q[1]), top = Math.min(...ys), low = Math.max(...ys);
  const xMid = ring.reduce((a, q) => a + q[0], 0) / ring.length, at = [xMid, top + (low - top) * 0.18];
  const labelAt = pointInPolygon(at, ring) ? at : [xMid, (top + low) / 2];
  p.features.push({ id: "ward-name", type: "label", text: d.name ?? wardName(d), at: [Math.round(labelAt[0] * 10) / 10, Math.round(labelAt[1] * 10) / 10], show: "gm", size: "large", of: null });
  p.output = { pxPerSquare: Math.max(20, Math.min(50, Math.floor(8000 / Math.max(mw, mh)))), dressing: true, scene: { name, weather: plan.output?.scene?.weather ?? null } };
  p.source = { ...p.source, ward: id };
  return { plan: p, notes: zoomed.notes };
}

/** A ward's name for its map when it has none: its kind's. */
function wardName(d) {
  const kind = { market: "The Market Ward", temple: "The Temple Ward", nobles: "The Nobles' Ward", crafts: "The Crafts Ward", poor: "The Poor Ward", garrison: "The Garrison Ward", merchants: "The Merchants' Ward", docks: "The Docks Ward", homes: "A Ward" }[d.character ?? "homes"];
  return kind ?? "A Ward";
}
