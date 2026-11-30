/**
 * Where a dressed map's pieces go: the compass rose, the scale bar and the cartouche with the map's name, each in one
 * of the emptiest corners (on a settlement map whose corners are all built over, in a paper margin below the map); on
 * an overland map with places, a key (the symbols the map uses, with the scale bar at its foot and the compass beside
 * it) in the emptiest corner and the cartouche in the next. The painter draws them from here and an overland map's
 * labels keep off them, so the two always agree. Pure. All sizes in squares (map units).
 */
import { SECRET_SITES } from "./land/sites.mjs";
import { INSTITUTIONS, useLabel } from "./uses.mjs";
import { titleCase } from "./titles.mjs";
import { OUTPUT_LIMITS } from "./plan.mjs";

/** What a key can list, in its order: places, then roads, then crossings; only those the map has are shown. */
export const KEY_ENTRIES = [
  { kind: "place", cls: "city", text: "City" }, { kind: "place", cls: "town", text: "Town" }, { kind: "place", cls: "village", text: "Village" },
  { kind: "place", cls: "hamlet", text: "Hamlet" }, { kind: "place", cls: "castle", text: "Castle" }, { kind: "place", cls: "ruin", text: "Ruin" },
  // (points of interest, under the columns as the land covers are)
  { kind: "site", cls: "inn", text: "Inn" }, { kind: "site", cls: "tower", text: "Watchtower" }, { kind: "site", cls: "fort", text: "Fort" },
  { kind: "site", cls: "temple", text: "Shrine" }, { kind: "site", cls: "monastery", text: "Monastery" }, { kind: "site", cls: "mine", text: "Mine" },
  { kind: "site", cls: "quarry", text: "Quarry" }, { kind: "site", cls: "lighthouse", text: "Lighthouse" }, { kind: "site", cls: "customs", text: "Customs House" },
  { kind: "site", cls: "battlefield", text: "Battlefield" }, { kind: "site", cls: "stones", text: "Standing Stones" }, { kind: "site", cls: "barrow", text: "Barrow" },
  { kind: "site", cls: "wreck", text: "Shipwreck" }, { kind: "site", cls: "lair", text: "Lair" }, { kind: "site", cls: "cave", text: "Cave" },
  { kind: "site", cls: "grove", text: "Sacred Grove" }, { kind: "site", cls: "camp", text: "Brigands" }, { kind: "site", cls: "cove", text: "Pirates" },
  { kind: "site", cls: "monster", text: "Monster" },
  { kind: "way", cls: "highway", text: "Highway" }, { kind: "way", cls: "street", text: "Road" }, { kind: "way", cls: "track", text: "Track" },
  { kind: "route", cls: "sea-lane", text: "Sea Lane" }, { kind: "route", cls: "ferry", text: "Ferry" }, { kind: "route", cls: "caravan", text: "Caravan Route" },
  { kind: "route", cls: "trail", text: "Trail" }, { kind: "port", cls: "port", text: "Port" },
  { kind: "crossing", cls: "bridge", text: "Bridge" }, { kind: "crossing", cls: "footbridge", text: "Footbridge" }, { kind: "crossing", cls: "ford", text: "Ford" },
  { kind: "realm", cls: "border", text: "Border" }, { kind: "realm", cls: "capital", text: "Capital" },
  // (an overland map's land covers, as swatches: those its layout lists in `covers`)
  { kind: "cover", cls: "farmland", text: "Farmland" }, { kind: "cover", cls: "broadleaf", text: "Forest" }, { kind: "cover", cls: "conifer", text: "Pine Forest" },
  { kind: "cover", cls: "rainforest", text: "Rainforest" }, { kind: "cover", cls: "grassland", text: "Grassland" }, { kind: "cover", cls: "desert", text: "Desert" },
  { kind: "cover", cls: "marsh", text: "Marsh" }, { kind: "cover", cls: "tundra", text: "Tundra" }, { kind: "cover", cls: "snow", text: "Snow and Ice" },
];
// (sizes in the dressing's unit: letters, a row, the symbol's column, the padding, the gap between the columns, the
// heading, the scale bar's part at the foot, and the inset from the map's edge)
const KEY = { font: 1.55, row: 2.9, mark: 4.2, pad: 1.6, gap: 2.2, head: 3.6, scale: 6.2, inset: 3, least: 22 };

