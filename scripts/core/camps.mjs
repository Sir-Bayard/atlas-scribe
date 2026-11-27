/**
 * Temporary ground outside a gate, only when asked (Quick Start's Outside a Gate): a soldiers' camp (rows of tents in
 * one cloth, a commander's tent, horses at a picket line and fires, inside a palisade and ditch with its gate on the
 * road), a fair (a rough market of stalls on trodden ground, pavilions around it, carts and wagons, a maypole in spring
 * and summer, braziers in winter) or a pilgrims' field (tents pitched anyhow around their fires, carts, a wayside
 * shrine). Beside a road just past the place, on whichever side has room. Pure: runs anywhere. Numbers in squares.
 */
/** To a tenth of a square, as plans keep points (quick.mjs pt and r1, kept here so this file imports nothing). */
const r1 = (v) => Math.round(v * 10) / 10;
const pt = (p) => [r1(p[0]), r1(p[1])];

/** The kinds, the first the default (none). */
export const CAMPS = ["none", "soldiers", "fair", "pilgrims"];
export const CAMP_LABELS = { none: "None", soldiers: "A Soldiers' Camp", fair: "A Fair", pilgrims: "A Pilgrims' Field" };
/** The ground's name, by kind. */
const NAMES = { soldiers: "Soldiers' Camp", fair: "The Fair", pilgrims: "Pilgrims' Field" };

const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const insidePoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); };
const dense = (path) => path.flatMap((q, i) => { if (!i) return [q]; const a = path[i - 1], n = Math.max(1, Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) * 3)); return Array.from({ length: n }, (_, k) => [a[0] + ((q[0] - a[0]) * (k + 1)) / n, a[1] + ((q[1] - a[1]) * (k + 1)) / n]); });

/**
 * Where it goes and what's on it. kind: one of CAMPS but none; W, H; roads: [{ path, half }] (the main roads);
 * built(p): true inside the place (its districts, wall, green); clear(p, m): p on the map and m clear of the place, its
 * roads, water and what's laid so far; r: its own stream; k: the place's scale (people); season. Returns
 * { features, keep (its ground, for what's laid after to keep off) } or null when no road has room beside it.
 */
export function placeCamp({ kind, W, H, roads, built, clear, r, k = 1, season = "summer", big = false }) {
  if (!CAMPS.includes(kind) || kind === "none") return null;
  const s = Math.sqrt(k) * (big ? 1.3 : 1);
  const [len, dep] = { soldiers: [12, 8], fair: [11, 8], pilgrims: [11, 8] }[kind].map((v) => v * s);
  // (along each road, the stretches just past the place, nearest the place first)
  const spots = [];
  for (const rd of roads) for (let i = 1; i < rd.path.length; i++) {
    const a = rd.path[i - 1], b = rd.path[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let t = 0; t < l; t += 1) {
      const p = [a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l];
      if (built(p)) continue;
      // (how far it is past the place: the road's points back toward it)
      let back = 0;
      for (let d = 1; d <= 12 && !back; d++) { const q = [p[0] - ((b[0] - a[0]) * d) / l, p[1] - ((b[1] - a[1]) * d) / l], q2 = [p[0] + ((b[0] - a[0]) * d) / l, p[1] + ((b[1] - a[1]) * d) / l]; if (built(q) || built(q2)) back = d; }
      if (back) spots.push({ p, u: unit([b[0] - a[0], b[1] - a[1]]), rd, back: back + r.next() * 2 });
    }
  }
  spots.sort((x, y) => x.back - y.back);
  for (const { p, u, rd } of spots.slice(0, 120)) for (const side of r.chance(0.5) ? [1, -1] : [-1, 1]) {
    // (its near side along the road, a little off it; its far side away from it)
    const n = [-u[1] * side, u[0] * side], off = rd.half + 1.2;
    const at = (x, y) => [p[0] + u[0] * (x - len / 2) + n[0] * (off + y), p[1] + u[1] * (x - len / 2) + n[1] * (off + y)];
    const ring = [at(0, 0), at(len, 0), at(len, dep), at(0, dep)];
    const grid = []; for (let x = 0; x <= len; x += 1) for (let y = 0; y <= dep; y += 1) grid.push(at(x, y));
    if (!grid.every((q) => clear(q, 0.6) && !built(q))) continue;
    // (no road into it or along its sides, even one bending back: each road's line a third of a square at a time)
    if (roads.some((o) => dense(o.path).some((q) => insidePoly(q, ring) || ring.some((c, i) => segDist(q, c, ring[(i + 1) % 4]) < o.half + 0.4)))) continue;
    return { features: contents({ kind, at, len, dep, u, n, r, season, rd, p }), keep: [ring.map(pt)] };
  }
  return null;
}

