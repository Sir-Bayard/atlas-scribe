// One step of making a city's plan from Quick Start's choices (quick-city.mjs, cityPlan): ctx holds what the steps share.
import { INSTITUTIONS } from "../uses.mjs";
import { placeGreen } from "./cityGreens.mjs";
import { shapeToPolygon, polygonsOverlap } from "../geom.mjs";
import { distToPath, distToRing, inside, r1 } from "../quick-city.mjs";
import { rng } from "../rng.mjs";
import { anchorFor } from "../layout/anchors.mjs";

/**
 * Where each institution goes: the wards it suits, best first (by character), and the ring it likes (old: the oldest
 * ring, new: the outermost, any); its compound's size in feet (along its street, back from it) and how it's laid out.
 */
const SITING = {
  exchange: { wards: ["merchants", "market", "docks", "homes"], ring: "old", ft: [130, 110], form: "court", court: "paved" },
  archive: { wards: ["temple", "nobles", "market", "homes"], ring: "old", ft: [90, 70], form: "hall" },
  college: { wards: ["temple", "nobles", "homes"], ring: "any", ft: [150, 130], form: "court", court: "garden" },
  bathhouse: { wards: ["market", "homes", "merchants", "crafts"], ring: "any", ft: [130, 80], form: "hall", wings: true },
  hospital: { wards: ["temple", "homes", "poor"], ring: "new", ft: [150, 120], form: "court", court: "garden" },
  "great-inn": { wards: ["merchants", "market", "homes", "crafts"], ring: "new", ft: [120, 110], form: "court", court: "yard" },
  arsenal: { wards: ["garrison", "crafts", "homes"], ring: "new", ft: [160, 140], form: "court", court: "yard" },
  arena: { wards: ["poor", "homes", "crafts"], ring: "new", ft: [210, 170], form: "arena" },
  "mooring-mast": { wards: ["homes", "poor", "crafts", "merchants"], ring: "new", ft: [120, 120], form: "mast" },
};
/** The institutions Quick Start can lay as compounds (a guildhall is the census's own, in a ward's plots). */
export const COMPOUND_INSTITUTIONS = Object.keys(SITING);
const NAMES = { exchange: "The Exchange", archive: "The Archive", college: "The College", bathhouse: "The Baths", hospital: "The Hospital", "great-inn": "The Great Inn", arsenal: "The Arsenal", arena: "The Arena", "mooring-mast": "The Mooring Mast" };

/**
 * A city's institutions as compounds (Quick Start's Institutions): none, or by its size and people with any asked for
 * besides: a city a hospital, a bathhouse and a great inn, an arsenal with a garrison and an exchange with merchants or docks,
 * now and then a college; a metropolis, or a city of many people, an archive, a college and an arena too; a mooring
 * mast only when asked. Each in the ward that suits it best (its character, then its ring), no ward more than two,
 * laid out there by use (compound): ranges around a court behind a gatehouse, a hall behind a paved forecourt, an
 * oval of seating, a mast in its yard. Left out, with a note, where its wards have no room. From a stream of its own.
 */
