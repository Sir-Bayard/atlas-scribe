/**
 * Art: turns the roles a Layout needs into image URLs. Art the GM chose by hand for a role and all its kinds wins
 * outright. Otherwise each role tries the names in its chain, most specific first (a season's before the plain one):
 * at each name art chosen by hand, else a filename rule's, else a folder manifest's, else the FA role map's files,
 * taken from the art folders by name and through FA Nexus for any the folders lack. The first name that gives any
 * art is used. A role nobody fills is listed as missing and painted in a plain color.
 */
import * as faNexus from "./fa-nexus.mjs";
import * as folders from "./folders.mjs";
import { roleChain } from "../../core/roles.mjs";

export { styleRoles } from "./fa-nexus.mjs";

/** The note when a textured map had no art from anywhere. */
export const NO_ART = "No art folders are set and FA Nexus isn't active, so the map is painted in plain colors";

const EMPTY = { byName: new Map(), byStem: new Map(), roles: new Map(), rules: new Map(), ruleMatches: [], hand: new Map(), notes: [], all: [], folders: [] };

/** A file's name for a note, decoded where it can be. */
const nameOfUrl = (u) => {
  const n = String(u).replace(/[?#].*$/, "").split("/").pop();
  try {
    return decodeURIComponent(n);
  } catch {
    return n;
  }
};

/** Art with the files that couldn't be loaded taken out (noted in skipped), or null when none is left. */
function usable(e, skipped) {
  if (!e) return null;
  const paths = e.paths.filter((p) => {
    const bad = unloadable.has(abs(p));
    if (bad) skipped?.add(abs(p));
    return !bad;
  });
  return paths.length ? { ...e, paths } : null;
}

/** The GM's own art for a name (by hand, by a filename rule, or from a manifest), with where it came from. */
function ownArt(idx, r, skipped) {
  const h = usable(idx.hand.get(r), skipped);
  if (h) return { ...h, source: "hand" };
  const rule = usable(idx.rules.get(r), skipped);
  if (rule) return { ...rule, source: "rule" };
  const m = usable(idx.roles.get(r), skipped);
  return m ? { ...m, source: "manifest" } : null;
}

/** Art chosen by hand for a role and all its kinds: the most specific such name in the role's chain. */
function handAll(idx, chain, skipped) {
  for (const r of chain) {
    const h = usable(idx.hand.get(r), skipped);
    if (h) return h.all ? { ...h, source: "hand", name: r } : null;
  }
  return null;
}

// Files that failed to load though they're still on the server (a corrupt image, say), left out until Foundry reloads
// or the art is read again; and the files FA Nexus gave this session
const unloadable = new Set(), fromNexus = new Set();
const bare = (u) => String(u).replace(/[?#].*$/, "");
/** At most this many files checked on the server at once, each given this long (ms) to answer. */
const CHECKS = 6, CHECK_MS = 5000;

/** Forgets what the sources found earlier, so the next render asks them again. */
export function forgetArt() {
  faNexus.forget();
  folders.forget();
  forgetUnloadable();
}

/** Forgets which files couldn't be loaded, so they're tried again. */
export function forgetUnloadable() {
  unloadable.clear();
  fromNexus.clear();
}

/**
 * After images failed to load (urls): a file still on the server is left out from now on; for one that's gone, the
 * art folders are read again if they held it, a folder chosen by hand read again, and FA Nexus asked again if it gave
 * it. Returns the files left out, by name.
 */
export async function forgetBroken(urls = []) {
  const gone = [], kept = [];
  const queue = [...urls];
  await Promise.all(Array.from({ length: Math.min(CHECKS, queue.length) }, async () => {
    for (let u; (u = queue.shift()) !== undefined;) ((await folders.isGone(bare(u), CHECK_MS)) ? gone : kept).push(u);
  }));
  for (const u of kept) unloadable.add(bare(u));
  // (a gone file is taken out of what the folders read hold; a folder chosen by hand that held it is read again)
  for (const u of gone) if (!folders.dropFile(u)) folders.forgetHandFolder(u);
  if (gone.some((u) => fromNexus.has(bare(u)))) faNexus.forget();
  return kept.map(nameOfUrl);
}

/**
 * Returns { art: { role: [absolute url, ...] }, scale: { url: factor }, missing: [role, ...], notes: [...], from:
 * { folders, nexus } }: scale for art not drawn at 200 px a square (from a manifest's gridPx), from counting the
 * roles each source filled. drawn: a battle map's, whose roles with no art are drawn (the notes say so).
 */
const abs = (p) => new URL(p, window.location.href).href;
/** A file's address marked with the scale it's drawn at. */
function scaled(p, px) {
  const u = new URL(p, window.location.href);
  u.searchParams.set("as-px", String(px));
  return u.href;
}

/**
 * Waits for `promise`, but throws what `check()` throws (a canceled job) as soon as it does: a folder read others may
 * be waiting on goes on, and is kept for the next render.
 */
async function unlessCanceled(promise, check) {
  if (!check) return promise;
  let timer;
  const stop = new Promise((_, fail) => {
    timer = setInterval(() => {
      try {
        check();
      } catch (e) {
        fail(e);
      }
    }, 150);
  });
  try {
    return await Promise.race([promise, stop]);
  } finally {
    clearInterval(timer);
  }
}

/** Premium FA files in FA Nexus's download folder, which go unused while the Patreon login is missing. */
function lapsedTest() {
  if (faNexus.patron()) return () => false;
  const premium = faNexus.premiumNames();
  if (!premium.size) return () => false;
  const nexus = folders.nexusFolder();
  const inNexus = (p) => {
    const k = decodeSafe(String(p)).toLowerCase().replace(/^\w+:\/\/[^/]+\//, "");
    const top = nexus.path.toLowerCase();
    return k.startsWith(`${top}/`) || k.includes(`/${top}/`);
  };
  return (name, path) => !!path && premium.has(String(name).toLowerCase()) && inNexus(path);
}
const decodeSafe = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The art settings: whether FA Nexus is asked, and whether a folder's own art or Forgotten Adventures' comes first. */
function artSettings() {
  const get = (k, d) => { try { return game.settings.get("atlas-scribe", k) ?? d; } catch { return d; } };
  return { nexus: get("artNexus", true) !== false, order: get("artOrder", "yours") === "fa" ? "fa" : "yours" };
}

export async function resolveArt(roles, progress = () => {}, { drawn = false, check = null } = {}) {
  // (what a role with no art becomes: drawn on a battle map, a plain color in the textured style)
  const instead = drawn ? "drawn instead" : "painted in plain colors";
  const notes = [];
  let idx = EMPTY;
  const skipped = new Set(); // (files left out because they couldn't be loaded earlier)
  try {
    idx = await unlessCanceled(folders.folderIndex((label) => progress(0, label)), check);
  } catch (e) {
    if (e?.canceled) throw e;
    notes.push(`The art folders couldn't be read (${faNexus.safeMessage(e)})`);
  }
  faNexus.hold();
  try {
    return await resolveWith(idx, roles, progress, { drawn, check, instead, notes, skipped, ...artSettings() });
  } finally {
    await faNexus.release();
  }
}

async function resolveWith(idx, roles, progress, { drawn, check, instead, notes, skipped, nexus = true, order = "yours" }) {
  for (const f of idx.folders) {
    const name = `${f.folder.source === "data" ? "" : `${f.folder.source}: `}${f.folder.path || "(top)"}`;
    if (f.error) notes.push(`Art folder ${name}: ${f.error}`);
    for (const e of f.errors ?? []) notes.push(`Art folder ${name}: ${e}`);
    if (f.cut) notes.push(`Art folder ${name} has more than AtlasScribe reads; only part of it was searched`);
  }
  for (const e of idx.notes ?? []) notes.push(`Your art: ${e}`);
  const map = await faNexus.faRoleMap(), free = await faNexus.faFreeMap();

  const art = {}, scale = {}, missing = [];
  const from = { folders: 0, nexus: 0 };
  const got = new Map();
  let nexusWhy = null, lockedFiles = 0, anyFree = false;
  const lockedNames = new Set(); // (names FA Nexus has as premium, left for want of the Patreon login)
  const lockedHere = new Set(); // (premium files on disk left unused, each counted once however many roles want it)
  const lapsed = lapsedTest();
  // Each round settles every role whose name at its step gives art; a role whose FA files all come to nothing tries the
  // name's free files (the role map's free list, for premium files without the Patreon login), then goes on to the next
  // name in its chain, so FA Nexus is asked only for the files of names actually reached
  let open = roles.map((role) => {
    const chain = roleChain(role);
    return { role, chain, at: 0, own: handAll(idx, chain, skipped) };
  });
  while (open.length) {
    const asking = [];
    for (const o of open) {
      for (; !o.own && !o.files && o.at < o.chain.length; o.at++) {
        const r = o.chain[o.at];
        // (a folder's own art for the name first, or with Forgotten Adventures first, FA's files for it when there are
        // any; art chosen by hand for the whole role won already)
        const own = order === "fa" && map[r]?.length ? null : ownArt(idx, r, skipped);
        if (own) { o.own = own; break; }
        if (map[r]?.length) {
          o.files = map[r].map((name) => {
            const path = folders.findFile(idx, name);
            if (!lapsed(name, path)) return { name, path };
            lockedHere.add(name);
            return { name, path: null, locked: true };
          });
          break;
        }
      }
      if (o.files) for (const f of o.files) if (!f.path && !f.locked && !got.has(f.name)) asking.push(f.name);
    }
    const ask = [...new Set(asking)];
    check?.();
    if (ask.length && !nexus) for (const name of ask) got.set(name, null); // (FA Nexus not asked: the Art setting)
    else if (ask.length) {
      const res = await faNexus.fetchNames(ask, progress, { check });
      for (const name of ask) got.set(name, res.paths.get(name) ?? null);
      for (const name of res.lockedNames ?? []) lockedNames.add(name);
      for (const p of res.paths.values()) if (p) fromNexus.add(abs(p));
      if (res.why && faNexus.available()) nexusWhy ??= res.why;
      lockedFiles += res.locked ?? 0;
    }
    const next = [];
    for (const o of open) {
      if (o.own) {
        // (art at another scale gets its own address, so a file two roles use at two scales is resized for each)
        const k = folders.ART_PX / o.own.px;
        const urls = o.own.paths.map((p) => (k === 1 ? abs(p) : scaled(p, o.own.px)));
        art[o.role] = urls;
        if (k !== 1) for (const u of urls) scale[u] = k;
        from.folders++;
      } else if (o.files) {
        const paths = o.files.map((f) => (f.locked ? null : f.path ?? got.get(f.name))).filter((p) => {
          if (p && unloadable.has(abs(p))) { skipped.add(abs(p)); return false; }
          return !!p;
        });
        if (paths.length) {
          art[o.role] = paths.map(abs);
          if (o.free) anyFree = true;
          if (o.files.some((f) => f.path)) from.folders++;
          else from.nexus++;
        } else if (!o.free && free[o.chain[o.at]]?.length) {
          // (none came: the name's free files next, at the same step)
          o.free = true;
          o.files = free[o.chain[o.at]].map((name) => ({ name, path: folders.findFile(idx, name) }));
          next.push(o);
        } else if (/\.winter$/.test(o.chain[o.at]) && o.files.every((f) => f.locked || lockedNames.has(f.name))) {
          // (a winter name whose files are all premium, without the Patreon login: drawn, or a plain color, rather than
          // the summer art a shorter name would give, green grass under snow)
          o.files = null;
          o.free = false;
          const own = order === "fa" ? ownArt(idx, o.chain[o.at], skipped) : null;
          if (own) o.own = own;
          else o.at = o.chain.length;
          next.push(o);
        } else {
          // (none came: with Forgotten Adventures first, the folder's own art for the name, else the next name)
          o.files = null;
          o.free = false;
          const own = order === "fa" ? ownArt(idx, o.chain[o.at], skipped) : null;
          if (own) o.own = own;
          else o.at++;
          next.push(o);
        }
      } else missing.push(o.role);
    }
    open = next;
  }
  lockedFiles += lockedHere.size;
  if (nexusWhy) notes.push(`${nexusWhy}; art it would have given is ${instead}`);
  if (lockedFiles) notes.push(`${lockedFiles} Forgotten Adventures ${lockedFiles === 1 ? "file needs" : "files need"} FA Nexus connected to Patreon; ${anyFree ? "free Forgotten Adventures files stand in where there are some, and elsewhere " : ""}${instead === "drawn instead" ? "what they'd show is drawn instead" : "what they'd show is painted in plain colors"}`);
  if (skipped.size) notes.push(`${skipped.size === 1 ? "An art file" : `${skipped.size} art files`} couldn't be loaded earlier and ${skipped.size === 1 ? "is" : "are"} left out until the art is read again (the Art window's Read the Folders Again): ${[...skipped].slice(0, 5).map(nameOfUrl).join(", ")}${skipped.size > 5 ? ", ..." : ""}`);
  // (a battle map with no art at all is simply drawn: nothing to warn of)
  if (missing.length && !Object.keys(art).length && !idx.folders.length && !faNexus.available() && !drawn) notes.push(NO_ART);

  return {
    art,
    scale,
    missing,
    notes,
    from,
  };
}

/**
 * What each role would be painted with, without asking FA Nexus for anything: [{ role, name (the chain name used),
 * source ("hand", "rule", "manifest", "folder", "nexus" or "none"), paths (files on the server, absolute), count }].
 * "nexus" means FA Nexus would be asked; whether it has the files is only known at a render.
 */
export async function describeArt(roles) {
  let idx = EMPTY;
  try {
    idx = await folders.folderIndex();
  } catch {
    /* described as if no folders */
  }
  const map = await faNexus.faRoleMap(), free = await faNexus.faFreeMap();
  const nexus = faNexus.available();
  const lapsed = lapsedTest();
  return roles.map((role) => {
    const chain = roleChain(role);
    const all = handAll(idx, chain);
    if (all) return { role, name: all.name, source: "hand", paths: all.paths.map(abs), count: all.paths.length };
    for (const r of chain) {
      const own = ownArt(idx, r);
      if (own) return { role, name: r, source: own.source, paths: own.paths.map(abs), count: own.paths.length };
      if (map[r]?.length) {
        const found = map[r].map((n) => [n, folders.findFile(idx, n)]).filter(([n, p]) => p && !unloadable.has(abs(p)) && !lapsed(n, p)).map(([, p]) => p);
        if (found.length) return { role, name: r, source: "folder", paths: found.map(abs), count: nexus && faNexus.patron() ? map[r].length : found.length };
        // (its premium files without the Patreon login: its free files, on disk or from FA Nexus)
        const loose = (free[r] ?? []).map((n) => folders.findFile(idx, n)).filter((p) => p && !unloadable.has(abs(p)));
        if (loose.length && (!nexus || !faNexus.patron())) return { role, name: r, source: "folder", paths: loose.map(abs), count: nexus ? free[r].length : loose.length };
        if (nexus) return { role, name: r, source: "nexus", paths: [], count: (faNexus.patron() ? map[r] : free[r] ?? map[r]).length };
      }
    }
    return { role, name: null, source: "none", paths: [], count: 0 };
  });
}