/** What stands on it, in its own frame: x along the road, y away from it. */
function contents({ kind, at, len, dep, u, n, r, season }) {
  const winter = season === "winter", out = [], along = Math.round((Math.atan2(u[1], u[0]) * 180) / Math.PI);
  const id = (base) => { let k = 1; while (out.some((f) => f.id === `${kind}-${base}-${k}`)) k++; return `${kind}-${base}-${k}`; };
  const prop = (cls, x, y, extra = {}) => out.push({ id: id(cls), type: "prop", class: cls, at: pt(at(x, y)), rot: Math.round(along + (extra.turn ?? 0)), ...(extra.variant !== undefined ? { variant: extra.variant } : {}) });
  const ground = [at(0.3, 0.3), at(len - 0.3, 0.3), at(len - 0.3, dep - 0.3), at(0.3, dep - 0.3)].map(pt);
  if (kind === "soldiers") {
    out.push({ id: "soldiers-camp", type: "area", class: "trodden", name: NAMES.soldiers, shape: ground });
    // (a palisade and its ditch all around but for its gate, toward the road)
    const g0 = len / 2 - 1, g1 = len / 2 + 1;
    out.push({ id: "soldiers-palisade", type: "wall", class: "palisade", straight: true, towerSpacing: 1000, outside: "ditch", path: [at(g1, 0.2), at(len - 0.2, 0.2), at(len - 0.2, dep - 0.2), at(0.2, dep - 0.2), at(0.2, 0.2), at(g0, 0.2)].map(pt) });
    // (the tents in rows, one cloth; the commander's pair in the middle of the back in another; fires between the rows)
    const cloth = r.int(8);
    for (let y = 1.6; y <= dep - 2.4; y += 1.5) for (let x = 1.4; x <= len - 1.4; x += 1.2) {
      if (Math.abs(x - len / 2) < 1.6 && y < 2.4) continue; // (the gate's way in)
      prop("tent", x, y, { variant: cloth, turn: 90 });
    }
    for (const dx of [-0.35, 0.35]) prop("tent", len / 2 + dx, dep - 1.4, { variant: (cloth + 3) % 8 });
    const fires = winter ? 6 : 3;
    for (let f = 0; f < fires; f++) prop("campfire", 1.5 + ((len - 3) * (f + 0.5)) / fires, 2.35 + (f % 2) * 1.5);
    // (horses at a picket line along one end)
    for (let h = 0; h < 5; h++) prop("horse", len - 1, 1.5 + h * ((dep - 3) / 4), { variant: r.int(8), turn: 90 });
    out.push({ id: "soldiers-picket", type: "wall", class: "fence", path: [at(len - 1.6, 1.2), at(len - 1.6, dep - 1.2)].map(pt) });
  } else if (kind === "fair") {
    // (a rough market in the middle, its stalls the layout's; pavilions around it, carts and wagons at the edge)
    const m = [at(2.2, 1.6 + r.range(-0.3, 0.3)), at(len - 2.2, 1.6 + r.range(-0.3, 0.3)), at(len - 2.5, dep - 2.2), at(2.5, dep - 2.2)].map(pt);
    out.push({ id: "fair-ground", type: "area", class: "trodden", name: winter ? "The Winter Fair" : NAMES.fair, shape: ground });
    out.push({ id: "fair-market", type: "square", shape: m, surface: winter ? "snow" : "trodden", market: true, name: winter ? "The Winter Fair" : NAMES.fair });
    for (let x = 1; x <= len - 1; x += 1.6) prop("tent", x, dep - 1, { variant: r.int(8) });
    for (let y = 1.5; y <= dep - 2; y += 1.8) { prop("tent", 0.9, y, { variant: r.int(8) }); prop("tent", len - 0.9, y, { variant: r.int(8) }); }
    for (let c = 0; c < 4; c++) prop(c % 2 ? "cart" : "wagon", 1.6 + c * ((len - 3.2) / 3), 0.8, { variant: r.int(8) });
    if (winter) for (let b = 0; b < 3; b++) prop("brazier", len * (0.3 + b * 0.2), dep / 2);
    // (behind the market, clear of the cross or fountain the layout stands in its middle)
    else if (season !== "autumn") prop("maypole", len / 2, dep - 1.65);
  } else {
    out.push({ id: "pilgrims-field", type: "area", class: "trodden", name: NAMES.pilgrims, shape: ground });
    // (fires, and tents pitched anyhow around them; carts by the road; a wayside shrine at the back)
    const fires = (winter ? 5 : 3) + r.int(2), spots = [];
    for (let f = 0; f < fires; f++) { const c = [1.8 + r.next() * (len - 3.6), 1.6 + r.next() * (dep - 3.6)]; spots.push(c); prop("campfire", c[0], c[1]); }
    for (let t = 0, made = 0; t < 80 && made < (winter ? 8 : 12); t++) {
      const c = spots[t % spots.length], a = r.next() * 2 * Math.PI, d = r.range(0.9, 1.6), q = [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d];
      if (q[0] < 0.8 || q[1] < 0.8 || q[0] > len - 0.8 || q[1] > dep - 1.8) continue;
      if (out.some((f) => f.class === "tent" && Math.hypot(f.at[0] - r1(at(q[0], q[1])[0]), f.at[1] - r1(at(q[0], q[1])[1])) < 0.8)) continue;
      prop("tent", q[0], q[1], { variant: r.int(8), turn: r.range(-60, 60) }); made++;
    }
    for (let c = 0; c < 2; c++) prop("cart", 1.5 + c * 2.2, 0.8, { variant: r.int(8) });
    const sh = at(len / 2, dep - 0.9), half = 0.45;
    out.push({ id: "pilgrims-shrine", type: "building", use: "shrine", name: "Wayside Shrine", shape: { rect: [r1(sh[0] - half), r1(sh[1] - half), r1(sh[0] + half), r1(sh[1] + half)] }, rot: ((along % 90) + 90) % 90, roof: "slate", roofStyle: "pyramid", height: 14, chimney: false });
  }
  return out;
}
