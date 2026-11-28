/**
 * Linked places in Foundry (M6, chunk 27): when a map made from another (the place behind a way through, a ward, a
 * street, a town from its region; its plan's `source`) and the map it came from are both scenes, each gets a pin only
 * the GM sees where the other is reached (a double click views that scene; its page in the "AtlasScribe Links" journal
 * entry says where it leads), and where a token walks through (a way down, a cave's mouth, a mine's adit, a dungeon's
 * entrance room) a region with Foundry's Teleport Token to the other's: a token stepping in is asked first, then
 * carried across, and the players who own it with it. Every publish of either scene makes its links again, as each
 * scene keeps where its ways through are (flags entrances) and what it was made from (flags source).
 */
import { entrancesOf, spotsOf, linkOf, backOf } from "../core/links.mjs";

const MOD = "atlas-scribe";
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
/** The journal entry the pins open, GM-only, one page each. */
const ENTRY = "AtlasScribe Links";
/** Where a pin goes on a map with no way through back: this far in from its top left corner, in squares. */
const CORNER = 1.5;

/** The latest scene made from a plan, by its id. */
export function sceneOfPlan(id) {
  if (!id) return null;
  const made = game.scenes.filter((sc) => sc.getFlag(MOD, "plan") === id);
  return made.sort((a, b) => (b.getFlag(MOD, "built") ?? 0) - (a.getFlag(MOD, "built") ?? 0))[0] ?? null;
}

/** A scene's ways through and spots as it keeps them (squares), with the floor-0 level they're on. */
export function keptSpots(layout, plan, level = null) {
  const ways = layout && plan?.kind === "battle" ? entrancesOf(layout) : [];
  return [...ways.map(({ key, kind, name, at, poly, floor, walk }) => ({ key, kind, name, at, poly, floor, walk, level })), ...spotsOf(plan).map((s) => ({ ...s, walk: false, level }))];
}

/** Where one end of a link is on its scene: { at, poly, walk, level, name } in squares, or null. */
function endOn(scene, { key = null, rect = null, back = undefined } = {}) {
  const spots = scene.getFlag(MOD, "entrances") ?? [];
  if (rect) return { at: [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2], poly: null, walk: false, level: spots[0]?.level ?? null, name: "this street" };
  // (a way through taken off the map since: a pin at its corner)
  if (key) return spots.find((s) => s.key === key) ?? { at: [CORNER, CORNER], poly: null, walk: false, level: spots[0]?.level ?? null, name: null };
  if (back !== undefined) {
    const b = backOf(spots.filter((s) => s.walk), back);
    return b ?? { at: [CORNER, CORNER], poly: null, walk: false, level: spots[0]?.level ?? null, name: null };
  }
  return null;
}

/** The links a scene takes part in, as pairs: [{ a: { scene, end }, b: { scene, end }, walk }], a this scene. */
function pairsOf(scene) {
  const out = [], mine = scene.getFlag(MOD, "source"), id = scene.getFlag(MOD, "plan");
  // (what this scene was made from)
  if (isObj(mine)) {
    const other = sceneOfPlan(mine.plan);
    if (other && other.id !== scene.id) out.push({ a: { scene, end: endOn(scene, { back: mine.back ?? null }) }, b: { scene: other, end: endOn(other, mine.from) }, walk: !!mine.walk });
  }
  // (and the scenes made from it: the latest of each plan)
  const seen = new Set();
  for (const sc of [...game.scenes].sort((x, y) => (y.getFlag(MOD, "built") ?? 0) - (x.getFlag(MOD, "built") ?? 0))) {
    const src = sc.getFlag(MOD, "source"), pid = sc.getFlag(MOD, "plan");
    if (sc.id === scene.id || !isObj(src) || src.plan !== id || !id || seen.has(pid)) continue;
    seen.add(pid);
    out.push({ a: { scene, end: endOn(scene, src.from) }, b: { scene: sc, end: endOn(sc, { back: src.back ?? null }) }, walk: !!src.walk });
  }
  return out.filter((p) => p.a.end && p.b.end);
}