export function institutions(ctx) {
  const { choices, districts } = ctx;
  const asked = choices.institutions;
  // (a precinct laid before them stays, and they keep clear of it)
  ctx.compounds = (ctx.compounds ?? []).filter((c) => c.use === "precinct");
  if (asked === "none" || !districts?.length) return;
  const r = rng(ctx.seed, "quick", "institutions");
  const people = ctx.census?.people ?? (choices.size === "metropolis" ? 21000 : 5700);
  const big = choices.size === "metropolis" || people >= 12000;
  const has = (ch) => districts.some((d) => d.character === ch);
  const usual = [
    "hospital", "bathhouse", "great-inn",
    ...(has("garrison") ? ["arsenal"] : []),
    ...(has("merchants") || has("docks") ? ["exchange"] : []),
    ...(big ? ["archive", "college", "arena"] : r.chance(0.4) ? ["college"] : []),
  ];
  // (those asked for besides those its size has)
  const extra = Array.isArray(asked) ? COMPOUND_INSTITUTIONS.filter((k) => asked.includes(k)) : [];
  const wanted = [...usual, ...extra.filter((k) => !usual.includes(k))];
  const rings = Math.max(1, ...districts.map((d) => d.ring ?? 1));
  const cw = ctx.citadel?.features?.find((f) => f.id === "citadel-wall"), citadel = cw ? cw.path[0] : null;
  const given = new Map(ctx.compounds.map((c) => [c.ward, 1])), missed = [];
  const blocked = () => [...(ctx.greens ?? []).map((g) => shapeToPolygon(g.shape, g.rot ?? 0)), ...ctx.compounds.map((c) => c.ring), ...(ctx.features ?? []).filter((f) => f.type === "square" && f.shape).map((f) => shapeToPolygon(f.shape))];
  // (the roads, a citadel's gate road and its wall, and the inner walls, each kept clear of)
  const ways = [...ctx.roads, ...(ctx.features ?? []).filter((f) => f.type === "road"), ...(ctx.citadel?.features ?? []).filter((f) => (f.type === "road" || f.type === "wall") && Array.isArray(f.path)), ...(ctx.innerWalls ?? []).filter((f) => Array.isArray(f.path))];
  const inWater = (q) => !!ctx.inWater?.(q);
  for (const use of wanted) {
    const s = SITING[use], rank = (d) => { const i = s.wards.indexOf(d.character ?? "homes"); return i < 0 ? s.wards.length + 1 : i; };
    const ringScore = (d) => (s.ring === "old" ? (d.ring ?? 1) - 1 : s.ring === "new" ? rings - (d.ring ?? 1) : 0);
    // (not a walled citadel's ward: its own barracks, stables and armory fill it)
    const open = districts.filter((d) => (given.get(d.id) ?? 0) < 2 && (d.character !== "garrison" || use === "arsenal") && !(citadel && inside(citadel, d.shape)));
    const order = open.map((d) => ({ d, v: rank(d) * 10 + ringScore(d) * 3 + r.next() })).sort((a, b) => a.v - b.v);
    const [len, dep] = s.ft.map((v) => v / 25);
    let made = null;
    for (const { d } of order.slice(0, 6)) {
      // (clear of where the layout will stand the ward's own landmark, its anchor, and a margin: worked out as it will be)
      const est = anchorFor({ district: d, poly: d.shape, roads: ways.filter((w) => w.type !== "wall").map((w) => ({ path: w.path, width: (w.width ?? 20) / 25 })), water: [], blocked: [], ftPerSquare: 25, seed: ctx.seed, margin: 0.75 });
      const keep = [...blocked(), ...(est ? [boxAt(est.at, est.w + 2, est.h + 2, est.rot)] : [])];
      for (let t = 0; t < 10 && !made; t++) {
        const at = placeGreen({ poly: d.shape, len, dep, roads: ways, inWater: (q) => inWater(q) || keep.some((k) => inside(q, k) || distToRing(q, k) < 0.8), r: r.fork(use, d.id, t), clear: 1.2 });
        if (!at) continue;
        const ring = shapeToPolygon(at.shape, at.rot ?? 0);
        if (keep.some((k) => polygonsOverlap(k, ring))) continue;
        made = { d, at, ring };
      }
      if (made) break;
    }
    if (!made) { if (extra.includes(use)) missed.push(use); continue; }
    given.set(made.d.id, (given.get(made.d.id) ?? 0) + 1);
    ctx.compounds.push({ use, ward: made.d.id, ring: made.ring, features: compound(use, s, made.at, ways, r.fork("lay", use)) });
  }
  // (a note only for one asked for: one its size would have, with no room, is just not there)
  if (missed.length) (ctx.notes ??= []).push(`No ward had room for ${list(missed.map((u) => SAID[u]))} asked for, so ${missed.length > 1 ? "they're" : "it's"} left out.`);
}
/** A w by h box about a point, turned rot degrees. */
const boxAt = ([x, y], w, h, rot) => { const c = Math.cos((rot * Math.PI) / 180), sn = Math.sin((rot * Math.PI) / 180); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + ((a * w) / 2) * c - ((b * h) / 2) * sn, y + ((a * w) / 2) * sn + ((b * h) / 2) * c]); };
const SAID = { exchange: "the exchange", archive: "the archive", college: "the college", bathhouse: "the bathhouse", hospital: "the hospital", "great-inn": "the great inn", arsenal: "the arsenal", arena: "the arena", "mooring-mast": "the mooring mast" };
const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);

/**
 * One compound's features in the plan, laid in its own frame (x along its street, y back from it): its main building
 * (the gatehouse, the hall, a stand of the arena, the mast) carries its use and name, its other ranges are plain;
 * its court or yard an area.
 */