/**
 * An overland map's key: { x, y, w, h (its box), unit, corner, heading: { x, y, font }, columns: [{ x, entries: [{ ...,
 * y }] }], scale: { y, ... as scaleBarOf }, compass: { x, y, R } }, or null when the map isn't dressed, isn't overland,
 * has its key or its places turned off, or has no places or roads to show.
 */
export function keyOf(L, { miles = true } = {}) {
  // (worked out once a layout: the painter asks for it for every tile)
  const memo = KEY_MEMO.get(L);
  if (memo && miles in memo) return memo[miles];
  const key = keyFor(L, miles);
  if (L && typeof L === "object") KEY_MEMO.set(L, { ...(memo ?? {}), [miles]: key });
  return key;
}
const KEY_MEMO = new WeakMap();

function keyFor(L, miles, withCovers = true) {
  if (!L.dressing || !L.overland || L.legend === false || L.places === false || !(L.size?.squares?.[0] > 0)) return null;
  const items = L.items ?? [];
  const realms = L.showRealms !== false && L.realms?.list?.length > 0;
  // (a trail to a secret place is on the GM's hidden tile, so it doesn't count for the key)
  const secretIds = new Set(items.filter((i) => i.kind === "place" && SECRET_SITES.includes(i.class)).map((i) => i.id));
  const has = (kind, cls) => (kind === "port" ? items.some((i) => i.kind === "place" && i.port) : kind === "cover" ? withCovers && Array.isArray(L.covers) && L.covers.includes(cls) : kind === "realm" ? realms && (cls === "border" ? L.realms.borders?.length > 0 : items.some((i) => i.capital)) : items.some((i) => i.kind === (kind === "site" ? "place" : kind) && !(kind === "route" && secretIds.has(i.to)) && (kind !== "way" ? i.class === cls : (cls === "street" ? !["highway", "track", "path"].includes(i.class) : cls === "track" ? i.class === "track" || i.class === "path" : i.class === cls))));
  // (the secret points of interest stay out of the key the players see)
  const shown = KEY_ENTRIES.filter((e) => !(e.kind === "site" && SECRET_SITES.includes(e.cls)) && has(e.kind, e.cls));
  if (!shown.some((e) => e.kind === "place" || e.kind === "way")) return null;
  const [mw, mh] = L.size.squares;
  const { unit: u, corners } = cornersOf(L);
  // columns: places, then roads and crossings; the points of interest and then the land covers under them, so the key
  // stays two columns wide (a narrow key hides less of the map)
  const places = shown.filter((e) => e.kind === "place"), lines = shown.filter((e) => !["place", "cover", "site"].includes(e.kind));
  const cols = [places, lines].filter((l) => l.length).map((l) => l.map((e, k) => ({ e, r: k })));
  // (each group under the columns, half a row below the last, each entry to whichever column is shorter then; a key
  // with one column gets a column of the group beside it)
  for (const group of [shown.filter((e) => e.kind === "site"), shown.filter((e) => e.kind === "cover")]) {
    if (!group.length) continue;
    if (cols.length < 2) { cols.push(group.map((e, k) => ({ e, r: k }))); continue; }
    const end = (c) => (c.length ? c[c.length - 1].r + 1 : 0), started = new Set();
    for (const e of group) {
      const c = end(cols[0]) + (started.has(0) ? 0 : 0.5) <= end(cols[1]) + (started.has(1) ? 0 : 0.5) ? 0 : 1;
      cols[c].push({ e, r: end(cols[c]) + (started.has(c) ? 0 : 0.5) });
      started.add(c);
    }
  }
  const colW = (list) => KEY.mark * u + Math.max(...list.map((q) => q.e.text.length)) * KEY.font * u * 0.56;
  const inner = Math.max(KEY.least * u, cols.reduce((t, l) => t + colW(l), 0) + (cols.length - 1) * KEY.gap * u);
  const rows = Math.max(...cols.map((l) => l[l.length - 1].r + 1));
  const w = inner + 2 * KEY.pad * u, h = KEY.pad * u + KEY.head * u + rows * KEY.row * u + u + KEY.scale * u + KEY.pad * u;
  // the corner: of the emptiest, the one whose key would cover fewest places, crossings and road bends (the key hides
  // what's under it)
  const marks = items.filter((i) => (i.kind === "place" || i.kind === "crossing") && Number.isFinite(i.x) && Number.isFinite(i.y));
  const bends = items.filter((i) => i.kind === "way" && Array.isArray(i.path)).flatMap((i) => i.path);
  const boxAt = (c) => { const wx = c.k.endsWith("w") ? KEY.inset * u : mw - KEY.inset * u - w, wy = c.k.startsWith("n") ? KEY.inset * u : mh - KEY.inset * u - h; return [wx, wy, wx + w, wy + h]; };
  const covers = (b) => 3 * marks.filter((m) => m.x > b[0] && m.x < b[2] && m.y > b[1] && m.y < b[3]).length + bends.filter((p) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]).length;
  const score = (k) => covers(boxAt(k)) + 4 * (k.n ?? 0);
  const c = corners.reduce((a, k) => (score(k) < score(a) ? k : a));
  // (the land covers only where the key has room for them: a key they'd make hide more places goes without them)
  const hidden = (b) => marks.filter((m) => m.x > b[0] && m.x < b[2] && m.y > b[1] && m.y < b[3]).length;
  if (withCovers && shown.some((e) => e.kind === "cover") && hidden(boxAt(c)) > 0) {
    const bare = keyFor(L, miles, false);
    if (bare && bare.hidden < hidden(boxAt(c))) return bare;
  }
  const west = c.k.endsWith("w"), north = c.k.startsWith("n");
  const [x, y] = boxAt(c);
  const heading = { x: x + w / 2, y: y + KEY.pad * u + KEY.head * u * 0.5, font: 2.1 * u };
  let cx = x + KEY.pad * u;
  const columns = cols.map((list) => {
    const out = { x: cx, entries: list.map(({ e, r }) => ({ ...e, y: y + KEY.pad * u + KEY.head * u + (r + 0.5) * KEY.row * u })) };
    cx += colW(list) + KEY.gap * u;
    return out;
  });
  // the scale bar at the foot: the biggest round length that fits inside
  const ft = L.size?.ftPerSquare ?? 25, per = miles ? ft / 5280 : ft;
  const want = Math.min((mw * per) / 5, (inner - 4 * u) * per), mag = 10 ** Math.floor(Math.log10(want)), nice = [10, 5, 2.5, 2, 1].map((m) => m * mag).find((v) => v <= want) ?? mag;
  const len = nice / per, barY = y + h - KEY.pad * u - 2.6 * u;
  const scale = { x: x + w / 2, y: barY, left: x + w / 2 - len / 2, len, h: 0.9 * u, nice, per, unit: u };
  // the compass beside it, toward the map's middle: over or under the key, or to its side, wherever it covers fewest
  // places and crossings (ties: over or under)
  const R = 5 * u, gapC = 1.2 * u;
  const spots = [
    { x: x + w / 2, y: north ? y + h + gapC + 1.43 * R : y - gapC - 1.05 * R },
    { x: west ? x + w + gapC + 1.05 * R : x - gapC - 1.05 * R, y: north ? y + 1.43 * R : y + h - 1.05 * R },
  ];
  const under = (c) => marks.filter((m) => m.x > c.x - 1.3 * R && m.x < c.x + 1.3 * R && m.y > c.y - 1.6 * R && m.y < c.y + 1.3 * R).length;
  const best = spots.reduce((a, c) => (under(c) < under(a) ? c : a));
  const compass = { x: best.x, y: best.y, R, unit: u };
  const key = { x, y, w, h, unit: u, corner: c.k, heading, columns, scale, compass };
  // (how many places and crossings it hides, for the choice above)
  Object.defineProperty(key, "hidden", { value: hidden(boxAt(c)) });
  return key;
}

