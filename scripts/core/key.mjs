/**
 * A designed dungeon's GM key: its rooms numbered in the order a party walking in from the entrance reaches
 * them, level by level (one count through the whole dungeon), with what each room is; its traps, secret doors, locks
 * and keys, set pieces, how its levels join, and where a big creature can't go. From a battle layout; null for one
 * with no designed dungeon. Squares are the layout's. Pure.
 */

import { pointInPolygon } from "./geom.mjs";

/**
 * The key: { floors: [{ floor, name, rooms: [{ n, id, name, note, at, poly }], traps, secrets, shifts, locks, levers, stairs }],
 * numbers: Map(pin id -> n), routes: [lines], count }. A level's name is Level 1 and down.
 */
export function dungeonKey(L) {
  const rocks = (L?.items ?? []).filter((i) => i.kind === "rock" && i.style === "dungeon");
  // (only a designed dungeon's: one whose rooms are laid as rooms with pins)
  if (!rocks.length || !(L.items ?? []).some((i) => i.kind === "interior" && /\/room-/.test(i.id ?? ""))) return null;
  // (each dungeon area on its own, its levels from the top: a map can hold two)
  const areas = [...new Set(rocks.map((r) => r.from ?? null))];
  const numbers = new Map(), out = [];
  let n = 0;
  const center = (poly) => [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
  for (const area of areas) {
    const mine = rocks.filter((r) => (r.from ?? null) === area);
    const floors = [...new Set(mine.map((r) => r.floor ?? 0))].sort((a, b) => b - a);
    const start = out.length;
    for (const fl of floors) {
      const on = (i) => (i.floor ?? 0) === fl && (i.from ?? null) === area;
      const rock = mine.find((r) => (r.floor ?? 0) === fl);
      const open = (x, y) => rock.holes.filter((h) => pointInPolygon([x + 0.5, y + 0.5], h)).length % 2 === 1;
      const hiddenAt = (x, y) => (rock.hidden ?? []).some((h) => pointInPolygon([x + 0.5, y + 0.5], h));
      // (walked as a party walks: rooms behind a secret way numbered after, by how far they lie)
      const walk = open;
      const rooms = L.items.filter((i) => i.kind === "interior" && on(i) && i.id.includes("/room-")).map((i) => {
        const pin = L.items.find((p) => p.kind === "story" && on(p) && p.id === i.id.replace("/room-", "/pin-"));
        return { id: pin?.id ?? i.id, name: (pin?.name ?? "A Room").replace(/ \(Level \d+\)$/, ""), note: pin?.note ?? "", at: pin?.at ?? center(i.rooms[0].poly), poly: i.rooms[0].poly };
      });
      // (walking distance from the way in, square by square; rooms behind a secret way after, by how far they lie)
      const way = rooms.find((q) => /^The way in/.test(q.note)) ?? rooms[0];
      const dist = new Map();
      if (way) {
        const s = [Math.floor(way.at[0]), Math.floor(way.at[1])], q = [s];
        dist.set(`${s}`, 0);
        for (let k = 0; k < q.length; k++) {
          const [x, y] = q[k], d = dist.get(`${x},${y}`);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const key = `${x + dx},${y + dy}`; if (!dist.has(key) && walk(x + dx, y + dy)) { dist.set(key, d + 1); q.push([x + dx, y + dy]); } }
        }
      }
      const far = (q) => dist.get(`${Math.floor(q.at[0])},${Math.floor(q.at[1])}`) ?? 1e6 + Math.hypot(q.at[0] - (way?.at[0] ?? 0), q.at[1] - (way?.at[1] ?? 0));
      rooms.sort((a, b) => far(a) - far(b) || a.at[1] - b.at[1] || a.at[0] - b.at[0]);
      for (const q of rooms) { q.n = ++n; numbers.set(q.id, q.n); }
      const roomAt = (p) => rooms.find((q) => pointInPolygon(p, q.poly)) ?? null;
      const nearest = (p) => rooms.reduce((b, q) => (!b || Math.hypot(q.at[0] - p[0], q.at[1] - p[1]) < Math.hypot(b.at[0] - p[0], b.at[1] - p[1]) ? q : b), null);
      const where = (p) => { const q = roomAt(p); return q ? `in ${q.n}` : nearest(p) ? `in the passage near ${nearest(p).n}` : "in a passage"; };
      // (the rooms either side of a door: the one it opens into, and the one or the passage it opens from)
      const sides = (d) => {
        const m = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], v = d.a[0] === d.b[0];
        const p1 = v ? [m[0] - 0.3, m[1]] : [m[0], m[1] - 0.3], p2 = v ? [m[0] + 0.3, m[1]] : [m[0], m[1] + 0.3];
        return [roomAt(p1), roomAt(p2)];
      };
      // (where a secret door's far side leads: along the hidden squares to a room, or to open passage beside one)
      const beyond = (d, from) => {
        const m = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], v = d.a[0] === d.b[0];
        const far = [[v ? m[0] - 0.5 : m[0], v ? m[1] : m[1] - 0.5], [v ? m[0] + 0.5 : m[0], v ? m[1] : m[1] + 0.5]].map(([x, y]) => [Math.floor(x), Math.floor(y)]).find(([x, y]) => !from || !pointInPolygon([x + 0.5, y + 0.5], from.poly));
        if (!far) return null;
        const seen = new Set([`${far}`]), q = [far];
        for (let k = 0; k < q.length && k < 4000; k++) {
          const [x, y] = q[k], room = roomAt([x + 0.5, y + 0.5]);
          if (room && room !== from) return { room };
          if (!hiddenAt(x, y) && open(x, y) && k) return { passage: nearest([x + 0.5, y + 0.5]) };
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const key = `${x + dx},${y + dy}`; if (!seen.has(key) && (hiddenAt(x + dx, y + dy) || open(x + dx, y + dy)) && !(from && pointInPolygon([x + dx + 0.5, y + dy + 0.5], from.poly))) { seen.add(key); q.push([x + dx, y + dy]); } }
        }
        return null;
      };
      const doors = L.items.filter((d) => d.kind === "door" && on(d));
      const traps = L.items.filter((t) => t.kind === "trap" && on(t)).map((t) => ({ name: t.name, where: where(center(t.poly)), note: t.note, at: center(t.poly), poly: t.poly, trap: t.trap }));
      const secrets = doors.filter((d) => d.secret).map((d) => {
        const [a, b] = sides(d), from = a ?? b, to = a && b ? { room: a === from ? b : a } : beyond(d, from);
        const text = from && to?.room ? `between ${Math.min(from.n, to.room.n)} and ${Math.max(from.n, to.room.n)}${a && b ? "" : ", by a hidden passage"}` : from && to?.passage ? `from ${from.n} to a passage by ${to.passage.n}` : from ? `from ${from.n} to a hidden way` : "on a hidden way";
        return { at: [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], a: d.a, b: d.b, text };
      });
      // (a maze's shifting doors, by group: A shut when the scene is made, B open)
      const shifts = doors.filter((d) => d.shift).map((d) => {
        const at = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
        return { at, a: d.a, b: d.b, group: d.shift, text: `Group ${d.shift} (${d.shift === "A" ? "shut" : "open"} at first), ${where(at)}` };
      }).sort((x, y) => x.group.localeCompare(y.group));
      const levers = L.items.filter((l) => l.kind === "lever" && on(l));
      const leverRoom = new Map(levers.map((l) => [l.id, roomAt(l.at)]));
      const locks = doors.filter((d) => d.locked && !d.shift).map((d) => {
        const [a, b] = sides(d), into = [a, b].filter(Boolean).sort((x, y) => y.n - x.n)[0];
        const by = d.needs?.length ? d.needs.map((id) => leverRoom.get(id)?.n).filter(Boolean) : [];
        return { at: [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], a: d.a, b: d.b, text: `The ${d.vault ? "vault door" : d.portcullis ? "portcullis" : "door"} into ${into ? into.n : "a room"}${by.length ? `: opened by the lever${by.length > 1 ? "s" : ""} in ${by.join(" and ")}` : ": locked (its key's room says so)"}.` };
      });
      const stairs = L.items.filter((s) => s.kind === "stairs" && Array.isArray(s.box) && (s.floors ?? []).includes(fl) && s.floors.includes(fl - 1)).map((s) => ({ at: center(s.box), box: s.box, from: roomAt(center(s.box)), down: fl - 1 }));
      const drops = L.items.filter((t) => t.kind === "trap" && on(t) && t.to?.down != null).map((t) => ({ at: center(t.poly), from: roomAt(center(t.poly)), down: t.to.down }));
      out.push({ floor: fl, area, name: `${areas.length > 1 ? `${String(area ?? "Dungeon").replace(/^./, (c) => c.toUpperCase())}, ` : ""}Level ${1 - fl}`, rooms, traps, secrets, shifts, locks, levers: levers.map((l) => ({ at: l.at, a: l.a, b: l.b, room: leverRoom.get(l.id)?.n ?? null })), stairs, drops });
    }
    // (where each level's stairs and pits come down: the room on the level below)
    for (let k = start; k < out.length - 1; k++) {
      const lower = out[k + 1];
      for (const s of [...out[k].stairs, ...out[k].drops]) s.to = lower.rooms.find((q) => pointInPolygon(s.at, q.poly)) ?? null;
    }
  }
  // (where a Large creature can't go: the notes that say it, then the smaller places it misses; on a map of levels each
  // line names its level)
  const routes = [...(L.notes ?? []).map((x) => x.message).filter((m) => /Large creature/.test(m)), ...(L.routes ?? [])];
  return { floors: out, numbers, routes, count: n };
}

