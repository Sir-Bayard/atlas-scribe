/**
 * A Quick Start coast's bends: how far a shore line lies off its straight line at each point along it, so a coast
 * swings in bays and headlands rather than running as one straight diagonal. Pure. Numbers are in squares.
 */

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A coast's bends, as shares of its scale: the long swing's reach and length, the shorter swing's reach and length, and
 * the farthest a bay comes in toward the land away from the place (headlands reach out farther than bays reach in). */
export const SHORE_BENDS = { reach: [0.22, 0.35], length: [2.4, 3.4], small: [0.06, 0.1], smallLength: [0.6, 0.9], inland: 0.18 };

/**
 * The bends of a shore line: a function of s (squares along the line from its middle) giving how far off the straight
 * line the shore lies, toward the water positive. r: a stream (six draws); scale: the size of the place it fronts
 * (a city's radius, a town's reach); keep: how far either way of the middle the shore never comes in toward the land
 * (the place stands there), easing to SHORE_BENDS.inland of its scale over half as far again; out: the farthest it goes
 * toward the water.
 */
export function shoreBends(r, { scale, keep, out = Infinity }) {
  const B = SHORE_BENDS, TAU = 2 * Math.PI;
  const a1 = scale * r.range(...B.reach), l1 = scale * r.range(...B.length), p1 = r.range(0, TAU);
  const a2 = scale * r.range(...B.small), l2 = scale * r.range(...B.smallLength), p2 = r.range(0, TAU);
  return (s) => {
    const bend = a1 * Math.sin((TAU * s) / l1 + p1) + a2 * Math.sin((TAU * s) / l2 + p2);
    const inward = SHORE_BENDS.inland * scale * smooth(keep, keep * 1.5, Math.abs(s));
    return Math.min(out, Math.max(-inward, bend));
  };
}
