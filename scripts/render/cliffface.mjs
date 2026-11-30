/**
 * A cliff on a settlement map drawn as a face that falls to one side: a shadow cast on the low ground past its toe, the
 * face lighter under its lip and darker toward its foot, tapering hachures hanging from the top, a pale lip along the
 * high side and the top inked hard. Its breadth wanders along it (never wider than the layout's face), so it doesn't
 * read as a road or a wall of even width. Pure drawing: the caller passes its context, transforms and colors.
 */

/** How much of the layout's face a cliff's breadth can lose, at most, as it wanders. */
export const FACE_WANDER = 0.4;
/** How far past its toe a cliff's shadow reaches, as a share of the face's breadth there. */
export const FACE_SHADOW = 0.5;

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * The face's outline along the cliff: for each point of its top line, the toe drawn (the layout's toe, pulled in by
 * the wander) and how far down the layout's face that is (0 to 1). c: the layout's cliff item ({ path, toe, top }).
 */
export function faceOf(c) {
  const at = [0];
  for (let i = 1; i < c.path.length; i++) at.push(at[i - 1] + Math.hypot(c.path[i][0] - c.path[i - 1][0], c.path[i][1] - c.path[i - 1][1]));
  const ph = (c.top ?? 0) * 1.7 + (c.variant ?? 0) * 0.9;
  // (two slow waves, so the breadth wanders without repeating every few squares; around a closed ring, a whole number
  // of each, so the breadth meets itself where the ring starts)
  const L = at[at.length - 1] || 1, ring = Math.hypot(c.path[0][0] - c.path.at(-1)[0], c.path[0][1] - c.path.at(-1)[1]) < 1e-6;
  const fit = (k) => (ring ? (2 * Math.PI * Math.max(1, Math.round((k * L) / (2 * Math.PI)))) / L : k);
  const k1 = fit(0.31), k2 = fit(0.83);
  const keep = at.map((s) => 1 - FACE_WANDER * (0.5 + 0.3 * Math.sin(s * k1 + ph) + 0.2 * Math.sin(s * k2 + ph * 2.3)));
  return { at, keep, toe: c.path.map((p, i) => lerp(p, c.toe[i], keep[i])) };
}

/**
 * Paints cliff c. g: a 2D context; X, Y: squares to pixels; pp: pixels a square; colors: { face, foot, shadow, lip,
 * ink, hatch } as CSS colors (shadow given as "r,g,b", its alpha laid on here).
 */
export function paintCliffFace(g, c, { X, Y, pp, colors }) {
  if (!Array.isArray(c.path) || !Array.isArray(c.toe) || c.path.length < 2 || c.toe.length !== c.path.length) return;
  const { at, toe } = faceOf(c);
  const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); };
  // (the shadow on the low ground: bands out past the toe, each fainter)
  const steps = 10;
  for (let k = steps; k >= 1; k--) {
    const out = toe.map((q, i) => { const p = c.path[i], d = [q[0] - p[0], q[1] - p[1]]; return [q[0] + d[0] * FACE_SHADOW * (k / steps), q[1] + d[1] * FACE_SHADOW * (k / steps)]; });
    poly([...toe, ...[...out].reverse()]);
    g.fillStyle = `rgba(${colors.shadow},0.035)`;
    g.fill();
  }
  // (the face: its foot's tone, its upper part under the lip lighter)
  poly([...c.path, ...[...toe].reverse()]);
  g.fillStyle = colors.foot; g.fill();
  const upper = c.path.map((p, i) => lerp(p, toe[i], 0.45));
  poly([...c.path, ...[...upper].reverse()]);
  g.fillStyle = colors.face; g.fill();
  // (hachures hanging from the top, thick there and tapering to a point, their lengths uneven)
  g.fillStyle = colors.hatch;
  const gap = 0.24, w0 = 0.055;
  let carry = 0;
  for (let i = 1; i < c.path.length; i++) {
    const a = c.path[i - 1], b = c.path[i], ta = toe[i - 1], tb = toe[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (let t = carry; t < l; t += gap) {
      const f = t / l, p = lerp(a, b, f), q = lerp(ta, tb, f), s = at[i - 1] + t;
      const len = 0.55 + 0.4 * (0.5 + 0.5 * Math.sin(s * 2.7 + (c.top ?? 0))) * (0.6 + 0.4 * Math.sin(s * 0.53));
      const e = lerp(p, q, Math.min(0.97, len));
      g.beginPath();
      g.moveTo(X(p[0] - u[0] * w0), Y(p[1] - u[1] * w0)); g.lineTo(X(p[0] + u[0] * w0), Y(p[1] + u[1] * w0)); g.lineTo(X(e[0]), Y(e[1]));
      g.closePath(); g.fill();
    }
    carry = Math.max(0, gap - ((l - carry) % gap)) % gap;
  }
  // (the lip: a pale line on the high side just above the top, then the top inked hard)
  const line = (pts, w, color) => { g.save(); g.strokeStyle = color; g.lineWidth = Math.max(1, w * pp); g.lineJoin = "round"; g.lineCap = "round"; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); g.restore(); };
  const lip = c.path.map((p, i) => { const q = toe[i], d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(d[0], d[1]) || 1; return [p[0] - (d[0] / l) * 0.09, p[1] - (d[1] / l) * 0.09]; });
  line(lip, 0.08, colors.lip);
  line(c.path, 0.07, colors.ink);
}
