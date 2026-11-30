// One step of making a plan from Quick Start's choices (quick.mjs, quickPlan): ctx holds what the steps share.
import { add, clipToMap, dirOf, distToPath, mul, outline, r1, wander } from "../quick.mjs";
import { bandAround, ringFields } from "../countryside.mjs";
import { bands, difference, offset } from "../lots/poly.mjs";
import { rng } from "../rng.mjs";
import { farmForm, FARM_YARD } from "../layout/settlement.mjs";

/** A polygon's signed area (its sign: which way it's wound). */
const signed = (poly) => poly.reduce((t, p, i) => { const q = poly[(i + 1) % poly.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/**
 * Farmsteads beside the roads, beyond the districts
 */
export function farmsAndFields(ctx) {
  const { C, H, S, W, arms, choices, clearOf, cluster, compass, features, r, roadHalf, roads } = ctx;
  const farmish = choices.surroundings === "farmland" || choices.surroundings === "mixed";
  const woodish = choices.surroundings === "woodland" || choices.surroundings === "mixed"; ctx.woodish = woodish;
  const [f0, f1] = S.farms;
  const farmsWanted = choices.surroundings === "open" ? r.int(2) : farmish ? f0 + r.int(f1 - f0 + 1) : r.int(2);
  const farms = []; ctx.farms = farms;
  const yards = rng(ctx.seed, "quick", "farm-yards");
  for (let t = 0; t < 200 && farms.length < farmsWanted; t++) {
    const rd = r.pick(roads);
    const i = 1 + r.int(rd.path.length - 1);
    const a = rd.path[i - 1], b = rd.path[i], k = r.next();
    const on = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1;
    const side = (r.chance(0.5) ? 1 : -1) * (roadHalf(rd) + r.range(3.5, 5));
    const size = 4.6, rot = Math.round(r.range(-15, 15));
    // (its yard a little wider or narrower, deeper or shallower than another's, from a stream of its own; a bigger one
    // set back as far again as it's bigger, so its corners keep as clear of the road)
    const w = yards.range(...FARM_YARD.wide), dp = yards.range(...FARM_YARD.deep);
    const c = add(on, mul([-d[1] / l, d[0] / l], side + Math.sign(side) * Math.max(0, Math.max(w, dp) - size) * 0.7));
    // (its corners, the middles of its sides and its center: a bending river or stream can pass between corners)
    const corners = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([x, y]) => add(c, [(x * w) / 2, (y * dp) / 2]));
    // (a little farther off the roads, so a building at the yard's edge, turned with it, stays off the road too)
    if (![c, ...corners].every((p) => clearOf(p, 1.2) && roads.every((rd2) => distToPath(p, rd2.path) > roadHalf(rd2) + 1.6))) continue;
    if (farms.some((f) => Math.hypot(f.c[0] - c[0], f.c[1] - c[1]) < size * 2)) continue;
    farms.push({ c, size, w, dp, rot });
  }
  // (each its form, from a stream of its own: settlement.mjs)
  const fr = rng(ctx.seed, "quick", "farm-forms");
  farms.forEach((f, n) => features.push({ id: `farm-${n + 1}`, type: "area", class: "farmstead", form: farmForm(fr.next()), shape: { rect: [r1(f.c[0] - f.w / 2), r1(f.c[1] - f.dp / 2), r1(f.c[0] + f.w / 2), r1(f.c[1] + f.dp / 2)] }, rot: f.rot }));

  // Field systems in some of the wedges between the roads leaving the center; the layout keeps them off roads, water,
  // farmyards and a ragged margin around the districts. Farmland runs to the map's edge; mixed country has fields
  // around the village and rough ground beyond
  const fields = [];
  if (choices.surroundings !== "open") {
    // The lines the wedges lie between: each road leaving the center, and a wandering line through a wide gap
    const angleOf = (path) => { const e = path[path.length - 1]; return Math.atan2(e[1] - C[1], e[0] - C[0]); };
    const lines = arms.map((path) => ({ path, a: angleOf(path) })).sort((x, y) => x.a - y.a);
    const withSplits = [];
    lines.forEach((l, i) => {
      withSplits.push(l);
      const next = i + 1 < lines.length ? lines[i + 1].a : lines[0].a + 2 * Math.PI;
      if (next - l.a > (140 * Math.PI) / 180) {
        const mid = (l.a + next) / 2;
        withSplits.push({ path: wander(r, C, [Math.cos(mid), Math.sin(mid)], W, H, { step: r.range(6, 9), amp: r.range(1.5, 3) }), a: mid });
      }
    });
    const extent = Math.max(...cluster.flat().map((p) => Math.hypot(p[0] - C[0], p[1] - C[1])));
    /** A line from the center cut off at distance R. */
    const upTo = (path, R) => {
      const out = [path[0]];
      for (let i = 1; i < path.length; i++) {
        const p = path[i], q = path[i - 1], d = Math.hypot(p[0] - C[0], p[1] - C[1]);
        if (d <= R) { out.push(p); continue; }
        const dq = Math.hypot(q[0] - C[0], q[1] - C[1]), t = (R - dq) / (d - dq || 1);
        out.push([q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t]);
        break;
      }
      return out;
    };
    const used = new Set();
    // Which wedges stay rough grass: in farmland one (when there are three or more), in mixed country about half (but
    // never all), in woodland nearly all (a clearing's field now and then)
    const rough = choices.surroundings === "farmland" ? (withSplits.length >= 3 ? r.int(withSplits.length) : -1) : -1;
    const keepAtLeast = choices.surroundings === "mixed" ? r.int(withSplits.length) : -1;
    // Each stretch in bands out from the place (countryside.mjs): a town's small hedged closes by it, open strip fields
    // beyond, then farms to the map's edge in farmland or rough pasture and commons in mixed country; a village's
    // strips, then the rest. A stretch left rough is commons (a town's past its closes), and in woodland a town keeps
    // its closes and a village its grazing
    const town = choices.size === "town", landSeed = rng(ctx.seed, "quick", "land-use").int(2 ** 31);
    const bandRings = town ? [bandAround(cluster, 12, landSeed, "closes"), bandAround(cluster, 24, landSeed, "strips")] : [bandAround(cluster, 16, landSeed, "strips")];
    const outer = { farmland: "farms", mixed: "pasture" }[choices.surroundings] ?? null;
    const USES = town ? [["closes", "strips", outer], choices.surroundings === "farmland" ? ["closes", "pasture", "pasture"] : choices.surroundings === "mixed" ? ["closes", null, "pasture"] : choices.surroundings === "woodland" ? ["closes", null, null] : null]
      : [["strips", outer], choices.surroundings === "farmland" ? ["pasture", "pasture"] : choices.surroundings === "mixed" ? ["pasture", "pasture"] : choices.surroundings === "woodland" ? ["pasture", null] : null];
    // (where the layout leaves fields no room, roughly: the place with the grass around it, the roads, the water, the
    // farmyards with theirs; worked out once, when first wanted)
    let noRoom = null;
    const roomless = () => noRoom ??= [
      ...offset(cluster, 8),
      ...bands([...roads.map((rd) => ({ path: rd.path, half: roadHalf(rd) + 1 })), ...(ctx.water ? [{ path: ctx.water.path, half: ctx.water.width / 50 + 1.5 }] : [])]),
      ...(ctx.shore ? [ctx.shore.poly] : []),
      ...farms.map((f) => [[f.c[0] - f.size, f.c[1] - f.size], [f.c[0] + f.size, f.c[1] - f.size], [f.c[0] + f.size, f.c[1] + f.size], [f.c[0] - f.size, f.c[1] + f.size]]),
    ];
    withSplits.forEach((l, i) => {
      const m = withSplits[(i + 1) % withSplits.length];
      const a = l.a, b = i + 1 < withSplits.length ? m.a : m.a + 2 * Math.PI;
      const keep = r.next(), reach = r.range(12, 22), small = r.range(8, 14);
      // Not every stretch: some stay rough grass, so the fields don't ring the village
      const wanted = choices.surroundings === "farmland" ? i !== rough : choices.surroundings === "mixed" ? keep < 0.5 || i === keepAtLeast : choices.surroundings === "woodland" ? keep < 0.1 : keep < 0.25;
      const uses = USES[wanted ? 0 : 1];
      if (!uses) return;
      // Farmland runs to the map's edge; otherwise the fields stop a ragged way out from the village (a rough stretch's
      // outline from a stream of its own, so it moves none of the other stretches' draws)
      const R = choices.surroundings === "farmland" ? Math.hypot(W, H) : choices.surroundings === "mixed" ? extent + (town ? 24 : 16) + reach : wanted ? extent + small : extent + 14;
      const ar = wanted ? r : r.fork("rough", i);
      const n = Math.max(3, Math.ceil((b - a) / ((12 * Math.PI) / 180)));
      const arc = Array.from({ length: n - 1 }, (_, k) => {
        const t = a + ((b - a) * (k + 1)) / n, rr = R * ar.range(0.88, 1.12);
        return add(C, [Math.cos(t) * rr, Math.sin(t) * rr]);
      });
      const out = choices.surroundings === "farmland" ? (path) => path : (path) => upTo(path, R);
      const shape = outline(clipToMap([...out(l.path), ...arc, ...[...out(m.path)].reverse().slice(0, -1)], W, H, 0));
      if (shape.length < 3) return;
      const side = compass(dirOf((((a + b) / 2) * 180) / Math.PI));
      let id = `fields-${side}`;
      for (let k = 2; used.has(id); k++) id = `fields-${side}-${k}`;
      used.add(id);
      // (less what earlier stretches' fields took, and the place and the things out in the country with the grass
      // around them, so no two overlap and none lies where the layout leaves no room)
      const taken = [...fields.map((f) => f.shape), ...offset([...cluster, ...(ctx.millKeep ?? []).filter((k) => k.poly).map((k) => k.poly)], 3)];
      const rest = taken.length ? difference([shape], taken) : [shape];
      const big = rest.reduce((a, b) => (!a || Math.abs(signed(b)) > Math.abs(signed(a)) ? b : a), null);
      if (!big) return;
      // (an outline wound as the biggest piece is; one wound the other way is a hole, whatever lies in it kept clear by
      // the layout; and no piece the layout would leave with no room for a field once it keeps off the place, the
      // roads, the water and the farms)
      rest.filter((p) => p.length >= 3 && Math.sign(signed(p)) === Math.sign(signed(big))).forEach((piece, n) => fields.push(...ringFields({ shape: piece, id: n ? `${id}-${n + 1}` : id, rings: bandRings, uses }).filter((f) => difference([f.shape], roomless()).reduce((t, q) => t + Math.abs(signed(q)), 0) >= 50)));
    });
  }
  // (ids made unique: a stretch cut in two can meet a neighbor's name)
  const seen = new Set();
  for (const f of fields) { let id = f.id; for (let k = 2; seen.has(id); k++) id = `${f.id}-${k}`; f.id = id; seen.add(id); }
  features.push(...fields);
}
