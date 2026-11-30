/**
 * Squares for Quick Start: the paving a square is laid in, and its shape (a round place shaped by the ways that meet in
 * it, a rectangle along the main road, an irregular market place, a triangle where the roads fork, or the main road
 * widened into a market street), and the soft outlines a green or a pond takes. Pure: runs anywhere. Numbers are in
 * squares.
 */

/** The pavings a paved square or plaza is laid in. */
export const PAVINGS = ["cobble", "setts", "flagstone", "herringbone", "brick", "tiles"];

/** The ground of a square in a place whose roads aren't paved. */
export const UNPAVED = ["dirt", "trodden", "gravel"];

/** The shapes a Quick Start square can take. */
export const SQUARE_SHAPES = ["circle", "rect", "irregular", "triangle", "street"];

const r2 = (v) => Math.round(v * 100) / 100;
const TAU = 2 * Math.PI;

/** How far a soft round's edge wanders in and out, as a share of its reach, at most. */
export const ROUND_WANDER = 0.09;

/**
 * A round place that isn't a perfect circle (a green, a pond): n points about C reaching about rad, stretched a little
 * along angle (its area kept) and wandering in and out in two slow waves. r: a stream (four draws). Returns [[x, y]].
 */
export function softRound({ r, C, rad, angle = 0, n = 18, stretch = 1.22, wander = ROUND_WANDER }) {
  const s = Math.sqrt(r.range(1, stretch)), p1 = r.range(0, TAU), p2 = r.range(0, TAU), w = wander * r.range(0.6, 1);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  return Array.from({ length: n }, (_, k) => {
    const t = (k / n) * TAU, d = rad * (1 + w * (0.6 * Math.sin(2 * t + p1) + 0.4 * Math.sin(3 * t + p2)));
    const u = Math.cos(t) * d * s, v = (Math.sin(t) * d) / s;
    return [r2(C[0] + u * ca - v * sa), r2(C[1] + u * sa + v * ca)];
  });
}

/**
 * The directions (radians) the paths passing within near squares of p leave it by: along each, either way, toward its
 * first point 1.5 squares or more off. For a square shaped by the ways that meet in it.
 */
export function waysFrom(paths, p, near = 1.5) {
  const out = [];
  const toPath = (q, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]); };
  for (const path of paths) {
    let k = -1, best = Infinity;
    for (let i = 1; i < path.length; i++) { const d = toPath(p, path[i - 1], path[i]); if (d < best) { best = d; k = i; } }
    if (k < 0 || best > near) continue;
    for (const [from, step] of [[k - 1, -1], [k, 1]]) for (let i = from; i >= 0 && i < path.length; i += step) {
      const q = path[i];
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) >= 1.5) { out.push(Math.atan2(q[1] - p[1], q[0] - p[0])); break; }
    }
  }
  return out;
}

/**
 * A pond's edge, from where it lies and its radius alone (the same pond, the same edge, in every style): a soft round
 * that never reaches past its radius, so what keeps clear of the radius keeps clear of the water. Returns [[x, y]].
 */
