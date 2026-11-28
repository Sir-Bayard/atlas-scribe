/**
 * A finished battle plan turned or mirrored as a whole: one of the eight ways a rectangle can lie (B2). k: 0 to 7, its
 * quarter turns clockwise (k mod 4) after a mirror left to right (k of 4 or more). A quarter turn swaps the map's sides,
 * so a wide map comes out tall. Pure: the plan is copied, not changed.
 *
 * What moves: each feature's points (at, path, a shape's corners, a rect's or circle's or ellipse's middle), its rot,
 * a landmark's buildings, a height's edges by its corners (they keep their numbers), and an open wall's side. A thing
 * that has a rot keeps its front (its art's bottom, a building's local down) on the same side of it: under a mirror
 * its outline is mirrored along its length in its own frame.
 */

/** The way a plan's seed lies: 0 to 7, from a stream of its own. */
export function turnOf(rng) {
  return rng.int(8);
}

const r2 = (v) => Math.round(v * 100) / 100;
const norm = (d) => r2((((d % 360) + 360) % 360));

/** The point and vector maps of turn k on a W by H map, and the map's new size. */
export function turner(k, W, H) {
  const q = ((k % 4) + 4) % 4, mirror = k >= 4;
  const point = ([x, y]) => {
    let px = mirror ? W - x : x, py = y, w = W, h = H;
    for (let i = 0; i < q; i++) { [px, py] = [h - py, px]; [w, h] = [h, w]; }
    return [r2(px), r2(py)];
  };
  const size = q % 2 ? [H, W] : [W, H];
  // (a rot: under a mirror its frame is mirrored along its length, so its front stays its front)
  const rot = (d) => norm(mirror ? 90 * q - d : d + 90 * q);
  return { q, mirror, point, size, rot };
}

/** The middle of a list of points' box. */
function boxMiddle(pts) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** A shape (points, rect, circle, ellipse) with no rot of its own, moved by t. */
function moveShape(shape, t) {
  if (Array.isArray(shape)) return shape.map((p) => (Array.isArray(p) && p.length >= 2 ? t.point(p) : p));
  if (shape?.rect) {
    const [x0, y0, x1, y1] = shape.rect, a = t.point([x0, y0]), b = t.point([x1, y1]);
    return { ...shape, rect: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] };
  }
  if (shape?.circle) { const [cx, cy, r] = shape.circle; return { ...shape, circle: [...t.point([cx, cy]), r] }; }
  if (shape?.ellipse) { const [cx, cy, rx, ry, ...rest] = shape.ellipse; return { ...shape, ellipse: [...t.point([cx, cy]), ...(t.q % 2 ? [ry, rx] : [rx, ry]), ...rest] }; }
  return shape;
}

/**
 * A shape that turns by a rot about its box's middle, moved by t: the middle moves; under a mirror the outline is
 * mirrored across its own middle along its length (a rect, a circle and an ellipse are the same mirrored).
 */
function moveTurnedShape(shape, t) {
  if (Array.isArray(shape)) {
    const pts = shape.filter((p) => Array.isArray(p) && p.length >= 2);
    if (!pts.length) return shape;
    const c = boxMiddle(pts), n = t.point(c);
    return shape.map((p) => (Array.isArray(p) && p.length >= 2 ? [r2(n[0] + (t.mirror ? c[0] - p[0] : p[0] - c[0])), r2(n[1] + p[1] - c[1])] : p));
  }
  const key = shape?.rect ? "rect" : null;
  if (key) {
    const [x0, y0, x1, y1] = shape.rect, c = [(x0 + x1) / 2, (y0 + y1) / 2], n = t.point(c);
    return { ...shape, rect: [r2(n[0] - (x1 - x0) / 2), r2(n[1] - (y1 - y0) / 2), r2(n[0] + (x1 - x0) / 2), r2(n[1] + (y1 - y0) / 2)] };
  }
  if (shape?.circle) { const [cx, cy, r] = shape.circle; return { ...shape, circle: [...t.point([cx, cy]), r] }; }
  if (shape?.ellipse) { const [cx, cy, ...rest] = shape.ellipse; return { ...shape, ellipse: [...t.point([cx, cy]), ...rest] }; }
  return shape;
}

/** One feature moved by t (a copy). */
function moveFeature(f, t) {
  const g = { ...f };
  const turns = typeof f.rot === "number" && Number.isFinite(f.rot);
  if (Array.isArray(f.at)) g.at = t.point(f.at);
  if (Array.isArray(f.path)) {
    g.path = f.path.map((p) => (Array.isArray(p) && p.length >= 2 ? t.point(p) : p));
    // (an open town wall's or palisade's outside side, left or right as it runs: a mirror swaps them; other walls have
    // none)
    if (t.mirror && f.type === "wall" && (f.side || f.class === "town" || f.class === "palisade")) {
      const a = f.path[0], b = f.path.at(-1), closed = Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];
      if (!closed) g.side = f.side === "right" ? "left" : "right";
    }
  }
  if (f.shape) g.shape = turns ? moveTurnedShape(f.shape, t) : moveShape(f.shape, t);
  if (turns) g.rot = t.rot(f.rot);
  // (a ship is the same either side: mirrored, it turns end for end, so its bow keeps to the room ahead of it and its
  // gangway, now on its other side, to the quay)
  if (turns && t.mirror && f.shipKind) {
    g.rot = norm(g.rot + 180);
    if (f.gangway === "port" || f.gangway === "starboard") g.gangway = f.gangway === "port" ? "starboard" : "port";
  }
  if (typeof f.angle === "number" && Number.isFinite(f.angle)) g.angle = norm(t.mirror ? 180 - f.angle + 90 * t.q : f.angle + 90 * t.q);
  // (a tree village's great trees, and a cliff's face and a point on its rock, for its dwellings)
  if (Array.isArray(f.perches)) g.perches = f.perches.map((p) => (Array.isArray(p) && p.length >= 2 ? [...t.point(p), ...p.slice(2)] : p));
  if (Array.isArray(f.face)) g.face = f.face.map((p) => (Array.isArray(p) && p.length >= 2 ? t.point(p) : p));
  if (Array.isArray(f.rock)) g.rock = t.point(f.rock);
  // (an arena's box side and the end with its stair down)
  if (Array.isArray(f.boxAt)) g.boxAt = t.point(f.boxAt);
  if (Array.isArray(f.downAt)) g.downAt = t.point(f.downAt);
  if (Array.isArray(f.buildings)) g.buildings = f.buildings.map((b) => (b && typeof b === "object" ? moveFeature(b, t) : b));
  return g;
}

/**
 * A plan turned by k (0 to 7): its features moved and its size's sides swapped by a quarter turn. k 0 gives a copy of
 * the plan as it was.
 */
export function turnPlan(plan, k) {
  const [W, H] = plan.size.squares, t = turner(k, W, H);
  return { ...plan, size: { ...plan.size, squares: t.size }, features: plan.features.map((f) => (k ? moveFeature(f, t) : { ...f })) };
}