/**
 * The map's corners for its dressing, emptiest first (fewest buildings and roads there; water and open ground take it
 * well): the compass rose takes the first, the scale bar the second and the cartouche with the map's name the third.
 * unit: the dressing's own scale, a hundredth of the map's shorter side; cw, ch: a corner's size.
 */
export function cornersOf(L) {
  const [mw, mh] = L.size?.squares ?? [0, 0];
  const unit = Math.min(mw, mh) / 100;
  const cw = mw * 0.24, ch = mh * 0.24;
  const busy = (cx, cy, w, h) => (L.items ?? []).filter((i) => (i.kind === "building" || i.kind === "way") && [[i.cx ?? i.x ?? i.path?.[0]?.[0], i.cy ?? i.y ?? i.path?.[0]?.[1]]].some(([x, y]) => x > cx && x < cx + w && y > cy && y < cy + h)).length;
  // (an overland map's corners by how much land is in each: the dressing goes on the sea where it can)
  const byLand = Array.isArray(L.cornerLand) ? { nw: L.cornerLand[0], ne: L.cornerLand[1], sw: L.cornerLand[2], se: L.cornerLand[3] } : null;
  const corners = [["nw", 0, 0], ["ne", mw - cw, 0], ["sw", 0, mh - ch], ["se", mw - cw, mh - ch]].map(([k, cx, cy]) => ({ k, cx, cy, n: byLand ? byLand[k] : busy(cx, cy, cw, ch) })).sort((a, b) => a.n - b.n);
  return { unit, cw, ch, corners };
}

