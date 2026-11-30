// A step shared by a city's and a village's or town's plan (quick-city.mjs and quick.mjs): its gradients' points.
import { rng } from "../rng.mjs";

/** The gradients Quick Start's Gradient choice can ask for, the first the default (none besides a city's wealth). */
export const GRADIENTS = ["none", "warmth", "ruin"];
export const GRADIENT_LABELS = { none: "None", warmth: "Warmth", ruin: "A Scorched Ruin" };

const mid = (poly) => { let x = 0, y = 0; for (const p of poly) { x += p[0]; y += p[1]; } return [x / poly.length, y / poly.length]; };
const r1 = (v) => Math.round(v * 10) / 10;

/**
 * A place's gradient features: a city's wealth by its seed, from its precinct or else its market, reaching most of the
 * way to its wall; warmth or a scorched ruin when asked (choices.gradient): warmth from its baths, a temple quarter or
 * its middle, a ruin in a district out from the middle and away from its wealth (a burned quarter), each reaching about
 * a district's breadth, never more than about half the place; a city's warmth starts at its precinct when it has one
 * (a palace or sanctuary built over the springs). districts: [{ id, shape, character? }]; C: its middle; R: its reach;
 * precinct, baths: points or null; precinctKind: "palace" or "sanctuary". From a stream of its own.
 */
export function gradientPoints({ seed, city, choices, districts, C, R, precinct = null, precinctKind = null, baths = null }) {
  const r = rng(seed, "quick", "gradients"), out = [];
  if (city) out.push({ id: "wealth", type: "gradient", class: "wealth", name: precinct ? "Wealth Around the Precinct" : "Wealth Around the Market", at: [r1((precinct ?? C)[0]), r1((precinct ?? C)[1])], reach: Math.round(R * r.range(0.6, 0.8)), strength: 1 });
  const ask = choices.gradient;
  if (ask !== "warmth" && ask !== "ruin" || !districts.length) return out;
  const breadth = (d) => { const xs = d.shape.map((p) => p[0]), ys = d.shape.map((p) => p[1]); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); };
  if (ask === "warmth") {
    const temple = districts.find((d) => d.character === "temple");
    const at = precinct ?? baths ?? (temple ? mid(temple.shape) : C);
    const name = precinct ? `Warm Springs Under the ${precinctKind === "sanctuary" ? "Sanctuary" : "Palace"}` : baths ? "Warm Springs at the Baths" : "Warm Ground";
    out.push({ id: "warmth", type: "gradient", class: "warmth", name, at: [r1(at[0]), r1(at[1])], reach: Math.round(Math.max(5, Math.min((temple && !precinct ? breadth(temple) : R * 0.5) * 1.2, R * 0.6))), strength: 1 });
  } else {
    // (a district out from the middle, by the seed among the outer half)
    const far = [...districts].sort((a, b) => Math.hypot(...mid(b.shape).map((v, k) => v - C[k])) - Math.hypot(...mid(a.shape).map((v, k) => v - C[k])));
    const outer = far.slice(0, Math.max(1, Math.ceil(far.length / 2)));
    // (not where its wealth is: no burned quarter beside the precinct)
    const w = out[0], away = w ? outer.filter((d) => Math.hypot(mid(d.shape)[0] - w.at[0], mid(d.shape)[1] - w.at[1]) > w.reach * 0.7) : outer;
    const pool = away.length ? away : outer, d = pool[r.int(pool.length)];
    const at = mid(d.shape);
    out.push({ id: "ruin", type: "gradient", class: "ruin", name: "The Burned Quarter", at: [r1(at[0]), r1(at[1])], reach: Math.round(Math.max(6, Math.min(breadth(d) * 0.8, R * 0.45))), strength: 1 });
  }
  return out;
}
