/**
 * Tree trunks on a battle map (B12): each tree's trunk at the foot of its crown, painted on the ground with its roots,
 * and as walls on the scene: a large trunk stops movement and sight (a token can hide behind it), a smaller one stops
 * movement only. Pure; squares.
 */

/**
 * share: a trunk's width as a share of its crown's (a broadleaf's summer crown; a conifer's narrower); large: the
 * least trunk radius that stops sight, in squares (3 ft across); sides: the walls around a trunk; roots: how far roots
 * reach, in trunk radii.
 */
export const TRUNK = { share: { broad: 0.11, conifer: 0.08 }, large: 0.3, sides: 6, roots: 1.9 };

/** A tree's crown across in squares in summer, from its kind, size and scale (as the battle style draws it). */
export function summerCrown(t) {
  const k = Math.min(1, Math.max(0, t.s ?? 0.6));
  if (t.species === "bare") return 4 + 2.2 * k;
  return ({ large: 4, medium: 3, small: 2 }[t.size] ?? 4) * (0.85 + 0.3 * k);
}

/**
 * A tree's trunk: { r (radius, squares), large (it stops sight), tall (its crown is the upper canopy: a large trunk or
 * a large conifer; the rest are the lower) }.
 */
export function trunkOf(t) {
  const r = (summerCrown(t) * (t.species === "bare" ? TRUNK.share.broad : TRUNK.share.conifer)) / 2, large = r >= TRUNK.large;
  return { r: Math.round(r * 1000) / 1000, large, tall: large || (t.species !== "bare" && t.size === "large") };
}

/** A trunk's outline as a ring of TRUNK.sides points (squares), turned by the tree's own turn so rings don't line up. */
export function trunkRing(t) {
  const { r } = t.trunk ?? trunkOf(t), a0 = (((t.rot ?? 0) % 60) * Math.PI) / 180;
  return Array.from({ length: TRUNK.sides }, (_, k) => { const a = a0 + (k / TRUNK.sides) * 2 * Math.PI; return [t.x + Math.cos(a) * r, t.y + Math.sin(a) * r]; });
}