const px = (scene, [x, y]) => { const { sceneX, sceneY } = scene.dimensions, s = scene.grid.size; return [Math.round(sceneX + x * s), Math.round(sceneY + y * s)]; };
const ofLink = (d, to) => isObj(d.flags?.[MOD]?.link) && (to == null || d.flags[MOD].link.to === to);

/** The GM's journal entry for links, made when first wanted. */
async function linkEntry() {
  return game.journal.find((j) => j.getFlag(MOD, "links") === true) ?? JournalEntry.create({ name: ENTRY, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }, flags: { [MOD]: { links: true } } });
}

/** One end's page in the links entry: where it leads, made or updated in place. */
async function pageFor(entry, scene, other, end, walk) {
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const name = `${scene.name}: to ${other.name}`;
  const how = walk ? " A token that steps into the way through is asked whether to go on, then carried to the other map, and the players who own it are taken there too." : "";
  const text = `<p>${esc(end.name ? `${end.name} leads to` : "This map was made from")} @UUID[${other.uuid}]{${esc(other.name)}}. Double-click the pin to view that scene.${how}</p>`;
  const at = `${scene.id}>${other.id}`, have = entry.pages.find((p) => p.getFlag(MOD, "link") === at);
  if (have) { await have.update({ name, "text.content": text }); return have; }
  const [made] = await entry.createEmbeddedDocuments("JournalEntryPage", [{ name, type: "text", text: { content: text, format: 1 }, flags: { [MOD]: { link: at } } }]);
  return made;
}

/** A scene's pins and regions of links to the given scene (any when to is null) taken off. */
async function unlink(s, to = null) {
  const n = s.notes.filter((d) => ofLink(d, to)).map((d) => d.id), r = s.regions.filter((d) => ofLink(d, to)).map((d) => d.id);
  if (n.length) await s.deleteEmbeddedDocuments("Note", n);
  if (r.length) await s.deleteEmbeddedDocuments("Region", r);
}

/**
 * A scene's links made again: first every link of it that isn't one now taken off both ends (a scene overwritten by
 * another plan, or a partner now made from another), and a partner's links to an older scene of this scene's plan (the
 * plan published again to a new scene); then for each scene it was made from or that was made from it, the old pins
 * and regions between the two taken off both, a pin on each, and on a walk-through link a region on each, each
 * carrying a token to the other's. Returns { links, notes }.
 */
