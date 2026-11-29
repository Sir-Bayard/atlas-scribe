/**
 * A designed dungeon's GM reference picture: each level drawn in the sketch's plain colors, its rooms
 * numbered as the key numbers them (core/key.mjs), its traps in red, secret doors in magenta, shifting doors in purple, locked doors in orange,
 * levers in teal, stairs and pits in blue; the levels side by side on one sheet with a line from each stair or pit to
 * where it comes down, and under them a side view of the levels and what joins them. Never the scene's picture: it
 * goes in the GM's journal. Squares are the layout's.
 */

import { paint as paintSketch } from "./styles/sketch.mjs";
import { levelView } from "./styles/battle.mjs";

/** The sheet's longest side at most, in pixels, and a square's pixels at most. */
export const KEY_PICTURE = { side: 2400, pp: 22, head: 34, gap: 40 };

/**
 * The picture drawn on a canvas made by make(w, h) (an OffscreenCanvas, or node's): { canvas, width, height,
 * panels: [{ floor, x, y, pp }] }.
 */
export function paintKey(L, key, make, { side = KEY_PICTURE.side } = {}) {
  const [W, H] = L.size.squares, n = key.floors.length;
  const cols = n <= 3 ? n : 2, rows = Math.ceil(n / cols);
  const { head, gap } = KEY_PICTURE;
  const sideH = n > 1 ? 50 + 46 * n : 0, arcs = n > 1 ? 70 : 0;
  const pp = Math.max(4, Math.min(KEY_PICTURE.pp, Math.floor((side - gap * (cols + 1)) / (cols * W)), Math.floor((side - arcs - sideH - gap * (rows + 1) - head * rows) / (rows * H))));
  const width = Math.round(gap * (cols + 1) + cols * W * pp), height = Math.round(arcs + gap * (rows + 1) + rows * (H * pp + head) + sideH);
  const canvas = make(width, height), g = canvas.getContext("2d");
  g.fillStyle = "rgb(246,242,232)"; g.fillRect(0, 0, width, height);
  const font = (px, bold = true) => `${bold ? "bold " : ""}${Math.round(px)}px sans-serif`;
  const panels = key.floors.map((f, k) => ({ floor: f.floor, x: gap + (k % cols) * (W * pp + gap), y: arcs + gap + Math.floor(k / cols) * (H * pp + head + gap) + head, pp }));
  key.floors.forEach((f, k) => {
    const P = panels[k], view = levelView(L, f.floor);
    g.save(); g.translate(P.x, P.y); g.beginPath(); g.rect(0, 0, W * pp, H * pp); g.clip();
    paintSketch({ g, W: W * pp, H: H * pp, x0: 0, y0: 0, pp, layout: view });
    const X = (x) => x * pp, Y = (y) => y * pp;
    const line = (a, b, color, w) => { g.strokeStyle = color; g.lineWidth = Math.max(2, w * pp); g.lineCap = "butt"; g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke(); };
    const tag = (at, text, fill, ink = "#fff") => { const r = Math.max(8, 0.42 * pp) * (text.length > 2 ? 1.3 : 1); g.fillStyle = fill; g.beginPath(); g.arc(X(at[0]), Y(at[1]), r, 0, 2 * Math.PI); g.fill(); g.fillStyle = ink; g.font = font(r * (text.length > 2 ? 0.95 : 1.15)); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, X(at[0]), Y(at[1]) + 1); };
    // (traps: a red wash and outline, a T; secret doors magenta, an S; shifting doors purple, A or B; locked doors orange; levers teal)
    for (const t of f.traps) {
      g.fillStyle = "rgba(200,30,30,0.28)"; g.strokeStyle = "rgb(190,20,20)"; g.lineWidth = Math.max(2, 0.08 * pp);
      g.beginPath(); t.poly.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.fill(); g.stroke();
      tag(t.at, t.trap === "portal" || t.trap === "teleport" ? "P" : "T", "rgb(190,20,20)");
    }
    for (const s of f.secrets) { line(s.a, s.b, "rgb(200,0,180)", 0.3); tag([s.at[0], s.at[1]], "S", "rgb(200,0,180)"); }
    for (const s of f.shifts ?? []) { line(s.a, s.b, "rgb(110,60,170)", 0.3); tag([s.at[0], s.at[1]], s.group, "rgb(110,60,170)"); }
    for (const l of f.locks) line(l.a, l.b, "rgb(230,120,0)", 0.3);
    for (const l of f.levers) { line(l.a, l.b, "rgb(0,140,140)", 0.25); tag([l.at[0], l.at[1]], "L", "rgb(0,140,140)"); }
    // (a stair or pit: v, and where it comes down when that's on another row of the sheet)
    const next = panels[k + 1], sameRow = next && next.y === P.y && key.floors[k + 1]?.area === f.area;
    for (const s of [...f.stairs, ...f.drops]) tag(s.at, sameRow || !s.to ? "v" : `v${s.to.n}`, "rgb(30,80,200)");
    // (the rooms' numbers, over everything)
    for (const q of f.rooms) tag(q.at, String(q.n), "rgb(20,20,24)");
    g.restore();
    g.fillStyle = "rgb(30,28,26)"; g.font = font(head * 0.6); g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.fillText(n > 1 ? f.name : "GM Key", P.x, P.y - head * 0.3);
    g.strokeStyle = "rgb(30,28,26)"; g.lineWidth = 2; g.strokeRect(P.x, P.y, W * pp, H * pp);
  });
  // An arrow from each stair (solid) or pit (dashed) arching over the sheet to where it comes down on the next level
  key.floors.forEach((f, k) => {
    const a = panels[k], b = panels[k + 1];
    // (on one row only, the same dungeon's next level: across rows the stair's tag names its room instead)
    if (!b || b.y !== a.y || key.floors[k + 1].area !== f.area) return;
    for (const [list, dash] of [[f.stairs, []], [f.drops, [10, 6]]]) for (const s of list) {
      const x1 = a.x + s.at[0] * pp, y1 = a.y + s.at[1] * pp, x2 = b.x + s.at[0] * pp, y2 = b.y + s.at[1] * pp, top = Math.min(a.y, b.y) - head, peak = Math.max(8, top - arcs - gap * 0.5 + 14), up = (peak - 0.125 * (y1 + y2)) / 0.75;
      g.setLineDash(dash); g.strokeStyle = "rgba(30,80,200,0.7)"; g.lineWidth = 3;
      const end = y2 - Math.max(8, 0.42 * pp) - 6;
      g.beginPath(); g.moveTo(x1, y1); g.bezierCurveTo(x1, up, x2, up, x2, end - 4); g.stroke(); g.setLineDash([]);
      g.fillStyle = "rgba(30,80,200,0.9)"; g.beginPath(); g.moveTo(x2 - 7, end - 12); g.lineTo(x2 + 7, end - 12); g.lineTo(x2, end); g.closePath(); g.fill();
    }
  });
  // A side view: each level a band, its stairs a solid line down, its pits a dashed one, where they lie across
  if (n > 1 && new Set(key.floors.map((f) => f.area)).size === 1) {
    const top = height - sideH + 20, left = gap, w = width - 2 * gap, band = 46;
    g.fillStyle = "rgb(30,28,26)"; g.font = font(18); g.textAlign = "left"; g.fillText("Side View", left, top);
    key.floors.forEach((f, k) => {
      const y = top + 14 + k * band;
      g.fillStyle = k % 2 ? "rgb(214,206,190)" : "rgb(226,218,202)"; g.fillRect(left, y, w, band - 10);
      g.fillStyle = "rgb(30,28,26)"; g.font = font(14); g.fillText(f.name, left + 8, y + 22);
    });
    key.floors.forEach((f, k) => {
      if (k === n - 1) return;
      const y1 = top + 14 + k * band + (band - 10) / 2, y2 = y1 + band;
      for (const [list, dash] of [[f.stairs, []], [f.drops, [6, 5]]]) for (const s of list) {
        const x = left + (s.at[0] / W) * w;
        g.setLineDash(dash); g.strokeStyle = "rgb(30,80,200)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y1); g.lineTo(x, y2); g.stroke(); g.setLineDash([]);
        g.fillStyle = "rgb(30,80,200)"; g.beginPath(); g.moveTo(x - 6, y2 - 8); g.lineTo(x + 6, y2 - 8); g.lineTo(x, y2); g.closePath(); g.fill();
      }
    });
  }
  return { canvas, width, height, panels };
}
