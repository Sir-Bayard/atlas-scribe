/**
 * A boat or ship from above in plain shapes, for a style with no art for it: the hull pointed at its bow and squared at
 * its stern, a ship's deck inset with its planks, its masts with their yards and furled sails across, a hatch; a
 * rowboat's thwarts. Drawn about the origin of g (already moved to the prop and turned to it), its bow toward +y as the
 * styles' headings run. w, L: its beam and length in squares; pp: pixels a square; look: { hull, deck, ink, sail, line }.
 */
export function paintHull(g, { w, L, pp, ship, look }) {
  const hw = (w / 2) * pp, hl = (L / 2) * pp;
  const outline = () => {
    g.beginPath();
    g.moveTo(0, hl);
    g.bezierCurveTo(hw * 0.95, hl * 0.62, hw * 1.02, -hl * 0.35, hw * 0.8, -hl);
    g.lineTo(-hw * 0.8, -hl);
    g.bezierCurveTo(-hw * 1.02, -hl * 0.35, -hw * 0.95, hl * 0.62, 0, hl);
    g.closePath();
  };
  g.fillStyle = look.hull; g.strokeStyle = look.ink; g.lineWidth = Math.max(1, pp * 0.025);
  outline(); g.fill(); g.stroke();
  g.save(); outline(); g.clip();
  if (ship) {
    // (the deck inside the bulwark, planked fore and aft)
    const dw = hw * 0.74;
    g.fillStyle = look.deck;
    g.beginPath(); g.moveTo(0, hl * 0.86); g.bezierCurveTo(dw * 0.95, hl * 0.55, dw, -hl * 0.35, dw * 0.8, -hl * 0.9); g.lineTo(-dw * 0.8, -hl * 0.9); g.bezierCurveTo(-dw, -hl * 0.35, -dw * 0.95, hl * 0.55, 0, hl * 0.86); g.closePath(); g.fill();
    g.strokeStyle = look.line; g.lineWidth = Math.max(0.5, pp * 0.01);
    for (let x = -dw * 0.75; x <= dw * 0.75 + 1e-6; x += dw * 0.25) { g.beginPath(); g.moveTo(x, -hl); g.lineTo(x, hl); g.stroke(); }
    // (a hatch amidships, a raised stern deck)
    g.fillStyle = look.hull; g.fillRect(-hw * 0.22, -hl * 0.12, hw * 0.44, hl * 0.18);
    g.fillRect(-hw * 0.8, -hl, hw * 1.6, hl * 0.22);
    g.restore();
    // (its masts, a yard and furled sail across each, the foremast forward)
    for (const [y, span] of [[0.42, 1.25], [-0.02, 1.4], [-0.5, 1.0]]) {
      g.fillStyle = look.sail; g.strokeStyle = look.ink; g.lineWidth = Math.max(1, pp * 0.02);
      g.beginPath(); g.rect(-hw * span, hl * y - pp * 0.05, hw * span * 2, pp * 0.1); g.fill(); g.stroke();
      g.fillStyle = look.ink; g.beginPath(); g.arc(0, hl * y, Math.max(1, pp * 0.06), 0, 2 * Math.PI); g.fill();
    }
    // (the bowsprit)
    g.strokeStyle = look.ink; g.lineWidth = Math.max(1, pp * 0.03); g.beginPath(); g.moveTo(0, hl * 0.9); g.lineTo(0, hl * 1.18); g.stroke();
  } else {
    g.strokeStyle = look.ink; g.lineWidth = Math.max(1, pp * 0.02);
    for (const y of [0.35, -0.05, -0.45]) { g.beginPath(); g.moveTo(-hw, hl * y); g.lineTo(hw, hl * y); g.stroke(); }
    g.restore();
  }
}