export async function linkScene(scene) {
  const pairs = pairsOf(scene), notes = [], now = new Set(pairs.map((p) => p.b.scene.id));
  let links = 0;
  const id = scene.getFlag(MOD, "plan");
  for (const s of game.scenes) {
    if (s.id === scene.id) { for (const to of new Set([...s.notes, ...s.regions].filter((d) => ofLink(d)).map((d) => d.flags[MOD].link.to))) if (!now.has(to)) await unlink(s, to); continue; }
    // (another scene's links to this one that aren't links now)
    if (!now.has(s.id)) await unlink(s, scene.id);
    // (a partner's links to an older scene of this plan, and that scene's back to it)
    if (now.has(s.id) && id) for (const old of game.scenes) if (old.id !== scene.id && old.getFlag(MOD, "plan") === id) { await unlink(s, old.id); await unlink(old, s.id); }
  }
  if (!pairs.length) return { links, notes };
  const entry = await linkEntry();
  const teleport = !!CONFIG.RegionBehavior?.dataModels?.teleportToken;
  for (const { a, b, walk } of pairs) {
    // (both ends' old pins and regions of this link out)
    await unlink(a.scene, b.scene.id);
    await unlink(b.scene, a.scene.id);
    // (a pin each end, on its scene's ground level)
    for (const [s, o, end] of [[a.scene, b.scene, a.end], [b.scene, a.scene, b.end]]) {
      const page = await pageFor(entry, s, o, end, walk && a.end.walk && b.end.walk);
      const [x, y] = px(s, end.at);
      await s.createEmbeddedDocuments("Note", [{ entryId: entry.id, pageId: page.id, x, y, text: `To ${o.name}`, iconSize: 40, fontSize: 20, global: false, texture: { src: "icons/svg/door-exit.svg" }, ...(end.level ? { levels: [end.level] } : {}), flags: { [MOD]: { link: { to: o.id } } } }]);
    }
    // (and a way through each end that a token walks into, when both ends have one)
    if (walk && teleport && a.end.walk && b.end.walk && a.end.poly && b.end.poly) {
      // (named for the way through it is, so Foundry's question reads "teleport Edric to Cave Mouth in <the other scene>")
      const region = (s, o, end) => ({ name: end.name || "Way Through", color: "#2e86c1", shapes: [{ type: "polygon", points: end.poly.flatMap((p) => px(s, p)), hole: false }], visibility: CONST.REGION_VISIBILITY.LAYER ?? 0, behaviors: [], locked: true, ...(end.level ? { levels: [end.level] } : {}), flags: { [MOD]: { link: { to: o.id } } } });
      const [ra] = await a.scene.createEmbeddedDocuments("Region", [region(a.scene, b.scene, a.end)]);
      const [rb] = await b.scene.createEmbeddedDocuments("Region", [region(b.scene, a.scene, b.end)]);
      // (along a road, where across it a token steps in is where it comes out, so a party arrives as it walked)
      const go = (o) => ({ type: "teleportToken", name: `To ${o.name}`, system: { destinations: [], placement: String(a.end.kind ?? "").startsWith("road-") ? "relative" : "center", snap: true, choice: true } });
      await ra.createEmbeddedDocuments("RegionBehavior", [{ ...go(b.scene), system: { ...go(b.scene).system, destinations: [rb.uuid] } }]);
      await rb.createEmbeddedDocuments("RegionBehavior", [{ ...go(a.scene), system: { ...go(a.scene).system, destinations: [ra.uuid] } }]);
    } else if (walk && a.end.walk !== b.end.walk) notes.push(`${a.scene.name} and ${b.scene.name} are linked by the GM's pins only: ${a.end.walk ? b.scene.name : a.scene.name} has no way through back.`);
    links++;
  }
  return { links, notes };
}

/**
 * A scene's pins and regions to scenes that are gone taken off (a scene deleted leaves its partners' links behind),
 * and the links entry's pages of scenes that are gone.
 */
export async function pruneLinks(scene) {
  const gone = (d) => ofLink(d) && !game.scenes.get(d.flags[MOD].link.to);
  const n = scene.notes.filter(gone).map((d) => d.id), r = scene.regions.filter(gone).map((d) => d.id);
  if (n.length) await scene.deleteEmbeddedDocuments("Note", n);
  if (r.length) await scene.deleteEmbeddedDocuments("Region", r);
  // (and the links entry's pages for either end gone)
  const entry = game.journal.find((j) => j.getFlag(MOD, "links") === true);
  // (only its own pages: one the GM added, with no link of AtlasScribe's, stays)
  const stale = entry ? entry.pages.filter((pg) => { const at = pg.getFlag(MOD, "link"); if (typeof at !== "string" || !at.includes(">")) return false; const [x, y] = at.split(">"); return !game.scenes.get(x) || !game.scenes.get(y); }).map((pg) => pg.id) : [];
  if (stale.length) await entry.deleteEmbeddedDocuments("JournalEntryPage", stale);
  return n.length + r.length;
}

/**
 * The flags a published scene keeps for its links: where its ways through and spots are, and what it was made from
 * (linkOf), so either scene's next publish can link them again.
 */
export function linkFlags(layout, plan, level = null) {
  return { entrances: keptSpots(layout, plan, level), source: linkOf(plan) };
}

/** A pin of a link, double-clicked: views the scene it leads to (Foundry's activateNote hook; false stops the page opening). */
export function onActivateNote(note) {
  const to = note?.document?.flags?.[MOD]?.link?.to;
  if (!to) return true;
  const sc = game.scenes.get(to);
  if (!sc) return true;
  sc.view();
  return false;
}
