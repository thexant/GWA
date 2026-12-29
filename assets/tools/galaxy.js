"use strict";
// The galaxy half of a map preset or a campaign file, which use the same keys: planets, surfaces, regions, names, supply
// lines, points of interest, celestial states, burn levels and zones. Rules and checks only; mapedit.js draws it.
(function (root) {
  const GWA = root.GWA;
  const D = GWA.data;
  const G = GWA.galaxy = {};

  G.EARTH = 0; G.OSHAUNE = 212; G.SEASSE = 227; G.CYBERSTAN = 260;
  G.ADDED_MIN = 275; G.ADDED_MAX = 511; G.REGION_CAPACITY = 512;
  G.NATIVE = { 212: { label: "Hive World (Oshaune's own)", faction: 2 }, 227: { label: "Void Forest (Seasse's own)", faction: 4 } };
  G.SURFACES = [
    ["original", "Original", "The planet's own terrain, or the biome you choose."],
    ["standard", "Plain", "An ordinary surface in place of a special one."],
    ["hive", "Hive World", "Active while the Terminids hold the planet. No regions."],
    ["void", "Void Forest", "Active while the Illuminate hold the planet. No regions."],
    ["native", "Native special world", "Oshaune's Hive World or Seasse's Void Forest."],
  ];
  G.HIVES = [["", "Brighter (as Oshaune)"], ["omicron", "Browner (as Omicron)"]];
  G.REGIONS = [["own", "Original region"], ["settlement", "Settlement"], ["town", "Town"], ["city", "City"], ["megacity", "Megacity"], ["megafactory", "Megafactory"]];
  G.CELESTIAL = [[0, "Default"], [1, "Normal"], [2, "Conventional Black Hole"], [3, "Singularity"], [4, "Fractured Planet"]];
  G.TIERS = ["Freed", "Light", "Moderate", "Heavy", "Source"];
  G.ZONES = [["gloom", "The Gloom", 2], ["void", "The Void", 4], ["airspace", "The Automaton Airspace", 3]];

  const BASE = new Map(D.planets.map((p) => [p.i, p]));
  G.base = (i) => BASE.get(i) || null;
  G.biomes = D.biomes;
  const BIOME = new Map(D.biomes.map((b) => [b.id, b]));
  G.biome = (id) => BIOME.get(id) || null;
  G.poiType = (id) => D.poi.types.find((t) => t.id === id) || null;

  // ---- the parts, filled in where a file leaves them out

  G.ensure = (m) => {
    if (!GWA.isObject(m.galaxy)) m.galaxy = {};
    for (const k of ["added", "removed", "moved", "sectors"]) if (!Array.isArray(m.galaxy[k])) m.galaxy[k] = [];
    if (!GWA.isObject(m.names)) m.names = { enabled: false };
    if (m.names.enabled === undefined) m.names.enabled = false;
    for (const k of ["sectors", "planets", "regions"]) if (!Array.isArray(m.names[k])) m.names[k] = [];
    for (const k of ["environments", "pois", "celestial", "celestialCards", "burn", "playerLinks"]) if (!Array.isArray(m[k])) m[k] = [];
    if (m.links === undefined) m.links = null;
    if (!GWA.isObject(m.zones)) m.zones = {};
    if (!Array.isArray(m.zones.zones)) m.zones.zones = [];
    return m;
  };
  G.blank = () => G.ensure({ schemaVersion: D.schemaVersion });

  const row = (list, i, key = "planet") => list.find((r) => r[key] === i);
  const drop = (list, test) => { for (let n = list.length - 1; n >= 0; n--) if (test(list[n])) list.splice(n, 1); };
  const put = (list, item, key = "planet") => { const at = list.findIndex((r) => r[key] > item[key]); if (at < 0) list.push(item); else list.splice(at, 0, item); };
  G.row = row;

  // ---- planets

  G.added = (m, i) => row(m.galaxy.added, i, "index");
  G.removed = (m, i) => m.galaxy.removed.includes(i);
  G.exists = (m, i) => (BASE.has(i) || !!G.added(m, i)) && !G.removed(m, i);
  // { i, name, base, sector, x, y, health, biome, regions, factories, added, removed, moved }
  G.planet = (m, i) => {
    const p = BASE.get(i), a = p ? null : G.added(m, i);
    if (!p && !a) return null;
    const moved = row(m.galaxy.moved, i, "index"), sector = row(m.galaxy.sectors, i, "index"), named = p && row(m.names.planets, i);
    const from = p || { n: a.name, s: a.sector, x: a.x, y: a.y, h: a.maxHealth === undefined ? 1000000 : a.maxHealth, b: a.biome, r: [], f: [] };
    return {
      i, base: from.n, name: named && named.name ? named.name : from.n, sector: sector ? sector.sector : from.s, home: from.s,
      x: moved ? moved.x : from.x, y: moved ? moved.y : from.y, fromX: from.x, fromY: from.y, health: from.h, biome: from.b,
      regions: from.r, factories: from.f, blocked: !!from.blocked, added: !!a, removed: G.removed(m, i), moved: !!moved, renamed: !!(named && named.name && named.name !== from.n),
    };
  };
  G.all = (m) => {
    const ids = [...BASE.keys(), ...m.galaxy.added.map((a) => a.index)].filter((i, n, all) => all.indexOf(i) === n).sort((a, b) => a - b);
    return ids.map((i) => G.planet(m, i));
  };
  G.name = (m, i) => { const p = G.planet(m, i); return p ? p.name : `planet ${i}`; };
  G.sectorName = (m, key) => { const n = row(m.names.sectors, key, "sector"); return n && n.name ? n.name : key; };
  const round = (v) => Math.round(v * 1e4) / 1e4;

  const namesOn = (m) => { m.names.enabled = m.names.planets.length + m.names.regions.length + m.names.sectors.length > 0; };
  G.rename = (m, i, name) => {
    const a = BASE.has(i) ? null : G.added(m, i);
    if (a) { a.name = name; return; }
    drop(m.names.planets, (n) => n.planet === i);
    if (name && name !== BASE.get(i).n) put(m.names.planets, { planet: i, name, locked: true });
    namesOn(m);
  };
  G.renameSector = (m, key, name) => {
    drop(m.names.sectors, (n) => n.sector === key);
    if (name && name !== key) m.names.sectors.push({ sector: key, name, locked: true });
    namesOn(m);
  };
  G.regionName = (m, i, slot) => { const n = m.names.regions.find((r) => r.planet === i && r.region === slot); return n && n.name ? n.name : ""; };
  G.renameRegion = (m, i, slot, name) => {
    drop(m.names.regions, (n) => n.planet === i && n.region === slot);
    if (name) m.names.regions.push({ planet: i, region: slot, name, locked: true });
    m.names.regions.sort((a, b) => a.planet - b.planet || a.region - b.region);
    namesOn(m);
  };

  G.move = (m, i, x, y) => {
    const far = Math.hypot(x, y);
    if (far > 0.995) { x *= 0.995 / far; y *= 0.995 / far; }
    const a = BASE.has(i) ? null : G.added(m, i);
    if (a) { a.x = round(x); a.y = round(y); return; }
    drop(m.galaxy.moved, (r) => r.index === i);
    put(m.galaxy.moved, { index: i, x: round(x), y: round(y) }, "index");
  };
  G.moveBack = (m, i) => drop(m.galaxy.moved, (r) => r.index === i);
  G.setSector = (m, i, sector) => {
    const a = BASE.has(i) ? null : G.added(m, i);
    if (a) { a.sector = sector; return; }
    drop(m.galaxy.sectors, (r) => r.index === i);
    if (sector !== BASE.get(i).s) put(m.galaxy.sectors, { index: i, sector }, "index");
  };

  G.nearest = (m, x, y, test) => {
    let best = null, d = Infinity;
    for (const p of G.all(m)) {
      if (p.removed || !test(p)) continue;
      const far = Math.hypot(p.x - x, p.y - y);
      if (far < d) { d = far; best = p; }
    }
    return best;
  };
  G.add = (m, x, y) => {
    let i = G.ADDED_MIN;
    while (i <= G.ADDED_MAX && G.added(m, i)) i++;
    if (i > G.ADDED_MAX) return null;
    // Its sector and look come from the original planet closest to it, on the map or not: a blank map keeps its sectors.
    const near = G.all(m).filter((p) => !p.added).reduce((a, b) => Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a);
    const taken = m.galaxy.added.map((a) => a.name.toLowerCase());
    let n = 1;
    while (taken.includes(`new planet ${n}`)) n++;
    const biome = BIOME.get(near.biome) && BIOME.get(near.biome).regular ? near.biome : "moor_baseplanet";
    put(m.galaxy.added, { index: i, name: `New Planet ${n}`, sector: near.sector, x: round(x), y: round(y), biome, maxHealth: 1000000 }, "index");
    if (m.links) { const to = G.nearest(m, x, y, (p) => p.i !== i); if (to) m.links.push([Math.min(i, to.i), Math.max(i, to.i)]); }
    return i;
  };
  // Everything that names the planet goes with it, or the game would refuse the file.
  G.forget = (m, i) => {
    for (const k of ["environments", "pois", "celestial", "celestialCards", "burn"]) drop(m[k], (r) => r.planet === i);
    drop(m.names.planets, (r) => r.planet === i);
    drop(m.names.regions, (r) => r.planet === i);
    drop(m.playerLinks, ([a, b]) => a === i || b === i);
    if (m.links) drop(m.links, ([a, b]) => a === i || b === i);
    for (const z of m.zones.zones) drop(z.planets || [], (r) => r.planet === i);
    drop(m.zones.zones, (z) => z.source === i || !(z.planets || []).length);
    drop(m.galaxy.moved, (r) => r.index === i);
    drop(m.galaxy.sectors, (r) => r.index === i);
  };
  G.remove = (m, i) => {
    if (i === G.EARTH) return false;
    G.forget(m, i);
    if (BASE.has(i)) { m.galaxy.removed.push(i); m.galaxy.removed.sort((a, b) => a - b); } else drop(m.galaxy.added, (a) => a.index === i);
    return true;
  };
  G.restore = (m, i) => { drop(m.galaxy.removed, (r) => r === i); };

  // ---- surfaces and regions

  const PLAIN_ENV = (i) => ({ planet: i, surface: "original", regions: null });
  G.env = (m, i) => row(m.environments, i) || PLAIN_ENV(i);
  // Hive Caves lie over ordinary terrain: a Hive World, Oshaune and the supercolony have the hive's already.
  G.cavesAllowed = (m, i, env) => env.surface !== "hive" && !["bug_hiveworld", "primordial_bug"].includes(env.biome || (G.planet(m, i) || {}).biome);
  // Changes a planet's surface settings; a planet left as the game has it needs no entry.
  G.setEnv = (m, i, change) => {
    const env = { ...G.env(m, i) };
    change(env);
    const special = env.surface !== "original" && env.surface !== "standard";
    if (special) { delete env.biome; delete env.fallback; }
    if (!env.biome) { delete env.biome; delete env.fallback; }
    if (!env.sky) delete env.sky;
    if (env.surface !== "hive" || !env.hive) delete env.hive;
    if (!env.caves || !G.cavesAllowed(m, i, env)) delete env.caves;
    if (env.surface === "hive" || env.surface === "void") env.regions = G.planet(m, i).regions.length ? [] : env.regions && env.regions.length ? [] : env.regions;
    if (env.surface === "native") env.regions = null;
    if (Array.isArray(env.regions)) env.regions.sort((a, b) => a.slot - b.slot);
    drop(m.environments, (r) => r.planet === i);
    const rest = Object.keys(env).filter((k) => !["planet", "surface", "regions"].includes(k));
    if (env.surface !== "original" || env.regions !== null || rest.length) put(m.environments, env);
  };
  // The regions a planet will have: [{ slot, profile }].
  G.regions = (m, i) => {
    const env = G.env(m, i), p = G.planet(m, i);
    if (env.surface === "native") return [];
    if (Array.isArray(env.regions)) return env.regions;
    return p.regions.map((slot) => ({ slot, profile: "own" }));
  };
  // A settlement and a town are the "city" profile with a size.
  G.regionKind = (r) => r.profile === "city" && (r.size === "settlement" || r.size === "town") ? r.size : r.profile;
  G.setRegionKind = (r, kind) => { const small = kind === "settlement" || kind === "town"; r.profile = small ? "city" : kind; delete r.asCity; if (small) r.size = kind; else delete r.size; return r; };
  G.addRegion = (m, i, kind) => {
    const regions = G.regions(m, i).map((r) => ({ ...r })), used = regions.map((r) => r.slot);
    let slot = 0;
    while (used.includes(slot)) slot++;
    if (slot > 6) return false;
    const next = G.setRegionKind({ slot }, kind), profile = next.profile;
    // One slot of a profile can be used once per planet, so a second city lends another slot's layout.
    if (profile !== "own") { const sources = regions.filter((r) => r.profile === profile).map((r) => r.source === undefined ? r.slot : r.source); if (sources.includes(slot)) { let s = 0; while (sources.includes(s)) s++; next.source = s; } }
    G.setEnv(m, i, (env) => { env.regions = [...regions, next]; });
    return true;
  };

  G.clearRegions = (m) => {
    for (const p of G.all(m)) if (!p.removed && p.i !== G.EARTH && G.env(m, p.i).surface !== "native" && G.regions(m, p.i).length) G.setEnv(m, p.i, (e) => { e.regions = []; });
    drop(m.names.regions, (r) => r.planet !== G.EARTH);
  };

  // ---- supply lines

  const key = (a, b) => a < b ? `${a}-${b}` : `${b}-${a}`;
  G.linkKey = key;
  // The network the game builds itself: its own lines between planets on the map, then the shortest bridges until every
  // planet is connected (Kruskal by distance, ties by lower number).
  let cached = { key: "", links: [] };
  G.defaultLinks = (m) => {
    const live = G.all(m).filter((p) => !p.removed);
    const stamp = live.map((p) => `${p.i},${p.x},${p.y}`).join(";");
    if (cached.key === stamp) return cached.links;
    const alive = new Set(live.map((p) => p.i)), up = new Map(live.map((p) => [p.i, p.i]));
    const find = (i) => { while (up.get(i) !== i) { up.set(i, up.get(up.get(i))); i = up.get(i); } return i; };
    const links = D.links.filter(([a, b]) => alive.has(a) && alive.has(b)).map(([a, b]) => [a, b]);
    for (const [a, b] of links) up.set(find(a), find(b));
    const pairs = [];
    for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length; b++) {
      if (find(live[a].i) !== find(live[b].i)) pairs.push([(live[a].x - live[b].x) ** 2 + (live[a].y - live[b].y) ** 2, live[a].i, live[b].i]);
    }
    pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
    for (const [, a, b] of pairs) if (find(a) !== find(b)) { up.set(find(a), find(b)); links.push([a, b]); }
    cached = { key: stamp, links };
    return links;
  };
  // A network for a map cut out of the original one: the original lines that are left, then the shortest lines that cross
  // no other and pass no planet, until every planet is connected, has two ways out and the map is as dense as the original.
  G.tidyLinks = (m) => {
    const live = G.all(m).filter((p) => !p.removed), at = new Map(live.map((p) => [p.i, p])), links = [], used = new Set();
    const up = new Map(live.map((p) => [p.i, p.i])), ways = new Map(live.map((p) => [p.i, 0]));
    const find = (i) => { while (up.get(i) !== i) i = up.get(i); return i; };
    const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const cross = (a, b, c, d) => a !== c && a !== d && b !== c && b !== d && side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    const passes = (a, b) => live.some((p) => {
      if (p === a || p === b) return false;
      const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
      return t > 0 && t < 1 && Math.hypot(a.x + t * (b.x - a.x) - p.x, a.y + t * (b.y - a.y) - p.y) < 0.012;
    });
    const tryLink = (a, b) => {
      const p = at.get(a), q = at.get(b);
      if (used.has(key(a, b)) || passes(p, q) || links.some(([c, d]) => cross(p, q, at.get(c), at.get(d)))) return;
      used.add(key(a, b)); links.push([Math.min(a, b), Math.max(a, b)]); up.set(find(a), find(b));
      ways.set(a, ways.get(a) + 1); ways.set(b, ways.get(b) + 1);
    };
    const far = ([a, b]) => Math.hypot(at.get(a).x - at.get(b).x, at.get(a).y - at.get(b).y);
    const shortest = (list) => list.map((l) => [far(l), l]).sort((x, y) => x[0] - y[0] || x[1][0] - y[1][0] || x[1][1] - y[1][1]).map(([, l]) => l);
    const pairs = shortest(live.flatMap((p, n) => live.slice(n + 1).map((q) => [p.i, q.i])));
    for (const [a, b] of shortest(D.links.filter(([a, b]) => at.has(a) && at.has(b)))) tryLink(a, b);
    for (const [a, b] of pairs) if (find(a) !== find(b)) tryLink(a, b);
    for (const [a, b] of pairs) if (ways.get(a) < 2 || ways.get(b) < 2) tryLink(a, b);
    const enough = Math.round(live.length * (D.links.length + D.bridges.length) / D.planets.length);
    for (const [a, b] of pairs) { if (links.length >= enough) break; tryLink(a, b); }
    m.links = links.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  };
  G.links = (m) => m.links || G.defaultLinks(m);
  G.toggleLink = (m, a, b) => {
    if (!m.links) m.links = G.defaultLinks(m).map((l) => [...l]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    const at = m.links.findIndex(([x, y]) => key(x, y) === key(a, b));
    if (at >= 0) { m.links.splice(at, 1); drop(m.playerLinks, ([x, y]) => key(x, y) === key(a, b)); } else m.links.push([Math.min(a, b), Math.max(a, b)]);
  };
  G.neighbours = (m) => {
    const near = new Map(G.all(m).filter((p) => !p.removed).map((p) => [p.i, []]));
    for (const [a, b] of G.links(m)) if (near.has(a) && near.has(b)) { near.get(a).push(b); near.get(b).push(a); }
    return near;
  };
  // Planets no supply line leads to from Super Earth.
  G.cutOff = (m) => {
    const near = G.neighbours(m), seen = new Set([G.EARTH]), queue = [G.EARTH];
    while (queue.length) for (const n of near.get(queue.pop()) || []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    return [...near.keys()].filter((i) => !seen.has(i));
  };

  // ---- points of interest, celestial states, burn, zones

  G.poiName = (type) => {
    const names = type.names && type.names.length ? type.names : [type.name], words = type.words || [];
    return names[0].replace("{word}", words[0] || "").trim().slice(0, 40);
  };
  G.addPoi = (m, i, type, owner) => {
    const id = Math.max(0, ...m.pois.map((p) => p.id)) + 1;
    const t = G.poiType(type);
    m.pois.push({ id, planet: i, type, name: null, origin: t && t.origin ? t.origin : owner || 1, manual: true, note: null });
    m.poiNext = Math.max(m.poiNext || 1, id + 1);
    return id;
  };
  G.setCelestial = (m, i, state) => { drop(m.celestial, (r) => r.planet === i); if (state) put(m.celestial, { planet: i, state }); else drop(m.celestialCards, (r) => r.planet === i); };
  G.setCard = (m, i, change) => {
    const card = { ...(row(m.celestialCards, i) || { planet: i }) };
    change(card);
    for (const k of ["title", "text"]) if (!card[k]) delete card[k];
    drop(m.celestialCards, (r) => r.planet === i);
    if (card.title || card.text || card.cause) put(m.celestialCards, card);
  };
  G.setBurn = (m, i, level) => { drop(m.burn, (r) => r.planet === i); if (level > 0) put(m.burn, { planet: i, level }); };
  G.zoneAt = (m, i) => m.zones.zones.find((z) => (z.planets || []).some((p) => p.planet === i)) || null;
  G.addZone = (m, kind, source, radius) => {
    const near = G.neighbours(m), steps = new Map([[source, 0]]), queue = [source];
    while (queue.length) { const at = queue.shift(); if (steps.get(at) >= radius) continue; for (const n of near.get(at) || []) if (!steps.has(n)) { steps.set(n, steps.get(at) + 1); queue.push(n); } }
    const planets = [...steps].filter(([i]) => i !== G.EARTH && !G.zoneAt(m, i)).map(([planet, d]) => ({ planet, tier: d === 0 ? 4 : Math.max(1, 4 - d) })).sort((a, b) => a.planet - b.planet);
    const id = Math.max(0, ...m.zones.zones.map((z) => z.id)) + 1;
    m.zones.zones.push({ id, kind, source, collapsing: false, gm: true, createdAt: 0, nextSpreadAt: 0, nextCollapseAt: 0, prepared: 0, grown: 0, nextGrowAt: 0, autoAt: 0, planets });
    m.zones.nextId = Math.max(m.zones.nextId || 1, id + 1);
    return id;
  };
  G.setTier = (m, zone, i, tier) => {
    for (const z of m.zones.zones) drop(z.planets, (p) => p.planet === i);
    if (tier !== null) put(zone.planets, { planet: i, tier });
    drop(m.zones.zones, (z) => !z.planets.length || !z.planets.some((p) => p.planet === z.source));
  };

  // ---- what the game would refuse, and what is worth knowing. owner(i) is given for a campaign.

  G.problems = (m, owner = null) => {
    const out = [];
    const err = (i, msg) => out.push({ level: "error", planet: i, msg }), warn = (i, msg) => out.push({ level: "warn", planet: i, msg });
    const ids = new Set(), names = new Map([["veta", 274]]);
    for (const a of m.galaxy.added) {
      const who = `${a.name || "Added planet"} (#${a.index})`;
      if (!Number.isInteger(a.index) || a.index < G.ADDED_MIN || a.index > G.ADDED_MAX) err(a.index, `${who}: added planets use numbers ${G.ADDED_MIN} to ${G.ADDED_MAX}`);
      if (ids.has(a.index)) err(a.index, `${who}: this number is used twice`);
      ids.add(a.index);
      const bad = GWA.nameProblem(a.name);
      if (bad) err(a.index, `Planet #${a.index}: the name ${bad}`);
      else if (names.has(a.name.toLowerCase())) err(a.index, `${who}: another planet already uses this name`);
      else names.set(a.name.toLowerCase(), a.index);
      if (!D.sectors.includes(a.sector)) err(a.index, `${who}: unknown sector ${a.sector}`);
      if (!BIOME.get(a.biome) || !BIOME.get(a.biome).regular) err(a.index, `${who}: an added planet needs an ordinary biome`);
      const h = GWA.numberProblem(a.maxHealth === undefined ? 1000000 : a.maxHealth, { int: true, min: 1, max: 15000000 });
      if (h) err(a.index, `${who}: health ${h}`);
      if (!(Math.abs(a.x) <= 1 && Math.abs(a.y) <= 1)) err(a.index, `${who}: is outside the galaxy`);
    }
    if (m.galaxy.removed.includes(G.EARTH)) err(0, "Super Earth cannot be removed");
    for (const i of m.galaxy.removed) if (!BASE.has(i)) err(null, `Removed planet ${i} does not exist`);
    for (const r of m.galaxy.moved) {
      if (!BASE.has(r.index) || G.removed(m, r.index)) err(r.index, `Moved planet ${r.index} is not on the map`);
      else if (!(Math.abs(r.x) <= 1 && Math.abs(r.y) <= 1)) err(r.index, `${G.name(m, r.index)}: is outside the galaxy`);
    }
    for (const r of m.galaxy.sectors) if (!D.sectors.includes(r.sector)) err(r.index, `${G.name(m, r.index)}: unknown sector ${r.sector}`);
    for (const n of m.names.planets) { const bad = GWA.nameProblem(n.name); if (bad) err(n.planet, `Planet #${n.planet}: the name ${bad}`); }
    for (const n of m.names.sectors) { const bad = GWA.nameProblem(n.name); if (bad) err(null, `Sector ${n.sector}: the name ${bad}`); }
    for (const n of m.names.regions) { const bad = GWA.nameProblem(n.name); if (bad) err(n.planet, `${G.name(m, n.planet)}, region ${n.region + 1}: the name ${bad}`); }

    let total = 0;
    const listed = new Set();
    for (const p of G.all(m)) if (!p.removed) total += G.env(m, p.i).surface === "native" ? 0 : G.regions(m, p.i).length;
    if (total > G.REGION_CAPACITY) err(null, `The galaxy has ${total} regions; the game holds at most ${G.REGION_CAPACITY}`);
    for (const env of m.environments) {
      const i = env.planet, p = G.planet(m, i);
      if (!p || p.removed) { err(i, `A special surface is set for planet ${i}, which is not on the map`); continue; }
      const who = p.name, regions = env.regions;
      if (listed.has(i)) err(i, `${who}: has two surface settings`);
      listed.add(i);
      if (!G.SURFACES.some(([id]) => id === env.surface)) { err(i, `${who}: unknown surface ${env.surface}`); continue; }
      if (i === G.EARTH && env.surface !== "original") err(i, "Super Earth keeps its own surface");
      if (env.surface === "native") {
        if (!G.NATIVE[i]) err(i, `${who}: only Oshaune and Seasse have a native special world`);
        if (regions !== null && regions !== undefined) err(i, `${who}: a native special world has no regions of its own`);
      }
      if (env.surface === "hive" || env.surface === "void") {
        if (regions ? regions.length : p.regions.length) err(i, `${who}: a ${env.surface === "hive" ? "Hive World" : "Void Forest"} cannot have regions`);
      }
      if (env.hive !== undefined && (env.surface !== "hive" || env.hive !== "omicron")) err(i, `${who}: unknown Hive World ${env.hive}`);
      if (env.sky === "void" && (env.surface === "void" || i === G.SEASSE)) err(i, `${who}: a Void Forest already has its sky`);
      if (env.sky === "gloom" && (env.surface === "hive" || i === G.OSHAUNE)) err(i, `${who}: a Hive World already has its sky`);
      if (env.caves && !G.cavesAllowed(m, i, env)) err(i, `${who}: this planet has the hive's terrain already, without Hive Caves`);
      if (env.sky && !["void", "gloom"].includes(env.sky)) err(i, `${who}: unknown sky ${env.sky}`);
      if (env.biome) {
        const b = BIOME.get(env.biome);
        if (!b || !b.select) err(i, `${who}: this biome cannot be chosen`);
        if (env.surface !== "original" && env.surface !== "standard") err(i, `${who}: a biome needs the Original or Plain surface`);
        if (env.fallback === env.biome) err(i, `${who}: the fallback biome must differ from the biome`);
      } else if (env.fallback) err(i, `${who}: a fallback needs a biome`);
      const slots = new Set(), shapes = new Set();
      for (const r of regions || []) {
        const where = `${who}, region ${r.slot + 1}`;
        if (!G.REGIONS.some(([id]) => id === r.profile)) { err(i, `${where}: unknown kind ${r.profile}`); continue; }
        if (r.size !== undefined && (r.profile !== "city" || !["settlement", "town", "city"].includes(r.size))) err(i, `${where}: unknown size ${r.size}`);
        if (slots.has(r.slot)) err(i, `${where}: this slot is used twice`);
        slots.add(r.slot);
        if (r.profile === "own") {
          if (!p.regions.includes(r.slot)) err(i, `${where}: the game has no region in this slot`);
          if (G.NATIVE[i]) err(i, `${where}: this planet has no original regions to keep`);
        } else {
          if (!(r.slot >= 0 && r.slot <= 6)) err(i, `${where}: placed regions use slots 1 to 7`);
          const shape = `${r.profile}/${r.source === undefined || r.source === null ? r.slot : r.source}`;
          if (shapes.has(shape)) err(i, `${where}: uses the same layout as another region`);
          shapes.add(shape);
        }
      }
      const ground = BIOME.get(env.biome || p.biome);
      for (const [no, what, has] of [["noFactories", "Megafactories", (r) => r.profile === "megafactory"], ["noCities", "cities", (r) => r.profile === "city" || r.profile === "megacity"]])
        if (ground && ground[no] && (regions || []).some(has)) {
          if (ground.borrows) warn(i, `${who}: ${what} on ${ground.label} work only with Borrowed terrain on in the campaign`);
          else err(i, `${who}: ${what} do not work on ${ground.label}`);
        }
      if (owner) {
        const suits = env.surface === "hive" || env.sky === "gloom" || env.caves ? 2 : env.surface === "void" || env.sky === "void" ? 4 : env.surface === "native" && G.NATIVE[i] ? G.NATIVE[i].faction : (regions || []).some((r) => r.profile === "megafactory") ? 3 : env.biome && BIOME.get(env.biome) && BIOME.get(env.biome).factions ? BIOME.get(env.biome).factions[0] : 0;
        if (suits && owner(i) !== suits) warn(i, `${who}: its special surface or regions are active only while the ${GWA.owners[suits]} hold it`);
      }
    }

    const pois = new Set();
    for (const poi of m.pois) {
      const where = `Point of interest ${poi.id}`;
      if (!(Number.isInteger(poi.id) && poi.id > 0)) err(poi.planet, `${where}: needs a number above 0`);
      if (pois.has(poi.id)) err(poi.planet, `${where}: this number is used twice`);
      pois.add(poi.id);
      if (!G.exists(m, poi.planet)) { err(poi.planet, `${where}: its planet is not on the map`); continue; }
      const on = `${G.name(m, poi.planet)}, ${(G.poiType(poi.type) || { name: poi.type }).name}`;
      if (GWA.idProblem(poi.type || "")) err(poi.planet, `${on}: the type id ${GWA.idProblem(poi.type || "")}`);
      else if (!G.poiType(poi.type)) warn(poi.planet, `${on}: this type is not built in. The game needs a poi-types.json that has it`);
      if (poi.name !== null && poi.name !== undefined) { const bad = GWA.nameProblem(poi.name); if (bad) err(poi.planet, `${on}: the name ${bad}`); }
      if (poi.note) { const bad = GWA.textProblem(poi.note, 120); if (bad) err(poi.planet, `${on}: the note ${bad}`); }
      if (!(poi.origin >= 1 && poi.origin <= 4)) err(poi.planet, `${on}: choose who built it`);
    }

    const once = (list, what) => {
      const seen = new Set();
      for (const r of list) {
        if (seen.has(r.planet)) err(r.planet, `${G.name(m, r.planet)}: has two ${what}`);
        seen.add(r.planet);
        if (!G.exists(m, r.planet)) err(r.planet, `Planet ${r.planet} has a ${what} but is not on the map`);
      }
    };
    once(m.celestial, "celestial state"); once(m.celestialCards, "planet card text"); once(m.burn, "burn level");
    for (const c of m.celestial) {
      if (!(c.state >= 1 && c.state <= 4)) err(c.planet, `${G.name(m, c.planet)}: unknown celestial state`);
      else if (c.planet === G.EARTH) err(0, "Super Earth cannot have a celestial state");
      else if (c.state > 1) warn(c.planet, `${G.name(m, c.planet)}: no missions can be played there while it is a ${G.CELESTIAL[c.state][1]}`);
    }
    for (const c of m.celestialCards) {
      const a = GWA.textProblem(c.title || "", 40), b = GWA.textProblem(c.text || "", 190);
      if (a) err(c.planet, `${G.name(m, c.planet)}: the card title ${a}`);
      if (b) err(c.planet, `${G.name(m, c.planet)}: the card text ${b}`);
    }
    for (const b of m.burn) { const bad = GWA.numberProblem(b.level, { int: true, min: 1, max: 100 }); if (bad) err(b.planet, `${G.name(m, b.planet)}: the burn level ${bad}`); }

    const zoned = new Set(), zoneIds = new Set();
    for (const z of m.zones.zones) {
      const kind = G.ZONES.find(([id]) => id === z.kind), who = kind ? kind[1] : z.kind;
      if (!kind) { err(z.source, `Unknown zone ${z.kind}`); continue; }
      if (zoneIds.has(z.id)) err(z.source, `${who}: two zones use the number ${z.id}`);
      zoneIds.add(z.id);
      if (!z.planets.some((p) => p.planet === z.source)) err(z.source, `${who}: its source planet is not part of it`);
      for (const p of z.planets) {
        if (!G.exists(m, p.planet)) err(p.planet, `${who}: planet ${p.planet} is not on the map`);
        else if (p.planet === G.EARTH) err(0, `${who}: Super Earth cannot be in a zone`);
        else if (zoned.has(p.planet)) err(p.planet, `${G.name(m, p.planet)} is in two zones`);
        zoned.add(p.planet);
        if (owner && kind[2] !== owner(p.planet) && p.tier > 0) warn(p.planet, `${G.name(m, p.planet)}: ${who} belongs on worlds the ${GWA.owners[kind[2]]} hold`);
      }
    }
    if (m.zones.zones.filter((z) => z.kind === "void").length > 1) err(null, "The game shows one Void at a time; remove the others");

    if (m.links) {
      const seen = new Set();
      for (const [a, b] of m.links) {
        if (a === b || !G.exists(m, a) || !G.exists(m, b)) err(a, `A supply line leads to a planet that is not on the map (${a} to ${b})`);
        else if (seen.has(key(a, b))) err(a, `${G.name(m, a)} and ${G.name(m, b)} are linked twice`);
        seen.add(key(a, b));
      }
    }
    if (G.all(m).filter((p) => !p.removed).length === 1) warn(0, "Super Earth is the only planet on the map. Add planets for a war to be fought over");
    const cut = G.cutOff(m);
    if (cut.length) warn(cut[0], `${GWA.plural(cut.length, "planet has", "planets have")} no supply route to Super Earth: ${cut.slice(0, 4).map((i) => G.name(m, i)).join(", ")}${cut.length > 4 ? " and others" : ""}`);
    return out;
  };

  // A readable line about the map, for the tools that take one.
  G.summary = (m) => [
    m.galaxy.added.length && GWA.plural(m.galaxy.added.length, "added planet"), m.galaxy.removed.length && GWA.plural(m.galaxy.removed.length, "removed planet"),
    m.environments.length && GWA.plural(m.environments.length, "changed surface"), m.pois.length && GWA.plural(m.pois.length, "point of interest", "points of interest"),
    m.zones.zones.length && GWA.plural(m.zones.zones.length, "zone"), m.links && "its own supply lines",
    m.names.planets.length + m.names.regions.length + m.names.sectors.length && GWA.plural(m.names.planets.length + m.names.regions.length + m.names.sectors.length, "name"),
  ].filter(Boolean).join(", ") || "the original galaxy";

  // ---- what a new map can start from

  const cut = (keep) => { const m = G.blank(); m.galaxy.removed = D.planets.filter((p) => p.i !== G.EARTH && !keep(p)).map((p) => p.i).sort((a, b) => a - b); return m; };
  G.PRESETS = [
    { id: "original", label: "Original Galaxy", help: "Every planet, city and supply line as the game has them.", make: G.blank },
    { id: "blank", label: "Blank Galaxy", help: "Super Earth alone. Add your own planets, or find an original one by name and put it back.", make: () => cut(() => false) },
    { id: "small", label: "Small Galaxy", help: "The original planets closest to Super Earth, with supply lines to match. Good for a shorter war.", make: () => { const m = cut((p) => Math.hypot(p.x, p.y) <= 0.4); G.tidyLinks(m); return m; } },
    { id: "no-cities", label: "No Cities", help: "The original planets and supply lines without cities or Megafactories. Only Super Earth keeps its own.", make: () => { const m = G.blank(); G.clearRegions(m); return m; } },
  ];
  G.count = (m) => G.all(m).filter((p) => !p.removed).length;

  // ---- the Map Creator's file

  const KEYS = ["schemaVersion", "galaxy", "environments", "names", "links", "playerLinks", "pois", "poiNext", "poiGenerations", "celestial", "celestialCards", "burn", "zones"];
  G.fromCampaign = (campaign) => {
    const m = {};
    for (const k of KEYS) if (campaign[k] !== undefined) m[k] = GWA.clone(campaign[k]);
    // A zone's rules, research and running campaigns belong to the war, not to a map.
    m.zones = { zones: ((m.zones || {}).zones || []), nextId: (m.zones || {}).nextId || 1 };
    if (m.links === null || m.links === undefined) m.links = campaign.nextLinks || null;
    return G.ensure(m);
  };
  // The map over a campaign: everything the map holds, and nothing left that names a planet it removes.
  G.intoCampaign = (campaign, map) => {
    const from = G.ensure(GWA.clone(map));
    for (const k of KEYS) if (k !== "schemaVersion" && k !== "zones" && from[k] !== undefined) campaign[k] = from[k];
    campaign.nextLinks = null;
    campaign.zones = { ...(GWA.isObject(campaign.zones) ? campaign.zones : {}), zones: from.zones.zones, nextId: from.zones.nextId || 1, campaigns: [] };
    G.ensure(campaign);
  };

  GWA.tools.map = {
    file: "my-map",
    blank: G.blank,
    presets: G.PRESETS,
    size: (doc) => GWA.plural(G.count(doc), "planet"),
    open(file) {
      if (GWA.isObject(file) && file.kind === "map" && GWA.isObject(file.map)) {
        const unknown = Object.keys(file.map).filter((k) => !KEYS.includes(k));
        if (unknown.length) throw new Error(`This map has parts the game does not know: ${unknown.join(", ")}`);
        return { doc: G.ensure(GWA.clone(file.map)) };
      }
      if (GWA.isObject(file) && Array.isArray(file.planets) && file.schemaVersion !== undefined) return { doc: G.fromCampaign(file), note: "Took the map from a campaign file. Who holds each planet and the war's settings are not part of a map." };
      throw new Error("This is not a map file or a campaign file.");
    },
    build: (doc) => ({ kind: "map", schema: 1, map: GWA.clone(doc) }),
    problems: (doc) => G.problems(doc),
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