function compound(use, s, at, ways, r) {
  const [x0, y0, x1, y1] = at.shape.rect, rot = at.rot ?? 0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, L = x1 - x0, D = y1 - y0;
  const a = (rot * Math.PI) / 180, U = [Math.cos(a), Math.sin(a)], N = [-U[1], U[0]];
  // (its street side: the long side nearer a road)
  const near = (p) => Math.min(...ways.map((w) => distToPath(p, w.path)));
  const flip = near([cx - N[0] * D / 2, cy - N[1] * D / 2]) <= near([cx + N[0] * D / 2, cy + N[1] * D / 2]) ? 1 : -1;
  const P = (x, y) => [cx + U[0] * x + N[0] * (y - D / 2) * flip, cy + U[1] * x + N[1] * (y - D / 2) * flip];
  const out = [];
  const bld = (key, x, y, w, h, extra = {}, turn = 0) => {
    const c = P(x, y);
    out.push({ id: `${use}-${key}`, type: "building", use: extra.use ?? "house", shape: { rect: [r1(c[0] - w / 2), r1(c[1] - h / 2), r1(c[0] + w / 2), r1(c[1] + h / 2)] }, ...(((rot + turn) % 360 + 360) % 360 ? { rot: Math.round((((rot + turn) % 360) + 360) % 360) } : {}), ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== "use")) });
  };
  const area = (key, poly, props) => out.push({ id: `${use}-${key}`, type: "area", shape: poly.map((p) => [r1(p[0]), r1(p[1])]), ...props });
  const box = (xa, xb, ya, yb) => [P(xa, ya), P(xb, ya), P(xb, yb), P(xa, yb)];
  const main = { use, name: NAMES[use], roof: "slate" };
  if (s.form === "court") {
    const t = (use === "exchange" ? 22 : 26) / 25, gw = 20 / 25, fl = (L - gw) / 2;
    // (each range a hair short of the next, so no two overlap once rounded to a tenth)
    bld("gate", 0, t * 0.65, gw - 0.2, t * 1.3, { ...main, roofStyle: "hip", height: 34 });
    for (const sd of [-1, 1]) bld(sd < 0 ? "front-1" : "front-2", sd * (gw / 2 + fl / 2), t / 2, fl - 0.2, t, { roof: "slate", roofStyle: "gable", height: 26 });
    bld("back", 0, D - t / 2, L, t, { roof: "slate", roofStyle: "gable", height: 26 });
    for (const sd of [-1, 1]) bld(sd < 0 ? "side-1" : "side-2", sd * (L / 2 - t / 2), D / 2, D - 2 * t - 0.4, t, { roof: "slate", roofStyle: "gable", height: 26 }, 90);
    const court = box(-L / 2 + t + 0.1, L / 2 - t - 0.1, t + 0.1, D - t - 0.1);
    if (s.court === "garden") area("court", court, { class: "park", style: "formal", name: `${NAMES[use].replace(/^The /, "")} Court`, beds: r.pick(["lawn", "kitchen", "parterre"]), edging: "hedge", planting: "none" });
    else area("court", court, { class: "yard", surface: s.court === "paved" ? "flagstone" : "trodden" });
  } else if (s.form === "hall") {
    const hl = L * (s.wings ? 0.6 : 0.85), hd = D * 0.62;
    bld("hall", 0, D - hd / 2, hl, hd, { ...main, roofStyle: s.wings ? "pyramid" : "hip", height: 38 });
    if (s.wings) for (const sd of [-1, 1]) bld(sd < 0 ? "wing-1" : "wing-2", sd * (hl / 2 + (L - hl) / 4 + 0.1), D - hd / 2, (L - hl) / 2 - 0.2, hd * 0.7, { roof: "slate", roofStyle: "hip", height: 24, chimney: false });
    area("forecourt", box(-L / 2 + 0.1, L / 2 - 0.1, 0.1, D - hd - 0.1), { class: "yard", surface: "flagstone" });
  } else if (s.form === "arena") {
    const n = 18, A = L / 2, B = D / 2, t = 30 / 25;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * 2 * Math.PI, a1 = ((k + 1) / n) * 2 * Math.PI, am = (a0 + a1) / 2;
      const pAt = (q) => [Math.cos(q) * (A - t / 2), B + Math.sin(q) * (B - t / 2)];
      // (each stand short of its neighbors by what their turn takes at the inside, the gaps the ways in)
      const p0 = pAt(a0), p1 = pAt(a1), m = pAt(am), len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) - 2 * t * Math.tan(Math.PI / n) - 0.2;
      const turn = (Math.atan2((p1[1] - p0[1]) * flip, p1[0] - p0[0]) * 180) / Math.PI;
      bld(k ? `stand-${k}` : "stand", m[0], m[1], len, t, k ? { roof: "slate", roofStyle: "flat", height: 30, chimney: false } : { ...main, roofStyle: "flat", height: 30, chimney: false }, turn);
    }
    area("floor", Array.from({ length: 24 }, (_, k) => { const q = (k / 24) * 2 * Math.PI; return P(Math.cos(q) * (A - t) * 0.97, B + Math.sin(q) * (B - t) * 0.97); }), { class: "yard", surface: "trodden" });
  } else if (s.form === "mast") {
    bld("mast", 0, D / 2, 30 / 25, 30 / 25, { ...main, roofStyle: "flat", height: 140, tower: true, chimney: false });
    area("yard", box(-L / 2 + 0.1, L / 2 - 0.1, 0.1, D - 0.1), { class: "yard", surface: "trodden" });
  }
  return out;
}
