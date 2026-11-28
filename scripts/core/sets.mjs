/**
 * Sets of maps along one road (M5, chunk 27B): two to six battle maps of a wilderness, a roadside building or a camp,
 * made in one go, the road running off each map's east edge where it runs onto the next map's west edge, every map
 * in the same season, time of day and weather. The first is the brief as given (its features, the road always); the
 * rest by the set's seed from the three sites (never two roadside buildings in a row), their features by the seed.
 * Each map after the first remembers the one before it (its plan's `source`, by the road's ends), so once both are
 * scenes they're linked edge to edge (foundry/links.mjs). Pure.
 */
import { briefPlan, normalizeBrief, BRIEF, BRIEF_LABELS, ENTRANCE_SITES } from "./brief.mjs";
import { rng } from "./rng.mjs";

/** How many maps a set has at least and at most; how likely a later map is each site; each feature. */
export const SET = { least: 2, most: 6, sites: [["wilderness", 0.5], ["roadside", 0.25], ["camp", 0.25]], features: { stream: 0.35, cliff: 0.25, rise: 0.25, hollow: 0.15, pond: 0.12 } };
/** The sites a set's maps can be. */
export const SET_SITES = ENTRANCE_SITES;

/** A road's height where it crosses x on a plan's road feature, or null. */
function roadY(plan, x) {
  const f = plan.features.find((q) => q.id === "road" && q.type === "road"), path = f?.path;
  if (!Array.isArray(path) || path.length < 2) return null;
  for (let k = 1; k < path.length; k++) {
    const [ax, ay] = path[k - 1], [bx, by] = path[k];
    if ((ax - x) * (bx - x) <= 0 && ax !== bx) return ay + ((by - ay) * (x - ax)) / (bx - ax);
  }
  return null;
}

/**
 * The set's briefs, before their roads are joined: the first as given with the road and without a sunken road (whose
 * cut can't meet the next map's road), the rest by the seed. Returns { briefs, notes }.
 */
export function setBriefs(input = {}, count = 3) {
  const b = normalizeBrief(input), n = Math.max(SET.least, Math.min(SET.most, Math.round(Number(count)) || SET.least));
  const r = rng(b.seed, "set"), notes = [];
  // (named by the ground and the seed, so two sets don't share a name, a folder or scene names)
  const name = b.name || `${BRIEF_LABELS.ground[b.ground]} Road ${b.seed}`;
  const shared = { size: b.size, season: b.season, time: b.time, weather: b.weather, ground: b.ground, trees: b.trees, litter: b.litter, rocks: b.rocks, brush: b.brush, story: b.story };
  const first = { ...input, features: [...new Set([...(b.features ?? []).filter((f) => f !== "sunken"), "road"])] };
  if (b.features.includes("sunken")) notes.push("A set's road runs on from map to map, so the first map's road isn't sunken.");
  const briefs = [first];
  let last = b.site;
  for (let k = 1; k < n; k++) {
    const s = r.fork("map", k);
    // (a site by the seed, never two roadside buildings in a row)
    let site = null;
    for (let t = 0; t < 8 && (!site || (site === "roadside" && last === "roadside")); t++) { let u = s.next(); site = SET.sites.find(([, w]) => (u -= w) < 0)?.[0] ?? "wilderness"; }
    if (site === "roadside" && last === "roadside") site = "wilderness";
    last = site;
    const features = ["road", ...Object.entries(SET.features).filter(([f, w]) => s.fork(f).chance(w)).map(([f]) => f)];
    briefs.push({
      site, ...shared, features, seed: 1 + ((b.seed * 7919 + k * 104729) % 999983),
      ...(site === "roadside" ? { building: { use: s.fork("use").pick(BRIEF.use) } } : {}),
      ...(site === "camp" ? { camp: { kind: s.fork("camp").pick(BRIEF.camp) } } : {}),
    });
  }
  briefs.forEach((q, k) => { q.name = `${name}, ${k + 1} of ${n}`; });
  return { briefs, notes, name };
}

/**
 * The set's plans, their roads joined: each map laid once to find where its road would meet its edges, then each
 * border between two maps set at the lower of the two, and every map laid again with its road bent to meet them, a
 * highway on every map when one is a roadside building's (but on a small map). Returns { plans, notes, name } or { error }.
 */
export function setPlans(input = {}, count = 3) {
  const b = normalizeBrief(input);
  if (!SET_SITES.includes(b.site)) return { error: `A set along a road is of wilderness, roadside and camp maps, so it can't start with ${/^[aeiou]/i.test(BRIEF_LABELS.site[b.site] ?? b.site) ? "an" : "a"} ${BRIEF_LABELS.site[b.site]?.toLowerCase() ?? b.site}.` };
  const { briefs, notes, name } = setBriefs(input, count);
  // (a highway when a map is a roadside building's, as its road would be, but on small maps a track: a highway leaves a
  // small map's camp no room above it)
  const cls = briefs.some((q) => (q.site ?? "wilderness") === "roadside") && normalizeBrief(briefs[0]).size !== "small" ? "highway" : "track";
  // (each map's own road first, unturned, to find where it would cross its west and east edges)
  const first = briefs.map((q) => briefPlan({ ...q, along: { ends: null, cls } }).plan);
  const W = first[0].size.squares[0], H = first[0].size.squares[1];
  // (the road kept a square and a half clear of the map's top and foot, past its own half width)
  const half = (cls === "highway" ? 25 : 15) / 10, clamp = (y) => Math.max(half + 1.5, Math.min(H - half - 1.5, y));
  const ends = first.map((p) => [roadY(p, 0) ?? H / 2, roadY(p, W) ?? H / 2]);
  // (each border at the lower of the two roads' own heights there: a roadside building, a camp and a cliff stand
  // above their road, so a road moved down only gives them more room, where one moved up could push them off the map)
  const borders = ends.slice(0, -1).map((e, k) => clamp(Math.max(e[1], ends[k + 1][0])));
  const plans = [];
  briefs.forEach((q, k) => {
    const made = briefPlan({ ...q, along: { ends: [k ? borders[k - 1] : clamp(ends[k][0]), k < briefs.length - 1 ? borders[k] : clamp(ends[k][1])], cls } });
    const plan = { ...made.plan, set: { name, index: k + 1, of: briefs.length } };
    if (k) plan.source = { plan: plans[k - 1].id, name: plans[k - 1].name, entrance: "road-e", back: "road-w" };
    notes.push(...made.notes.map((t) => `${plan.name}: ${t}`));
    plans.push(plan);
  });
  return { plans, notes, name };
}