/** A dressed settlement map's margin, when its dressing would cover buildings: a band of whole squares below the map, as
 * a share of its shorter side, at least and at most so many squares. */
export const DRESS_MARGIN = { share: 0.1, least: 6, most: 12 };

/**
 * Whether a dressed settlement map wants a margin for its dressing, and how deep: the squares of the band below it, or 0
 * when its compass rose and scale bar, in the emptiest corners, cover no building (and for maps that aren't dressed,
 * overland and battle maps, styles that paint no dressing, a map less than four margins wide, and one whose image
 * would pass OUTPUT_LIMITS.maxSide with it). L: a layout without its margin.
 */
export function marginFor(L) {
  if (!L?.dressing || L.overland || L.kind === "battle" || L.kind === "region" || !KEY_STYLES.has(L.style ?? "illustrated")) return 0;
  const [mw, mh] = L.size?.squares ?? [0, 0];
  if (!(mw > 0 && mh > 0)) return 0;
  const k = compassOf(L), s = scaleBarOf(L);
  const half = Math.max(s.len / 2 + s.unit * 2, 22 * s.unit * 0.75 * 0.5 + s.unit);
  const boxes = [[k.x - k.R * 1.05, k.y - k.R * 1.43, k.x + k.R * 1.05, k.y + k.R * 1.05], [s.x - half, s.y - s.unit * 3.6, s.x + half, s.y + s.h + s.unit * 2.1]];
  const covers = (L.items ?? []).some((i) => i.kind === "building" && Number.isFinite(i.cx) && boxes.some((b) => i.cx > b[0] && i.cx < b[2] && i.cy > b[1] && i.cy < b[3]));
  if (!covers) return 0;
  const m = Math.max(DRESS_MARGIN.least, Math.min(DRESS_MARGIN.most, Math.round(Math.min(mw, mh) * DRESS_MARGIN.share)));
  // (none on a map too narrow to hold the compass, the cartouche and the scale bar side by side, nor where the image
  // would grow past the most pixels a side it can be saved at)
  const pp = L.pxPerSquare > 0 ? L.pxPerSquare : 0, room = pp ? Math.floor(OUTPUT_LIMITS.maxSide / pp) - mh : Infinity;
  return mw < m * 4 || room < DRESS_MARGIN.least ? 0 : Math.min(m, room);
}

/** A layout's dressing margin as a box: { x0, x1, y, h, unit } (squares; y its top, the map's foot), or null without one. */
export function marginBand(L) {
  const m = L?.margin?.squares;
  if (!(m > 0)) return null;
  const [mw, mh] = L.size?.squares ?? [0, 0];
  return { x0: 0, x1: mw, y: mh, h: m, unit: Math.min(mw, mh) / 100 };
}

/** The compass rose: its middle and radius (its N stands above it, about 0.42 radius high). */
export function compassOf(L) {
  const key = keyOf(L);
  if (key) return key.compass;
  const [mw, mh] = L.size?.squares ?? [0, 0];
  const band = marginBand(L);
  if (band) return { x: band.x0 + band.h * 0.9, y: band.y + band.h * 0.52, R: band.h * 0.3, unit: band.unit, inMargin: true };
  const { unit, cw, ch, corners } = cornersOf(L);
  const c = corners[0], sx = c.cx + cw / 2, sy = c.cy + ch / 2;
  // (drawn in a little toward the middle, so its N clears the frame)
  return { x: sx + (mw / 2 - sx) * 0.12, y: sy + (mh / 2 - sy) * 0.12 + unit * 1.2, R: unit * 6.5, unit };
}

