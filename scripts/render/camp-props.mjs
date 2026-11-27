/**
 * A camp's things from above in plain shapes, for a style with no art for them at a settlement's scale: a tent as its
 * cloth square with the ridge across, a fire as embers in a ring of stones, a brazier's coals in its iron bowl, a horse
 * as its body along its heading. props: the layout's prop items of those classes; X, Y: squares to pixels; pp: pixels
 * a square; look: { ink, cloths (a few colors, by the tent's variant), fire, stone, iron, horse }.
 */
export const CAMP_PROPS = new Set(["tent", "campfire", "brazier", "horse"]);

export function paintCampProps(g, props, { X, Y, pp, look }) {
  const line = Math.max(1, pp * 0.02);
  for (const p of props) {
    if (!CAMP_PROPS.has(p.class)) continue;
    g.save(); g.translate(X(p.x), Y(p.y)); g.rotate(((p.rot ?? 0) * Math.PI) / 180);
    g.strokeStyle = look.ink; g.lineWidth = line;
    if (p.class === "tent") {
      const s = 0.6 * (p.scale ?? 1) * pp, cloth = look.cloths[Math.abs(p.variant ?? 0) % look.cloths.length];
      g.fillStyle = cloth; g.beginPath(); g.rect(-s / 2, -s * 0.42, s, s * 0.84); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-s / 2, 0); g.lineTo(s / 2, 0); g.stroke();
    } else if (p.class === "campfire") {
      g.fillStyle = look.stone; g.beginPath(); g.arc(0, 0, 0.16 * pp, 0, 2 * Math.PI); g.fill(); g.stroke();
      g.fillStyle = look.fire; g.beginPath(); g.arc(0, 0, 0.09 * pp, 0, 2 * Math.PI); g.fill();
    } else if (p.class === "brazier") {
      g.fillStyle = look.iron; g.beginPath(); g.arc(0, 0, 0.11 * pp, 0, 2 * Math.PI); g.fill();
      g.fillStyle = look.fire; g.beginPath(); g.arc(0, 0, 0.06 * pp, 0, 2 * Math.PI); g.fill();
    } else if (p.class === "horse") {
      g.fillStyle = look.horse; g.beginPath(); g.ellipse(0, 0, 0.1 * pp, 0.24 * pp, 0, 0, 2 * Math.PI); g.fill(); g.stroke();
      g.beginPath(); g.ellipse(0, 0.27 * pp, 0.05 * pp, 0.08 * pp, 0, 0, 2 * Math.PI); g.fill();
    }
    g.restore();
  }
}
