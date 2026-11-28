/**
 * A cave of chambers and tunnels (plan design "chambers"): rounded chambers of different sizes spread over the area,
 * joined by winding tunnels (a tree of them, and a loop where there are five chambers or more), about a third of the
 * area open; a mouth from the chamber nearest an edge out past it, lit by daylight; pools in a chamber or two and a
 * stream along a tunnel; a raised ledge in a big chamber; stalagmite clusters (difficult ground, a column now and then
 * a wall); glowing fungus or crystals along the walls as lights. Squares are the plan's; from the stream given. Pure.
 */

import { bbox, pointInPolygon, distanceToPath } from "../geom.mjs";

/** The cave's shape: how much of the area its chambers and tunnels open (aimed for), a cell's squares, a tunnel's width; the most a chamber may lie from the side its mouth is asked for. */
export const CAVE = { open: 0.33, cell: 0.5, tunnel: [3, 3.8], tight: [1.8, 2.6], mouth: 3.2, chamber: [3, 6.5], reach: 14 };

/**
 * The cave's open cells and what's in it. poly: the area; f: the cave area ({ openness, light, water }); r: its
 * stream. Returns { open, x0, y0, cell, chambers: [{ c, rx, ry, rot, poly }], tunnels: [{ path, width }], mouth: {
 * path, at, dir } | null, items: [], notes: [] } (items: water, ledges as level and edge items, stalagmites as spire
 * props, their zones and columns' walls, glow patches and their lights, daylight at the mouth).
 */
