/**
 * A settlement's ground (core/terrain.mjs, carried on the layout as L.ground: { cell, nx, ny, z, rise, steep }) as
 * the styles draw it: soft shading lit from the northwest, the slopes facing it lit and those turned away shaded,
 * and short hachures down the steep slopes, closer and darker the steeper. Pure canvas drawing: runs in the worker
 * and under node.
 */
import { hashAt } from "../core/rng.mjs";

/** The ground's height at (x, y) in squares, from its cells. */
export function groundAt(G, x, y) {
  const fx = Math.max(0, Math.min(G.nx - 1.0001, x / G.cell)), fy = Math.max(0, Math.min(G.ny - 1.0001, y / G.cell));
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, z = G.z, n = G.nx;
  return z[j * n + i] * (1 - u) * (1 - v) + z[j * n + i + 1] * u * (1 - v) + z[(j + 1) * n + i] * (1 - u) * v + z[(j + 1) * n + i + 1] * u * v;
}
/** Its fall at (x, y): [dh/dx, dh/dy] in feet a square. */
export const groundGrad = (G, x, y) => [(groundAt(G, x + 1, y) - groundAt(G, x - 1, y)) / 2, (groundAt(G, x, y + 1) - groundAt(G, x, y - 1)) / 2];

/** The light the shading takes: from the northwest, as the hills' relief is lit. */
const SUN = [-0.62, -0.78];

/**
 * Shades the ground over what's painted so far. opts: { X, Y, pp, x0, y0, w, h (the tile in squares), shade, light
 * (rgb arrays), most (the strongest alpha) }.
 */
export function shadeGround(g, G, { X, Y, pp, x0, y0, w, h, shade = [40, 34, 60], light = [255, 248, 228], most = 0.22 }) {
  if (!G || !(G.rise > 0) || typeof OffscreenCanvas === "undefined") return;
  const i0 = Math.max(0, Math.floor(x0 / G.cell) - 1), j0 = Math.max(0, Math.floor(y0 / G.cell) - 1);
  const i1 = Math.min(G.nx - 1, Math.ceil((x0 + w) / G.cell) + 1), j1 = Math.min(G.ny - 1, Math.ceil((y0 + h) / G.cell) + 1);
  const cw = i1 - i0 + 1, ch = j1 - j0 + 1;
  if (cw < 2 || ch < 2) return;
  const dark = new OffscreenCanvas(cw, ch), lit = new OffscreenCanvas(cw, ch);
  const dd = dark.getContext("2d").createImageData(cw, ch), ld = lit.getContext("2d").createImageData(cw, ch);
  // (a slope's light by how square it is to the sun, as relief shading does; strength by the ground's rise, so gentle
  // ground stays faint)
  const k = Math.min(1, G.rise / 40);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = i * G.cell, y = j * G.cell, [gx, gy] = groundGrad(G, x, y);
    // (full strength at a rise of 2 feet a square toward or away from the sun)
    const t = Math.max(-1, Math.min(1, (gx * SUN[0] + gy * SUN[1]) / 2)) * k;
    const p = ((j - j0) * cw + (i - i0)) * 4;
    if (t > 0) { dd.data[p] = shade[0]; dd.data[p + 1] = shade[1]; dd.data[p + 2] = shade[2]; dd.data[p + 3] = Math.round(255 * most * t); }
    else if (t < 0) { ld.data[p] = light[0]; ld.data[p + 1] = light[1]; ld.data[p + 2] = light[2]; ld.data[p + 3] = Math.round(255 * most * 0.7 * -t); }
  }
  dark.getContext("2d").putImageData(dd, 0, 0); lit.getContext("2d").putImageData(ld, 0, 0);
  g.save();
  g.imageSmoothingEnabled = true; if ("imageSmoothingQuality" in g) g.imageSmoothingQuality = "high";
  // (each cell's value at its corner point: the picture laid half a cell back so the corners land on the points)
  const ax = X((i0 - 0.5) * G.cell), ay = Y((j0 - 0.5) * G.cell), aw = cw * G.cell * pp, ah = ch * G.cell * pp;
  g.drawImage(dark, ax, ay, aw, ah);
  g.drawImage(lit, ax, ay, aw, ah);
  g.restore();
}

/**
 * Hachures down the steep slopes: rows of short strokes along the fall line, one row hanging from each contour (every
 * few feet of height), each stroke reaching about halfway to the next contour, so they close up and darken as the slope
 * steepens. opts: { X, Y, pp, x0, y0, w, h, color (rgb array) }.
 */
export function hachureGround(g, G, { X, Y, pp, x0, y0, w, h, color = [60, 48, 36] }) {
  if (!G || !(G.rise > 0)) return;
  const steep = G.steep ?? 3, step = 0.45, gap = 6; // (a lattice point every half square or so; a row every 6 feet)
  g.save();
  g.lineCap = "round";
  // (the lattice anchored to the map, so tiles agree)
  for (let ly = Math.floor((y0 - 2) / step) * step; ly <= y0 + h + 2; ly += step) for (let lx = Math.floor((x0 - 2) / step) * step; lx <= x0 + w + 2; lx += step) {
    // (each lattice point nudged by a hash of where it is, so the strokes don't stand in rows, and tiles still agree)
    const i = Math.round(lx / step), j = Math.round(ly / step), x = lx + (hashAt(i, j, 1) - 0.5) * step * 0.8, y = ly + (hashAt(i, j, 2) - 0.5) * step * 0.8;
    const [gx, gy] = groundGrad(G, x, y), s = Math.hypot(gx, gy);
    if (s < steep) continue;
    // (just below a contour: within one lattice step of it, in height)
    const z = groundAt(G, x, y), f = z / gap - Math.floor(z / gap);
    if (f > (s * step) / gap) continue;
    const t = Math.min(1, (s - steep) / (steep * 1.5));
    const ux = -gx / s, uy = -gy / s, L = Math.max(0.25, Math.min(1, (0.55 * gap) / s));
    g.strokeStyle = `rgba(${color[0]},${color[1]},${color[2]},${(0.22 + 0.33 * t).toFixed(3)})`;
    g.lineWidth = Math.max(1, pp * (0.035 + 0.03 * t));
    g.beginPath(); g.moveTo(X(x), Y(y)); g.lineTo(X(x + ux * L), Y(y + uy * L)); g.stroke();
  }
  g.restore();
}