/** The key as a journal page's text (HTML). esc: the escaper for names and notes. */
export function keyHtml(key, esc = (t) => String(t ?? "")) {
  const li = (t) => `<li>${t}</li>`, many = key.floors.length > 1, parts = [];
  for (const f of key.floors) {
    if (many) parts.push(`<h2>${esc(f.name)}</h2>`);
    parts.push(`<ol start="${f.rooms[0]?.n ?? 1}">${f.rooms.map((q) => li(`<strong>${esc(q.name)}.</strong> ${esc(q.note)}`)).join("")}</ol>`);
    if (f.traps.length) parts.push(`<h3>Traps</h3><ul>${f.traps.map((t) => li(`<strong>${esc(t.name)}</strong> ${esc(t.where)}: ${esc(t.note)}`)).join("")}</ul>`);
    if (f.secrets.length) parts.push(`<h3>Secret Doors</h3><ul>${f.secrets.map((s) => li(`A secret door ${esc(s.text)}.`)).join("")}</ul>`);
    if (f.shifts?.length) parts.push(`<h3>Shifting Doors</h3><ul>${f.shifts.map((s) => li(`${esc(s.text)}.`)).join("")}</ul>`);
    if (f.locks.length || f.levers.length) parts.push(`<h3>Locks and Levers</h3><ul>${[...f.locks.map((l) => li(esc(l.text))), ...f.levers.map((l) => li(`A lever${l.room ? ` in ${l.room}` : ""}.`))].join("")}</ul>`);
    const down = [...f.stairs.map((s) => `Stairs${s.from ? ` in ${s.from.n}` : ""} go down to ${s.to ? `${s.to.n} on ` : ""}Level ${1 - s.down}.`), ...f.drops.map((d) => `A pit${d.from ? ` in ${d.from.n}` : ""} drops to ${d.to ? d.to.n : "a passage"} on Level ${1 - d.down}.`)];
    if (down.length) parts.push(`<h3>Down</h3><ul>${down.map((t) => li(esc(t))).join("")}</ul>`);
  }
  if (key.routes.length) parts.push(`<h3>Getting Around</h3><ul>${key.routes.map((t) => li(esc(t))).join("")}</ul>`);
  return parts.join("");
}
