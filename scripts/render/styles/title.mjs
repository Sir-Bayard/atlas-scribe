/**
 * A dressed map's corners and its title: where the compass rose, the scale bar and the cartouche go (the emptiest
 * corners), and the cartouche with the map's name, painted as a tile of its own over the map so the GM can show it to
 * the players when ready.
 */
import { PALETTE, SEASON, INK } from "./palette.mjs";
import { titleBoxOf, notableKeyOf } from "../../core/dressing.mjs";

export { cornersOf } from "../../core/dressing.mjs";

/**
 * Where a dressed map's cartouche goes, for a tile of its own over the map (hidden until the GM shows it): { x, y, w, h,
 * font } in squares (x, y its top left; font the letters' height), or null for a map that isn't dressed or has no
 * name. measure(text, fontSquares): the text's width in squares, as the page will draw it.
 */
export function titleBox(L, measure) {
  return titleBoxOf(L, measure);
}

/** Paints the cartouche into its own canvas (g), box from titleBox, at pp pixels a square. */
export function paintTitle(g, L, box, pp) {
  const P = L.style === "ink" ? INK : { ...PALETTE, ...(SEASON[L.season] ?? {}) };
  const ink = (a = 1) => `rgba(${P.ink.join(",")},${a})`, paper = (a = 1) => `rgba(${P.paper.join(",")},${a})`;
  const { w, h, unit, font } = box;
  g.fillStyle = paper(0.92); g.fillRect(0, 0, w * pp, h * pp);
  g.strokeStyle = ink(0.9); g.lineWidth = Math.max(1, pp * 0.06); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w * pp - g.lineWidth, h * pp - g.lineWidth);
  g.lineWidth = Math.max(1, pp * 0.025); g.strokeRect(unit * 0.6 * pp, unit * 0.6 * pp, (w - unit * 1.2) * pp, (h - unit * 1.2) * pp);
  // (a blank shield, its arms left for the GM)
  if (box.arms) {
    const { x, y, w: aw, h: ah } = box.arms, X = (v) => (x + v * aw) * pp, Y = (v) => (y + v * ah) * pp;
    g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(1), Y(0)); g.lineTo(X(1), Y(0.55));
    g.quadraticCurveTo(X(1), Y(0.86), X(0.5), Y(1)); g.quadraticCurveTo(X(0), Y(0.86), X(0), Y(0.55)); g.closePath();
    g.fillStyle = paper(1); g.fill(); g.strokeStyle = ink(0.85); g.lineWidth = Math.max(1, pp * 0.05); g.stroke();
  }
  g.fillStyle = ink(0.92); g.font = `italic ${Math.max(4, Math.round(font * pp))}px serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(L.title, (box.text?.x ?? w / 2) * pp, (h / 2 + unit * 0.2) * pp);
}

/**
 * Where the key to a settlement's notable buildings goes, for a tile of its own (hidden until the GM shows it), as
 * notableKeyOf gives it (null with none to list). measure(text, fontSquares): the text's width as the page draws it.
 */
export function notableKey(L, measure) {
  return notableKeyOf(L, measure);
}

/** Paints the key to a settlement's notable buildings into its own canvas (g), box from notableKey, at pp pixels a square. */
export function paintNotableKey(g, L, box, pp) {
  const P = L.style === "ink" ? INK : { ...PALETTE, ...(SEASON[L.season] ?? {}) };
  const ink = (a = 1) => `rgba(${P.ink.join(",")},${a})`, paper = (a = 1) => `rgba(${P.paper.join(",")},${a})`;
  const { w, h, unit, font, row, pad, head, rows, colW, entries } = box;
  g.fillStyle = paper(0.92); g.fillRect(0, 0, w * pp, h * pp);
  g.strokeStyle = ink(0.9); g.lineWidth = Math.max(1, pp * 0.05); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w * pp - g.lineWidth, h * pp - g.lineWidth);
  g.fillStyle = ink(0.92); g.textBaseline = "middle";
  g.font = `italic ${Math.max(4, Math.round(font * 1.25 * pp))}px serif`; g.textAlign = "center";
  g.fillText("Key", (w / 2) * pp, (pad * 0.6 + head / 2) * pp);
  g.strokeStyle = ink(0.5); g.lineWidth = Math.max(1, pp * 0.02);
  g.beginPath(); g.moveTo(pad * pp, (pad * 0.6 + head) * pp); g.lineTo((w - pad) * pp, (pad * 0.6 + head) * pp); g.stroke();
  g.font = `${Math.max(4, Math.round(font * pp))}px serif`; g.textAlign = "left";
  entries.forEach((e, i) => {
    const col = Math.floor(i / rows), r = i % rows;
    g.fillText(`${e.n}. ${e.text}`, (pad + col * colW) * pp, (pad * 0.6 + head + unit * 0.4 + (r + 0.5) * row) * pp);
  });
}