/**
 * The scale bar: about a fifth of the map across, in a round number of feet (or miles), five parts. Returns { x, y,
 * left, len, h, nice, per, unit }: its middle, left end, length and height, the round number it shows and the feet or
 * miles a square.
 */
export function scaleBarOf(L, { miles = false } = {}) {
  const key = keyOf(L, { miles });
  if (key) return { ...key.scale, inKey: true };
  const [mw] = L.size?.squares ?? [0, 0];
  const ft = L.size?.ftPerSquare ?? 25;
  const { unit, cw, ch, corners } = cornersOf(L);
  const c = corners[1];
  const per = miles ? ft / 5280 : ft;
  const band = marginBand(L);
  if (band) {
    // (in the margin, at its right: the biggest round length up to a fifth of the map)
    const want = (mw * per) / 5, mag = 10 ** Math.floor(Math.log10(want)), nice = [10, 5, 2.5, 2, 1].map((m) => m * mag).find((v) => v <= want) ?? mag;
    const len = nice / per, x = band.x1 - len / 2 - band.unit * 3;
    return { x, y: band.y + band.h * 0.42, left: x - len / 2, len, h: band.unit * 0.9, nice, per, unit: band.unit, inMargin: true };
  }
  // (the biggest round length up to a fifth of the map that fits its corner)
  const want = Math.min((mw * per) / 5, (cw - unit * 5) * per), mag = 10 ** Math.floor(Math.log10(want)), nice = [10, 5, 2.5, 2, 1].map((m) => m * mag).find((v) => v <= want) ?? mag;
  const len = nice / per, h = unit * 0.9;
  const x = Math.min(Math.max(c.cx + cw / 2, len / 2 + unit * 4.5), mw - len / 2 - unit * 4.5), y = c.cy + ch / 2;
  return { x, y, left: x - len / 2, len, h, nice, per, unit };
}

/** The compass's, the scale bar's and the cartouche's boxes on a settlement map, for the key to keep clear of. */
function otherDressing(L, measure) {
  const out = [], k = compassOf(L), s = scaleBarOf(L);
  out.push([k.x - k.R * 1.05, k.y - k.R * 1.43, k.x + k.R * 1.05, k.y + k.R * 1.05]);
  const half = Math.max(s.len / 2 + s.unit * 2, 22 * s.unit * 0.75 * 0.5 + s.unit);
  out.push([s.x - half, s.y - s.unit * 3.6, s.x + half, s.y + s.h + s.unit * 2.1]);
  const t = titleBoxOf(L, measure);
  if (t) out.push([t.x, t.y, t.x + t.w, t.y + t.h]);
  return out.map((b) => [b[0] - s.unit, b[1] - s.unit, b[2] + s.unit, b[3] + s.unit]);
}

/**
 * The boxes a dressed map's pieces cover, [x0, y0, x1, y1] each: the compass rose with its N, the scale bar's paper and,
 * with a name, the cartouche (measured as `measure(text, fontSquares)` gives, else a fair guess at a serif's width).
 * pad: added on every side. None for a map that isn't dressed.
 */
export function dressingBoxes(L, { miles = false, measure = null, pad = 0 } = {}) {
  if (!L.dressing || !(L.size?.squares?.[0] > 0)) return [];
  const out = [];
  const k = compassOf(L);
  out.push([k.x - k.R * 1.05, k.y - k.R * 1.07 - k.R * 0.36, k.x + k.R * 1.05, k.y + k.R * 1.05]);
  const key = keyOf(L, { miles });
  if (key) out.push([key.x, key.y, key.x + key.w, key.y + key.h]);
  else {
    const s = scaleBarOf(L, { miles });
    // (its paper, and the line under it saying what a square is, which can be the wider: about 26 letters)
    const half = Math.max(s.len / 2 + s.unit * 2, (miles ? 26 : 22) * s.unit * 0.75 * 0.5 + s.unit);
    out.push([s.x - half, s.y - s.unit * 3.6, s.x + half, s.y + s.h + s.unit * 2.1]);
  }
  const t = titleBoxOf(L, measure ?? ((text, font) => text.length * font * 0.52));
  if (t) out.push([t.x, t.y, t.x + t.w, t.y + t.h]);
  const nk = notableKeyOf(L);
  if (nk) out.push([nk.x, nk.y, nk.x + nk.w, nk.y + nk.h]);
  return out.map((b) => [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad]);
}

