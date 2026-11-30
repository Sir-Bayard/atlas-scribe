/**
 * The battle map style: a 5 ft a square layout painted from Forgotten Adventures art at its own scale (200 px of art
 * a square), with one sun casting every shadow north and a little east, as a settlement map's high southern sun does.
 *
 * Only the ground goes on the map image. What sits over a token (a building's roof, the trees' crowns) is painted
 * apart, one image a piece, for the scene to lay over the map as tiles: overheads(layout) lists the pieces and
 * paintOverhead(ctx, piece) paints one.
 *
 * The map is painted a tile at a time; every pattern and noise is anchored to the map, so tiles meet without seams.
 * Squares throughout.
 */
import { pondEdge } from "../../core/squares.mjs";
import { paintRelief } from "../relief.mjs";
import { paintRiverbed } from "../riverbed.mjs";
import { fallbackColor } from "../../core/roles.mjs";
import { PROP_SQUARES } from "../../core/plan.mjs";
import { makeNoise } from "../../core/noise.mjs";
import { hashAt } from "../../core/rng.mjs";
import { footprint, roofHeight } from "../../core/layout/battle.mjs";
import { FURNITURE } from "../../core/layout/rooms.mjs";
import { tiersOf, shelfOf, edgeSpan, shiftRight, resample, waterBand, TERRAIN, CASCADE, fallFlow, rampFlanks, pointAlong } from "../../core/layout/terrain.mjs";
export { CASCADE, rampFlanks };
import { fieldOf } from "../../core/layout/ground.mjs";
import { TRUNK } from "../../core/layout/trunks.mjs";
import { ARENA } from "../../core/layout/arena.mjs";
import { firesOf } from "../../core/layout/paths.mjs";
import { paintRoof } from "./textured.mjs";
import { groundOf, levelAt, deckOf, SQUARES } from "../../core/height.mjs";
import { union, offset, difference, intersect, bands } from "../../core/lots/poly.mjs";
import { distanceToPath, pointInPolygon, segmentNearPath } from "../../core/geom.mjs";
import { offsetPath } from "../../core/layout/walls.mjs";
import { CASTLE } from "../../core/layout/castle.mjs";
import { LIGHTS } from "../../core/layout/lights.mjs";

/** The widest blur this style uses, in squares (tiles need this much margin). */
export const MAX_BLUR = 1;

/** A flight's drawn length in FA's stairs art, in squares (its tile is 1 by 3). */
const STAIR_DRAWN = 2.09;

/** How much a castle's masonry tops are darkened, so they read apart from the floors. */
const MASONRY_SHADE = 0.4;

/** Forgotten Adventures' art is drawn at 200 px a square. */
const ART_PX = 200;

/**
 * How one thing blends into the next: one table to tune. Each layer is laid at alpha through a soft mask (blur, in
 * squares) cut ragged by noise (scale: patch size in squares; cut: the noise level of its edge, higher for less;
 * soft: how gradually it fades). Where lift is given it is height-blended: along a soft edge the art's brighter parts
 * show first (lift: how far brightness moves the edge; gain: how sharp the edge is).
 * - ground: the map's ground patches (second, third), broad shade, and in winter rocky snow, also on a rise's top
 * - winter: drifts along the top of banks and cliffs, thin snow at their foot, a cap of snow on low walls and
 *   parapets, frost overlays (one per cell squares, at chance), and a hedge's ridge of snow (ridge wide, at snow) and
 *   its shadow (shadowWidth, at shadow, shadowOffset out toward the sun's shadow), runs broken at gaps over gap squares,
 *   its bushes drawn bush times their size
 * - way: a trodden way in winter: disturbed snow, a trail down its middle, wheel tracks, footprints every step
 *   squares
 * - ice: along a stream: the shelves' shadow on the open water, the ice and snow over them, a ledge of ice at their
 *   edge (edgeWidth), and floes, chunks and foam drifting in the channel
 * - rise: a rise's or hollow's bank lit as a slope (dark facing away from the sun, light toward it), reach past its
 *   foot
 * - drop: a cliff's or bank's own look, as hand-built maps stack it: its face lit by the sun (face: dark, light), a
 *   shadow on the low ground all along its foot in bands fading outward, each laid over the last (foot: alphas, reach
 *   in squares a band for each ten feet of drop, most in all)
 * - quarter: an unpaved quarter's own ground in ragged patches
 * - deadEnd: past a paved street that stops short: trodden ground tapering to a point reach squares on (or perHalf of
 *   its half width, if longer; tip wide there), bare earth (bare of its width) down the middle, ragged by noise
 * - props: a prop's drop shadow (a boulder's longer) and a soft contact shadow under it (ao, aoSize)
 * - tether: a picket line's stakes, every so many squares, their radius
 * - water: open water's wet line along its shore, its clear shallows (the bed showing under water at alpha), the
 *   water thicker toward its middle (a share of a stream's width, or in squares in from a pond's shore) and darker
 *   in its deep middle (a stream's shallower), ripples (one by chance every step squares) and white water over
 *   stones (at most every so many squares, by chance, where it's no wider than widest)
 * - worn: a worn path (alpha, blurred) and the bare earth around a fire (radius, alpha)
 * - mud: a way's ruts (alpha), and puddles of mud in them, one by chance every step squares, likelier in a wet season
 * - ford: the water over a way at a ford (alpha, and a dark tint), the shade and white water (lip wide) along its
 *   downstream side, ripples across it (rows rippleStep apart), and stepping stones (radius, every stoneStep squares)
 * - trunk: a tree's trunk and roots on the ground: its bark's colors (body, roots and rim, sunlit side) for a broadleaf and
 *   a conifer, its shadow, and snow on top in winter
 * - ramp: a way up a drop: a path worn down its middle (half wide at most, running past its top and foot, swaying
 *   from side to side, worn alpha), and its flanks, where a cliff turns down beside it: the corner rounded on a circle
 *   round squares more than a tier's own offset, a low tier's flank running at least least squares past its bend, and
 *   the shadow on the ground at the flank's foot (shadow alpha)
 * - falls: a waterfall's cascade: the glassy water over its brink and each step (glass) and the line of light where
 *   it bends over (brink), and at its foot the rings, foam (churn) and spray
 * - hills: smooth ground's shading (sampled every sample squares, as dark and as light as its grade, in feet a foot,
 *   times dark and light, never past most; blurred) and each band's outline (contour), a thin dark line with a lit
 *   one beside it on its uphill side
 * - trail: a plan's trail of prints: their color in snow and in mud, alpha, a print's size and how far to each side of
 *   the line, the step between prints by kind (squares), and a cart's ruts (gauge apart, rut wide)
 */
export const BLEND = {
  ground: { second: { alpha: 0.5, scale: 10, cut: 0.25, soft: 0.2 }, third: { alpha: 0.6, scale: 7, cut: 0.45, soft: 0.15 }, rocky: { alpha: 0.8, scale: 6, cut: 0.32, soft: 0.22, lift: 0.9, gain: 1.6 }, shade: { alpha: 0.14, scale: 13, cut: 0.1, soft: 0.5 }, rise: { alpha: 0.45, scale: 3, cut: 0.05, soft: 0.4, lift: 0.9, gain: 1.6 } },
  winter: { drift: 0.9, thin: 0.75, cap: { alpha: 0.85, width: 0.24, variant: 0, scale: 0.9, cut: -0.15, soft: 0.45 }, frost: { alpha: 0.75, cell: 3.2, chance: 0.32, size: [0.5, 0.9] }, hedge: { ridge: 0.7, snow: 0.8, shadowWidth: 0.95, shadow: 0.32, shadowOffset: 0.35, gap: 1.2, bush: 1.25 } },
  way: { snow: 0.9, edge: 0.18, trail: 0.85, wheel: 0.9, tracks: { alpha: 0.8, step: 1.7, size: 0.62 } },
  props: { alpha: 0.42, blur: 0.08, offset: 0.12, boulder: 0.22, ao: 0.28, aoSize: 0.7 },
  tether: { every: 2.5, stake: 0.09 },
  trail: { snow: "rgb(96,118,146)", mud: "rgb(54,40,26)", alpha: 0.6, size: 0.42, side: 0.12, step: { foot: 0.55, hoof: 0.8, paw: 0.45 }, gauge: 0.95, rut: 0.13 },
  rise: { dark: 0.5, light: 0.45, reach: 0.4 },
  water: { wet: { width: 0.16, color: "rgb(38,32,22)", blur: 0.12, alpha: 0.45 }, clear: { alpha: 0.45, blur: 0.12 }, mid: { share: 0.7, in: 0.7, alpha: 0.45, blur: 0.35 }, deep: { share: 0.4, in: 1.6, color: "rgb(8,38,52)", blur: 0.6, alpha: 0.4, stream: 0.22 }, ripple: { step: 0.6, chance: 0.45, len: 0.55, width: 0.03, alpha: 0.35 }, riffle: { every: 5, chance: 0.35, widest: 2.6, stone: 0.12, width: 0.05, alpha: 0.75 } },
  worn: { path: 0.7, blur: 0.3, fire: 2.3, bare: 0.75 },
  mud: { rut: 0.45, step: 2.6, spring: 0.08, autumn: 0.07, summer: 0.02 },
  ford: { water: 0.55, tint: 0.12, shade: 0.3, lip: 0.14, foam: 0.85, ripple: 0.3, rippleStep: 0.55, stone: 0.17, stoneStep: 0.5 },
  trunk: { broad: ["rgb(96,74,52)", "rgb(70,52,36)", "rgb(138,112,84)"], conifer: ["rgb(104,66,48)", "rgb(74,46,34)", "rgb(146,104,78)"], charred: ["rgb(40,34,30)", "rgb(24,20,18)", "rgb(70,62,56)"], shadow: 0.35, snow: 0.55 },
  // (weather and states: rain's puddles (a cell of the lattice they lie on, their chance on a way and on
  // other bare ground, their size, darkness and the sky's pale reflection in them); a flood's water (its strength,
  // shallow and deep, its edge's wet line); a fire's scorch (its darkness and blur, its ash) and a ruin's dusty floor)
  puddle: { cell: 1.6, way: 0.32, bare: 0.2, size: [0.3, 0.75], dark: 0.62, sky: 0.24 },
  flood: { shallow: 0.6, deep: 0.82, edge: 0.4, deepTint: 0.35 },
  scorch: { alpha: 0.4, blur: 0.6, floor: 0.6, ash: 0.3 },
  dust: { alpha: 0.5, inset: 0.22, snow: 0.8 },
  ramp: { path: 0.55, past: 0.7, sway: 0.35, worn: 0.6, round: 0.45, least: 0.3, shadow: 0.3 },
  falls: { rings: 0.3, churn: 0.55, spray: 0.3, glass: 0.22, brink: 0.6 },
  hills: { sample: 0.125, dark: 1.25, light: 1.5, most: 0.45, blur: 0.12, contour: { width: 0.04, alpha: 0.4, light: 0.25 } },
  drop: { face: { dark: 0.38, light: 0.3 }, foot: { alphas: [0.34, 0.22, 0.12], reach: 0.5, most: 1.8 } },
  quarter: { alpha: 0.6, scale: 4, cut: 0.05, soft: 0.3, lift: 0.8, gain: 1.5 },
  // (a wall's dry ditch: its edge blur, earth's strength and how much darker it lies, its floor's share of its width, blur and darkness; its banks' blur, lit and
  // shaded strength; its lips' width and darkness)
  ditch: { blur: 0.2, earth: 0.92, sunk: 0.22, floor: 0.45, floorBlur: 0.35, floorAlpha: 0.4, bankBlur: 0.18, lit: 0.22, shade: 0.6, lip: 0.08, lipAlpha: 0.55 },
  deadEnd: { reach: 2.6, perHalf: 2.2, tip: 0.35, blur: 0.35, alpha: 0.85, bare: 0.75, rag: 0.7, cut: -0.45 },
  ice: { shadow: { width: 0.4, blur: 0.14, alpha: 0.5 }, cracked: 0.55, snow: 0.6, edge: 0.95, edgeWidth: 0.5, drift: { step: 1.3, chance: 0.5, floe: 0.85, icechunk: 0.55, foam: 0.75, foamAlpha: 0.85 } },
  // (a ragged edge between materials: fine noise moves each edge within its blur, so it wanders at the scale of a
  // footprint; its scale in squares, how far it moves the edge, how much sharper the edge is kept; an unpaved way's
  // edge blur, and the pebbles along its edges: how often one may lie, its chance, its size and how far off the edge)
  rag: { scale: 0.6, amount: 3.2, gain: 2.6, way: 0.3, verge: 0.4, pebble: { step: 0.32, chance: 0.22, size: [0.035, 0.075], spread: 0.2 } },
  // (the ground laid again turned a quarter in broad patches, so its repeat doesn't show across a field)
  again: { alpha: 0.55, scale: 9, cut: 0.05, soft: 0.35 },
  // (ground cover by place: the grass muted a little, broad lusher and drier patches, lusher near water and in
  // the shade north of a building, drier on a rise)
  cover: { mute: 0.12, lush: { color: "rgb(150,184,116)", alpha: 0.3, scale: 15, cut: 0.15, soft: 0.35 }, dry: { color: "rgb(206,192,126)", alpha: 0.16, scale: 19, cut: 0.25, soft: 0.35 }, water: { reach: 2.4, alpha: 0.34, blur: 0.9 }, shade: { reach: 1.8, alpha: 0.28, blur: 0.7 }, rise: { alpha: 0.22, blur: 0.6 } },
  // (a small accent set on open grass, per season: clusters of flowers or fallen leaves on a lattice of cells, none
  // within clear of a building, way, yard, quarter or water; each cluster's flowers and their size)
  accent: { cell: 1.7, chance: 0.24, clear: 1.1, spread: 0.3, flowers: [3, 7], size: [0.025, 0.048], leaf: 1.7 },
  // (rough ground painted on the squares its region lies on: its strength, edge blur and how far past a square)
  rough: { alpha: 0.5, blur: 0.25, grow: 0.08 },
};

/** Each season's accents: flower colors (spring, summer) or fallen leaves (autumn); none in winter. */
export const ACCENTS = {
  spring: { kind: "flower", colors: ["rgb(246,244,232)", "rgb(240,222,120)", "rgb(214,180,226)", "rgb(250,206,214)"] },
  summer: { kind: "flower", colors: ["rgb(242,206,74)", "rgb(176,128,206)", "rgb(244,242,230)", "rgb(220,96,84)"] },
  autumn: { kind: "leaf", colors: ["rgb(196,104,40)", "rgb(170,62,40)", "rgb(206,158,62)", "rgb(124,82,46)"] },
};

/**
 * A fall's cascade: the stream itself running on down through the gap in the cliff, as wide as it is (its banks run on
 * beside it), from its brink (where its water crosses the fall's line) down past the cliff's face, the way it runs
 * (fallFlow). e: the fall's edge; w: its water. Returns { water (the falling water's outline: the stream's band, in
 * winter its open channel, from the brink to past the foot, rings), lip (the fall's line, a path), t0, t1 (where the
 * water lies along it), down, across (unit vectors), half (half the water's width), len (the cascade's run), steps,
 * chute (around the falling water and a little more, for what's kept out of it), clip (the same from a little above
 * the brink), foot (across the water at the foot) }, or null where it doesn't meet its water.
 */
export function fallCascade(e, w) {
  if (!Array.isArray(e?.path) || e.path.length < 2 || !Array.isArray(w?.path)) return null;
  const a = e.path[0], b = e.path.at(-1), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 0.3) return null;
  const { down, len } = fallFlow(e, w), across = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const lip = resample(e.path, 0.1), lipLen = lip.reduce((n, q, i) => (i ? n + Math.hypot(q[0] - lip[i - 1][0], q[1] - lip[i - 1][1]) : 0), 0);
  const at = (p, t) => [p[0] + down[0] * t, p[1] + down[1] * t];
  const open = w.shelves?.length && Array.isArray(w.channel) && w.channel.length >= 3 ? [w.channel] : waterBand(w, 0);
  // (the stretch the cascade runs over: from a little above the fall's line to past its foot)
  const reach = (s0, s1) => [...lip.map((p) => at(p, s0)), ...[...lip].reverse().map((p) => at(p, s1))];
  // (spreading as it falls: as wide as the stream at the brink, a little wider toward the foot)
  const flare = w.shelves?.length ? [] : [1, 2, 3, 4, 5].flatMap((k) => intersect(waterBand(w, (CASCADE.flare * k) / 5), [reach(len * (0.3 + 0.12 * k), len + 0.6)]));
  const water = union([...intersect(open, [reach(-0.02, len + 0.6)]), ...flare]).filter((r) => r.length >= 3);
  if (!water.length) return null;
  const inWater = (p) => water.some((r) => pointInPolygon(p, r));
  let t0 = Infinity, t1 = -Infinity, run = 0;
  for (let i = 0; i < lip.length; i++) { if (i) run += Math.hypot(lip[i][0] - lip[i - 1][0], lip[i][1] - lip[i - 1][1]); if (inWater(at(lip[i], 0.1))) { t0 = Math.min(t0, run); t1 = Math.max(t1, run); } }
  if (!(t1 > t0)) return null;
  const foot = resample(lip.map((p) => at(p, len)), 0.1).filter(inWater);
  return { water, lip, lipLen, t0, t1, down, across, half: Math.max(0.3, (t1 - t0) / 2), len, steps: Math.max(1, Math.round(Math.abs(e.drop) / CASCADE.step)), chute: reach(-0.1, len), clip: reach(-0.25, len), foot: foot.length ? foot : [at(pointAlong(lip, (t0 + t1) / 2), len)] };
}

/**
 * A fall's cascade painted, on the stream's own water and nowhere else, every edge of it soft: the water sliding glassy
 * into a brink that bulges downstream where the current is fastest; down the drop, a soft step every CASCADE.step feet, each curving
 * the same way and wandering, a dark glassy roll over its edge, a line of light, and white water breaking below it in
 * streaks along the flow; ropes of white running down between; white piled against the rock at its sides; and at its
 * foot the white spreading out into the pool. The same whichever way it runs, turned to the flow. g: the canvas; cu:
 * fallCascade's; X, Y: squares to pixels.
 */
export function paintCascade(g, cu, w, { X, Y, pp, seed = 1 }) {
  const FL = BLEND.falls, C = CASCADE, d = cu.down, Lw = cu.t1 - cu.t0, mid = (cu.t0 + cu.t1) / 2, len = cu.len;
  const m = pointAlong(cu.lip, mid), H = (k, i) => hashAt(m[0] + i * 0.37, m[1] - i * 0.21, k, seed);
  // (a point at u across the water (0 to 1, one bank to the other) and s down the way it runs)
  const P = (u, s) => { const q = pointAlong(cu.lip, cu.t0 + u * Lw); return [q[0] + d[0] * s, q[1] + d[1] * s]; };
  // (how far the current runs ahead in the middle: the brink and every step bow downstream by it)
  const bow = Math.min(0.35, Lw * C.bow), arc = (u) => bow * Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
  const all = [...cu.water.flatMap((r) => r), ...cu.lip, ...cu.lip.map((p) => [p[0] + d[0] * len, p[1] + d[1] * len])], xs = all.map((p) => X(p[0])), ys = all.map((p) => Y(p[1]));
  const bx = Math.floor(Math.min(...xs)) - 4, by = Math.floor(Math.min(...ys)) - 4, bw = Math.ceil(Math.max(...xs)) - bx + 8, bh = Math.ceil(Math.max(...ys)) - by + 8;
  if (bw <= 0 || bh <= 0 || bw > 8192 || bh > 8192) return;
  const layer = () => { const c = new OffscreenCanvas(bw, bh), k = c.getContext("2d"); k.translate(-bx, -by); k.lineCap = "round"; k.lineJoin = "round"; return [c, k]; };
  const path = (k, pts) => { k.beginPath(); pts.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); };
  const rings = (k, rs) => { k.beginPath(); for (const r of rs) { r.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); k.closePath(); } };
  const n = cu.steps, wander = (j, u) => (Math.sin(H(150 + j, 1) * 6.3 + u * 5.1) + 0.4 * Math.sin(H(150 + j, 2) * 6.3 + u * 11.3)) * C.wander;
  // (the brink and the steps: unevenly spaced down the drop, the first at the brink)
  const steps = [0, ...Array.from({ length: n }, (_, j) => 0.35 + ((len - 0.75) * (j + 0.5 + (H(170, j) - 0.5) * (n > 1 ? 0.45 : 0))) / n)];
  // (each step its own: bowing more or less, tilted a little, wandering)
  const at = (j, u) => steps[j] + arc(u) * (j ? 0.5 + H(171, j) * 0.8 : 1) + (j ? wander(j, u) + (H(172, j) - 0.5) * 0.25 * (u - 0.5) : 0);
  const row = (j, off, u0 = 0, u1 = 1) => { const c = Math.max(6, Math.ceil((Lw * (u1 - u0)) / 0.05)); return Array.from({ length: c + 1 }, (_, i) => { const u = u0 + ((u1 - u0) * i) / c; return P(u, at(j, u) + off); }); };
  const [sheet, k] = layer();
  // (the stream's own water lies under it: over it, white the further down it has fallen)
  const gr = k.createLinearGradient(X(m[0]), Y(m[1]), X(m[0] + d[0] * len), Y(m[1] + d[1] * len));
  gr.addColorStop(0, "rgba(236,246,250,0)"); gr.addColorStop(0.25, "rgba(236,246,250,0.12)"); gr.addColorStop(1, "rgba(242,249,251,0.45)");
  k.fillStyle = gr; rings(k, cu.water); k.fill("evenodd");
  // (its form: lit on the side toward the sun, in shadow on the other, as the water rounds over the drop)
  const sunAcross = -(SHADOW[0] * cu.across[0] + SHADOW[1] * cu.across[1]), lit = sunAcross >= 0 ? 1 : 0;
  const sg = k.createLinearGradient(X(P(0, len / 2)[0]), Y(P(0, len / 2)[1]), X(P(1, len / 2)[0]), Y(P(1, len / 2)[1]));
  sg.addColorStop(lit ? 0 : 1, "rgba(10,36,52,0.3)"); sg.addColorStop(0.5, "rgba(10,36,52,0)"); sg.addColorStop(lit ? 1 : 0, "rgba(246,251,252,0.22)");
  k.fillStyle = sg; rings(k, cu.water); k.fill("evenodd");
  // (the falling water itself: long smooth strokes down the whole drop, each broken here and there, fanning a little
  // as they fall; brighter on the lit side)
  k.filter = `blur(${Math.max(0.5, 0.014 * pp)}px)`;
  for (let i = 0; i < Math.round(Lw * 34); i++) {
    const u = H(122, i), side = lit ? u : 1 - u, a = 0.12 + 0.35 * H(126, i) * (0.5 + side), wd = Math.max(1, (0.012 + H(125, i) * 0.03) * pp);
    let s0 = 0.05 + H(128, i) * 0.25;
    for (let piece = 0; piece < 6 && s0 < len + 0.2; piece++) {
      const l = 0.3 + H(130 + piece, i) * 0.9, s1 = Math.min(len + 0.3, s0 + l), fan = (u - 0.5) * 0.05;
      const p0 = P(u + fan * (s0 / len), s0), p1 = P(u + fan * (s1 / len), s1), pc = P(u + fan * ((s0 + s1) / 2 / len) + (H(127, i + piece) - 0.5) * 0.015, (s0 + s1) / 2);
      k.strokeStyle = `rgba(244,250,252,${Math.min(0.75, a * (0.6 + s0 / len))})`; k.lineWidth = wd;
      k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.quadraticCurveTo(X(pc[0]), Y(pc[1]), X(p1[0]), Y(p1[1])); k.stroke();
      s0 = s1 + 0.04 + H(140 + piece, i) * 0.2;
    }
  }
  // (each step: the water rolling dark and glassy over its edge, a line of light, then breaking white below it, the
  // white heaped in short streaks along the flow and thinning down; broken here and there where rock stands in it)
  for (let j = 1; j <= n; j++) {
    const gap = (u) => { const v = Math.sin(H(160 + j, 1) * 9 + u * 9.7) + 0.6 * Math.sin(H(160 + j, 2) * 9 + u * 23.1); return v < -1.05 ? 0 : 1; };
    k.filter = `blur(${Math.max(1, 0.1 * pp)}px)`;
    k.strokeStyle = `rgba(6,30,40,${FL.glass * 0.6})`; k.lineWidth = 0.16 * pp; path(k, row(j, -0.12)); k.stroke();
    // (the line of light, broken and uneven)
    k.filter = `blur(${Math.max(0.5, 0.02 * pp)}px)`;
    const c = 30;
    for (let i = 0; i < c; i++) { const u0 = i / c, u1 = (i + 1) / c; if (!gap((u0 + u1) / 2) || H(175 + j, i) < 0.15) continue; k.strokeStyle = `rgba(250,253,254,${FL.brink * 0.7 * (0.6 + 0.4 * H(176 + j, i))})`; k.lineWidth = Math.max(1, (0.03 + 0.03 * H(177 + j, i)) * pp); path(k, row(j, 0, u0, u1)); k.stroke(); }
    // (white water breaking below it: a soft heap, then streaks of it falling on)
    const below = Math.min(0.7, ((j < n ? steps[j + 1] : len + 0.2) - steps[j]) * 0.85);
    k.filter = `blur(${Math.max(1, 0.1 * pp)}px)`; k.strokeStyle = "rgba(244,250,251,0.32)"; k.lineWidth = below * 0.55 * pp; path(k, row(j, below * 0.3)); k.stroke();
    k.filter = `blur(${Math.max(0.5, 0.025 * pp)}px)`;
    for (let i = 0; i < Math.round(Lw * 22); i++) {
      const u = H(80 + j, i), dd = Math.pow(H(90 + j, i), 2.2) * below, l = 0.12 + H(95 + j, i) * 0.4 * (1 - dd / below);
      if (!gap(u) && H(97 + j, i) < 0.8) continue;
      const p0 = P(u, at(j, u) + 0.02 + dd), p1 = P(u, at(j, u) + 0.02 + dd + l);
      k.strokeStyle = `rgba(246,251,252,${(0.25 + 0.45 * H(110 + j, i)) * (1 - (0.8 * dd) / below)})`; k.lineWidth = Math.max(1, (0.03 + H(100 + j, i) * 0.06) * pp);
      k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke();
    }
    // (the rock it breaks around: dark wet stone with white piled on its upstream side)
    for (let i = 0; i < 3; i++) {
      const u = 0.2 + H(180 + j, i) * 0.6;
      if (gap(u) || H(185 + j, i) > 0.7) continue;
      const q = P(u, at(j, u) + 0.04), r = 0.08 + H(190 + j, i) * 0.07;
      k.filter = `blur(${Math.max(0.5, 0.03 * pp)}px)`; k.fillStyle = "rgba(244,250,251,0.55)"; k.beginPath(); k.arc(X(q[0] - d[0] * r * 0.5), Y(q[1] - d[1] * r * 0.5), r * 1.3 * pp, 0, 2 * Math.PI); k.fill();
      k.filter = `blur(${Math.max(0.5, 0.008 * pp)}px)`; k.fillStyle = "rgb(70,74,74)"; k.beginPath(); k.ellipse(X(q[0]), Y(q[1]), r * pp, r * 0.8 * pp, H(195 + j, i) * 3, 0, 2 * Math.PI); k.fill();
      k.fillStyle = "rgba(160,166,164,0.55)"; k.beginPath(); k.ellipse(X(q[0] - SHADOW[0] * r * 0.25), Y(q[1] - SHADOW[1] * r * 0.25), r * 0.55 * pp, r * 0.35 * pp, H(195 + j, i) * 3, 0, 2 * Math.PI); k.fill();
    }
  }
  // (white water piled against the rock along both sides, down the whole drop)
  k.filter = `blur(${Math.max(1, 0.05 * pp)}px)`;
  for (const u of [0, 1]) { k.strokeStyle = "rgba(244,250,251,0.5)"; k.lineWidth = 0.12 * pp; path(k, Array.from({ length: 12 }, (_, i) => P(u, 0.25 + ((len - 0.1) * i) / 11))); k.stroke(); }
  k.filter = "none";
  // (the brink: the water above glassy and dark as it quickens, then the bright roll where it goes over, curving
  // downstream; painted on the water above the drop, which the sheet's mask lets through softly)
  const [top, tk] = layer();
  const up = (u) => P(u, -0.75), lipRow = Array.from({ length: 41 }, (_, i) => P(i / 40, at(0, i / 40)));
  const gl = tk.createLinearGradient(X(m[0] - d[0] * 0.75), Y(m[1] - d[1] * 0.75), X(m[0] + d[0] * bow), Y(m[1] + d[1] * bow));
  gl.addColorStop(0, "rgba(10,44,56,0)"); gl.addColorStop(0.8, `rgba(10,44,56,${FL.glass + 0.06})`); gl.addColorStop(1, `rgba(10,44,56,${FL.glass})`);
  tk.fillStyle = gl; path(tk, [up(-0.1), up(1.1), ...[...lipRow].reverse()]); tk.closePath(); tk.fill();
  tk.filter = `blur(${Math.max(0.5, 0.02 * pp)}px)`; tk.strokeStyle = `rgba(230,244,248,${FL.brink})`; tk.lineWidth = Math.max(1, 0.06 * pp); path(tk, lipRow); tk.stroke();
  tk.filter = `blur(${Math.max(1, 0.05 * pp)}px)`; tk.strokeStyle = "rgba(240,248,250,0.35)"; tk.lineWidth = 0.16 * pp; path(tk, lipRow.map(([x, y]) => [x + d[0] * 0.12, y + d[1] * 0.12])); tk.stroke();
  // (both masked to the stream's water, softly: blurred at its banks, faded in above the brink and out into the pool)
  const mask = (cv, s0, s1, s2, s3) => {
    const mk = cv.getContext("2d"); mk.save(); mk.setTransform(1, 0, 0, 1, -bx, -by); mk.globalCompositeOperation = "destination-in";
    // (inset a little, so the banks' own art isn't whitened)
    const [mc, mm] = layer(); mm.filter = `blur(${Math.max(1, 0.06 * pp)}px)`; mm.fillStyle = "#000"; rings(mm, offset(cu.water, -0.08)); mm.fill("evenodd"); mm.filter = "none";
    mm.globalCompositeOperation = "destination-in";
    const fg = mm.createLinearGradient(X(m[0] + d[0] * s0), Y(m[1] + d[1] * s0), X(m[0] + d[0] * s3), Y(m[1] + d[1] * s3)), span = s3 - s0;
    fg.addColorStop(0, "rgba(0,0,0,0)"); fg.addColorStop((s1 - s0) / span, "#000"); fg.addColorStop((s2 - s0) / span, "#000"); fg.addColorStop(1, "rgba(0,0,0,0)");
    mm.fillStyle = fg; mm.fillRect(bx, by, bw, bh);
    mk.drawImage(mc, bx, by); mk.restore(); mc.width = mc.height = 1;
  };
  mask(sheet, -0.05, 0.05 + bow * 0.3, len - 0.25, len + 0.45);
  mask(top, -0.8, -0.3, bow + 0.05, bow + 0.3);
  g.drawImage(top, bx, by); g.drawImage(sheet, bx, by);
  // (the layers let go at once)
  for (const c of [top, sheet]) c.width = c.height = 1;
}

/**
 * A fall's foot drawn on the map, where its cascade meets the water below: the white water heaped in clouds of foam
 * with a gray underside, trails of it carried downstream, rings spreading across the pool, and spray. g: the canvas.
 */
export function paintFallsFoot(g, cu, w, { X, Y, pp, seed = 1, winter = false }) {
  const FL = BLEND.falls, d = cu.down, u = cu.across;
  const f = cu.foot, c = f[Math.floor(f.length / 2)], half = cu.half;
  const H = (k, i) => hashAt(c[0] + i * 0.29, c[1] - i * 0.17, k, seed);
  // (foam as many small puffs, heaped where it lands and thinning downstream: each faint, so they build into clouds)
  const blobs = [];
  for (let k = 0; k < 200; k++) {
    const g1 = (H(50, k) + H(53, k) + H(54, k)) / 3 - 0.5, t = g1 * 2.6 * half, dd = -0.15 + Math.pow(H(51, k), 1.8) * 1.45;
    const r = (0.05 + H(52, k) * 0.11) * (1.2 - (dd + 0.15) / 1.7);
    if (r > 0.02) blobs.push([c[0] + u[0] * t + d[0] * dd, c[1] + u[1] * t + d[1] * dd, r]);
  }
  // (drawn on a small layer, each pass blurred once as a whole: blurring each puff is slow; in winter on the open
  // water only, not the ice along its banks)
  const reachSq = half + 2.6, xs = [X(c[0] - reachSq), X(c[0] + reachSq)], ys = [Y(c[1] - reachSq), Y(c[1] + reachSq)];
  const bx = Math.floor(Math.min(...xs)), by = Math.floor(Math.min(...ys)), bw = Math.ceil(Math.abs(xs[1] - xs[0])) + 2, bh = Math.ceil(Math.abs(ys[1] - ys[0])) + 2;
  if (bw <= 0 || bh <= 0 || bw > 8192 || bh > 8192) return;
  const pass = (blur, draw) => { const cv = new OffscreenCanvas(bw, bh), k = cv.getContext("2d"); k.translate(-bx, -by); k.lineCap = "round"; draw(k); g.save(); g.filter = `blur(${Math.max(0.5, blur * pp)}px)`; g.drawImage(cv, bx, by); g.restore(); };
  const band = winter && w.shelves?.length && Array.isArray(w.channel) && w.channel.length >= 3 ? [w.channel] : waterBand(w, 0.05);
  const sun = [-SHADOW[0] / Math.hypot(...SHADOW), -SHADOW[1] / Math.hypot(...SHADOW)];
  g.save();
  g.beginPath(); for (const r of band) { r.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); } g.clip("evenodd");
  // (soft rings spreading below it, and broad faint trails of foam carried off downstream)
  pass(0.06, (k) => {
    k.strokeStyle = `rgba(236,246,250,${FL.rings * 0.7})`; k.lineWidth = Math.max(1, 0.07 * pp);
    for (let i = 1; i <= 2; i++) { k.beginPath(); k.ellipse(X(c[0] + d[0] * (0.6 + i * 0.45)), Y(c[1] + d[1] * (0.6 + i * 0.45)), (half + i * 0.4) * pp, (0.5 + i * 0.35) * pp, Math.atan2(d[1], d[0]) + Math.PI / 2, -1.1, 1.1); k.stroke(); }
    for (let j = 0; j < 7; j++) {
      const t = (H(60, j) - 0.5) * 1.6 * half, l = 0.7 + H(61, j) * 1.3, bend = (H(62, j) - 0.5) * 0.7, s0 = 0.5 + H(63, j) * 0.4;
      const p0 = [c[0] + u[0] * t + d[0] * s0, c[1] + u[1] * t + d[1] * s0], p1 = [p0[0] + d[0] * l + u[0] * bend, p0[1] + d[1] * l + u[1] * bend], pc = [p0[0] + d[0] * l * 0.5 - u[0] * bend * 0.5, p0[1] + d[1] * l * 0.5 - u[1] * bend * 0.5];
      k.strokeStyle = `rgba(240,247,249,${0.12 + H(64, j) * 0.14})`; k.lineWidth = Math.max(1, (0.1 + H(65, j) * 0.08) * pp);
      k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.quadraticCurveTo(X(pc[0]), Y(pc[1]), X(p1[0]), Y(p1[1])); k.stroke();
    }
  });
  // (the clouds of foam: a gray-blue underside first, then the white heaped over it, its tops lit from the sun's side)
  pass(0.06, (k) => { k.fillStyle = "rgba(90,124,136,0.16)"; for (const [x, y, r] of blobs) { k.beginPath(); k.arc(X(x - sun[0] * r * 0.4), Y(y - sun[1] * r * 0.4), r * 1.15 * pp, 0, 2 * Math.PI); k.fill(); } });
  pass(0.025, (k) => {
    k.fillStyle = `rgba(246,250,251,${FL.churn * 0.45})`; for (const [x, y, r] of blobs) { k.beginPath(); k.arc(X(x), Y(y), r * pp, 0, 2 * Math.PI); k.fill(); }
    k.fillStyle = "rgba(255,255,255,0.35)"; for (const [x, y, r] of blobs.filter((_, i) => i % 3 === 0)) { k.beginPath(); k.arc(X(x + sun[0] * r * 0.3), Y(y + sun[1] * r * 0.3), r * 0.5 * pp, 0, 2 * Math.PI); k.fill(); }
  });
  g.restore();
  // (mist over it all, drifting out over the banks beside the foot, thicker near the water)
  g.save(); g.filter = `blur(${Math.max(1, 0.4 * pp)}px)`;
  g.fillStyle = `rgba(236,244,246,${FL.spray})`;
  g.beginPath(); g.ellipse(X(c[0]), Y(c[1]), (half + 0.6) * pp, 0.9 * pp, Math.atan2(d[1], d[0]) + Math.PI / 2, 0, 2 * Math.PI); g.fill();
  g.filter = `blur(${Math.max(1, 0.18 * pp)}px)`;
  for (let k = 0; k < 18; k++) {
    const t = (H(70, k) - 0.5) * 2 * (half + 1.1), dd = -0.6 + H(71, k) * 1.6, r = 0.2 + H(72, k) * 0.35;
    g.fillStyle = `rgba(236,244,246,${FL.spray * (0.35 + 0.4 * H(73, k)) * (1 - Math.abs(t) / (half + 1.6))})`;
    g.beginPath(); g.arc(X(c[0] + u[0] * t + d[0] * dd), Y(c[1] + u[1] * t + d[1] * dd), r * pp, 0, 2 * Math.PI); g.fill();
  }
  g.restore();
}

/**
 * A corner rounded: the turn at c from way u1 to way u2 (unit vectors) on a circle of radius R. Returns { t (how far
 * back along each way the circle meets it), arc (the points between, both ends left out) }.
 */
export function roundTurn(c, u1, u2, R) {
  const cross = u1[0] * u2[1] - u1[1] * u2[0], al = Math.min(2.4, Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]))));
  const t = R * Math.tan(al / 2), p0 = [c[0] - u1[0] * t, c[1] - u1[1] * t], sg = cross >= 0 ? 1 : -1, nrm = [-u1[1] * sg, u1[0] * sg];
  const o = [p0[0] + nrm[0] * R, p0[1] + nrm[1] * R], a0 = Math.atan2(p0[1] - o[1], p0[0] - o[0]), m = Math.max(4, Math.ceil((al * R) / 0.06));
  return { t, arc: al < 0.05 ? [] : Array.from({ length: m - 1 }, (_, j) => { const th = a0 + (sg * al * (j + 1)) / m; return [o[0] + Math.cos(th) * R, o[1] + Math.sin(th) * R]; }) };
}

/** A layout's seed as a number (a seed in words hashed), for the hash every tile draws its small choices from. */
const seedNumber = (L) => (Number.isFinite(Number(L.seed ?? 1)) ? Number(L.seed ?? 1) : [...String(L.seed)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7));

/** A grave's length in squares, laid across its row. */
const GRAVE_SQUARES = 1.4;
/**
 * What's drawn in a grave's curb, as shares of the art's width (across) and length (along), the head end negative.
 * curb: the curb's half size, kept clear of streets and buildings; mound: the earth inside it; stone: the headstone.
 */
const GRAVE = {
  curb: [0.3, 0.37],
  mound: { at: 0.07, across: 0.17, along: 0.22, round: 0.18, alpha: 0.8 },
  stone: { at: -0.235, across: 0.27, deep: 0.17, round: 0.05, shadow: 2.5, light: 0.18 },
};

/** A wild prop's least size across in squares (FA's arctic stump art is much smaller than its other stumps). */
const WILD_LEAST = { stump: 1.5 };

/**
 * The stones a surface is paved in at battle size (cobbles and herringbone read as noise at this scale). A road takes
 * the flagstones' second variant and a square the first, so the two read apart where they meet.
 */
const PAVING = { cobble: "surface.setts", setts: "surface.setts", flagstone: "surface.flagstone", herringbone: "surface.flagstone", brick: "surface.brick", tiles: "surface.tiles" };
const UNPAVED = { dirt: "surface.dirt", gravel: "surface.gravel", trodden: "surface.trodden" };
/** A building's floor: stone in a temple, a smithy or a tower; boards elsewhere, in one of two woods. */
const STONE_FLOORS = new Set(["temple", "smithy", "watch", "shrine", "tower", "keep", "chapel"]);

/** A tree crown's tile height, in feet above the ground: the tall trees' (canopy) and the rest's (lower), above most roofs (a roof's own: roofHeight). */
export const OVERHEAD_ELEVATION = { canopy: 30, lower: 20 };
/** Trees are gathered onto canopy tiles about this many squares across (a tile per tree would be hundreds). */
const CANOPY_CELL = 24;

/** A tree's art role in a season (as the textured style's). */
const treeRole = (t, s) => (t.charred ? "tree.bare.winter" : t.species === "bare" ? (s === "winter" ? "tree.bare.winter" : `tree.deciduous.${s}`) : `tree.conifer.${t.size ?? "large"}.${s}`);
/** A piece of art burned black (a charred tree's bare crown, a charred beam): its own shape, darkened. Kept per image. */
const CHARRED = new WeakMap();
function charredOf(im) {
  if (CHARRED.has(im)) return CHARRED.get(im);
  const c = new OffscreenCanvas(im.width, im.height), k = c.getContext("2d");
  k.drawImage(im, 0, 0); k.globalCompositeOperation = "source-atop"; k.fillStyle = "rgba(24,18,14,0.78)"; k.fillRect(0, 0, im.width, im.height);
  CHARRED.set(im, c);
  return c;
}
/**
 * Where a path art strip's band lies across its image: its middle row and its height in rows, measured once from the
 * art (rows whose mean alpha is over half), so a wall can be stretched to its thickness whatever the art's band.
 */
const BANDS = new WeakMap();
function bandOf(im) {
  if (BANDS.has(im)) return BANDS.get(im);
  let band = { mid: im.height / 2, h: im.height * 0.25 };
  try {
    const w = Math.min(im.width, 400), c = new OffscreenCanvas(w, im.height), k = c.getContext("2d");
    k.drawImage(im, 0, 0, w, im.height, 0, 0, w, im.height);
    const d = k.getImageData(0, 0, w, im.height).data, rows = [];
    for (let y = 0; y < im.height; y++) { let s = 0; for (let x = 0; x < w; x++) s += d[(y * w + x) * 4 + 3]; if (s / w > 128) rows.push(y); }
    if (rows.length) band = { mid: (rows[0] + rows.at(-1) + 1) / 2, h: rows.at(-1) - rows[0] + 1 };
    c.width = c.height = 1;
  } catch { /* (an image the canvas can't read: the guess above) */ }
  BANDS.set(im, band);
  return band;
}

/** A bank's art by its rock (a mossy bank is grassy), in a season (snow on it in winter). */
const BANK = { earthy: "edge.bank.earthy", slate: "edge.bank.slate", mossy: "edge.bank.mossy" };
const bankRole = (rock, s) => `${BANK[rock] ?? "edge.bank.earthy"}.${s}`;
/** A prop's art in a season (a snowy rock, stump or log in winter; one with no art for the season keeps its own). */
const propRole = (cls, s) => `prop.${cls}.${s}`;
/** Whether a bank's art is laid flipped (FA's bank art has its grassy top at the top of the image: the high side). */
const BANK_FLIP = false;
/** The wild props laid flat on the ground (drawn first, no shadow); the rest stand up (shadowed). */
const FLAT_PROPS = new Set(["fern", "leaves", "roots", "branch", "body", "skeleton", "horsebones"]);
/** The classes drawn as wild props (at their art's size) wherever they come from. */
const WILD_CLASSES = new Set(["fern", "log", "stump", "rock", "boulder", "branch", "roots", "leaves"]);

/** A hedge's bushes: bare in winter, in leaf otherwise (as the textured style's). */
const bushRole = (s) => (s === "winter" ? "bush.bare.winter" : `bush.leafy.${s}`);
/** A tree's crown across, in squares: a broadleaf four to six, a fir by its size. */
function crownOf(t, s) {
  const k = Math.min(1, Math.max(0, t.s ?? 0.6));
  if (t.species === "bare") return s === "winter" ? 5 + 2.5 * k : 4 + 2.2 * k;
  return ({ large: 4, medium: 3, small: 2 }[t.size] ?? 4) * (0.85 + 0.3 * k);
}
/** Where a tree's art is turned and which variant it takes: from its own, else from where it stands. */
const treeTurn = (t) => (Number.isFinite(t.rot) ? t.rot : hashAt(t.x, t.y) * 360);
/**
 * The shadow's direction: one sun on both kinds of map, a settlement map's high southern sun, so shadows fall north
 * and a little east (illustrated.mjs and textured.mjs throw theirs 0.3 east for every 1 north). Its length is about a
 * square's for a 5 ft rise in the ground.
 */
export const SHADOW = [0.29, -0.95];
/**
 * The light by time and weather: the way shadows fall and how long they are (the sun low in the east at dawn, so
 * long shadows west, a little north; low in the west at dusk, shadows east), and an overcast sky's soft, faint
 * shadows. Set for each map as its painting starts (aim), so every shadow in the passes follows it.
 */
export const SUN = { day: { at: [0.29, -0.95], long: 1 }, dawn: { at: [-0.95, -0.31], long: 2.2 }, dusk: { at: [0.95, -0.31], long: 2.2 } };
export const SKY = { overcast: { cast: 0.4, blur: 5, gray: 0.22, dim: 0.1 }, rain: { wet: 0.38, dim: 0.08, gray: 0.12 }, warm: { color: "rgb(255,160,96)", alpha: 0.26, shade: "rgb(34,22,62)" } };
const LIGHT = { long: 1, sky: null, warm: false };
function aim(L) {
  const sun = SUN[L?.time] ?? SUN.day;
  SHADOW[0] = sun.at[0]; SHADOW[1] = sun.at[1];
  LIGHT.long = sun.long; LIGHT.sky = SKY[L?.weather] ? L.weather : null; LIGHT.warm = L?.time === "dawn" || L?.time === "dusk";
}
/** A cast shadow's color, blur and strength now: SHADE's, softer under an overcast sky, cooler at dawn and dusk. */
const castNow = () => ({ color: LIGHT.warm ? SKY.warm.shade : SHADE.color, blur: SHADE.castBlur * (LIGHT.sky === "overcast" ? SKY.overcast.blur : 1), alpha: SHADE.castAlpha * (LIGHT.sky === "overcast" ? SKY.overcast.cast : 1) });
/** Whether a battle map is out of doors: no solid rock over its middle (a cave or a dungeon's), only maybe a cave's mouth or a dungeon drawn on part of it. */
const outdoors = (L) => { const [MW, MH] = L.size?.squares ?? [0, 0], c = [MW / 2, MH / 2]; return !L.items.some((i) => i.kind === "rock" && Array.isArray(i.ring) && pointInPolygon(c, i.ring)); };
/** A building's cast shadow's length in squares: as it is tall, its floors above counted. */
const shadowLen = (b) => ((b.razed ? 2 : b.shipKind ? 6 : b.roofless && !b.towerUse ? 10 : 20 + (b.tall ?? 0) * 20 + (b.floorsAbove ?? 0) * 10) / 5) * 0.3 * LIGHT.long;
/** A box grown on the side its shadow falls by d squares: what a fill of a thing's cast shadow can reach. */
const shadowBox = (bb, d) => [bb[0] + Math.min(0, SHADOW[0] * d), bb[1] + Math.min(0, SHADOW[1] * d), bb[2] + Math.max(0, SHADOW[0] * d), bb[3] + Math.max(0, SHADOW[1] * d)];
/**
 * Light and shade: a cast shadow's color (a dark blue), its blur and strength (hard); the contact
 * line at the foot of a wall (width, darkness); contact shade around a building's walls, deepest in alleys and courts
 * where two walls' shade meet (width, blur, darkness); and the edge grade's loss of color outdoors.
 */
export const SHADE = { color: "rgb(14,22,46)", castBlur: 0.1, castAlpha: 0.3, contact: 0.07, contactAlpha: 0.55, around: 1.6, aroundBlur: 0.5, aroundAlpha: 0.2, fade: 0.45 };

/**
 * A way cut short of a building (wallEnds, from the layout) drawn on to its wall: each cut end carried on by the way's
 * half width and a little more, so its rounded end lies under the building's floor and the way meets the wall square.
 */
export function toWall(w) {
  if (!w.wallEnds) return w;
  const d = (w.width ?? 1) / 2 + 0.3;
  const on = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [b[0] + ((b[0] - a[0]) / L) * d, b[1] + ((b[1] - a[1]) / L) * d]; };
  let path = w.path;
  if (w.wallEnds[1]) path = [...path, on(path.at(-2), path.at(-1))];
  if (w.wallEnds[0]) path = [on(path[1], path[0]), ...path];
  return { ...w, path };
}

/** A paved way's stone: a main road's flagstones, so it reads apart from the streets off it. */
const wayPaving = (w) => (PAVING[w.surface] ? (w.class === "highway" ? "surface.flagstone" : PAVING[w.surface]) : null);
/** An unpaved way's or quarter's ground in winter: trodden snow for a snowy lane, slush for mud, else its own winter art. */
const WINTER_SURFACE = { snow: "surface.trodden.winter", mud: "surface.dirt.winter" };
const winterSurface = (surface) => WINTER_SURFACE[surface] ?? `surface.${surface ?? "dirt"}.winter`;
const wayRole = (w, s) => wayPaving(w) ?? (s === "winter" ? winterSurface(w.surface) : UNPAVED[w.surface] ?? "surface.dirt");
const floorRole = (b) => (STONE_FLOORS.has(b.use) || b.tower ? "floor.stone" : "floor.wood");
/** A room's floor (its kind's: a kitchen's stone, a stable's dirt). */
const ROOM_FLOOR = { wood: "floor.wood", stone: "floor.stone", dirt: "surface.dirt", earth: "surface.dirt", tiles: "surface.tiles", herringbone: "surface.herringbone" };
/** A door's sill: how far it runs past the wall's faces, its worn middle's width and its edge line's, in squares. */
export const SILL = { over: 0.06, worn: 0.08, edge: 0.03 };
/** Daylight through a window: how far in it reaches and how much wider it spreads either side, its blur, its strength. */
export const WINDOW_LIGHT = { reach: 1.6, spread: 0.4, blur: 0.3, alpha: 0.32 };
/** A mine's timber prop: its posts' side and its cap beam's width, in squares. */
export const TIMBER = { post: 0.4, beam: 0.22 };
/** The widest or tallest a small piece's own canvas is made, in pixels. */
const SCRATCH_SIDE = 16384;
/** The rock around caves and dungeons laid again over itself in broad patches, each turned its own way (one off the
 * square) and drawn larger, so the tile's repeat doesn't read as a grid: turn in degrees, zoom (how much larger), the
 * patches' scale in squares, cut and soft. */
export const ROCK_AGAIN = [{ turn: 90, zoom: 1.7, scale: 3.6, cut: 0, soft: 0.45, alpha: 0.85 }, { turn: 217, zoom: 2.6, scale: 5.5, cut: 0.1, soft: 0.45, alpha: 0.75 }];
/** Broad light and dark over the rock (scale in squares), so a wide stretch of it doesn't read flat. */
export const ROCK_MOTTLE = { scale: 7, cut: 0, soft: 0.6, alpha: 0.35 };
/** The ground painted on rough squares: a plants square's leaf litter (in winter, trodden snow), rubble's gravel. */
const roughRole = (kind, s) => (kind === "rubble" ? `surface.gravel.${s}` : s === "winter" ? "ground.snow.disturbed" : `ground.forest.${s}`);
/**
 * The rough squares a layout's ground is painted on, as its Difficult Terrain regions lie (height.mjs: each square a
 * bush, a fern or loose rock stands on, on the ground floor): Map(role => [[x, y]]).
 */
export function roughCells(items, s) {
  const out = new Map();
  for (const p of items) {
    if (p.kind !== "prop" || !SQUARES.rough[p.class] || p.floor > 0 || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const x = Math.floor(p.x), y = Math.floor(p.y), role = roughRole(SQUARES.kind[SQUARES.rough[p.class]], s);
    if (!out.has(role)) out.set(role, new Map());
    out.get(role).set(`${x},${y}`, [x, y]);
  }
  return new Map([...out].map(([role, cells]) => [role, [...cells.values()]]));
}
/** A quarter's own ground (look.ground: a market's paving, a crafts quarter's dirt), or null for lush grass. */
const isQuarter = (i) => i.kind === "surface" && i.class === "quarter" && !i.lush && Array.isArray(i.poly);
const quarterRole = (q, s) => PAVING[q.surface] ?? (q.surface === "trodden" ? `surface.trodden.${s}` : s === "winter" ? winterSurface(q.surface) : UNPAVED[q.surface] ?? "surface.dirt");
/**
 * The ground's art: its own, a lighter second and a third, each in broad patches. In winter a grass ground lies under
 * snow: snow, a lighter snow, and grass showing through the snow in places.
 */
export const groundRoles = (base, s) => {
  if (base === "snow" || (s === "winter" && base === "grass")) return ["ground.snow", "ground.snow.light", "ground.snow.grassy"];
  if (base === "grass" || !GROUND_SURFACE[base]) return ["ground.grass", "ground.grass.light", "ground.grass.clover"];
  // (any other ground is that surface's art all over)
  const r = s === "winter" ? `${GROUND_SURFACE[base]}.winter` : GROUND_SURFACE[base];
  return [r, r, r];
};
/** The surface art for a ground other than grass or snow (mud is dirt). */
const GROUND_SURFACE = { dirt: "surface.dirt", mud: "surface.dirt", slush: "surface.slush", trodden: "surface.trodden", cobble: "surface.cobble", gravel: "surface.gravel", flagstone: "surface.flagstone", setts: "surface.setts", herringbone: "surface.herringbone", brick: "surface.brick", tiles: "surface.tiles" };
/** A square's ground: its paving, or bare ground as a quarter's (dirt, gravel, trodden), else flagstones. */
const plazaRole = (sq, s) => (PAVING[sq.surface] || !sq.surface || sq.surface === "paved" ? PAVING[sq.surface] ?? "surface.flagstone" : quarterRole(sq, s));
const isPlaza = (i) => i.kind === "surface" && (i.class === "square" || i.class === "plaza" || i.class === "market") && Array.isArray(i.poly);

/**
 * A battle map's furniture, each piece a tile over the map so a GM can move it: [{ role, variant, piece }], rugs
 * first.
 */
/** The noise masks laid over a big even fill, by key: from noise with no grain (noiseMask). */
const MIXED_MASKS = /^(rock-|cave-|below-|cellar-rock|vault-stone|battle-q-|square-snow|battle-snow-way|battle-ruin-snow|deck-snow|grove-snow|stands-snow|ledge-snow|battle-flood-deep)/;

/**
 * Roles painted only when a file gives them art (a cave's floor, an arena's sand): with none, nothing is drawn for them
 * and the style paints that ground its own way, so a map without the art looks as it always has.
 */
export const ART_ONLY_ROLES = ["floor.cave", "surface.sand"];

/**
 * The props a battle map can place as tiles of their own, for the GM to move, turn, resize or take away (the world's
 * Movable props setting): what's carried, driven or led. Rocks, stumps, logs, wells, statues, tracks and fires stay
 * painted, as part of the ground.
 */
export const MOVABLE_PROPS = new Set(["cart", "wagon", "sledge", "boat", "barrel", "crate", "bedroll", "tent", "horse", "mule", "ox"]);
/** The movable props that are animals: placed as tokens, not tiles (foundry/animals.mjs). */
export const ANIMAL_PROPS = new Set(["horse", "mule", "ox"]);

/**
 * A prop's size in squares, [across, along], from its art: the plan's or layout's own size, else its class's usual
 * size scaled, else its art's own (a size the plan gave is its length along its longest side). bushScale: a winter
 * hedge's bushes drawn bigger.
 */
export function propSize(p, im, bushScale = 1) {
  const bush = p.class === "bush";
  let w = Number.isFinite(p.size) ? p.size : bush ? (p.scale ?? 0.5) * bushScale : p.scale != null ? (PROP_SQUARES[p.class] ?? 0.45) * p.scale : im.width / ART_PX;
  let h = (w * im.height) / im.width;
  if (p.long && h > w) [w, h] = [(w * w) / h, w];
  return [w, h];
}

/**
 * A battle layout's movable props (MOVABLE_PROPS), each as a role and variant to place as a tile, with the elevation of
 * the ground it stands on: [{ role, variant, piece, elevation }].
 */
export function movables(layout) {
  const s = layout.season ?? "summer";
  return layout.items.filter((i) => i.kind === "prop" && MOVABLE_PROPS.has(i.class) && !i.wild && Number.isFinite(i.x)).map((p) => ({ role: propRole(p.class, s), variant: p.variant ?? 0, piece: p, elevation: levelAt(layout.items, [p.x, p.y]) }));
}

export function furniture(layout) {
  const out = [];
  for (const it of layout.items.filter((i) => i.kind === "interior")) for (const p of it.furniture ?? []) if (FURNITURE[p.f] && !FURNITURE[p.f].drawn) out.push({ role: `furn.${p.f}`, variant: p.variant ?? 0, piece: it.floor ? { ...p, floor: it.floor } : p });
  // (a building's stairs: the same flight on each of its floors; a wall's only at the ground and the walk, FA's
  // flights end to end; a round tower's are painted, not art)
  for (const st of layout.items.filter((i) => i.kind === "stairs" && !i.painted)) {
    const n = Math.max(1, Math.round((st.len ?? 3) / STAIR_DRAWN)), step = (st.len ?? 3) / n, a = (st.rot * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)];
    for (const f of stairFloors(st)) for (let k = 0; k < n; k++) {
      const off = (k - (n - 1) / 2) * step;
      out.push({ role: `furn.stairs.${st.material === "stone" || f < 0 ? "stone" : "wood"}`, variant: 0, piece: { f: "stairs", x: st.at[0] + u[0] * off, y: st.at[1] + u[1] * off, rot: st.rot + 90, variant: 0, floor: f, lock: true } });
    }
  }
  // (each light's own piece: candles, a lamp, a lantern, a torch, a lamp post, a fire)
  for (const l of layout.items.filter((i) => i.kind === "light" && i.prop && FURNITURE[i.prop.f])) out.push({ role: `furn.${l.prop.f}`, variant: l.prop.variant ?? 0, piece: l.prop });
  // (a rug first; what stands on a table last)
  const order = (f) => (FURNITURE[f].floor ? 0 : FURNITURE[f].on ? 2 : 1);
  return out.sort((a, b) => order(a.piece.f) - order(b.piece.f));
}

/**
 * The mist over a battle map's low places, each a fog tile under the tokens: [{ role, variant, x, y, size, rot, alpha
 * }] (x, y its middle, size across, in squares).
 */
export function mist(layout) {
  return layout.items.filter((i) => i.kind === "mist").map((m) => ({ role: "fog.light", variant: m.variant ?? 0, x: m.at[0], y: m.at[1], size: m.size, rot: m.rot ?? 0, alpha: m.alpha }));
}

/** The floors a flight of stairs joins: its own list, else every floor from its lowest to its highest. */
export function stairFloors(st) {
  if (Array.isArray(st.levels)) return st.levels;
  const out = [];
  for (let f = st.floors[0]; f <= st.floors[1]; f++) out.push(f);
  return out;
}

/** A battle map's floors other than the ground, lowest first (-1 a cellar, 1 and up above), each its own image. */
export function floorsOf(layout) {
  const fs = layout.items.filter((i) => (i.kind === "interior" && i.floor) || (i.sublevel && i.kind === "rock")).map((i) => i.floor);
  if (layout.items.some((i) => i.kind === "wall" && i.curtain)) fs.push(CASTLE.walk);
  return [...new Set(fs)].sort((a, b) => a - b);
}

export function rolesFor(layout) {
  const s = layout.season;
  const g = layout.items.find((i) => i.kind === "ground")?.base ?? "grass";
  const roles = new Set([...groundRoles(g, s), `surface.trodden.${s}`, `surface.dirt.${s}`, "stone.curb", "floor.wood", "floor.stone", "wood.fence", `stone.rough.${s}`]);
  for (const i of layout.items) {
    if (i.kind === "way" && !i.faint) roles.add(wayRole(i, s));
    if (isPlaza(i)) roles.add(plazaRole(i, s));
    if (isQuarter(i)) roles.add(PAVING[i.surface] ? `surface.trodden.${s}` : quarterRole(i, s));
    if (i.kind === "surface" && i.garden) roles.add(`surface.dirt.${s}`);
    if (i.kind === "water") roles.add(i.frozen ? "water.ice" : `water.${i.class}`);
    if (i.kind === "water" && !i.frozen) roles.add(`surface.bed.${s}`);
    if (i.kind === "water" && i.shelves?.length) for (const r of ["water.ice", "water.ice.cracked", "overlay.snow", "edge.ice.winter", "prop.floe", "prop.icechunk", "prop.foam"]) roles.add(r);
    if (i.kind === "crossing" && i.class !== "ford") roles.add(s === "winter" && i.class === "bridge" ? "surface.flagstone.winter" : "surface.flagstone");
    if (i.kind === "building") {
      roles.add(`roof.${i.roof}.${s}`);
      if (i.chimney) roles.add("chimney.stone");
      if (s === "winter") roles.add("overlay.snow");
      if (i.roofStyle === "flat" || i.roofStyle === "mansard") roles.add(i.flatRoof === "wood" ? `roof.flat.wood.${s}` : `roof.flat.${s}`);
    }
    if (i.kind === "tree") roles.add(treeRole(i, s));
    // (a castle's masonry is painted, from the rough stone: no wall art)
    if (i.kind === "shell" && i.material !== "masonry") { roles.add(`wall.${i.material}`); if (i.walls.some((w) => w.type === "window")) roles.add("window.small"); }
    if (i.kind === "wall" && i.curtain) roles.add("surface.flagstone");
    if (i.kind === "interior" && i.roof) roles.add("surface.flagstone");
    if (i.kind === "interior" && i.arena) for (const r of ["surface.flagstone", "floor.stone", "floor.wood", `stone.rough.${s}`, `surface.trodden.${s}`, "surface.sand"]) roles.add(r);
    if (i.kind === "dock" && Array.isArray(i.edge)) roles.add(i.material === "wood" ? "floor.wood" : "surface.flagstone");
    if (i.kind === "interior") {
      if (i.material !== "masonry") roles.add(`wall.${i.material}`);
      for (const r of i.rooms) if (r.floor !== "rock") roles.add(ROOM_FLOOR[r.floor] ?? "floor.wood");
      for (const f of i.furniture) if (!FURNITURE[f.f]?.drawn) roles.add(`furn.${f.f}`);
    }
    if (i.kind === "light" && i.prop && FURNITURE[i.prop.f]) roles.add(`furn.${i.prop.f}`);
    if (i.kind === "stairs" && !i.painted) { roles.add(`furn.stairs.${i.material === "stone" ? "stone" : "wood"}`); if (i.floors[0] < 0) roles.add("furn.stairs.stone"); }
    if (i.kind === "interior" && i.outer && i.material !== "masonry") { roles.add(`wall.${i.material}`); if (i.outer.some((w) => w.type === "window")) roles.add("window.small"); }
    if (i.kind === "mist") roles.add("fog.light");
    if (i.kind === "boundary" && i.class === "fence") roles.add("fence.wood");
    if (i.kind === "wall" && i.class === "stone") { roles.add(i.parapet ? "fence.stone.slate" : "fence.stone"); if (s === "winter") roles.add("strip.snow.cap"); }
    if (i.kind === "wall" && i.class === "palisade") roles.add("wood.stake");
    if (i.kind === "level" && i.bed) roles.add(`surface.bed.${s}`);
    if (i.kind === "edge") {
      if (i.style === "slope") roles.add(s === "winter" ? "edge.slope.winter" : "edge.grass");
      if (i.style === "cliff") { roles.add(`edge.face.${i.rock}.${s}`); roles.add(`edge.top.${i.rock}.${s}`); roles.add(`edge.foot.${i.rock}`); }
      if (i.style === "bank") roles.add(bankRole(i.rock, s));
      if (s === "winter" && i.style !== "slope") { roles.add("strip.snow.drift"); roles.add("strip.snow.thin"); }
      // (a winter drop's lower tiers, bare of snow)
      if (s === "winter" && i.style === "cliff") roles.add(`edge.face.${i.rock}.autumn`);
      if (s === "winter" && i.style === "bank") roles.add(bankRole(i.rock, "autumn"));
    }
    if (i.kind === "tree" && i.wild && s !== "winter") roles.add(`ground.forest.${s}`);
    if (i.kind === "prop" && SQUARES.rough[i.class] && !(i.floor > 0)) roles.add(roughRole(SQUARES.kind[SQUARES.rough[i.class]], s));
    if (i.kind === "tether") roles.add("strip.rope");
    if (i.kind === "flood") roles.add("water.pond");
    if (i.kind === "prop" && i.class === "fountain") roles.add(s === "winter" ? "water.ice" : "water.pond");
    if (i.kind === "surface" && i.class === "park" && i.basin) roles.add(s === "winter" ? "water.ice" : "water.pond");
    if (i.kind === "track") roles.add("prop.minecart.summer");
    if (i.kind === "spoil") roles.add("surface.gravel.summer");
    if (i.kind === "rock") { roles.add("stone.rough.summer"); if (i.style === "cave" || i.rough) { roles.add("floor.cave"); roles.add("surface.dirt.summer"); } else roles.add("floor.stone"); }
    if (i.kind === "ditch") roles.add(s === "winter" ? "ground.snow.disturbed" : `surface.dirt.${s}`);
    if (i.kind === "reed") roles.add("prop.reeds");
    if (i.kind === "lily") roles.add("prop.lily");
    if (i.kind === "prop" && i.class !== "fountain") roles.add(i.class === "bush" ? bushRole(s) : propRole(i.class, s));
    // (a paved street's worn path past a dead end: trodden snow in winter)
    if (i.kind === "way" && !i.faint && s === "winter" && wayPaving(i)) roles.add("ground.snow.disturbed");
    if (i.kind === "way" && !i.faint && s === "winter" && !wayPaving(i)) { roles.add("ground.snow.disturbed"); roles.add("strip.snow.trail"); roles.add(i.width >= 1.6 ? "strip.track.wheel" : "prop.tracks.winter"); }
  }
  if (s === "winter") { roles.add("ground.snow.rocky"); roles.add("overlay.frost"); }
  return [...roles];
}

/**
 * Paints the window [x0, y0] .. [x0 + W/pp, y0 + H/pp] of the map's ground.
 * ctx: { g: the tile's 2d context, mask and blur: same-size scratch canvases, W, H (px), x0, y0 (squares), pp (px a square),
 *        layout, art(role, variant) -> ImageBitmap | null, progress(pct, label) }
 */
export function paint(ctx) {
  // (a dungeon's levels: each painted as a map of its own, from its own items)
  if (ctx.layout.items.some((i) => i.sublevel)) ctx = { ...ctx, layout: levelView(ctx.layout, ctx.floor ?? 0), floor: 0 };
  aim(ctx.layout);
  const brush = brushOf(ctx);
  try {
    if (ctx.floor) { brush.paintFloor(ctx.floor); glowPass(brush, ctx.floor); return; }
    for (const pass of PASSES) pass(brush);
  } finally { brush.release(); }
}

/**
 * A dungeon level's own layout to paint (floor 0 its first level; -1 and down its deeper ones, their items sublevel or on
 * that floor): the
 * level's items on the ground floor, the rest left out; the same object for the same layout and floor.
 */
const views = new WeakMap();
export function levelView(L, f) {
  let byFloor = views.get(L);
  if (!byFloor) views.set(L, (byFloor = new Map()));
  // (a deeper level's items: its own, marked sublevel, and what the layout put on its floor after, as its candles' light)
  const below = (i) => i.sublevel || i.floor < 0;
  if (!byFloor.has(f)) byFloor.set(f, { ...L, items: L.items.filter((i) => (below(i) ? i.floor === f : f === 0 || i.kind === "ground")).map((i) => (below(i) ? { ...i, floor: 0, sublevel: false } : i)) });
  return byFloor.get(f);
}

/**
 * What every pass of the ground's painting shares: the tile and its scratch canvases, the map's units, the art, and the
 * drawing helpers. g is the canvas drawn on now (a pass may draw a while on a layer of its own: setG).
 */
function brushOf(ctx) {
  const { mask, W, H, x0, y0, pp, layout: L, art, progress = () => {} } = ctx;
  // (the map's canvas, or for a while a layer of its own to be laid over it softened)
  let g = ctx.g;
  const q = mask.getContext("2d");
  const bq = ctx.blur?.getContext("2d") ?? null;
  const s = L.season;
  const X = (x) => (x - x0) * pp, Y = (y) => (y - y0) * pp;
  /** A number from 0 to 1 for a place on the map (and a key), the same in every tile. */
  // (a seed in words as a number)
  const seedN = seedNumber(L);
  const hashHere = (a, b, k = 0) => hashAt(a, b, k, seedN);
  /**
   * A clip around a piece drawn turned about its middle (w by h squares), so its shadow is worked out only near it
   * (shadows are slow).
   */
  const clipNear = (w, h) => { const r = (Math.hypot(w, h) / 2 + 0.6) * pp; g.beginPath(); g.rect(-r, -r, 2 * r, 2 * r); g.clip(); };
  const items = (kind, cls) => L.items.filter((i) => i.kind === kind && (cls === undefined || i.class === cls));

  /** A fill for a role: its art at true scale as a map-anchored pattern (turned rot degrees), else its plain color. */
  const tex = (role, variant = 0, rot = 0, zoom = 1) => {
    const im = art(role, variant);
    if (!im) return fallbackColor(role);
    const p = g.createPattern(im, "repeat");
    p.setTransform(new DOMMatrix().translate(-x0 * pp, -y0 * pp).rotate(rot).scale((pp / ART_PX) * zoom));
    return p;
  };
  const path = (k, pts) => { k.beginPath(); pts.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); };
  const poly = (k, pts) => { path(k, pts); k.closePath(); };
  const stroke = (k, pts, w, cap = "round") => { k.lineCap = cap; k.lineJoin = "round"; k.lineWidth = w * pp; path(k, pts); k.stroke(); };

  /**
   * Noise thresholded into a soft mask over this tile: opaque where it's above t, fading over softness. Sampled every
   * eighth pixel on a lattice anchored to the map, so every tile samples the same points. The masks laid over a big
   * even fill (rock, paving, snow) take noise with no grain (MIXED_MASKS): the plain lattice's runs in diagonal bands,
   * which show there. Returns { canvas, x, y, w, h }.
   */
  const noiseMask = (key, scale, t, softness) => {
    const n = makeNoise(L.seed ?? 1, key, { scale, octaves: 3, mixed: MIXED_MASKS.test(key) });
    const f = 8, ox = Math.floor((x0 * pp) / f), oy = Math.floor((y0 * pp) / f);
    const w = Math.ceil(W / f) + 2, h = Math.ceil(H / f) + 2;
    const c = new OffscreenCanvas(w, h), k = c.getContext("2d"), im = k.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const v = n(((ox + i) * f) / pp, ((oy + j) * f) / pp);
      im.data[(j * w + i) * 4 + 3] = Math.max(0, Math.min(1, (v - t) / softness + 0.5)) * 255;
    }
    k.putImageData(im, 0, 0);
    return { canvas: c, x: ox * f - x0 * pp, y: oy * f - y0 * pp, w: w * f, h: h * f };
  };

  // The tile's window in squares; what lies wholly outside it (with room for its blur) is skipped
  const wx1 = x0 + W / pp, wy1 = y0 + H / pp;
  const bboxOf = (pts) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
  const meets = ([a, b, c, d], pad) => a - pad < wx1 && c + pad > x0 && b - pad < wy1 && d + pad > y0;
  /** Canvases of exactly w by h pixels for a small piece (two: the shape and its blur), kept while the size repeats, the
   * one before let go (shrunk to a pixel) when it doesn't; none wider or taller than SCRATCH_SIDE px (a browser's canvas
   * limit is about twice that). */
  const scratch = [null, null];
  const scratchFor = (i, w, h) => {
    if (!scratch[i] || scratch[i].c.width !== w || scratch[i].c.height !== h) { if (scratch[i]) scratch[i].c.width = scratch[i].c.height = 1; const c = new OffscreenCanvas(w, h); scratch[i] = { c, k: c.getContext("2d") }; }
    return scratch[i];
  };
  /** The box around some boxes, grown by pad squares. */
  const boxAround = (boxes, pad = 0) => boxes.length ? [Math.min(...boxes.map((b) => b[0])) - pad, Math.min(...boxes.map((b) => b[1])) - pad, Math.max(...boxes.map((b) => b[2])) + pad, Math.max(...boxes.map((b) => b[3])) + pad] : null;

  /**
   * Draws shapes into the mask, blurs it (blur in squares), cuts it by a noise mask, fills it and lays it on the map
   * at alpha. Only the mask is blurred, so the texture stays sharp. box: [x0, y0, x1, y1] in squares bounding the
   * shapes, so only that part of the tile is worked on (nothing when it misses the tile); within: a ring the fill is kept
   * inside.
   */
  const soft = (shape, fill, { blur = 0, alpha = 1, noise: noiseIn = null, op = "source-over", box = null, lift = 0, gain = 1, rag = null, within = null } = {}) => {
    let rx = 0, ry = 0, rw = W, rh = H, ux = 0, uy = 0, uw = W, uh = H;
    if (box) {
      const m = blur * pp * 3 + 2;
      // (the piece's whole box, cut to the map, as the whole map's own canvas cuts it)
      const [MW, MH] = L.size?.squares ?? [Infinity, Infinity];
      ux = Math.max(Math.floor(X(0)), Math.floor(X(box[0]) - m)); uy = Math.max(Math.floor(Y(0)), Math.floor(Y(box[1]) - m));
      uw = Math.min(Math.ceil(X(MW)), Math.ceil(X(box[2]) + m)) - ux; uh = Math.min(Math.ceil(Y(MH)), Math.ceil(Y(box[3]) + m)) - uy;
      rx = Math.max(0, ux); ry = Math.max(0, uy);
      rw = Math.min(W, ux + uw) - rx; rh = Math.min(H, uy + uh) - ry;
      if (rw <= 0 || rh <= 0) return;
    }
    // (a noise mask may come as a function, made only once the fill is known to reach the tile)
    const noise = typeof noiseIn === "function" ? noiseIn() : noiseIn;
    // A small piece is worked on canvases of its own size (drawn in the tile's coordinates through a shift): drawing
    // from a canvas, or blurring on one, costs as much as the whole canvas, so the tile's own mask is kept for big ones.
    // Its whole box on the map is worked, past the tile's edges too, so its blur at a tile's edge comes out as on the whole
    // map (and for that, a piece crossing the tile's edge is worked this way up to twice the tile's size). px, py: where
    // the tile's part of the piece lies on the canvas worked on.
    const crosses = ux < 0 || uy < 0 || ux + uw > W || uy + uh > H;
    let k, out, px = rx, py = ry;
    if (bq && uw * uh * (crosses ? 0.5 : 4) < W * H && uw <= SCRATCH_SIDE && uh <= SCRATCH_SIDE) {
      const a = scratchFor(0, uw, uh);
      a.k.setTransform(1, 0, 0, 1, 0, 0); a.k.globalCompositeOperation = "source-over"; a.k.globalAlpha = 1; a.k.filter = "none";
      a.k.clearRect(0, 0, uw, uh);
      a.k.setTransform(1, 0, 0, 1, -ux, -uy);
      a.k.fillStyle = "#000"; a.k.strokeStyle = "#000";
      shape(a.k);
      k = a.k; out = a.c;
      if (blur) {
        const b = scratchFor(1, uw, uh);
        b.k.setTransform(1, 0, 0, 1, 0, 0); b.k.globalCompositeOperation = "copy"; b.k.globalAlpha = 1; b.k.filter = `blur(${blur * pp}px)`;
        b.k.drawImage(a.c, 0, 0);
        b.k.filter = "none"; b.k.globalCompositeOperation = "source-over";
        b.k.setTransform(1, 0, 0, 1, -ux, -uy);
        k = b.k; out = b.c;
      }
      px = rx - ux; py = ry - uy;
    } else {
      q.setTransform(1, 0, 0, 1, 0, 0);
      q.globalCompositeOperation = "source-over"; q.globalAlpha = 1; q.filter = "none";
      q.clearRect(rx, ry, rw, rh);
      q.fillStyle = "#000"; q.strokeStyle = "#000";
      if (blur && !bq) q.filter = `blur(${blur * pp}px)`;
      shape(q);
      q.filter = "none";
      k = q; out = mask;
      if (blur && bq) {
        bq.setTransform(1, 0, 0, 1, 0, 0);
        bq.globalCompositeOperation = "source-over"; bq.globalAlpha = 1;
        bq.clearRect(rx, ry, rw, rh);
        bq.filter = `blur(${blur * pp}px)`;
        bq.drawImage(mask, rx, ry, rw, rh, rx, ry, rw, rh);
        bq.filter = "none";
        k = bq; out = ctx.blur;
      }
    }
    // (a noise mask is made for one fill: let go once it's drawn)
    if (noise) { k.globalCompositeOperation = "destination-in"; k.imageSmoothingEnabled = true; k.drawImage(noise.canvas, noise.x, noise.y, noise.w, noise.h); noise.canvas.width = noise.canvas.height = 1; }
    if (rag) ragEdge(k, rx, ry, rw, rh, rag === true ? {} : rag, px, py);
    // (kept within a polygon, cut in the mask: cheaper than clipping the map, which costs its whole canvas a draw)
    if (within) { k.globalCompositeOperation = "destination-in"; k.beginPath(); sub(k, within); k.fillStyle = "#000"; k.fill(); }
    k.globalCompositeOperation = "source-in";
    k.fillStyle = fill;
    k.fillRect(rx, ry, rw, rh);
    k.globalCompositeOperation = "source-over";
    if (lift) heightBlend(k, px, py, rw, rh, lift, gain);
    g.save();
    g.globalAlpha = alpha;
    g.globalCompositeOperation = op;
    g.drawImage(out, px, py, rw, rh, rx, ry, rw, rh);
    g.restore();
  };
  /**
   * Fine noise over this tile, from -1 to 1, sampled every f pixels on a lattice anchored to the map so every tile
   * samples the same points; kept for the tile, one for each key and scale. Returns { data, w, h, f, x, y } (x, y: where
   * the lattice's first point lies in the tile's pixels).
   */
  const fields = new Map();
  const noiseField = (key, scale) => {
    const id = `${key}|${scale}`;
    if (fields.has(id)) return fields.get(id);
    const n = makeNoise(L.seed ?? 1, key, { scale, octaves: 3 });
    const f = Math.max(2, Math.min(8, Math.round(pp / 25))), ox = Math.floor((x0 * pp) / f), oy = Math.floor((y0 * pp) / f);
    const w = Math.ceil(W / f) + 3, h = Math.ceil(H / f) + 3, data = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = Math.max(-1, Math.min(1, n(((ox + i) * f) / pp, ((oy + j) * f) / pp)));
    const out = { data, w, h, f, x: ox * f - x0 * pp, y: oy * f - y0 * pp };
    fields.set(id, out);
    return out;
  };
  /**
   * A soft mask's edge made ragged: each pixel's alpha moved by fine noise (and sharpened by gain), most at the
   * middle of the soft band and not at all where it's solid or empty, so the boundary wanders at the scale of a
   * footprint instead of fading evenly, and no speck is thrown far out into the blur's faint tail. The noise is read
   * from its lattice (bilinear), anchored to the map, so every tile agrees.
   */
  const ragEdge = (k, rx, ry, rw, rh, { key = "battle-rag", scale = BLEND.rag.scale, amount = BLEND.rag.amount, gain = BLEND.rag.gain } = {}, px = rx, py = ry) => {
    if (rw <= 0 || rh <= 0) return;
    const fl = noiseField(key, scale), { data: nd, w: fw, h: fh, f } = fl;
    let im;
    try { im = k.getImageData(px, py, rw, rh); } catch { return; }
    const d = im.data;
    for (let j = 0; j < rh; j++) {
      const v0 = (ry + j - fl.y) / f, jy = Math.max(0, Math.min(fh - 2, Math.floor(v0))), ty = v0 - jy;
      for (let i = 0; i < rw; i++) {
        const q = (j * rw + i) * 4, a = d[q + 3];
        if (a === 0 || a === 255) continue;
        const u0 = (rx + i - fl.x) / f, ix = Math.max(0, Math.min(fw - 2, Math.floor(u0))), tx = u0 - ix, b = jy * fw + ix;
        const n = (nd[b] * (1 - tx) + nd[b + 1] * tx) * (1 - ty) + (nd[b + fw] * (1 - tx) + nd[b + fw + 1] * tx) * ty;
        const t = a / 255, v = (t - 0.5) * gain + n * 0.5 * amount * 4 * t * (1 - t) + 0.5;
        d[q + 3] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255;
      }
    }
    k.putImageData(im, px, py);
  };
  /**
   * Height blending over a filled layer whose alpha is the soft mask: each pixel's alpha moved by the art's
   * brightness there, so along the soft edge the bright, raised parts show first. Solid and empty areas are
   * unchanged.
   */
  const heightBlend = (k, rx, ry, rw, rh, lift, gain) => {
    if (rw <= 0 || rh <= 0) return;
    let im;
    try { im = k.getImageData(rx, ry, rw, rh); } catch { return; }
    const d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0 || a === 255) continue;
      const lum = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;
      const v = (a / 255 - 0.5) * gain + (lum - 0.5) * lift + 0.5;
      d[i + 3] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255;
    }
    k.putImageData(im, rx, ry);
  };
  /**
   * Snow along the top of low stone walls (FA has no snowy stone fence): a soft strip down the middle, broken by
   * noise.
   */
  const snowCap = (list) => {
    const C = BLEND.winter.cap, cap = s === "winter" && list.length ? art("strip.snow.cap", C.variant) : null;
    if (!cap) return;
    const layer = new OffscreenCanvas(W, H), g0 = g;
    g = layer.getContext("2d");
    try { for (const w of list) stripPath(cap, w.path, (w.path[0][0] * 0.37) % 1, false, { width: C.width }); } finally { g = g0; }
    const n = noiseMask("battle-cap", C.scale, C.cut, C.soft), lg = layer.getContext("2d");
    lg.globalCompositeOperation = "destination-in"; lg.imageSmoothingEnabled = true; lg.drawImage(n.canvas, n.x, n.y, n.w, n.h);
    g.save(); g.globalAlpha = C.alpha; g.drawImage(layer, 0, 0); g.restore();
    // (the layer and the mask let go at once: a map-sized canvas each)
    layer.width = layer.height = 1;
    n.canvas.width = n.canvas.height = 1;
  };
  /** A crisp fill straight onto the map. */
  const fill = (shape, style, alpha = 1) => { g.save(); g.globalAlpha = alpha; g.fillStyle = style; g.strokeStyle = style; shape(g); g.restore(); };
  /**
   * A path art strip (FA's "_Path" art: a band along the middle of a 200 px tall image) laid from a to b, its pattern
   * starting at a so tiles agree, carried ext0 and ext1 squares past each end.
   */
  const stripPatterns = new Map();
  const strip = (im, a, b, ext0 = 0, ext1 = 0, phase = 0, { width = null, clip = null, flip = false } = {}) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L < 1e-3) return;
    g.save();
    if (clip) { poly(g, clip); g.clip(); }
    // (width: the band's thickness in squares, the art stretched across to it; else the art's own)
    const band = bandOf(im), ky = width ? (width * ART_PX) / band.h : 1;
    g.translate(X(a[0]), Y(a[1])); g.rotate(Math.atan2(dy, dx)); g.scale(pp / ART_PX, (pp / ART_PX) * ky * (flip ? -1 : 1));
    // (one pattern for each image: a map has hundreds of wall pieces)
    let p = stripPatterns.get(im);
    if (!p) stripPatterns.set(im, (p = g.createPattern(im, "repeat-x")));
    p.setTransform(new DOMMatrix().translate(-phase * ART_PX, -band.mid));
    g.fillStyle = p;
    g.fillRect(-ext0 * ART_PX, -band.mid, (L + ext0 + ext1) * ART_PX, im.height);
    g.restore();
  };
  /**
   * A path art strip laid along a path, one piece a stretch, each cut at its ends on the line halfway between
   * stretches (a miter), so pieces meet cleanly on a bend.
   */
  const stripPath = (im, path0, phase = 0, flip = false, { width = null } = {}) => {
    // (a point given twice in a row is a step of no length, which has no way along it: given once)
    const path = path0.filter((p, i) => !i || Math.hypot(p[0] - path0[i - 1][0], p[1] - path0[i - 1][1]) > 1e-4), n = path.length;
    if (n < 2) return;
    const half = ((width ? width * ART_PX : im.height) / ART_PX) * 1.2;
    const dir = (i) => { const a = path[i], b = path[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
    // (the cut at each point: the line through it halfway between the stretches either side, as long as the art is tall)
    const cut = (i) => {
      const d0 = dir(Math.max(0, i - 1)), d1 = dir(Math.min(n - 2, i)), m = [d0[0] + d1[0], d0[1] + d1[1]], L = Math.hypot(m[0], m[1]);
      const u = L < 1e-6 ? d1 : [m[0] / L, m[1] / L], nrm = [-u[1], u[0]], k = 1 / Math.max(0.35, u[0] * d1[0] + u[1] * d1[1]);
      return [[path[i][0] + nrm[0] * half * k, path[i][1] + nrm[1] * half * k], [path[i][0] - nrm[0] * half * k, path[i][1] - nrm[1] * half * k]];
    };
    let t = phase, c0 = cut(0);
    for (let i = 1; i < n; i++) {
      const c1 = cut(i);
      strip(im, path[i - 1], path[i], 0.6, 0.6, t, { flip, width, clip: [c0[0], c1[0], c1[1], c0[1]] });
      t += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      c0 = c1;
    }
  };
  /** A rectangle w by d squares around cx, cy, turned rot degrees, as a polygon on the map (so a pattern stays anchored). */
  const rectAt = (cx, cy, w, d, rot) => {
    const a = (rot * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx + ((u * w) / 2) * c - ((v * d) / 2) * sn, cy + ((u * w) / 2) * sn + ((v * d) / 2) * c]);
  };

  const ground = L.items.find((i) => i.kind === "ground");
  const gb = ground?.base ?? "grass";
  // (a quay's way is paved by the docks pass, with its curb and bollards)
  const ways = items("way").filter((w) => !w.faint && Array.isArray(w.path) && w.path.length >= 2).map(toWall).map((w) => ({ w, bb: bboxOf(w.path) })).filter(({ w, bb }) => meets(bb, (w.width ?? 1) / 2 + 2)).map(({ w }) => w);
  // (each as far as its shadow reaches: a very tall one's shadow can come onto a tile from farther off)
  const feet = items("building").map((b) => { const f = footprint(b); return { b, f, bb: bboxOf(f) }; }).filter(({ b, bb }) => meets(shadowBox(bb, shadowLen(b)), 6));

  // Castle works, painted from dressed stone: a curtain wall's top (the walk between its parapet's merlons and its
  // inner edge), each tower's or gatehouse's masonry ring (doors and arrow slits cut through it) and a round tower's
  // stairs
  const curtains = items("wall").filter((w) => w.curtain && meets(bboxOf(w.path), (w.thickness ?? 2) + 1));
  const dark = "rgba(22,20,18,0.85)";
  const line = (k, pts, w) => { k.lineCap = "butt"; k.lineJoin = "miter"; k.lineWidth = w * pp; path(k, pts); k.stroke(); };
  // (a closed ring added to the path being built, so several make one shape: a ring with a hole, or many blocks)
  const sub = (k, pts) => { pts.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); k.closePath(); };
  function wallTops(list) {
    if (!list.length) return;
    const [ml, md, me] = CASTLE.merlon;
    for (const w of list) {
      const T = w.thickness ?? 2.4, side = w.side ?? 1;
      fill((k) => line(k, w.path, T), tex("stone.curb"));
      fill((k) => line(k, w.path, T), "rgb(20,18,16)", MASONRY_SHADE);
      fill((k) => line(k, offsetPath(w.path, (-side * md) / 2), T - md - 0.14), tex("surface.flagstone"), 0.9);
      // (the merlons along its face: blocks with gaps between)
      const blocks = [];
      for (let i = 1; i < w.face.length; i++) {
        const a = w.face[i - 1], b = w.face[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.2) continue;
        const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
        let n = [-u[1], u[0]];
        const bm = w.back[Math.min(i, w.back.length - 1)];
        if (n[0] * (bm[0] - a[0]) + n[1] * (bm[1] - a[1]) < 0) n = [-n[0], -n[1]];
        for (let t = 0.15; t + ml <= L - 0.05; t += me) {
          const p0 = [a[0] + u[0] * t, a[1] + u[1] * t], p1 = [a[0] + u[0] * (t + ml), a[1] + u[1] * (t + ml)];
          blocks.push([p0, p1, [p1[0] + n[0] * md, p1[1] + n[1] * md], [p0[0] + n[0] * md, p0[1] + n[1] * md]]);
        }
      }
      fill((k) => { k.beginPath(); for (const q of blocks) sub(k, q); k.fill(); }, tex("stone.curb"));
      fill((k) => { k.beginPath(); for (const q of blocks) sub(k, q); k.fill(); }, "rgb(20,18,16)", MASONRY_SHADE * 0.6);
      fill((k) => { k.lineWidth = 0.05 * pp; for (const q of blocks) { poly(k, q); k.stroke(); } }, dark, 0.7);
      fill((k) => { line(k, w.face, 0.07); line(k, w.back, 0.07); }, dark);
    }
  }
  function masonry(foot, inner, walls, T) {
    if (!foot || !inner) return;
    fill((k) => { k.beginPath(); sub(k, foot); sub(k, inner); k.fill("evenodd"); }, tex("stone.curb"));
    fill((k) => { k.beginPath(); sub(k, foot); sub(k, inner); k.fill("evenodd"); }, "rgb(20,18,16)", MASONRY_SHADE);
    for (const w of walls ?? []) {
      const n = w.inward ?? [0, 0], h = T / 2 + 0.03;
      // (a door's gap, a doorway its door gone from, a breach: open through the stone)
      if (w.type === "door" || w.type === "doorway" || w.type === "breach" || w.type === "opening") fill((k) => { poly(k, [[w.a[0] - n[0] * h, w.a[1] - n[1] * h], [w.b[0] - n[0] * h, w.b[1] - n[1] * h], [w.b[0] + n[0] * h, w.b[1] + n[1] * h], [w.a[0] + n[0] * h, w.a[1] + n[1] * h]]); k.fill(); }, tex("floor.stone"));
      else if (w.type === "window") {
        // (an arrow slit: a dark slot through the wall, splayed a little wider inside)
        const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1, t = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L];
        const o = [m[0] - n[0] * h, m[1] - n[1] * h], i = [m[0] + n[0] * h, m[1] + n[1] * h];
        fill((k) => { poly(k, [[o[0] - t[0] * 0.06, o[1] - t[1] * 0.06], [o[0] + t[0] * 0.06, o[1] + t[1] * 0.06], [i[0] + t[0] * 0.14, i[1] + t[1] * 0.14], [i[0] - t[0] * 0.14, i[1] - t[1] * 0.14]]); k.fill(); }, "rgb(30,28,26)");
      }
    }
    fill((k) => { k.lineWidth = 0.07 * pp; k.lineJoin = "miter"; poly(k, foot); k.stroke(); poly(k, inner); k.stroke(); }, dark);
  }
  function curlStairs(st) {
    const { c, r0, r1, a0, a1, steps } = st.curl;
    const rad = (d) => (d * Math.PI) / 180;
    fill((k) => { poly(k, st.box); k.fill(); }, tex("stone.curb"));
    // (each step a little lighter going up)
    // (an outside stair that climbs the other way around, its foot at a1, shaded from there)
    const down = st.curl.up === -1;
    for (let k2 = 0; k2 < steps; k2++) {
      const t0 = rad(a0 + ((a1 - a0) * k2) / steps), t1 = rad(a0 + ((a1 - a0) * (k2 + 1)) / steps);
      fill((k) => { k.beginPath(); k.arc(X(c[0]), Y(c[1]), r1 * pp, t0, t1); k.arc(X(c[0]), Y(c[1]), r0 * pp, t1, t0, true); k.closePath(); k.fill(); }, "rgb(16,14,12)", 0.04 * (down ? k2 + 1 : steps - k2));
    }
    fill((k) => {
      k.lineWidth = 0.05 * pp;
      for (let k2 = 1; k2 < steps; k2++) { const t = rad(a0 + ((a1 - a0) * k2) / steps); k.beginPath(); k.moveTo(X(c[0] + r0 * Math.cos(t)), Y(c[1] + r0 * Math.sin(t))); k.lineTo(X(c[0] + r1 * Math.cos(t)), Y(c[1] + r1 * Math.sin(t))); k.stroke(); }
      poly(k, st.box); k.stroke();
    }, dark, 0.8);
  }
  const curls = (f) => items("stairs").filter((st) => st.curl && stairFloors(st).includes(f) && meets(bboxOf(st.box), 1));

  /**
   * A tower's drawn pieces (and a stage): a lighthouse's great lamp, brass around a glowing lens; a belfry's bell from
   * above, its yoke across it; a wizard's telescope on its tripod; a summoning circle chalked on the floor; a stage's
   * raised boards. woodV: the floor's wood variant.
   */
  function drawnPieces(list, woodV = 0) {
    for (const f of list.filter((x) => FURNITURE[x.f]?.drawn)) {
      const [aw, ah] = FURNITURE[f.f].body, c = [f.x, f.y], a = ((f.rot ?? 0) * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]];
      const at = (s, t) => [c[0] + u[0] * s + v[0] * t, c[1] + u[1] * s + v[1] * t];
      const circ = (k, p, r) => { k.beginPath(); k.arc(X(p[0]), Y(p[1]), r * pp, 0, 2 * Math.PI); };
      if (f.f === "stage" || f.f === "stage.small") {
        const box = rectAt(f.x, f.y, aw, ah, f.rot);
        soft((k) => { poly(k, box.map(([x, y]) => [x + SHADOW[0] * 0.11, y + SHADOW[1] * 0.11])); k.fill(); }, "rgb(16,24,40)", { blur: 0.12, alpha: 0.5, box: shadowBox(bboxOf(box), 0.2) });
        fill((k) => { poly(k, box); k.fill(); }, tex("floor.wood", woodV + 1, f.rot + 90));
        fill((k) => { k.lineWidth = 0.08 * pp; poly(k, box); k.stroke(); }, "rgba(40,28,18,0.8)");
      } else if (f.f === "circle") {
        // (two rings with runes between, a star inside, pale chalk worn in places)
        fill((k) => { k.lineWidth = 0.07 * pp; circ(k, c, aw / 2); k.stroke(); circ(k, c, aw / 2 - 0.28); k.stroke(); }, "rgba(232,226,214,0.75)");
        fill((k) => {
          k.lineWidth = 0.05 * pp; k.beginPath();
          for (let i = 0; i <= 5; i++) { const t = a + (i * 4 * Math.PI) / 5 - Math.PI / 2, p = [c[0] + Math.cos(t) * (aw / 2 - 0.3), c[1] + Math.sin(t) * (aw / 2 - 0.3)]; i ? k.lineTo(X(p[0]), Y(p[1])) : k.moveTo(X(p[0]), Y(p[1])); }
          k.stroke();
          for (let i = 0; i < 12; i++) { const t = a + (i * Math.PI) / 6, p = [c[0] + Math.cos(t) * (aw / 2 - 0.14), c[1] + Math.sin(t) * (aw / 2 - 0.14)]; k.beginPath(); k.arc(X(p[0]), Y(p[1]), 0.045 * pp, 0, 2 * Math.PI); k.fill(); }
        }, "rgba(232,226,214,0.6)");
      } else if (f.f === "lamp.great") {
        soft((k) => { circ(k, c, aw / 2 + 0.5); k.fill(); }, "rgb(255,226,150)", { blur: 0.4, alpha: 0.45 });
        fill((k) => { circ(k, c, aw / 2); k.fill(); }, "rgb(150,112,52)");
        fill((k) => { circ(k, c, aw / 2 - 0.16); k.fill(); }, "rgb(255,236,170)");
        fill((k) => { k.lineWidth = 0.04 * pp; for (let i = 0; i < 8; i++) { const t = a + (i * Math.PI) / 4; k.beginPath(); k.moveTo(X(c[0]), Y(c[1])); k.lineTo(X(c[0] + Math.cos(t) * (aw / 2 - 0.16)), Y(c[1] + Math.sin(t) * (aw / 2 - 0.16))); k.stroke(); } }, "rgba(170,130,60,0.7)");
        fill((k) => { circ(k, c, 0.22); k.fill(); }, "rgb(255,252,236)");
        fill((k) => { k.lineWidth = 0.06 * pp; circ(k, c, aw / 2); k.stroke(); }, "rgba(60,42,18,0.9)");
      } else if (f.f === "bell") {
        // (its frame's beam across, the bell's mouth from above: bronze darkening to its crown)
        fill((k) => { poly(k, [at(-aw / 2 - 0.35, -0.16), at(aw / 2 + 0.35, -0.16), at(aw / 2 + 0.35, 0.16), at(-aw / 2 - 0.35, 0.16)]); k.fill(); }, tex("floor.wood", woodV + 3, f.rot ?? 0));
        soft((k) => { circ(k, [c[0] + SHADOW[0] * 0.15, c[1] + SHADOW[1] * 0.15], aw / 2); k.fill(); }, "rgb(16,24,40)", { blur: 0.15, alpha: 0.5 });
        for (const [rr, col] of [[aw / 2, "rgb(122,86,40)"], [aw / 2 - 0.12, "rgb(168,124,58)"], [aw * 0.3, "rgb(140,100,46)"], [aw * 0.14, "rgb(96,66,30)"]]) fill((k) => { circ(k, c, rr); k.fill(); }, col);
        fill((k) => { k.lineWidth = 0.05 * pp; circ(k, c, aw / 2); k.stroke(); }, "rgba(40,26,10,0.9)");
      } else if (f.f === "hatch") {
        // (a grating of crossed battens in a raised coaming, the dark of the deck below between them)
        const box = rectAt(f.x, f.y, aw, ah, f.rot), inner = rectAt(f.x, f.y, aw - 0.3, ah - 0.3, f.rot);
        fill((k) => { poly(k, box); k.fill(); }, "rgb(92,66,40)");
        fill((k) => { poly(k, inner); k.fill(); }, "rgb(22,16,12)");
        fill((k) => { k.lineWidth = 0.07 * pp; for (let t = -0.75; t <= 0.76; t += 0.25) { const p0 = at(t, -0.85), p1 = at(t, 0.85), q0 = at(-0.85, t), q1 = at(0.85, t); k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.moveTo(X(q0[0]), Y(q0[1])); k.lineTo(X(q1[0]), Y(q1[1])); k.stroke(); } }, "rgb(124,92,58)");
        fill((k) => { k.lineWidth = 0.05 * pp; poly(k, box); k.stroke(); }, "rgba(30,20,12,0.9)");
      } else if (f.f === "capstan") {
        soft((k) => { circ(k, [c[0] + SHADOW[0] * 0.15, c[1] + SHADOW[1] * 0.15], 0.45); k.fill(); }, "rgb(16,24,40)", { blur: 0.12, alpha: 0.5 });
        fill((k) => { k.lineWidth = 0.1 * pp; for (let i = 0; i < 6; i++) { const t = a + (i * Math.PI) / 3; k.beginPath(); k.moveTo(X(c[0]), Y(c[1])); k.lineTo(X(c[0] + Math.cos(t) * aw / 2), Y(c[1] + Math.sin(t) * aw / 2)); k.stroke(); } }, "rgb(110,80,50)");
        fill((k) => { circ(k, c, 0.42); k.fill(); }, "rgb(96,70,44)");
        fill((k) => { circ(k, c, 0.2); k.fill(); }, "rgb(150,116,74)");
      } else if (f.f === "wheel") {
        // (the wheel seen edge-on from above: its rim a bar across, its spokes' handles out past it, its post)
        fill((k) => { poly(k, rectAt(f.x, f.y, 0.3, 0.3, f.rot)); k.fill(); }, "rgb(80,58,36)");
        fill((k) => { poly(k, rectAt(f.x, f.y, aw, 0.14, f.rot)); k.fill(); }, "rgb(132,96,58)");
        fill((k) => { k.lineWidth = 0.06 * pp; for (const t of [-0.6, -0.3, 0.3, 0.6]) { const p0 = at(t, -0.12), p1 = at(t, 0.12); k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke(); } }, "rgb(150,112,70)");
      } else if (f.f === "cannon") {
        // (its carriage, its barrel pointing out of the gunport, darker toward the muzzle)
        soft((k) => { poly(k, rectAt(f.x + SHADOW[0] * 0.12, f.y + SHADOW[1] * 0.12, aw * 0.8, ah, f.rot)); k.fill(); }, "rgb(16,24,40)", { blur: 0.1, alpha: 0.5 });
        fill((k) => { poly(k, [at(-aw / 2, -ah / 2), at(0.1, -ah / 2), at(0.1, ah / 2), at(-aw / 2, ah / 2)]); k.fill(); }, "rgb(96,70,44)");
        fill((k) => { k.lineCap = "round"; k.lineWidth = 0.3 * pp; k.beginPath(); k.moveTo(X(at(-aw / 2 + 0.15, 0)[0]), Y(at(-aw / 2 + 0.15, 0)[1])); k.lineTo(X(at(aw / 2, 0)[0]), Y(at(aw / 2, 0)[1])); k.stroke(); }, "rgb(52,54,58)");
        fill((k) => { circ(k, at(aw / 2, 0), 0.12); k.fill(); }, "rgb(24,24,26)");
      } else if (f.f === "sarcophagus") {
        // (a stone coffin on a step, its lid's carved figure faint, a darker rim)
        soft((k) => { poly(k, rectAt(f.x + SHADOW[0] * 0.14, f.y + SHADOW[1] * 0.14, aw, ah, f.rot)); k.fill(); }, "rgb(16,24,40)", { blur: 0.12, alpha: 0.55 });
        if (f.tomb) fill((k) => { poly(k, rectAt(f.x, f.y, aw + 0.6, ah + 0.6, f.rot)); k.fill(); }, "rgb(92,86,78)");
        fill((k) => { poly(k, rectAt(f.x, f.y, aw, ah, f.rot)); k.fill(); }, "rgb(150,142,128)");
        fill((k) => { poly(k, rectAt(f.x, f.y, aw - 0.18, ah - 0.18, f.rot)); k.fill(); }, "rgb(176,168,152)");
        fill((k) => { circ(k, at(0, -ah * 0.3), 0.16); k.fill(); poly(k, [at(-0.18, -ah * 0.18), at(0.18, -ah * 0.18), at(0.12, ah * 0.36), at(-0.12, ah * 0.36)]); k.fill(); }, "rgba(120,112,98,0.8)");
        fill((k) => { k.lineWidth = 0.05 * pp; poly(k, rectAt(f.x, f.y, aw, ah, f.rot)); k.stroke(); }, "rgba(40,36,30,0.9)");
      } else if (f.f === "niche") {
        // (a burial niche cut in the wall behind it: its dark opening, a shroud or bones on its shelf)
        fill((k) => { poly(k, rectAt(f.x, f.y, aw, ah, f.rot)); k.fill(); }, "rgb(26,22,18)");
        fill((k) => { poly(k, [at(-aw / 2 + 0.2, -0.1), at(aw / 2 - 0.2, -0.1), at(aw / 2 - 0.3, 0.12), at(-aw / 2 + 0.3, 0.12)]); k.fill(); }, (f.variant ?? 0) % 2 ? "rgb(200,190,168)" : "rgb(170,160,140)");
        fill((k) => { k.lineWidth = 0.04 * pp; poly(k, rectAt(f.x, f.y, aw, ah, f.rot)); k.stroke(); }, "rgba(120,110,96,0.9)");
      } else if (f.f === "bones") {
        // (a heap of bones and skulls)
        let st = Math.abs(Math.round(f.x * 131 + f.y * 17) + (f.variant ?? 0)) % 2147483647 || 7;
        const rr = () => (st = (st * 48271) % 2147483647) / 2147483647;
        fill((k) => { k.lineCap = "round"; k.lineWidth = 0.07 * pp; for (let i = 0; i < 9; i++) { const t = rr() * 2 * Math.PI, d = rr() * aw * 0.35, p = [c[0] + Math.cos(t) * d, c[1] + Math.sin(t) * d], b2 = rr() * 2 * Math.PI, L2 = 0.18 + rr() * 0.16; k.beginPath(); k.moveTo(X(p[0] - Math.cos(b2) * L2), Y(p[1] - Math.sin(b2) * L2)); k.lineTo(X(p[0] + Math.cos(b2) * L2), Y(p[1] + Math.sin(b2) * L2)); k.stroke(); } }, "rgb(214,204,180)");
        fill((k) => { for (let i = 0; i < 3; i++) { const t = rr() * 2 * Math.PI, d = rr() * aw * 0.25; circ(k, [c[0] + Math.cos(t) * d, c[1] + Math.sin(t) * d], 0.1); k.fill(); } }, "rgb(226,218,196)");
      } else if (f.f === "grate") {
        // (a drain's iron grate)
        fill((k) => { poly(k, rectAt(f.x, f.y, aw, ah, f.rot)); k.fill(); }, "rgb(24,24,22)");
        fill((k) => { k.lineWidth = 0.06 * pp; for (let t = -0.3; t <= 0.31; t += 0.15) { const p0 = at(t, -ah / 2), p1 = at(t, ah / 2); k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke(); } poly(k, rectAt(f.x, f.y, aw, ah, f.rot)); k.stroke(); }, "rgb(88,84,78)");
      } else if (f.f === "telescope") {
        // (its tripod's legs, then its tube, brass at the eyepiece and the lens)
        fill((k) => { k.lineWidth = 0.06 * pp; for (const t of [0.3, 2.4, 4.5]) { k.beginPath(); k.moveTo(X(c[0]), Y(c[1])); k.lineTo(X(c[0] + Math.cos(a + t) * 0.45), Y(c[1] + Math.sin(a + t) * 0.45)); k.stroke(); } }, "rgb(70,50,30)");
        fill((k) => { k.lineCap = "round"; k.lineWidth = 0.22 * pp; k.beginPath(); k.moveTo(X(at(-aw / 2, 0)[0]), Y(at(-aw / 2, 0)[1])); k.lineTo(X(at(aw / 2, 0)[0]), Y(at(aw / 2, 0)[1])); k.stroke(); }, "rgb(60,64,74)");
        fill((k) => { circ(k, at(aw / 2, 0), 0.14); k.fill(); circ(k, at(-aw / 2, 0), 0.08); k.fill(); }, "rgb(196,160,80)");
      }
    }
  }
  /**
   * A tower's railings (a balcony's, a landing's, a bridge's, a gallery's) and a prison's bars and barred doors, over its
   * floor; and a cell's solid walls between, as masonry.
   */
  function towerWalls(it) {
    const rails = it.walls.filter((w) => w.type === "rail"), bars = it.walls.filter((w) => w.type === "bars" || w.type === "cell");
    if (rails.length) {
      fill((k) => { for (const w of rails) line(k, [w.a, w.b], 0.12); }, "rgb(78,58,38)");
      fill((k) => { for (const w of rails) line(k, [w.a, w.b], 0.05); }, "rgba(160,128,92,0.7)");
      // (its posts)
      fill((k) => { for (const w of rails) { const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); for (let t = 0; t <= L + 1e-6; t += Math.max(0.6, L / Math.max(1, Math.round(L / 0.8)))) { const p = [w.a[0] + ((w.b[0] - w.a[0]) * t) / (L || 1), w.a[1] + ((w.b[1] - w.a[1]) * t) / (L || 1)]; k.beginPath(); k.arc(X(p[0]), Y(p[1]), 0.08 * pp, 0, 2 * Math.PI); k.fill(); } } }, "rgb(60,44,28)");
    }
    for (const w of bars) {
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1, n = [-(w.b[1] - w.a[1]) / L, (w.b[0] - w.a[0]) / L];
      fill((k) => {
        line(k, [w.a, w.b], 0.07);
        for (let t = 0.08; t <= L - 0.04; t += 0.22) { const p = [w.a[0] + ((w.b[0] - w.a[0]) * t) / L, w.a[1] + ((w.b[1] - w.a[1]) * t) / L]; line(k, [[p[0] - n[0] * 0.1, p[1] - n[1] * 0.1], [p[0] + n[0] * 0.1, p[1] + n[1] * 0.1]], 0.05); }
      }, w.type === "cell" ? "rgb(52,46,40)" : "rgb(34,34,36)");
    }
    for (const w of it.walls.filter((x) => x.type === "wall" && it.material === "masonry")) { fill((k) => line(k, [w.a, w.b], it.thickness), tex("stone.curb")); fill((k) => line(k, [w.a, w.b], it.thickness), "rgb(20,18,16)", 0.45); }
  }
  /** A tower's open roof: flagstones inside a parapet with its merlons, the parapet's shadow on the roof. */
  function towerRoof(it, sh) {
    const foot = it.foot ?? sh.foot, inner = it.rooms[0].poly;
    fill((k) => { poly(k, inner); k.fill(); }, tex("surface.flagstone"));
    soft((k) => { k.lineWidth = 0.5 * pp; poly(k, inner); k.stroke(); }, "rgb(10,12,18)", { blur: 0.25, alpha: 0.4 });
    fill((k) => { k.beginPath(); sub(k, foot); sub(k, inner); k.fill("evenodd"); }, tex("stone.curb"));
    fill((k) => { k.beginPath(); sub(k, foot); sub(k, inner); k.fill("evenodd"); }, "rgb(20,18,16)", MASONRY_SHADE * 0.6);
    // (the merlons: blocks along the parapet with gaps between, every square or so)
    const blocks = [];
    for (let i = 0; i < foot.length; i++) {
      const a = foot[i], b = foot[(i + 1) % foot.length], q = inner[i % inner.length], q2 = inner[(i + 1) % inner.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = 0.1; t + 0.5 <= L + 1e-6; t += 0.95) {
        const s0 = t / L, s1 = (t + 0.5) / L;
        const o0 = [a[0] + (b[0] - a[0]) * s0, a[1] + (b[1] - a[1]) * s0], o1 = [a[0] + (b[0] - a[0]) * s1, a[1] + (b[1] - a[1]) * s1];
        const i0 = [q[0] + (q2[0] - q[0]) * s0, q[1] + (q2[1] - q[1]) * s0], i1 = [q[0] + (q2[0] - q[0]) * s1, q[1] + (q2[1] - q[1]) * s1];
        blocks.push([o0, o1, i1, i0]);
      }
    }
    fill((k) => { k.beginPath(); for (const q of blocks) sub(k, q); k.fill(); }, tex("stone.curb"));
    fill((k) => { k.lineWidth = 0.04 * pp; for (const q of blocks) { poly(k, q); k.stroke(); } }, "rgba(22,20,18,0.7)");
    fill((k) => { k.lineWidth = 0.07 * pp; k.lineJoin = "miter"; poly(k, foot); k.stroke(); poly(k, inner); k.stroke(); }, "rgba(22,20,18,0.85)");
  }
  /**
   * A ship's hull: its planked sides from the hull's edge in to the deck's (or the hold's) edge, a dark line at the
   * waterline and a lighter one along the rail's top; ribs across the sides below deck.
   */
  function shipHull(foot, inner, below = false) {
    fill((k) => { k.beginPath(); sub(k, foot); sub(k, inner); k.fill("evenodd"); }, tex("floor.wood", 9));
    fill((k) => { k.beginPath(); sub(k, foot); sub(k, inner); k.fill("evenodd"); }, below ? "rgb(30,20,12)" : "rgb(58,38,22)", below ? 0.55 : 0.45);
    fill((k) => { k.lineWidth = 0.07 * pp; k.lineJoin = "round"; poly(k, foot); k.stroke(); }, "rgba(18,12,8,0.95)");
    fill((k) => { k.lineWidth = 0.05 * pp; k.lineJoin = "round"; poly(k, inner); k.stroke(); }, below ? "rgba(20,14,10,0.9)" : "rgba(196,160,112,0.8)");
  }
  /** A ship's ladders on a floor: two rails and rungs up their length (a hatch's opening dark under the ladder's top). */
  function shipLadders(f, pick = (x) => !x.grove && !x.ledge) {
    for (const st of items("stairs").filter((x) => x.ladder && pick(x) && x.floors[0] <= f && f <= x.floors[1])) {
      const a = (st.rot * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]], c = st.at, L = st.len, w = st.width;
      const at = (x, y) => [c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y];
      // (the opening it climbs through, on every floor but the lowest)
      // (a ladder up a cliff's face climbs past its lip: no opening)
      if (f > st.floors[0] && !st.ledge) fill((k) => { poly(k, st.box); k.fill(); }, "rgb(18,12,8)", 0.85);
      soft((k) => { poly(k, st.box.map(([x, y]) => [x + SHADOW[0] * 0.1, y + SHADOW[1] * 0.1])); k.fill(); }, "rgb(10,12,18)", { blur: 0.1, alpha: 0.4 });
      fill((k) => { k.lineWidth = 0.09 * pp; k.lineCap = "round"; for (const y of [-w * 0.32, w * 0.32]) { const p0 = at(-L / 2 + 0.05, y), p1 = at(L / 2 - 0.05, y); k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke(); } }, "rgb(120,88,54)");
      fill((k) => { k.lineWidth = 0.06 * pp; for (let x = -L / 2 + 0.2; x < L / 2 - 0.1; x += 0.3) { const p0 = at(x, -w * 0.32), p1 = at(x, w * 0.32); k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke(); } }, "rgb(150,114,72)");
    }
  }
  /** A ship's masts on a floor: a wooden post in its partner, its shadow; on the deck, shrouds out to the rails. */
  function shipMasts(it, f) {
    const masts = it.walls.filter((w) => w.type === "mast");
    const rings = [];
    for (let k = 0; k < masts.length; k += 8) rings.push(masts.slice(k, k + 8).map((w) => w.a));
    for (const ring of rings) {
      const m = ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]), r = Math.hypot(ring[0][0] - m[0], ring[0][1] - m[1]);
      soft((k) => { k.beginPath(); k.arc(X(m[0] + SHADOW[0] * 0.3), Y(m[1] + SHADOW[1] * 0.3), r * pp, 0, 2 * Math.PI); k.fill(); }, "rgb(10,12,18)", { blur: 0.15, alpha: 0.55 });
      fill((k) => { k.beginPath(); k.arc(X(m[0]), Y(m[1]), (r + 0.12) * pp, 0, 2 * Math.PI); k.fill(); }, "rgb(70,50,30)");
      fill((k) => { k.beginPath(); k.arc(X(m[0]), Y(m[1]), r * pp, 0, 2 * Math.PI); k.fill(); }, "rgb(146,108,66)");
      fill((k) => { k.beginPath(); k.arc(X(m[0] - r * 0.3), Y(m[1] - r * 0.3), r * 0.4 * pp, 0, 2 * Math.PI); k.fill(); }, "rgba(220,190,140,0.35)");
      if (f === 0) {
        // (its shrouds: lines from the mast to the rail either side, a little fore and aft)
        const sh = items("shell").find((x) => x.group === it.group), ring2 = sh?.ring ?? [];
        if (ring2.length) fill((k) => { k.lineWidth = 0.035 * pp; for (const d of [-0.8, 0, 0.8]) for (const s2 of [-1, 1]) { const b = items("building").find((x) => (x.group ?? x.id) === it.group); const a = ((b?.rot ?? 0) * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]]; const far = [m[0] + u[0] * d + v[0] * s2 * 20, m[1] + u[1] * d + v[1] * s2 * 20]; let best = null; for (let i = 0; i < ring2.length; i++) { const p = ring2[i], q = ring2[(i + 1) % ring2.length]; const hit = segHit(m, far, p, q); if (hit && (!best || hit[2] < best[2])) best = hit; } if (best) { k.beginPath(); k.moveTo(X(m[0]), Y(m[1])); k.lineTo(X(best[0]), Y(best[1])); k.stroke(); } } }, "rgba(40,30,20,0.6)");
      }
    }
  }
  /** Where two segments cross: [x, y, t along the first], or null. */
  function segHit(a, b, c, d) {
    const r = [b[0] - a[0], b[1] - a[1]], s2 = [d[0] - c[0], d[1] - c[1]], den = r[0] * s2[1] - r[1] * s2[0];
    if (Math.abs(den) < 1e-12) return null;
    const t = ((c[0] - a[0]) * s2[1] - (c[1] - a[1]) * s2[0]) / den, w = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    return t > 0 && t < 1 && w >= 0 && w <= 1 ? [a[0] + r[0] * t, a[1] + r[1] * t, t] : null;
  }
  /**
   * A ship's deck above or below the main deck: a castle's top (its edge's shadow on the deck below, its planks, its
   * rails, the wheel), or a deck below (its planks darker, its hull's sides and ribs, its bulkheads, gunports' light,
   * daylight under the hatch, its cannon and furniture).
   */
  function shipFloor(it, f) {
    const sh = items("shell").find((x) => x.group === it.group), b = items("building").find((x) => (x.group ?? x.id) === it.group);
    if (!sh || !b) return;
    const rot = b.rot ?? 0, woodV = Math.round(b.cx * 3 + b.cy) + 7 * f;
    if (f > 0) {
      soft((k) => { for (const r of it.rooms) { poly(k, r.poly); k.fill(); } }, "rgb(10,12,18)", { blur: 0.35, alpha: 0.5, box: boxAround(it.rooms.map((r) => bboxOf(r.poly)), 1) });
      for (const r of it.rooms) fill((k) => { poly(k, r.poly); k.fill(); }, tex("floor.wood", woodV, rot));
      // (each castle's own hull sides, its front edge a beam across)
      for (const r of it.rooms) { fill((k) => { k.lineWidth = 0.22 * pp; k.lineJoin = "round"; poly(k, r.poly); k.stroke(); }, "rgb(70,46,26)"); fill((k) => { k.lineWidth = 0.05 * pp; poly(k, r.poly); k.stroke(); }, "rgba(196,160,112,0.8)"); }
    } else {
      const inner = it.rooms.flatMap((r) => r.poly);
      for (const r of it.rooms) fill((k) => { poly(k, r.poly); k.fill(); }, tex("floor.wood", woodV, rot));
      fill((k) => { for (const r of it.rooms) { poly(k, r.poly); k.fill(); } }, "rgb(10,8,6)", 0.32);
      // (its hull: the foot's ring to the floor's, ribs across it)
      const ringIn = it.inner ?? sh.floor;
      shipHull(it.foot, ringIn, true);
      fill((k) => { k.lineWidth = 0.08 * pp; for (let i = 0; i < it.foot.length; i += 2) { const p = it.foot[i], q = ringIn.reduce((best, x) => (Math.hypot(x[0] - p[0], x[1] - p[1]) < Math.hypot(best[0] - p[0], best[1] - p[1]) ? x : best), ringIn[0]); k.beginPath(); k.moveTo(X(p[0]), Y(p[1])); k.lineTo(X(q[0]), Y(q[1])); k.stroke(); } }, "rgba(30,20,12,0.7)");
      // (gunports: daylight through each)
      for (const w of (it.outer ?? []).filter((x) => x.type === "window")) fill((k) => stroke(k, [w.a, w.b], 0.36, "butt"), "rgba(220,226,214,0.75)");
      // (daylight down the hatch, on the deck right under the main deck)
      const hatch = f === -1 ? items("interior").find((x) => x.group === it.group && !x.floor)?.furniture.find((p) => p.f === "hatch") : null;
      if (hatch) soft((k) => { poly(k, rectAt(hatch.x, hatch.y, 2, 2, hatch.rot)); k.fill(); }, "rgb(255,240,200)", { blur: 0.3, alpha: 0.3 });
      // (bulkheads)
      const bulk = it.walls.filter((x) => x.type === "wall");
      fill((k) => { for (const w of bulk) line(k, [w.a, w.b], 0.22); }, "rgb(58,38,22)");
      fill((k) => { for (const w of bulk) line(k, [w.a, w.b], 0.06); }, "rgba(196,160,112,0.75)");
      void inner;
    }
    shipMasts(it, f);
    drawnPieces(it.furniture, woodV);
    towerWalls({ ...it, walls: it.walls.filter((w) => w.type === "rail"), material: "ship" });
    shipLadders(f);
  }
  /** A lighthouse's lantern floor: the tower's top in stone, the lantern room's glass around its lamp, the gallery's rail. */
  function towerLantern(it) {
    const glass = (it.outer ?? []).filter((w) => w.type === "glass");
    // (the glass: a pale band, its frame's bars dark across it)
    fill((k) => { for (const w of glass) line(k, [w.a, w.b], 0.22); }, "rgba(200,226,236,0.85)");
    fill((k) => { for (const w of glass) line(k, [w.a, w.b], 0.05); }, "rgba(40,46,52,0.9)");
    fill((k) => { for (const w of glass) { k.beginPath(); k.arc(X(w.a[0]), Y(w.a[1]), 0.09 * pp, 0, 2 * Math.PI); k.fill(); } }, "rgb(40,40,44)");
  }


  /**
   * A place under the map on the level below: a sewer (its flagged walkways, its channel of foul water between curbs,
   * stone walls, drains, its manholes' ladders with daylight down them) or a crypt's galleries (flagstones, worn,
   * stone walls, its niches, tomb and bones).
   */
  function belowFloor(it) {
    const polys = it.rooms.map((r) => r.poly), box = boxAround(polys.map(bboxOf), 1);
    if (!meets(box, 1)) return;
    for (const r of it.rooms) fill((k) => { poly(k, r.poly); k.fill(); }, tex("floor.stone", it.below === "crypt" ? 2 : 3, 0));
    // (damp and grime: darker toward the walls, mottled)
    soft((k) => { for (const q of polys) { poly(k, q); k.fill(); } }, it.below === "sewer" ? "rgb(40,44,30)" : "rgb(30,26,20)", { noise: noiseMask(`below-${it.id}`, 1.6, 0.25, 0.4), alpha: 0.35, box });
    soft((k) => { k.lineWidth = 0.9 * pp; for (const w of it.walls) { k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); } }, "rgb(8,8,6)", { blur: 0.3, alpha: 0.55, box });
    if (it.below === "sewer" && it.channel?.length) {
      // (the channel: murky water, a scum of lighter streaks along it, its curbs' stone edges)
      fill((k) => { for (const c of it.channel) { poly(k, c); k.fill(); } }, "rgb(38,46,34)");
      soft((k) => { for (const c of it.channel) { poly(k, c); k.fill(); } }, "rgb(92,104,70)", { noise: noiseMask(`sewer-scum-${it.id}`, 0.9, 0.55, 0.3), alpha: 0.45, box });
      fill((k) => { k.lineWidth = 0.1 * pp; for (const c of it.channel) { poly(k, c); k.stroke(); } }, "rgba(132,124,104,0.9)");
      fill((k) => { k.lineWidth = 0.04 * pp; for (const c of it.channel) { poly(k, c); k.stroke(); } }, "rgba(20,20,16,0.8)");
    }
    // (its walls: stone, its art where there is some, else a sewer's ruddier than a crypt's)
    const im = art(`wall.${it.material}`, 0);
    for (const w of it.walls.filter((x) => x.type === "wall")) {
      if (im) strip(im, w.a, w.b, 0, 0, 0, { width: it.thickness });
      else fill((k) => stroke(k, [w.a, w.b], it.thickness, "butt"), it.below === "sewer" ? "rgb(112,74,58)" : "rgb(104,96,84)");
    }
    drawnPieces(it.furniture);
    // (a manhole's ladder up its shaft, daylight falling down it)
    for (const st of items("stairs").filter((x) => x.manhole && meets(bboxOf(x.box), 1))) {
      if (!["night", "dark"].includes(L.time)) soft((k) => { k.beginPath(); k.arc(X(st.at[0]), Y(st.at[1]), 1.1 * pp, 0, 2 * Math.PI); k.fill(); }, "rgb(255,246,220)", { blur: 0.5, alpha: 0.35 });
      const a = (st.rot * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]], at = (s2, t) => [st.at[0] + u[0] * s2 + v[0] * t, st.at[1] + u[1] * s2 + v[1] * t];
      fill((k) => { k.lineWidth = 0.08 * pp; for (const t of [-0.28, 0.28]) { const p0 = at(-0.45, t), p1 = at(0.45, t); k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke(); } }, "rgb(70,62,56)");
      fill((k) => { k.lineWidth = 0.06 * pp; for (let s2 = -0.36; s2 <= 0.37; s2 += 0.24) { const p0 = at(s2, -0.28), p1 = at(s2, 0.28); k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke(); } }, "rgb(96,88,80)");
    }
  }
  /**
   * An attic's eaves: past its floor's low walls, the underside of its roof sloping down to the outer walls, dark, its
   * rafters across, and the low wall's line.
   */
  function atticEaves(it, mine, rot) {
    const band = (k) => { k.beginPath(); for (const { f: fp } of mine) sub(k, fp); sub(k, it.eaves); };
    const bx = boxAround(mine.map((x) => x.bb), 0.5);
    fill((k) => { band(k); k.fill("evenodd"); }, "rgba(34,26,20,0.72)");
    // (rafters: across the long way, a square apart)
    const a = (rot * Math.PI) / 180, [x0, y0, x1, y1] = bx, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0) / 2 + 1;
    const [ex0, ey0, ex1, ey1] = bboxOf(it.eaves), longX = Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a)) ? (ex1 - ex0 >= ey1 - ey0) : (ex1 - ex0 < ey1 - ey0);
    const u = longX ? [Math.cos(a), Math.sin(a)] : [-Math.sin(a), Math.cos(a)], v = [-u[1], u[0]];
    g.save(); band(g); g.clip("evenodd");
    fill((k) => { k.lineWidth = 0.14 * pp; for (let t = -R; t <= R; t += 1) { const p0 = [cx + u[0] * t - v[0] * R, cy + u[1] * t - v[1] * R], p1 = [cx + u[0] * t + v[0] * R, cy + u[1] * t + v[1] * R]; k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke(); } }, "rgba(110,78,48,0.85)");
    g.restore();
    fill((k) => { k.lineWidth = 0.1 * pp; for (const w of it.walls.filter((x) => x.knee)) { k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); } }, "rgba(70,50,32,0.95)");
  }

  /** A great tree's trunk seen from above at (x, y), r across: its shadow, roots on the ground when asked, bark lit on the sun's side. */
  function greatTrunk(t, roots) {
    const r = t.r, a0 = ((t.rot ?? 0) * Math.PI) / 180, bark = BLEND.trunk.broad;
    soft((k) => { k.beginPath(); k.arc(X(t.x + SHADOW[0] * r * 0.4), Y(t.y + SHADOW[1] * r * 0.4), r * 1.3 * pp, 0, 2 * Math.PI); k.fill(); }, "rgb(14,20,34)", { blur: 0.25, alpha: 0.4, box: [t.x - r * 2, t.y - r * 2, t.x + r * 2, t.y + r * 2] });
    if (roots) for (let k = 0; k < 7; k++) {
      const a = a0 + (k / 7) * 2 * Math.PI + (hashHere(t.x, t.y, 300 + k) - 0.5) * 0.5, len = r * (1.35 + hashHere(t.x, t.y, 310 + k) * 0.6), u = [Math.cos(a), Math.sin(a)], nn = [-u[1], u[0]], w = r * 0.62;
      fill((g2) => { g2.beginPath(); g2.moveTo(X(t.x + nn[0] * w), Y(t.y + nn[1] * w)); g2.quadraticCurveTo(X(t.x + u[0] * len * 0.55 + nn[0] * w * 0.4), Y(t.y + u[1] * len * 0.55 + nn[1] * w * 0.4), X(t.x + u[0] * len), Y(t.y + u[1] * len)); g2.quadraticCurveTo(X(t.x + u[0] * len * 0.55 - nn[0] * w * 0.4), Y(t.y + u[1] * len * 0.55 - nn[1] * w * 0.4), X(t.x - nn[0] * w), Y(t.y - nn[1] * w)); g2.closePath(); g2.fill(); }, bark[1]);
    }
    const grad = g.createRadialGradient(X(t.x - SHADOW[0] * r * 0.35), Y(t.y - SHADOW[1] * r * 0.35), r * 0.1 * pp, X(t.x), Y(t.y), r * pp);
    grad.addColorStop(0, bark[2]); grad.addColorStop(0.7, bark[0]); grad.addColorStop(1, bark[1]);
    fill((g2) => { g2.beginPath(); g2.arc(X(t.x), Y(t.y), r * pp, 0, 2 * Math.PI); g2.fill(); g2.strokeStyle = "rgba(26,18,12,0.75)"; g2.lineWidth = Math.max(1, pp * 0.035); g2.stroke(); }, grad);
    fill((g2) => { g2.lineWidth = Math.max(1, pp * 0.03); for (let k = 0; k < 5; k++) { const a = a0 + k * 1.3; g2.beginPath(); g2.arc(X(t.x), Y(t.y), r * (0.3 + 0.13 * k) * pp, a, a + 1.2); g2.stroke(); } }, "rgba(26,18,12,0.35)");
  }
  /**
   * A tree village's level: first the great trees' crowns, leaves (bare branches in winter) around each platform out to
   * the crown's reach; each bridge and platform is painted in turn by groveFloor.
   */
  function groveCrowns() {
    const trees = items("greattree").filter((t) => meets([t.x - t.crown, t.y - t.crown, t.x + t.crown, t.y + t.crown], 1));
    if (!trees.length) return;
    const platforms = items("interior").filter((x) => x.platform);
    const leaf = s === "autumn" ? ["rgb(84,58,22)", "rgb(160,92,30)", "rgb(214,150,60)"] : s === "spring" ? ["rgb(40,66,30)", "rgb(86,128,52)", "rgb(150,190,92)"] : ["rgb(28,50,26)", "rgb(58,94,42)", "rgb(112,150,70)"];
    for (const t of trees) {
      const pl = platforms.find((x) => Math.hypot(x.platform.c[0] - t.x, x.platform.c[1] - t.y) < 0.01), R = pl?.platform.R ?? t.crown - 3;
      const box = [t.x - t.crown - 1, t.y - t.crown - 1, t.x + t.crown + 1, t.y + t.crown + 1];
      // (lobes of leaves around the platform: a ring of rounded masses, each from its own hash)
      const lobes = [];
      const n = 9 + Math.floor(hashHere(t.x, t.y, 400) * 5);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI + hashHere(t.x, t.y, 410 + k) * 0.5, rr = (t.crown - R) * (0.45 + hashHere(t.x, t.y, 420 + k) * 0.35), d = R + 0.3 + rr * 0.85;
        lobes.push([t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, rr]);
        // (and a smaller one between, so the crown reads as one tree's)
        const a2 = a + Math.PI / n, d2 = R + 0.2 + rr * 0.6;
        lobes.push([t.x + Math.cos(a2) * d2, t.y + Math.sin(a2) * d2, rr * 0.7]);
      }
      const blobs = (k, grow = 0, dx = 0, dy = 0) => { k.beginPath(); for (const [x, y, rr] of lobes) { k.moveTo(X(x + dx) + (rr + grow) * pp, Y(y + dy)); k.arc(X(x + dx), Y(y + dy), (rr + grow) * pp, 0, 2 * Math.PI); } };
      if (s === "winter") {
        // (bare: branches out from the trunk past the platform, twigs off them, snow along them)
        fill((k) => { k.lineCap = "round"; for (let j = 0; j < n; j++) { const a = (j / n) * 2 * Math.PI + hashHere(t.x, t.y, 430 + j) * 0.4, p0 = [t.x + Math.cos(a) * R, t.y + Math.sin(a) * R], p1 = [t.x + Math.cos(a) * (t.crown - 0.3), t.y + Math.sin(a + 0.2) * (t.crown - 0.3)]; k.lineWidth = 0.22 * pp; k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke(); k.lineWidth = 0.08 * pp; for (const f2 of [0.4, 0.7]) { const m = [p0[0] + (p1[0] - p0[0]) * f2, p0[1] + (p1[1] - p0[1]) * f2]; for (const sg of [-1, 1]) { k.beginPath(); k.moveTo(X(m[0]), Y(m[1])); k.lineTo(X(m[0] + Math.cos(a + sg * 0.7) * 1.1), Y(m[1] + Math.sin(a + sg * 0.7) * 1.1)); k.stroke(); } } } }, "rgba(70,52,38,0.9)");
        soft((k) => blobs(k, -0.3), "rgb(240,244,248)", { blur: 0.2, alpha: 0.25, box, noise: () => noiseMask("grove-snow", 0.9, 0.55, 0.3) });
        continue;
      }
      // (its shadow, the masses dark, lit on the sun's side, a leafy grain over them)
      soft((k) => { blobs(k, 0.1, SHADOW[0] * 0.6, SHADOW[1] * 0.6); k.fill(); }, "rgb(10,14,20)", { blur: 0.4, alpha: 0.45, box });
      soft((k) => { blobs(k); k.fill(); }, leaf[0], { blur: 0.12, box });
      soft((k) => { blobs(k, -0.25, -SHADOW[0] * 0.25, -SHADOW[1] * 0.25); k.fill(); }, leaf[1], { blur: 0.35, alpha: 0.7, box });
      // (leafy clusters over the masses: small rounds, lighter toward the sun, each from its own hash)
      for (const [lx, ly, rr] of lobes) {
        const m = Math.round(rr * rr * 7);
        for (let j = 0; j < m; j++) {
          const a = hashHere(lx, ly, 500 + j) * 2 * Math.PI, d = Math.sqrt(hashHere(lx, ly, 600 + j)) * (rr - 0.25), c = [lx + Math.cos(a) * d, ly + Math.sin(a) * d];
          // (lit where it faces the sun: away from the shadow's way)
          const lit = -((c[0] - lx) * SHADOW[0] + (c[1] - ly) * SHADOW[1]) / Math.max(0.1, rr), cr = 0.22 + hashHere(lx, ly, 700 + j) * 0.3;
          fill((k) => { k.beginPath(); k.arc(X(c[0]), Y(c[1]), cr * pp, 0, 2 * Math.PI); k.fill(); }, lit > 0.15 ? leaf[2] : leaf[1], lit > 0.15 ? 0.55 : 0.6);
          fill((k) => { k.beginPath(); k.arc(X(c[0] + SHADOW[0] * cr * 0.4), Y(c[1] + SHADOW[1] * cr * 0.4), cr * 0.75 * pp, 0, 2 * Math.PI); k.fill(); }, leaf[0], 0.35);
        }
      }
    }
  }
  /**
   * A tree village's bridge or platform on its level: its shadow on the ground below, its planks, a rail of rope on
   * posts; a platform's trunk through its middle, a hut's walls around it and a roof's edge, where its ladder comes up.
   */
  function groveFloor(it) {
    const plank = "floor.wood";
    if (it.bridge) {
      const [a, b] = it.bridge, ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + 90, poly0 = it.rooms[0].poly, box = boxAround([bboxOf(poly0)], 1);
      soft((k) => { poly(k, poly0.map(([x, y]) => [x + SHADOW[0] * 0.9, y + SHADOW[1] * 0.9])); k.fill(); }, "rgb(10,12,18)", { blur: 0.3, alpha: 0.45, box: boxAround([box], 1) });
      fill((k) => { poly(k, poly0); k.fill(); }, tex(plank, 3, ang));
      fill((k) => { poly(k, poly0); k.fill(); }, "rgb(60,40,22)", 0.25);
      // (the gaps between its planks, across it)
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [-u[1], u[0]];
      fill((k) => { k.lineWidth = 0.04 * pp; for (let t = 0.3; t < L; t += 0.36) { const p = [a[0] + u[0] * t, a[1] + u[1] * t]; k.beginPath(); k.moveTo(X(p[0] - v[0] * 0.6), Y(p[1] - v[1] * 0.6)); k.lineTo(X(p[0] + v[0] * 0.6), Y(p[1] + v[1] * 0.6)); k.stroke(); } }, "rgba(30,20,12,0.55)");
      // (its ropes along both sides)
      fill((k) => { k.lineWidth = 0.07 * pp; k.lineCap = "round"; for (const w of it.walls) { k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); } }, "rgb(176,146,98)");
      fill((k) => { for (const w of it.walls) for (const p of [w.a, w.b]) { k.beginPath(); k.arc(X(p[0]), Y(p[1]), 0.1 * pp, 0, 2 * Math.PI); k.fill(); } }, "rgb(74,52,32)");
      if (s === "winter") soft((k) => { poly(k, poly0); k.fill(); }, "rgb(240,244,248)", { alpha: 0.5, box, noise: () => noiseMask("deck-snow", 0.5, 0.5, 0.35) });
      return;
    }
    const P = it.platform, rim = it.rooms[0].poly, box = boxAround([bboxOf(rim)], 1.5);
    // (its shadow on the ground below, then its planks in rings around the trunk, its beam at the edge)
    soft((k) => { poly(k, rim.map(([x, y]) => [x + SHADOW[0] * 1.1, y + SHADOW[1] * 1.1])); k.fill(); }, "rgb(10,12,18)", { blur: 0.35, alpha: 0.5, box });
    fill((k) => { poly(k, rim); k.fill(); }, tex(plank, Math.round(P.c[0] * 7 + P.c[1]), (P.c[0] * 37) % 180));
    fill((k) => { k.lineWidth = 0.035 * pp; for (let rr = P.trunk + 0.5; rr < P.R - 0.1; rr += 0.55) { k.beginPath(); k.arc(X(P.c[0]), Y(P.c[1]), rr * pp, 0, 2 * Math.PI); k.stroke(); } }, "rgba(36,24,14,0.3)");
    fill((k) => { k.lineWidth = 0.14 * pp; k.lineJoin = "round"; poly(k, rim); k.stroke(); }, "rgb(70,48,28)");
    // (a hut: its floor a shade darker, its walls of planks, a door's sill)
    if (P.hut) {
      fill((k) => { poly(k, P.hut); k.fill(); }, "rgb(40,26,14)", 0.22);
      for (const w of it.walls.filter((x) => x.type === "wall")) {
        fill((k) => { k.lineWidth = 0.26 * pp; k.lineCap = "square"; k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); }, "rgb(64,42,24)");
        fill((k) => { k.lineWidth = 0.12 * pp; k.lineCap = "square"; k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); }, "rgb(132,96,58)");
      }
      for (const w of it.walls.filter((x) => x.type === "window")) fill((k) => { k.lineWidth = 0.08 * pp; k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); }, "rgb(170,190,200)");
      for (const w of it.walls.filter((x) => x.type === "door")) fill((k) => { k.lineWidth = 0.12 * pp; k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); }, "rgb(98,70,40)");
    }
    // (the rail: a rope from post to post along the edge, open where the bridges come in)
    const rails = it.walls.filter((x) => x.type === "rail");
    fill((k) => { k.lineWidth = 0.07 * pp; k.lineCap = "round"; for (const w of rails) { k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); } }, "rgb(176,146,98)");
    fill((k) => { for (const w of rails) for (const p of [w.a, w.b]) { k.beginPath(); k.arc(X(p[0]), Y(p[1]), 0.09 * pp, 0, 2 * Math.PI); k.fill(); } }, "rgb(74,52,32)");
    if (s === "winter") soft((k) => { poly(k, rim); k.fill(); }, "rgb(240,244,248)", { alpha: 0.55, box, noise: () => noiseMask("deck-snow", 0.5, 0.5, 0.35) });
    const t = items("greattree").find((x) => Math.hypot(x.x - P.c[0], x.y - P.c[1]) < 0.01);
    if (t) greatTrunk(t, false);
  }
  /**
   * A cliff's tier on its level: the rock of the cliff around it, its ledge's stone, its lip's edge and the drop's
   * shadow out over the canyon; its rooms' floors, their walls cut in the rock; the stair up through the rock.
   */
  function ledgeFloor(it) {
    const T = it.ledge, band = T.band, box = boxAround([bboxOf(band)], 2), out = T.out;
    const rock = s === "winter" ? ["rgb(150,132,120)", "rgb(186,170,158)"] : ["rgb(142,98,66)", "rgb(178,134,94)"];
    // (the cliff's rock rising behind the tier to the higher ones, a shade darker; then the drop's shadow out from the
    // lip, then the tier's own rock, rough and streaked)
    if (T.rock) {
      const rbox = boxAround([bboxOf(T.rock)], 1);
      fill((k) => { poly(k, T.rock); k.fill(); }, tex(`stone.rough.${s}`, 5));
      fill((k) => { poly(k, T.rock); k.fill(); }, rock[0], 0.7);
      soft((k) => { poly(k, T.rock); k.fill(); }, "rgb(40,28,20)", { alpha: 0.3, box: rbox, noise: () => noiseMask("cliff-high", 1.2, 0.5, 0.4) });
      soft((k) => { poly(k, band); k.fill(); }, "rgb(10,12,18)", { blur: 0.6, alpha: 0.35, box });
    }
    soft((k) => { poly(k, band.map(([x, y]) => [x + out[0] * 0.9, y + out[1] * 0.9])); k.fill(); }, "rgb(10,12,18)", { blur: 0.45, alpha: 0.45, box });
    fill((k) => { poly(k, band); k.fill(); }, tex(`stone.rough.${s}`, 2));
    fill((k) => { poly(k, band); k.fill(); }, rock[0], 0.55);
    soft((k) => { poly(k, band); k.fill(); }, rock[1], { alpha: 0.4, box, noise: () => noiseMask("cliff-rock", 1.4, 0.5, 0.4) });
    soft((k) => { poly(k, band); k.fill(); }, "rgb(60,40,28)", { alpha: 0.35, box, noise: () => noiseMask("cliff-crack", 0.4, 0.72, 0.08) });
    // (the ledge: worn smooth, lighter, with the lip's edge)
    const ledge = it.rooms.find((r) => r.kind === "ledge").poly;
    fill((k) => { poly(k, ledge); k.fill(); }, tex(`surface.trodden.${s}`, 3));
    fill((k) => { poly(k, ledge); k.fill(); }, rock[1], 0.45);
    soft((k) => { poly(k, ledge); k.fill(); }, "rgb(214,182,140)", { alpha: 0.3, box, noise: () => noiseMask("ledge-worn", 0.8, 0.5, 0.4) });
    fill((k) => { k.lineWidth = 0.1 * pp; k.beginPath(); k.moveTo(X(T.lip[0][0]), Y(T.lip[0][1])); k.lineTo(X(T.lip[1][0]), Y(T.lip[1][1])); k.stroke(); }, "rgb(70,48,32)");
    fill((k) => { k.lineWidth = 0.06 * pp; k.beginPath(); k.moveTo(X(T.lip[0][0] - out[0] * 0.08), Y(T.lip[0][1] - out[1] * 0.08)); k.lineTo(X(T.lip[1][0] - out[0] * 0.08), Y(T.lip[1][1] - out[1] * 0.08)); k.stroke(); }, "rgba(240,214,170,0.6)");
    // (the rooms' floors: packed earth, a shrine's stone, the stair's passage stone; dark toward their backs)
    for (const r of it.rooms.filter((x) => x.kind !== "ledge")) {
      fill((k) => { poly(k, r.poly); k.fill(); }, r.floor === "earth" ? tex(`surface.dirt.${s}`, 4) : tex("floor.stone", 1));
      fill((k) => { poly(k, r.poly); k.fill(); }, r.floor === "earth" ? "rgb(118,88,60)" : "rgb(150,120,92)", 0.35);
      soft((k) => { poly(k, r.poly); k.fill(); }, "rgb(80,58,40)", { alpha: 0.35, box: boxAround([bboxOf(r.poly)], 1), noise: () => noiseMask("room-earth", 0.5, 0.5, 0.4) });
    }
    // (the walls cut in the rock: thick, their tops darker, a lighter edge on the sun's side)
    const walls = it.walls.filter((w) => w.type === "wall");
    fill((k) => { k.lineWidth = 0.36 * pp; k.lineCap = "square"; for (const w of walls) { k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); } }, "rgb(92,64,44)");
    fill((k) => { k.lineWidth = 0.14 * pp; k.lineCap = "square"; for (const w of walls) { k.beginPath(); k.moveTo(X(w.a[0] - SHADOW[0] * 0.06), Y(w.a[1] - SHADOW[1] * 0.06)); k.lineTo(X(w.b[0] - SHADOW[0] * 0.06), Y(w.b[1] - SHADOW[1] * 0.06)); k.stroke(); } }, "rgb(160,118,82)");
    for (const w of it.walls.filter((x) => x.type === "window")) fill((k) => { k.lineWidth = 0.12 * pp; k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); }, "rgb(40,28,20)");
    // (snow on the ledge and the rock in winter, none inside)
    if (s === "winter") soft((k) => { k.beginPath(); sub(k, band); for (const r of it.rooms.filter((x) => x.kind !== "ledge")) sub(k, r.poly); k.fill("evenodd"); }, "rgb(240,244,248)", { alpha: 0.5, box, noise: () => noiseMask("ledge-snow", 0.6, 0.5, 0.35) });
  }
  /** An arena's walls of a level: thick masonry, a lighter top; portcullises as bars, doors as planks, cell doors barred. */
  function arenaWalls(it, w0) {
    const walls = it.walls.filter((w) => w.type === "wall");
    const thick = (w) => (it.arena.level === 0 && w.outer ? 0.9 : w0);
    fill((k) => { k.lineCap = "square"; for (const w of walls) { k.lineWidth = thick(w) * pp; k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); } }, "rgb(96,84,70)");
    fill((k) => { k.lineCap = "square"; for (const w of walls) { k.lineWidth = thick(w) * 0.45 * pp; k.beginPath(); k.moveTo(X(w.a[0] - SHADOW[0] * 0.05), Y(w.a[1] - SHADOW[1] * 0.05)); k.lineTo(X(w.b[0] - SHADOW[0] * 0.05), Y(w.b[1] - SHADOW[1] * 0.05)); k.stroke(); } }, "rgb(176,162,138)");
    for (const w of it.walls.filter((x) => x.type === "portcullis" || x.type === "cell")) {
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), n = Math.max(3, Math.round(L / 0.25));
      fill((k) => { k.lineWidth = 0.07 * pp; k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); k.lineWidth = 0.05 * pp; for (let i = 0; i <= n; i++) { const p = [w.a[0] + ((w.b[0] - w.a[0]) * i) / n, w.a[1] + ((w.b[1] - w.a[1]) * i) / n]; k.beginPath(); k.arc(X(p[0]), Y(p[1]), 0.06 * pp, 0, 2 * Math.PI); k.fill(); } }, "rgb(40,40,44)");
    }
    for (const w of it.walls.filter((x) => x.type === "door")) fill((k) => { k.lineWidth = 0.18 * pp; k.lineCap = "butt"; k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); }, "rgb(110,74,40)");
  }
  /**
   * An arena's level: its stands (stone rows rising outward from the podium's parapet, aisles at the stairs, the
   * openings the stairs come up through, the outer wall's top, the box with its cloth and braziers, the stands' shadow
   * on the sand), or its undercroft (the corridor and cells in stone, barred doors, the lift).
   */
  function arenaFloor(it) {
    const A = it.arena, box = boxAround([bboxOf(A.outer)], 2);
    if (A.level === 1) {
      const rows = it.rooms.filter((r) => r.kind === "stands");
      for (const r of rows) fill((k) => { poly(k, r.poly); k.fill(); }, tex("floor.stone", 2));
      for (const r of rows) fill((k) => { poly(k, r.poly); k.fill(); }, s === "winter" ? "rgb(200,196,190)" : "rgb(196,178,146)", 0.45);
      // (the rows: an oval every step from the podium out, each lit along its front, the outer ones a shade lighter)
      const n = Math.max(2, Math.floor((A.B - A.b) / ARENA.step));
      const ring = (f) => A.podium.map((p, i) => [p[0] + (A.outer[i][0] - p[0]) * f, p[1] + (A.outer[i][1] - p[1]) * f]);
      for (let k2 = 1; k2 < n; k2++) {
        const f = k2 / n, rr = ring(f);
        fill((k) => { k.lineWidth = 0.06 * pp; poly(k, rr); k.stroke(); }, "rgba(60,48,36,0.55)");
        fill((k) => { k.lineWidth = 0.04 * pp; poly(k, rr.map(([x, y]) => [x - SHADOW[0] * 0.05, y - SHADOW[1] * 0.05])); k.stroke(); }, "rgba(240,226,196,0.4)");
      }
      soft((k) => { k.beginPath(); sub(k, A.outer); sub(k, ring(0.5)); k.fill("evenodd"); }, "rgb(255,246,226)", { blur: 0.8, alpha: 0.12, box });
      // (aisles out from each stair's opening, the opening dark)
      for (const st of items("stairs").filter((x) => x.arena && x.from === it.from && x.floors.includes(1))) {
        const a = (st.rot * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)];
        fill((k) => { k.lineWidth = 1.1 * pp; k.lineCap = "butt"; k.beginPath(); k.moveTo(X(st.at[0] - u[0] * 3), Y(st.at[1] - u[1] * 3)); k.lineTo(X(st.at[0] + u[0] * 2), Y(st.at[1] + u[1] * 2)); k.stroke(); }, "rgba(226,212,182,0.55)");
        fill((k) => { poly(k, st.box); k.fill(); }, "rgb(24,20,16)", 0.85);
      }
      // (the podium's parapet and the outer wall's top)
      fill((k) => { k.lineWidth = 0.3 * pp; poly(k, A.podium); k.stroke(); }, "rgb(150,138,118)");
      fill((k) => { k.lineWidth = 0.12 * pp; poly(k, A.podium); k.stroke(); }, "rgb(214,204,184)");
      fill((k) => { k.lineWidth = 0.9 * pp; poly(k, A.outer); k.stroke(); }, "rgb(110,98,82)");
      fill((k) => { k.lineWidth = 0.35 * pp; poly(k, A.outer.map(([x, y]) => [x - SHADOW[0] * 0.08, y - SHADOW[1] * 0.08])); k.stroke(); }, "rgb(186,172,148)");
      // (the box: planks under a red cloth, its walls)
      const bx = it.rooms.find((r) => r.kind === "box")?.poly;
      if (bx) {
        soft((k) => { poly(k, bx.map(([x, y]) => [x + SHADOW[0] * 0.5, y + SHADOW[1] * 0.5])); k.fill(); }, "rgb(10,12,18)", { blur: 0.3, alpha: 0.4, box: boxAround([bboxOf(bx)], 1) });
        fill((k) => { poly(k, bx); k.fill(); }, tex("floor.wood", 4));
        const c = bx.reduce((q, p) => [q[0] + p[0] / 4, q[1] + p[1] / 4], [0, 0]), sh = bx.map(([x, y]) => [c[0] + (x - c[0]) * 0.7, c[1] + (y - c[1]) * 0.6]);
        fill((k) => { poly(k, sh); k.fill(); }, "rgb(122,28,32)", 0.75);
        fill((k) => { k.lineWidth = 0.06 * pp; poly(k, sh); k.stroke(); }, "rgb(214,170,70)");
      }
      arenaWalls({ ...it, walls: it.walls.filter((w) => !w.outer) }, 0.3);
      for (const w of it.walls.filter((x) => x.type === "rail" && bx && bx.some((p) => Math.hypot(p[0] - x.a[0], p[1] - x.a[1]) < 0.01))) fill((k) => { k.lineWidth = 0.2 * pp; k.beginPath(); k.moveTo(X(w.a[0]), Y(w.a[1])); k.lineTo(X(w.b[0]), Y(w.b[1])); k.stroke(); }, "rgb(214,204,184)");
      if (s === "winter") for (const r of rows) soft((k) => { k.beginPath(); sub(k, r.poly); if (bx) sub(k, bx); k.fill("evenodd"); }, "rgb(240,244,248)", { alpha: 0.4, box, noise: () => noiseMask("stands-snow", 0.6, 0.5, 0.35) });
      return;
    }
    // (the undercroft)
    for (const r of it.rooms) fill((k) => { poly(k, r.poly); k.fill(); }, tex("floor.stone", r.kind === "corridor" ? 3 : 5));
    for (const r of it.rooms.filter((x) => x.kind !== "corridor")) fill((k) => { poly(k, r.poly); k.fill(); }, "rgb(40,32,24)", 0.3);
    arenaWalls(it, 0.35);
    for (const st of items("stairs").filter((x) => x.arena && x.lift && x.from === it.from)) {
      fill((k) => { poly(k, st.box); k.fill(); }, tex("floor.wood", 6));
      fill((k) => { k.lineWidth = 0.08 * pp; poly(k, st.box); k.stroke(); }, "rgb(60,40,24)");
      fill((k) => { for (const p of st.box) { k.beginPath(); k.arc(X(p[0]), Y(p[1]), 0.12 * pp, 0, 2 * Math.PI); k.fill(); } }, "rgb(50,50,54)");
    }
  }
  /**
   * A floor above or below the ground (1 and up, -1 a cellar) as a level of its own: empty but for the buildings with
   * that floor (a cellar dark rock all around), each with its floors, a shadow inside its walls and, from above, on
   * the ground below; its walls between rooms and its outer walls with windows (a cellar's stone, with none).
   */
  function paintFloor(f) {
    const its = items("interior").filter((it) => it.floor === f && meets(bboxOf(it.rooms.flatMap((r) => r.poly)), 2));
    if (f < 0 && its.some((it) => it.ship)) {
      // (below a ship's deck: the dark of the water around its hull)
      g.fillStyle = "rgb(10,20,28)"; g.fillRect(0, 0, W, H);
      soft((k) => k.fillRect(0, 0, W, H), "rgb(24,44,58)", { noise: noiseMask("hold-water", 3, 0.2, 0.4), alpha: 0.5 });
    } else if (f < 0) {
      g.fillStyle = "rgb(28,25,22)"; g.fillRect(0, 0, W, H);
      soft((k) => k.fillRect(0, 0, W, H), "rgb(54,48,42)", { noise: noiseMask("cellar-rock", 2.5, 0.15, 0.35), alpha: 0.55 });
    }
    // (the wall walk: the curtain's top at its own level, its shadow falling on the yard below)
    if (f === CASTLE.walk && curtains.length) {
      soft((k) => { for (const w of curtains) line(k, w.path.map(([x, y]) => [x + SHADOW[0] * 0.35, y + SHADOW[1] * 0.35]), (w.thickness ?? 2.4) + 0.3); }, "rgb(10,12,18)", { blur: 0.35, alpha: 0.45, box: boxAround(curtains.map((w) => bboxOf(w.path)), 3) });
      wallTops(curtains);
    }
    // (a tree village's crowns under its bridges and platforms)
    if (f === 1) groveCrowns();
    for (const it of its) {
      if (it.arena) { arenaFloor(it); continue; }
      if (it.grove) { groveFloor(it); continue; }
      if (it.ledge) { ledgeFloor(it); continue; }
      if (it.ship) { shipFloor(it, f); continue; }
      if (it.below) { belowFloor(it); continue; }
      const mine = feet.filter(({ b }) => (b.group ?? b.id) === it.group);
      const b = mine[0]?.b, rot = b?.rot ?? 0, woodV = b ? Math.round(b.cx * 3 + b.cy) + 7 * f : 0;
      const box = boxAround(mine.map((x) => x.bb), 1);
      if (!mine.length) continue;
      // (from above, the floor's edge throws a shadow out onto the ground below)
      if (f > 0) soft((k) => { for (const { f: fp } of mine) { poly(k, fp); k.fill(); } for (const r of it.rooms.filter((x) => x.outside)) { poly(k, r.poly); k.fill(); } }, "rgb(10,12,18)", { blur: 0.35, alpha: 0.5, box: boxAround([box, ...it.rooms.filter((x) => x.outside).map((r) => bboxOf(r.poly))], 1) });
      const works = it.material === "masonry";
      const base = f < 0 || works ? "floor.stone" : "floor.wood";
      for (const { f: fp } of mine) fill((k) => { poly(k, fp); k.fill(); }, tex(base, base === "floor.wood" ? woodV : 0, rot));
      for (const r of it.rooms) {
        const role = ROOM_FLOOR[r.floor] ?? "floor.wood";
        // (one outside the walls, a balcony or a gallery, isn't under the building's floor)
        if (role === base && !r.outside) continue;
        fill((k) => { poly(k, r.poly); k.fill(); }, tex(role, role === "floor.wood" ? woodV : 0, rot));
        // (an edge to a balcony, a landing, a bridge; a gallery's ring has its railing, and its outline a seam across it)
        if (r.outside && r.kind !== "gallery") fill((k) => { k.lineWidth = 0.06 * pp; poly(k, r.poly); k.stroke(); }, "rgba(30,24,18,0.6)");
      }
      soft((k) => { k.lineWidth = 0.8 * pp; k.lineJoin = "miter"; for (const { f: fp } of mine) { poly(k, fp); k.stroke(); } }, "rgb(10,12,18)", { blur: 0.25, alpha: f < 0 ? 0.5 : 0.35, box });
      if (it.attic && Array.isArray(it.eaves)) atticEaves(it, mine, rot);
      const im = art(`wall.${it.material}`, 0);
      if (!it.tower) for (const w of it.walls.filter((x) => x.type === "wall" && !x.join)) {
        if (im) strip(im, w.a, w.b, 0, 0, 0, { width: it.thickness });
        else fill((k) => stroke(k, [w.a, w.b], it.thickness, "butt"), "rgb(110,96,78)");
      }
      // (a crypt's tombs, niches and bones, painted on its floor)
      if (!it.tower) drawnPieces(it.furniture, woodV);
      const sh = items("shell").find((x) => x.group === it.group);
      // (a tower's floor: its pieces, its railings and bars, and its top's own walls: a roof's battlements, a lantern's
      // glass, else its masonry with its doors, slits, arches or breaches)
      if (it.tower && sh) {
        if (it.roof) towerRoof(it, sh);
        else if (it.lantern) towerLantern(it);
        else if (it.outer) masonry(it.foot ?? sh.foot, it.inner ?? sh.floor, it.outer, sh.thickness);
        drawnPieces(it.furniture, woodV);
        towerWalls(it);
        continue;
      }
      if (!sh || !it.outer) continue;
      if (works) { masonry(it.foot ?? sh.foot, it.inner ?? it.rooms[0]?.poly ?? sh.floor, it.outer, sh.thickness); continue; }
      const om = art(`wall.${it.material}`, sh.variant), win = art("window.small", sh.variant);
      const half = sh.thickness, phase = (sh.variant % 7) * 0.37 + f * 0.5;
      for (const w of it.outer.filter((x) => x.type === "wall")) {
        if (om) strip(om, w.a, w.b, w.corner?.[0] ? half : 0, w.corner?.[1] ? half : 0, phase, { width: sh.thickness, clip: w.clip });
        else fill((k) => stroke(k, [w.a, w.b], sh.thickness, w.corner?.[0] || w.corner?.[1] ? "square" : "butt"), "rgb(110,96,78)");
      }
      for (const w of it.outer.filter((x) => x.type === "window")) {
        const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
        g.save(); g.translate(X(m[0]), Y(m[1])); g.rotate(Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]));
        if (win) { const band = bandOf(win), ky = (sh.thickness * ART_PX) / band.h; g.scale(1, ky); g.drawImage(win, -pp / 2, (-band.mid / ART_PX) * pp, pp, pp); }
        else { g.fillStyle = "rgb(150,190,210)"; g.fillRect((-sh.thickness * pp) / 2, -0.04 * pp, sh.thickness * pp, 0.08 * pp); }
        g.restore();
      }
    }
    for (const st of curls(f)) curlStairs(st);
    // (a tree village's and a cliff's ladders, their tops on this level)
    shipLadders(f, (x) => x.grove || x.ledge);
    progress(1, f < 0 ? "Cellars" : "Upper floors");
  }
  return {
    ctx, H, L, W, X, Y, art, bboxOf, boxAround, clipNear, seedN, curlStairs, curls, curtains, dark, drawnPieces, feet, fill, gb, hashHere, items, line, masonry, meets, noiseMask, paintFloor, poly, pp, progress, q, rectAt, s, segHit, shipHull, shipLadders, shipMasts, greatTrunk, arenaWalls, snowCap, soft, strip, stripPath, stroke, sub, tex, towerWalls, wallTops, ways, wx1, wy1, x0, y0,
    get g() { return g; },
    setG(v) { g = v; return v; },
    // (the small pieces' canvases let go once the tile is painted)
    release() { for (const sc of scratch) if (sc) sc.c.width = sc.c.height = 1; scratch[0] = scratch[1] = null; },
  };
}

/**
 * 1. The ground: its art and two more in broad soft patches (in winter, snow, lighter snow and grass showing
 * through)
 */
function groundPass(brush) {
  const { H, L, W, X, Y, art, bboxOf, boxAround, gb, items, meets, noiseMask, poly, pp, progress, s, soft, sub, tex } = brush;
  const g = brush.g;
  progress(0.02, "Ground");
  const [gBase, gLight, gThird] = groundRoles(gb, s);
  const B = BLEND.ground;
  g.fillStyle = tex(gBase); g.fillRect(0, 0, W, H);
  // (the base laid again, another variant turned a quarter, in broad patches, so its repeat doesn't show across a
  // field; the lighter and third grounds each turned their own way)
  const A = BLEND.again;
  soft((k) => k.fillRect(0, 0, W, H), tex(gBase, 1, 90), { noise: noiseMask("battle-g0", A.scale, A.cut, A.soft), alpha: A.alpha });
  soft((k) => k.fillRect(0, 0, W, H), tex(gLight, 0, 180), { noise: noiseMask("battle-g1", B.second.scale, B.second.cut, B.second.soft), alpha: B.second.alpha });
  if (art(gThird)) soft((k) => k.fillRect(0, 0, W, H), tex(gThird, 0, 270), { noise: noiseMask("battle-g2", B.third.scale, B.third.cut, B.third.soft), alpha: B.third.alpha });
  // (in winter, rocky snow in ragged patches, the stones showing through first at their edges)
  if (s === "winter" && gb === "grass" && art("ground.snow.rocky")) soft((k) => k.fillRect(0, 0, W, H), tex("ground.snow.rocky"), { noise: noiseMask("battle-g3", B.rocky.scale, B.rocky.cut, B.rocky.soft), alpha: B.rocky.alpha, lift: B.rocky.lift, gain: B.rocky.gain });
  // (broad soft shade, so no wide stretch reads flat)
  soft((k) => k.fillRect(0, 0, W, H), "rgb(40,48,64)", { noise: noiseMask("battle-shade", B.shade.scale, B.shade.cut, B.shade.soft), alpha: B.shade.alpha, op: "multiply" });
  const levels = items("level").filter((Lv) => Lv.rings.some((r) => r.length >= 3 && meets(bboxOf(r), 2)));
  coverOf(brush, levels);

  // 1b. A quarter's own ground (a crafts quarter's dirt), worn into ragged, height-blended patches with grass between;
  // a paved quarter's paving belongs to its streets and squares, so the ground behind its houses is worn yard, earth
  // and garden
  for (const q of L.items.filter(isQuarter)) {
    const bb = bboxOf(q.poly);
    if (!meets(bb, 1)) continue;
    const Q = BLEND.quarter, role = PAVING[q.surface] ? `surface.trodden.${s}` : quarterRole(q, s);
    soft((k) => { poly(k, q.poly); k.fill(); }, tex(role), { blur: 0.5, alpha: Math.min(q.alpha ?? 0.7, Q.alpha), noise: () => noiseMask(`battle-q-${q.id}`, Q.scale, Q.cut, Q.soft), box: bb, lift: Q.lift, gain: Q.gain });
  }

  // 1c. Height: the lower a level, the darker its ground; a stream's bed of stones under its water; then a forest
  // floor under the woods
  // (the bed's stones only on its floor: up the banks each tier's top is the ground's own grass)
  for (const Lv of levels.filter((x) => x.bed && !x.within)) {
    const w = L.items.find((i) => i.id === Lv.water && Array.isArray(i.path));
    const floor = w ? waterBand(w, shelfOf(Lv.style) + 0.1) : Lv.rings;
    const box = boxAround(floor.map(bboxOf), 0.2);
    soft((k) => { k.beginPath(); for (const r of floor) sub(k, r); k.fill("evenodd"); }, tex(`surface.bed.${s}`), { blur: 0.2, box });
  }
  // (a rise's top in winter: thin, rocky snow in patches)
  if (s === "winter" && art("ground.snow.rocky")) for (const Lv of levels.filter((x) => x.elevation > 0 && !x.bed)) {
    const box = boxAround(Lv.rings.map(bboxOf), 0.4), R = BLEND.ground.rise;
    soft((k) => { k.beginPath(); for (const r of Lv.rings) sub(k, r); k.fill("evenodd"); }, tex("ground.snow.rocky"), { blur: 0.4, alpha: R.alpha, noise: () => noiseMask(`battle-rise-${Lv.id}`, R.scale, R.cut, R.soft), box, lift: R.lift, gain: R.gain });
  }
  for (const Lv of levels.filter((x) => x.elevation < 0)) {
    const box = boxAround(Lv.rings.map(bboxOf), 0.4);
    soft((k) => { k.beginPath(); for (const r of Lv.rings) sub(k, r); k.fill("evenodd"); }, "rgb(14,20,34)", { blur: 0.35, alpha: Math.min(0.45, (-Lv.elevation / 10) * 0.3), box });
  }
  // (a wood's own trees, not a park's or a hedgerow's; none in winter)
  const woods = s === "winter" ? [] : L.items.filter((i) => i.kind === "tree" && i.wild && meets([i.x, i.y, i.x, i.y], 4));
  if (woods.length && art(`ground.forest.${s}`)) soft((k) => { for (const t of woods) { k.beginPath(); k.arc(X(t.x), Y(t.y), 3.2 * pp, 0, 2 * Math.PI); k.fill(); } }, tex(`ground.forest.${s}`), { blur: 0.9, alpha: 0.4, noise: () => noiseMask("battle-forest", 4, -0.15, 0.3), box: boxAround(woods.map((t) => [t.x, t.y, t.x, t.y]), 3.5), rag: { key: "battle-rag-forest", scale: 1.1 } });
  // (each rough square's ground, laid on the squares its region lies on, so what slows a walker can be seen where
  // it does: leaf litter under undergrowth, gravel under rubble, its edges ragged; in clusters of squares near each
  // other, each worked on in its own box)
  const R = BLEND.rough, rough = roughCells(L.items, s);
  for (const [role, all] of rough) {
    const near = all.filter(([x, y]) => meets([x, y, x + 1, y + 1], 1)), seen = new Set(), key = ([x, y]) => `${x},${y}`, at = new Map(near.map((c) => [key(c), c]));
    for (const c0 of near) {
      if (seen.has(key(c0))) continue;
      const list = [], stack = [c0];
      seen.add(key(c0));
      while (stack.length) {
        const c = stack.pop(); list.push(c);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const n = at.get(`${c[0] + dx},${c[1] + dy}`); if (n && !seen.has(key(n))) { seen.add(key(n)); stack.push(n); } }
      }
      const e = R.grow, box = boxAround(list.map(([x, y]) => [x, y, x + 1, y + 1]), 0.3);
      soft((k) => { k.beginPath(); for (const [x, y] of list) k.rect(X(x - e), Y(y - e), (1 + 2 * e) * pp, (1 + 2 * e) * pp); k.fill(); }, tex(role), { blur: R.blur, alpha: R.alpha, box, rag: { key: "battle-rag-rough" } });
    }
  }
  accentsOf(brush, rough);
  Object.assign(brush, { levels, rough });
}

/**
 * Ground cover by place, on grass out of doors: the grass muted a little, broad lusher and drier patches, lusher
 * and darker near water and in the shade north of each building, paler and drier on a rise; then its accents, flowers
 * or fallen leaves by season in small clusters on open grass. Painted before a quarter's own ground, so a market's
 * dirt isn't greened.
 */
function coverOf(brush, levels) {
  const { L, X, Y, bboxOf, boxAround, feet, gb, hashHere, items, meets, noiseMask, pp, s, soft, W, H } = brush;
  if (gb !== "grass" || s === "winter" || items("rock").length) return;
  const C = BLEND.cover, all = (k) => k.fillRect(0, 0, W, H);
  { const g = brush.g; g.save(); g.globalAlpha = C.mute; g.globalCompositeOperation = "saturation"; g.fillStyle = "rgb(128,128,128)"; g.fillRect(0, 0, W, H); g.restore(); }
  soft(all, C.lush.color, { noise: noiseMask("battle-lush", C.lush.scale, C.lush.cut, C.lush.soft), alpha: C.lush.alpha, op: "multiply" });
  soft(all, C.dry.color, { noise: noiseMask("battle-dry", C.dry.scale, C.dry.cut, C.dry.soft), alpha: C.dry.alpha });
  // (near water: a band out from each stream and pond's edge)
  const waters = items("water").filter((w) => !w.frozen && ((Array.isArray(w.path) && w.path.length >= 2) || (Array.isArray(w.poly) && w.poly.length >= 3)));
  const wbb = (w) => (w.path ? bboxOf(w.path).map((v, i) => v + (i < 2 ? -1 : 1) * ((w.width ?? 1) / 2 + C.water.reach)) : bboxOf(w.poly).map((v, i) => v + (i < 2 ? -1 : 1) * C.water.reach));
  const near = waters.filter((w) => meets(wbb(w), C.water.blur * 3));
  if (near.length) soft((k) => {
    k.lineCap = "round"; k.lineJoin = "round";
    for (const w of near) {
      k.beginPath();
      if (w.path) { w.path.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); k.lineWidth = ((w.width ?? 1) + 2 * C.water.reach) * pp; k.stroke(); }
      else { w.poly.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); k.closePath(); k.fill(); k.lineWidth = 2 * C.water.reach * pp; k.stroke(); }
    }
  }, C.lush.color, { blur: C.water.blur, alpha: C.water.alpha, op: "multiply", noise: () => noiseMask("battle-lush-water", 3, -0.3, 0.4), box: boxAround(near.map(wbb)) });
  // (in shade: the ground a building's shadow falls on, a little farther, greener)
  const shaded = feet.filter(({ bb }) => meets(shadowBox(bb, C.shade.reach), C.shade.blur * 3));
  if (shaded.length) soft((k) => {
    for (const { f } of shaded) for (let t = 0; t <= 1.001; t += 0.25) {
      const dx = SHADOW[0] * C.shade.reach * t, dy = SHADOW[1] * C.shade.reach * t;
      k.beginPath(); f.forEach(([x, y], i) => (i ? k.lineTo(X(x + dx), Y(y + dy)) : k.moveTo(X(x + dx), Y(y + dy)))); k.closePath(); k.fill();
    }
  }, C.lush.color, { blur: C.shade.blur, alpha: C.shade.alpha, op: "multiply", box: boxAround(shaded.map(({ bb }) => shadowBox(bb, C.shade.reach)), 0.5) });
  // (a rise's top drier and paler)
  const rises = levels.filter((Lv) => Lv.elevation > 0 && !Lv.bed && !Lv.within);
  // (once over all of them together: a hill's bands lie one inside the next, and laid one by one they'd stack)
  if (rises.length) soft((k) => { for (const Lv of rises) { k.beginPath(); for (const r of Lv.rings) { r.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); k.closePath(); } k.fill("evenodd"); } }, C.dry.color, { blur: C.rise.blur, alpha: C.rise.alpha, noise: () => noiseMask("battle-dry-rise", 4, -0.2, 0.4), box: boxAround(rises.flatMap((Lv) => Lv.rings.map(bboxOf)), 0.5) });
}

/**
 * The season's accents on open grass, out of doors (as coverOf): on a lattice of cells anchored to the map (so every
 * tile agrees), now and then a small cluster of flowers (spring, summer) or fallen leaves (autumn), kept clear of
 * buildings, ways, worn paths, every surface (yards, quarters, gardens, squares), water, ditches, fires and the rough
 * squares. Returns [{ p, r (squares), color, kind, turn }] for the cells over box [x0, y0, x1, y1].
 */
export function accentSpots(L, box, rough = roughCells(L.items, L.season)) {
  const set = ACCENTS[L.season], gb = L.items.find((i) => i.kind === "ground")?.base ?? "grass";
  if (!set || gb !== "grass" || L.items.some((i) => i.kind === "rock")) return [];
  const A = BLEND.accent, seedN = seedNumber(L), hash = (a, b, k) => hashAt(a, b, k, seedN);
  const items = (kind) => L.items.filter((i) => i.kind === kind);
  const bb = (pts) => pts.reduce((o, [x, y]) => [Math.min(o[0], x), Math.min(o[1], y), Math.max(o[2], x), Math.max(o[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
  // (what accents keep clear of: each as a test of a point, with its box to skip it quickly)
  const away = [];
  for (const b of items("building")) { const f = footprint(b); away.push({ bb: bb(f), hit: (p) => pointInPolygon(p, f) || distanceToPath(p, [...f, f[0]]) < A.clear }); }
  for (const w of items("way").filter((w) => !w.faint && Array.isArray(w.path) && w.path.length >= 2)) away.push({ bb: bb(w.path), pad: (w.width ?? 1) / 2 + A.clear, hit: (p) => distanceToPath(p, w.path) < (w.width ?? 1) / 2 + A.clear });
  for (const w of items("worn").filter((w) => Array.isArray(w.path) && w.path.length >= 2)) away.push({ bb: bb(w.path), pad: (w.width ?? 0.9) / 2 + 0.6, hit: (p) => distanceToPath(p, w.path) < (w.width ?? 0.9) / 2 + 0.6 });
  for (const sf of items("surface").filter((i) => Array.isArray(i.poly) && i.poly.length >= 3)) away.push({ bb: bb(sf.poly), pad: 0.5, hit: (p) => pointInPolygon(p, sf.poly) || distanceToPath(p, [...sf.poly, sf.poly[0]]) < 0.5 });
  for (const w of items("water").filter((w) => Array.isArray(w.path) && w.path.length >= 2)) away.push({ bb: bb(w.path), pad: (w.width ?? 1) / 2 + 0.6, hit: (p) => distanceToPath(p, w.path) < (w.width ?? 1) / 2 + 0.6 });
  for (const w of items("water").filter((w) => Array.isArray(w.poly) && w.poly.length >= 3)) away.push({ bb: bb(w.poly), pad: 0.6, hit: (p) => pointInPolygon(p, w.poly) || distanceToPath(p, [...w.poly, w.poly[0]]) < 0.6 });
  for (const d of items("ditch").filter((d) => Array.isArray(d.path) && d.path.length >= 2)) away.push({ bb: bb(d.path), pad: (d.width ?? 2) / 2 + 0.4, hit: (p) => distanceToPath(p, d.path) < (d.width ?? 2) / 2 + 0.4 });
  for (const f of firesOf(L.items)) away.push({ bb: [f.x, f.y, f.x, f.y], pad: BLEND.worn.fire + 0.4, hit: (p) => Math.hypot(p[0] - f.x, p[1] - f.y) < BLEND.worn.fire + 0.4 });
  const roughAt = new Set([...rough.values()].flat().map(([x, y]) => `${x},${y}`));
  const clearAt = (p) => !roughAt.has(`${Math.floor(p[0])},${Math.floor(p[1])}`) && !away.some(({ bb: b, pad = A.clear, hit }) => p[0] > b[0] - pad && p[0] < b[2] + pad && p[1] > b[1] - pad && p[1] < b[3] + pad && hit(p));
  const c = A.cell, m = A.spread + 0.2, out = [];
  for (let cy = Math.floor((box[1] - m) / c); cy * c < box[3] + m; cy++) for (let cx = Math.floor((box[0] - m) / c); cx * c < box[2] + m; cx++) {
    if (hash(cx, cy, 401) >= A.chance) continue;
    const at = [(cx + 0.2 + hash(cx, cy, 402) * 0.6) * c, (cy + 0.2 + hash(cx, cy, 403) * 0.6) * c];
    if (at[0] < box[0] - m || at[0] > box[2] + m || at[1] < box[1] - m || at[1] > box[3] + m || !clearAt(at)) continue;
    // (a cluster keeps to one or two of the set's colors)
    const k0 = Math.floor(hash(cx, cy, 404) * set.colors.length), k1 = Math.floor(hash(cx, cy, 405) * set.colors.length);
    const n = A.flowers[0] + Math.floor(hash(cx, cy, 406) * (A.flowers[1] - A.flowers[0] + 1));
    for (let i = 0; i < n; i++) {
      const a = hash(cx, cy, 410 + i) * 2 * Math.PI, d = Math.sqrt(hash(cx, cy, 430 + i)) * A.spread;
      const q = [at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d];
      // (none of a cluster's flowers on a rough square: its litter or gravel lies over them)
      if (roughAt.has(`${Math.floor(q[0])},${Math.floor(q[1])}`)) continue;
      out.push({ p: q, r: (A.size[0] + hash(cx, cy, 450 + i) * (A.size[1] - A.size[0])) * (set.kind === "leaf" ? A.leaf : 1), color: set.colors[hash(cx, cy, 470 + i) < 0.85 ? k0 : k1], kind: set.kind, turn: hash(cx, cy, 490 + i) * Math.PI });
    }
  }
  return out;
}
function accentsOf(brush, rough) {
  const { L, X, Y, pp, wx1, wy1, x0, y0 } = brush;
  const g = brush.g;
  for (const { p, r: rs, color, kind, turn } of accentSpots(L, [x0, y0, wx1, wy1], rough)) {
    const r = rs * pp;
    g.save();
    if (kind === "leaf") {
      // (its shadow the sun's way, then the leaf turned as it fell)
      g.translate(X(p[0]) + SHADOW[0] * r * 0.4, Y(p[1]) + SHADOW[1] * r * 0.4); g.rotate(turn);
      g.fillStyle = "rgba(20,24,30,0.3)"; g.beginPath(); g.ellipse(0, 0, r * 1.5, r * 0.75, 0, 0, 2 * Math.PI); g.fill();
      g.restore(); g.save(); g.translate(X(p[0]), Y(p[1])); g.rotate(turn);
      g.fillStyle = color; g.beginPath(); g.ellipse(0, 0, r * 1.5, r * 0.75, 0, 0, 2 * Math.PI); g.fill();
      g.strokeStyle = "rgba(60,30,14,0.45)"; g.lineWidth = Math.max(0.5, r * 0.18); g.beginPath(); g.moveTo(-r * 1.3, 0); g.lineTo(r * 1.3, 0); g.stroke();
    } else {
      g.fillStyle = "rgba(20,30,20,0.35)"; g.beginPath(); g.arc(X(p[0]) + SHADOW[0] * r * 0.5, Y(p[1]) + SHADOW[1] * r * 0.5, r * 1.05, 0, 2 * Math.PI); g.fill();
      g.fillStyle = color; g.beginPath(); g.arc(X(p[0]), Y(p[1]), r, 0, 2 * Math.PI); g.fill();
      g.fillStyle = "rgba(250,236,150,0.85)"; g.beginPath(); g.arc(X(p[0]), Y(p[1]), r * 0.32, 0, 2 * Math.PI); g.fill();
    }
    g.restore();
  }
}

/**
 * 1e. Hills, mountains and marshes: shaded ring by ring, rocks of rough stone, a marsh's pools and reeds
 */
function reliefPass(brush) {
  const { X, Y, items, meets, pp, s } = brush;
  if (!items("relief").length) return;
  const winter = s === "winter";
  paintRelief(brush.g, items("relief"), { X, Y, pp, near: (b) => meets(b, 1), contours: false, grain: 2, colors: { ink: "rgb(60,52,42)", light: "rgb(255,250,236)", shade: "rgb(28,26,38)", stone: winter ? "rgb(214,218,222)" : "rgb(140,134,124)", stoneInk: "rgba(40,36,30,0.7)", water: "rgb(64,96,104)", waterInk: "rgba(30,50,56,0.7)", reed: winter ? "rgb(170,158,120)" : "rgb(150,146,78)", marsh: winter ? "rgba(200,206,212,0.4)" : "rgba(70,86,52,0.4)" } });
}

/**
 * 1d. Caves and dungeons: the rock, dark and rough, with the floor carved out of it (a cave's earth and stone, a
 * dungeon's flagstones), a shadow along the foot of every rock wall and its edge inked; the floor's wear (cracks, moss,
 * puddles; rubble comes with the props), and a door's sill where a corridor meets a room. Underground, no season shows.
 */
function undergroundPass(brush) {
  const { X, Y, art, bboxOf, boxAround, fill, hashHere, items, meets, noiseMask, poly, pp, progress, rectAt, soft, stroke, sub, tex } = brush;
  const rocks = items("rock").filter((rk) => meets(bboxOf(rk.ring), 2));
  if (!rocks.length) return;
  progress(0.05, "Caves and dungeons");
  const rockRole = "stone.rough.summer";
  for (const rk of rocks) {
    const box = boxAround([bboxOf(rk.ring)], 1);
    const carve = (k) => { k.beginPath(); for (const r of rk.holes) sub(k, r); };
    // The rock: rough stone, laid again turned in broad patches (its tile's repeat broken up), darkened, in patches
    const rockShape = (k) => { k.beginPath(); sub(k, rk.ring); for (const r of rk.holes) sub(k, r); k.fill("evenodd"); };
    fill(rockShape, tex(rockRole));
    for (const [n, R] of ROCK_AGAIN.entries()) soft(rockShape, tex(rockRole, n % 2, R.turn, R.zoom), { noise: () => noiseMask(`rock-again${n}-${rk.id}`, R.scale, R.cut, R.soft), alpha: R.alpha, box });
    soft(rockShape, "rgb(14,12,12)", { noise: () => noiseMask(`rock-mottle-${rk.id}`, ROCK_MOTTLE.scale, ROCK_MOTTLE.cut, ROCK_MOTTLE.soft), alpha: ROCK_MOTTLE.alpha, box });
    soft((k) => { k.beginPath(); sub(k, rk.ring); for (const r of rk.holes) sub(k, r); k.fill("evenodd"); }, "rgb(26,22,20)", { alpha: 0.62, box });
    soft((k) => { k.beginPath(); sub(k, rk.ring); for (const r of rk.holes) sub(k, r); k.fill("evenodd"); }, "rgb(70,62,54)", { noise: () => noiseMask(`rock-${rk.id}`, 2.2, 0.1, 0.35), alpha: 0.5, box });
    // The floor: a cave's or a mine's its own art where there is some (Forgotten Adventures' cave floor), less rock laid
    // over it; else earth with rock in patches; a dungeon's flagstones
    if (rk.style === "cave" || rk.rough) {
      const own = !!art("floor.cave");
      fill((k) => { carve(k); k.fill("evenodd"); }, tex(own ? "floor.cave" : "surface.dirt.summer"));
      soft((k) => { carve(k); k.fill("evenodd"); }, tex(rockRole), { noise: noiseMask(`cave-${rk.id}`, 3, 0.05, 0.4), alpha: own ? 0.3 : 0.55, box });
    } else fill((k) => { carve(k); k.fill("evenodd"); }, tex("floor.stone"));
    soft((k) => { carve(k); k.fill("evenodd"); }, "rgb(18,16,22)", { alpha: 0.25, box });
    // A shadow inside along the walls, then the walls' edge
    soft((k) => { k.lineWidth = 0.9 * pp; k.lineJoin = "round"; for (const r of rk.holes) { k.beginPath(); sub(k, r); k.stroke(); } }, "rgb(8,8,12)", { blur: 0.35, alpha: 0.7, box });
    fill((k) => { for (const r of rk.holes) stroke(k, [...r, r[0]], 0.08); }, "rgb(20,17,15)");
  }
  // The wear
  for (const w of items("wear").filter((w) => meets([w.x, w.y, w.x, w.y], 1))) {
    const r = 0.45 * (w.s ?? 1);
    if (w.class === "crack") {
      const a = (w.rot * Math.PI) / 180, pts = [];
      for (let t = -1; t <= 1.001; t += 0.25) pts.push([w.x + Math.cos(a) * t * r + (hashHere(w.x, w.y, t * 7) - 0.5) * 0.18, w.y + Math.sin(a) * t * r + (hashHere(w.y, w.x, t * 5) - 0.5) * 0.18]);
      fill((k) => stroke(k, pts, 0.035), "rgba(12,10,10,0.75)");
    } else if (w.class === "moss") {
      soft((k) => { k.beginPath(); k.arc(X(w.x), Y(w.y), r * pp, 0, 2 * Math.PI); k.fill(); }, "rgb(64,92,46)", { blur: 0.2, alpha: 0.55, noise: noiseMask("moss", 0.8, -0.1, 0.3), box: [w.x - 1, w.y - 1, w.x + 1, w.y + 1] });
    } else if (w.class === "puddle") {
      soft((k) => { k.beginPath(); k.ellipse(X(w.x), Y(w.y), r * pp, r * 0.7 * pp, (w.rot * Math.PI) / 180, 0, 2 * Math.PI); k.fill(); }, "rgb(30,44,58)", { blur: 0.12, alpha: 0.75, box: [w.x - 1, w.y - 1, w.x + 1, w.y + 1] });
      fill((k) => { k.beginPath(); k.ellipse(X(w.x - r * 0.25), Y(w.y - r * 0.2), r * 0.35 * pp, r * 0.15 * pp, (w.rot * Math.PI) / 180, 0, 2 * Math.PI); k.fill(); }, "rgba(170,190,205,0.25)");
    }
  }
  // A mine's works (mine.mjs): its cart track, sleepers under two iron rails; its timbers, a post at each wall and the
  // beam across overhead with its shadow
  for (const t of items("track").filter((x) => meets(bboxOf(x.path), 1))) {
    const G = 0.32;
    fill((k) => { k.lineCap = "butt"; k.lineWidth = 0.13 * pp; let carry = 0; for (let i = 1; i < t.path.length; i++) { const a = t.path[i - 1], b = t.path[i], L2 = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L2) continue; const u = [(b[0] - a[0]) / L2, (b[1] - a[1]) / L2], v = [-u[1], u[0]]; for (let d = carry; d < L2; d += 0.5) { const m = [a[0] + u[0] * d, a[1] + u[1] * d]; k.beginPath(); k.moveTo(X(m[0] - v[0] * (G + 0.16)), Y(m[1] - v[1] * (G + 0.16))); k.lineTo(X(m[0] + v[0] * (G + 0.16)), Y(m[1] + v[1] * (G + 0.16))); k.stroke(); } carry = ((carry - L2) % 0.5 + 0.5) % 0.5; } }, "rgb(92,68,44)");
    for (const side of [-1, 1]) {
      const rail = offsetPath(t.path, side * G);
      fill((k) => stroke(k, rail, 0.1, "butt"), "rgb(34,32,30)");
      fill((k) => stroke(k, offsetPath(t.path, side * (G - 0.02)), 0.025, "butt"), "rgba(170,166,158,0.7)");
    }
  }
  for (const tb of items("timber").filter((x) => meets(bboxOf([x.a, x.b]), 1))) {
    const L2 = Math.hypot(tb.b[0] - tb.a[0], tb.b[1] - tb.a[1]) || 1, u = [(tb.b[0] - tb.a[0]) / L2, (tb.b[1] - tb.a[1]) / L2], deg = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
    // (the cap beam overhead and its shadow on the floor, then a squared post at each wall under its ends)
    soft((k) => stroke(k, [[tb.a[0] + SHADOW[0] * 0.25, tb.a[1] + SHADOW[1] * 0.25], [tb.b[0] + SHADOW[0] * 0.25, tb.b[1] + SHADOW[1] * 0.25]], 0.3, "butt"), "rgb(12,10,8)", { blur: 0.12, alpha: 0.45, box: boxAround([bboxOf([tb.a, tb.b])], 0.8) });
    fill((k) => stroke(k, [tb.a, tb.b], TIMBER.beam, "butt"), "rgba(78,56,36,0.8)");
    fill((k) => stroke(k, [tb.a, tb.b], TIMBER.beam * 0.3, "butt"), "rgba(150,112,72,0.45)");
    for (const [p, s2] of [[tb.a, 1], [tb.b, -1]]) {
      const c = [p[0] + u[0] * s2 * (TIMBER.post / 2), p[1] + u[1] * s2 * (TIMBER.post / 2)];
      fill((k) => { poly(k, rectAt(c[0] + SHADOW[0] * 0.12, c[1] + SHADOW[1] * 0.12, TIMBER.post, TIMBER.post, deg)); k.fill(); }, "rgba(10,8,6,0.5)");
      fill((k) => { poly(k, rectAt(c[0], c[1], TIMBER.post, TIMBER.post, deg)); k.fill(); }, "rgb(112,82,52)");
      fill((k) => { k.lineWidth = 0.04 * pp; poly(k, rectAt(c[0], c[1], TIMBER.post, TIMBER.post, deg)); k.stroke(); }, "rgb(44,30,18)");
      fill((k) => { poly(k, rectAt(c[0] - SHADOW[0] * 0.06, c[1] - SHADOW[1] * 0.06, TIMBER.post * 0.5, TIMBER.post * 0.5, deg)); k.fill(); }, "rgba(170,132,90,0.35)");
    }
  }
  // A mine's spoil heap (mine.mjs): broken rock heaped against a wall, a gravel mound lit on its sunward side, its
  // shadow away from it
  for (const sh of items("spoil").filter((x) => meets([x.at[0] - x.r, x.at[1] - x.r, x.at[0] + x.r, x.at[1] + x.r], 1))) {
    const [x, y] = sh.at, rad = sh.r, bx = [x - rad - 1, y - rad - 1, x + rad + 1, y + rad + 1];
    const edge = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 2 * Math.PI, d = rad * (0.82 + 0.3 * hashHere(x + i, y, 11)); return [x + Math.cos(a) * d, y + Math.sin(a) * d]; });
    soft((k) => { poly(k, edge.map(([px, py]) => [px + SHADOW[0] * 0.3, py + SHADOW[1] * 0.3])); k.fill(); }, "rgb(8,6,6)", { blur: 0.3, alpha: 0.55, box: bx });
    soft((k) => { poly(k, edge); k.fill(); }, tex("surface.gravel.summer"), { blur: 0.12, box: bx });
    const gr = brush.g.createRadialGradient(X(x - SHADOW[0] * rad * 0.35), Y(y - SHADOW[1] * rad * 0.35), rad * 0.1 * pp, X(x), Y(y), rad * pp);
    gr.addColorStop(0, "rgba(236,222,200,0.55)"); gr.addColorStop(0.5, "rgba(150,134,116,0.15)"); gr.addColorStop(1, "rgba(14,10,8,0.6)");
    soft((k) => { poly(k, edge); k.fill(); }, gr, { blur: 0.12, box: bx });
  }
  // A cave's stalagmites (cave.mjs): each a cone seen from above, a pale tip in a darker skirt with its shadow; a
  // column floor to ceiling broader. And its glow: caps of fungus, or shards of crystal, by the wall
  for (const sp of items("spire").filter((t) => meets([t.x, t.y, t.x, t.y], 1))) {
    const rad = (sp.column ? 0.55 : sp.s * 0.6) * pp, x = X(sp.x), y = Y(sp.y);
    fill((k) => { k.beginPath(); k.ellipse(x + rad * 0.35, y - rad * 0.25, rad * 1.05, rad * 0.9, 0, 0, 2 * Math.PI); k.fill(); }, "rgba(10,8,8,0.45)");
    const gr = brush.g.createRadialGradient(x - rad * 0.25, y - rad * 0.25, rad * 0.05, x, y, rad);
    gr.addColorStop(0, "rgb(206,196,178)"); gr.addColorStop(0.55, "rgb(146,136,120)"); gr.addColorStop(1, "rgb(84,78,70)");
    fill((k) => { k.beginPath(); k.arc(x, y, rad, 0, 2 * Math.PI); k.fill(); }, gr);
  }
  for (const gl of items("glow").filter((t) => meets([t.x, t.y, t.x, t.y], 2))) {
    const fungus = gl.class === "fungus", n = fungus ? 9 : 7;
    soft((k) => { k.beginPath(); k.arc(X(gl.x), Y(gl.y), 0.9 * pp * gl.s, 0, 2 * Math.PI); k.fill(); }, fungus ? "rgb(110,255,170)" : "rgb(170,140,255)", { blur: 0.45, alpha: 0.35, box: [gl.x - 2, gl.y - 2, gl.x + 2, gl.y + 2] });
    for (let i = 0; i < n; i++) {
      const a = hashHere(gl.x, gl.y, i) * 6.283, d = hashHere(gl.y, gl.x, i) * 0.55 * gl.s, x = gl.x + Math.cos(a) * d, y = gl.y + Math.sin(a) * d;
      if (fungus) fill((k) => { k.beginPath(); k.arc(X(x), Y(y), (0.06 + hashHere(x, y, 2) * 0.07) * pp, 0, 2 * Math.PI); k.fill(); }, "rgb(170,255,200)");
      else fill((k) => { const b = hashHere(x, y, 3) * 6.283, l = (0.12 + hashHere(x, y, 4) * 0.14) * pp; k.beginPath(); k.moveTo(X(x) + Math.cos(b) * l, Y(y) + Math.sin(b) * l); k.lineTo(X(x) + Math.cos(b + 2.4) * l * 0.4, Y(y) + Math.sin(b + 2.4) * l * 0.4); k.lineTo(X(x) + Math.cos(b - 2.4) * l * 0.4, Y(y) + Math.sin(b - 2.4) * l * 0.4); k.closePath(); k.fill(); }, "rgb(205,185,255)");
    }
  }
  // A trap's tell (traps.mjs): scratches, holes in the walls, scorch, bones, a stain, a carved circle, a tripwire, an odd
  // flagstone; faint ones at a third of their strength, for a sharp eye
  for (const t of items("tell").filter((t) => meets([t.x, t.y, t.x, t.y], 2))) {
    const a = t.faint ? 0.32 : 0.85, sz = 0.45 * (t.s ?? 1), rot = ((t.rot ?? 0) * Math.PI) / 180;
    const at = (u, v) => [t.x + Math.cos(rot) * u - Math.sin(rot) * v, t.y + Math.sin(rot) * u + Math.cos(rot) * v];
    if (t.class === "scratches") fill((k) => { for (let i = -2; i <= 2; i++) stroke(k, [at(-sz * 1.4, i * 0.12), at(sz * 1.4, i * 0.12 + 0.05)], 0.03); }, `rgba(200,190,170,${a})`);
    else if (t.class === "holes") fill((k) => { for (let i = -2; i <= 2; i++) { const [x, y] = at(i * 0.28, 0); k.beginPath(); k.arc(X(x), Y(y), 0.05 * pp, 0, 2 * Math.PI); k.fill(); } }, `rgba(10,8,8,${a})`);
    else if (t.class === "scorch") soft((k) => { k.beginPath(); k.ellipse(X(t.x), Y(t.y), sz * 1.3 * pp, sz * pp, rot, 0, 2 * Math.PI); k.fill(); }, "rgb(18,14,12)", { blur: 0.25, alpha: a * 0.8, box: [t.x - 1.5, t.y - 1.5, t.x + 1.5, t.y + 1.5] });
    else if (t.class === "stain") soft((k) => { k.beginPath(); k.ellipse(X(t.x), Y(t.y), sz * 1.6 * pp, sz * 1.1 * pp, rot, 0, 2 * Math.PI); k.fill(); }, "rgb(52,62,44)", { blur: 0.3, alpha: a * 0.7, box: [t.x - 2, t.y - 2, t.x + 2, t.y + 2] });
    else if (t.class === "bones") fill((k) => { for (let i = 0; i < 4; i++) { const u = (hashHere(t.x, t.y, i) - 0.5) * sz * 2, v = (hashHere(t.y, t.x, i) - 0.5) * sz * 2, b = hashHere(t.x + i, t.y, 3) * Math.PI; stroke(k, [at(u - Math.cos(b) * 0.18, v - Math.sin(b) * 0.18), at(u + Math.cos(b) * 0.18, v + Math.sin(b) * 0.18)], 0.06); } }, `rgba(214,206,186,${a})`);
    else if (t.class === "circle") fill((k) => { k.lineWidth = 0.05 * pp; k.beginPath(); k.arc(X(t.x), Y(t.y), 0.8 * pp, 0, 2 * Math.PI); k.stroke(); k.beginPath(); k.arc(X(t.x), Y(t.y), 0.62 * pp, 0, 2 * Math.PI); k.stroke(); for (let i = 0; i < 6; i++) { const b = rot + (i * Math.PI) / 3; stroke(k, [[t.x + Math.cos(b) * 0.62, t.y + Math.sin(b) * 0.62], [t.x + Math.cos(b) * 0.8, t.y + Math.sin(b) * 0.8]], 0.04); } }, `rgba(150,140,175,${a})`);
    else if (t.class === "wire") fill((k) => stroke(k, [at(-0.5, 0), at(0.5, 0)], 0.02), `rgba(190,180,150,${a})`);
    else if (t.class === "flagstone") fill((k) => { const p = [at(-0.32, -0.3), at(0.34, -0.28), at(0.3, 0.33), at(-0.3, 0.3)]; k.lineWidth = 0.035 * pp; k.beginPath(); p.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); k.closePath(); k.stroke(); }, `rgba(12,10,9,${a})`);
  }
  // A set piece's lever: an iron plate on the floor against the wall, its handle standing out from it
  for (const l of items("lever").filter((l) => meets([l.at[0], l.at[1], l.at[0], l.at[1]], 1))) {
    const [wx, wy] = l.wall ?? [0, -1], px = l.at[0] + wx * 0.25, py = l.at[1] + wy * 0.25;
    fill((k) => { k.beginPath(); k.rect(X(px - (wx ? 0.08 : 0.22)), Y(py - (wy ? 0.08 : 0.22)), (wx ? 0.16 : 0.44) * pp, (wy ? 0.16 : 0.44) * pp); k.fill(); }, "rgb(52,50,54)");
    fill((k) => stroke(k, [[px, py], [px - wx * 0.45 + wy * 0.12, py - wy * 0.45 - wx * 0.12]], 0.07), "rgb(140,132,120)");
    fill((k) => { k.beginPath(); k.arc(X(px - wx * 0.45 + wy * 0.12), Y(py - wy * 0.45 - wx * 0.12), 0.07 * pp, 0, 2 * Math.PI); k.fill(); }, "rgb(160,40,32)");
  }
  // A door's sill across its opening
  for (const d of items("door").filter((d) => !d.secret && !d.portcullis && !d.shift && meets([d.a[0], d.a[1], d.b[0], d.b[1]], 1))) fill((k) => stroke(k, [d.a, d.b], 0.3, "butt"), "rgb(70,60,52)");
  // (a portcullis: only the slot its grille drops into, cut across the opening; the grille is Foundry's door art,
  // which rises when it's opened; a maze's shifting door the same slot, its stone a wall that comes and goes)
  for (const d of items("door").filter((d) => (d.portcullis || d.shift) && meets([d.a[0], d.a[1], d.b[0], d.b[1]], 1))) fill((k) => stroke(k, [d.a, d.b], 0.1, "butt"), "rgb(30,30,34)");
  // (a secret door has no sill: the passage behind it is left out of the painted floor, so the wall runs on across it)
}

/**
 * 2. Ground worn by feet around the buildings
 */
function wornPass(brush) {
  const { X, Y, bboxOf, boxAround, feet, items, meets, noiseMask, poly, pp, s, soft, stroke, tex } = brush;
  const trodden = tex(`surface.trodden.${s}`);
  const near = feet.filter(({ bb }) => meets(bb, 4));
  if (near.length) soft((k) => { k.lineJoin = "round"; k.lineWidth = 2.2 * pp; for (const { f } of near) { poly(k, f); k.stroke(); k.fill(); } }, trodden, { blur: 0.9, noise: noiseMask("battle-yard", 3, -0.2, 0.3), alpha: 0.75, box: boxAround(near.map((x) => x.bb), 1.2), rag: { key: "battle-rag-yard", scale: 0.9 } });
  // (the worn paths between doors, fires, wells and the road, and bare earth around each fire)
  const WP = BLEND.worn, paths = items("worn").filter((w) => Array.isArray(w.path) && meets(bboxOf(w.path), 2));
  if (paths.length) soft((k) => { for (const w of paths) stroke(k, w.path, w.width ?? 0.9); }, trodden, { blur: WP.blur, alpha: WP.path, noise: noiseMask("battle-worn", 1.1, -0.3, 0.4), box: boxAround(paths.map((w) => bboxOf(w.path)), 1), rag: { key: "battle-rag-worn", scale: 0.5 } });
  const fires = firesOf(brush.L.items).filter((p) => meets([p.x, p.y, p.x, p.y], WP.fire + 1));
  if (fires.length) soft((k) => { for (const f of fires) { k.beginPath(); k.arc(X(f.x), Y(f.y), WP.fire * pp, 0, 2 * Math.PI); k.fill(); } }, trodden, { blur: 0.6, alpha: WP.bare, noise: noiseMask("battle-fire-earth", 1.6, -0.25, 0.4), box: boxAround(fires.map((f) => [f.x, f.y, f.x, f.y]), WP.fire + 1), rag: { key: "battle-rag-fire" } });
  Object.assign(brush, { trodden, near });
}

/**
 * 3. Water: a trodden bank, a stony edge, the water, deeper in the middle
 */
function waterPass(brush) {
  const { H, L, W, X, Y, art, bboxOf, boxAround, clipNear, fill, hashHere, items, levels, meets, noiseMask, poly, pp, progress, s, soft, strip, stripPath, stroke, sub, tex, trodden } = brush;
  let g = brush.g;
  progress(0.15, "Water");
  // (open water: a wet line along the shore, its bed of stones and gravel showing through the clear shallows, the
  // water thicker and darker toward its deep middle, ripples drifting with a stream, white water where it runs over
  // stones; frozen water as ice over all)
  const W5 = BLEND.water;
  for (const w of items("water")) {
    const role = w.frozen ? "water.ice" : `water.${w.class}`, open = !w.frozen;
    if (Array.isArray(w.poly) && w.poly.length >= 3) {
      const bb = bboxOf(w.poly), box = [bb[0] - 1.3, bb[1] - 1.3, bb[2] + 1.3, bb[3] + 1.3];
      if (!meets(box, 2)) continue;
      const ring = [...w.poly, w.poly[0]];
      const fillIn = (rings) => (k) => { k.beginPath(); for (const r of rings) sub(k, r); k.fill("evenodd"); };
      soft((k) => { poly(k, w.poly); k.fill(); stroke(k, ring, 2.4); }, trodden, { blur: 0.5, alpha: 0.7, box, rag: { key: "battle-rag-shore" } });
      if (!open) {
        soft((k) => { poly(k, w.poly); k.fill(); stroke(k, ring, 1); }, tex(`stone.rough.${s}`), { blur: 0.25, box });
        soft((k) => { poly(k, w.poly); k.fill(); }, tex(role), { blur: 0.06, box });
        continue;
      }
      soft((k) => stroke(k, ring, W5.wet.width * 2), W5.wet.color, { blur: W5.wet.blur, alpha: W5.wet.alpha, box });
      soft((k) => { poly(k, w.poly); k.fill(); stroke(k, ring, 0.2); }, tex(`surface.bed.${s}`), { blur: 0.1, box });
      soft((k) => { poly(k, w.poly); k.fill(); }, tex(role), { blur: W5.clear.blur, alpha: W5.clear.alpha, box });
      soft(fillIn(offset([w.poly], -W5.mid.in)), tex(role), { blur: W5.mid.blur, alpha: W5.mid.alpha, box });
      soft(fillIn(offset([w.poly], -W5.deep.in)), W5.deep.color, { blur: W5.deep.blur, alpha: W5.deep.alpha, box });
    } else if (Array.isArray(w.path) && w.path.length >= 2) {
      const width = w.width ?? 1, bb = bboxOf(w.path), r = width / 2 + 1.3, box = [bb[0] - r, bb[1] - r, bb[2] + r, bb[3] + r];
      if (!meets(box, 3)) continue;
      // (in a bed below its banks the bed is its edge: no trodden bank up here)
      const inBed = levels.some((Lv) => Lv.bed && Lv.water === w.id);
      // (its own width at each point: a battle map's stream wanders, a river widens)
      const band = (add, share = 1) => (k) => { k.beginPath(); for (const r of waterBand(w, add, share)) sub(k, r); k.fill("evenodd"); };
      if (!inBed) soft(band(1.2), trodden, { blur: 0.5, alpha: 0.7, box, rag: { key: "battle-rag-shore" } });
      if (!open) {
        soft(band(inBed ? 0.25 : 0.5), tex(`stone.rough.${s}`), { blur: 0.25, alpha: inBed ? 0.6 : 1, box });
        soft(band(0), tex(role), { blur: 0.06, box });
        continue;
      }
      soft(band(W5.wet.width), W5.wet.color, { blur: W5.wet.blur, alpha: W5.wet.alpha, box });
      soft(band(0.08), tex(`surface.bed.${s}`), { blur: 0.08, box });
      soft(band(0), tex(role), { blur: W5.clear.blur, alpha: W5.clear.alpha, box });
      soft(band(0, W5.mid.share), tex(role), { blur: W5.mid.blur, alpha: W5.mid.alpha, box });
      soft(band(0, W5.deep.share), W5.deep.color, { blur: W5.deep.blur, alpha: w.class === "stream" ? W5.deep.stream : W5.deep.alpha, box });
      // (in winter, ice along its banks: ripples and white water only in the open channel between)
      flowMarks(w, box);
      if (w.shelves?.length) iceAlong(w, box);
    }
  }
  /**
   * Ripples drifting down a running water (short light strokes along its flow, now and then) and white water where
   * it runs over stones: a broken band of foam across it with a stone or two showing, every so often by chance.
   */
  /** Near a fall on this water: from a little above its brink to past its foam, where its cascade is drawn. */
  function nearFallOf(w, q) { return L.items.some((f) => f.kind === "edge" && f.fall && f.water === w.id && Array.isArray(f.path) && distanceToPath(q, f.path) < edgeSpan(f) + CASCADE.spill + 1.5); }
  function flowMarks(w, box) {
    const R = W5.ripple, F = W5.riffle, pts = resample(w.path, R.step);
    const ws = Array.isArray(w.widths) && w.widths.length === w.path.length ? w.widths : null;
    const widthAt = (p) => { if (!ws) return w.width ?? 1; let best = Infinity, at = 0; w.path.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < best) { best = d; at = i; } }); return ws[at]; };
    const strokes = [], foam = [], stones = [];
    // (where the white water lies is worked out along the whole water, the same in every tile; only what's near this
    // tile is drawn)
    let since = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      since += R.step;
      const riffle = since >= F.every && hashHere(p[0], p[1], 35) < F.chance && widthAt(p) <= F.widest;
      if (riffle) since = 0;
      if (!meets([p[0], p[1], p[0], p[1]], 2) || nearFallOf(w, p)) continue;
      const a = Math.atan2(pts[i + 1][1] - pts[i - 1][1], pts[i + 1][0] - pts[i - 1][0]), u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]], wd = widthAt(p);
      if (hashHere(p[0], p[1], 31) < R.chance) {
        const off = (hashHere(p[0], p[1], 32) - 0.5) * wd * 0.6, len = R.len * (0.6 + hashHere(p[0], p[1], 33) * 0.8), c = [p[0] + n[0] * off, p[1] + n[1] * off];
        const bend = (hashHere(p[0], p[1], 34) - 0.5) * 0.12;
        strokes.push([[c[0] - u[0] * len / 2, c[1] - u[1] * len / 2], [c[0] + n[0] * bend, c[1] + n[1] * bend], [c[0] + u[0] * len / 2, c[1] + u[1] * len / 2]]);
      }
      // (white water at most every F.every squares, by chance, where the water is narrow enough to run fast)
      if (riffle) {
        const k = 3 + Math.floor(hashHere(p[0], p[1], 36) * 3);
        for (let j = 0; j < k; j++) {
          const t = ((j + 0.5) / k - 0.5) * wd * 0.85, d = (hashHere(p[0], p[1], 40 + j) - 0.5) * 0.5, c = [p[0] + n[0] * t + u[0] * d, p[1] + n[1] * t + u[1] * d];
          // (a chevron of foam pointing downstream around each stone)
          const r0 = F.stone * (0.6 + hashHere(p[0], p[1], 50 + j) * 0.8);
          stones.push({ c, r: r0, rot: hashHere(p[0], p[1], 60 + j) * 3 });
          foam.push([[c[0] - u[0] * r0 * 0.3 + n[0] * r0 * 1.6, c[1] - u[1] * r0 * 0.3 + n[1] * r0 * 1.6], [c[0] + u[0] * r0 * 1.4, c[1] + u[1] * r0 * 1.4], [c[0] - u[0] * r0 * 0.3 - n[0] * r0 * 1.6, c[1] - u[1] * r0 * 0.3 - n[1] * r0 * 1.6]]);
          foam.push([[c[0] + u[0] * r0 * 1.6 + n[0] * r0, c[1] + u[1] * r0 * 1.6 + n[1] * r0], [c[0] + u[0] * r0 * 3, c[1] + u[1] * r0 * 3], [c[0] + u[0] * r0 * 1.6 - n[0] * r0, c[1] + u[1] * r0 * 1.6 - n[1] * r0]]);
        }
      }
    }
    g.save();
    g.beginPath();
    if (w.shelves?.length && Array.isArray(w.channel) && w.channel.length >= 3) sub(g, w.channel); else for (const r of waterBand(w, -0.04)) sub(g, r);
    g.clip("evenodd");
    if (strokes.length) soft((k) => { for (const st of strokes) stroke(k, st, R.width); }, "rgb(236,246,250)", { blur: 0.03, alpha: R.alpha, box });
    if (foam.length) soft((k) => { for (const f of foam) stroke(k, f, F.width); }, "rgb(240,246,248)", { blur: 0.05, alpha: F.alpha, box });
    for (const st of stones) {
      g.save(); g.translate(X(st.c[0]), Y(st.c[1])); g.rotate(st.rot);
      g.fillStyle = "rgb(92,88,80)"; g.beginPath(); g.ellipse(0, 0, st.r * 1.25 * pp, st.r * pp, 0, 0, 2 * Math.PI); g.fill();
      g.fillStyle = "rgba(220,226,222,0.35)"; g.beginPath(); g.ellipse(-st.r * 0.25 * pp, -st.r * 0.25 * pp, st.r * 0.7 * pp, st.r * 0.5 * pp, 0, 0, 2 * Math.PI); g.fill();
      g.restore();
    }
    g.restore();
  }
  /**
   * Ice along a stream's banks (the layout's shelves either side of its open channel): the shelves' shadow on the
   * open water, ice with cracks and patchy snow over the shelves, a ledge of broken ice at each edge, and floes,
   * chunks and foam drifting in the channel.
   */
  function iceAlong(w, box) {
    const I = BLEND.ice, shelves = (k) => { k.beginPath(); for (const r of w.shelves) sub(k, r); k.fill("evenodd"); };
    // (the channel's edge only where ice stands along it: where the water runs open, at a fall, the channel's edge is
    // the stream's own bank)
    const ring = [...w.channel, w.channel[0]], iced = (a, b) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return w.shelves.some((r) => distanceToPath(m, [...r, r[0]]) < 0.03); };
    const runs = []; let cur = [];
    for (let i = 1; i < ring.length; i++) { if (iced(ring[i - 1], ring[i])) { if (!cur.length) cur.push(ring[i - 1]); cur.push(ring[i]); } else if (cur.length) { runs.push(cur); cur = []; } }
    if (cur.length) runs.push(cur);
    soft((k) => { for (const r of runs) stroke(k, r, I.shadow.width); }, "rgb(6,14,22)", { blur: I.shadow.blur, alpha: I.shadow.alpha, box });
    soft(shelves, tex("water.ice"), { blur: 0.05, box });
    soft(shelves, tex("water.ice.cracked"), { blur: 0.05, alpha: I.cracked, noise: noiseMask(`ice-crack-${w.id}`, 2.2, -0.1, 0.4), box, lift: 0.6, gain: 1.3 });
    if (art("overlay.snow")) soft(shelves, tex("overlay.snow"), { blur: 0.12, alpha: I.snow, noise: noiseMask(`ice-snow-${w.id}`, 1.6, 0.05, 0.35), box });
    // (the ledge: FA's snowy ice cliff squeezed to edgeWidth, flipped so its snowy top faces the shelf)
    const edge = art("edge.ice.winter", 0);
    if (edge) { g.save(); g.globalAlpha = I.edge; let t = 0.19; for (const r of runs) for (let i = 1; i < r.length; i++) { strip(edge, r[i - 1], r[i], i > 1 ? 0.05 : 0, 0, t, { width: I.edgeWidth, flip: true }); t += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); } g.restore(); }
    // (what drifts: at most one every step squares, at chance, inside the channel, none down a fall or in its foam)
    const nearFall = (q) => nearFallOf(w, q);
    const pts = resample(w.path, I.drift.step);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      if (hashHere(p[0], p[1], 21) > I.drift.chance || !meets([p[0], p[1], p[0], p[1]], 2)) continue;
      const a = Math.atan2(pts[i + 1][1] - pts[i - 1][1], pts[i + 1][0] - pts[i - 1][0]), n = [-Math.sin(a), Math.cos(a)];
      const off = (hashHere(p[0], p[1], 22) - 0.5) * (w.width ?? 1) * 0.5, q = [p[0] + n[0] * off, p[1] + n[1] * off];
      if (!pointInPolygon(q, w.channel) || nearFall(q)) continue;
      const pick = hashHere(p[0], p[1], 23), kind = pick < 0.4 ? "foam" : pick < 0.75 ? "floe" : "icechunk";
      const im = art(`prop.${kind}`, Math.floor(hashHere(p[0], p[1], 24) * 12));
      if (!im) continue;
      const size = I.drift[kind], ww = size * (kind === "foam" ? 2 : 1), hh = (ww * im.height) / im.width;
      g.save(); g.globalAlpha = kind === "foam" ? I.drift.foamAlpha : 1; g.translate(X(q[0]), Y(q[1])); g.rotate(kind === "foam" ? a : hashHere(p[0], p[1], 25) * 2 * Math.PI); clipNear(ww, hh);
      if (kind !== "foam") { g.shadowColor = "rgba(6,14,22,0.35)"; g.shadowBlur = pp * 0.08; g.shadowOffsetX = SHADOW[0] * pp * 0.06; g.shadowOffsetY = SHADOW[1] * pp * 0.06; }
      g.drawImage(im, (-ww / 2) * pp, (-hh / 2) * pp, ww * pp, hh * pp); g.restore();
    }
  }
  // (a river's shallows: gravel bars on the inside of its bends; in winter under the ice along its banks)
  if (s !== "winter") paintRiverbed(g, L.items, { X, Y, pp, near: (b) => meets(b, 1), colors: { bar: "rgba(168,156,124,0.7)", land: "rgb(110,120,70)", bank: "rgb(146,132,106)", ink: "rgba(30,50,56,0.7)" } });
  // (a hollow a stream fills: its water over the whole hollow, its edge's banks laid over the shore, deeper in the middle)
  for (const Lv of levels.filter((x) => x.within)) {
    const w = L.items.find((i) => i.id === Lv.water);
    const role = w?.frozen ? "water.ice" : `water.${w?.class ?? "stream"}`, box = boxAround(Lv.rings.map(bboxOf), 0.5);
    const inner = offset(Lv.rings, -(edgeSpan({ drop: Lv.shore ?? 10, style: Lv.style }) - 0.1));
    const fillIn = (rings) => (k) => { k.beginPath(); for (const r of rings) sub(k, r); k.fill("evenodd"); };
    if (w?.frozen) { soft(fillIn(inner), tex(role), { blur: 0.06, box }); continue; }
    // (as open water anywhere: its bed showing through the shallows, thicker and darker toward the middle)
    soft(fillIn(inner), tex(`surface.bed.${s}`), { blur: 0.08, box });
    soft(fillIn(inner), tex(role), { blur: W5.clear.blur, alpha: W5.clear.alpha, box });
    soft(fillIn(offset(inner, -W5.mid.in)), tex(role), { blur: W5.mid.blur, alpha: W5.mid.alpha, box });
    soft(fillIn(offset(Lv.rings, -W5.deep.in)), W5.deep.color, { blur: W5.deep.blur, alpha: W5.deep.alpha, box });
  }

  // 3a. Reeds along a pond's shallows and lily pads on its water (none when frozen)
  for (const [kind, role] of [["lily", "prop.lily"], ["reed", "prop.reeds"]]) {
    for (const t of items(kind).filter((t) => meets([t.x, t.y, t.x, t.y], 1.5))) {
      const im = art(role, t.variant ?? 0);
      if (!im) continue;
      // (a reed's art fills under half its square: drawn half again as big)
      const k = Math.min(1.2, t.s ?? 1) * (kind === "reed" ? 1.5 : 1), w = (im.width / ART_PX) * k, h = (im.height / ART_PX) * k;
      g.save(); g.translate(X(t.x), Y(t.y)); g.rotate(((t.rot ?? 0) * Math.PI) / 180); g.drawImage(im, (-w / 2) * pp, (-h / 2) * pp, w * pp, h * pp); g.restore();
    }
  }

  // 3b. Edges where the ground drops, in tiers as FA builds them: a cliff in a tier of rock face for every five feet,
  // each drawn beneath and a little lower than the one above, with rubble at its foot, a shadow under each tier and a
  // lip on top; a bank in tiers of bank art; a slope as shade on the side turned from the sun. Each tier wanders a
  // little
  progress(0.2, "Banks and cliffs");
  // (a cliff that turns down beside a ramp reaches down the ramp's run too)
  const waterOf = new Map(items("water").filter((w) => Array.isArray(w.path)).map((w) => [w.id, w]));
  // (each fall's cascade: none for a frozen one, which is ice like its water)
  const chutes = items("edge").filter((x) => x.fall).map((e) => { const w = waterOf.get(e.water); return { e, w, cu: w && !w.frozen ? fallCascade(e, w) : null }; }).filter((c) => c.cu);
  const flanksOf = rampFlanks(items("edge"), { waters: waterOf, falls: new Set(chutes.map((c) => c.e)) });
  const flankReach = (e) => { const f = flanksOf.get(e); return f ? Math.max(f.start?.span ?? 0, f.end?.span ?? 0) : 0; };
  const edges = items("edge").filter((e) => meets(bboxOf(e.path), edgeSpan(e) + 1 + flankReach(e)));
  // (how far out a bank's foot lies: by its own drop, or a pool's whole shore where a stream falls into the pool)
  const footOf = (e) => edgeSpan(e.shore ? { drop: e.shore, style: e.style } : e);
  const wob = makeNoise(L.seed ?? 1, "battle-edge", { scale: 3, octaves: 2 });
  const tierPath = (e, d, k) => {
    // (a path cut back to nothing, as a short cliff's between two gaps can be, draws nothing)
    if (!Array.isArray(e.path) || e.path.length < 2) return [];
    // (a closed edge runs a little past where it began, so its strip doesn't break at the joint)
    const pts = resample(e.closed && e.path.length > 3 ? [...e.path, ...e.path.slice(1, 3)] : e.path, 0.5), calm = e.style === "bank" && tiersOf(e.shore ?? e.drop, e.style) > 2;
    return pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], Ln = Math.hypot(dx, dy) || 1;
      // (a tall bank's tiers wander less, so they don't open gaps)
      const dd = d + wob(p[0] + k * 17.3, p[1] - k * 9.1) * (calm ? 0.06 : 0.14) * Math.min(2, k);
      return [p[0] - (dy / Ln) * dd, p[1] + (dx / Ln) * dd];
    });
  };
  /**
   * A drop's face lit by the sun: each stretch shaded as its downhill side turns from the sun and lightened as it
   * turns toward it, over span squares down from its line, so which way the ground falls reads at a glance. part:
   * "dark" or "light" for one half only (the light is a soft-light blend, which needs the map under it).
   */
  const lightFace = (e, span, dark, light, part = "both") => {
    const pts = resample(e.path, 0.5), far = shiftRight(pts, span);
    const bb = boxAround([bboxOf(pts), bboxOf(far)], 0.5);
    if (part !== "light") soft((k) => {
      for (let i = 1; i < pts.length; i++) {
        const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], Ln = Math.hypot(dx, dy) || 1;
        const down = [-dy / Ln, dx / Ln], away = (down[0] * SHADOW[0] + down[1] * SHADOW[1]) / Math.hypot(...SHADOW);
        if (away <= 0.05) continue;
        k.globalAlpha = Math.min(1, away);
        poly(k, [pts[i - 1], pts[i], far[i], far[i - 1]]); k.fill();
      }
      k.globalAlpha = 1;
    }, "rgb(14,20,34)", { blur: 0.6, alpha: dark, box: bb });
    if (part !== "dark") soft((k) => {
      for (let i = 1; i < pts.length; i++) {
        const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], Ln = Math.hypot(dx, dy) || 1;
        const down = [-dy / Ln, dx / Ln], toward = -(down[0] * SHADOW[0] + down[1] * SHADOW[1]) / Math.hypot(...SHADOW);
        if (toward <= 0.05) continue;
        k.globalAlpha = Math.min(1, toward);
        poly(k, [pts[i - 1], pts[i], far[i], far[i - 1]]); k.fill();
      }
      k.globalAlpha = 1;
    }, "rgb(255,248,210)", { blur: 0.6, alpha: light, op: "soft-light", box: bb });
  };
  // (a rise's or hollow's bank, not a stream's: its face lit and shaded as a slope's, under its art)
  // (a drop of the ground itself, not of a stream's bed or a fall, is drawn after the ways: see dropsPass)
  const onLand = (e) => !e.bed && !e.fall && !e.pool;
  const slopeFace = (e, part = "both") => {
    // (shaded as its downhill side turns from the sun, a little lighter facing it)
    lightFace(e, edgeSpan(e), Math.min(0.75, 0.42 * tiersOf(e.drop)), 0.4, part);
    if (part === "light") return;
    // (a way up a drop of the ground, a ramp in a cliff or a cut's side: shaded as its slope turns from the sun above,
    // and a path worn narrow down its middle from the top to past its foot, wandering a little; none where a way
    // already climbs it)
    if (onLand(e) && !e.closed && e.path.length >= 2) {
      // (its middle and its way there by length along it, so a ramp the map's edge cuts off, running on around the edge,
      // isn't worn askew)
      const R = BLEND.ramp, span = edgeSpan(e), Ln = e.path.reduce((n, q, i) => (i ? n + Math.hypot(q[0] - e.path[i - 1][0], q[1] - e.path[i - 1][1]) : 0), 0) || 1;
      const p0 = pointAlong(e.path, Ln * 0.4), p1 = pointAlong(e.path, Ln * 0.6), ul = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      const u = [(p1[0] - p0[0]) / ul, (p1[1] - p0[1]) / ul], dn = [-u[1], u[0]], m = pointAlong(e.path, Ln * 0.5);
      const climbed = items("way").some((w) => !w.faint && Array.isArray(w.path) && w.path.length >= 2 && crossingsOf(w.path, e.path).some((c) => c.sin >= 0.55));
      if (!climbed && Ln >= 1.5) {
        const half = Math.min(R.path, Ln * 0.18), n = Math.max(6, Math.round((span + 2 * R.past) / 0.3)), side = [[], []];
        for (let i = 0; i <= n; i++) {
          // (a sunken road's way down lies in its notch, back into the high ground, out onto the road's edge)
          const t = (e.cut ? -span - R.past : -R.past) + ((span + 2 * R.past) * i) / n, c = [m[0] + dn[0] * t, m[1] + dn[1] * t];
          const sway = wob(c[0] * 0.7 + 3.1, c[1] * 0.7 - 1.7) * R.sway, taper = Math.min(1, (i / n) * 4, ((n - i) / n) * 4) * (0.8 + 0.4 * Math.abs(wob(c[0] + 9.3, c[1])));
          for (const k of [0, 1]) side[k].push([c[0] + u[0] * (sway + (k ? 1 : -1) * half * taper), c[1] + u[1] * (sway + (k ? 1 : -1) * half * taper)]);
        }
        const bb = boxAround([bboxOf(side[0]), bboxOf(side[1])], 0.4);
        soft((k) => { poly(k, [...side[0], ...[...side[1]].reverse()]); k.fill(); }, trodden, { blur: 0.12, alpha: R.worn, noise: () => noiseMask(`ramp-${e.id}`, 0.8, -0.1, 0.35), box: bb });
      }
    }
    // (the brow: longer grass a little down from the top; in winter a soft ridge of snow)
    const grass = art(s === "winter" ? "edge.slope.winter" : "edge.grass", 0);
    if (grass) { g.save(); g.globalAlpha = s === "winter" ? 0.8 : 0.55; stripPath(grass, tierPath(e, 0.35, 1)); g.restore(); }
  };
  for (const e of edges.filter((x) => x.style === "slope" && !onLand(x))) slopeFace(e);
  // (a stream's banks above a fall and below it, which both stop at the cliff's line, joined into one run each side,
  // so the bank goes on unbroken down past the fall)
  const joinBanks = (list) => {
    const ends = chutes.flatMap(({ e: f }) => [f.path[0], f.path.at(-1)]), near = (p) => ends.some((c) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 0.45);
    let out = [...list], joined = true;
    while (joined) {
      joined = false;
      for (const a of out) {
        if (a.closed || a.fall || !a.bed || !near(a.path.at(-1))) continue;
        const b = out.find((x) => x !== a && !x.closed && !x.fall && x.bed && x.style === a.style && x.drop === a.drop && Math.hypot(x.path[0][0] - a.path.at(-1)[0], x.path[0][1] - a.path.at(-1)[1]) < 0.45);
        if (!b) continue;
        // (the same point where they meet given once: a zero-length step breaks the strip's art there)
        const bp = Math.hypot(b.path[0][0] - a.path.at(-1)[0], b.path[0][1] - a.path.at(-1)[1]) < 0.02 ? b.path.slice(1) : b.path;
        const path = [...a.path, ...bp], loop = Math.hypot(path[0][0] - path.at(-1)[0], path[0][1] - path.at(-1)[1]) < 0.45;
        out = [...out.filter((x) => x !== a && x !== b), { ...a, id: `${a.id}+${b.id}`, path: loop ? [...path, path[0]] : path, joined: true, ...(loop ? { closed: true } : {}) }];
        joined = true;
        break;
      }
    }
    return out;
  };
  // (what runs across a stream where it falls: the fall's own face and the bed's banks along the cliff's line, from
  // one end of the fall to the other; the stream's banks beside it run on through the gap)
  const across = (e) => chutes.some(({ e: f }) => e === f || (e.bed && !e.closed && e.path.every((p) => distanceToPath(p, f.path) < 0.3)));
  // (a pool's rim, one closed ring, is cut away over the falling water instead)
  // (the fall's face isn't drawn at all: beside the water the stream's banks run on down the gap; a bank along the
  // cliff's line, and a pool's rim (one closed ring), are cut away over the stream's water)
  const offChutes = (list, draw) => {
    const cut = list.filter((e) => (e.closed && !e.joined) || (across(e) && !e.fall)), open = list.filter((e) => !cut.includes(e) && !(e.fall && across(e)));
    draw(open);
    if (!cut.length) return;
    if (!chutes.length) return draw(cut);
    g.save(); g.beginPath(); g.rect(0, 0, W, H); for (const c of chutes) for (const r of intersect(waterBand(c.w, 0.08), [c.cu.clip]).filter((r) => r.length >= 3)) sub(g, r); g.clip("evenodd");
    try { draw(cut); } finally { g.restore(); }
  };
  const offStream = (list, draw) => {
    const wetFl = (e) => { const f = flanksOf.get(e); return !!(f?.start?.wet || f?.end?.wet); };
    const near = list.filter(wetFl), rest = list.filter((e) => !wetFl(e));
    draw(rest);
    if (!near.length) return;
    g.save(); g.beginPath(); g.rect(0, 0, W, H); for (const c of chutes) for (const r of intersect(waterBand(c.w, 0.5), [c.cu.clip]).filter((r) => r.length >= 3)) sub(g, r); g.clip("evenodd");
    try { draw(near); } finally { g.restore(); }
  };
  const fallWater = (e, by = 0.05) => { const w = e.fall ? waterOf.get(e.water) : null; return w ? waterBand(w, by) : null; };
  const shadeEdge = (e) => {
    // (the drop's shadow on the low ground past its foot where it faces away from the sun, longer the higher)
    const pts = resample(e.path, 0.5), foot = shiftRight(pts, edgeSpan(e)), far = shiftRight(pts, edgeSpan(e) + Math.min(3, (e.drop / 5) * 0.7));
    soft((k) => {
      for (let i = 1; i < pts.length; i++) {
        const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], Ln = Math.hypot(dx, dy) || 1;
        const down = [-dy / Ln, dx / Ln], away = (down[0] * SHADOW[0] + down[1] * SHADOW[1]) / Math.hypot(...SHADOW);
        if (away <= 0) continue;
        k.globalAlpha = Math.min(1, away * 1.2);
        poly(k, [foot[i - 1], foot[i], far[i], far[i - 1]]); k.fill();
      }
      k.globalAlpha = 1;
    }, "rgb(14,20,34)", { blur: 0.45, alpha: 0.32, box: boxAround([bboxOf(pts), bboxOf(far)], 0.6) });
  };
  /**
   * The shadow on the low ground all along a cliff's or bank's foot, whichever way the sun is: bands fading outward,
   * wider the higher the drop, so the drop reads at a glance as hand-built maps stack shadow strips under a cliff.
   */
  const footShadow = (e) => {
    const { alphas, reach, most } = BLEND.drop.foot, span = footOf(e), wide = Math.min(most, (Math.abs(e.drop) / 10) * reach * alphas.length);
    const pts = resample(e.path, 0.5), bb = boxAround([bboxOf(pts)], span + wide + 0.6);
    alphas.forEach((a, i) => {
      const from = span - 0.05, to = span + (wide * (i + 1)) / alphas.length, near = shiftRight(pts, from), far = shiftRight(pts, to);
      soft((k) => { poly(k, [...near, ...[...far].reverse()]); k.fill(); }, "rgb(10,14,24)", { blur: 0.2 + 0.15 * i, alpha: a, box: bb });
    });
    // (down a ramp's flanks the shadow narrows with the face, to nothing at the ramp's foot)
    const fl = flanksOf.get(e);
    if (fl) for (const which of ["start", "end"]) {
      const c = fl[which];
      if (!c) continue;
      const line = flankLine(c, which, 0, 1), sh = (p) => 1 - Math.hypot(p[0] - c.corner[0], p[1] - c.corner[1]) / c.span;
      const a = line[0], b = line.at(-1), Ln = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, out = [-(b[1] - a[1]) / Ln, (b[0] - a[0]) / Ln];
      const at = (p, d) => [p[0] + out[0] * d, p[1] + out[1] * d];
      const near = line.map((p) => at(p, Math.max(0.1, span * sh(p)))), far = line.map((p) => at(p, Math.max(0.1, (span + wide) * sh(p))));
      soft((k) => { poly(k, [...near, ...[...far].reverse()]); k.fill(); }, "rgb(10,14,24)", { blur: 0.3, alpha: BLEND.ramp.shadow, box: boxAround([bboxOf(line)], span + wide + 0.6) });
    }
  };
  /**
   * A flank's line from share s0 to s1 of its ramp's run, every quarter square, turned so its right is the flank's
   * face (away from the ramp): for a cliff's start, run in toward the corner; for its end, out from it.
   */
  const flankLine = (c, which, s0, s1) => {
    const n = Math.max(1, Math.round((c.span * (s1 - s0)) / 0.25));
    const pts = Array.from({ length: n + 1 }, (_, i) => { const t = c.span * (s0 + ((s1 - s0) * i) / n); return [c.corner[0] + c.down[0] * t, c.corner[1] + c.down[1] * t]; });
    return which === "start" ? pts.reverse() : pts;
  };
  /**
   * A cliff's path run on down its ramps' flanks, share of each ramp's run (from the corner out), the corner rounded on
   * a circle R squares across (so a tier's art d squares out, on the inside of the turn, bends around it and doesn't
   * fold: R at least d and a little more).
   */
  const flankPath = (e, f, share, R = BLEND.ramp.round) => {
    let path = e.path;
    const unit = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
    // (a notch's tiers are on the outside of its turn: a small round does. A short cliff between two gaps keeps each
    // round within its own half)
    const length = e.path.reduce((n, q, i) => (i ? n + Math.hypot(q[0] - e.path[i - 1][0], q[1] - e.path[i - 1][1]) : 0), 0);
    const most = (f.start && f.end ? length / 2 : length) - 0.05;
    // (where that round is too tight for a tier on the inside of the turn, it would fold back on itself: that tier
    // stops short of the corner instead, under the tiers that turn it)
    const turn = (c, u1, u2) => {
      const al = Math.min(2.4, Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])))), tn = Math.tan(al / 2) || 1;
      const want = c.notch ? BLEND.ramp.round : R, got = Math.max(0.05, Math.min(want, most / tn)), d = R - BLEND.ramp.round;
      if (!c.notch && got < want - 1e-9 && got < d + 0.25) return { stop: Math.min(most, d + 0.3) };
      return roundTurn(c, u1, u2, got);
    };
    const on = (run) => run.find((p) => Math.hypot(p[0] - run[0][0], p[1] - run[0][1]) >= 0.8) ?? run.at(-1);
    const after = (run, t) => { const i = run.findIndex((p) => Math.hypot(p[0] - run[0][0], p[1] - run[0][1]) > t + 0.02); return i < 0 ? [] : run.slice(i); };
    // (every tier turns the corner, a low one whose share of the flank is shorter than its bend running on a little
    // past it, so the tiers nest around the corner; none past the ramp's foot)
    const flank = (c, which, t) => { const to = Math.min(1, Math.max(share, (t + BLEND.ramp.least) / c.span)); return to * c.span > t + 0.02 ? flankLine(c, which, t / c.span, to) : [[c.corner[0] + c.down[0] * t, c.corner[1] + c.down[1] * t]]; };
    // (on a short cliff with a gap at each end, a tier too wide to turn either corner isn't drawn at all: what would be
    // left of it is a stub between the tiers that do turn)
    if (f.start && f.end && !f.start.notch && !f.end.notch && R - BLEND.ramp.round + 0.25 > most / Math.tan(Math.PI / 4)) return { ...e, path: [] };
    if (f.start) {
      const c = f.start, u2 = unit(c.corner, on(path)), r = turn(c.corner, [-c.down[0], -c.down[1]], u2);
      path = r.stop != null ? after(path, r.stop) : [...flank(c, "start", r.t), ...r.arc, [c.corner[0] + u2[0] * r.t, c.corner[1] + u2[1] * r.t], ...after(path, r.t)];
    }
    if (f.end && path.length >= 2) {
      const c = f.end, back = [...path].reverse(), u1 = unit(on(back), c.corner), r = turn(c.corner, u1, c.down);
      path = r.stop != null ? after(back, r.stop).reverse() : [...after(back, r.t).reverse(), [c.corner[0] - u1[0] * r.t, c.corner[1] - u1[1] * r.t], ...r.arc, ...flank(c, "end", r.t)];
    }
    return { ...e, path };
  };
  /** A cliff's path stopped short of each end it turns down a gap at, by dist squares (its foot's snow, which would
   * otherwise follow the flank around and end as an elbow in the rock). */
  const cutBack = (e, f, dist) => {
    let path = e.path;
    const after = (run) => { const i = run.findIndex((p) => Math.hypot(p[0] - run[0][0], p[1] - run[0][1]) > dist); return i < 0 ? [] : run.slice(i); };
    if (f?.start) path = after(path);
    if (f?.end && path.length >= 2) path = after([...path].reverse()).reverse();
    return { ...e, path };
  };
  const drawEdge = (e) => {
    // (a fall into a pool is drawn, off its water, as the pool's whole shore, so the shore runs unbroken)
    const n = tiersOf(e.fall && e.shore ? e.shore : e.drop, e.style), cliff = e.style === "cliff";
    // (beside a ramp a cliff turns and runs down its flank, each tier ending as the ramp comes down past it: tier k's
    // run as a share of the ramp's)
    // (the lip along the top runs only a little past the top tier, not on along a flank by itself)
    const fl = flanksOf.get(e), shareOf = (k) => (k < 1 ? Math.min(1, 1 - 0.5 / n + 0.04) : Math.max(0.08, 1 - (Math.min(n, k) - 0.5) / n));
    // (snow on the top doesn't turn down a flank: down a ramp it would end square at the foot, beside a cascade it
    // would lie on the water; it stops a little short of the corner)
    const tp = (d, k) => tierPath(!fl ? e : d < -0.1 ? cutBack(e, fl, 0.6) : flankPath(e, fl, shareOf(k), Math.max(0, d) + BLEND.ramp.round), d, k);
    const eb = bboxOf(fl ? flankPath(e, fl, 1).path : e.path);
    const face = cliff ? art(`edge.face.${e.rock}.${s}`, 0) : art(bankRole(e.rock, s), 0);
    const face2 = cliff ? art(`edge.face.${e.rock}.${s}`, 1) ?? face : art(bankRole(e.rock, s), 1) ?? face;
    // (in winter snow lies on the drop's top, its lip and drift; the face below shows its bare rock or earth, which is
    // what lets a drop read against snow)
    const bareOf = (v) => (s !== "winter" ? null : cliff ? art(`edge.face.${e.rock}.autumn`, v) : art(bankRole(e.rock, "autumn"), v));
    const bare = bareOf(0), bare2 = bareOf(1) ?? bare;
    // (the rubble at the foot, under everything)
    const footArt = cliff ? art(`edge.foot.${e.rock}`, 0) : null;
    if (footArt) stripPath(footArt, tp(0.25 + (n - 1) * TERRAIN.step + 0.4, n + 1));
    // (down a flank, rubble at the foot of each step too, where its tier is the lowest still standing)
    if (footArt && fl) for (const which of ["start", "end"]) {
      const c = fl[which];
      if (!c) continue;
      // (none reaching past the cliff's own middle, on a short cliff with a gap at each end)
      const half = e.path.reduce((m, q, i) => (i ? m + Math.hypot(q[0] - e.path[i - 1][0], q[1] - e.path[i - 1][1]) : 0), 0) / (fl.start && fl.end ? 2 : 1);
      const fits = (k) => 0.25 + (k - 1) * TERRAIN.step + 0.6 < half;
      for (let k = 1; k < n; k++) if (fits(k)) stripPath(footArt, shiftRight(flankLine(c, which, shareOf(k + 1), shareOf(k)), 0.25 + (k - 1) * TERRAIN.step + 0.4), k * 0.53);
      // (and spilled across each tier's end, so it crumbles away there and isn't cut off square)
      const line = flankLine(c, which, 0, 1), a = line[0], b = line.at(-1), Ln = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, out = [-(b[1] - a[1]) / Ln, (b[0] - a[0]) / Ln];
      for (let k = 1; k <= n; k++) {
        if (!fits(k)) continue;
        const t = c.span * shareOf(k) + 0.05, d = 0.25 + (k - 1) * TERRAIN.step, e0 = [c.corner[0] + c.down[0] * t, c.corner[1] + c.down[1] * t];
        stripPath(footArt, [-0.15, 0.55].map((o) => [e0[0] + out[0] * (d + o), e0[1] + out[1] * (d + o)]), k * 0.29);
      }
    }
    if (!cliff && !e.fall) {
      // (the bank's shadow on the water where its face is turned from the sun, longer the deeper)
      const span = footOf(e) + 0.04, pts = resample(e.path, 0.5), foot = [], far = [];
      pts.forEach((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], Ln = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = -(b[1] - a[1]) / Ln, ny = (b[0] - a[0]) / Ln, away = (nx * SHADOW[0] + ny * SHADOW[1]) / Math.hypot(...SHADOW);
        const len = Math.max(0, away) * (Math.abs(e.drop) / 10) * 0.45;
        foot.push([p[0] + nx * (span - 0.15), p[1] + ny * (span - 0.15)]); far.push([p[0] + nx * (span + len), p[1] + ny * (span + len)]);
      });
      soft((kk) => { poly(kk, [...foot, ...far.reverse()]); kk.fill(); }, "rgb(6,14,22)", { blur: 0.25, alpha: 0.4, box: boxAround([eb], edgeSpan(e) + 2) });
    }
    for (let k = n; k >= 1; k--) {
      // (a bank's tier: its top toward the line, its face running down to the low side, the lowest one's foot just
      // into the water)
      const half = !cliff && face ? bandOf(face).h / ART_PX / 2 : TERRAIN.bankBand / 2;
      const d = cliff ? 0.25 + (k - 1) * TERRAIN.step : Math.max(half, footOf(e) - half - (n - k) * TERRAIN.bankStep + 0.04);
      // (the shadow under this tier, painted soft and darker going down; FA's shadow art overlaps in lines where
      // see-through)
      if (cliff) soft((kk) => stroke(kk, tp(d + 0.3, k), 0.42, "butt"), "rgb(14,20,34)", { blur: 0.16, alpha: Math.min(0.75, 0.32 + 0.22 * (k / n)), box: boxAround([eb], edgeSpan(e) + 1) });
      // (lighter between many tiers, where the lines would stack up)
      else if (k < n) soft((kk) => stroke(kk, tp(d + half - 0.04, k), 0.22, "butt"), "rgb(14,20,34)", { blur: 0.1, alpha: n > 2 ? 0.28 : 0.5, box: boxAround([eb], edgeSpan(e) + 1) });
      // (a cliff's face bare all the way up; a bank's tiers below its top bare, its top snowy, a one-tier bank's
      // bare under a drift)
      const bareHere = bare && (cliff || k > 1 || n === 1);
      const im = bareHere ? (k % 2 ? bare : bare2) : k % 2 ? face : face2;
      if (im) stripPath(im, tp(d, k), k * 0.37, !cliff && BANK_FLIP);
      else fill((kk) => stroke(kk, tp(d, k), 0.5, "butt"), cliff ? "rgb(110,100,88)" : "rgb(96,84,60)");
    }
    // (where a bank's face goes into the water, dark: the foot of the face in shade, the water against it deep)
    if (!cliff && !e.fall) soft((kk) => stroke(kk, tp(footOf(e) - 0.04, n), 0.26, "butt"), "rgb(6,14,22)", { blur: 0.12, alpha: 0.45, box: boxAround([eb], edgeSpan(e) + 1) });
    const lip = cliff ? art(`edge.top.${e.rock}.${s}`, 0) : null;
    if (lip) stripPath(lip, tp(-0.05, 0), 0.21);
    // (in winter, a drift along the top and thin snow along the foot, only for a stream's bed and a cliff: on a
    // rise's bank a drift reads as a second rim)
    // (a one-tier bank of the ground, its face bare in winter, gets a lighter drift along its top)
    if (s === "winter" && !e.fall && !cliff && !e.bed && n === 1) {
      const drift = art("strip.snow.drift", 0);
      if (drift) { g.save(); g.globalAlpha = BLEND.winter.drift * 0.6; stripPath(drift, tp(-0.3, 0), 0.13); g.restore(); }
    }
    if (s === "winter" && !e.fall && (cliff || e.bed)) {
      const drift = art("strip.snow.drift", 0), thin = cliff ? art("strip.snow.thin", 0) : null;
      if (drift) { g.save(); g.globalAlpha = BLEND.winter.drift; stripPath(drift, tp(-0.42, 0), 0.13); g.restore(); }
      if (thin) { g.save(); g.globalAlpha = BLEND.winter.thin; stripPath(thin, fl ? tierPath(cutBack(e, fl, footOf(e) + 0.35), footOf(e) + 0.15, n + 1) : tp(footOf(e) + 0.15, n + 1), 0.57); g.restore(); }
    }
  };
  // (a pool's edges, its shore and its falls, drawn as one unbroken rim, its stream's channel cut through it softly)
  const plain = edges.filter((x) => x.style !== "slope" && !x.pool);
  // (joined over the whole map, then only those near this tile drawn, so every tile joins them alike)
  const wet = joinBanks(items("edge").filter((x) => x.style !== "slope" && !x.pool && !onLand(x))).filter((e) => meets(bboxOf(e.path), edgeSpan(e) + 1));
  offChutes(wet, (list) => { for (const e of list) shadeEdge(e); for (const e of list) drawEdge(e); });
  /**
   * The ground's own drops, drawn by dropsPass after the ways so a way in a cut runs under its faces: each rise's or
   * hollow's bank lit as a slope, slopes shaded, then for cliffs and banks their sun shadow, the shadow all along
   * their foot, their faces, and a cliff's face lit by the sun. On: the canvas to draw on. part: "layer" for all but
   * the sunlit halves (drawn on a clear layer), "light" for those (a soft-light blend, drawn on the map itself).
   */
  const land = edges.filter(onLand);
  const drops = (on, part) => {
    const g0 = g;
    g = brush.setG(on);
    try {
      const half = part === "light" ? "light" : "dark";
      for (const e of land.filter((x) => x.style === "bank")) lightFace(e, edgeSpan(e) + BLEND.rise.reach, BLEND.rise.dark, BLEND.rise.light, half);
      for (const e of land.filter((x) => x.style === "slope")) slopeFace(e, half);
      const hard = land.filter((x) => x.style !== "slope");
      if (part !== "light") {
        // (a cliff beside a fall casts no shadow over the stream and its banks running down the gap)
        offStream(hard, (list) => { for (const e of list) shadeEdge(e); for (const e of list) footShadow(e); });
        for (const e of hard) drawEdge(e);
      }
      for (const e of hard.filter((x) => x.style === "cliff")) lightFace(e, edgeSpan(e), BLEND.drop.face.dark, BLEND.drop.face.light, half);
    } finally { g = brush.setG(g0); }
  };
  for (const Lv of levels.filter((x) => x.within && meets(boxAround(x.rings.map(bboxOf), 0), 3))) {
    const w = waterOf.get(Lv.water);
    const rims = Lv.rings.map((r) => {
      const inside = Lv.rings.filter((o) => o !== r && pointInPolygon(r[0], o)).length % 2 === 1;
      let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q2 = r[(i + 1) % r.length]; a += p[0] * q2[1] - q2[0] * p[1]; }
      const pts = (a > 0) !== inside ? r : [...r].reverse();
      return { kind: "edge", id: `${Lv.id}/rim`, path: [...pts, pts[0]], closed: true, drop: Lv.shore ?? 10, high: Lv.elevation + (Lv.shore ?? 10), low: Lv.elevation, style: Lv.style ?? "bank", rock: Lv.rock, bed: true };
    });
    const box = boxAround(Lv.rings.map(bboxOf), 3), rx = Math.max(0, Math.floor(X(box[0]))), ry = Math.max(0, Math.floor(Y(box[1])));
    const rw = Math.min(W, Math.ceil(X(box[2]))) - rx, rh = Math.min(H, Math.ceil(Y(box[3]))) - ry;
    if (rw <= 0 || rh <= 0) continue;
    const layer = new OffscreenCanvas(W, H), lg = layer.getContext("2d"), g0 = g;
    g = brush.setG(lg);
    try { offChutes(rims, (list) => { for (const e of list) shadeEdge(e); for (const e of list) drawEdge(e); }); } finally { g = brush.setG(g0); }
    if (w && Array.isArray(w.path)) {
      lg.save(); lg.globalCompositeOperation = "destination-out"; lg.filter = `blur(${0.12 * pp}px)`;
      lg.beginPath(); for (const r of waterBand(w, -0.05)) sub(lg, r); lg.fill("evenodd"); lg.restore();
    }
    g.drawImage(layer, rx, ry, rw, rh, rx, ry, rw, rh);
    layer.width = layer.height = 1;
  }
  // (the fall itself: the stream running down through the gap in the cliff as a cascade, and foam at its foot)
  for (const { e, w, cu } of chutes.filter((c) => meets(bboxOf(c.cu.chute), 3))) {
    paintCascade(g, cu, w, { X, Y, pp, seed: brush.seedN });
    paintFallsFoot(g, cu, w, { X, Y, pp, seed: brush.seedN, winter: s === "winter" });
  }
  Object.assign(brush, { plain, drops: land.length ? { edges: land, draw: drops } : null });
}

/**
 * 4. A ford: where a way runs through open water, the water runs over it, shallow, so the way shows under it; ripples
 * across it, white water spilling off its downstream side, and a line of stepping stones along its upstream side.
 */
function fordsPass(brush) {
  const { X, Y, bboxOf, hashHere, items, meets, pp, soft, stroke, sub, tex, ways } = brush;
  const fords = items("crossing").filter((c) => c.class === "ford" && Array.isArray(c.at) && !c.frozen && meets([c.at[0], c.at[1], c.at[0], c.at[1]], 4));
  if (!fords.length) return;
  const F = BLEND.ford, g = brush.g;
  const running = items("water").filter((w) => !w.frozen && Array.isArray(w.path) && w.path.length >= 2);
  for (const c of fords) {
    const near = (path) => distanceToPath(c.at, path);
    const w = running.filter((x) => near(x.path) < (x.width ?? 1) / 2 + 1.5).sort((a, b) => near(a.path) - near(b.path))[0];
    if (!w) continue;
    const way = ways.filter((x) => near(x.path) < (x.width ?? 1) / 2 + 1).sort((a, b) => near(a.path) - near(b.path))[0];
    // (the way's line through the ford, or the crossing's own across the water)
    const a = ((c.angle ?? 0) * Math.PI) / 180, hl = (c.length ?? 2) / 2 + (w.width ?? 1);
    const line = way ? way.path : [[c.at[0] - Math.cos(a) * hl, c.at[1] - Math.sin(a) * hl], [c.at[0] + Math.cos(a) * hl, c.at[1] + Math.sin(a) * hl]];
    const hw = way ? (way.width ?? 1) / 2 : (c.width ?? 2) / 2;
    const reach = (w.width ?? 1) / 2 + hw + 1.5, around = [[c.at[0] - reach, c.at[1] - reach], [c.at[0] + reach, c.at[1] - reach], [c.at[0] + reach, c.at[1] + reach], [c.at[0] - reach, c.at[1] + reach]];
    const water = intersect(waterBand(w, 0.02), [around]);
    const wet = intersect(water, bands([{ path: line, half: hw + 0.1 }]));
    if (!wet.length) continue;
    const box = [c.at[0] - reach, c.at[1] - reach, c.at[0] + reach, c.at[1] + reach];
    const fillIn = (rings) => (k) => { k.beginPath(); for (const r of rings) sub(k, r); k.fill("evenodd"); };
    // (the water over the way: thin, the way under it)
    soft(fillIn(wet), tex(`water.${w.class}`), { blur: 0.12, alpha: F.water, box });
    soft(fillIn(wet), "rgb(8,38,52)", { blur: 0.2, alpha: F.tint, box });
    // (which way the water runs here, and the way's two sides: the downstream one, where it spills off, and the other)
    let best = Infinity, at = 1;
    for (let i = 1; i < w.path.length; i++) { const d = distanceToPath(c.at, [w.path[i - 1], w.path[i]]); if (d < best) { best = d; at = i; } }
    const flow = [w.path[at][0] - w.path[at - 1][0], w.path[at][1] - w.path[at - 1][1]], fl = Math.hypot(...flow) || 1;
    const fine = resample(line, 0.25).filter((p) => distanceToPath(p, [c.at, c.at]) < reach + 1);
    if (fine.length < 2) continue;
    const right = shiftRight(fine, hw), mid = fine[Math.floor(fine.length / 2)], rm = right[Math.floor(right.length / 2)];
    const down = ((rm[0] - mid[0]) * flow[0] + (rm[1] - mid[1]) * flow[1]) / fl > 0 ? 1 : -1;
    const lip = shiftRight(fine, down * (hw + 0.02)), upper = shiftRight(fine, -down * (hw - 0.25));
    g.save();
    g.beginPath(); for (const r of water) sub(g, r); g.clip("evenodd");
    // (white water broken along the downstream side, and a darker line just past it where it falls off the bar)
    soft((k) => stroke(k, shiftRight(fine, down * (hw + 0.28)), 0.3, "butt"), "rgb(8,38,52)", { blur: 0.15, alpha: F.shade, box });
    soft((k) => stroke(k, lip, F.lip, "butt"), "rgb(240,246,248)", { blur: 0.06, alpha: F.foam, noise: () => brush.noiseMask("battle-ford", 0.25, -0.05, 0.4), box });
    // (ripples across the ford, upstream to down)
    const u = [flow[0] / fl, flow[1] / fl], n = [-u[1], u[0]];
    const rip = [];
    for (let t = -hw + 0.3; t < hw - 0.1; t += F.rippleStep) {
      const row = shiftRight(fine, t);
      for (let i = 0; i < row.length; i += 3) {
        const o = row[i];
        if (hashHere(o[0], o[1], 71) > 0.55) continue;
        rip.push([[o[0] - n[0] * 0.22, o[1] - n[1] * 0.22], [o[0] + u[0] * 0.07, o[1] + u[1] * 0.07], [o[0] + n[0] * 0.22, o[1] + n[1] * 0.22]]);
      }
    }
    if (rip.length) soft((k) => { for (const r of rip) stroke(k, r, 0.03); }, "rgb(236,246,250)", { blur: 0.03, alpha: F.ripple, box });
    g.restore();
    // (stepping stones along its upstream side, across the water only)
    const inWater = (p) => water.some((r) => pointInPolygon(p, r));
    for (const p of resample(upper, F.stoneStep)) {
      if (!inWater(p) || !meets([p[0], p[1], p[0], p[1]], 1)) continue;
      const r0 = F.stone * (0.8 + hashHere(p[0], p[1], 81) * 0.45), rot = hashHere(p[0], p[1], 82) * 3;
      g.save(); g.translate(X(p[0]), Y(p[1])); g.rotate(rot);
      g.shadowColor = "rgba(6,16,24,0.45)"; g.shadowBlur = pp * 0.06; g.shadowOffsetX = SHADOW[0] * pp * 0.05; g.shadowOffsetY = SHADOW[1] * pp * 0.05;
      g.fillStyle = "rgb(112,106,96)"; g.beginPath(); g.ellipse(0, 0, r0 * 1.15 * pp, r0 * pp, 0, 0, 2 * Math.PI); g.fill();
      g.shadowColor = "transparent";
      g.fillStyle = "rgba(226,230,224,0.35)"; g.beginPath(); g.ellipse(-r0 * 0.25 * pp, -r0 * 0.25 * pp, r0 * 0.65 * pp, r0 * 0.5 * pp, 0, 0, 2 * Math.PI); g.fill();
      g.strokeStyle = "rgba(236,246,250,0.5)"; g.lineWidth = Math.max(1, pp * 0.025); g.beginPath(); g.ellipse(0, 0, r0 * 1.3 * pp, r0 * 1.15 * pp, 0, 0.3, 2.6); g.stroke();
      g.restore();
    }
  }
}

/**
 * 4a. Smooth ground (ground.mjs): its field shaded as it turns to the sun or from it, over the ground and the ways on
 * it (not over water, a stream's bed, a cut or a height of hard edges, each flat ground of its own), then each band's
 * outline, so a token's elevation steps can be read: a thin dark line, lit on its uphill side.
 */
function hillsPass(brush) {
  const { H, L, W, X, Y, bboxOf, items, meets, pp, sub, x0, y0, wx1, wy1 } = brush;
  const ground = L.items.find((i) => i.kind === "slopes" && Array.isArray(i.mounds));
  if (!ground || !ground.mounds.some((m) => m.rings.some((r) => meets(bboxOf(r), m.reach + 1)))) return;
  const F = fieldOf(ground), B = BLEND.hills, st = B.sample;
  const ax = Math.floor(x0 / st) * st - 2 * st, ay = Math.floor(y0 / st) * st - 2 * st;
  const nx = Math.ceil((wx1 - ax) / st) + 3, ny = Math.ceil((wy1 - ay) / st) + 3;
  const dark = new OffscreenCanvas(nx, ny), light = new OffscreenCanvas(nx, ny);
  const di = dark.getContext("2d").createImageData(nx, ny), li = light.getContext("2d").createImageData(nx, ny);
  // (the sun's way: shadows fall toward SHADOW)
  const sun = [-SHADOW[0] / Math.hypot(...SHADOW), -SHADOW[1] / Math.hypot(...SHADOW)], h = 0.4;
  let any = false;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = ax + i * st, y = ay + j * st;
    // (the grade in feet a foot, downhill: a square is 5 ft)
    const gx = (F.at(x + h, y) - F.at(x - h, y)) / (2 * h * 5), gy = (F.at(x, y + h) - F.at(x, y - h)) / (2 * h * 5);
    if (!gx && !gy) continue;
    any = true;
    const lit = -(gx * sun[0] + gy * sun[1]), k = (j * nx + i) * 4;
    di.data[k] = 14; di.data[k + 1] = 20; di.data[k + 2] = 34; di.data[k + 3] = Math.min(B.most, Math.max(0, -lit * B.dark)) * 255;
    li.data[k] = 255; li.data[k + 1] = 246; li.data[k + 2] = 214; li.data[k + 3] = Math.min(B.most, Math.max(0, lit * B.light)) * 255;
  }
  if (!any) return;
  dark.getContext("2d").putImageData(di, 0, 0); light.getContext("2d").putImageData(li, 0, 0);
  const g = brush.g;
  g.save();
  // (kept off water, beds, cuts and hard-edged heights)
  const flat = items("level").filter((Lv) => !Lv.grade && meets(bboxOf(Lv.rings.flat()), 1)).flatMap((Lv) => Lv.rings);
  const wet = items("water").flatMap((w) => (Array.isArray(w.poly) && w.poly.length >= 3 ? [w.poly] : Array.isArray(w.path) && w.path.length >= 2 ? waterBand(w, 0.1) : []));
  const off = [...flat, ...wet].filter((r) => r.length >= 3);
  if (off.length) { g.beginPath(); g.rect(0, 0, W, H); for (const r of union(off)) sub(g, r); g.clip("evenodd"); }
  g.imageSmoothingEnabled = true;
  g.filter = `blur(${Math.max(0.5, B.blur * pp)}px)`;
  const at = [X(ax) - (st * pp) / 2, Y(ay) - (st * pp) / 2, nx * st * pp, ny * st * pp];
  g.drawImage(dark, ...at);
  g.globalCompositeOperation = "soft-light";
  g.drawImage(light, ...at);
  g.filter = "none"; g.globalCompositeOperation = "source-over";
  dark.width = dark.height = light.width = light.height = 1;
  // Each band's outline, in the same clip: dark, with a lit line just uphill of it
  const C = B.contour;
  for (const Lv of items("level").filter((x) => x.grade && meets(bboxOf(x.rings.flat()), 1))) {
    for (const r of Lv.rings) {
      const ring = [...r, r[0]];
      // (uphill is inside a ring, but outside a hole, and the other way around for a dip's band: which side is in, by
      // the ring's own turn)
      const hole = Lv.rings.filter((o) => o !== r && pointInPolygon(r[0], o)).length % 2 === 1;
      let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
      const into = ((a > 0) !== hole ? 1 : -1) * (Lv.elevation < 0 ? -1 : 1);
      g.save(); g.lineJoin = "round"; g.lineWidth = C.width * pp;
      g.strokeStyle = `rgba(255,248,220,${C.light})`; g.beginPath(); shiftRight(ring, into * C.width * 1.5).forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke();
      g.strokeStyle = `rgba(40,34,22,${C.alpha})`; g.beginPath(); ring.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke();
      g.restore();
    }
  }
  g.restore();
}

/**
 * 4b. The ground's own drops (rises, hollows, ledges, a cut), after the ways so a way down a cut runs under its faces
 * and shadows. Drawn on a layer of their own; where a way crosses a drop (not along it) the layer is cleared across
 * the way's width, so the way reads as climbing it.
 */
function dropsPass(brush) {
  const { H, W, X, Y, items, pp, progress } = brush;
  const D = brush.drops;
  if (!D) return;
  progress(0.3, "Rises and cuts");
  // (where a way crosses a drop steeply enough to be going up or down it: along it, the way is in the cut; ways and
  // drops whose boxes don't meet are passed over)
  const box = (path, add) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of path) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0 - add, y0 - add, x1 + add, y1 + add]; };
  const hit = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  const ways = items("way").filter((w) => Array.isArray(w.path) && w.path.length >= 2 && !w.faint).map((w) => ({ w, bb: box(w.path, (w.width ?? 1) / 2) }));
  const quads = [];
  for (const e of D.edges) {
    const eb = box(e.path, 0.1);
    for (const { w, bb } of ways) {
      if (!hit(bb, eb)) continue;
      for (const c of crossingsOf(w.path, e.path)) {
        if (c.sin < 0.55) continue;
        const half = (w.width ?? 1) / 2 + 0.15, reach = edgeSpan(e) + Math.min(1.8, (Math.abs(e.drop) / 10) * 1.5) + 0.6;
        const [ux, uy] = c.dir, nx = -uy, ny = ux, at = (a, b) => [X(c.at[0] + ux * a + nx * b), Y(c.at[1] + uy * a + ny * b)];
        quads.push([at(-reach, -half), at(reach, -half), at(reach, half), at(-reach, half)]);
      }
    }
  }
  const trace = (k, q) => q.forEach(([x, y], i) => (i ? k.lineTo(x, y) : k.moveTo(x, y)));
  const layer = new OffscreenCanvas(W, H), lg = layer.getContext("2d");
  D.draw(lg, "layer");
  if (quads.length) {
    lg.save(); lg.globalCompositeOperation = "destination-out"; lg.filter = `blur(${0.15 * pp}px)`; lg.fillStyle = "#000";
    for (const q of quads) { lg.beginPath(); trace(lg, q); lg.closePath(); lg.fill(); }
    lg.restore();
  }
  brush.g.drawImage(layer, 0, 0);
  layer.width = layer.height = 1;
  // (the sunlit halves on the map itself, kept off the crossings: the whole map less the crossings joined into one
  // shape, even-odd, so two that overlap don't clip each other back in)
  const g = brush.g;
  g.save();
  if (quads.length) { g.beginPath(); g.rect(0, 0, W, H); for (const q of union(quads)) { trace(g, q); g.closePath(); } g.clip("evenodd"); }
  D.draw(g, "light");
  g.restore();
}

/**
 * Where path a crosses path b: [{ at, dir: a's unit direction there, sin: the sine of the angle between them }].
 */
function crossingsOf(a, b) {
  const out = [];
  for (let i = 1; i < a.length; i++) {
    const [x1, y1] = a[i - 1], [x2, y2] = a[i];
    for (let j = 1; j < b.length; j++) {
      const [x3, y3] = b[j - 1], [x4, y4] = b[j];
      const den = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
      if (Math.abs(den) < 1e-9) continue;
      const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / den, u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const la = Math.hypot(x2 - x1, y2 - y1) || 1, lb = Math.hypot(x4 - x3, y4 - y3) || 1;
      out.push({ at: [x1 + t * (x2 - x1), y1 + t * (y2 - y1)], dir: [(x2 - x1) / la, (y2 - y1) / la], sin: Math.abs(den) / (la * lb) });
    }
  }
  return out;
}

/**
 * 4. Ways: a trodden verge, an unpaved way's dirt, a paved one's curb (with its shadow and the joint) and paving,
 * narrower first so the main road runs through a junction. Ways of one look share a pass
 */
function waysPass(brush) {
  const { H, L, W, X, Y, art, bboxOf, boxAround, fill, hashHere, items, meets, noiseMask, poly, pp, progress, s, soft, stripPath, stroke, tex, trodden, ways } = brush;
  const g = brush.g;
  progress(0.25, "Streets");
  const wayBox = (list, add) => boxAround(list.map((w) => { const bb = bboxOf(w.path), r = (w.width ?? 1) / 2 + add; return [bb[0] - r, bb[1] - r, bb[2] + r, bb[3] + r]; }));
  const paved = ways.filter(wayPaving);
  // (no way is painted in a stream's bed: a bridge carries it over; a ford's crossing is left open so its track runs
  // through)
  const cutBeds = items("level").filter((Lv) => Lv.bed && meets(bboxOf(Lv.rings.flat()), 1));
  // (a paved street that stops short of anything, as one taken from a town map can, is cut square at its end and
  // carried on by a worn path that tapers out)
  const deadEnds = [];
  {
    const [mw, mh] = L.size?.squares ?? [Infinity, Infinity];
    const allWays = items("way").filter((o) => !o.faint && Array.isArray(o.path) && o.path.length >= 2);
    const plazas = L.items.filter(isPlaza), allFeet = items("building").map(footprint), spans = items("crossing").filter((c) => Array.isArray(c.at)).map(deckOf);
    for (const w of ways.filter(wayPaving)) [0, 1].forEach((k) => {
      if (w.wallEnds?.[k]) return;
      const p = k ? w.path.at(-1) : w.path[0], q = k ? w.path.at(-2) : w.path[1], hw = (w.width ?? 1) / 2;
      const Ln = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, dir = [(p[0] - q[0]) / Ln, (p[1] - q[1]) / Ln];
      if (p[0] < 0.5 || p[1] < 0.5 || p[0] > mw - 0.5 || p[1] > mh - 0.5) return;
      // (a worn footpath meeting it doesn't make it a junction)
      if (allWays.some((o) => o !== w && o.class !== "path" && !o.approach && distanceToPath(p, o.path) < (o.width ?? 1) / 2 + hw + 0.3)) return;
      if (plazas.some((sq) => pointInPolygon(p, sq.poly) || distanceToPath(p, [...sq.poly, sq.poly[0]]) < hw + 0.5)) return;
      // (a building it runs up to; one merely beside its end doesn't count)
      if ([...allFeet, ...spans].some((f) => pointInPolygon(p, f) || pointInPolygon([p[0] + dir[0] * 0.6, p[1] + dir[1] * 0.6], f) || distanceToPath(p, [...f, f[0]]) < 0.4)) return;
      if (meets([p[0], p[1], p[0], p[1]], hw + BLEND.deadEnd.reach + 1)) deadEnds.push({ w, p, dir, hw });
    });
  }
  // (the box past a dead end that its round cap would fill, cut out of the ways below)
  const capBox = ({ p, dir, hw }) => { const n = [-dir[1], dir[0]], a = hw + 0.6, f = hw + 0.8; return [[p[0] + n[0] * a, p[1] + n[1] * a], [p[0] + n[0] * a + dir[0] * f, p[1] + n[1] * a + dir[1] * f], [p[0] - n[0] * a + dir[0] * f, p[1] - n[1] * a + dir[1] * f], [p[0] - n[0] * a, p[1] - n[1] * a]]; };
  g.save();
  if (cutBeds.length || deadEnds.length) {
    g.beginPath();
    g.rect(0, 0, W, H);
    // (one outline: the beds and dead ends' boxes together less each ford's deck, so where they overlap nothing is
    // cut twice, which even-odd would leave uncut)
    const fords = items("crossing").filter((c) => c.class === "ford" && Array.isArray(c.at)).map(deckOf);
    const cut = union([...cutBeds.flatMap((Lv) => Lv.rings), ...deadEnds.map(capBox)]);
    for (const ring of fords.length ? difference(cut, fords) : cut) { ring.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); }
    g.clip("evenodd");
  }
  // (an unpaved way narrows onto a footbridge's planks over its last squares, stroked a short piece at a time)
  const decks = items("crossing").filter((c) => c.class === "footbridge" && Array.isArray(c.at)).map((c) => {
    const a = ((c.angle ?? 0) * Math.PI) / 180;
    return { at: c.at, ux: Math.cos(a), uy: Math.sin(a), hl: (c.length ?? 2) / 2, hw: (c.width ?? 2) / 2 };
  });
  const TAPER = 3.5;
  // (a point of a way running onto decks, narrowed about its middle to the planks, or null under the deck itself)
  const nearDecks = (p, onto, w, extra) => {
    let width = w + extra;
    for (const d of onto) {
      const dx = p[0] - d.at[0], dy = p[1] - d.at[1], u = dx * d.ux + dy * d.uy, v = -dx * d.uy + dy * d.ux;
      if (Math.abs(v) > w + 1.5 || Math.abs(u) > d.hl + TAPER) continue;
      if (Math.abs(u) < d.hl - 0.25 && Math.abs(v) < d.hw + 0.3) return null;
      const t = Math.min(1, Math.max(0, (Math.abs(u) - d.hl) / TAPER)), e = t * t * (3 - 2 * t);
      const inner = (d.hw - 0.15) * 2;
      width = Math.min(width, inner + (w + extra - inner) * e);
    }
    return { q: p, width };
  };
  // (the decks a way runs onto: those it passes through the middle of; any other way near a bridge is drawn as it is)
  const ontoDecks = new Map(ways.map((w) => [w, decks.filter((d) => distanceToPath(d.at, w.path) < d.hw + 0.5)]));
  const wayStroke = (k, w, extra) => {
    const onto = ontoDecks.get(w) ?? [];
    if (!onto.length) return stroke(k, w.path, w.width + extra);
    const pts = resample(w.path, 0.15).map((p) => nearDecks(p, onto, w.width, extra));
    for (let i = 1; i < pts.length; i++) if (pts[i - 1] && pts[i]) stroke(k, [pts[i - 1].q, pts[i].q], Math.min(pts[i - 1].width, pts[i].width));
  };
  // (in winter an unpaved way is trodden snow, laid apart below: snow on snow needs its own marks to read)
  const snowWays = s === "winter" ? ways.filter((w) => !wayPaving(w)) : [];
  const verged = ways.filter((w) => !snowWays.includes(w));
  // (an unpaved way's verge and its dirt each with a ragged edge, tufts reaching in and bare ground reaching out)
  const RG = BLEND.rag;
  // (a blur no more than a quarter of a way's width, so a narrow way keeps a solid middle for its edge to wander about)
  const narrowest = (list, add) => Math.min(...list.map((w) => (w.width ?? 1) + add)) / 4;
  if (verged.length) soft((k) => { for (const w of verged) wayStroke(k, w, 0.8); }, trodden, { blur: Math.min(RG.verge, narrowest(verged, 0.8)), alpha: 0.8, box: wayBox(verged, 0.6), rag: { key: "battle-rag-verge" } });
  const dirt = new Map();
  for (const w of ways.filter((w) => !wayPaving(w) && !snowWays.includes(w))) { const r = wayRole(w, s); if (!dirt.has(r)) dirt.set(r, []); dirt.get(r).push(w); }
  for (const [r, list] of dirt) soft((k) => { for (const w of list) wayStroke(k, w, 0); }, tex(r), { blur: Math.min(RG.way, narrowest(list, 0)), box: wayBox(list, 0.4), rag: true });
  // (and pebbles scattered along its edges, kicked out of the track)
  const stony = [...dirt.values()].flat().filter((w) => (w.width ?? 1) >= 1);
  if (stony.length) {
    const P = RG.pebble, stones = [];
    for (const w of stony) for (const side of [-1, 1]) {
      // (each stone off its edge point by its own hash, out across the edge or in onto the track)
      const along = resample(w.path, P.step), hw = (w.width ?? 1) / 2;
      along.forEach(([x, y], i) => {
        if (hashHere(x, y, 301 + side) >= P.chance) return;
        const e = hw + (hashHere(x, y, 303) - 0.5) * 2 * P.spread, j = (hashHere(y, x, 305) - 0.5) * P.step;
        const a = along[Math.max(0, i - 1)], b = along[Math.min(along.length - 1, i + 1)], L0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const u = [(b[0] - a[0]) / L0, (b[1] - a[1]) / L0], q = [x + u[0] * j - u[1] * e * side, y + u[1] * j + u[0] * e * side];
        if (!meets([q[0], q[1], q[0], q[1]], 0.3)) return;
        stones.push({ p: q, r: (P.size[0] + hashHere(x, y, 307) * (P.size[1] - P.size[0])) * pp, a: hashHere(x, y, 304) * Math.PI, t: hashHere(x, y, 308) });
      });
    }
    for (const st of stones) {
      const [px, py] = [X(st.p[0]), Y(st.p[1])];
      g.fillStyle = "rgba(16,20,30,0.35)"; g.beginPath(); g.ellipse(px + SHADOW[0] * st.r * 0.5, py + SHADOW[1] * st.r * 0.5, st.r, st.r * 0.75, st.a, 0, 2 * Math.PI); g.fill();
      const v = Math.round(110 + st.t * 60);
      g.fillStyle = `rgb(${v},${Math.round(v * 0.95)},${Math.round(v * 0.88)})`; g.beginPath(); g.ellipse(px, py, st.r, st.r * 0.75, st.a, 0, 2 * Math.PI); g.fill();
      g.fillStyle = "rgba(255,250,236,0.25)"; g.beginPath(); g.ellipse(px - SHADOW[0] * st.r * 0.3, py - SHADOW[1] * st.r * 0.3, st.r * 0.45, st.r * 0.3, st.a, 0, 2 * Math.PI); g.fill();
    }
  }
  // (an unpaved way with ruts: two worn ruts a cart's width apart, broken here and there, and in a wet season
  // mud and puddles in them now and then)
  const rutted = ways.filter((w) => w.ruts && !wayPaving(w) && !snowWays.includes(w) && (w.width ?? 1) >= 1.4);
  if (rutted.length) {
    const T = BLEND.trail, M = BLEND.mud, box = wayBox(rutted, 0);
    const lines = rutted.flatMap((w) => [-1, 1].map((sg) => shiftRight(resample(w.path, 0.3), (sg * T.gauge) / 2)));
    soft((k) => { for (const l of lines) stroke(k, l, T.rut * 1.6); }, "rgb(52,38,24)", { blur: 0.06, alpha: M.rut, noise: () => noiseMask("battle-ruts", 0.9, -0.35, 0.35), box, op: "multiply" });
    const wet = { spring: M.spring, autumn: M.autumn, summer: M.summer }[s] ?? 0;
    const puddles = [];
    for (const l of lines) for (const p of resample(l, M.step)) if (meets([p[0], p[1], p[0], p[1]], 1) && hashHere(p[0], p[1], 131) < wet) puddles.push([p, 0.25 + hashHere(p[0], p[1], 132) * 0.35, hashHere(p[0], p[1], 133) * 3]);
    if (puddles.length) {
      soft((k) => { for (const [p, r0, a] of puddles) { k.beginPath(); k.ellipse(X(p[0]), Y(p[1]), r0 * 1.6 * pp, r0 * pp, a, 0, 2 * Math.PI); k.fill(); } }, "rgb(58,42,26)", { blur: 0.1, alpha: 0.6, box });
      soft((k) => { for (const [p, r0, a] of puddles) { k.beginPath(); k.ellipse(X(p[0]), Y(p[1]), r0 * pp, r0 * 0.55 * pp, a, 0, 2 * Math.PI); k.fill(); } }, "rgb(96,104,100)", { blur: 0.05, alpha: 0.4, box });
    }
  }
  if (snowWays.length) {
    // (disturbed snow in a ragged band, a trail down its middle, and wheel tracks on a track or wider; a path gets
    // footprints instead, laid after)
    const V = BLEND.way, box = wayBox(snowWays, 0.6);
    soft((k) => { for (const w of snowWays) wayStroke(k, w, 0.3); }, tex("ground.snow.disturbed"), { blur: 0.3, alpha: V.snow, noise: noiseMask("battle-snow-way", 1.4, -0.4, 0.55), box });
    soft((k) => { for (const w of snowWays) wayStroke(k, w, -0.2); }, "rgb(96,108,128)", { blur: 0.35, alpha: V.edge, op: "multiply", box });
    const trail = art("strip.snow.trail", 0), wheel = art("strip.track.wheel", 0);
    for (const w of snowWays) {
      const along = resample(w.path, 0.5);
      if (trail) { g.save(); g.globalAlpha = V.trail; stripPath(trail, along, 0.31); g.restore(); }
      if (wheel && w.width >= 1.6) { g.save(); g.globalAlpha = V.wheel; stripPath(wheel, along, 0.77); g.restore(); }
    }
  }
  if (paved.length) {
    soft((k) => { for (const w of paved) stroke(k, w.path, w.width + 0.55); }, "rgb(20,20,24)", { blur: 0.12, alpha: 0.35, box: wayBox(paved, 0.3) });
    fill((k) => { for (const w of paved) stroke(k, w.path, w.width + 0.5); }, tex("stone.curb"));
    fill((k) => { for (const w of paved) stroke(k, w.path, w.width + 0.08); }, "rgb(40,36,32)", 0.55);
    for (const w of [...paved].sort((a, b) => a.width - b.width)) fill((k) => stroke(k, w.path, w.width), tex(wayRole(w, s), wayRole(w, s) === "surface.flagstone" ? 1 : 0));
  }
  g.restore();
  // (each dead end's worn path, tapering from the street's width to a point)
  if (deadEnds.length) {
    const E = BLEND.deadEnd;
    const taper = ({ p, dir, hw }) => { const n = [-dir[1], dir[0]], b = hw * 0.85, t = E.tip / 2, reach = Math.max(E.reach, hw * E.perHalf), back = [p[0] - dir[0] * 0.3, p[1] - dir[1] * 0.3], tip = [p[0] + dir[0] * reach, p[1] + dir[1] * reach]; return [[back[0] + n[0] * b, back[1] + n[1] * b], [tip[0] + n[0] * t, tip[1] + n[1] * t], [tip[0] - n[0] * t, tip[1] - n[1] * t], [back[0] - n[0] * b, back[1] - n[1] * b]]; };
    const box = boxAround(deadEnds.map((d) => bboxOf(taper(d))), 0.5);
    soft((k) => { for (const d of deadEnds) { poly(k, taper(d)); k.fill(); } }, s === "winter" ? tex("ground.snow.disturbed") : trodden, { blur: E.blur, alpha: E.alpha, box });
    // (bare earth down its middle, so it reads against the grass)
    if (s !== "winter") soft((k) => { for (const d of deadEnds) { poly(k, taper({ ...d, hw: d.hw * E.bare })); k.fill(); } }, tex(`surface.dirt.${s}`), { blur: E.blur, alpha: E.alpha, noise: noiseMask("battle-dead-end", E.rag, E.cut, 0.35), box, rag: true });
    // (a curb across the cut end)
    fill((k) => { for (const { p, dir, hw } of deadEnds) { const n = [-dir[1], dir[0]]; stroke(k, [[p[0] + n[0] * (hw + 0.25), p[1] + n[1] * (hw + 0.25)], [p[0] - n[0] * (hw + 0.25), p[1] - n[1] * (hw + 0.25)]], 0.25, "butt"); } }, tex("stone.curb"));
  }
  // (a paved street's gutter down its middle: a shallow dark channel, wet along its bottom)
  const gutters = ways.filter((w) => w.gutter > 0);
  if (gutters.length) {
    const box = wayBox(gutters, 0.3);
    soft((k) => { for (const w of gutters) stroke(k, w.path, w.gutter * 1.6); }, "rgb(20,22,26)", { blur: 0.06, alpha: 0.3, box });
    soft((k) => { for (const w of gutters) stroke(k, w.path, w.gutter * 0.5); }, s === "winter" ? "rgb(200,214,226)" : "rgb(40,52,60)", { blur: 0.03, alpha: 0.35, box });
  }
}

/**
 * 9b. A wall's dry ditch, after the ground's heights are painted (a castle's rise is painted over the ground it stands on)
 */
function ditchesPass(brush) {
  const { W, H, bboxOf, boxAround, items, meets, noiseMask, poly, s, soft, stroke, sub, tex, ways } = brush;
  const g = brush.g;
  // (a wall's dry ditch, cut where a road crosses it on a causeway: bare earth (snow in winter) between two shaded banks, its floor
  // darker, the bank toward the sun lit and the other in shade)
  // (a closed ditch around a wall begins and ends at the middle of its first side, so its banks and lips run on
  // unbroken where it closes, as they would through a corner of an open path they don't)
  const closeUp = (d) => {
    const p = d.path, closed = p.length >= 4 && Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < 1e-6;
    if (!closed) return d;
    const m = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
    return { ...d, path: [m, ...p.slice(1, -1), p[0], m] };
  };
  const ditches = items("ditch").filter((d) => Array.isArray(d.path) && d.path.length >= 2 && meets(bboxOf(d.path), (d.width ?? 2) / 2 + 1)).map(closeUp);
  if (ditches.length) {
    const box = boxAround(ditches.map((d) => { const bb = bboxOf(d.path), r = (d.width ?? 2) / 2 + 0.6; return [bb[0] - r, bb[1] - r, bb[2] + r, bb[3] + r]; }));
    const D = BLEND.ditch;
    // (the roads across it run on causeways: the ditch isn't painted under them)
    // (the ways that meet a ditch, their bands joined into one outline, so where two overlap nothing is cut twice)
    const near = (w) => { const bb = bboxOf(w.path), r = (w.width ?? 1) / 2; return bb[0] - r < box[2] && bb[2] + r > box[0] && bb[1] - r < box[3] && bb[3] + r > box[1] && ditches.some((d) => w.path.some((p, i) => i && segmentNearPath(w.path[i - 1], p, d.path, r + (d.width ?? 2) / 2 + 0.5))); };
    const over = ways.filter((w) => !w.faint && !w.approach && Array.isArray(w.path) && w.path.length >= 2 && near(w));
    g.save();
    if (over.length) { g.beginPath(); g.rect(0, 0, W, H); for (const q of bands(over.map((w) => ({ path: w.path, half: (w.width ?? 1) / 2 + 0.15 })))) sub(g, q); g.clip("evenodd"); }
    soft((k) => { for (const d of ditches) stroke(k, d.path, d.width ?? 2); }, s === "winter" ? tex("ground.snow.disturbed") : tex(`surface.dirt.${s}`), { blur: D.blur, alpha: D.earth, box });
    soft((k) => { for (const d of ditches) stroke(k, d.path, d.width ?? 2); }, "rgb(34,28,22)", { blur: D.blur, alpha: D.sunk, box });
    soft((k) => { for (const d of ditches) stroke(k, d.path, (d.width ?? 2) * D.floor); }, "rgb(26,22,18)", { blur: D.floorBlur, alpha: D.floorAlpha, box });
    // (each bank: where its slope runs down toward the sun, lit; away from it, in shade; its lip a fine dark line)
    const lit = [], shade = [], lips = [];
    for (const d of ditches) for (const side of [-1, 1]) {
      const lip = offsetPath(d.path, (side * (d.width ?? 2)) / 2), floor = offsetPath(d.path, (side * (d.width ?? 2) * D.floor) / 2);
      lips.push(lip);
      for (let i = 1; i < Math.min(lip.length, floor.length); i++) {
        // (which way this stretch of bank runs down: by the stretch's own line, not its corners' mitres)
        const a = d.path[i - 1], b = d.path[i], Ls = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dn = [(-side * (b[1] - a[1])) / Ls, (side * (b[0] - a[0])) / Ls], t = (dn[0] * SHADOW[0] + dn[1] * SHADOW[1]) / Math.hypot(...SHADOW);
        if (Math.abs(t) > 0.2) (t > 0 ? shade : lit).push([lip[i - 1], lip[i], floor[i], floor[i - 1]]);
      }
    }
    soft((k) => { for (const q of lit) { poly(k, q); k.fill(); } }, "rgb(255,246,220)", { blur: D.bankBlur, alpha: D.lit, box });
    soft((k) => { for (const q of shade) { poly(k, q); k.fill(); } }, "rgb(16,24,40)", { blur: D.bankBlur, alpha: D.shade, box });
    soft((k) => { for (const lip of lips) stroke(k, lip, D.lip); }, "rgb(30,26,22)", { blur: 0.04, alpha: D.lipAlpha, box });
    g.restore();
  }
}

/**
 * 5. Squares: flagstones inside a curb
 */
function squaresPass(brush) {
  const { L, bboxOf, fill, meets, poly, s, soft, stroke, tex } = brush;
  for (const sq of L.items.filter(isPlaza)) {
    const bb = bboxOf(sq.poly);
    if (!meets(bb, 1)) continue;
    const ring = [...sq.poly, sq.poly[0]];
    soft((k) => { poly(k, sq.poly); k.fill(); stroke(k, ring, 0.6); }, "rgb(20,20,24)", { blur: 0.12, alpha: 0.35, box: [bb[0] - 0.3, bb[1] - 0.3, bb[2] + 0.3, bb[3] + 0.3] });
    // (a paved square has a stone curb; a bare one only its ground)
    if (PAVING[sq.surface] || !UNPAVED[sq.surface]) fill((k) => { poly(k, sq.poly); k.fill(); stroke(k, ring, 0.5); }, tex("stone.curb"));
    fill((k) => { poly(k, sq.poly); k.fill(); }, tex(plazaRole(sq, s)));
  }
}

/**
 * 6. Gardens in tilled rows, graves, bridges (every shape a polygon on the map, so its pattern stays anchored)
 */
function gardensPass(brush) {
  const { X, Y, art, bboxOf, clipNear, fill, items, meets, noiseMask, poly, pp, progress, rectAt, s, soft, stroke, tex, trodden, ways } = brush;
  const g = brush.g;
  progress(0.4, "Yards");
  for (const gd of items("surface").map((x) => x.garden).filter(Boolean)) {
    if (!meets([gd.cx, gd.cy, gd.cx, gd.cy], Math.max(gd.w, gd.d))) continue;
    const rot = gd.rot ?? 0, a = (rot * Math.PI) / 180;
    fill((k) => { poly(k, rectAt(gd.cx, gd.cy, gd.w, gd.d, rot)); k.fill(); }, tex(`surface.dirt.${s}`));
    if (s !== "winter") fill((k) => {
      for (let y = -gd.d / 2 + 0.4; y < gd.d / 2; y += 0.8) {
        const c = [gd.cx - y * Math.sin(a), gd.cy + y * Math.cos(a)];
        poly(k, rectAt(c[0], c[1], gd.w - 0.4, 0.36, rot)); k.fill();
      }
    }, "rgba(60,96,40,0.85)");
  }
  // (a grave that would lie over a street or under a building at battle size is left out)
  const graveWays = items("way").filter((o) => !o.faint && Array.isArray(o.path) && o.path.length >= 2), graveFeet = items("building").map(footprint);
  const graveClear = (gv) => {
    const a = (((gv.rot ?? 0) + 90) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), hx = GRAVE_SQUARES * GRAVE.curb[0], hy = GRAVE_SQUARES * 1.5 * GRAVE.curb[1];
    const pts = [[0, 0], [-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([u, v]) => [gv.x + u * c - v * sn, gv.y + u * sn + v * c]);
    return !pts.some((q) => graveWays.some((o) => distanceToPath(q, o.path) < (o.width ?? 1) / 2) || graveFeet.some((f) => pointInPolygon(q, f)));
  };
  const graves = items("prop", "grave").filter((gv) => meets([gv.x, gv.y, gv.x, gv.y], 1.5) && graveClear(gv));
  if (graves.length) {
    // (FA's grave art; a plain stone where there's none)
    const drawn = graves.filter((gv) => art(propRole("grave", s), gv.variant ?? 0));
    for (const gv of drawn) {
      const im = art(propRole("grave", s), gv.variant ?? 0), w = GRAVE_SQUARES, h = (w * im.height) / im.width;
      // (its long side across the row; its art turned with it, but its earth and stone filled with map-anchored
      // patterns: a path keeps the transform it was built in, a fill takes the one it's filled in)
      const base = g.getTransform();
      g.save(); g.translate(X(gv.x), Y(gv.y)); g.rotate((((gv.rot ?? 0) + 90) * Math.PI) / 180); clipNear(w, h);
      const fillFlat = () => { const t = g.getTransform(); g.setTransform(base); g.fill(); g.setTransform(t); };
      g.shadowColor = `rgba(16,24,40,${BLEND.props.alpha})`; g.shadowBlur = pp * BLEND.props.blur; g.shadowOffsetX = SHADOW[0] * pp * BLEND.props.offset; g.shadowOffsetY = SHADOW[1] * pp * BLEND.props.offset;
      g.drawImage(im, (-w / 2) * pp, (-h / 2) * pp, w * pp, h * pp);
      // (FA's art is only the plot's curb: a mound of earth and a headstone make it a grave)
      g.shadowColor = "transparent";
      const M = GRAVE.mound, T = GRAVE.stone, rr = (cx, cy, hw, hh, r) => { g.beginPath(); g.roundRect((cx - hw) * pp, (cy - hh) * pp, hw * 2 * pp, hh * 2 * pp, r * pp); };
      g.globalAlpha = M.alpha; g.fillStyle = tex(`surface.dirt.${s}`); rr(0, M.at * h, M.across * w, M.along * h, M.round); fillFlat();
      const lit = g.createRadialGradient(0, M.at * h * pp, 0, 0, M.at * h * pp, M.along * h * pp);
      lit.addColorStop(0, "rgba(255,240,210,0.22)"); lit.addColorStop(1, "rgba(30,20,10,0.25)");
      g.fillStyle = lit; rr(0, M.at * h, M.across * w, M.along * h, M.round); g.fill();
      g.globalAlpha = 1;
      g.shadowColor = `rgba(16,24,40,${BLEND.props.alpha})`; g.shadowBlur = pp * BLEND.props.blur; g.shadowOffsetX = SHADOW[0] * pp * BLEND.props.offset * T.shadow; g.shadowOffsetY = SHADOW[1] * pp * BLEND.props.offset * T.shadow;
      g.fillStyle = tex("stone.curb"); rr(0, T.at * h, T.across * w, T.deep / 2, T.round); fillFlat();
      g.shadowColor = "transparent"; g.fillStyle = `rgba(255,255,255,${T.light})`; g.fill();
      g.lineWidth = Math.max(1, pp * 0.02); g.strokeStyle = "rgba(20,20,24,0.85)"; g.stroke();
      g.restore();
    }
    const plain = graves.filter((gv) => !drawn.includes(gv));
    if (plain.length) {
      fill((k) => { for (const gv of plain) { poly(k, rectAt(gv.x - 0.1, gv.y - 0.1, 0.7, 0.36, gv.rot ?? 0)); k.fill(); } }, "rgba(20,24,34,0.35)");
      fill((k) => { for (const gv of plain) { poly(k, rectAt(gv.x, gv.y, 0.7, 0.36, gv.rot ?? 0)); k.fill(); } }, tex("stone.curb"));
    }
  }
  const levelItemsAll = items("level");
  for (const c of items("crossing").filter((c) => c.class !== "ford" && Array.isArray(c.at))) {
    const a = ((c.angle ?? 0) * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux, hl = (c.length ?? 2) / 2, hw = (c.width ?? 4) / 2;
    const pts = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([u, v]) => [c.at[0] + u * ux + v * nx, c.at[1] + u * uy + v * ny]);
    const bb = bboxOf(pts);
    if (!meets(bb, 2)) continue;
    // (its shadow on the water, farther and softer the deeper the bed)
    const lowBy = Math.max(0, levelAt(levelItemsAll, [c.at[0] + ux * hl, c.at[1] + uy * hl]) - levelAt(levelItemsAll, c.at));
    const off = 0.85 + (lowBy / 10) * 0.7;
    // (only over the bed it spans: where its ends rest on the bank it casts none)
    const under = levelItemsAll.filter((Lv) => Lv.bed && Lv.rings.some((r) => r.some((p) => Math.hypot(p[0] - c.at[0], p[1] - c.at[1]) < hl + 4)));
    g.save();
    if (under.length) { g.beginPath(); for (const ring of union(under.flatMap((Lv) => Lv.rings))) { ring.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); } g.clip("evenodd"); }
    soft((k) => { poly(k, pts.map(([x, y]) => [x + SHADOW[0] * off, y + SHADOW[1] * off])); k.fill(); }, "rgb(0,0,0)", { blur: 0.4 + lowBy / 40, alpha: 0.4, box: shadowBox(bb, off + 1) });
    g.restore();
    // (a road bridge in flagstones; a footbridge a deck of planks with a dark beam along each side and worn ends)
    if (c.class === "footbridge") {
      fill((k) => { poly(k, pts); k.fill(); }, tex("floor.wood", 1, (c.angle ?? 0) + 90));
      const side = (v) => [[-hl, v], [hl, v]].map(([u, w]) => [c.at[0] + u * ux + w * nx, c.at[1] + u * uy + w * ny]);
      soft((k) => { stroke(k, side(-hw + 0.06), 0.16, "butt"); stroke(k, side(hw - 0.06), 0.16, "butt"); }, "rgb(34,24,16)", { blur: 0.03, alpha: 0.75, box: bb });
      // (a sill beam across each end, with the track's dirt carried onto it)
      soft((k) => { for (const sg of [-1, 1]) stroke(k, [[-hw + 0.1, sg * (hl - 0.06)], [hw - 0.1, sg * (hl - 0.06)]].map(([v, u]) => [c.at[0] + u * ux + v * nx, c.at[1] + u * uy + v * ny]), 0.12, "butt"); }, "rgb(34,24,16)", { blur: 0.03, alpha: 0.6, box: bb });
      const onto = ways.find((w) => !wayPaving(w) && distanceToPath(c.at, w.path) < hw + 0.5);
      const worn = onto ? tex(wayRole(onto, s)) : trodden;
      soft((k) => { for (const sg of [-1, 1]) { const e = [c.at[0] + sg * ux * hl, c.at[1] + sg * uy * hl]; stroke(k, [[e[0] - sg * ux * 1.1, e[1] - sg * uy * 1.1], [e[0] + sg * ux * 0.05, e[1] + sg * uy * 0.05]], (hw - 0.2) * 2, "butt"); } }, worn, { blur: 0.35, alpha: 0.6, noise: noiseMask("battle-deck", 1.2, -0.3, 0.6), box: [bb[0] - 1, bb[1] - 1, bb[2] + 1, bb[3] + 1] });
    } else {
      // (no curb of its own: its parapets stand outside the deck, and its ends meet the road; snowy in winter)
      fill((k) => { poly(k, pts); k.fill(); }, s === "winter" ? tex("surface.flagstone.winter", 0, c.angle ?? 0) : tex("surface.flagstone", 1, c.angle ?? 0));
    }
  }
}

/**
 * 7. Yards: trodden ground inside each house's fenced yard and each work yard (a grass yard isn't worn); fences and
 * walls with their shadows
 */
function yardsPass(brush) {
  const { X, Y, art, bboxOf, boxAround, curtains, fill, items, meets, noiseMask, poly, pp, s, snowCap, soft, stripPath, stroke, tex, trodden, wallTops } = brush;
  const yards = items("surface").filter((i) => (i.class === "backyard" || (i.class === "yard" && i.surface !== "grass")) && Array.isArray(i.poly)).map((y) => ({ y, bb: bboxOf(y.poly) })).filter(({ bb }) => meets(bb, 1.5));
  if (yards.length) soft((k) => { for (const { y } of yards) { poly(k, y.poly); k.fill(); } }, trodden, { blur: 0.35, noise: noiseMask("battle-yd", 2.5, -0.3, 0.4), alpha: 0.7, box: boxAround(yards.map((x) => x.bb), 0.4), rag: { key: "battle-rag-yd" } });
  // (rails: a yard's fence and any other fence or wall line; not hedges, balks or a garden's clipped box)
  const isRail = (b) => /\/rail\d$/.test(b.id ?? "");
  const fences = items("boundary").filter((b) => Array.isArray(b.path) && b.path.length >= 2 && b.class !== "hedge" && b.class !== "balk" && b.class !== "clipped" && !isRail(b) && meets(bboxOf(b.path), 1));
  // (a footbridge's rails: a plain dark wooden handrail on posts, not the yard fence's art)
  const rails = items("boundary").filter((b) => isRail(b) && Array.isArray(b.path) && b.path.length >= 2 && meets(bboxOf(b.path), 1));
  if (rails.length) {
    const rb = boxAround(rails.map((f) => bboxOf(f.path)), 0.5);
    soft((k) => { for (const f of rails) stroke(k, f.path.map(([x, y]) => [x + SHADOW[0] * 0.12, y + SHADOW[1] * 0.12]), 0.2, "butt"); }, "rgb(10,12,18)", { blur: 0.05, alpha: 0.45, box: rb });
    const posts = [];
    for (const f of rails) {
      const [a, b] = [f.path[0], f.path.at(-1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 1.25));
      for (let i = 0; i <= n; i++) posts.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
    }
    fill((k) => { for (const [x, y] of posts) { k.beginPath(); k.rect(X(x - 0.1), Y(y - 0.1), 0.2 * pp, 0.2 * pp); k.fill(); } }, "rgb(38,27,19)");
    for (const f of rails) {
      const ang = (Math.atan2(f.path.at(-1)[1] - f.path[0][1], f.path.at(-1)[0] - f.path[0][0]) * 180) / Math.PI;
      fill((k) => stroke(k, f.path, 0.13, "butt"), tex("floor.wood", 0, ang));
      fill((k) => stroke(k, f.path, 0.13, "butt"), "rgb(44,30,20)", 0.45);
    }
    fill((k) => { for (const [x, y] of posts) { k.beginPath(); k.rect(X(x - 0.07), Y(y - 0.07), 0.14 * pp, 0.14 * pp); k.fill(); } }, "rgb(70,52,36)");
  }
  if (fences.length) {
    soft((k) => { for (const f of fences) stroke(k, f.path.map(([x, y]) => [x + SHADOW[0] * 0.14, y + SHADOW[1] * 0.14]), 0.35, "butt"); }, "rgb(16,20,30)", { blur: 0.08, alpha: 0.35, box: boxAround(fences.map((f) => bboxOf(f.path)), 0.4) });
    const fenceArt = art("fence.wood");
    if (fenceArt) for (const f of fences) stripPath(fenceArt, f.path);
    else fill((k) => { for (const f of fences) stroke(k, f.path, 0.14, "butt"); }, tex("wood.fence"));
    if (!fenceArt) fill((k) => {
      for (const f of fences) for (let i = 1; i < f.path.length; i++) {
        const [a, b] = [f.path[i - 1], f.path[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let t = 0; t <= l + 1e-6; t += Math.max(0.5, l / Math.max(1, Math.round(l / 1.5)))) { const x = a[0] + ((b[0] - a[0]) * t) / (l || 1), y = a[1] + ((b[1] - a[1]) * t) / (l || 1); k.fillRect(X(x - 0.1), Y(y - 0.1), 0.2 * pp, 0.2 * pp); }
      }
    }, "rgb(52,38,28)");
  }
  // (a wall as thick as it is: a yard's half a square, a town wall its own thickness)
  const walls = items("wall").filter((w) => Array.isArray(w.path) && w.path.length >= 2 && w.class !== "cliff" && meets(bboxOf(w.path), (w.thickness ?? 0.45) + 1));
  const thick = (w) => Math.max(0.45, w.thickness ?? 0);
  if (walls.length) {
    soft((k) => { for (const w of walls) stroke(k, w.path.map(([x, y]) => [x + SHADOW[0] * 0.21, y + SHADOW[1] * 0.21]), thick(w) + 0.25, "butt"); }, "rgb(16,20,30)", { blur: 0.12, alpha: 0.4, box: boxAround(walls.map((w) => bboxOf(w.path)), Math.max(...walls.map(thick)) / 2 + 0.5) });
    // (stone, or a palisade's logs)
    const wood = walls.filter((w) => w.class === "palisade"), stone = walls.filter((w) => w.class !== "palisade");
    // (a yard's low wall from fence art where there is some, a town wall a stone fill, a bridge's parapet a band of
    // stone)
    const parapets = stone.filter((w) => w.parapet);
    if (parapets.length) {
      // (FA's slate stone fence where there is some, else a band of dressed stone; a wing wall's ends rounded so its
      // corner with the parapet is closed)
      const slate = art("fence.stone.slate", 0);
      if (slate) {
        soft((k) => { for (const w of parapets) stroke(k, w.path.map(([x, y]) => [x + SHADOW[0] * 0.12, y + SHADOW[1] * 0.12]), 0.46, w.wing ? "round" : "butt"); }, "rgb(10,12,18)", { blur: 0.08, alpha: 0.45, box: boxAround(parapets.map((w) => bboxOf(w.path)), 0.6) });
        for (const w of parapets) stripPath(slate, w.path, w.wing ? 0.4 : 0, false, { width: 0.5 });
        snowCap(parapets);
      } else {
        fill((k) => { for (const w of parapets) stroke(k, w.path, 0.48, w.wing ? "round" : "butt"); }, "rgb(34,32,30)", 0.8);
        fill((k) => { for (const w of parapets) stroke(k, w.path, 0.4, w.wing ? "round" : "butt"); }, tex("stone.curb"));
      }
    }
    const lowArt = art("fence.stone");
    const low = lowArt ? stone.filter((w) => !w.parapet && !(w.thickness > 0.6)) : [];
    for (const w of low) stripPath(lowArt, w.path);
    snowCap(low);
    const high = stone.filter((w) => !w.parapet && !low.includes(w) && !w.curtain);
    if (high.length) fill((k) => { for (const w of high) stroke(k, w.path, thick(w), "butt"); }, tex(`stone.rough.${s}`));
    if (wood.length) fill((k) => { for (const w of wood) stroke(k, w.path, thick(w), "butt"); }, tex("wood.stake"));
    wallTops(curtains);
  }
}

/**
 * 8. Fountains: a stone basin of water
 */
function fountainsPass(brush) {
  const { X, Y, bboxOf, fill, items, meets, poly, pp, s, soft, tex } = brush;
  // A park's basin (a stone rim around its water), its canal (a long one), or a green's pond (soft-edged, no rim)
  for (const pk of items("surface", "park").filter((x) => x.basin)) {
    const b = pk.basin, water = tex(s === "winter" ? "water.ice" : "water.pond");
    if (b.poly) {
      if (!meets(bboxOf(b.poly), 1)) continue;
      fill((k) => { poly(k, b.poly); k.lineWidth = 0.6 * pp; k.lineJoin = "miter"; k.stroke(); }, tex("stone.curb"));
      fill((k) => { poly(k, b.poly); k.fill(); }, water);
      continue;
    }
    if (!meets([b.at[0], b.at[1], b.at[0], b.at[1]], b.radius + 1)) continue;
    const disc = (r) => (k) => { k.beginPath(); k.arc(X(b.at[0]), Y(b.at[1]), r * pp, 0, 2 * Math.PI); k.fill(); };
    if (b.rim === false) {
      // (a pond: its own soft outline, never a perfect circle, a muddy margin about it)
      const edge = pondEdge(b), margin = pondEdge({ at: b.at, radius: b.radius + 0.3 }), box = [b.at[0] - b.radius - 1, b.at[1] - b.radius - 1, b.at[0] + b.radius + 1, b.at[1] + b.radius + 1];
      soft((k) => { poly(k, margin); k.fill(); }, tex(`surface.dirt.${s}`), { blur: 0.3, alpha: 0.7, box });
      soft((k) => { poly(k, edge); k.fill(); }, water, { blur: 0.12, box });
    } else {
      fill(disc(b.radius + 0.3), tex("stone.curb"));
      fill(disc(b.radius), water);
    }
  }
  for (const f of items("prop", "fountain")) {
    const r = Math.max(1.2, (0.45 * (f.scale ?? 1)) / 2);
    if (!meets([f.x, f.y, f.x, f.y], r + 0.5)) continue;
    fill((k) => { k.beginPath(); k.arc(X(f.x), Y(f.y), r * pp, 0, 2 * Math.PI); k.fill(); }, tex("stone.curb"));
    fill((k) => { k.beginPath(); k.arc(X(f.x), Y(f.y), (r - 0.35) * pp, 0, 2 * Math.PI); k.fill(); }, tex(s === "winter" ? "water.ice" : "water.pond"));
    fill((k) => { k.beginPath(); k.arc(X(f.x), Y(f.y), 0.4 * pp, 0, 2 * Math.PI); k.fill(); }, tex("stone.curb"));
  }
}

/**
 * 9. Buildings: their shadows, floors, a contact shadow along their walls, and the walls (from art, or plain)
 */
function buildingsPass(brush) {
  const { L, X, Y, art, bboxOf, boxAround, curlStairs, curls, drawnPieces, feet, fill, items, line, masonry, meets, poly, pp, progress, rectAt, soft, strip, stroke, sub, tex, towerWalls } = brush;
  const g = brush.g;
  progress(0.55, "Buildings");
  // (the exact sweep of its footprint the sun's way: the footprint, its moved copy and each side's band between, so a
  // hard shadow's edge runs straight)
  if (feet.length) soft((k) => {
    for (const { b, f } of feet) {
      const d = shadowLen(b), g2 = f.map(([x, y]) => [x + SHADOW[0] * d, y + SHADOW[1] * d]);
      poly(k, f); k.fill(); poly(k, g2); k.fill();
      f.forEach((p, i) => { const j = (i + 1) % f.length; poly(k, [p, f[j], g2[j], g2[i]]); k.fill(); });
    }
  }, castNow().color, { blur: castNow().blur, alpha: castNow().alpha, box: boxAround(feet.map(({ b, bb }) => shadowBox(bb, shadowLen(b)))) });
  // (contact shade: soft dark around every building's walls, so where two stand close, in an alley or a court,
  // their shade meets and the ground between lies deeper in it)
  if (feet.length) soft((k) => { k.lineWidth = SHADE.around * pp; k.lineJoin = "round"; for (const { f } of feet) { poly(k, f); k.stroke(); } }, SHADE.color, { blur: SHADE.aroundBlur, alpha: SHADE.aroundAlpha, box: boxAround(feet.map((x) => x.bb), SHADE.around) });
  for (const { b, f } of feet) fill((k) => { poly(k, f); k.fill(); }, tex(floorRole(b), floorRole(b) === "floor.wood" ? Math.round(b.cx * 3 + b.cy) : 0, b.rot ?? 0));
  // (a stone step before a street door, a little wider than it, its edge in shade)
  const steps = items("step").filter((st) => meets(bboxOf([st.a, st.b]), 1));
  const stepRing = (st, d = st.deep) => [st.a, st.b, [st.b[0] + st.out[0] * d, st.b[1] + st.out[1] * d], [st.a[0] + st.out[0] * d, st.a[1] + st.out[1] * d]];
  if (steps.length) {
    soft((k) => { for (const st of steps) { poly(k, stepRing(st, st.deep + 0.08).map(([x, y]) => [x + SHADOW[0] * 0.06, y + SHADOW[1] * 0.06])); k.fill(); } }, "rgb(16,24,40)", { blur: 0.08, alpha: 0.35 });
    fill((k) => { for (const st of steps) { poly(k, stepRing(st)); k.fill(); } }, tex("stone.curb"));
    fill((k) => { for (const st of steps) stroke(k, [[st.a[0] + st.out[0] * st.deep, st.a[1] + st.out[1] * st.deep], [st.b[0] + st.out[0] * st.deep, st.b[1] + st.out[1] * st.deep]], 0.04, "butt"); }, "rgba(30,30,34,0.55)");
  }
  // Interiors: each room's floor where it differs from the building's, a stage, and the walls between rooms (the
  // building's wall art, thinner, with gaps for doors). Furniture isn't painted: it lies over the map as tiles
  // (an arena's ground is its own pass's)
  const interiors = items("interior").filter((it) => !it.floor && !it.arena && meets(bboxOf(it.rooms.flatMap((r) => r.poly)), 1)).map((it) => {
    const b = feet.find(({ b }) => (b.group ?? b.id) === it.group)?.b;
    return { it, b, rot: b?.rot ?? 0, woodV: b ? Math.round(b.cx * 3 + b.cy) : 0 };
  });
  for (const { it, b, rot, woodV } of interiors) for (const r of it.rooms) {
    // (a dungeon's room keeps the rock's own floor, with its shadow along the walls)
    if (r.floor === "rock") continue;
    const role = ROOM_FLOOR[r.floor] ?? "floor.wood";
    if (b && role === floorRole(b)) continue;
    fill((k) => { poly(k, r.poly); k.fill(); }, tex(role, role === "floor.wood" ? woodV : 0, rot));
  }
  // Daylight through the windows: a soft warm patch on the floor inside each window of a building with a way in,
  // spreading as it comes in, by day only (at dawn and dusk fainter); on the floor of the room it lights, under the walls
  const dayK = { dawn: 0.55, dusk: 0.55, night: 0, dark: 0 }[L.time] ?? 1;
  if (dayK > 0) {
    // (a ruin open to the sky has no patch of window light: its whole floor is in the day)
    const shellsHere = items("shell").filter((sh) => !sh.closed && !sh.ruined && Array.isArray(sh.walls) && meets(bboxOf(sh.walls.flatMap((w) => [w.a, w.b])), 2));
    const rooms = interiors.flatMap(({ it }) => it.rooms.map((r) => r.poly));
    const pools = shellsHere.flatMap((sh) => sh.walls.filter((w) => w.type === "window" && Array.isArray(w.inward)).map((w) => {
      const L0 = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1, u = [(w.b[0] - w.a[0]) / L0, (w.b[1] - w.a[1]) / L0], n = w.inward, d0 = sh.thickness / 2, d1 = d0 + WINDOW_LIGHT.reach, s1 = WINDOW_LIGHT.spread;
      const ring = [[w.a[0] + n[0] * d0, w.a[1] + n[1] * d0], [w.b[0] + n[0] * d0, w.b[1] + n[1] * d0], [w.b[0] + u[0] * s1 + n[0] * d1, w.b[1] + u[1] * s1 + n[1] * d1], [w.a[0] - u[0] * s1 + n[0] * d1, w.a[1] - u[1] * s1 + n[1] * d1]];
      const m = [(w.a[0] + w.b[0]) / 2 + n[0] * (d0 + 0.3), (w.a[1] + w.b[1]) / 2 + n[1] * (d0 + 0.3)];
      const room = rooms.find((r) => pointInPolygon(m, r)) ?? feet.find(({ f }) => pointInPolygon(m, f))?.f ?? null;
      return room ? { ring, room } : null;
    })).filter((x) => x && meets(bboxOf(x.ring), 1));
    for (const { ring, room } of pools) soft((k) => { poly(k, ring); k.fill(); }, "rgb(255,236,190)", { blur: WINDOW_LIGHT.blur, alpha: WINDOW_LIGHT.alpha * dayK, box: boxAround([bboxOf(ring)], 0.5), within: room });
  }
  if (feet.length) {
    const outlines = (k, w) => { k.lineWidth = w * pp; k.lineJoin = "miter"; for (const { f } of feet) { poly(k, f); k.stroke(); } };
    soft((k) => outlines(k, 0.8), "rgb(10,12,18)", { blur: 0.25, alpha: 0.35, box: boxAround(feet.map((x) => x.bb), 0.4) });
    // (a hard thin line where each wall meets the ground: the contact line)
    soft((k) => outlines(k, SHADE.contact * 2), SHADE.color, { blur: 0.02, alpha: SHADE.contactAlpha, box: boxAround(feet.map((x) => x.bb), 0.2) });
  }
  for (const { it, woodV } of interiors) {
    // (a stage: a raised wooden platform, its edge in shadow; a tower's pieces, its railings and bars)
    drawnPieces(it.furniture, woodV);
    if (it.tower) towerWalls(it);
    const im = art(`wall.${it.material}`, 0);
    for (const w of it.walls.filter((x) => x.type === "wall" && !x.join)) {
      // (a wall runs to the outer wall's middle line and over any inner wall it meets)
      if (it.material === "masonry") { fill((k) => line(k, [w.a, w.b], it.thickness), tex("stone.curb")); fill((k) => line(k, [w.a, w.b], it.thickness), "rgb(20,18,16)", 0.45); }
      else if (im) strip(im, w.a, w.b, 0, 0, 0, { width: it.thickness });
      else fill((k) => stroke(k, [w.a, w.b], it.thickness, "butt"), "rgb(110,96,78)");
    }
    // (a gatehouse's portcullis: an iron grille across its passage, a bar every half square)
    if (Array.isArray(it.portcullis)) {
      const [a, b] = it.portcullis, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
      fill((k) => {
        line(k, [a, b], 0.1);
        for (let t = 0; t <= L + 1e-6; t += 0.5) { const p = [a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]; line(k, [[p[0] - n[0] * 0.14, p[1] - n[1] * 0.14], [p[0] + n[0] * 0.14, p[1] + n[1] * 0.14]], 0.07); }
      }, "rgb(34,34,36)");
    }
  }
  for (const st of curls(0)) curlStairs(st);
  // Each building's walls and windows from wall art (a door's gap is left for the scene's door), else plain strokes
  const shells = items("shell").filter((sh) => meets(bboxOf(sh.walls.flatMap((w) => [w.a, w.b])), 1));
  const noShell = feet.filter(({ b }) => !shells.some((sh) => sh.group === (b.group ?? b.id)));
  if (noShell.length) {
    const outlines = (k, w) => { k.lineWidth = w * pp; k.lineJoin = "miter"; for (const { f } of noShell) { poly(k, f); k.stroke(); } };
    fill((k) => outlines(k, 0.5), "rgb(70,58,46)");
    fill((k) => outlines(k, 0.34), "rgb(150,132,108)");
  }
  for (const sh of shells.filter((x) => x.material === "masonry")) masonry(sh.foot, sh.floor, sh.walls, sh.thickness);
  for (const sh of shells.filter((x) => x.material !== "masonry" && x.material !== "ship")) {
    const im = art(`wall.${sh.material}`, sh.variant);
    const win = art("window.small", sh.variant);
    const half = sh.thickness / 2, phase = (sh.variant % 7) * 0.37;
    for (const w of sh.walls.filter((x) => x.type === "wall")) {
      if (im) strip(im, w.a, w.b, w.corner?.[0] ? sh.thickness : 0, w.corner?.[1] ? sh.thickness : 0, phase, { width: sh.thickness, clip: w.clip });
      else fill((k) => stroke(k, [w.a, w.b], sh.thickness, w.corner?.[0] || w.corner?.[1] ? "square" : "butt"), "rgb(110,96,78)");
      // (a burned wall's stub: charred black)
      if (w.charred) fill((k) => stroke(k, [w.a, w.b], sh.thickness, "butt"), "rgb(26,20,16)", 0.75);
    }
    // (windows after every wall, so each lies whole over the walls either side of its gap)
    for (const w of sh.walls) {
      if (w.type === "window") {
        const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
        g.save(); g.translate(X(m[0]), Y(m[1])); g.rotate(Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]));
        // (the window's art stretched across to the wall's thickness, as the wall's is)
        if (win) { const band = bandOf(win), ky = (sh.thickness * ART_PX) / band.h; g.scale(1, ky); g.drawImage(win, -pp / 2, (-band.mid / ART_PX) * pp, pp, pp); }
        else { g.fillStyle = "rgb(150,190,210)"; g.fillRect((-sh.thickness * pp) / 2, -0.04 * pp, sh.thickness * pp, 0.08 * pp); }
        g.restore();
      }
    }
  }
  // Door thresholds: a sill across each door's gap in the wall, stone in a stone or timber-framed building's outer
  // wall, a board in a wooden one's and between rooms, worn pale along its middle and edged in shade
  const sills = [
    ...shells.flatMap((sh) => sh.walls.filter((w) => w.type === "door").map((w) => ({ w, t: sh.thickness, stone: sh.material !== "wood" }))),
    ...interiors.flatMap(({ it }) => it.walls.filter((w) => w.type === "door").map((w) => ({ w, t: it.thickness ?? 0.2, stone: false }))),
  ].filter(({ w }) => meets(bboxOf([w.a, w.b]), 1));
  const sillRing = ({ w, t }) => { const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1, n = [-(w.b[1] - w.a[1]) / L, (w.b[0] - w.a[0]) / L], h = t / 2 + SILL.over; return [[w.a[0] + n[0] * h, w.a[1] + n[1] * h], [w.b[0] + n[0] * h, w.b[1] + n[1] * h], [w.b[0] - n[0] * h, w.b[1] - n[1] * h], [w.a[0] - n[0] * h, w.a[1] - n[1] * h]]; };
  for (const stone of [true, false]) {
    const list = sills.filter((x) => x.stone === stone);
    if (!list.length) continue;
    if (stone) fill((k) => { for (const x of list) { poly(k, sillRing(x)); k.fill(); } }, tex("stone.curb"));
    // (a board's grain along it, whichever way its wall runs)
    else for (const x of list) fill((k) => { poly(k, sillRing(x)); k.fill(); }, tex("floor.wood", 3, (Math.atan2(x.w.b[1] - x.w.a[1], x.w.b[0] - x.w.a[0]) * 180) / Math.PI));
    fill((k) => { for (const { w } of list) line(k, [w.a, w.b], SILL.worn); }, "rgba(235,225,205,0.22)");
    fill((k) => { k.lineWidth = Math.max(1, SILL.edge * pp); for (const x of list) { poly(k, sillRing(x)); k.stroke(); } }, "rgba(24,20,16,0.55)");
  }
}

/**
 * 10. Props on the ground and tree shadows (each tree's own art, dark, cast the sun's way)
 */
function propsPass(brush) {
  const { X, Y, art, boxAround, clipNear, feet, hashHere, items, levels, meets, pp, progress, s, soft, stripPath, stroke, ways, wx1, wy1, x0, y0 } = brush;
  const g = brush.g;
  progress(0.75, "Props and trees");
  // (a hedge's bushes, by the hedge they line: their ids are the hedge's plus /b and a count, in order along it)
  const hedges = new Map();
  for (const p of items("prop").filter((p) => p.class === "bush" && /\/b\d+$/.test(p.id ?? ""))) {
    const key = p.id.replace(/\/b\d+$/, "");
    if (!hedges.has(key)) hedges.set(key, []);
    hedges.get(key).push(p);
  }
  if (s === "winter") {
    // A winter hedge: bare twigs read as dots on snow, so each hedge stands on a ridge of snow caught in it, with its
    // shadow beside it, under its bushes (runs broken where its bushes were left out)
    const H = BLEND.winter.hedge;
    for (const bushes of hedges.values()) {
      if (bushes.length < 3) continue;
      const n = (p) => Number(p.id.match(/\/b(\d+)$/)[1]);
      const sorted = [...bushes].sort((a, b) => n(a) - n(b)), runs = [];
      for (const p of sorted) { const last = runs.at(-1)?.at(-1); if (last && Math.hypot(p.x - last[0], p.y - last[1]) < H.gap) runs.at(-1).push([p.x, p.y]); else runs.push([[p.x, p.y]]); }
      for (const run of runs.filter((r) => r.length >= 2)) {
        const box = boxAround([[Math.min(...run.map((q) => q[0])), Math.min(...run.map((q) => q[1])), Math.max(...run.map((q) => q[0])), Math.max(...run.map((q) => q[1]))]], 1.2);
        if (!meets(box, 0)) continue;
        const shade = run.map(([x, y]) => [x + SHADOW[0] * H.shadowOffset, y + SHADOW[1] * H.shadowOffset]);
        soft((k) => stroke(k, shade, H.shadowWidth), "rgb(14,20,34)", { blur: 0.25, alpha: H.shadow, box });
        soft((k) => stroke(k, run, H.ridge), "rgb(244,247,250)", { blur: 0.12, alpha: H.snow, box });
      }
    }
  }
  const inHedge = new Set([...hedges.values()].filter((b) => b.length >= 3).flat());
  // Each tree's trunk at its crown's foot, with its roots: seen when the crown over it opens for a token
  const TB = BLEND.trunk;
  for (const t of items("tree").filter((t) => t.trunk && meets([t.x, t.y, t.x, t.y], 1.5))) {
    const r = t.trunk.r, conifer = t.species !== "bare", n = 4 + Math.floor(hashHere(t.x, t.y, 91) * 3), a0 = hashHere(t.x, t.y, 92) * 6.3;
    const bark = t.charred ? TB.charred : conifer ? TB.conifer : TB.broad;
    g.save(); g.translate(X(t.x), Y(t.y));
    // (its shadow, then its roots, tapering out from it, then the trunk lit on the sun's side)
    g.fillStyle = `rgba(14,20,34,${TB.shadow})`; g.beginPath(); g.ellipse(-SHADOW[0] * r * 0.5 * pp, -SHADOW[1] * r * 0.5 * pp, r * 1.25 * pp, r * 1.25 * pp, 0, 0, 2 * Math.PI); g.fill();
    for (let k = 0; k < n; k++) {
      const a = a0 + (k / n) * 2 * Math.PI + (hashHere(t.x, t.y, 100 + k) - 0.5) * 0.7, len = r * TRUNK.roots * (0.7 + hashHere(t.x, t.y, 110 + k) * 0.5);
      const bend = (hashHere(t.x, t.y, 120 + k) - 0.5) * 0.6, u = [Math.cos(a), Math.sin(a)], w = r * 0.7;
      const mid = [u[0] * len * 0.6 - u[1] * bend * r, u[1] * len * 0.6 + u[0] * bend * r];
      g.fillStyle = bark[1];
      const nn = [-u[1], u[0]], side = (sg) => [(mid[0] + nn[0] * sg * w * 0.45) * pp, (mid[1] + nn[1] * sg * w * 0.45) * pp];
      g.beginPath(); g.moveTo(nn[0] * w * pp, nn[1] * w * pp); g.quadraticCurveTo(...side(1), u[0] * len * pp, u[1] * len * pp); g.quadraticCurveTo(...side(-1), -nn[0] * w * pp, -nn[1] * w * pp); g.closePath(); g.fill();
    }
    const grad = g.createRadialGradient(-SHADOW[0] * r * 0.35 * pp, -SHADOW[1] * r * 0.35 * pp, r * 0.1 * pp, 0, 0, r * pp);
    grad.addColorStop(0, bark[2]); grad.addColorStop(0.7, bark[0]); grad.addColorStop(1, bark[1]);
    g.fillStyle = grad; g.beginPath(); g.arc(0, 0, r * pp, 0, 2 * Math.PI); g.fill();
    g.strokeStyle = "rgba(26,18,12,0.7)"; g.lineWidth = Math.max(1, pp * 0.025); g.stroke();
    // (a cut-stump look would be rings; a standing trunk seen from above shows bark: a few dark furrows)
    g.strokeStyle = "rgba(26,18,12,0.35)";
    for (let k = 0; k < 3; k++) { const a = a0 + k * 2.1; g.beginPath(); g.arc(0, 0, r * (0.45 + 0.15 * k) * pp, a, a + 1.1); g.stroke(); }
    if (s === "winter") { g.fillStyle = `rgba(244,247,250,${TB.snow})`; g.beginPath(); g.arc(SHADOW[0] * r * 0.2 * pp, SHADOW[1] * r * 0.2 * pp, r * 0.55 * pp, 0, 2 * Math.PI); g.fill(); }
    g.restore();
  }
  // A plan's picket lines: the rope from stake to stake (FA's rope art, else drawn), a stake at each end and every few
  // squares between, under the animals tied to it
  for (const t of items("tether")) {
    const rope = art("strip.rope", 0);
    if (rope) stripPath(rope, resample(t.path, 0.25));
    else soft((k) => stroke(k, t.path, 0.07), "rgb(132,100,62)", { blur: 0.01, box: boxAround([[Math.min(...t.path.map((q) => q[0])), Math.min(...t.path.map((q) => q[1])), Math.max(...t.path.map((q) => q[0])), Math.max(...t.path.map((q) => q[1]))]], 1) });
    const stakes = resample(t.path, BLEND.tether.every);
    for (const q of [...stakes, t.path.at(-1)]) {
      g.save(); g.shadowColor = "rgba(16,24,40,0.45)"; g.shadowBlur = pp * 0.05; g.shadowOffsetX = SHADOW[0] * pp * 0.06; g.shadowOffsetY = SHADOW[1] * pp * 0.06;
      g.fillStyle = "rgb(92,66,40)"; g.beginPath(); g.arc(X(q[0]), Y(q[1]), BLEND.tether.stake * pp, 0, 2 * Math.PI); g.fill(); g.restore();
    }
  }
  // A plan's trails: prints every step along each, turned along it, pressed into snow or mud; a cart's two ruts
  const TR = BLEND.trail, ink = s === "winter" ? TR.snow : TR.mud;
  for (const t of items("trail")) {
    if (!meets(boxAround([[Math.min(...t.path.map((q) => q[0])), Math.min(...t.path.map((q) => q[1])), Math.max(...t.path.map((q) => q[0])), Math.max(...t.path.map((q) => q[1]))]], 1), 0)) continue;
    if (t.class === "wheel") {
      for (const side of [-TR.gauge / 2, TR.gauge / 2]) soft((k) => stroke(k, shiftRight(resample(t.path, 0.25), side), TR.rut), ink, { blur: 0.04, alpha: TR.alpha, box: boxAround([[Math.min(...t.path.map((q) => q[0])), Math.min(...t.path.map((q) => q[1])), Math.max(...t.path.map((q) => q[0])), Math.max(...t.path.map((q) => q[1]))]], 1) });
      continue;
    }
    const step = TR.step[t.class] ?? 0.55, pts = resample(t.path, step / 2);
    g.save(); g.globalAlpha = TR.alpha; g.fillStyle = ink;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = Math.atan2(pts[i + 1][1] - pts[i - 1][1], pts[i + 1][0] - pts[i - 1][0]) + Math.PI / 2, side = (i % 2 ? 1 : -1) * TR.side;
      g.save(); g.translate(X(pts[i][0] + Math.cos(a - Math.PI / 2) * side), Y(pts[i][1] + Math.sin(a - Math.PI / 2) * side)); g.rotate(a);
      const u = TR.size * pp;
      if (t.class === "hoof") { g.beginPath(); g.arc(0, 0, u * 0.5, Math.PI * 0.15, Math.PI * 0.85, true); g.lineWidth = u * 0.22; g.strokeStyle = ink; g.stroke(); }
      else if (t.class === "paw") { g.beginPath(); g.ellipse(0, u * 0.15, u * 0.26, u * 0.22, 0, 0, 7); g.fill(); for (const dx of [-0.3, -0.1, 0.1, 0.3]) { g.beginPath(); g.ellipse(dx * u, -u * 0.25 - Math.abs(dx) * u * -0.2, u * 0.09, u * 0.11, 0, 0, 7); g.fill(); } }
      else { g.beginPath(); g.ellipse(0, 0, u * 0.2, u * 0.36, 0, 0, 7); g.fill(); }
      g.restore();
    }
    g.restore();
  }
  // (wild props, a plan's own fern, log or rock too, at their art's own size)
  const isWild = (p) => p.wild || WILD_CLASSES.has(p.class);
  const P = BLEND.props;
  const hash = hashHere;
  const inBed = (p) => levels.some((Lv) => Lv.bed && Lv.rings.some((r) => r.length >= 3 && pointInPolygon(p, r)));
  // (each prop's size across in squares: the plan's own; else its art's at the layout's scale, never under its least)
  const wildSize = (p, im) => {
    // (a size is the long side: a log's length whichever way its art lies)
    if (Number.isFinite(p.size)) return im.height > im.width ? [(p.size * im.width) / im.height, p.size] : [p.size, (p.size * im.height) / im.width];
    const k = Math.max(1, (WILD_LEAST[p.class] ?? 0) / (im.width / ART_PX)) * (p.scale ?? 1);
    return [(im.width / ART_PX) * k, (im.height / ART_PX) * k];
  };
  const placed = [];
  // (a windmill's sails go on its roof's tile: paintOverhead)
  // (with the Movable props setting on, what's carried, driven or led is a tile of its own: movables, painter.mjs)
  const asTiles = !!brush.ctx?.movable;
  for (const p of items("prop").filter((p) => p.class !== "grave" && p.class !== "fountain" && p.class !== "sails" && !(asTiles && MOVABLE_PROPS.has(p.class) && !p.wild))) {
    const bush = p.class === "bush", wildOne = isWild(p) && !bush;
    const im = art(bush ? bushRole(s) : propRole(p.class, s), p.variant);
    if (!im) continue;
    // (a prop sized by the layout or the plan; else at its art's true size)
    let w, h;
    if (wildOne) [w, h] = wildSize(p, im);
    else [w, h] = propSize(p, im, s === "winter" && inHedge.has(p) ? BLEND.winter.hedge.bush : 1);
    if (!meets([p.x, p.y, p.x, p.y], Math.max(w, h) / 2 + 0.5)) continue;
    // (a log lies along its turn, its art upright or across: at a turn of 0 it lies across the map)
    placed.push({ p, im, w, h, wildOne, flat: FLAT_PROPS.has(p.class), turn: (p.rot ?? 0) + ((p.class === "log" || p.class === "minecart") && im.height > im.width ? 90 : 0) });
  }
  // (a soft contact shadow under everything standing on the ground, in one pass)
  const standing = placed.filter((x) => !x.flat && x.p.class !== "tracks" && x.p.class !== "ribbon");
  if (standing.length) soft((k) => { for (const { p, w, h, turn } of standing) { k.beginPath(); k.ellipse(X(p.x), Y(p.y), (w * P.aoSize * pp) / 2, (h * P.aoSize * pp) / 2, (turn * Math.PI) / 180, 0, 2 * Math.PI); k.fill(); } }, "rgb(14,20,32)", { blur: 0.12, alpha: P.ao, box: boxAround(standing.map(({ p, w, h }) => [p.x - w / 2, p.y - h / 2, p.x + w / 2, p.y + h / 2]), 0.3) });
  // (the flat ones first, under the logs, stumps and rocks; then the wild ones; then the rest)
  const order = (x) => (x.flat ? 0 : x.wildOne ? 1 : 2);
  for (const { p, im, w, h, flat, turn } of placed.sort((a, b) => order(a) - order(b))) {
    g.save(); g.translate(X(p.x), Y(p.y)); g.rotate((turn * Math.PI) / 180);
    if (!flat && p.class !== "tracks") { clipNear(w, h); const o = (p.class === "boulder" ? P.boulder : P.offset) * pp; g.shadowColor = `rgba(16,24,40,${P.alpha})`; g.shadowBlur = pp * P.blur; g.shadowOffsetX = SHADOW[0] * o; g.shadowOffsetY = SHADOW[1] * o; }
    g.drawImage(p.charred ? charredOf(im) : im, (-w / 2) * pp, (-h / 2) * pp, w * pp, h * pp);
    g.restore();
  }
  if (s === "winter") {
    // Footprints along a narrow trodden way in the snow, a pair every few squares, turned along it
    const T = BLEND.way.tracks;
    for (const w of ways.filter((w) => !wayPaving(w) && w.width < 1.6)) {
      const pts = resample(w.path, T.step);
      for (let i = 1; i < pts.length - 1; i++) {
        const q = pts[i];
        if (!meets([q[0], q[1], q[0], q[1]], 1) || inBed(q)) continue;
        const im = art("prop.tracks.winter", Math.floor(hash(q[0], q[1], 3) * 8));
        if (!im) break;
        const a = Math.atan2(pts[i + 1][1] - pts[i - 1][1], pts[i + 1][0] - pts[i - 1][0]) + Math.PI / 2, side = (hash(q[0], q[1], 4) - 0.5) * w.width * 0.4;
        g.save(); g.globalAlpha = T.alpha; g.translate(X(q[0] + Math.cos(a) * side), Y(q[1] + Math.sin(a) * side)); g.rotate(a); g.drawImage(im, (-T.size / 2) * pp, (-T.size / 2) * pp, T.size * pp, T.size * pp); g.restore();
      }
    }
    // Frost on the open ground: an overlay now and then on a grid anchored to the map, off ways, water and buildings
    const F = BLEND.winter.frost;
    const fx0 = Math.floor((x0 - 1) / F.cell), fy0 = Math.floor((y0 - 1) / F.cell), fx1 = Math.ceil((wx1 + 1) / F.cell), fy1 = Math.ceil((wy1 + 1) / F.cell);
    for (let cy = fy0; cy <= fy1; cy++) for (let cx = fx0; cx <= fx1; cx++) {
      if (hash(cx, cy, 11) > F.chance) continue;
      const q = [(cx + hash(cx, cy, 12)) * F.cell, (cy + hash(cx, cy, 13)) * F.cell], size = F.size[0] + (F.size[1] - F.size[0]) * hash(cx, cy, 14);
      if (!meets([q[0], q[1], q[0], q[1]], size)) continue;
      if (inBed(q) || ways.some((w) => distanceToPath(q, w.path) < (w.width ?? 1) / 2 + 0.4) || feet.some(({ f }) => pointInPolygon(q, f))) continue;
      const im = art("overlay.frost", Math.floor(hash(cx, cy, 15) * 12));
      if (!im) break;
      g.save(); g.globalAlpha = F.alpha; g.translate(X(q[0]), Y(q[1])); g.rotate(hash(cx, cy, 16) * 2 * Math.PI); g.drawImage(im, (-size / 2) * pp, (-size / 2) * pp, size * pp, size * pp); g.restore();
    }
  }
  const trees = items("tree").filter((t) => meets([t.x, t.y, t.x, t.y], crownOf(t, s) + 1));
  if (trees.length) soft((k) => {
    for (const t of trees) {
      const im = art(treeRole(t, s), t.variant ?? 0), size = crownOf(t, s), d = size * 0.18 * LIGHT.long;
      k.save(); k.translate(X(t.x + SHADOW[0] * d * 1.4), Y(t.y + SHADOW[1] * d * 1.4)); k.rotate((treeTurn(t) * Math.PI) / 180);
      if (im) k.drawImage(im, (-size / 2) * pp, (-size / 2) * pp, size * pp, size * pp);
      else { k.beginPath(); k.arc(0, 0, (size / 2) * 0.8 * pp, 0, 2 * Math.PI); k.fill(); }
      k.restore();
    }
  }, castNow().color, { blur: 0.15 * (LIGHT.sky === "overcast" ? SKY.overcast.blur : 1), alpha: 0.35 * (LIGHT.sky === "overcast" ? SKY.overcast.cast : 1), box: boxAround(trees.map((t) => { const r = crownOf(t, s) / 2 + crownOf(t, s) * 0.26 * LIGHT.long; return [t.x - r, t.y - r, t.x + r, t.y + r]; })) });
}

/**
 * 12. The edge grade: the map darkened unevenly across its outer squares, so the play area is the lightest part
 */
/**
 * 10b. A street map's neighbors' roofs (buildings marked roofed: closed, no way in), painted on the map itself over
 * their walls and floors, as their tiles would lie: they never lift away.
 */
function roofsPass(brush) {
  const { L, X, Y, art, bboxOf, items, meets, pp, s, x0, y0 } = brush;
  const g = brush.g;
  const groups = new Map();
  for (const b of items("building").filter((x) => x.roofed)) { const k = b.group ?? b.id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
  for (const parts of groups.values()) {
    if (!meets(bboxOf(parts.flatMap((b) => footprint(b))), 1)) continue;
    roofArt(g, parts, { X, Y, pp, art, s, L, origin: [x0, y0] });
  }
  // Awnings over shop fronts: cloth out from the wall, darker toward its scalloped hem, striped or plain, a soft shadow
  // under it on the street
  for (const aw of items("awning").filter((x) => meets(bboxOf([x.a, x.b, [x.a[0] + x.out[0] * x.reach, x.a[1] + x.out[1] * x.reach]]), 1))) {
    const { a, b, out: o, reach } = aw, L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const at = (t, d) => [X(a[0] + u[0] * t + o[0] * d), Y(a[1] + u[1] * t + o[1] * d)];
    const scallops = Math.max(3, Math.round(L / 0.35)), sw = L / scallops;
    const outline = (k, d = 0) => {
      k.beginPath(); k.moveTo(...at(0, 0)); k.lineTo(...at(0, reach + d));
      for (let i = 0; i < scallops; i++) { const m = at((i + 0.5) * sw, reach + d + 0.09), e = at((i + 1) * sw, reach + d); k.quadraticCurveTo(m[0], m[1], e[0], e[1]); }
      k.lineTo(...at(L, 0)); k.closePath();
    };
    g.save(); g.filter = `blur(${Math.max(1, pp * 0.08)}px)`; g.fillStyle = "rgba(16,24,40,0.35)"; g.translate(SHADOW[0] * pp * 0.22, SHADOW[1] * pp * 0.22); outline(g, 0.05); g.fill(); g.restore();
    g.save(); outline(g); g.clip(); g.fillStyle = aw.cloth; g.fillRect(X(Math.min(a[0], b[0])) - reach * pp - pp, Y(Math.min(a[1], b[1])) - reach * pp - pp, (Math.abs(b[0] - a[0]) + 2 * reach + 2) * pp, (Math.abs(b[1] - a[1]) + 2 * reach + 2) * pp);
    if (aw.stripe) { g.fillStyle = aw.stripe; g.globalAlpha = 0.85; for (let t = sw * 0.25; t < L; t += sw) { g.beginPath(); g.moveTo(...at(t, -0.1)); g.lineTo(...at(t + sw * 0.5, -0.1)); g.lineTo(...at(t + sw * 0.5, reach + 0.2)); g.lineTo(...at(t, reach + 0.2)); g.closePath(); g.fill(); } g.globalAlpha = 1; }
    // (the cloth falling away from the wall: light along the wall, shade toward the hem, a fold line at the wall)
    const [gx0, gy0] = at(L / 2, 0), [gx1, gy1] = at(L / 2, reach + 0.1), grad = g.createLinearGradient(gx0, gy0, gx1, gy1);
    grad.addColorStop(0, "rgba(255,248,230,0.18)"); grad.addColorStop(0.55, "rgba(0,0,0,0)"); grad.addColorStop(1, "rgba(10,8,6,0.35)");
    g.fillStyle = grad; g.fillRect(Math.min(gx0, gx1) - L * pp, Math.min(gy0, gy1) - L * pp, Math.abs(gx1 - gx0) + 2 * L * pp, Math.abs(gy1 - gy0) + 2 * L * pp);
    g.restore();
    // (a plain cloth's hem trimmed in a band of lighter cloth, and a seam along it, so it reads as cloth, not a board)
    if (!aw.stripe) {
      g.save(); outline(g); g.clip();
      g.beginPath(); g.moveTo(...at(-0.1, reach - 0.14)); g.lineTo(...at(L + 0.1, reach - 0.14)); g.lineTo(...at(L + 0.1, reach + 0.3)); g.lineTo(...at(-0.1, reach + 0.3)); g.closePath();
      g.fillStyle = "rgba(240,226,196,0.45)"; g.fill();
      for (let i = 1; i < scallops; i++) { g.beginPath(); g.moveTo(...at(i * sw, 0.05)); g.lineTo(...at(i * sw, reach - 0.14)); g.strokeStyle = "rgba(20,12,8,0.18)"; g.lineWidth = Math.max(1, pp * 0.015); g.stroke(); }
      g.restore();
    }
    g.save(); outline(g); g.strokeStyle = "rgba(30,20,14,0.6)"; g.lineWidth = Math.max(1, pp * 0.025); g.stroke(); g.restore();
  }
  // Signs hung out beside a front: an iron bracket from the wall and a board hanging from it, edge on from above
  const BOARDS = ["#6b4a2a", "#7a2e24", "#2e4a6a", "#3e5a32", "#8a6a2a", "#5a3a5a", "#6a5a44", "#2a2a2e"];
  for (const sg of items("sign").filter((x) => meets(bboxOf([x.at]), 1.5))) {
    const { at: p, out: o, reach } = sg, end = [p[0] + o[0] * reach, p[1] + o[1] * reach], c = [p[0] + o[0] * reach * 0.62, p[1] + o[1] * reach * 0.62];
    g.save(); g.lineCap = "round";
    g.strokeStyle = "rgba(16,24,40,0.35)"; g.lineWidth = pp * 0.1; g.beginPath(); g.moveTo(X(c[0] - o[0] * 0.2) + SHADOW[0] * pp * 0.18, Y(c[1] - o[1] * 0.2) + SHADOW[1] * pp * 0.18); g.lineTo(X(c[0] + o[0] * 0.2) + SHADOW[0] * pp * 0.18, Y(c[1] + o[1] * 0.2) + SHADOW[1] * pp * 0.18); g.stroke();
    g.strokeStyle = "rgb(36,34,34)"; g.lineWidth = Math.max(1, pp * 0.035); g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); g.lineTo(X(end[0]), Y(end[1])); g.stroke();
    g.strokeStyle = BOARDS[(sg.variant ?? 0) % BOARDS.length]; g.lineWidth = pp * 0.09; g.lineCap = "butt"; g.beginPath(); g.moveTo(X(c[0] - o[0] * 0.2), Y(c[1] - o[1] * 0.2)); g.lineTo(X(c[0] + o[0] * 0.2), Y(c[1] + o[1] * 0.2)); g.stroke();
    g.strokeStyle = "rgba(240,220,170,0.5)"; g.lineWidth = Math.max(1, pp * 0.02); g.beginPath(); g.moveTo(X(c[0] - o[0] * 0.17), Y(c[1] - o[1] * 0.17)); g.lineTo(X(c[0] + o[0] * 0.17), Y(c[1] + o[1] * 0.17)); g.stroke();
    g.restore();
  }
}

/**
 * 11b. Painted light (Patrick, 23 Nov: painted light is always painted, whether or not the scene's lights are): a warm
 * glow on the ground around each fire, hearth, oven, forge and torch and each candle, and after dark (dawn, dusk, night)
 * around each lantern, lamp post and lit window, as wide as part of its Foundry light's dim radius. The ground floor's
 * only: a floor above or below has its own picture.
 */
export const GLOW = { reach: 0.55, fire: 0.5, candle: 0.25, lantern: 0.45, window: 0.3 };
function glowPass(brush, floor = 0) {
  const { L, W, H, X, Y, feet, items, meets, pp, sub } = brush;
  const g = brush.g;
  const dark = ["dawn", "dusk", "night", "dark"].includes(L.time);
  // (no light through a wall: one inside a building lights its room, or its floor; one outside, only the ground)
  const rooms = items("interior").filter((it) => (it.floor ?? 0) === floor).flatMap((it) => it.rooms.map((r) => r.poly));
  // (the buildings' outlines joined, so where two overlap no light comes in through the overlap)
  const outside = feet.length ? union(feet.map(({ f }) => f)) : [];
  // (a plan's own light by its own numbers; on a floor above or below, that floor's lights only)
  const lightOf = (l) => (l.class === "plan" ? { color: "#ffc56b", dim: 20, ...(l.own ?? {}) } : LIGHTS[l.class]);
  // (a light put out, in a ruin or under a flood, glows no more)
  const lights = items("light").filter((l) => !l.cold && (l.floor ?? 0) === floor && Array.isArray(l.at) && lightOf(l) && (!lightOf(l).dark || dark) && !((l.class === "daylight" || l.class === "shaft") && ["night", "dark"].includes(L.time)));
  for (const l of lights) {
    const D = lightOf(l), r = Math.max(0.6, ((D.dim ?? 20) / 5) * GLOW.reach), [x, y] = l.at;
    if (!meets([x, y, x, y], r + 0.5)) continue;
    const k = l.class === "candles" || l.class === "lamp" ? GLOW.candle : l.class === "window" ? GLOW.window : D.dark || l.class === "plan" || /lantern/.test(l.class) ? GLOW.lantern : GLOW.fire;
    const grad = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * pp), c = /^#[0-9a-f]{6}$/i.test(D.color ?? "") ? D.color : "#ffc56b";
    const rgb = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    grad.addColorStop(0, `rgba(${rgb.join(",")},${k})`); grad.addColorStop(0.45, `rgba(${rgb.join(",")},${k * 0.45})`); grad.addColorStop(1, `rgba(${rgb.join(",")},0)`);
    const home = rooms.find((q) => pointInPolygon([x, y], q)) ?? feet.find(({ f }) => pointInPolygon([x, y], f))?.f ?? null;
    g.save(); g.beginPath();
    if (home) sub(g, home);
    else if (floor) { g.restore(); continue; } // (a light on a floor above or below stands in a room)
    else { g.rect(0, 0, W, H); for (const r of outside) sub(g, r); }
    g.clip(home ? "nonzero" : "evenodd");
    g.globalCompositeOperation = "screen"; g.fillStyle = grad; g.fillRect(X(x - r), Y(y - r), 2 * r * pp, 2 * r * pp); g.restore();
  }
}

function gradePass(brush) {
  const { L, X, Y, meets, noiseMask, pp, progress, soft } = brush;
  const [MW, MH] = L.size?.squares ?? [0, 0], GRADE = 2.5;
  if (MW > 4 * GRADE && MH > 4 * GRADE) {
    const frame = (k) => { k.beginPath(); k.rect(X(-3), Y(-3), (MW + 6) * pp, (MH + 6) * pp); k.rect(X(GRADE), Y(GRADE), (MW - 2 * GRADE) * pp, (MH - 2 * GRADE) * pp); k.fill("evenodd"); };
    // (painted once over the whole tile when it reaches any edge, so corners aren't darkened twice)
    const near = [[-3, -3, MW + 3, GRADE + 1.5], [-3, MH - GRADE - 1.5, MW + 3, MH + 3], [-3, -3, GRADE + 1.5, MH + 3], [MW - GRADE - 1.5, -3, MW + 3, MH + 3]].some((box) => meets(box, 1));
    if (near) soft(frame, "rgb(12,18,28)", { blur: 1.1, alpha: 0.24, noise: noiseMask("battle-grade", 3, -0.2, 0.9) });
    // (and out of doors its color falling away toward the edges: a gray laid on in saturation, the same soft frame)
    if (near && outdoors(L)) soft(frame, "rgb(128,128,128)", { blur: 1.1, alpha: SHADE.fade, op: "saturation" });
  }
  skyGrade(brush.g, brush.W, brush.H, L);
  progress(1, "Ground");
}
/**
 * The whole picture graded by its light, out of doors: dawn and dusk warm; an overcast or rainy day grayer and a
 * little dimmer. On the ground's picture and on every overhead tile alike (paintOverhead), so a roof matches the
 * ground around it.
 */
function skyGrade(g, W, H, L) {
  if (!outdoors(L)) return;
  const fill = (color, alpha, op) => { if (alpha <= 0) return; g.save(); g.globalAlpha = alpha; g.globalCompositeOperation = op; g.fillStyle = color; g.fillRect(0, 0, W, H); g.restore(); };
  if (L.time === "dawn" || L.time === "dusk") fill(SKY.warm.color, SKY.warm.alpha, "soft-light");
  const w = SKY[L.weather];
  if (L.weather === "overcast" || L.weather === "rain") { fill("rgb(128,128,128)", w.gray, "saturation"); fill("rgb(120,126,138)", w.dim, "multiply"); }
}

/** The passes, in the order they're painted. */
/**
 * 4b. Fields, farmyards and docks at battle size: a field's soil with its crop in rows (plowed furrows, green shoots,
 * ripe grain, stubble, hay in windrows; pasture and fallow a rougher green), a farmyard's trodden earth, a dock's
 * deck of stone or planks along its line.
 */
function farmsAndDocksPass(brush) {
  const { X, Y, bboxOf, fill, items, meets, poly, pp, s, soft, stroke, tex } = brush;
  const g = brush.g;
  const winter = s === "winter";
  const CROP = { growing: "rgba(86,134,52,0.9)", ripe: "rgba(206,176,92,0.92)", stubble: "rgba(184,160,104,0.85)", hay: "rgba(170,160,88,0.9)", plowed: "rgba(92,70,48,0.75)" };
  for (const fd of items("field").filter((f) => Array.isArray(f.poly) && f.poly.length >= 3 && meets(bboxOf(f.poly), 1))) {
    const green = fd.crop === "pasture" || fd.crop === "fallow";
    fill((k) => { poly(k, fd.poly); k.fill(); }, green ? (winter ? "rgba(226,230,234,0.55)" : "rgba(104,132,64,0.55)") : tex(`surface.dirt.${s}`));
    if (!fd.rows || winter && fd.crop !== "plowed") continue;
    // (rows across the whole field, clipped to it, along its angle)
    const a = ((fd.angle ?? 0) * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]];
    const [x0, y0, x1, y1] = bboxOf(fd.poly), c = [(x0 + x1) / 2, (y0 + y1) / 2], R = Math.hypot(x1 - x0, y1 - y0) / 2 + 1;
    const step = Math.max(0.35, fd.rows * 2.2), width = fd.crop === "hay" ? step * 0.35 : step * 0.45;
    g.save(); g.beginPath(); fd.poly.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.clip();
    g.strokeStyle = CROP[fd.crop] ?? CROP.plowed; g.lineWidth = Math.max(1, width * pp); g.lineCap = "round";
    g.beginPath();
    for (let t = -R; t <= R; t += step) { const p = [c[0] + n[0] * t, c[1] + n[1] * t]; g.moveTo(X(p[0] - u[0] * R), Y(p[1] - u[1] * R)); g.lineTo(X(p[0] + u[0] * R), Y(p[1] + u[1] * R)); }
    g.stroke(); g.restore();
  }
  for (const y of items("surface", "farmyard").filter((i) => Array.isArray(i.poly) && i.poly.length >= 3 && meets(bboxOf(i.poly), 1)))
    fill((k) => { poly(k, y.poly); k.fill(); }, tex(y.surface === "dirt" ? `surface.dirt.${s}` : `surface.trodden.${s}`));
  // (a quay along the water: flagstones from its edge back to the land, a curb along the edge, its shadow on the water,
  // bollards along it; a wharf's the same in planks)
  for (const d of items("dock").filter((i) => Array.isArray(i.edge) && Array.isArray(i.land) && i.edge.length >= 2 && meets(bboxOf(i.edge), (i.width ?? 1) + 1))) {
    const wood = d.material === "wood", band = [...d.edge, ...d.land.slice().reverse()];
    soft((k) => { k.lineWidth = 0.5 * pp; k.beginPath(); d.edge.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); k.stroke(); }, "rgb(8,14,22)", { blur: 0.25, alpha: 0.5 });
    fill((k) => { poly(k, band); k.fill(); }, wood ? tex("floor.wood", 5) : tex("surface.flagstone"));
    fill((k) => stroke(k, d.edge, 0.32, "butt"), wood ? "rgb(92,66,40)" : tex("stone.curb"));
    fill((k) => stroke(k, d.edge, 0.06, "butt"), "rgba(24,22,20,0.8)");
    let run = 0;
    fill((k) => { for (let i = 1; i < d.edge.length; i++) { const a = d.edge[i - 1], b = d.edge[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = (4 - run % 4) % 4; t < L; t += 4) { const p = [a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L], q = [p[0] + (d.land[i][0] - d.edge[i][0]) * 0.12, p[1] + (d.land[i][1] - d.edge[i][1]) * 0.12]; k.beginPath(); k.arc(X(q[0]), Y(q[1]), 0.15 * pp, 0, 2 * Math.PI); k.fill(); } run += L; } }, "rgb(40,38,36)");
  }
  for (const d of items("dock").filter((i) => !Array.isArray(i.edge) && Array.isArray(i.path) && i.path.length >= 2 && meets(bboxOf(i.path), (i.width ?? 1) + 1))) {
    const wood = d.material === "wood", w = d.width ?? 1;
    fill((k) => stroke(k, d.path, w + 0.12, "butt"), "rgba(40,34,28,0.9)");
    fill((k) => stroke(k, d.path, w, "butt"), wood ? "rgb(128,96,62)" : winter ? "rgb(206,208,210)" : "rgb(150,144,134)");
    // (a wooden deck's planks across it, a stone one's joints)
    g.save(); g.strokeStyle = wood ? "rgba(70,50,30,0.6)" : "rgba(90,86,80,0.5)"; g.lineWidth = Math.max(1, pp * 0.03);
    for (let i = 1; i < d.path.length; i++) {
      const a = d.path[i - 1], b = d.path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
      const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1] * (w / 2), u[0] * (w / 2)], gap = wood ? 0.25 : 1;
      g.beginPath();
      for (let t = gap; t < L; t += gap) { const p = [a[0] + u[0] * t, a[1] + u[1] * t]; g.moveTo(X(p[0] - n[0]), Y(p[1] - n[1])); g.lineTo(X(p[0] + n[0]), Y(p[1] + n[1])); }
      g.stroke();
    }
    g.restore();
  }
}

/**
 * An outdoor map's centerpiece hazard (a hazard region with a trap), painted where it lies: quicksand a smooth
 * pale crust with a dark wet rim, loose scree a spill of small stones, webs strands between the trees; a rotten
 * footbridge is the bridge as drawn.
 */
function hazardPass(brush) {
  const { X, Y, fill, hashHere, items, meets, soft, stroke, pp } = brush;
  for (const z of items("zone").filter((z) => z.trap && Array.isArray(z.poly))) {
    const xs = z.poly.map((p) => p[0]), ys = z.poly.map((p) => p[1]), bx = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (!meets(bx, 2)) continue;
    const cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2, rx = (bx[2] - bx[0]) / 2, ry = (bx[3] - bx[1]) / 2;
    const blob = (k, sx, sy) => { k.beginPath(); for (let i = 0; i <= 24; i++) { const a = (i / 24) * 2 * Math.PI, w = 0.85 + 0.15 * hashHere(cx, cy, i % 24); const x = cx + Math.cos(a) * sx * w, y = cy + Math.sin(a) * sy * w; i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)); } k.closePath(); k.fill(); };
    if (z.trap === "quicksand") {
      soft((k) => blob(k, rx, ry), "rgb(84,70,48)", { blur: 0.35, alpha: 0.75, box: [bx[0] - 1, bx[1] - 1, bx[2] + 1, bx[3] + 1] });
      soft((k) => blob(k, rx * 0.78, ry * 0.78), "rgb(176,152,112)", { blur: 0.3, alpha: 0.85, box: [bx[0] - 1, bx[1] - 1, bx[2] + 1, bx[3] + 1] });
      fill((k) => { for (let i = 0; i < 5; i++) { const x = cx + (hashHere(cx, i, 1) - 0.5) * rx, y = cy + (hashHere(cy, i, 2) - 0.5) * ry; k.beginPath(); k.arc(X(x), Y(y), 0.08 * pp, 0, 2 * Math.PI); k.fill(); } }, "rgba(70,58,40,0.55)");
    } else if (z.trap === "scree") {
      fill((k) => { for (let i = 0; i < 70; i++) { const x = bx[0] + hashHere(cx, i, 3) * (bx[2] - bx[0]), y = bx[1] + hashHere(cy, i, 4) * (bx[3] - bx[1]), r = 0.05 + hashHere(x, y, 5) * 0.09; k.beginPath(); k.arc(X(x), Y(y), r * pp, 0, 2 * Math.PI); k.fill(); } }, "rgba(132,126,118,0.85)");
      fill((k) => { for (let i = 0; i < 40; i++) { const x = bx[0] + hashHere(cy, i, 6) * (bx[2] - bx[0]), y = bx[1] + hashHere(cx, i, 7) * (bx[3] - bx[1]); k.beginPath(); k.arc(X(x), Y(y), 0.05 * pp, 0, 2 * Math.PI); k.fill(); } }, "rgba(70,66,62,0.7)");
    } else if (z.trap === "web") {
      fill((k) => {
        for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; stroke(k, [[cx, cy], [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]], 0.025); }
        for (let ring = 1; ring <= 4; ring++) { const f = ring / 4.4, pts = []; for (let i = 0; i <= 9; i++) { const a = (i / 9) * Math.PI * 2; pts.push([cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f]); } stroke(k, pts, 0.02); }
      }, "rgba(236,236,230,0.7)");
    }
  }
}

/**
 * A battle map's ways down, over the cliffs they're cut into: a cave's mouth as a dark notch in the cliff's
 * face, its rim of rock lit on the sun's side, rubble at its foot and trodden earth in front; a mine's adit a square-cut
 * notch framed in timber, its rails running out of it; with no cliff, the opening cut into a knoll of rock; a stair
 * down as steps darkening into the ground inside a broken curb, open at the top. In the way's own frame: u along the
 * way it faces (0 the cliff's edge, depth its foot), v across it.
 */
function entrancePass(brush) {
  const { X, Y, fill, soft, tex, poly, items, meets, hashHere, pp, s } = brush;
  for (const e of items("entrance")) {
    const a = ((e.rot ?? 0) * Math.PI) / 180, d = [-Math.sin(a), Math.cos(a)], n = [-d[1], d[0]];
    const L = (u, v) => [e.at[0] + d[0] * u + n[0] * v, e.at[1] + d[1] * u + n[1] * v];
    const w = e.width ?? 2, D = e.depth ?? 0;
    const box = [e.at[0] - w - 4, e.at[1] - w - 4, e.at[0] + w + 4, e.at[1] + w + 4];
    if (!meets(box, 1)) continue;
    const curve = (pts) => pts.map(([u, v]) => L(u, v));
    if (e.class === "stair") {
      const half = w / 2, len = (e.length ?? 3) / 2, steps = 6;
      // (the curb: broken stone on three sides, open at the top of the steps)
      const curb = 0.28;
      for (const side of [[[-len - curb, -half - curb], [len, -half - curb], [len, -half], [-len, -half]], [[-len - curb, half], [len, half], [len, half + curb], [-len - curb, half + curb]], [[-len - curb, -half - curb], [-len, -half - curb], [-len, half + curb], [-len - curb, half + curb]]]) {
        fill((k) => { poly(k, curve(side)); k.fill(); }, tex(`stone.rough.${s}`, 2));
        fill((k) => { poly(k, curve(side)); k.fill(); }, "rgb(120,112,102)", 0.35);
      }
      // (gaps knocked out of it)
      for (let i = 0; i < 3; i++) { const u = -len + hashHere(e.at[0], e.at[1], i) * 2 * len, sd = i % 2 ? 1 : -1; fill((k) => { poly(k, curve([[u - 0.25, sd * half], [u + 0.25, sd * half], [u + 0.25, sd * (half + curb)], [u - 0.25, sd * (half + curb)]])); k.fill(); }, "rgb(96,90,80)", 0.8); }
      // (the steps, each lower and darker toward the bottom, its nosing lit)
      for (let k0 = 0; k0 < steps; k0++) {
        const u1 = len - (k0 * 2 * len) / steps, u0 = len - ((k0 + 1) * 2 * len) / steps, shade = 0.12 + (k0 / (steps - 1)) * 0.72;
        const step = curve([[u0, -half], [u1, -half], [u1, half], [u0, half]]);
        // (each tread plain dressed stone, a little worn, darker the lower it lies; the riser's shadow at its back, its
        // nosing lit)
        fill((k) => { poly(k, step); k.fill(); }, "rgb(152,146,136)");
        fill((k) => { poly(k, step); k.fill(); }, tex("floor.stone", 6), 0.25);
        fill((k) => { poly(k, step); k.fill(); }, "rgb(14,12,10)", shade);
        fill((k) => { poly(k, curve([[u0, -half], [u0 + 0.12, -half], [u0 + 0.12, half], [u0, half]])); k.fill(); }, "rgba(10,9,8,0.5)");
        fill((k) => { k.lineWidth = 0.04 * pp; const q = curve([[u1 - 0.02, -half], [u1 - 0.02, half]]); k.beginPath(); k.moveTo(X(q[0][0]), Y(q[0][1])); k.lineTo(X(q[1][0]), Y(q[1][1])); k.stroke(); }, `rgba(230,224,210,${(0.5 * (1 - k0 / steps)).toFixed(2)})`);
      }
      // (the side walls' shadow down the steps, from the sun)
      soft((k) => { poly(k, curve([[-len, -half], [len, -half], [len, -half + 0.35], [-len, -half + 0.35]])); k.fill(); }, "rgb(8,8,12)", { blur: 0.15, alpha: 0.35, box });
      continue;
    }
    // A cave's mouth or an adit: the rock it's cut into (a knoll where no cliff is by it)
    // (cut into the face from its foot to just short of the edge, or into the knoll's front)
    const back = e.knoll ? -1.0 : Math.min(0.12, (e.depth ?? 0) * 0.2);
    if (e.knoll) {
      const rx = w / 2 + 1.1, ry = 1.25, c = L(-0.45, 0);
      const knoll = Array.from({ length: 28 }, (_, i) => { const t = (i / 28) * 2 * Math.PI, j = 0.86 + 0.14 * hashHere(e.at[0], e.at[1], i); return [c[0] + (n[0] * Math.cos(t) * rx + d[0] * Math.sin(t) * ry) * j, c[1] + (n[1] * Math.cos(t) * rx + d[1] * Math.sin(t) * ry) * j]; });
      soft((k) => { poly(k, knoll.map(([x, y]) => [x + SHADOW[0] * 0.6, y + SHADOW[1] * 0.6])); k.fill(); }, "rgb(10,12,18)", { blur: 0.35, alpha: 0.4, box });
      fill((k) => { poly(k, knoll); k.fill(); }, tex(`stone.rough.${s}`, 3));
      soft((k) => { poly(k, knoll.map(([x, y]) => [c[0] + (x - c[0]) * 0.7 - SHADOW[0] * 0.3, c[1] + (y - c[1]) * 0.7 - SHADOW[1] * 0.3])); k.fill(); }, "rgb(255,248,230)", { blur: 0.5, alpha: 0.18, box });
    }
    const foot = e.knoll ? 0.15 : D;
    if (e.class === "adit") {
      // (square-cut, framed in timber; its rails running out over the trodden ground)
      const hole = curve([[back, -w / 2], [foot, -w / 2], [foot, w / 2], [back, w / 2]]);
      fill((k) => { poly(k, hole); k.fill(); }, "rgb(12,10,9)");
      // (the daylight a little way in, and a set of timbers holding the roof)
      soft((k) => { poly(k, curve([[Math.max(back, foot - 0.7), -w / 2], [foot, -w / 2], [foot, w / 2], [Math.max(back, foot - 0.7), w / 2]])); k.fill(); }, "rgb(70,58,46)", { blur: 0.25, alpha: 0.55, box });
      const inner = Math.max(back + 0.1, foot - 0.75);
      fill((k) => { poly(k, curve([[inner - 0.1, -w / 2], [inner + 0.06, -w / 2], [inner + 0.06, w / 2], [inner - 0.1, w / 2]])); k.fill(); }, "rgba(70,50,32,0.8)");
      soft((k) => { poly(k, curve([[foot, -w / 2 - 0.2], [foot + 1.9, -w / 2 - 0.5], [foot + 1.9, w / 2 + 0.5], [foot, w / 2 + 0.2]])); k.fill(); }, s === "winter" ? "rgb(150,140,130)" : "rgb(120,100,76)", { blur: 0.4, alpha: 0.5, box });
      for (let t = foot + 0.15; t < foot + 1.7; t += 0.45) fill((k) => { poly(k, curve([[t, -0.55], [t + 0.16, -0.55], [t + 0.16, 0.55], [t, 0.55]])); k.fill(); }, "rgb(86,62,40)");
      for (const v of [-0.32, 0.32]) fill((k) => { k.lineWidth = 0.06 * pp; const q = curve([[foot - 0.6, v], [foot + 1.75, v]]); k.beginPath(); k.moveTo(X(q[0][0]), Y(q[0][1])); k.lineTo(X(q[1][0]), Y(q[1][1])); k.stroke(); }, "rgb(110,110,116)");
      const timber = (pts) => { fill((k) => { poly(k, curve(pts)); k.fill(); }, "rgb(104,74,46)"); fill((k) => { k.lineWidth = 0.025 * pp; poly(k, curve(pts)); k.stroke(); }, "rgb(52,36,22)"); };
      timber([[foot - 0.28, -w / 2 - 0.22], [foot, -w / 2 - 0.22], [foot, w / 2 + 0.22], [foot - 0.28, w / 2 + 0.22]]);
      for (const sd of [-1, 1]) timber([[foot - 0.5, sd * (w / 2) - 0.14], [foot, sd * (w / 2) - 0.14], [foot, sd * (w / 2) + 0.14], [foot - 0.5, sd * (w / 2) + 0.14]]);
      continue;
    }
    // (a cave's mouth: a rounded notch, darkest at its back, its rim lit on the sun's side, rubble at its foot)
    const arch = [];
    for (let i = 0; i <= 20; i++) { const t = Math.PI * (i / 20), j = 0.9 + 0.1 * hashHere(e.at[0], e.at[1], i + 40); arch.push([foot - (foot - back) * Math.sin(t) * j, -Math.cos(t) * (w / 2) * j]); }
    const mouth = curve(arch);
    soft((k) => { poly(k, curve([[foot, -w / 2 - 0.3], [foot + 1.8, -w / 2 - 0.6], [foot + 1.8, w / 2 + 0.6], [foot, w / 2 + 0.3]])); k.fill(); }, s === "winter" ? "rgb(150,140,130)" : "rgb(112,96,74)", { blur: 0.45, alpha: 0.45, box });
    fill((k) => { poly(k, mouth); k.fill(); }, "rgb(16,14,13)");
    soft((k) => { poly(k, curve(arch.map(([u, v]) => [foot - (foot - u) * 0.55, v * 0.62]))); k.fill(); }, "rgb(2,2,3)", { blur: 0.3, alpha: 0.85, box });
    // (its rim: lit on the side toward the sun, dark on the other)
    const line = (pts) => (k) => { k.beginPath(); pts.forEach(([x, y], i) => (i ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); k.stroke(); };
    const lit = (q) => (q[0] - e.at[0]) * -SHADOW[0] + (q[1] - e.at[1]) * -SHADOW[1] > 0;
    for (let i = 1; i < mouth.length; i++) fill((k) => { k.lineWidth = 0.08 * pp; line([mouth[i - 1], mouth[i]])(k); }, lit(mouth[i]) ? "rgba(214,204,186,0.6)" : "rgba(34,30,26,0.75)");
    for (let i = 0; i < 9; i++) {
      const u = foot + 0.15 + hashHere(e.at[0], i, 61) * 0.8, v = (hashHere(e.at[1], i, 62) - 0.5) * (w + 0.6), r = 0.05 + hashHere(u, v, 63) * 0.08, q = L(u, v);
      fill((k) => { k.beginPath(); k.arc(X(q[0] + SHADOW[0] * r * 0.6), Y(q[1] + SHADOW[1] * r * 0.6), r * pp, 0, 2 * Math.PI); k.fill(); }, "rgba(20,18,16,0.45)");
      fill((k) => { k.beginPath(); k.arc(X(q[0]), Y(q[1]), r * pp, 0, 2 * Math.PI); k.fill(); k.lineWidth = 0.015 * pp; k.stroke(); }, "rgb(104,98,90)");
    }
  }
}

const PASSES = [groundPass, undergroundPass, reliefPass, wornPass, waterPass, farmsAndDocksPass, waysPass, fordsPass, hillsPass, dropsPass, entrancePass, hazardPass, ditchesPass, squaresPass, gardensPass, yardsPass, fountainsPass, wetPass, arenaPass, buildingsPass, shipPass, ruinPass, propsPass, perchPass, glowPass, roofsPass, gradePass];

/**
 * An arena on the ground: its paved square, the vaults under its stands in solid masonry, the sand inside the podium
 * (raked, the stands' shadow on it, the lift's trapdoor), its gate passages and stair halls in stone, their walls.
 */
function arenaPass(brush) {
  const { art, bboxOf, boxAround, fill, items, poly, soft, sub, tex, X, Y, pp, arenaWalls, noiseMask, s } = brush;
  for (const it of items("interior").filter((x) => x.arena?.level === 0)) {
    const A = it.arena, box = boxAround([bboxOf(A.outer)], 4);
    const grow = (ring, d) => ring.map(([x, y]) => { const v = [x - A.c[0], y - A.c[1]], l = Math.hypot(...v) || 1; return [x + (v[0] / l) * d, y + (v[1] / l) * d]; });
    const square = grow(A.outer, 3);
    // (the square around it, paved, its edge softened into the ground)
    soft((k) => { poly(k, square); k.fill(); }, "rgb(150,140,124)", { blur: 0.4, alpha: 0.5, box });
    fill((k) => { poly(k, grow(A.outer, 2.6)); k.fill(); }, tex("surface.flagstone", 1));
    // (the stands seen from above: stone rows rising outward from the podium, each row's front shaded and its tread lit,
    // a little weathered; the vaults are under them)
    fill((k) => { poly(k, A.outer); k.fill(); }, tex("floor.stone", 2));
    fill((k) => { poly(k, A.outer); k.fill(); }, s === "winter" ? "rgb(196,192,186)" : "rgb(170,154,126)", 0.45);
    soft((k) => { poly(k, A.outer); k.fill(); }, "rgb(60,52,44)", { alpha: 0.18, box, noise: () => noiseMask("vault-stone", 0.8, 0.5, 0.4) });
    {
      const n = Math.max(2, Math.floor((A.B - A.b) / ARENA.step)), ring = (f) => A.podium.map((p, i) => [p[0] + (A.outer[i][0] - p[0]) * f, p[1] + (A.outer[i][1] - p[1]) * f]);
      for (let k2 = 1; k2 < n; k2++) {
        const rr = ring(k2 / n);
        fill((k) => { k.lineWidth = 0.09 * pp; poly(k, rr); k.stroke(); }, "rgba(52,42,32,0.6)");
        fill((k) => { k.lineWidth = 0.05 * pp; poly(k, rr.map(([x, y]) => [x - SHADOW[0] * 0.07, y - SHADOW[1] * 0.07])); k.stroke(); }, "rgba(236,222,192,0.45)");
      }
    }
    // (the sand: raked, a shade warmer toward the middle; the stands' shadow along it)
    const sand = it.rooms.find((r) => r.kind === "sand").poly;
    // (sand's own art where there is some, warmed only a little; else trodden earth washed to sand)
    const sandArt = !!art("surface.sand");
    fill((k) => { poly(k, sand); k.fill(); }, sandArt ? tex("surface.sand") : tex(`surface.trodden.${s}`, 7));
    fill((k) => { poly(k, sand); k.fill(); }, s === "winter" ? "rgb(222,220,214)" : "rgb(214,188,136)", sandArt ? (s === "winter" ? 0.62 : 0.15) : 0.62);
    soft((k) => { poly(k, sand); k.fill(); }, "rgb(176,144,96)", { alpha: 0.3, box, noise: () => noiseMask("sand-rake", 0.5, 0.5, 0.4) });
    soft((k) => { poly(k, sand); k.fill(); }, "rgb(236,214,170)", { alpha: 0.25, box, noise: () => noiseMask("sand-light", 0.25, 0.55, 0.3) });
    const g = brush.g;
    g.save(); poly(g, sand); g.clip();
    fill((k) => { k.lineWidth = 0.03 * pp; for (let f = 0.25; f < 1; f += 0.12) { poly(k, sand.map(([x, y]) => [A.c[0] + (x - A.c[0]) * f, A.c[1] + (y - A.c[1]) * f])); k.stroke(); } }, "rgba(120,96,60,0.25)");
    soft((k) => { k.beginPath(); sub(k, sand.map(([x, y]) => [x + SHADOW[0] * 1.6, y + SHADOW[1] * 1.6])); sub(k, grow(sand, 6)); k.fill("evenodd"); }, "rgb(10,12,18)", { blur: 0.6, alpha: 0.35, box });
    g.restore();
    // (the passages and halls in stone)
    for (const r of it.rooms.filter((x) => x.kind !== "sand")) { fill((k) => { poly(k, r.poly); k.fill(); }, tex("floor.stone", 2)); fill((k) => { poly(k, r.poly); k.fill(); }, "rgb(30,26,22)", 0.25); }
    // (the lift's trapdoor in the sand)
    for (const st of items("stairs").filter((x) => x.arena && x.lift && x.from === it.from)) { fill((k) => { poly(k, st.box); k.fill(); }, tex("floor.wood", 6)); fill((k) => { k.lineWidth = 0.08 * pp; poly(k, st.box); k.stroke(); }, "rgb(60,40,24)"); }
    arenaWalls(it, 0.4);
    if (s === "winter") soft((k) => { poly(k, square); k.fill(); }, "rgb(240,244,248)", { alpha: 0.35, box, noise: () => noiseMask("square-snow", 0.6, 0.5, 0.35) });
  }
}

/**
 * A tree village and a cliff's dwellings on the ground: the dappled shade of the platforms, bridges and crowns above,
 * each great tree's trunk and roots, and the feet of the ladders up to the platforms and the lowest ledge.
 */
function perchPass(brush) {
  const { bboxOf, boxAround, items, meets, poly, shipLadders, soft, greatTrunk, X, Y, pp } = brush;
  const trees = items("greattree");
  if (!trees.length && !items("stairs").some((x) => x.ledge)) return;
  const above = items("interior").filter((x) => x.grove && x.floor === 1);
  for (const t of trees.filter((x) => meets([x.x - x.crown, x.y - x.crown, x.x + x.crown, x.y + x.crown], 1))) {
    const box = [t.x - t.crown - 1, t.y - t.crown - 1, t.x + t.crown + 1, t.y + t.crown + 1];
    soft((k) => { k.beginPath(); k.arc(X(t.x + SHADOW[0] * 2), Y(t.y + SHADOW[1] * 2), t.crown * pp, 0, 2 * Math.PI); k.fill(); }, "rgb(10,16,14)", { blur: 0.9, alpha: 0.22, box });
  }
  for (const it of above.filter((x) => meets(bboxOf(x.rooms[0].poly), 2))) soft((k) => { poly(k, it.rooms[0].poly.map(([x, y]) => [x + SHADOW[0] * 1.5, y + SHADOW[1] * 1.5])); k.fill(); }, "rgb(10,16,14)", { blur: 0.5, alpha: 0.3, box: boxAround([bboxOf(it.rooms[0].poly)], 2.5) });
  for (const t of trees.filter((x) => meets([x.x, x.y, x.x, x.y], 4))) greatTrunk(t, true);
  shipLadders(0, (x) => x.grove || x.ledge);
}

/**
 * 13b. A ship on its deck: its wake and bow wave on the water at sea, its gangplank to the quay docked, a galley's
 * oars and ram, a bowsprit; then its hull's sides and rails, its raised gangway, its masts and ladders. Under the
 * castles' tops, which are levels above.
 */
function shipPass(brush) {
  const { X, Y, bboxOf, fill, items, line, meets, poly, pp, shipHull, shipLadders, shipMasts, soft, stroke, sub, tex, towerWalls } = brush;
  const g = brush.g;
  for (const b of items("building").filter((x) => x.shipKind && Array.isArray(x.poly) && meets(bboxOf(x.poly), 6))) {
    const sh = items("shell").find((x) => x.group === (b.group ?? b.id)), it = items("interior").find((x) => x.group === (b.group ?? b.id) && !x.floor);
    if (!sh) continue;
    const a = ((b.rot ?? 0) * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]];
    const xs = b.poly.map((p) => (p[0] - b.cx) * u[0] + (p[1] - b.cy) * u[1]), bowX = Math.max(...xs), sternX = Math.min(...xs);
    const at = (x, y) => [b.cx + u[0] * x + v[0] * y, b.cy + u[1] * x + v[1] * y];
    const beam = Math.max(...b.poly.map((p) => Math.abs((p[0] - b.cx) * v[0] + (p[1] - b.cy) * v[1])));
    // (outside the hull only)
    const outside = (paint) => { g.save(); g.beginPath(); g.rect(-1e5, -1e5, 2e5, 2e5); b.poly.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.clip("evenodd"); paint(); g.restore(); };
    outside(() => {
      if (!b.gangway) {
        // (at sea: foam off the bow and a wake streaming from the stern)
        soft((k) => { k.lineWidth = 0.35 * pp; for (const s2 of [-1, 1]) { const p0 = at(bowX - 0.3, 0), p1 = at(bowX - 4, s2 * (beam + 1.6)), p2 = at(sternX - 1, s2 * (beam + 2.6)); k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.quadraticCurveTo(X(p1[0]), Y(p1[1]), X(p2[0]), Y(p2[1])); k.stroke(); } }, "rgb(236,244,246)", { blur: 0.3, alpha: 0.45 });
        soft((k) => { const p0 = at(sternX + 0.5, 0), p1 = at(sternX - 6, 0); k.lineWidth = beam * 1.4 * pp; k.beginPath(); k.moveTo(X(p0[0]), Y(p0[1])); k.lineTo(X(p1[0]), Y(p1[1])); k.stroke(); }, "rgb(220,236,240)", { blur: 0.8, alpha: 0.28 });
      }
      // (its shadow on the water, a soft dark rim)
      soft((k) => { k.lineWidth = 0.45 * pp; poly(k, b.poly); k.stroke(); }, "rgb(6,14,22)", { blur: 0.3, alpha: 0.45 });
      // (a galley's oars out over the water, a little aft; its bronze ram at the bow)
      for (const o of b.oars ?? []) {
        const p0 = [o.at[0] + v[0] * o.side * 0.6, o.at[1] + v[1] * o.side * 0.6], d = [v[0] * o.side * 0.97 - u[0] * 0.24, v[1] * o.side * 0.97 - u[1] * 0.24];
        const p1 = [p0[0] + d[0] * 3.4, p0[1] + d[1] * 3.4];
        fill((k) => stroke(k, [p0, p1], 0.09, "round"), "rgb(120,90,56)");
        fill((k) => stroke(k, [[p1[0] - d[0] * 0.8, p1[1] - d[1] * 0.8], p1], 0.26, "round"), "rgb(132,100,62)");
      }
      if (b.shipKind === "galley") fill((k) => { poly(k, [at(bowX - 0.3, -0.35), at(bowX + 1.6, 0), at(bowX - 0.3, 0.35)]); k.fill(); }, "rgb(150,112,52)");
      else fill((k) => stroke(k, [at(bowX - 1, 0), at(bowX + 3, 0)], 0.22, "round"), "rgb(110,80,48)");
      // (docked: the gangplank across to the quay, cleats across it, its shadow)
      if (b.gangplank) {
        soft((k) => { poly(k, b.gangplank.map(([x, y]) => [x + 0.12, y + 0.12])); k.fill(); }, "rgb(6,14,22)", { blur: 0.15, alpha: 0.5 });
        fill((k) => { poly(k, b.gangplank); k.fill(); }, tex("floor.wood", 3, ((b.rot ?? 0) + 90)));
        fill((k) => { k.lineWidth = 0.05 * pp; poly(k, b.gangplank); k.stroke(); }, "rgba(30,20,12,0.9)");
      }
    });
    // (its sides, from the hull's edge in to the deck)
    shipHull(sh.foot, sh.floor, false);
    // (a galley's raised gangway down its middle between the benches)
    if (b.shipKind === "galley") {
      const g0 = at(sternX + (b.shipFloors?.xa ?? 0) - sternX + 0.3, 0), g1 = at(bowX - 3.2, 0);
      soft((k) => stroke(k, [g0, g1], 1.7, "butt"), "rgb(10,12,18)", { blur: 0.18, alpha: 0.55 });
      fill((k) => stroke(k, [g0, g1], 1.2, "butt"), tex("floor.wood", 11, (b.rot ?? 0) + 90));
      fill((k) => stroke(k, [g0, g1], 1.2, "butt"), "rgb(255,236,200)", 0.12);
      fill((k) => { k.lineWidth = 0.09 * pp; for (const s2 of [-0.6, 0.6]) { const p = [g0[0] + v[0] * s2, g0[1] + v[1] * s2], q = [g1[0] + v[0] * s2, g1[1] + v[1] * s2]; k.beginPath(); k.moveTo(X(p[0]), Y(p[1])); k.lineTo(X(q[0]), Y(q[1])); k.stroke(); } }, "rgba(30,20,12,0.85)");
    }
    // (the cabins' bulkheads under the castles, with their doors' gaps; the stern's windows)
    if (it) {
      fill((k) => { for (const w of it.walls.filter((x) => x.type === "wall")) line(k, [w.a, w.b], 0.2); }, "rgb(80,56,34)");
      for (const w of sh.walls.filter((x) => x.type === "window")) fill((k) => stroke(k, [w.a, w.b], 0.18, "butt"), "rgba(200,220,226,0.9)");
      shipMasts(it, 0);
    }
    towerWalls({ walls: sh.walls.filter((w) => w.type === "rail"), material: "ship" });
    void sub; void line;
  }
  shipLadders(0);
}

/**
 * 10a. Rain's wet ground and puddles, and a flood's water, over the ground and its ways, under the buildings
 * and what stands on the ground.
 */
function wetPass(brush) {
  const { H, L, W, X, Y, bboxOf, boxAround, hashHere, items, meets, noiseMask, pp, s, soft, sub, tex, wx1, wy1, x0, y0 } = brush;
  if (L.weather === "rain" && s !== "winter" && outdoors(L)) {
    soft((k) => k.fillRect(0, 0, W, H), "rgb(176,182,194)", { alpha: SKY.rain.wet, op: "multiply" });
    // (puddles on bare and trodden ground and on paving, on a lattice anchored to the map)
    const P = BLEND.puddle;
    const ways = items("way").filter((w) => !w.faint && Array.isArray(w.path) && w.path.length >= 2);
    const bare = L.items.filter((i) => i.kind === "surface" && Array.isArray(i.poly) && i.poly.length >= 3 && (i.class === "backyard" || i.class === "yard" || i.class === "square" || i.class === "plaza" || i.class === "market" || isQuarter(i)) && i.surface !== "grass");
    const worn = items("worn").filter((w) => Array.isArray(w.path) && w.path.length >= 2);
    const low = (brush.levels ?? []).filter((Lv) => Lv.elevation < 0 && !Lv.bed);
    const feetHere = brush.feet;
    const chanceAt = (p) => {
      if (feetHere.some(({ f, bb }) => p[0] > bb[0] - 0.5 && p[0] < bb[2] + 0.5 && p[1] > bb[1] - 0.5 && p[1] < bb[3] + 0.5 && (pointInPolygon(p, f) || distanceToPath(p, [...f, f[0]]) < 0.5))) return 0;
      if (ways.some((w) => distanceToPath(p, w.path) < (w.width ?? 1) / 2 - 0.2)) return P.way;
      if (worn.some((w) => distanceToPath(p, w.path) < (w.width ?? 0.9) / 2) || bare.some((b) => pointInPolygon(p, b.poly)) || low.some((Lv) => Lv.rings.some((r) => r.length >= 3 && pointInPolygon(p, r)))) return P.bare;
      return 0;
    };
    const pools = [], c = P.cell, m = P.size[1] * 2;
    for (let cy = Math.floor((y0 - m) / c); cy * c < wy1 + m; cy++) for (let cx = Math.floor((x0 - m) / c); cx * c < wx1 + m; cx++) {
      const at = [(cx + hashHere(cx, cy, 601)) * c, (cy + hashHere(cx, cy, 602)) * c];
      if (!meets([at[0], at[1], at[0], at[1]], m) || hashHere(cx, cy, 603) >= chanceAt(at)) continue;
      const r = P.size[0] + hashHere(cx, cy, 604) * (P.size[1] - P.size[0]), a = hashHere(cx, cy, 605) * Math.PI;
      pools.push({ at, r, a, n: 3 + Math.floor(hashHere(cx, cy, 606) * 2), k: [cx, cy] });
    }
    if (pools.length) {
      // (each pool a few overlapping ellipses of different sizes, so its edge is irregular; the sky's reflection a
      // smaller, offset pale shape inside it)
      const shape = (shrink) => (k) => { for (const { at, r, a, n, k: [cx, cy] } of pools) for (let i = 0; i < n; i++) { const o = (hashHere(cx, cy, 610 + i) - 0.5) * r * 1.4, q = (hashHere(cx, cy, 620 + i) - 0.5) * r * 0.6, rr = r * (0.55 + hashHere(cx, cy, 630 + i) * 0.45) * (1 - shrink); k.beginPath(); k.ellipse(X(at[0] + Math.cos(a) * o - Math.sin(a) * q - SHADOW[0] * shrink * r * 0.4), Y(at[1] + Math.sin(a) * o + Math.cos(a) * q - SHADOW[1] * shrink * r * 0.4), rr * pp, rr * 0.6 * pp, a + i * 0.5, 0, 2 * Math.PI); k.fill(); } };
      const box = boxAround(pools.map(({ at, r }) => [at[0] - r * 2, at[1] - r * 2, at[0] + r * 2, at[1] + r * 2]));
      soft(shape(0), "rgb(78,70,62)", { blur: 0.06, alpha: P.dark, op: "multiply", box });
      soft(shape(0.45), "rgb(160,176,196)", { blur: 0.1, alpha: P.sky, box });
    }
  }
  // (a flood: water over the ground outside the buildings, the ground showing through where it's shallow, a wet line
  // along its edge)
  for (const f of items("flood").filter((f) => Array.isArray(f.paint ?? f.rings) && (f.paint ?? f.rings).length)) {
    const F = BLEND.flood, deep = (f.depth ?? 0) >= 5, rings = f.paint ?? f.rings, box = boxAround(rings.map(bboxOf), 0.5);
    if (!meets(box, 1)) continue;
    const water = (k) => { k.beginPath(); for (const r of rings) sub(k, r); k.fill("evenodd"); };
    soft((k) => { k.lineJoin = "round"; k.lineWidth = 0.3 * pp; for (const r of rings) { k.beginPath(); sub(k, r); k.stroke(); } }, "rgb(40,34,26)", { blur: 0.12, alpha: F.edge, box });
    soft(water, tex("water.pond"), { blur: 0.08, alpha: deep ? F.deep : F.shallow, box, rag: { key: "battle-rag-flood", scale: 0.8 } });
    if (deep) soft(water, BLEND.water.deep.color, { blur: 0.6, alpha: F.deepTint, noise: () => noiseMask("battle-flood-deep", 6, -0.3, 0.5), box });
  }
}

/**
 * 11a. A ruin's or a burned building's floor, dusty and strewn; a fire's scorch over the ground around it and
 * over its walls; after the buildings, before what stands on the ground.
 */
function ruinPass(brush) {
  const { L, bboxOf, boxAround, feet, items, meets, noiseMask, poly, pp, s, soft, sub, tex } = brush;
  // (a tower's open roof is a floor high above: its ground floor has floors over it, no ruin's dust)
  const D = BLEND.dust, open = feet.filter(({ b, bb }) => b.roofless && !b.towerUse && !b.shipKind && meets(bb, 1));
  if (open.length) {
    // (inside its walls: in from the footprint by half the wall's thickness, at least the inset)
    const shellOf = (b) => items("shell").find((sh) => sh.group === (b.group ?? b.id));
    const inner = open.flatMap(({ b, f }) => offset([f], -Math.max(D.inset, (shellOf(b)?.thickness ?? 0) / 2 + 0.03)));
    soft((k) => { k.beginPath(); for (const r of inner) sub(k, r); k.fill("nonzero"); }, tex(`surface.dirt.${s}`), { blur: 0.2, alpha: D.alpha, noise: () => noiseMask("battle-dust", 1.6, -0.2, 0.4), box: boxAround(open.map((x) => x.bb), 0.3) });
    // (in winter, snow fallen in on the open floor, drifted against its walls)
    if (s === "winter") soft((k) => { k.beginPath(); for (const r of inner) sub(k, r); k.fill("nonzero"); }, "rgb(236,240,245)", { blur: 0.25, alpha: D.snow, noise: () => noiseMask("battle-ruin-snow", 1.2, -0.15, 0.4), box: boxAround(open.map((x) => x.bb), 0.3) });
  }
  const S = BLEND.scorch;
  for (const sc of items("scorch").filter((x) => Array.isArray(x.rings) && x.rings.length)) {
    const bb = boxAround(sc.rings.map(bboxOf), (sc.reach ?? 1) + 1);
    if (!meets(bb, 1)) continue;
    // (soot over the ground around it in ragged patches, its floor charred black, ash in drifts across it)
    soft((k) => { k.lineJoin = "round"; k.lineWidth = 2 * (sc.reach ?? 1) * pp; for (const r of sc.rings) { k.beginPath(); sub(k, r); k.stroke(); } }, "rgb(30,22,16)", { blur: S.blur, alpha: S.alpha, op: "multiply", noise: () => noiseMask(`battle-scorch-${sc.id}`, 1.4, -0.3, 0.5), box: bb });
    soft((k) => { k.beginPath(); for (const r of sc.rings) sub(k, r); k.fill("nonzero"); }, "rgb(34,26,20)", { blur: 0.15, alpha: S.floor, op: "multiply", box: bb });
    soft((k) => { k.beginPath(); for (const r of sc.rings) sub(k, r); k.fill("nonzero"); }, "rgb(140,134,126)", { blur: 0.3, alpha: S.ash, noise: () => noiseMask(`battle-ash-${sc.id}`, 0.9, -0.1, 0.4), box: bb });
  }
}


/**
 * The pieces painted apart to lie over the map as tiles: { name, kind: "roof" | "canopy", box: [x0, y0, x1, y1] in
 * squares, ids, elevation in feet }. A house and its wings are one roof (they fade together); trees are gathered by
 * where they stand. Boxes are cut to the map.
 */
export function overheads(layout) {
  const [MW, MH] = layout.size.squares;
  const s = layout.season;
  const clip = ([a, b, c, d]) => [Math.max(0, a), Math.max(0, b), Math.min(MW, c), Math.min(MH, d)];
  const ok = ([a, b, c, d]) => c - a > 0.05 && d - b > 0.05;
  const out = [];
  const groups = new Map();
  for (const b of layout.items.filter((i) => i.kind === "building")) {
    const k = b.group ?? b.id;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(b);
  }
  let n = 0;
  for (const parts of groups.values()) {
    // (a street map's neighbor's roof, painted on the map too (roofsPass), is a tile that never fades: no one goes in,
    // and a token's sight, stopped at its solid walls, sees it as a raised roof)
    const still = parts.every((b) => b.roofed);
    // (a ruin's roof has fallen in: no tile)
    if (parts.every((b) => b.roofless)) continue;
    const pts = parts.flatMap((b) => footprint(b));
    // (a windmill's roof tile reaches as far as its sails turn)
    for (const sl of millSails(layout, parts)) { const r = sailsSpan(sl) / 2; pts.push([sl.x - r, sl.y - r], [sl.x + r, sl.y + r]); }
    const box = clip([Math.min(...pts.map((p) => p[0])) - 0.5, Math.min(...pts.map((p) => p[1])) - 0.5, Math.max(...pts.map((p) => p[0])) + 0.5, Math.max(...pts.map((p) => p[1])) + 0.5]);
    // (a roof at its height above the ground its building stands on)
    if (ok(box)) out.push({ name: `roof-${String(++n).padStart(3, "0")}`, kind: "roof", ...(still ? { still: true } : {}), box, ids: parts.map((b) => b.id), elevation: roofHeight(parts) + groundOf(layout, parts) });
  }
  const cells = new Map(), levelItems = layout.items.filter((i) => i.kind === "level");
  for (const t of layout.items.filter((i) => i.kind === "tree")) {
    const k = `${Math.floor(t.x / CANOPY_CELL)},${Math.floor(t.y / CANOPY_CELL)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(t);
  }
  n = 0;
  for (const k of [...cells.keys()].sort()) {
    const ts = cells.get(k);
    const r = (t) => crownOf(t, s) / 2;
    const box = clip([Math.min(...ts.map((t) => t.x - r(t))), Math.min(...ts.map((t) => t.y - r(t))), Math.max(...ts.map((t) => t.x + r(t))), Math.max(...ts.map((t) => t.y + r(t)))]);
    // (crowns above the highest ground their trees stand on; on a battle map in two heights, the tall trees' crowns
    // over the rest, each its own tile)
    const tiered = ts.some((t) => t.trunk);
    for (const tier of tiered ? [false, true] : [true]) {
      const part = tiered ? ts.filter((t) => !!t.trunk?.tall === tier) : ts;
      if (!part.length) continue;
      const pb = clip([Math.min(...part.map((t) => t.x - r(t))), Math.min(...part.map((t) => t.y - r(t))), Math.max(...part.map((t) => t.x + r(t))), Math.max(...part.map((t) => t.y + r(t)))]);
      const up = Math.max(0, ...part.map((t) => levelAt(levelItems, [t.x, t.y])));
      if (ok(pb)) out.push({ name: `canopy-${String(++n).padStart(3, "0")}`, kind: "canopy", box: pb, ids: part.map((t) => t.id), elevation: (tier ? OVERHEAD_ELEVATION.canopy : OVERHEAD_ELEVATION.lower) + up });
    }
  }

  return out;
}

/** A castle tower's or gatehouse's open top, onto its roof's own image: flagstones inside a parapet, merlons along its edge. */
function battlements(g, b, X, Y, pp, art, [x0, y0]) {
  const pat = (role) => {
    const im = art(role, 0);
    if (!im) return fallbackColor(role);
    const p = g.createPattern(im, "repeat");
    p.setTransform(new DOMMatrix().translate(-x0 * pp, -y0 * pp).scale(pp / ART_PX));
    return p;
  };
  const sub = (pts) => { pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); };
  const foot = footprint(b), [ml, md, me] = CASTLE.merlon, wall = 0.5;
  const inner = offset([foot], -wall).reduce((a, q) => (!a || Math.abs(q.length) > Math.abs(a.length) ? q : a), null);
  g.save();
  g.fillStyle = pat("surface.flagstone"); g.beginPath(); sub(foot); g.fill();
  if (inner) {
    g.fillStyle = pat("stone.curb"); g.beginPath(); sub(foot); sub(inner); g.fill("evenodd");
    g.globalAlpha = MASONRY_SHADE; g.fillStyle = "rgb(20,18,16)"; g.beginPath(); sub(foot); sub(inner); g.fill("evenodd"); g.globalAlpha = 1;
  }
  // (merlons: blocks around the edge with gaps between, standing on the parapet)
  const cx = foot.reduce((a, p) => a + p[0] / foot.length, 0), cy = foot.reduce((a, p) => a + p[1] / foot.length, 0);
  const blocks = [];
  let carry = 0.15;
  foot.forEach((a, i) => {
    const c = foot[(i + 1) % foot.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (L < 1e-6) return;
    const u = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
    let n = [-u[1], u[0]];
    if (n[0] * (cx - a[0]) + n[1] * (cy - a[1]) < 0) n = [-n[0], -n[1]];
    let t = carry;
    for (; t + ml <= L; t += me) {
      const p0 = [a[0] + u[0] * t, a[1] + u[1] * t], p1 = [a[0] + u[0] * (t + ml), a[1] + u[1] * (t + ml)];
      blocks.push([p0, p1, [p1[0] + n[0] * md, p1[1] + n[1] * md], [p0[0] + n[0] * md, p0[1] + n[1] * md]]);
    }
    carry = Math.max(0, t - L);
  });
  g.fillStyle = pat("stone.curb"); g.beginPath(); for (const q of blocks) sub(q); g.fill();
  g.strokeStyle = "rgba(22,20,18,0.8)"; g.lineWidth = 0.05 * pp; g.beginPath(); for (const q of blocks) sub(q); g.stroke();
  g.lineWidth = 0.07 * pp; g.beginPath(); sub(foot); g.stroke();
  if (inner) { g.beginPath(); sub(inner); g.stroke(); }
  g.restore();
}

/** A building group's windmill sails (props `<building id>/sails`), and how far across they turn, in squares. */
const millSails = (layout, parts) => { const ids = new Set(parts.map((b) => `${b.id}/sails`)); return layout.items.filter((i) => i.kind === "prop" && i.class === "sails" && ids.has(i.id)); };
const sailsSpan = (sl) => (PROP_SQUARES.sails ?? 2.4) * (sl.scale ?? 1);

/**
 * Each house's roof a little its own within its quarter's material: by its group's id, a touch lighter or darker and a
 * touch warmer or cooler (ROOF_TINT), laid over its own outline, so a row of one material doesn't read as one sheet.
 */
export const ROOF_TINT = { light: 0.07, dark: 0.1, warm: 0.07, cool: 0.06 };
export function roofTintOf(b, seed = 1) {
  // (by its group's id, so a house and its wing share one tint and their roofs join without a seam)
  const idn = [...String(b.group ?? b.id ?? "")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 1000003, 7);
  const h = (k) => hashAt(idn * 0.0137, k * 1.71, k, seedNumber({ seed }));
  const T = ROOF_TINT, v = h(1) * 2 - 1, w = h(2) * 2 - 1;
  return { shade: v < 0 ? { color: "rgb(0,0,0)", alpha: -v * T.dark } : { color: "rgb(255,248,236)", alpha: v * T.light }, hue: w < 0 ? { color: "rgb(120,150,200)", alpha: -w * T.cool } : { color: "rgb(220,150,90)", alpha: w * T.warm } };
}
function roofTint(g, b, X, Y, L) {
  if (b.castle && b.roofStyle === "flat") return;
  const t = roofTintOf(b, L?.seed);
  g.save();
  g.beginPath(); footprint(b).forEach(([x, y], k) => (k ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.clip();
  const bb = footprint(b).reduce((a, [x, y]) => [Math.min(a[0], X(x)), Math.min(a[1], Y(y)), Math.max(a[2], X(x)), Math.max(a[3], Y(y))], [Infinity, Infinity, -Infinity, -Infinity]);
  for (const [{ color, alpha }, op] of [[t.shade, "source-over"], [t.hue, "soft-light"]]) {
    if (alpha < 0.005) continue;
    g.globalAlpha = op === "soft-light" ? Math.min(1, alpha * 4) : alpha; g.globalCompositeOperation = op; g.fillStyle = color;
    g.fillRect(bb[0] - 1, bb[1] - 1, bb[2] - bb[0] + 2, bb[3] - bb[1] + 2);
  }
  g.restore();
}
/** A building's roofs, clipped to its parts' footprints (a castle's open top as battlements), and a windmill's sails. */
function roofArt(g, parts, { X, Y, pp, art, s, L, origin = [0, 0] }) {
  g.save();
  g.beginPath();
  for (const b of parts) { footprint(b).forEach(([x, y], k) => (k ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); }
  g.clip("nonzero");
  // (each roof's art at true scale, chimneys a little over half a square; a castle's open top as battlements)
  for (const b of parts) {
    if (b.castle && b.roofStyle === "flat") { battlements(g, b, X, Y, pp, art, origin); continue; }
    const im = art(`roof.${b.roof}.${s}`, b.variant);
    // (lit by the map's sun: at dawn and dusk from the east or the west, its chimney's shadow long with the rest)
    paintRoof(g, b, { x: X(b.cx), y: Y(b.cy), pp, art, season: s, texPx: ((im?.width ?? ART_PX) * pp) / ART_PX, chimney: 0.6, sun: [-SHADOW[0], -SHADOW[1]], sunLong: LIGHT.long });
    roofTint(g, b, X, Y, L);
  }
  g.restore();
  // (a windmill's sails over its cap: no shadow, which would hang in the clear of the tile around them)
  for (const sl of millSails(L, parts)) {
    const im = art(propRole("sails", s), sl.variant ?? 0);
    if (!im) continue;
    const w = sailsSpan(sl), h = (w * im.height) / im.width;
    g.save(); g.translate(X(sl.x), Y(sl.y)); g.rotate(((sl.rot ?? 0) * Math.PI) / 180);
    g.drawImage(im, (-w / 2) * pp, (-h / 2) * pp, w * pp, h * pp);
    g.restore();
  }
}

/**
 * Paints one overhead piece onto its own canvas, covering the piece's box at pp px a square. ctx: { g, W, H, pp,
 * layout, art(role, variant) }. A roof is clipped to its building's walls, so it covers them exactly.
 */
export function paintOverhead(ctx, piece) {
  const { g, pp, layout: L, art } = ctx;
  aim(L);
  const [x0, y0] = piece.box;
  const X = (x) => (x - x0) * pp, Y = (y) => (y - y0) * pp;
  const s = L.season;
  const ids = new Set(piece.ids);
  if (piece.kind === "roof") roofArt(g, L.items.filter((i) => i.kind === "building" && ids.has(i.id)), { X, Y, pp, art, s, L, origin: [x0, y0] });
  else for (const t of L.items.filter((i) => i.kind === "tree" && ids.has(i.id)).sort((a, b) => a.y - b.y)) {
    const im = art(treeRole(t, s), t.variant ?? 0), size = crownOf(t, s);
    g.save(); g.translate(X(t.x), Y(t.y)); g.rotate((treeTurn(t) * Math.PI) / 180);
    if (im) g.drawImage(t.charred ? charredOf(im) : im, (-size / 2) * pp, (-size / 2) * pp, size * pp, size * pp);
    else { g.fillStyle = t.charred ? "rgb(30,24,20)" : fallbackColor(treeRole(t, s)); g.beginPath(); g.arc(0, 0, (size / 2) * 0.8 * pp, 0, 2 * Math.PI); g.fill(); }
    g.restore();
  }
  // (the light's grade, as on the ground: dawn's and dusk's warmth, an overcast or rainy day's gray, on what's painted)
  if (outdoors(L) && (L.time === "dawn" || L.time === "dusk" || SKY[L.weather])) {
    const w = g.canvas.width, h = g.canvas.height, keep = new OffscreenCanvas(w, h);
    keep.getContext("2d").drawImage(g.canvas, 0, 0);
    skyGrade(g, w, h, L);
    g.save(); g.globalCompositeOperation = "destination-in"; g.drawImage(keep, 0, 0); g.restore();
    keep.width = keep.height = 1;
  }
  // (the edge grade on it too, as on the ground under it: darker and, out of doors, grayer toward the map's edges; only
  // where the tile is painted, its clear parts left clear)
  const [MW, MH] = L.size?.squares ?? [0, 0], GRADE = 2.5, [bx0, by0, bx1, by1] = piece.box;
  if (MW > 4 * GRADE && MH > 4 * GRADE && (bx0 < GRADE + 1.5 || by0 < GRADE + 1.5 || bx1 > MW - GRADE - 1.5 || by1 > MH - GRADE - 1.5)) {
    const w = g.canvas.width, h = g.canvas.height, keep = new OffscreenCanvas(w, h), kk = keep.getContext("2d");
    kk.drawImage(g.canvas, 0, 0);
    const frame = (k) => { k.beginPath(); k.rect(X(-3), Y(-3), (MW + 6) * pp, (MH + 6) * pp); k.rect(X(GRADE), Y(GRADE), (MW - 2 * GRADE) * pp, (MH - 2 * GRADE) * pp); k.fill("evenodd"); };
    const layer = new OffscreenCanvas(w, h), lk = layer.getContext("2d");
    const lay = (color, alpha, op) => { lk.clearRect(0, 0, w, h); lk.filter = `blur(${1.1 * pp}px)`; lk.fillStyle = color; frame(lk); lk.filter = "none"; g.save(); g.globalAlpha = alpha; g.globalCompositeOperation = op; g.drawImage(layer, 0, 0); g.restore(); };
    lay("rgb(12,18,28)", 0.24 * 0.6, "source-atop");
    if (outdoors(L)) lay("rgb(128,128,128)", SHADE.fade, "saturation");
    g.save(); g.globalCompositeOperation = "destination-in"; g.drawImage(keep, 0, 0); g.restore();
    keep.width = keep.height = layer.width = layer.height = 1;
  }
}