export function layCave(poly, r, f = {}) {
  const [bx0, by0, bx1, by1] = bbox(poly), W = bx1 - bx0, H = by1 - by0, area = W * H;
  const target = (f.openness === "tight" ? 0.27 : f.openness === "open" ? 0.4 : CAVE.open);
  const inside = (p, m = 0) => p[0] > bx0 + m && p[1] > by0 + m && p[0] < bx1 - m && p[1] < by1 - m && pointInPolygon(p, poly);
  // Chambers: spread out, the first ones big; tried at a scale till the open share is near what's aimed for
  const blob = (c, rx, ry, rot, rr) => {
    const k = 18, ph = rr.next() * 6.283, amp = 0.12 + rr.next() * 0.12, pts = [];
    for (let i = 0; i < k; i++) {
      const a = (i / k) * 6.283, w = 1 + amp * Math.sin(2 * a + ph) + 0.6 * amp * Math.sin(3 * a + ph * 1.7) + (rr.next() - 0.5) * 0.12;
      const x = Math.cos(a) * rx * w, y = Math.sin(a) * ry * w;
      pts.push([c[0] + x * Math.cos(rot) - y * Math.sin(rot), c[1] + x * Math.sin(rot) + y * Math.cos(rot)]);
    }
    return pts;
  };
  // (too little open: more chambers; too much: smaller ones)
  let best = null, more = 1, scale = 1;
  for (let t = 0; t < 7; t++) {
    const rr = r.fork("chambers", t), want = Math.max(3, Math.min(16, Math.round((area / 260) * more)));
    const chambers = [];
    for (let k = 0; k < want * 25 && chambers.length < want; k++) {
      const big = chambers.length < Math.max(1, Math.round(want / 5));
      const rx = (big ? CAVE.chamber[1] : CAVE.chamber[0] + rr.next() * (CAVE.chamber[1] - CAVE.chamber[0])) * scale * (0.8 + rr.next() * 0.3), ry = rx * (0.6 + rr.next() * 0.4);
      const c = [bx0 + 2 + rx + rr.next() * Math.max(0, W - 4 - 2 * rx), by0 + 2 + ry + rr.next() * Math.max(0, H - 4 - 2 * ry)];
      if (!inside(c, 3)) continue;
      if (chambers.some((q) => Math.hypot(q.c[0] - c[0], q.c[1] - c[1]) < (Math.max(q.rx, q.ry) + Math.max(rx, ry)) * 0.85 + 1.5)) continue;
      const rot = rr.next() * Math.PI;
      chambers.push({ c, rx, ry, rot, poly: blob(c, rx, ry, rot, rr) });
    }
    if (chambers.length < 2) { scale *= 0.85; continue; }
    const one = carve(chambers, rr, scale);
    if (!best || Math.abs(one.share - target) < Math.abs(best.share - target)) best = { ...one, scale, chambers };
    if (Math.abs(one.share - target) < 0.04) break;
    if (one.share < target) more *= Math.min(1.8, target / Math.max(0.05, one.share)); else scale *= 0.88;
  }
  if (!best) return null;
  return dress(best);

  /** The tunnels and the mouth over the chambers, as cells, smoothed, the largest open part kept. */
  function carve(chambers, rr, scale) {
    // (a tree of tunnels by nearness, Prim's, and one more for a loop where there are five chambers or more)
    const d = (a, b) => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]);
    const links = [], inTree = new Set([0]);
    while (inTree.size < chambers.length) {
      let pick = null;
      for (const i of inTree) for (let j = 0; j < chambers.length; j++) if (!inTree.has(j) && (!pick || d(chambers[i], chambers[j]) < pick[2])) pick = [i, j, d(chambers[i], chambers[j])];
      links.push(pick); inTree.add(pick[1]);
    }
    if (chambers.length >= 5) {
      const extra = [];
      for (let i = 0; i < chambers.length; i++) for (let j = i + 1; j < chambers.length; j++) if (!links.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) extra.push([i, j, d(chambers[i], chambers[j])]);
      extra.sort((a, b) => a[2] - b[2]);
      if (extra[0]) links.push(extra[0]);
    }
    // (each tunnel winding: its middle pushed aside, a bend or two)
    const tunnels = links.map(([i, j]) => {
      const a = chambers[i].c, b = chambers[j].c, len = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      const path = [a];
      for (const t of [0.33, 0.66]) { const off = (rr.next() - 0.5) * Math.min(6, len * 0.3); path.push([a[0] + (b[0] - a[0]) * t + nx * off, a[1] + (b[1] - a[1]) * t + ny * off]); }
      path.push(b);
      // (wide enough for a Large creature, after the walls are smoothed, but in a tight cave)
      const [w0, w1] = f.openness === "tight" ? CAVE.tight : CAVE.tunnel;
      return { path, width: w0 + rr.next() * (w1 - w0), from: i, to: j };
    });
    // (the mouth: from the chamber nearest an edge, straight out past it)
    // (or, asked for a side, from the chamber nearest that side, when one is within CAVE.reach of it)
    const toSide = { w: (c) => c[0] - bx0, e: (c) => bx1 - c[0], n: (c) => c[1] - by0, s: (c) => by1 - c[1] };
    const want = toSide[f.mouth] && Math.min(...chambers.map((q) => toSide[f.mouth](q.c))) <= CAVE.reach ? toSide[f.mouth] : null;
    const edgeDist = want ?? ((c) => Math.min(c[0] - bx0, bx1 - c[0], c[1] - by0, by1 - c[1]));
    const mi = chambers.reduce((m, q, i) => (edgeDist(q.c) < edgeDist(chambers[m].c) ? i : m), 0), mc = chambers[mi].c;
    const dirs = [[mc[0] - bx0, [-1, 0], "w"], [bx1 - mc[0], [1, 0], "e"], [mc[1] - by0, [0, -1], "n"], [by1 - mc[1], [0, 1], "s"]].filter((d) => !want || d[2] === f.mouth).sort((a, b) => a[0] - b[0]);
    const dir = dirs[0][1], far = [mc[0] + dir[0] * (dirs[0][0] + 3), mc[1] + dir[1] * (dirs[0][0] + 3)];
    const mouth = { path: [mc, far], width: CAVE.mouth, dir, chamber: mi, at: [mc[0] + dir[0] * (dirs[0][0] - 1), mc[1] + dir[1] * (dirs[0][0] - 1)] };
    // Cells: open in a chamber or along a tunnel; the area's edge rock but at the mouth; then smoothed once
    const cell = CAVE.cell, m = 4, x0 = bx0 - m, y0 = by0 - m, nx = Math.ceil((W + 2 * m) / cell), ny = Math.ceil((H + 2 * m) / cell);
    let open = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => {
      const p = [x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell];
      if (distanceToPath(p, mouth.path) < mouth.width / 2) return true;
      if (!inside(p, 0.75)) return false;
      return chambers.some((q) => pointInPolygon(p, q.poly)) || tunnels.some((t) => distanceToPath(p, t.path) < t.width / 2);
    }));
    const keep = (i, j) => distanceToPath([x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell], mouth.path) < mouth.width / 2;
    for (let s = 0; s < 2; s++) {
      const next = open.map((row) => row.slice());
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        if (keep(i, j)) continue;
        let n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) n += open[j + dj][i + di] ? 1 : 0;
        if (open[j][i] && n <= 3) next[j][i] = false;
        else if (!open[j][i] && n >= 6 && inside([x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell], 0.75)) next[j][i] = true;
      }
      open = next;
    }
    // (only the part the mouth opens on)
    const seen = Array.from({ length: ny }, () => new Array(nx).fill(false));
    const s0 = [Math.floor((mc[0] - x0) / cell), Math.floor((mc[1] - y0) / cell)];
    if (open[s0[1]]?.[s0[0]]) {
      const st = [s0]; seen[s0[1]][s0[0]] = true;
      while (st.length) { const [a, b] = st.pop(); for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = a + da, e = b + db; if (c >= 0 && e >= 0 && c < nx && e < ny && open[e][c] && !seen[e][c]) { seen[e][c] = true; st.push([c, e]); } } }
    }
    open = seen;
    let n = 0, tot = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = [x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell]; if (inside(p)) { tot++; if (open[j][i]) n++; } }
    return { open, x0, y0, cell, tunnels, mouth, share: tot ? n / tot : 0 };
  }

  /** What's in the cave: water, a ledge, stalagmites, glow, daylight. */
  function dress(c) {
    const items = [], notes = [], rr = r.fork("dress");
    const isOpen = (p) => { const i = Math.floor((p[0] - c.x0) / c.cell), j = Math.floor((p[1] - c.y0) / c.cell); return !!c.open[j]?.[i]; };
    const clear = (p, rad) => { for (let a = 0; a < 8; a++) if (!isOpen([p[0] + Math.cos(a * 0.785) * rad, p[1] + Math.sin(a * 0.785) * rad])) return false; return isOpen(p); };
    const used = [];
    // (the open cells still one piece with a ring's cells taken out, and those within grow of it: room enough beside it)
    const whole = (ring, grow = 0) => {
      const ny = c.open.length, nx = c.open[0].length, loop = [...ring, ring[0]];
      const off = (i, j) => { const p = [c.x0 + (i + 0.5) * c.cell, c.y0 + (j + 0.5) * c.cell]; return pointInPolygon(p, ring) || (grow > 0 && distanceToPath(p, loop) < grow); };
      let start = null, total = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (c.open[j][i] && !off(i, j)) { total++; start ??= [i, j]; }
      if (!start) return false;
      const seen = new Set([`${start}`]), st = [start];
      while (st.length) { const [i, j] = st.pop(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj, k = `${a},${b}`; if (!seen.has(k) && c.open[b]?.[a] && !off(a, b)) { seen.add(k); st.push([a, b]); } } }
      return seen.size === total;
    };
    const free = (p, rad) => clear(p, rad) && !used.some((u) => Math.hypot(u[0] - p[0], u[1] - p[1]) < u[2] + rad) && Math.hypot(p[0] - c.mouth.at[0], p[1] - c.mouth.at[1]) > rad + 4;
    const chambers = c.chambers.map((q, i) => ({ ...q, i })).filter((q) => isOpen(q.c));
    const shuffled = (list) => rr.shuffle(list);
    const water = f.water ?? "pool";
    // Pools: in a chamber or two away from the mouth
    if (water === "pool" || water === "both") {
      // (a few spots tried in each chamber, smaller each time)
      const want = rr.chance(0.5) ? 2 : 1;
      let pools = 0;
      for (const q of shuffled(chambers.filter((q) => q.i !== c.mouth.chamber))) {
        if (pools >= want) break;
        for (let t = 0; t < 6; t++) {
          const rad = Math.min(q.rx, q.ry) * (0.45 - t * 0.04), p = [q.c[0] + (rr.next() - 0.5) * q.rx * 0.5, q.c[1] + (rr.next() - 0.5) * q.ry * 0.5];
          if (rad < 1.1 || !free(p, rad + 0.6)) continue;
          items.push({ kind: "water", id: `pool${pools + 1}`, class: "pond", poly: blob(p, rad * 1.15, rad, rr.next() * 3.14, rr) });
          used.push([...p, rad + 0.5]);
          pools++;
          break;
        }
      }
      if (!pools) notes.push("No chamber had room for a pool.");
    }
    // A stream: along the cave's longest wide tunnel
    if (water === "stream" || water === "both") {
      const t = c.tunnels.filter((t) => t.width >= 2).sort((a, b) => Math.hypot(b.path[3][0] - b.path[0][0], b.path[3][1] - b.path[0][1]) - Math.hypot(a.path[3][0] - a.path[0][0], a.path[3][1] - a.path[0][1]))[0];
      if (t) {
        const path = t.path.filter((p) => isOpen(p));
        if (path.length >= 2) { items.push({ kind: "water", id: "stream", class: "stream", path, width: Math.min(1, t.width * 0.35) }); for (const p of path) used.push([...p, 1]); }
      }
    }
    // A ledge: a raised shelf in the biggest chamber, ten feet up, its edge a cliff
    const big = chambers.filter((q) => q.i !== c.mouth.chamber && Math.min(q.rx, q.ry) >= 3.2).sort((a, b) => b.rx * b.ry - a.rx * a.ry)[0];
    if (big && rr.chance(0.75)) {
      const a = rr.next() * 6.283, off = [Math.cos(a) * big.rx * 0.45, Math.sin(a) * big.ry * 0.45], p = [big.c[0] + off[0], big.c[1] + off[1]];
      const rx = big.rx * 0.4, ry = big.ry * 0.4, ring = blob(p, rx, ry, a, rr);
      // (never across the way through: the floor around it still one piece)
      // (two squares between it and any wall, so a Large creature gets around it)
      if (ring.every((q) => clear(q, 0.8)) && !used.some((u) => Math.hypot(u[0] - p[0], u[1] - p[1]) < u[2] + Math.max(rx, ry)) && whole(ring, 1.1)) {
        const h = rr.chance(0.5) ? 10 : 5;
        // (sheer: climbed, at its edge's DC, not walked up)
        items.push({ kind: "level", id: "ledge", name: "Ledge", rings: [ring], elevation: h, style: "plateau", rock: "slate", bed: false, water: null, waterClass: null, within: null, sheer: true });
        // (an edge's high side on its left: the ring walked the other way around)
        items.push({ kind: "edge", id: "ledge/edge1", path: [...ring, ring[0]].reverse(), closed: true, drop: h, high: h, low: 0, style: "cliff", rock: "slate", bed: false, line: true, climbDC: h > 5 ? 15 : 10 });
        used.push([...p, Math.max(rx, ry) + 0.6]);
        notes.push(`A ledge ${h} feet up stands in the cave's biggest chamber.`);
      }
    }
    // Stalagmites: clusters in the chambers, difficult ground; a column (floor to ceiling) now and then, a wall
    let clusters = 0;
    for (const q of shuffled(chambers)) {
      if (clusters >= Math.max(2, Math.round(chambers.length * 0.6))) break;
      const p = [q.c[0] + (rr.next() - 0.5) * q.rx * 1.2, q.c[1] + (rr.next() - 0.5) * q.ry * 1.2], rad = 0.9 + rr.next() * 0.9;
      // (a square clear of the wall, which the smoothing rounds in)
      if (!free(p, rad + 1)) continue;
      const spires = [];
      for (let k = 0, n = 4 + rr.int(5); k < n; k++) { const a = rr.next() * 6.283, d = rr.next() * rad; spires.push({ x: p[0] + Math.cos(a) * d, y: p[1] + Math.sin(a) * d, s: 0.25 + rr.next() * 0.35 }); }
      const column = rr.chance(0.3);
      if (column) spires.push({ x: p[0], y: p[1], s: 0.7, column: true });
      for (const s of spires) items.push({ kind: "spire", id: `spire${items.length + 1}`, x: s.x, y: s.y, s: s.s, ...(s.column ? { column: true } : {}) });
      const zone = blob(p, rad + 0.8, rad + 0.8, 0, rr);
      items.push({ kind: "zone", id: `stalagmites${clusters + 1}`, class: "difficult", poly: zone, name: "Stalagmites", note: "Stalagmites: difficult terrain." });
      if (column) { const ring = Array.from({ length: 8 }, (_, i) => [p[0] + Math.cos(i * 0.785) * 0.55, p[1] + Math.sin(i * 0.785) * 0.55]); items.push({ kind: "rockwall", id: `column${clusters + 1}`, path: [...ring, ring[0]], closed: true }); }
      used.push([...p, rad + 0.6]);
      clusters++;
    }
    // Glow: fungus or crystals along the walls of some chambers, each patch a dim light
    const light = f.light ?? "none";
    if (light === "fungus" || light === "crystals") {
      let patches = 0;
      for (const q of shuffled(chambers)) {
        if (patches >= Math.max(3, Math.min(8, chambers.length))) break;
        // (a spot just inside the chamber's wall)
        for (let t = 0; t < 12; t++) {
          const a = rr.next() * 6.283, p = [q.c[0] + Math.cos(a) * q.rx * 0.8, q.c[1] + Math.sin(a) * q.ry * 0.8];
          if (!isOpen(p) || isOpen([p[0] + Math.cos(a) * 1.2, p[1] + Math.sin(a) * 1.2])) continue;
          // (a little in from the wall, so the rounded wall leaves it on the floor)
          p[0] -= Math.cos(a) * 0.7; p[1] -= Math.sin(a) * 0.7;
          if (!clear(p, 0.6) || used.some((u) => Math.hypot(u[0] - p[0], u[1] - p[1]) < u[2] + 0.5)) continue;
          items.push({ kind: "glow", id: `glow${patches + 1}`, class: light === "fungus" ? "fungus" : "crystal", x: p[0], y: p[1], rot: (a * 180) / Math.PI, s: 0.8 + rr.next() * 0.5 });
          items.push({ kind: "light", id: `glowlight${patches + 1}`, class: light === "fungus" ? "fungus" : "crystal", at: [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000], elevation: 0, prop: null });
          used.push([...p, 1]);
          patches++;
          break;
        }
      }
      if (patches) notes.push(`${light === "fungus" ? "Glowing fungus lights" : "Glowing crystals light"} the cave dimly in ${patches} ${patches > 1 ? "places" : "place"}.`);
    }
    // Daylight in at the mouth
    // (two squares in from the edge, so its light falls on the cave and not past the map)
    items.push({ kind: "light", id: "daylight", class: "daylight", at: [c.mouth.at[0] - c.mouth.dir[0] * 2, c.mouth.at[1] - c.mouth.dir[1] * 2].map((v) => Math.round(v * 1000) / 1000), elevation: 0, prop: null });
    items.push({ kind: "daylight", id: "mouth", at: c.mouth.at, dir: c.mouth.dir, width: c.mouth.width });
    const tunnels = c.tunnels.filter((t) => isOpen(t.path[0]) && isOpen(t.path.at(-1))).length;
    notes.unshift(`A cave of ${chambers.length} ${chambers.length === 1 ? "chamber" : "chambers"} joined by ${tunnels} ${tunnels === 1 ? "tunnel" : "tunnels"}, its mouth on the ${c.mouth.dir[0] < 0 ? "west" : c.mouth.dir[0] > 0 ? "east" : c.mouth.dir[1] < 0 ? "north" : "south"} edge, about ${Math.round(c.share * 100)}% of it open.`);
    return { open: c.open, x0: c.x0, y0: c.y0, cell: c.cell, chambers: c.chambers, tunnels: c.tunnels, mouth: c.mouth, share: c.share, items, notes };
  }
}
