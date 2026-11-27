/**
 * Quick Start's Settlement tab: a Describe box over the settlement's choices. What the box reads (describe-place.mjs)
 * shows as chips and is set in the form; a chip's × takes it out. The form's choices follow the size: a village's or
 * town's buildings and places, a city's quarters and what lies outside its walls; a choice the size can't have is
 * grayed out with why. A choice left on Any, and a building or place neither said nor checked or cleared by hand, is
 * picked from the seed.
 */
import { GROUNDS, GROUND_LABELS } from "../core/terrain.mjs";
import { LANDMARKS, LANDMARK_LABELS } from "../core/countryside.mjs";
import { QUICK, QUICK_LABELS, QUICK_ANY, QUICK_HIGH, QUICK_HIGH_LABELS, QUICK_WALLS, HAS, QUARTERS, VILLAGE_FORMS, VILLAGE_FORM_LABELS, CAMPS, CAMP_LABELS, quickLacks } from "../core/quick.mjs";
import { COMPOUND_INSTITUTIONS } from "../core/city-steps/institutions.mjs";
import { PRECINCTS, PRECINCT_LABELS } from "../core/city-steps/precinct.mjs";
import { GRADIENTS, GRADIENT_LABELS } from "../core/city-steps/gradientPoints.mjs";
import { readPlace } from "../core/describe-place.mjs";
import { PEOPLE, PEOPLE_RANGE, DENSITIES, WALL_RING, largerSize, sizeOf, peopleText } from "../core/census.mjs";
import { titleCase } from "../core/titles.mjs";
import { esc } from "./util.mjs";

const CITIES = ["city", "metropolis"];
const CENTER_LABELS = { square: "A market square", green: "A green", well: "A well", cathedral: "A cathedral", palace: "A palace", none: "None" };
const HAS_LABELS = { temple: "Temple", inn: "Inn", smithy: "Smithy", cemetery: "Cemetery", watermill: "Watermill", windmill: "Windmill", walled: "Walled" };
const QUARTER_LABELS = { docks: "Docks", market: "Market", temple: "Temple", nobles: "Nobles", crafts: "Crafts", poor: "Poor", garrison: "Garrison", merchants: "Merchants" };
const ANY = `<option value="">Any (by the Seed)</option>`;
/** How the Walls choice reads. */
const WALL_LABELS = { 1: "One", 2: "Two", 3: "Three" };
// (every field's name begins s-: the tabs share the form)
const select = (name, title, values, labels, anyFirst) => {
  const opts = values.map((v) => `<option value="${v}">${esc(titleCase(labels[v] ?? v))}</option>`).join("");
  return `<div class="form-group" data-field="${name}"><label for="as-qs-${name}">${title}</label><select id="as-qs-${name}" name="s-${name}">${anyFirst ? ANY + opts : opts + ANY}</select></div>`;
};
const yesNo = (name, title) => `<div class="form-group" data-field="${name}"><label for="as-qs-${name}">${title}</label><select id="as-qs-${name}" name="s-o-${name}">${ANY}<option value="yes">Yes</option><option value="no">No</option></select></div>`;
// (a box's why, when it's grayed out, is shown beside its name)
const box = (name, label) => `<label><input type="checkbox" name="${name}"> ${esc(titleCase(label))}<span class="as-why"></span></label>`;

/**
 * The tab's HTML. fill: a region's place it starts from (townFromPlace's): what the region shows of it, and a box to
 * follow the way its roads, river and shore lie.
 */