/**
 * Where a dressed map's cartouche goes: { x, y, w, h, font, unit } in squares (x, y its top left; font the letters'
 * height), or null for a map that isn't dressed or has no name. measure(text, fontSquares): the text's width.
 */
export function titleBoxOf(L, measure) {
  const name = L.title;
  if (!L.dressing || !name || !(L.size?.squares?.[0] > 0)) return null;
  const band = marginBand(L);
  if (band) {
    // (in the margin, between the compass and the scale bar, its letters smaller to fit between them)
    const u = band.unit, arms = u * 4.2, room = Math.max(u * 10, scaleBarOf(L).left - u * 6 - (band.x0 + band.h * 1.5));
    let font = Math.min(u * 3.2, band.h * 0.3);
    const fit = Math.max(0.3, (room - u * 6 - arms) / Math.max(1e-6, measure(name, font)));
    if (fit < 1) font *= fit;
    const w = measure(name, font) + u * 6 + arms, h = Math.min(u * 6, band.h * 0.8), x = band.x0 + band.h * 1.5 + (room - w) / 2;
    return { x, y: band.y + (band.h - h) / 2, w, h, font, unit: u, arms: { x: u * 1.7, y: u * 1.1, w: u * 3.1, h: Math.min(u * 3.8, h - u * 2.2) }, text: { x: arms + (w - arms) / 2 }, inMargin: true };
  }
  const { unit, cw, ch, corners } = cornersOf(L);
  // (the third emptiest corner; with a key, which holds the compass and the scale bar together, the emptiest it left)
  const key = keyOf(L);
  const c = key ? corners.find((k) => k.k !== key.corner) : corners[2], x = c.cx + cw / 2, y = c.cy + ch / 2;
  // (a long name in smaller letters, so its box keeps to its corner)
  let font = unit * 3.2;
  const fit = (cw - unit * 11) / Math.max(1e-6, measure(name, font)); // (its padding, and clear of the frame each side)
  if (fit < 1) font *= fit;
  // (a blank shield before the name, the arms the GM can leave or fill: its column a little narrower than the box is high)
  const arms = unit * 4.2;
  const w = measure(name, font) + unit * 6 + arms, h = unit * 6;
  return { x: x - w / 2, y: y - h / 2, w, h, font, unit, arms: { x: unit * 1.7, y: unit * 1.1, w: unit * 3.1, h: unit * 3.8 }, text: { x: arms + (w - arms) / 2 } };
}

/** The buildings a settlement's key lists, besides any building the plan names: its temples, halls and institutions. */
export const KEYED_USES = new Set(["temple", "chapel", "palace", "keep", "market-hall", "guildhall", "customs", "barracks", ...INSTITUTIONS]);
// (a generated building's group: a house's, a district's centerpiece's)
const GROUP = /\/h-(l\d+-\d+|anchor\d+)$/;
const KEY_MOST = 12;
/** The styles whose maps are dressed, and so keyed. */
const KEY_STYLES = new Set(["illustrated", "ink"]);
/** What a key leaves out unless the plan names it: a street corner's shrine or watch post. */
const MINOR = new Set(["shrine", "watch"]);

/**
 * A dressed settlement map's notable buildings, numbered: [{ n, text, id, from, at }], empty when the map isn't dressed,
 * is an overland or battle map, or has none. Each building group once (a house and its wings, a centerpiece's parts):
 * those the plan names, a district's centerpiece, its temples, halls and institutions, a plan's landmark of one of those
 * kinds (no street-corner shrine or watch post); at most twelve, the named and the centerpieces first, a named shrine last; numbered across the map row by row from the top, so a number is found where the eye looks for
 * it. The key (notableKeyOf) and the GM labels on the map (labels.mjs) carry the same numbers.
 */
export function notablesOf(L) {
  if (L && typeof L === "object" && NOTABLE_MEMO.has(L)) return NOTABLE_MEMO.get(L);
  const out = notablesFor(L);
  if (L && typeof L === "object") NOTABLE_MEMO.set(L, out);
  return out;
}
const NOTABLE_MEMO = new WeakMap();

