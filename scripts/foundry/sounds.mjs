/**
 * Sound on a published battle map: the GM's sound folders read for audio files, each file matched to
 * kinds of sound by the words in its name (core/sounds.mjs) unless a kind is set by hand in the Art window's Sounds
 * tab, and Foundry ambient sounds placed where the layout's water, fires, inns, forges, markets, cliffs, woods and
 * caves are: looping, walls muffling them, on their level, a wood's day and night sounds swapping with the darkness.
 * With no folder set and nothing chosen by hand, nothing is placed.
 */
import { soundsOf, soundFiles, soundsOff, fileFor, decodedPath, AUDIO, SOUND_KINDS, SOUND_NAMES } from "../core/sounds.mjs";
import { folderOf, folderKey, storedJSON } from "./art/folders.mjs";
import { FP, MOD } from "./util.mjs";

/** A sound folder tree past these is read no further; folders browsed at once. */
const MOST_DIRS = 5000, MOST_FILES = 50000, AT_ONCE = 6;

/**
 * The GM's sound folders (the world setting soundFolders, JSON [{ source, path, bucket }]); [] when none. The top of
 * the Data folder isn't one (it holds every module and world); the top of another source, a bucket's, can be.
 */
export function storedSoundFolders() {
  const list = storedJSON("soundFolders");
  return Array.isArray(list) ? list.map(folderOf).filter((f) => f.path || f.source !== "data") : [];
}

/** Sound files chosen by hand (the world setting soundKinds, JSON { kind: [path] }, [] a kind turned off); {} when none. */
export function storedSoundKinds() {
  const o = storedJSON("soundKinds");
  if (!o || typeof o !== "object" || Array.isArray(o)) return {};
  return Object.fromEntries(Object.entries(o).filter(([k, v]) => k in SOUND_KINDS && Array.isArray(v)).map(([k, v]) => [k, v.filter((p) => typeof p === "string" && p)]));
}

// (the folders as last read, kept a minute, until a sound setting changes, or until the GM or a publish reads them
// again; and a read under way, which a second asker waits on)
const KEEP_MS = 60000;
/** A read this new counts as fresh: a set's maps, published one after another, read the folders once. */
const FRESH_MS = 15000;
let read = null, readAt = 0, reading = null, generation = 0;
/** Forgets the folders read, so the next use reads them again. */
export function forgetSounds() { read = null; reading = null; generation++; }

/** Every audio file under the GM's sound folders, sorted: { files, errors, cut }. */
export async function readSoundFolders() {
  if (read && Date.now() - readAt < KEEP_MS) return read;
  if (reading) return reading;
  const gen = generation;
  reading = walk().then((out) => {
    if (gen === generation) { read = out; readAt = Date.now(); reading = null; }
    return out;
  }, (e) => { if (gen === generation) reading = null; throw e; });
  return reading;
}

async function walk() {
  const files = [], errors = [];
  let dirs = 0, cut = false;
  for (const folder of storedSoundFolders()) {
    const opts = folder.bucket ? { bucket: folder.bucket } : {}, queue = [folder.path], seen = new Set();
    const one = async (dir) => {
      if (seen.has(dir)) return;
      seen.add(dir);
      let r;
      try { r = await FP().browse(folder.source, dir, opts); } catch (e) { errors.push(`${folderKey({ ...folder, path: dir })} couldn't be read (${e?.message ?? e})`); return; }
      dirs++;
      for (const f of r.files ?? []) if (AUDIO.test(decodedPath(String(f).split("?")[0]))) files.push(f);
      for (const d of r.dirs ?? []) queue.push(d);
    };
    while (queue.length) {
      if (dirs >= MOST_DIRS || files.length >= MOST_FILES) { cut = true; break; }
      await Promise.all(queue.splice(0, AT_ONCE).map(one));
    }
  }
  return { files: [...new Set(files)].sort(), errors, cut };
}

/**
 * What each kind of sound will play: { files: { kind: [paths] }, off: [kinds turned off], errors, cut, folders } (the
 * Sounds tab shows it). fresh: the folders as they are now (a publish), read again unless the last read is a few seconds
 * old.
 */
export async function soundChoices({ fresh = false } = {}) {
  const folders = storedSoundFolders(), hand = storedSoundKinds();
  if (fresh && !(read && Date.now() - readAt < FRESH_MS)) forgetSounds();
  const r = folders.length ? await readSoundFolders() : { files: [], errors: [], cut: false };
  return { files: soundFiles(r.files, hand), off: soundsOff(hand), errors: r.errors, cut: r.cut, folders };
}

/** The kinds heard over the whole map, on every level at the ground or above it. */
const MAP_WIDE = ["forest", "night", "sea", "wind"];

/**
 * A battle map's ambient sounds as AmbientSound data (radius in the scene's feet), each flagged as AtlasScribe's, its
 * level from levelOf (floor to level id) and its elevation its floor's (floorFt a floor's height in feet), locked as
 * the lights are; none for a sound whose kind has no file, nor for one on a floor the scene has no level for. Returns
 * { data, missing } (missing: the kinds that would have been placed but had no file; a kind turned off, files[kind]
 * [] with off listing it, isn't missing).
 */
export function soundData(layout, plan, files, { sceneX, sceneY, pps, ft = 5, levelOf = null, floorFt = 0, off = [] }) {
  const data = [], missing = new Set();
  for (const s of soundsOf(layout, { state: plan?.state ?? null })) {
    if (levelOf ? !levelOf.has(s.floor) : s.floor) continue;
    const path = fileFor(s, files, plan?.seed ?? 1);
    if (!path) { if (!off.includes(s.kind)) missing.add(s.kind); continue; }
    data.push({
      name: SOUND_NAMES[s.kind] ?? s.kind, x: Math.round(sceneX + s.at[0] * pps), y: Math.round(sceneY + s.at[1] * pps), elevation: (s.floor ?? 0) * floorFt, radius: Math.round(s.radius * ft),
      path, volume: s.volume, repeat: true, easing: true, walls: s.walls, locked: true, ...(s.darkness ? { darkness: s.darkness } : {}),
      // (muffled behind walls; echoing under the ground)
      effects: { base: s.echo ? { type: "reverb", intensity: 4 } : { intensity: 5 }, muffled: { type: "lowpass", intensity: 5 } },
      // (the whole map's air, a wood's, the sea's, the wind's: heard on every level at the ground or above it, a tree
      // village's walks and a lighthouse's top among them)
      ...(levelOf ? { levels: MAP_WIDE.includes(s.kind) && !s.floor ? [...levelOf].filter(([f]) => f >= 0).map(([, id]) => id) : [levelOf.get(s.floor)] } : {}),
      flags: { [MOD]: { built: plan?.id ?? null, kind: "sound", sound: s.kind } },
    });
  }
  return { data, missing: [...missing] };
}