export function settlementTabHTML(fill = null) {
  const L = QUICK_LABELS;
  const article = (w) => (/^[aeiou]/i.test(w) ? "An" : "A");
  const from = fill ? `<div class="as-qs-from" role="note">
      <p class="hint"><strong>From the region map:</strong> ${esc(`${article(fill.options.size)} ${fill.options.size}${fill.facts.length ? ` ${fill.facts.join(", ")}` : ""}.`)} Change anything below before making it.</p>
      ${fill.directions ? `<label data-tooltip-text="Its roads leave, its river runs and its sea or lake lies the way the region map shows them"><input type="checkbox" name="s-follow" checked> Follow the Map's Directions</label>` : ""}
    </div>` : "";
  return `<section class="as-qs-settlement" data-tab="settlement" id="as-qs-panel-settlement" role="tabpanel" aria-labelledby="as-qs-tab-settlement">
    ${from}
    <div class="form-group stacked"><label for="as-qs-describe">Describe It (Optional)</label><textarea id="as-qs-describe" name="s-describe" rows="3" placeholder="A walled port city with a cathedral, a citadel and no slums; a village called 'Ashby' with a green, a mill and an inn, in winter; a fortified town on a river among farms and woods..."></textarea></div>
    <div class="as-qs-chips" aria-live="polite"></div>
    <div class="as-qs-two">
      ${select("size", "Place", QUICK.size, L.size, false)}${select("season", "Season", QUICK.season, L.season, false)}
      ${select("water", "Water", QUICK.water, L.water, false)}${select("roads", "Roads", QUICK.roads, L.roads, false)}
      ${select("surroundings", "Around It", QUICK.surroundings, L.surroundings, false)}${select("center", "Center", QUICK.center, CENTER_LABELS, false)}
      ${select("river", "River", QUICK.river, L.river, QUICK_ANY.includes("river"))}${select("shape", "Land", QUICK.shape, L.shape, QUICK_ANY.includes("shape"))}
    </div>
    <div class="as-qs-two">
      <div class="form-group" data-field="people"><label for="as-qs-people">People</label><input type="number" id="as-qs-people" name="s-people" step="1" placeholder="By its size" data-tooltip-text="How many people live there, from ${peopleText(PEOPLE_RANGE[0])} to ${peopleText(PEOPLE_RANGE[1])}: it sets the size and the ground the place covers; a city's wards, gates and cemeteries and a village's or town's farms follow it"></div>
      ${select("density", "Density", DENSITIES, DENSITY_LABELS, false).replace(ANY, "")}
    </div>
    <div class="as-qs-two">${select("ground", "Ground", GROUNDS, GROUND_LABELS, false).replace(ANY, "").replace("<select ", '<select data-tooltip-text="How the land rises and falls under it: shaded, its steep slopes hachured; its streets follow the slopes" ')}${select("landmarks", "Out in the Country", ["none", ...LANDMARKS], { none: "Nothing", ...LANDMARK_LABELS }, true).replace(ANY, `<option value="">Any (One to Three by the Seed)</option>`).replace("<select ", '<select data-tooltip-text="Something worth a visit out past its fields; Describe It can ask for several" ')}</div>
    <div class="as-qs-two" data-for="town">${select("high", "High Ground", QUICK_HIGH, QUICK_HIGH_LABELS, false).replace(ANY, "").replace("<select ", '<select data-tooltip-text="Along the edge with the most room; mountains come with hills before them" ')}${select("form", "Village Form", VILLAGE_FORMS, VILLAGE_FORM_LABELS, true).replace("<select ", '<select data-tooltip-text="How a village lies: strung along its street with crofts behind, around a green with a pond, clustered at a crossroads, or around its church and a manor house" ')}</div>
    <div class="as-qs-two">${select("camp", "Outside a Gate", CAMPS, CAMP_LABELS, false).replace(ANY, "").replace("<select ", '<select data-tooltip-text="Temporary ground beside a road just past the place, only when asked: a soldiers\' camp in its palisade, a fair with its stalls and pavilions, or pilgrims\' tents around their fires" ')}${select("gradient", "Gradient", GRADIENTS, GRADIENT_LABELS, false).replace(ANY, "").replace("<select ", '<select data-tooltip-text="Something felt across part of the place, fading out from where it starts: warmth from warm springs keeps the snow off nearby roofs in winter; a scorched ruin leaves a quarter burned out and roofless. A city also grows richer toward its precinct or market" ')}</div>
    <div class="form-group" data-for="town"><label id="as-qs-has">It Has</label><div class="as-qs-features" role="group" aria-labelledby="as-qs-has">${HAS.map((k) => box(`s-h-${k}`, HAS_LABELS[k])).join("")}<button type="button" class="as-qs-reset" data-tooltip-text="Back to what its size has" hidden>Reset</button></div></div>
    <div class="form-group" data-for="city"><label id="as-qs-quarters">Quarters</label><div class="as-qs-features" role="group" aria-labelledby="as-qs-quarters">${QUARTERS.map((k) => box(`s-q-${k}`, QUARTER_LABELS[k])).join("")}</div></div>
    <div class="as-qs-two" data-for="city">${yesNo("citadel", "Citadel")}${select("walls", "Walls", QUICK_WALLS, WALL_LABELS, true).replace(ANY, `<option value="">Any (by Its People)</option>`).replace("<select ", '<select data-tooltip-text="A second ring from about 12,000 people and a third from about 36,000; a ring left unwalled keeps a ring street where its wall stood" ')}</div>
    <div class="as-qs-two" data-for="city">${select("institutions", "Institutions", ["none", "all"], { none: "None", all: "All of Them" }, true).replace(ANY, `<option value="">Any (by Its People)</option>`).replace("<select ", '<select data-tooltip-text="A hospital, a bathhouse, a great inn, an arsenal, an exchange, a college, an arena, an archive or a mooring mast, each a compound in the ward that suits it; Describe It can ask for some" ')}${select("precinct", "Precinct", PRECINCTS, PRECINCT_LABELS, true).replace(ANY, `<option value="">Any (by Its Size)</option>`).replace("<select ", '<select data-tooltip-text="A walled palace or sanctuary inside the city, on its high point or near its middle: a gate to an outer court, a second gate to an inner court, a garden behind. A metropolis has one, a city now and then" ')}</div>
    <div class="form-group" data-for="city"><label id="as-qs-outside">Also</label><div class="as-qs-features" role="group" aria-labelledby="as-qs-outside">${box("s-o-suburbs", "Suburbs")}${box("s-o-cemetery", "Cemeteries")}${box("s-o-mills", "Mills")}</div></div>
  </section>`;
}

/** How each density reads in the dialog. */
const DENSITY_LABELS = { usual: "Usual", crowded: "Crowded (Less Ground)", open: "Open (More Ground)" };

/** What a village's or town's buildings and places are when left to it: true, false, or null (now and then). */
function hasDefaults(size, water, surroundings, people = 0) {
  if (!size) return { ...Object.fromEntries(HAS.map((k) => [k, null])), walled: false };
  // (a watermill needs running water: a river or a stream, not a sea or a lake)
  const hamlet = size === "hamlet", wet = water === "river" || water === "stream";
  const fieldy = !surroundings ? null : surroundings === "farmland" || surroundings === "mixed";
  return {
    temple: !hamlet, inn: !hamlet, smithy: hamlet ? null : true,
    cemetery: size === "town",
    watermill: !water ? null : !wet ? false : hamlet ? null : true,
    windmill: hamlet || fieldy === false ? false : size === "town" && fieldy ? true : null,
    // (a town of a walled town's people is walled, as Quick Start makes it: census.mjs)
    walled: size === "town" && people >= WALL_RING.first,
  };
}

/**
 * Wires the tab: the description read a moment after typing stops, its chips and their ×, the choices that follow
 * the size, and choices made by hand. A chip and a choice by hand for the same thing: the later wins. Returns
 * { flush, options }: flush reads a description still waiting; options() gives Quick Start's options from the form
 * (name and seed aside).
 */
export function wireSettlementTab(root, fill = null) {
  const form = root.closest("form") ?? root;
  const text = root.querySelector('[name="s-describe"]'), chips = root.querySelector(".as-qs-chips");
  const el = (n) => form.elements[n];
  const removed = new Set(); // (chips taken out, "key=value", while the description still says them)
  // (a region's place: the size its people make it at least, until a size is picked by hand)
  let floor = PEOPLE[fill?.sizeFloor] ? fill.sizeFloor : null;
  const sizeFor = (n) => { const own = sizeOf(n, el("s-density").value || "usual"); return floor ? largerSize(own, floor) : own; };
  const hand = {}; // (key: { v, t }, set by hand; keys size, center, has.temple, quarters.poor, outside.citadel ...)
  const seen = new Map(); // ("key=value": when the chip first showed, while it shows)
  let kept = [], clock = 0, timer = null, shownName = "", lastHTML = "", lastText = "", textAt = 0;

  const firstOf = (s) => [...s.options].find((o) => o.value && !o.disabled)?.value ?? "";
  const chipFor = (key) => kept.find((c) => c.key === key);
  /** Whichever of the chip and the hand's choice came later. */
  const handWins = (key) => { const h = hand[key], c = chipFor(key); return !!h && (!c || h.t > (seen.get(`${c.key}=${c.value}`) ?? 0)); };
  const known = (key) => key in hand || !!chipFor(key);
  const value = (key) => (handWins(key) ? hand[key].v : chipFor(key)?.value);
  /** When the value shown for a key was said or set (-1 when neither). */
  const at = (key) => (handWins(key) ? hand[key].t : chipFor(key) ? seen.get(`${chipFor(key).key}=${chipFor(key).value}`) ?? 0 : -1);
  const setHand = (key, v) => { hand[key] = { v, t: ++clock }; };
  const why = (b, short) => {
    b.disabled = !!short;
    const label = b.closest("label");
    label.classList.toggle("as-off", !!short);
    label.querySelector(".as-why").textContent = short ? ` (${short})` : "";
  };

  /** Sets the form from what's said and set by hand, everything else to its first value or the size's own, then grays out. */
  const draw = () => {
    // (a choice neither said nor set shows its first value, as the dialog always has; a city's river and land Any)
    for (const k of ["size", "season", "water", "roads", "surroundings", "center", "river", "shape"]) el(`s-${k}`).value = known(k) ? value(k) ?? "" : QUICK_ANY.includes(k) ? "" : QUICK[k][0];
    el("s-high").value = known("high") ? value("high") ?? "none" : "none";
    el("s-form").value = known("form") && VILLAGE_FORMS.includes(value("form")) ? value("form") : "";
    el("s-camp").value = known("camp") && CAMPS.includes(value("camp")) ? value("camp") : "none";
    el("s-gradient").value = known("gradient") && GRADIENTS.includes(value("gradient")) ? value("gradient") : "none";
    el("s-precinct").value = known("precinct") && PRECINCTS.includes(value("precinct")) ? value("precinct") : "";
    // (some asked for in the Describe box: shown as said)
    const inst = el("s-institutions"), iv = known("institutions") ? String(value("institutions") ?? "") : "";
    inst.querySelector("option[data-said]")?.remove();
    if (iv && iv !== "none" && iv !== "all") inst.insertAdjacentHTML("beforeend", `<option value="${esc(iv)}" data-said>${esc(titleCase(chipFor("institutions")?.label ?? "As Described"))}</option>`);
    inst.value = iv;
    el("s-ground").value = known("ground") && GROUNDS.includes(value("ground")) ? value("ground") : "gentle";
    // (several asked for in the Describe box: shown as they were said)
    const marks = el("s-landmarks"), mv = known("landmarks") ? String(value("landmarks") ?? "") : "";
    marks.querySelector("option[data-said]")?.remove();
    if (mv.includes(",")) marks.insertAdjacentHTML("beforeend", `<option value="${esc(mv)}" data-said>${esc(titleCase(chipFor("landmarks")?.label ?? "As Described"))}</option>`);
    marks.value = mv;
    // (people, said or typed, set the size, unless a size of another kind was said or set since: the later wins; the
    // box shows the size's own people as its hint, and Density is for people only)
    el("s-density").value = known("density") ? value("density") ?? "usual" : "usual";
    const said = known("people") ? Number(value("people")) : NaN;
    const later = known("size") && value("size") !== sizeFor(said) && at("size") > at("people");
    // (a number under the fewest is made the fewest, as Quick Start does)
    const people = Number.isFinite(said) && said > 0 && !later ? said : NaN;
    el("s-people").value = Number.isFinite(people) ? String(people) : "";
    if (Number.isFinite(people)) el("s-size").value = sizeFor(people);
    el("s-people").placeholder = `By its size (${peopleText(PEOPLE[el("s-size").value] ?? PEOPLE.village)})`;
    el("s-density").disabled = !Number.isFinite(people);
    root.querySelector('[data-field="density"]').classList.toggle("as-off", !Number.isFinite(people));
    // (a name the description gave and no longer gives is cleared, unless it was typed over)
    if (el("name")) {
      if (known("name")) el("name").value = shownName = value("name") ?? "";
      else if (shownName && el("name").value === shownName) el("name").value = shownName = "";
    }
    const size = el("s-size").value, city = CITIES.includes(size), lacks = quickLacks(size || "village");
    // (a village's form only once the place is a village: on Any the seed may make it a hamlet or a town)
    if (!size) lacks.form = "A village's";
    // (the size's own sections)
    for (const s of root.querySelectorAll("[data-for]")) s.hidden = s.dataset.for === "city" ? !city : city;
    // Center, water: what the size can't have, grayed out, each saying whose it is (a dropdown shows no tooltips)
    for (const [k, labels] of [["center", CENTER_LABELS], ["water", QUICK_LABELS.water]]) {
      const s = el(`s-${k}`);
      for (const o of s.options) {
        if (!o.value) continue;
        const w = lacks[k]?.[o.value] ?? "", short = !w ? "" : city ? (k === "water" ? "a river in a city" : "a village's or town's") : "a city's";
        o.disabled = !!w;
        o.textContent = `${titleCase(String(labels[o.value] ?? o.value).replace(/ \(a city\)$/, ""))}${short ? ` (${short})` : ""}`;
      }
      if (s.selectedOptions[0]?.disabled) s.value = firstOf(s);
    }
    // (a choice that's all a city's says so in place of Any)
    const anyText = (s, t) => { s.options[[...s.options].findIndex((o) => !o.value)].textContent = t || "Any (by the Seed)"; };
    for (const k of ["river", "shape", "form"]) {
      const w = lacks[k], s = el(`s-${k}`);
      s.disabled = !!w;
      if (w) s.value = "";
      anyText(s, w);
      root.querySelector(`[data-field="${k}"]`).classList.toggle("as-off", !!w);
    }
    const water = el("s-water").value, sur = el("s-surroundings").value, center = el("s-center").value;
    // A village's or town's buildings and places: said or set, else the size's own (now-and-then ones half-checked)
    const def = hasDefaults(size || null, water || null, sur || null, Number.isFinite(people) ? people : 0);
    for (const k of HAS) {
      // (a watermill needs running water: not with no water, nor on a sea coast or a lake shore alone)
      const b = el(`s-h-${k}`), off = k === "watermill" && ["none", "coast", "lake"].includes(water) ? "needs a river or stream" : "";
      const v = known(`has.${k}`) ? !!value(`has.${k}`) : def[k];
      b.indeterminate = v === null && !off;
      b.checked = !off && v === true;
      why(b, off);
      const label = b.closest("label");
      if (!off && !known(`has.${k}`)) label.dataset.tooltipText = v === null ? "Now and then, by the seed, until you check or clear it" : "As its size has it, until you check or clear it";
      else delete label.dataset.tooltipText;
    }
    root.querySelector(".as-qs-reset").hidden = !HAS.some((k) => known(`has.${k}`));
    // A city's quarters (docks need water; a cathedral's or palace's quarter is kept), its citadel (the garrison's)
    // and old wall (a metropolis's)
    const lead = { cathedral: "temple", palace: "nobles" }[center];
    for (const k of QUARTERS) {
      const b = el(`s-q-${k}`), off = k === "docks" && water === "none" ? "needs water" : k === lead ? `the ${center}'s` : "";
      b.checked = k === lead || (!off && (known(`quarters.${k}`) ? !!value(`quarters.${k}`) : true));
      why(b, off);
    }
    {
      const s = el("s-o-citadel"), off = !el("s-q-garrison").checked;
      const v = known("outside.citadel") ? value("outside.citadel") : null;
      s.value = off || v === null || v === undefined ? "" : v ? "yes" : "no";
      s.disabled = off;
      anyText(s, off ? "None without the garrison" : "");
      root.querySelector('[data-field="citadel"]').classList.toggle("as-off", off);
    }
    el("s-walls").value = known("walls") ? String(value("walls") ?? "") : "";
    for (const k of ["suburbs", "cemetery", "mills"]) {
      const b = el(`s-o-${k}`), off = "";
      b.checked = !off && (known(`outside.${k}`) ? !!value(`outside.${k}`) : true);
      why(b, off);
    }
  };

  const apply = () => {
    clearTimeout(timer); timer = null;
    const t = text.value.trim();
    // (a chip that shows because the text changed is new now; one that shows because the size changed by hand is as
    // old as the text, so it doesn't win over choices made since)
    if (t !== lastText) { lastText = t; textAt = ++clock; }
    const note = (r, at) => { for (const c of r.chips) { const id = `${c.key}=${c.value}`; if (!seen.has(id)) seen.set(id, at); } };
    const formWater = { water: el("s-water").value };
    const own = t ? readPlace(t, formWater) : { chips: [], skipped: [], unknown: [], choices: {} };
    note(own, textAt);
    kept = own.chips.filter((c) => !removed.has(`${c.key}=${c.value}`));
    // (read again for the size the form shows when that's not the size it says, so its chips fit the form; Any by
    // hand reads as a village's, as the form shows)
    const size = handWins("size") ? hand.size.v || "village" : chipFor("size")?.value;
    let read = own;
    if (t && size && size !== own.choices.size) { read = readPlace(t, { size, ...formWater }); note(read, textAt); }
    // (forgotten only when neither read has it: a size changed and back brings nothing back over the hand's choices)
    const now = new Set([...own.chips, ...read.chips].map((c) => `${c.key}=${c.value}`));
    for (const id of [...seen.keys()]) if (!now.has(id)) seen.delete(id);
    for (const id of [...removed]) if (!now.has(id)) removed.delete(id);
    kept = read.chips.filter((c) => !removed.has(`${c.key}=${c.value}`));
    draw();
    const html = [
      kept.length || read.skipped.length || read.unknown.length ? `<div class="hint">What it understood (each also set in the form below; × takes it out):</div>` : "",
      ...kept.map((c) => {
        // (people typed are text: the same number as the chip's is the chip's)
        const over = handWins(c.key) && String(hand[c.key].v) !== String(c.value);
        return `<span class="as-qs-chip${over ? " as-later" : ""}" data-chip="${esc(`${c.key}=${c.value}`)}">${esc(c.key === "name" ? c.label : titleCase(c.label))}${over ? " (changed below)" : ""} <button type="button" class="as-qs-x" aria-label="Take out ${esc(c.label)}" data-tooltip-text="Take this out">×</button></span>`;
      }),
      ...read.skipped.map((k) => `<span class="as-qs-chip as-unknown" role="note" aria-label="${esc(`${k.label}: left out. ${k.why}`)}" data-tooltip-text="${esc(k.why)}">${esc(titleCase(k.label))}: Left Out</span>`),
      ...read.unknown.map((w) => `<span class="as-qs-chip as-unknown" data-tooltip-text="Not understood: left out">${esc(w)}</span>`),
    ].join("");
    // (only when it changed, so a screen reader doesn't read the list again at every click)
    if (html !== lastHTML) chips.innerHTML = lastHTML = html;
  };

  text.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(apply, 250); });
  chips.addEventListener("click", (event) => {
    const x = event.target.closest(".as-qs-x");
    if (!x) return;
    event.preventDefault();
    const at = [...chips.querySelectorAll(".as-qs-x")].indexOf(x);
    removed.add(x.closest("[data-chip]").dataset.chip);
    apply();
    // (focus to the next chip's ×, else the text, so the keyboard isn't left nowhere)
    const xs = chips.querySelectorAll(".as-qs-x");
    (xs[Math.min(at, xs.length - 1)] ?? text).focus();
  });
  // A village's or town's buildings and places back to its size's: what's set by hand forgotten, what's said taken out
  root.querySelector(".as-qs-reset").addEventListener("click", (event) => {
    event.preventDefault();
    for (const k of HAS) { delete hand[`has.${k}`]; const c = chipFor(`has.${k}`); if (c) removed.add(`${c.key}=${c.value}`); }
    apply();
  });
  // A choice made by hand ("" is Any, chosen)
  const keyOf = (n) => {
    if (!n?.startsWith("s-") || n === "s-describe") return null;
    const m = n.match(/^s-(h|q|o)-(\w+)$/);
    return m ? `${{ h: "has", q: "quarters", o: "outside" }[m[1]]}.${m[2]}` : n.slice(2);
  };
  form.addEventListener("change", (event) => {
    const t = event.target, key = keyOf(t?.name);
    if (!key) return;
    setHand(key, t.type === "checkbox" ? t.checked : key === "outside.citadel" ? (t.value === "" ? null : t.value === "yes") : t.value);
    // (a size picked by hand is that size's people: any number said or typed is let go; a number typed is its size)
    if (key === "size") { floor = null; delete hand.people; const c = chipFor("people"); if (c) removed.add(`${c.key}=${c.value}`); }
    if (key === "people" && Number(t.value) > 0) setHand("size", sizeFor(Number(t.value)));
    // (a density changed: the size the people make at it, as if they were typed again)
    if (key === "density" && known("people") && Number(value("people")) > 0 && key in hand) setHand("size", sizeFor(Number(value("people"))));
    apply();
  });
  el("name")?.addEventListener("input", () => setHand("name", el("name").value));
  // (a region's place: its choices as if set by hand, so the Describe box can still change them)
  if (fill) for (const k of ["size", "season", "water", "roads", "surroundings", "river", "high", "ground", "name", "people"]) if (fill[k] !== undefined && fill[k] !== null) setHand(k, fill[k]);
  // (what the region map decided of it: walls and a temple, a city's citadel)
  if (fill) { for (const [k, v] of Object.entries(fill.has ?? {})) if (HAS.includes(k)) setHand(`has.${k}`, !!v); if (fill.outside && "citadel" in fill.outside) setHand("outside.citadel", !!fill.outside.citadel); }
  draw();

  /** Quick Start's options from the form: choices on Any, and boxes neither said nor set by hand, left out. */
  const options = () => {
    const o = {};
    for (const k of ["size", "season", "water", "roads", "surroundings", "center", "river", "shape", "form"]) { const s = el(`s-${k}`); if (s?.value && !s.disabled) o[k] = s.value; }
    const people = Number(el("s-people").value);
    if (Number.isFinite(people) && people > 0) { o.people = Math.max(PEOPLE_RANGE[0], Math.min(PEOPLE_RANGE[1], Math.round(people))); o.density = el("s-density").value || "usual"; if (floor) o.sizeFloor = floor; }
    const size = el("s-size").value;
    if (!CITIES.includes(size) && el("s-high").value !== "none") o.high = el("s-high").value;
    if (CAMPS.includes(el("s-camp").value) && el("s-camp").value !== "none") o.camp = el("s-camp").value;
    if (GRADIENTS.includes(el("s-gradient").value) && el("s-gradient").value !== "none") o.gradient = el("s-gradient").value;
    if (GROUNDS.includes(el("s-ground").value) && el("s-ground").value !== "gentle") o.ground = el("s-ground").value;
    const mv = el("s-landmarks").value;
    if (mv === "none") o.landmarks = "none";
    else if (mv) o.landmarks = mv.split(",").filter((k) => LANDMARKS.includes(k));
    if (CITIES.includes(size)) {
      if (QUARTERS.some((k) => known(`quarters.${k}`) || el(`s-q-${k}`).disabled)) o.quarters = QUARTERS.filter((k) => el(`s-q-${k}`).checked);
      const out = {};
      if (!el("s-q-garrison").checked) out.citadel = false;
      else if (el("s-o-citadel").value) out.citadel = el("s-o-citadel").value === "yes";
      for (const k of ["suburbs", "cemetery", "mills"]) if (!el(`s-o-${k}`).checked && !el(`s-o-${k}`).disabled) out[k] = false;
      if (QUICK_WALLS.includes(Number(el("s-walls").value))) o.walls = Number(el("s-walls").value);
      else if (known("outside.oldWall")) out.oldWall = !!value("outside.oldWall");
      const iv = el("s-institutions").value;
      if (iv === "none") o.institutions = "none";
      else if (iv === "all") o.institutions = [...COMPOUND_INSTITUTIONS];
      else if (iv) o.institutions = iv.split(",").filter((k) => COMPOUND_INSTITUTIONS.includes(k));
      if (PRECINCTS.includes(el("s-precinct").value)) o.precinct = el("s-precinct").value;
      if (Object.keys(out).length) o.outside = out;
    } else {
      const has = {};
      for (const k of HAS) if (known(`has.${k}`) && !el(`s-h-${k}`).disabled) has[k] = !!value(`has.${k}`);
      if (Object.keys(has).length) o.has = has;
    }
    return o;
  };
  return { flush: () => { if (timer) apply(); }, options };
}
