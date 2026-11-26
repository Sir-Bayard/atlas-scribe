/**
 * Two things the settlement styles draw in plain shapes, with no art: a ruined building (a plan building with ruin:
 * its roof gone, its walls broken into stretches, rubble inside and about it) and a gibbet (a post, an arm out from it
 * and a cage hanging from the arm, as seen from above). Pure canvas drawing: runs in the worker and under node.
 */

/** A small stream from a building's variant, so a ruin breaks the same way each time it's painted. */
function draws(seed) {
  let s = (Math.abs(Math.floor(seed)) * 2654435761 + 1013904223) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/**
 * A ruined building, laid as the styles lay buildings (b: the layout's item, cx, cy, len, dep, rot, round). opts: {
 * X, Y, pp, wall, top, rubble, floor (css colors: the wall's side, its broken top, the rubble, the ground inside), ink
 * (a css color for the walls' edge, or null) }.
 */
export function paintRuin(g, b, { X, Y, pp, wall, top, rubble, floor, ink = null }) {
  const next = draws((b.variant ?? 0) * 7 + Math.round(b.cx * 13 + b.cy * 31));
  const w = Math.max(0.18, Math.min(0.36, 0.16 * Math.min(b.len, b.dep))); // (the walls' thickness, in squares)
  g.save();
  g.translate(X(b.cx), Y(b.cy)); g.rotate(((b.rot ?? 0) * Math.PI) / 180);
  // The ground inside, with its rubble
  const A = b.len / 2, B = b.dep / 2;
  g.fillStyle = floor;
  g.beginPath();
  if (b.round) g.arc(0, 0, (Math.min(b.len, b.dep) / 2) * pp, 0, 2 * Math.PI); else g.rect(-A * pp, -B * pp, 2 * A * pp, 2 * B * pp);
  g.fill();
  const stones = (n, reach, rad) => {
    for (let k = 0; k < n; k++) {
      const a = next() * 2 * Math.PI, d = reach * Math.sqrt(next());
      g.beginPath(); g.arc(Math.cos(a) * d * pp, Math.sin(a) * d * pp, rad * (0.6 + next() * 0.8) * pp, 0, 2 * Math.PI); g.fill();
    }
  };
  g.fillStyle = rubble;
  stones(10, Math.min(A, B) * 0.8, 0.07);
  // The walls: stretches with gaps where they've fallen, a stretch's broken top paler than its side
  const runs = [];
  if (b.round) {
    const R = Math.min(b.len, b.dep) / 2 - w / 2, gaps = 2 + Math.floor(next() * 2);
    let at = next() * 2 * Math.PI;
    for (let k = 0; k < gaps; k++) {
      const len = ((2 * Math.PI) / gaps) * (0.55 + next() * 0.3);
      runs.push({ arc: [R, at, at + len] });
      at += (2 * Math.PI) / gaps;
    }
  } else {
    const corners = [[-A + w / 2, -B + w / 2], [A - w / 2, -B + w / 2], [A - w / 2, B - w / 2], [-A + w / 2, B - w / 2]];
    for (let k = 0; k < 4; k++) {
      const p = corners[k], q = corners[(k + 1) % 4], f0 = next() < 0.4 ? next() * 0.3 : 0, f1 = next() < 0.5 ? 1 - next() * 0.4 : 1;
      if (f1 - f0 > 0.15) runs.push({ seg: [[p[0] + (q[0] - p[0]) * f0, p[1] + (q[1] - p[1]) * f0], [p[0] + (q[0] - p[0]) * f1, p[1] + (q[1] - p[1]) * f1]] });
    }
  }
  const trace = (run) => {
    g.beginPath();
    if (run.arc) g.arc(0, 0, run.arc[0] * pp, run.arc[1], run.arc[2]);
    else { g.moveTo(run.seg[0][0] * pp, run.seg[0][1] * pp); g.lineTo(run.seg[1][0] * pp, run.seg[1][1] * pp); }
    g.stroke();
  };
  g.lineCap = "butt";
  // (a short shadow to the northeast first, then an inked edge)
  g.save(); g.translate(0.1 * pp, -0.14 * pp); g.strokeStyle = "rgba(20,24,40,0.28)"; g.lineWidth = w * pp; runs.forEach(trace); g.restore();
  if (ink) { g.strokeStyle = ink; g.lineWidth = (w + 0.06) * pp; runs.forEach(trace); }
  g.strokeStyle = wall; g.lineWidth = w * pp; runs.forEach(trace);
  g.strokeStyle = top; g.lineWidth = w * 0.45 * pp; runs.forEach(trace);
  // (and what fell outside the walls)
  g.fillStyle = rubble;
  stones(7, Math.max(A, B) + 0.5, 0.08);
  g.restore();
}

/**
 * A gibbet seen from above (p: the layout's prop, x, y, rot, scale): its post, the arm out from it down the map at a turn
 * of 0 (as the drawn art lies) and the cage hanging at the arm's end, with a short shadow to the northeast. opts: { X,
 * Y, pp, wood, iron, shadow (css colors), size (squares: the arm's reach) }.
 */
export function paintGibbet(g, p, { X, Y, pp, wood, iron, shadow, size = 0.9 }) {
  const s = size * (p.scale ?? 1) * pp, turn = ((p.rot ?? 0) * Math.PI) / 180;
  const shape = (k) => { k.fillRect(-s * 0.1, -s * 0.1, s * 0.2, s * 0.2); k.fillRect(-s * 0.045, 0, s * 0.09, s * 0.85); };
  // (the shadow the same shape, set off toward the northeast whichever way the gibbet turns)
  g.save(); g.translate(X(p.x) + s * 0.08, Y(p.y) - s * 0.12); g.rotate(turn); g.fillStyle = shadow; shape(g); g.restore();
  g.save();
  g.translate(X(p.x), Y(p.y)); g.rotate(turn);
  g.fillStyle = wood; shape(g); // (the post and the arm)
  g.strokeStyle = iron; g.lineWidth = Math.max(1, s * 0.05);
  g.strokeRect(-s * 0.11, s * 0.62, s * 0.22, s * 0.2); // (the cage)
  g.beginPath(); g.moveTo(-s * 0.11, s * 0.72); g.lineTo(s * 0.11, s * 0.72); g.stroke();
  g.restore();
}