export function pondEdge({ at, radius }, n = 20) {
  const h = (k) => { const v = Math.sin(at[0] * 12.9898 + at[1] * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
  const p1 = h(1) * TAU, p2 = h(2) * TAU, s = 1 + 0.18 * h(3), turn = h(4) * Math.PI;
  const ca = Math.cos(turn), sa = Math.sin(turn);
  return Array.from({ length: n }, (_, k) => {
    const t = (k / n) * TAU, d = radius * (0.9 + 0.06 * Math.sin(2 * t + p1) + 0.04 * Math.sin(3 * t + p2));
    // (narrower across its turn than along it, the long way no farther than the radius)
    const u = Math.cos(t) * d, v = (Math.sin(t) * d) / s;
    return [at[0] + u * ca - v * sa, at[1] + u * sa + v * ca];
  });
}

/**
 * A place shaped by the ways that meet in it: a straight side across each way, the way leaving through its middle,
 * and its corners between the ways at uneven reaches (two in each gap, three in a wide one; more uneven still when
 * uneven; one in a narrow gap). Each corner stands at least clear squares off the ways either side of it (their half
 * width and a little more), out to twice its reach at most. arms: the directions (radians) the ways leave C, two or
 * more; r: a stream. Returns [[x, y]], or null with fewer than two ways.
 */
export function placeBetween({ r, C, rad, arms, uneven = false, clear = 0.9 }) {
  // (ways leaving within a fifth of a right angle or so of one another count as one)
  const sorted = [];
  for (const a of (arms ?? []).filter(Number.isFinite).map((a) => ((a % TAU) + TAU) % TAU).sort((a, b) => a - b)) if (!sorted.length || a - sorted.at(-1) > 0.35) sorted.push(a);
  if (sorted.length > 1 && sorted[0] + TAU - sorted.at(-1) <= 0.35) sorted.pop();
  if (sorted.length < 2) return null;
  const out = [];
  sorted.forEach((a, k) => {
    const b = k + 1 < sorted.length ? sorted[k + 1] : sorted[0] + TAU, gap = b - a;
    // (a narrow gap, as at a fork, one corner at its middle)
    const at = gap > 2.2 ? [0.24, 0.5, 0.76] : gap > 0.9 ? [0.3, 0.7] : [0.5];
    for (const f of at) {
      const t = a + gap * (f + (at.length > 1 ? 1 : 0.3) * r.range(...(uneven ? [-0.08, 0.08] : [-0.05, 0.05])));
      // (far enough out that the ways either side pass it by clear, their roadway and a little more)
      const off = Math.min(t - a, b - t, Math.PI / 2), d = Math.min(rad * 2, Math.max(rad * r.range(...(uneven ? [0.78, 1.28] : [0.88, 1.2])), clear / Math.max(0.05, Math.sin(off))));
      out.push([r2(C[0] + Math.cos(t) * d), r2(C[1] + Math.sin(t) * d)]);
    }
  });
  return out;
}

/**
 * A square's shape: { kind, shape (a polygon), radial (whether streets should ring it) }.
 * r: a stream; C: its middle; angle: the main road's direction there (radians); rad: about how far it reaches from
 * its middle; fork: the roads fork there (a triangle is likely); kinds: the shapes to pick from; arms: the directions
 * (radians) the roads leave its middle, for a triangle's corners and a round or irregular square's; clear: how far
 * those corners keep off the roads, in squares.
 */
export function squareShape({ r, C, angle, rad, fork = false, kinds = SQUARE_SHAPES, arms = null, clear = 0.9 }) {
  const roll = r.next(), jit = Array.from({ length: 8 }, () => r.range(0.78, 1.18)), turn = r.range(-0.25, 0.25), long = r.range(1.9, 2.6);
  const pool = kinds.filter((k) => k !== "triangle" || fork);
  // A fork leans to a triangle; else each shape about as likely
  const leans = fork && pool.includes("triangle");
  const kind = leans && roll < 0.45 ? "triangle" : pool[Math.min(pool.length - 1, Math.floor((leans ? (roll - 0.45) / 0.55 : roll) * pool.length))] ?? "circle";
  const U = [Math.cos(angle), Math.sin(angle)], V = [-U[1], U[0]];
  const at = (u, v) => [r2(C[0] + U[0] * u + V[0] * v), r2(C[1] + U[1] * u + V[1] * v)];
  switch (kind) {
    case "rect": {
      const a = rad * 1.25, b = rad * 0.85;
      return { kind, shape: [at(-a, -b), at(a, -b), at(a, b), at(-a, b)], radial: true };
    }
    case "irregular": {
      // Its corners between its ways where they're known, at very uneven reaches, so no way runs into a corner
      const between = placeBetween({ r, C, rad, arms, uneven: true, clear });
      if (between) return { kind, shape: between, radial: true };
      // (else corners around it at uneven distances, a little off even spacing: never crossing, the angles in order)
      const n = 6 + Math.min(2, Math.floor(((jit[0] - 0.78) / 0.4) * 3)); // (six to eight corners)
      return { kind, shape: Array.from({ length: n }, (_, k) => { const a = angle + turn + ((k + (jit[k % 8] - 1) * 0.6) / n) * 2 * Math.PI, d = rad * jit[(k + 3) % 8]; return [r2(C[0] + Math.cos(a) * d), r2(C[1] + Math.sin(a) * d)]; }), radial: true };
    }
    case "triangle": {
      // A corner between each two of the three roads, so each road leaves through the middle of a side (without the
      // roads' directions: one side across the main road)
      const d = rad * 1.35;
      const sorted = Array.isArray(arms) && arms.length === 3 ? arms.map((a) => ((a % TAU) + TAU) % TAU).sort((a, b) => a - b) : null;
      const corners = sorted ? sorted.map((a, k) => { const b = k < 2 ? sorted[k + 1] : sorted[0] + TAU; return (a + b) / 2 + turn * 0.15; }) : [0, 1, 2].map((k) => angle + Math.PI + turn * 0.5 + (k * TAU) / 3);
      return { kind, shape: corners.map((a) => [r2(C[0] + Math.cos(a) * d), r2(C[1] + Math.sin(a) * d)]), radial: false };
    }
    case "street": {
      // The main road widened into a long market place
      const a = rad * long, b = rad * 0.62;
      return { kind, shape: [at(-a, -b), at(a, -b), at(a, b), at(-a, b)], radial: false };
    }
    default: {
      // A round place: shaped by its ways where they're known, else a soft round (never a perfect circle)
      const between = placeBetween({ r, C, rad, arms, clear });
      return { kind: "circle", shape: between ?? softRound({ r, C, rad, angle }), radial: true };
    }
  }
}
