/**
 * Snow on an overland map from its climate: the air's warmth at a height and the season's snow (the painter's snow, and
 * the key's Snow and Ice in a season that covers the land). Pure.
 */
import { LAPSE } from "./climate.mjs";

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Snow from the air's warmth at a height: the climate's warmth (0 to 1) taken back to sea level, as the year's mean in
 * degrees Fahrenheit (about 79 by the equator, 52 at 45 degrees, 38 at 60, 21 by the pole), cooled by a real lapse rate
 * (3.6 degrees a thousand feet) at the height in feet (a land unit is high mountains, about 5 km). Snow starts where
 * the mean is below 26 F and covers the ground below 16 F: a snow line near 15,000 to 17,500 ft by the equator, 7,000 to
 * 10,000 ft at 45 degrees, at the sea near the poles. And it needs the wet (moist 0 to 1): a dry plateau stays bare.
 */
export const FT_PER_UNIT = 16400;
/**
 * The air at a place, [mean, swing] in degrees Fahrenheit: the year's mean at its height (as snowAt reads it) and how
 * far the coldest month falls below it (and the warmest rises above), from its latitude (read back from the warmth at
 * sea level): a few degrees in the tropics, about 17 at 45 degrees, 23 at 60.
 */
export function airF(temp, z) {
  const zz = Math.max(0, z), sea = temp + LAPSE * zz, lat = Math.min(90, Math.max(0, 78 - 62 * Math.min(1, sea)));
  return [21 + 58 * sea - (3.6 * zz * FT_PER_UNIT) / 1000, Math.max(3, 0.45 * (lat - 8))];
}
/**
 * Snow lying in each season, past the year-round snow (the mean below 26 F, all of it below 16 F): [how much of the
 * swing below the mean the season's air is, where snow starts, where it covers the ground]. Winter's is the snow of the
 * coldest month, lying where it's below about freezing; spring keeps the high snowpack; autumn has the first snow on
 * the heights. Summer is the year-round snow alone.
 */
export const SEASON_SNOW = { winter: [1, 34, 26], spring: [0.45, 30, 20], autumn: [0.25, 28, 18] };
export function snowAt(temp, z, moist = 1, season = "summer") {
  const [f, swing] = airF(temp, z);
  return snowOfAir(f, swing, moist, season);
}
/** snowAt for air already worked out (airF's mean and swing). */
export function snowOfAir(f, swing, moist, season) {
  const s = SEASON_SNOW[season];
  const lying = s ? Math.max(smooth(26, 16, f), smooth(s[1], s[2], f - s[0] * swing)) : smooth(26, 16, f);
  return lying * smooth(0.08, 0.4, moist);
}