function notablesFor(L) {
  if (!L?.dressing || L.overland || L.battle || L.kind === "battle" || !KEY_STYLES.has(L.style ?? "illustrated") || !(L.size?.squares?.[0] > 0)) return [];
  const [mw, mh] = L.size.squares;
  const seen = new Set(), list = [];
  for (const b of L.items ?? []) {
    if (b.kind !== "building" || !Number.isFinite(b.cx) || !Number.isFinite(b.cy) || b.cx < 0 || b.cy < 0 || b.cx > mw || b.cy > mh) continue;
    const named = typeof b.name === "string" && b.name.trim();
    // (a plan's landmark by its first building: a pinned temple stays in the key, by its name once it has one)
    const landmark = !!b.from && b.id === `${b.from}/1`;
    const group = named || landmark ? `plan:${b.from}` : GROUP.test(b.id) ? b.id : null;
    if (!group || seen.has(group)) continue;
    const anchor = /\/h-anchor\d+$/.test(b.id);
    if (!named && (MINOR.has(b.use) || (!anchor && !KEYED_USES.has(b.use)))) continue;
    const text = named ? b.name.replace(/\s+/g, " ").trim() : titleCase(useLabel(b.use) ?? "");
    if (!text) continue;
    seen.add(group);
    list.push({ text, id: b.id, from: b.from ?? null, at: [b.cx, b.cy], rank: MINOR.has(b.use) ? 2 : named || anchor ? 0 : 1, k: list.length });
  }
  const kept = list.sort((a, b) => a.rank - b.rank || a.k - b.k).slice(0, KEY_MOST);
  // (numbered row by row from the top, each row a tenth of the map high, left to right within it)
  const band = mh / 10;
  kept.sort((a, b) => Math.floor(a.at[1] / band) - Math.floor(b.at[1] / band) || a.at[0] - b.at[0]);
  return kept.map(({ text, id, from, at }, i) => ({ n: i + 1, text, id, from, at }));
}

/**
 * Where the key to a settlement's notable buildings goes, and how it's laid out: { x, y, w, h, unit, font, row, pad,
 * head, columns, rows, colW, entries } (squares; x, y its top left), or null with none to list: in a corner or at
 * the middle of a side, wherever it covers fewest buildings (and above all fewest of those it lists), clear of the
 * compass, the scale bar and the cartouche. measure(text, fontSquares): the text's width.
 */
export function notableKeyOf(L, measure = (text, font) => text.length * font * 0.52) {
  const entries = notablesOf(L);
  if (!entries.length) return null;
  const [mw, mh] = L.size.squares;
  const { unit } = cornersOf(L);
  const font = unit * 1.3, row = unit * 2, pad = unit * 1.3, head = unit * 2.6;
  // (one column while it's no taller than about half the map, else two)
  const perCol = Math.max(1, Math.floor((mh * 0.45 - pad * 2 - head) / row));
  const columns = Math.min(2, Math.ceil(entries.length / perCol)), rows = Math.ceil(entries.length / columns);
  const colW = Math.max(...entries.map((e) => measure(`${e.n}. ${e.text}`, font))) + unit * 2;
  const w = Math.max(unit * 16, columns * colW + pad * 2), h = head + rows * row + pad * 1.5;
  // (where it covers least: each corner and the middle of each side, clear of the compass, the scale bar and the
  // cartouche, scored by the buildings under it and, far more, the ones it lists)
  const m = unit * 3, taken = otherDressing(L, measure);
  const spots = [[m, m], [mw - w - m, m], [m, mh - h - m], [mw - w - m, mh - h - m], [(mw - w) / 2, m], [(mw - w) / 2, mh - h - m], [m, (mh - h) / 2], [mw - w - m, (mh - h) / 2]].filter(([x, y]) => x >= 0 && y >= 0);
  const blds = (L.items ?? []).filter((i) => i.kind === "building" && Number.isFinite(i.cx));
  const score = ([x, y]) => {
    const inBox = (p) => p[0] > x && p[0] < x + w && p[1] > y && p[1] < y + h;
    return blds.filter((b) => inBox([b.cx, b.cy])).length + 50 * entries.filter((e) => inBox(e.at)).length;
  };
  const free = spots.filter(([x, y]) => !taken.some((t) => t[0] < x + w && t[2] > x && t[1] < y + h && t[3] > y));
  const best = (free.length ? free : spots).map((p, k) => ({ p, k, s: score(p) })).sort((a, b) => a.s - b.s || a.k - b.k)[0];
  if (!best) return null;
  const [x, y] = best.p;
  return { x, y, w, h, unit, font, row, pad, head, columns, rows, colW, entries };
}
