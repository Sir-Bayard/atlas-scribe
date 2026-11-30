// One phase of laying out a plan (layout/index.mjs, layoutPlan): ctx holds what the phases share.
import { footprint } from "../battle.mjs";
import { offset } from "../../lots/poly.mjs";
import { rng } from "../../rng.mjs";

/** The roofs wealth puts on a house in place of thatch or shingle. */
const RICH = ["slate", "tile-red", "slate", "tile-brown"];
/** The same for a block of roofs at block level, where a ward's slate would read as a scatter of blue: mostly tile. */
const RICH_BLOCK = ["tile-red", "tile-brown", "tile-red", "slate"];

/**
 * A settlement map's gradients (plan features of type gradient): each house reads how near it stands to each point,
 * as its strength at the point eased out to nothing at its reach. Wealth: thatch and shingle give way to slate and tile;
 * warmth: in winter, no snow on its roof; ruin: burned out and roofless, its chimney cold, its ground scorched. Wealth
 * and ruin touch only the houses a district or a farmstead lays: a plan's own buildings (landmarks, a manor, a
 * precinct, a compound), walls and mills are left as they are, though warmth thaws their roofs too (a precinct over
 * the springs is warm). A house and its wings read the gradient as one, from where the house stands, each house from a
 * stream of its own, so nothing else moves.
 */
export function gradients(ctx) {
  const { battle, items, plan } = ctx;
  if (battle) return;
  const pts = plan.features.filter((f) => f.type === "gradient" && Array.isArray(f.at) && Number.isFinite(f.at[0]) && Number.isFinite(f.at[1]));
  if (!pts.length) return;
  const byId = new Map(plan.features.map((f) => [f.id, f]));
  const laid = (b) => { const f = byId.get(b.from); return !f || f.type === "district" || (f.type === "area" && f.class === "farmstead"); };
  // (a house's wings take its place and its stream)
  const mains = new Map(items.filter((b) => b.kind === "building" && b.group === b.id).map((b) => [b.id, b]));
  const winter = plan.season === "winter";
  const scorch = [], cold = new Set();
  // (a city drawn at block level: its blocks read wealth and warmth as its houses would, from where each block's
  // middle is; a ruin is left to its buildings, which a block hasn't)
  for (const k of items) {
    if (k.kind !== "block" || !Array.isArray(k.rings?.[0]) || k.rings[0].length < 3) continue;
    const o = k.rings[0], cx = o.reduce((t, q) => t + q[0], 0) / o.length, cy = o.reduce((t, q) => t + q[1], 0) / o.length;
    for (const gp of pts) {
      const reach = Number.isFinite(gp.reach) && gp.reach > 0 ? gp.reach : 20, strength = Number.isFinite(gp.strength) ? Math.max(0, Math.min(1, gp.strength)) : 1;
      const d = Math.hypot(cx - gp.at[0], cy - gp.at[1]);
      if (d >= reach) continue;
      const g = strength * (1 - d / reach) ** 1.5, r = rng(plan.seed ?? 1, "gradient", gp.id, k.id);
      if (gp.class === "wealth" && /thatch|wood/.test(k.roof ?? "") && r.next() < g * 0.85) k.roof = RICH_BLOCK[r.int(RICH_BLOCK.length)];
      else if (gp.class === "warmth" && winter && r.next() < g * 1.2) k.thaw = true;
    }
  }
  for (const b of items) {
    if (b.kind !== "building" || !Number.isFinite(b.cx)) continue;
    const own = laid(b);
    for (const gp of pts) {
      if (!own && gp.class !== "warmth") continue;
      const reach = Number.isFinite(gp.reach) && gp.reach > 0 ? gp.reach : 20, strength = Number.isFinite(gp.strength) ? Math.max(0, Math.min(1, gp.strength)) : 1;
      const key = b.group ?? b.id, main = mains.get(key) ?? b;
      const d = Math.hypot(main.cx - gp.at[0], main.cy - gp.at[1]);
      if (d >= reach) continue;
      const g = strength * (1 - d / reach) ** 1.5, r = rng(plan.seed ?? 1, "gradient", gp.id, key);
      if (gp.class === "wealth") {
        if (/thatch|wood/.test(b.roof ?? "") && r.next() < g * 0.85) b.roof = RICH[r.int(RICH.length)];
      } else if (gp.class === "warmth") {
        if (winter && r.next() < g * 1.2) b.thaw = true;
      } else if (gp.class === "ruin") {
        if (!b.ruin && r.next() < g * 0.95) {
          b.ruin = true;
          if (b.chimney) b.chimney = false;
          cold.add(`${b.id}/smoke`);
          const ring = offset([footprint(b)], 0.7)[0];
          if (ring) scorch.push({ kind: "scorch", id: `${b.id}/scorch`, from: gp.id, rings: [ring], reach: 0.7 });
        }
      }
    }
  }
  // (no smoke from a burned-out house)
  if (cold.size) for (let k = items.length - 1; k >= 0; k--) if (items[k].kind === "smoke" && cold.has(items[k].id)) items.splice(k, 1);
  items.push(...scorch);
}
