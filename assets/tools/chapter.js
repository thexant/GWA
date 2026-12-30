"use strict";
// The Chapter Creator: a War Chapter (docs/creation/CHAPTERS.md) for the war of an exported kit (kit.js). What counts as an
// error here is what DirectorChapterPlan.Read refuses; the notes are those of check_chapter.py. On the page worlds are their
// numbers and an order's enemy is a number; the file names enemies by their words.
(function (root) {
  const GWA = root.GWA, K = GWA.kit, O = GWA.orders, C = GWA.conditions;
  const X = GWA.chapter = {};
  const H = "war hours", KEY = /^[A-Za-z0-9_-]{1,40}$/;
  const MOST = { chapters: 6, stages: 6, goals: 4, offensives: 4, orders: 3, dispatches: 3, events: 4, changes: 8, next: 6, bytes: 256 * 1024 };
  const ENEMY = { terminids: "Terminids", automatons: "Automatons", illuminate: "Illuminate" }, enemies = Object.entries(ENEMY);
  const COLOURS = ["", "var(--f1)", "var(--f2)", "var(--f3)", "var(--f4)"], colour = (enemy) => COLOURS[K.SIDES.indexOf(enemy)];
  const sides = K.SIDES.slice(1).map((s, n) => [s, GWA.owners[n + 1]]);
  const GOALS = {
    capturePlanet: "Capture a planet", holdPlanet: "Hold a planet", fortifyPlanet: "Fortify a planet", capturePlanets: "Capture several planets", captureSector: "Capture a sector", holdSector: "Hold a sector", galaxyShare: "Hold a share of the galaxy",
    eliminateFaction: "Eliminate a faction", razeCity: "Capture and raze a city", razePoi: "Capture and raze a point of interest", createZone: "Create a zone", joinTerritories: "Join separated territory", closeWayIn: "Close a way in", breakSeaf: "Break the SEAF",
  };
  const ON_PLANET = ["capturePlanet", "holdPlanet", "fortifyPlanet", "razeCity", "razePoi", "createZone", "joinTerritories"], ON_SECTOR = ["captureSector", "holdSector"];
  const CHANGES = { owner: "Give a planet to another side", poiAdd: "Add a point of interest", poiRemove: "Remove a point of interest", linkAdd: "Add a supply line", linkCut: "Cut a supply line" };
  const TABS = [["enemies", "Enemies"], ["attacks", "Attacks"], ["orders", "Orders"], ["story", "Story"], ["changes", "Changes"], ["next", "Next"]];
  const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1), plain = (t) => String(t).toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
  const bytes = (t) => new TextEncoder().encode(t).length;
  const needsEnemy = (modifier) => ["surge", "ceasefire"].includes(modifier);

  // ---- the war of the kit

  const world = (war, i) => war.planets.find((p) => p.i === i);
  X.name = (war, i) => { const p = war && world(war, i); return p ? p.name : typeof i === "number" ? `planet ${i}` : String(i); };
  // What the order and condition editors ask of a map
  const view = (war) => ({ exists: (i) => !!world(war, i), planets: war.planets, sectors: [...new Set(war.planets.map((p) => p.sector).filter(Boolean))].sort((a, b) => a.localeCompare(b)) });
  const sites = (war) => war.planets.flatMap((p) => (p.pois || []).map((x) => ({ ...x, planet: p.i, label: `${x.name}, ${p.name}` })));

  // ---- a new one

  X.stage = (plan, n) => ({ id: GWA.freeId(`stage-${n}`, X.ids(plan)), title: `Stage ${n}`, hours: 24 });
  X.ids = (plan) => ["end", "stop", ...plan.chapters.flatMap((c) => [c.id, ...c.stages.map((s) => s.id)])];
  X.keys = (plan) => plan.chapters.flatMap((c) => c.stages.flatMap((s) => (s.orders || []).map((o) => o.key)));
  X.addChapter = (plan) => {
    const c = { id: GWA.freeId(`chapter-${plan.chapters.length + 1}`, X.ids(plan)), title: "", hours: 72, stages: [] };
    plan.chapters.push(c);
    c.stages.push(X.stage(plan, 1));
    return c;
  };
  X.blankPlan = () => { const plan = { title: "", chapters: [] }; X.addChapter(plan); return plan; };

  // A stage, chapter or order is known by its id, which follows its title until somebody writes one by hand.
  const follows = (id, title) => /^(stage|chapter|order)-\d+$/.test(id) || id === GWA.freeId(title, []) || new RegExp(`^${GWA.freeId(title, [])}-\\d+$`).test(id);
  const branches = (plan) => plan.chapters.flatMap((c) => c.stages.flatMap((s) => s.next || []));
  X.setId = (plan, o, id) => { const old = o.id; o.id = id; for (const b of branches(plan)) if (b.to === old) b.to = id; };
  X.setKey = (chapter, order, key) => { const old = order.key; order.key = key; for (const s of chapter.stages) for (const b of s.next || []) if (b.order && b.order.split(":")[0] === old) b.order = `${key}:${b.order.split(":")[1]}`; };
  const retitle = (plan, o, title) => { const was = o.title || ""; o.title = title; if (title && follows(o.id, was)) X.setId(plan, o, GWA.freeId(title, X.ids(plan).filter((x) => x !== o.id))); };
  const rekey = (plan, chapter, o, was) => { if (o.title && follows(o.key, was || "")) X.setKey(chapter, o, GWA.freeId(o.title, X.keys(plan).filter((x) => x !== o.key))); };

  // ---- reading a file. Names become numbers; a world this war does not have stays as it was written and is a problem.

  X.read = (root, war) => {
    const lost = new Set();
    const known = (o, keys) => { for (const k of Object.keys(o)) if (!keys.includes(k)) lost.add(k); };
    const text = (from, to, ...keys) => { for (const k of keys) if (typeof from[k] === "string") to[k] = from[k].replace(/\r\n?/g, "\n").trim(); else if (from[k] !== undefined && from[k] !== null) lost.add(k); };
    const number = (from, to, ...keys) => { for (const k of keys) if (typeof from[k] === "number") to[k] = from[k]; else if (from[k] !== undefined && from[k] !== null) lost.add(k); };
    const objects = (o, key) => { if (o[key] === undefined || o[key] === null) return []; if (!Array.isArray(o[key])) { lost.add(key); return []; } return o[key].filter((x) => GWA.isObject(x) || (lost.add(key), false)); };
    const place = (v) => {
      if (typeof v !== "string") return typeof v === "number" ? v : undefined;
      for (const k of ["name", "usual"]) { const hits = war.planets.filter((p) => p[k] && plain(p[k]) === plain(v)); if (hits.length === 1) return hits[0].i; }
      return v;
    };
    const places = (from, to, ...keys) => { for (const k of keys) if (from[k] !== undefined && from[k] !== null) to[k] = place(from[k]); };
    const sector = (v) => { const low = v.trim().toLowerCase(), hit = war.planets.find((p) => p.sector.toLowerCase() === low) || war.planets.find((p) => (p.usualSector || "").toLowerCase() === low); return hit ? hit.sector : v.trim(); };
    const side = (v) => typeof v === "number" ? K.SIDES[v] || String(v) : typeof v === "string" ? K.SIDES.slice(1).find((s) => s.toLowerCase() === v.toLowerCase()) || v : undefined;
    const enemy = (from, to, ...keys) => { for (const k of keys) { const s = from[k] === null ? undefined : side(from[k]); if (s !== undefined) to[k] = s; } };
    const full = (from, to, key, one) => { const list = objects(from, key).map(one); if (list.length) to[key] = list; };

    const goal = (g) => {
      known(g, ["kind", "priority", "pursuit", "planet", "planets", "sector", "percent", "target", "city", "poi", "hours"]);
      const o = { kind: Object.keys(GOALS).find((k) => k.toLowerCase() === String(g.kind).toLowerCase()) || String(g.kind) };
      number(g, o, "priority", "pursuit", "percent", "city", "poi", "hours"); places(g, o, "planet"); enemy(g, o, "target");
      if (typeof g.sector === "string") o.sector = sector(g.sector);
      else if (ON_SECTOR.includes(o.kind) && world(war, o.planet)) { o.sector = world(war, o.planet).sector; delete o.planet; }
      if (Array.isArray(g.planets)) o.planets = g.planets.map(place).filter((p) => p !== undefined);
      return o;
    };
    const order = (x) => {
      known(x, ["key", "kind", "faction", "targets", "sector", "goal", "tier", "hours", "title", "brief", "success", "failure", "reward", "effects"]);
      const o = {};
      text(x, o, "key", "kind", "title", "brief", "success", "failure"); number(x, o, "goal", "tier", "hours");
      o.key = o.key || "";
      const f = K.SIDES.indexOf(side(x.faction));
      if (f > 1) o.faction = f; else if (x.faction) lost.add("faction");
      if (Array.isArray(x.targets) && x.targets.length) o.targets = x.targets.map(place).filter((p) => p !== undefined);
      if (typeof x.sector === "string" && x.sector) o.sector = sector(x.sector);
      if (GWA.isObject(x.reward)) { o.reward = {}; known(x.reward, ["medals", "forgeCredits"]); number(x.reward, o.reward, "medals", "forgeCredits"); }
      if (typeof x.effects === "boolean") o.effects = x.effects;
      return o;
    };
    const stage = (s) => {
      known(s, ["id", "title", "notes", "hours", "factions", "offensives", "orders", "dispatches", "events", "changes", "next"]);
      const o = {};
      text(s, o, "id", "title", "notes"); number(s, o, "hours");
      if (GWA.isObject(s.factions)) for (const [name, f] of Object.entries(s.factions)) {
        const e = side(name);
        if (!ENEMY[e] || !GWA.isObject(f)) { lost.add(name); continue; }
        known(f, ["doctrine", "aggression", "defense", "goals"]);
        const to = (o.factions = o.factions || {})[e] = {};
        text(f, to, "doctrine"); number(f, to, "aggression", "defense"); full(f, to, "goals", goal);
        if (to.doctrine) to.doctrine = to.doctrine.toLowerCase(); else delete to.doctrine;
      }
      full(s, o, "offensives", (x) => { const to = {}; known(x, ["faction", "target", "from", "atHour", "hours"]); enemy(x, to, "faction"); places(x, to, "target", "from"); number(x, to, "atHour", "hours"); return to; });
      full(s, o, "orders", order);
      full(s, o, "dispatches", (x) => { const to = {}; known(x, ["title", "text", "hours"]); text(x, to, "title", "text"); number(x, to, "hours"); return to; });
      full(s, o, "events", (x) => { const to = {}; known(x, ["event", "modifier", "faction", "hours"]); text(x, to, "event", "modifier"); if (needsEnemy(to.modifier)) enemy(x, to, "faction"); if (!to.event) number(x, to, "hours"); return to; });
      full(s, o, "changes", (x) => { const to = {}; known(x, ["kind", "planet", "owner", "type", "origin", "name", "note", "poi", "a", "b"]); text(x, to, "kind", "type", "name", "note"); places(x, to, "planet", "a", "b"); enemy(x, to, "owner", "origin"); number(x, to, "poi"); return to; });
      full(s, o, "next", (x) => { const to = {}; known(x, ["to", "afterHours", "when", "order"]); text(x, to, "to", "when", "order"); number(x, to, "afterHours"); if (to.when) to.when = to.when.replace(/ /g, ""); for (const k of ["when", "order"]) if (!to[k]) delete to[k]; return to; });
      return o;
    };

    if (root.schema !== 1) throw new Error("This chapter comes from a newer version of Galactic War Architect than this page knows");
    const single = root.chapters === undefined || root.chapters === null, plan = { title: "", chapters: [] };
    known(root, single ? ["$schema", "kind", "schema", "id", "title", "summary", "hours", "delayHours", "stages"] : ["$schema", "kind", "schema", "title", "chapters"]);
    if (!single) text(root, plan, "title");
    for (const c of single ? [root] : objects(root, "chapters")) {
      const o = {};
      if (!single) known(c, ["id", "title", "summary", "hours", "delayHours", "stages"]);
      text(c, o, "id", "title", "summary"); number(c, o, "hours", "delayHours");
      o.stages = objects(c, "stages").map(stage);
      plan.chapters.push(o);
    }
    if (!plan.chapters.length || plan.chapters.some((c) => !c.stages.length)) throw new Error("A chapter in it has no stages");
    // Parts written without an id get one
    plan.chapters.forEach((c, n) => { if (!c.id) c.id = GWA.freeId(`chapter-${n + 1}`, X.ids(plan)); c.stages.forEach((s, i) => { if (!s.id) s.id = GWA.freeId(`stage-${i + 1}`, X.ids(plan)); }); });
    if (plan.chapters.length === 1 && plan.title === plan.chapters[0].title) plan.title = "";
    return { plan, lost: [...lost] };
  };

  // ---- the file

  X.build = (plan) => {
    const tidy = (o) => { for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === "" || (Array.isArray(o[k]) && !o[k].length)) delete o[k]; return o; };
    // Every entry has its keys in the same order, however it was put together on the page.
    const KEYS = ["kind", "event", "modifier", "faction", "planet", "planets", "owner", "type", "origin", "name", "note", "a", "b", "sector", "percent", "target", "from", "atHour", "city", "poi", "title", "text", "to", "order", "when", "afterHours", "hours", "priority", "pursuit"];
    const list = (v, fn = (x) => tidy(Object.fromEntries(KEYS.map((k) => [k, x[k]])))) => (v || []).map(fn);
    return {
      kind: "warChapter", schema: 1, title: plan.title || plan.chapters[0].title || "",
      chapters: plan.chapters.map((c) => ({
        ...tidy({ id: c.id, title: c.title, summary: c.summary, hours: c.hours, delayHours: c.delayHours || undefined }),
        stages: c.stages.map((s) => tidy({
          id: s.id, title: s.title, notes: s.notes, hours: s.hours,
          factions: s.factions && Object.keys(s.factions).length ? Object.fromEntries(enemies.filter(([e]) => s.factions[e]).map(([e]) => { const f = s.factions[e]; return [e, tidy({ doctrine: f.doctrine, aggression: f.aggression, defense: f.defense, goals: list(f.goals) })]; })) : undefined,
          offensives: list(s.offensives),
          orders: list(s.orders, (o) => tidy({ key: o.key, kind: o.kind, faction: o.faction ? K.SIDES[o.faction] : undefined, targets: o.targets, sector: o.sector, goal: o.goal, tier: o.tier || undefined, hours: o.hours, title: o.title, brief: o.brief, success: o.success, failure: o.failure, reward: o.reward && { ...o.reward }, effects: o.effects })),
          dispatches: list(s.dispatches), events: list(s.events), changes: list(s.changes), next: list(s.next),
        })),
      })),
    };
  };

  // ---- the checks

  X.problems = (doc) => {
    const { war, plan } = doc, out = [];
    if (!war) return out;
    const map = view(war), all = sites(war), name = (i) => X.name(war, i), ids = new Set(["end", "stop"]), keys = new Set();
    let at = {}, who = "";
    const say = (level, m, tab) => out.push({ level, msg: who ? `${who}: ${m}` : capital(m), ...at, tab }), err = (m, tab) => say("error", m, tab), note = (m, tab) => say("warn", m, tab);
    const words = (v, most, what, tab, need) => {
      if (!v) { if (need) err(`${what} is missing`, tab); return; }
      if (v.length > most) err(`${what} has ${v.length} characters, and ${most} fit`, tab);
      const odd = GWA.textProblem(v.replace(/\n/g, " "), Infinity, false);
      if (odd) note(`${what} ${odd}`, tab);
    };
    const number = (v, min, max, what, tab, int = false, need = false) => { if (v === undefined || v === null) { if (need) err(`${what} is missing`, tab); return; } const bad = GWA.numberProblem(v, { min, max, int }); if (bad) err(`${what} ${bad}`, tab); };
    const planet = (i, what, tab) => { if (map.exists(i)) return world(war, i); err(i === undefined ? `choose ${what}` : `this war has no planet ${JSON.stringify(i)} (${what})`, tab); return null; };
    const identify = (o, what) => { if (!KEY.test(o.id || "")) err(`the id of ${what} must be 1 to 40 letters, digits, - or _`); else if (ids.has(o.id)) err(`the id ${o.id} is used twice or reserved`); ids.add(o.id); };

    const goal = (g, e, first) => {
      const tab = "enemies", f = ENEMY[e], what = `${f}, ${(GOALS[g.kind] || "goal").toLowerCase()}`, bad = (m) => err(`${what}: ${m}`, tab), hint = (m) => note(`${what}: ${m}`, tab);
      if (!GOALS[g.kind]) { err(`${f}: choose what a goal is`, tab); return; }
      number(g.priority, 1, 100, `${what}: its priority`, tab, true); number(g.pursuit, 0, 300, `${what}: its pursuit`, tab, true);
      const p = ON_PLANET.includes(g.kind) ? planet(g.planet, `the planet of ${what}`, tab) : null;
      if (ON_SECTOR.includes(g.kind) && !map.sectors.includes(g.sector)) bad(g.sector ? `this war has no sector ${g.sector}` : "choose the sector");
      if (g.kind === "capturePlanets") { if (!(g.planets || []).length || g.planets.length > 40) bad("choose 1 to 40 planets"); for (const i of g.planets || []) planet(i, `a planet of ${what}`, tab); }
      if (g.kind === "galaxyShare") number(g.percent, 1, 100, `${what}: the share`, tab, true, true);
      if (g.kind === "eliminateFaction") { if (!sides.some(([s]) => s === g.target)) bad("choose whom"); else if (g.target === e) bad("they cannot eliminate themselves"); }
      if (g.kind === "razeCity") { number(g.city, 0, 7, `${what}: the city`, tab, true, true); if (p && g.city !== undefined && !(p.cities || []).some((c) => c.slot === g.city)) hint(`${p.name} has no such city`); if (!war.cityRazing) hint("city razing is off in this war, so this does nothing"); }
      if (g.kind === "razePoi") { number(g.poi, 1, 2147483647, `${what}: the point of interest`, tab, true, true); if (g.poi && !all.some((x) => x.id === g.poi)) hint("the point of interest is not in this war"); if (!war.poiRazing) hint("razing points of interest is off in this war, so this does nothing"); }
      if (g.kind === "createZone") { number(g.hours, 1, 500, `${what}: the preparation`, tab, true); if (p && p.zoneFor && !p.zoneFor.includes(e)) hint(`they cannot found a zone on ${p.name}`); }
      if (first && g.kind === "capturePlanet" && p && K.SIDES[p.owner] === e) hint(`they already hold ${p.name}`);
    };
    const order = (o, first) => {
      const tab = "orders", what = `order ${o.title || o.key || ""}`.trim(), bad = (m) => err(`${what}: ${m}`, tab), hint = (m) => note(`${what}: ${m}`, tab);
      if (!KEY.test(o.key || "")) bad("its key must be 1 to 40 letters, digits, - or _"); else if (keys.has(o.key)) bad(`the key ${o.key} is used twice`);
      keys.add(o.key);
      if (!war.orders.includes(o.kind)) bad("choose what it asks for");
      words(o.title, 60, `${what}: the title`, tab, true); words(o.brief, 400, `${what}: the briefing`, tab, true); words(o.success, 200, `${what}: the success text`, tab); words(o.failure, 200, `${what}: the failure text`, tab);
      const targets = o.targets || [];
      if (targets.length > 16) bad("16 planets fit");
      if (new Set(targets).size !== targets.length) bad("it names a planet twice");
      const found = targets.map((t) => planet(t, `a planet of ${what}`, tab));
      if (["liberate", "hold"].includes(o.kind) && !targets.length) bad("choose at least one planet");
      if (["sector", "holdsector"].includes(o.kind) && !o.sector && !targets.length) bad("choose the sector");
      if (o.sector && !map.sectors.includes(o.sector)) bad(`this war has no sector ${o.sector}`);
      if (["push", "purge"].includes(o.kind) && !o.faction) bad("choose the enemy");
      if (["push", "kill", "samples", "missions", "attacks"].includes(o.kind) && !(o.goal >= 1)) bad("set the goal");
      number(o.goal, 0, 10000000, `${what}: the goal`, tab, true); number(o.tier, 0, 3, `${what}: the kind of samples`, tab, true);
      if (o.hours !== undefined && GWA.numberProblem(o.hours, { min: 0, max: 10000, above: true })) bad("it must last above 0 and up to 10,000 war hours");
      if (o.reward) { number(o.reward.medals, 0, 250, `${what}: the medals`, tab, true); number(o.reward.forgeCredits, 0, 100000, `${what}: the Forge Credits`, tab, true); }
      if (first && o.kind === "hold") for (const p of found) if (p && p.owner !== 1) hint(`Super Earth does not hold ${p.name}`);
      if (first && o.kind === "liberate") for (const p of found) if (p && p.owner === 1) hint(`Super Earth already holds ${p.name}`);
      if (first && o.kind === "retake" && (world(war, war.earth) || { owner: 1 }).owner === 1) hint("Super Earth has not fallen");
    };
    const change = (x) => {
      const tab = "changes", what = (CHANGES[x.kind] || "change").toLowerCase(), bad = (m) => err(`${what}: ${m}`, tab), hint = (m) => note(`${what}: ${m}`, tab);
      if (!CHANGES[x.kind]) bad("choose what changes");
      if (x.kind === "owner") { const p = planet(x.planet, "the planet that changes hands", tab); if (p && p.fixed) bad(`${p.name} cannot change hands`); if (!sides.some(([s]) => s === x.owner)) bad("choose the new holder"); }
      if (x.kind === "poiAdd") {
        planet(x.planet, "the planet of the point of interest", tab);
        if (!x.type) bad("choose its type"); else if (!war.types.some((t) => t.id === x.type)) hint(`this war has no type ${x.type}`);
        if (x.origin && !sides.some(([s]) => s === x.origin)) bad("choose who built it");
        for (const [v, most, part] of [[x.name, 40, "its name"], [x.note, 120, "its note"]]) if (v && GWA.textProblem(v, most, false)) bad(`${part} ${GWA.textProblem(v, most, false)}`);
      }
      if (x.kind === "poiRemove") { if (!Number.isInteger(x.poi) || x.poi < 1) bad("choose it"); else if (!all.some((s) => s.id === x.poi)) hint(`this war has no point of interest ${x.poi}`); }
      if (["linkAdd", "linkCut"].includes(x.kind)) {
        const [a, b] = [planet(x.a, "one end of the supply line", tab), planet(x.b, "the other end of the supply line", tab)];
        if (a && a === b) bad("choose two different planets");
        else if (a && b && x.kind === "linkCut" && !a.links.includes(b.i)) hint(`${a.name} and ${b.name} have no supply line`);
        else if (a && b && x.kind === "linkAdd" && a.links.includes(b.i)) hint(`${a.name} and ${b.name} already have one`);
      }
    };
    const stage = (s, first) => {
      identify(s, "this stage"); words(s.title, 60, "the title", undefined, true); words(s.notes, 600, "the notes", "story"); number(s.hours, .5, 500, "its length");
      for (const [e, f] of Object.entries(s.factions || {})) {
        if (f.doctrine && !war.doctrines.includes(f.doctrine)) err(`${ENEMY[e]}: the doctrine ${f.doctrine} is not known`, "enemies");
        number(f.aggression, .5, 2, `${ENEMY[e]}: the aggression`, "enemies"); number(f.defense, .5, 2, `${ENEMY[e]}: the defence`, "enemies");
        if ((f.goals || []).length > MOST.goals) err(`${ENEMY[e]}: ${MOST.goals} goals fit`, "enemies");
        for (const g of f.goals || []) goal(g, e, first);
        if (!war.active.includes(e)) note(`the ${ENEMY[e]} are not in this war now`, "enemies");
      }
      for (const [k, what, tab] of [["offensives", "planned attacks", "attacks"], ["orders", "orders", "orders"], ["dispatches", "dispatches", "story"], ["events", "events", "story"], ["changes", "changes", "changes"], ["next", "ways on", "next"]]) if ((s[k] || []).length > MOST[k]) err(`${MOST[k]} ${what} fit`, tab);
      for (const x of s.offensives || []) {
        const p = planet(x.target, "the target of a planned attack", "attacks"), what = `attack on ${p ? p.name : "a planet"}`;
        if (!ENEMY[x.faction]) err(`${what}: choose the enemy`, "attacks");
        const from = x.from === undefined ? null : planet(x.from, `the start of the ${what}`, "attacks");
        number(x.atHour, 0, 500, `${what}: its start`, "attacks"); number(x.hours, 1, 48, `${what}: its length`, "attacks", true);
        if (!p) continue;
        if (p.i === war.earth) err("Super Earth cannot be the target of a planned attack", "attacks");
        if (from === p) err(`${what}: it cannot start from its own target`, "attacks");
        if (first && ENEMY[x.faction]) {
          if (K.SIDES[p.owner] === x.faction) note(`${what}: the ${ENEMY[x.faction]} already hold it`, "attacks");
          else if (!p.links.some((n) => K.SIDES[(world(war, n) || {}).owner] === x.faction)) note(`${what}: the ${ENEMY[x.faction]} have no supply line to it yet, so the attack waits`, "attacks");
        }
      }
      for (const o of s.orders || []) order(o, first);
      for (const x of s.dispatches || []) { words(x.title, 80, "a dispatch's title", "story", true); words(x.text, 800, "a dispatch's text", "story", true); for (const [v, most] of [[x.title, 80], [x.text, 800]]) if (v && v.length <= most && bytes(v) > most) err(`a dispatch has too many special characters for its ${most} bytes`, "story"); number(x.hours, 1, 720, "a dispatch's time", "story", true); }
      for (const x of s.events || []) {
        if (!x.event === !x.modifier) { err("choose the event", "story"); continue; }
        if (x.event) { if (!war.events.some((e) => e.id === x.event)) note(`this war has no event ${x.event}`, "story"); continue; }
        if (!war.modifiers.includes(x.modifier)) err(`the event ${x.modifier} is not known`, "story"); else if (needsEnemy(x.modifier) && !ENEMY[x.faction]) err(`${O.MODIFIERS[x.modifier]}: choose the enemy`, "story");
        number(x.hours, 1, 72, `${O.MODIFIERS[x.modifier] || x.modifier}: its length`, "story", true);
      }
      for (const x of s.changes || []) change(x);
    };

    if (plan.title || plan.chapters.length > 1) words(plan.title, 60, "the name of the series", undefined, true);
    if (plan.chapters.length > MOST.chapters) err(`${MOST.chapters} chapters fit in a series`);
    const label = (c, n) => c.title || `Chapter ${n + 1}`, many = plan.chapters.length > 1;
    plan.chapters.forEach((c, n) => {
      at = { chapter: n }; who = many ? label(c, n) : "";
      identify(c, "this chapter"); words(c.title, 60, "the chapter's title", undefined, true); words(c.summary, 600, "the summary"); number(c.hours, 1, 500, "the chapter's length", undefined, true, true); number(c.delayHours, 0, 240, "the delay", undefined, true);
      if (c.stages.length > MOST.stages) err(`${MOST.stages} stages fit in a chapter`);
      c.stages.forEach((s, i) => { at = { chapter: n, stage: i }; who = `${many ? label(c, n) + ", " : ""}${s.title || `Stage ${i + 1}`}`; stage(s, n === 0 && i === 0); });
    });
    // Where stages lead is known once everything is read
    plan.chapters.forEach((c, n) => {
      const own = c.stages.flatMap((s) => (s.orders || []).map((o) => o.key)), ends = ["end", "stop", ...c.stages.map((s) => s.id), ...plan.chapters.slice(n + 1).map((x) => x.id)], reached = new Set([c.stages[0].id]);
      const seat = (i) => { at = { chapter: n, stage: i }; who = `${many ? label(c, n) + ", " : ""}${c.stages[i].title || `Stage ${i + 1}`}`; };
      c.stages.forEach((s, i) => {
        seat(i);
        if (s.hours !== undefined && c.stages[i + 1]) reached.add(c.stages[i + 1].id);
        for (const b of s.next || []) {
          reached.add(b.to);
          if (!ends.includes(b.to)) err(b.to ? `a way on leads to ${b.to}, which is no stage of this chapter and no later chapter` : "choose where a way on leads", "next");
          number(b.afterHours, 0, 500, "a way on: its hours", "next");
          if (b.when) { const bad = C.problem(b.when, map.exists); if (bad) err(`a way on has a condition that will not do: ${bad}`, "next"); }
          if (b.order) { const [key, end] = b.order.split(":"); if (!["done", "failed"].includes(end) || b.order.split(":").length !== 2) err("a way on waits for an order without saying how it ends", "next"); else if (!own.includes(key)) err(`a way on waits for the order ${key}, which is not in this chapter`, "next"); }
          if (b.afterHours === undefined && !b.when && !b.order) err("a way on needs a time, an order or a condition", "next");
        }
      });
      c.stages.forEach((s, i) => { if (!reached.has(s.id)) { seat(i); note("no other stage leads here"); } });
      at = { chapter: n }; who = many ? label(c, n) : "";
    });
    if (bytes(GWA.json.format(X.build(plan))) >= MOST.bytes) { at = {}; who = ""; err("the file is larger than 256 KB"); }
    return out;
  };

  // ---- the flow: a chapter's stages in a row and the ways out of it at the end. Straight arrows are time, bows are branches.

  const branchLabel = (chapter, b) => {
    const parts = [];
    if (b.order) { const [key, end] = b.order.split(":"), o = chapter.stages.flatMap((s) => s.orders || []).find((x) => x.key === key); parts.push([end === "done" ? "won" : "lost", `the order "${o && o.title || key}" is ${end === "done" ? "won" : "lost"}`]); }
    if (b.when) parts.push(["if", null]);
    if (b.afterHours !== undefined) parts.push([`${b.afterHours} h`, `${GWA.plural(b.afterHours, "war hour")} have passed`]);
    return parts;
  };
  X.why = (war, chapter, b) => branchLabel(chapter, b).map(([, long]) => long || C.describe(b.when, (i) => X.name(war, i), (i) => (world(war, i) || { sector: `planet ${i}'s sector` }).sector)).join(", and ") || "never";
  const leadsTo = (plan, chapter) => { const n = plan.chapters.indexOf(chapter); return [...chapter.stages.map((s) => [s.id, s.title || s.id]), ["end", "The chapter ends"], ...plan.chapters.slice(n + 1).map((c, i) => [c.id, c.title || `Chapter ${n + i + 2}`]), ["stop", "The whole series ends"]]; };

  X.flow = (doc, chapter, chosen, pick) => {
    const { plan, war } = doc, s = (tag, a, ...kids) => { const e = GWA.svgEl(tag, a); e.append(...kids); return e; };
    const W = 172, GAP = 66, SH = 66, last = chapter.stages[chapter.stages.length - 1], used = new Set(chapter.stages.flatMap((x) => (x.next || []).map((b) => b.to)));
    if (last.hours !== undefined || !used.size) used.add("end");
    const outs = leadsTo(plan, chapter).slice(chapter.stages.length).filter(([id]) => used.has(id));
    const nodes = [...chapter.stages.map((x) => ({ id: x.id, stage: x })), ...outs.map(([id, title]) => ({ id, title }))];
    const at = new Map(nodes.map((x, i) => [x.id, i])), left = (i) => 14 + i * (W + GAP), edges = new Map();
    chapter.stages.forEach((x, i) => { for (const b of x.next || []) { if (!at.has(b.to)) continue; const key = `${i}:${at.get(b.to)}`; if (!edges.has(key)) edges.set(key, []); edges.get(key).push(b); } });
    const bend = (a, b) => 20 + 17 * Math.min(Math.abs(a - b), 5), rise = Math.max(20, ...[...edges.keys()].map((k) => k.split(":").map(Number)).filter(([a, b]) => b > a).map(([a, b]) => bend(a, b) + 16)), fall = Math.max(14, ...[...edges.keys()].map((k) => k.split(":").map(Number)).filter(([a, b]) => b <= a).map(([a, b]) => bend(a, b) + 16));
    const width = nodes.length * W + (nodes.length - 1) * GAP + 28, height = rise + SH + fall, mid = rise + SH / 2;
    const svg = s("svg", { viewBox: `0 0 ${width} ${height}`, class: "flow", role: "group", "aria-label": "How the stages lead to each other", style: `min-width:${Math.min(width, 150 * nodes.length)}px;max-width:${width}px` },
      s("defs", {}, ...[["time", "#b6b8bd"], ["branch", "#ffe710"]].map(([id, c]) => s("marker", { id: "way-" + id, viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: "auto" }, s("path", { d: "M0 0 8 4 0 8z", fill: c })))));
    const text = (x, y, size, t, more = {}) => { const e = s("text", { x, y, "font-size": size, ...more }); e.textContent = t; return e; };
    chapter.stages.forEach((x, i) => {
      if (x.hours === undefined) return;
      const to = chapter.stages[i + 1] ? i + 1 : at.get("end");
      svg.append(s("path", { d: `M${left(i) + W} ${mid}H${left(i + 1) - 3}`, fill: "none", stroke: "#b6b8bd", "stroke-width": 1.6, "marker-end": "url(#way-time)" }), text(left(i) + W + GAP / 2 - 2, mid - 7, 12, `${x.hours} h`, { "text-anchor": "middle" }));
      if (to !== i + 1) svg.append(text(left(i) + W + GAP / 2 - 2, mid + 17, 11, "ends", { "text-anchor": "middle" }));
    });
    for (const [key, list] of edges) {
      const [a, b] = key.split(":").map(Number), up = b > a, y = up ? rise : rise + SH, dir = up ? -1 : 1, deep = bend(a, b);
      const x1 = left(a) + W * (up ? .7 : a === b ? .7 : .3), x2 = left(b) + W * (up ? .3 : a === b ? .3 : .7);
      const label = [...new Set(list.map((x) => branchLabel(chapter, x).map(([short]) => short).join(" + ")))].join(" / ");
      const path = s("path", { d: `M${x1} ${y}C${x1} ${y + dir * deep * 1.3} ${x2} ${y + dir * deep * 1.3} ${x2} ${y + dir * 2}`, fill: "none", stroke: "#ffe710", "stroke-width": 1.6, "marker-end": "url(#way-branch)" });
      const g = s("g", {}, s("title", {}), path, text((x1 + x2) / 2, y + dir * deep + (up ? -4 : 13), 12, label.length > 30 ? label.slice(0, 29) + "\u2026" : label, { "text-anchor": "middle", style: "fill:#ffe710" }));
      g.firstChild.textContent = list.map((x) => `When ${X.why(war, chapter, x)}`).join("\n");
      svg.append(g);
    }
    const short = (t) => t.length > 20 ? t.slice(0, 19) + "\u2026" : t;
    nodes.forEach((x, i) => {
      if (!x.stage) { svg.append(s("rect", { x: left(i), y: rise + 12, width: W, height: SH - 24, fill: "none", stroke: "#4a4d54", "stroke-dasharray": "4 4" }), text(left(i) + W / 2, mid + 5, 13, short(x.title), { "text-anchor": "middle" })); return; }
      const counts = [[Object.values(x.stage.factions || {}).reduce((t, f) => t + (f.goals || []).length, 0), "goal"], [(x.stage.offensives || []).length, "attack"], [(x.stage.orders || []).length, "order"]].filter(([n]) => n).map(([n, w]) => GWA.plural(n, w)).join(", ");
      const go = () => pick(i), g = s("g", { class: "flow-stage", tabindex: 0, role: "button", "aria-pressed": String(i === chosen), "aria-label": x.stage.title || x.id, "data-k": "stage" + i },
        s("rect", { x: left(i), y: rise, width: W, height: SH, fill: i === chosen ? "#33363c" : "#1d1f23", stroke: i === chosen ? "#ffe710" : "#4a4d54", "stroke-width": 2 }), text(left(i) + 11, rise + 27, 15, short(x.stage.title || x.id), { "font-weight": 700 }), text(left(i) + 11, rise + 48, 12, counts.length > 27 ? counts.replace(/ (goal|attack|order)/g, (m, w) => " " + w[0]) : counts || "Nothing planned", { style: "fill:#b6b8bd" }));
      g.addEventListener("click", go);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      svg.append(g);
    });
    return svg;
  };

  // ---- the map

  X.map = () => {
    class ChapterMap extends GWA.MapView {
      constructor(app) { super(); this.app = app; this.selected = null; this.from = null; this.labels = false; }
      planets() { return this.app.doc.war.planets; }
      look(i) { this.selected = i; const p = world(this.app.doc.war, i); if (p) this.center(p); }
      click(at, hit) {
        if (this.from !== null) { const from = this.from; this.from = null; if (hit && hit.i !== from) { X.toggleLink(this.app, from, hit.i); return; } }
        this.selected = hit ? hit.i : null;
        this.app.later();
      }
      draw() {
        const { war } = this.app.doc, { stage } = X.now(this.app), box = this.box, k = box.w / 2.12, r = 0.0088 * Math.max(k, 0.2), svg = this.svg, px = box.h / (svg.clientHeight || 640);
        svg.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);
        svg.setAttribute("class", "map-svg" + (this.from === null ? "" : " pick"));
        const by = new Map(war.planets.map((p) => [p.i, p])), g = GWA.svgEl("g", {}), add = (tag, a) => GWA.svgEl(tag, a, g);
        const defs = add("defs", {});
        for (const [e] of enemies) GWA.svgEl("path", { d: "M0 0 8 4 0 8z", style: `fill:${colour(e)}` }, GWA.svgEl("marker", { id: "hit-" + e, viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 5, markerHeight: 5, orient: "auto" }, defs));
        add("circle", { class: "m-edge", cx: 0, cy: 0, r: 1 });
        for (const p of war.planets) if (p.zone) add("circle", { class: "m-zone", cx: p.x, cy: -p.y, r: 0.036, style: `fill:${{ gloom: COLOURS[2], airspace: COLOURS[3], void: COLOURS[4] }[p.zone] || "gray"}` });
        const line = (a, b, cls) => { const p = by.get(a), q = by.get(b); if (p && q) add("line", { class: cls, x1: p.x, y1: -p.y, x2: q.x, y2: -q.y }); };
        for (const p of war.planets) for (const n of p.links) if (n > p.i) line(p.i, n, "m-link");
        for (const c of stage.changes || []) if (["linkAdd", "linkCut"].includes(c.kind)) line(c.a, c.b, c.kind === "linkAdd" ? "m-link new" : "m-link cut");
        for (const x of stage.offensives || []) {
          const to = by.get(x.target), from = by.get(x.from) || (to && to.links.map((n) => by.get(n)).find((n) => n && K.SIDES[n.owner] === x.faction));
          if (!to || !from || from === to) continue;
          const far = Math.hypot(to.x - from.x, to.y - from.y), stop = Math.max(0, 1 - r * 2.2 / (far || 1));
          add("line", { class: "m-attack", x1: from.x, y1: -from.y, x2: from.x + (to.x - from.x) * stop, y2: -(from.y + (to.y - from.y) * stop), style: `stroke:${colour(x.faction)}`, "marker-end": `url(#hit-${x.faction})`, ...(by.get(x.from) ? {} : { "stroke-dasharray": "5 4" }) });
        }
        const goals = new Map();
        for (const [e, f] of Object.entries(stage.factions || {})) for (const x of f.goals || []) for (const i of [x.planet, ...(x.planets || []), ...(ON_SECTOR.includes(x.kind) ? war.planets.filter((p) => p.sector === x.sector).map((p) => p.i) : [])]) if (by.has(i)) goals.set(i, e);
        const targets = new Set((stage.orders || []).flatMap((o) => o.targets || [])), moved = new Map((stage.changes || []).filter((c) => c.kind === "owner").map((c) => [c.planet, K.SIDES.indexOf(c.owner)]));
        const label = (x, y, size, t, cls, middle) => { const e = add("text", { x, y, "font-size": size, "stroke-width": size * 0.22, ...(cls ? { class: cls } : {}), ...(middle ? { "text-anchor": "middle" } : {}) }); e.textContent = t; };
        const near = this.labels || k < 0.42;
        if (!near) for (const name of view(war).sectors) { const list = war.planets.filter((p) => p.sector === name); label(list.reduce((t, p) => t + p.x, 0) / list.length, -list.reduce((t, p) => t + p.y, 0) / list.length - r * 2, 10 * px, name, "sector", true); }
        for (const p of war.planets) {
          const owner = moved.get(p.i) || p.owner, dot = add("circle", { class: "m-dot" + (p.destroyed ? " gone" : ""), cx: p.x, cy: -p.y, r, style: `fill:${COLOURS[owner] || "#777"}` });
          GWA.svgEl("title", {}, dot).textContent = `${p.name} (${p.i}), ${p.sector}, ${GWA.owners[owner] || "nobody"}`;
          if (goals.has(p.i)) add("circle", { class: "m-goal", cx: p.x, cy: -p.y, r: r * 2, style: `stroke:${colour(goals.get(p.i))}` });
          if (targets.has(p.i)) add("rect", { class: "m-mark poi", x: p.x - r * 2.3, y: -p.y - r * 2.3, width: r * 4.6, height: r * 4.6 });
          if (near || p.i === this.selected || goals.has(p.i) || targets.has(p.i) || (stage.offensives || []).some((x) => x.target === p.i)) label(p.x + r * 2.8, -p.y + 4 * px, 12 * px, p.name);
        }
        for (const i of [this.selected, this.from]) { const p = by.get(i); if (p) add("circle", { class: "m-sel", cx: p.x, cy: -p.y, r: r * 3 }); }
        svg.replaceChildren(g);
      }
      render() {
        const app = this.app, { h } = GWA.ui, { war } = app.doc;
        if (!world(war, this.selected)) this.selected = null;
        this.draw();
        return h("div.map-stage", {}, h("div.map-tools", {}, h("div.map-find", {}, app.planet({ label: "Find a planet", list: war.planets, quiet: true, clear: true, set: (i) => this.look(i) })), h("span.grow"),
          h("label", {}, h("input", { type: "checkbox", checked: this.labels, onchange: (e) => { this.labels = e.target.checked; app.later(); } }), "All names"), this.zoomButtons(app)),
        this.svg, h("p.map-hint", {}, this.from === null ? "Click a planet to use it in this stage. Arrows are planned attacks, rings are enemy goals, squares are order targets." : `Click the planet to link with ${X.name(war, this.from)}, or one it is linked with to cut the line.`));
      }
    }
    return ChapterMap;
  };

  // ---- the page

  X.now = (app) => { const v = app.view, plan = app.doc.plan, c = Math.min(v.chapter || 0, plan.chapters.length - 1), chapter = plan.chapters[c], n = Math.min(v.stage || 0, chapter.stages.length - 1); return { plan, chapter, c, stage: chapter.stages[n], n, tab: v.tab || "enemies" }; };
  const put = (o, k) => (v) => { if (v === undefined || v === null || v === "") delete o[k]; else o[k] = v; };
  // Lists in a stage appear with their first entry and go with their last, so an untouched part leaves nothing in the file.
  const push = (o, key, item) => { (o[key] || (o[key] = [])).push(item); }, drop = (o, key, n) => { o[key].splice(n, 1); if (!o[key].length) delete o[key]; };
  const full = (o, key) => (o[key] || []).length >= MOST[key];

  X.toggleLink = (app, a, b) => {
    const { stage } = X.now(app), { war } = app.doc, same = (c) => ["linkAdd", "linkCut"].includes(c.kind) && ((c.a === a && c.b === b) || (c.a === b && c.b === a)), now = (stage.changes || []).findIndex(same);
    if (now < 0 && full(stage, "changes")) { app.say(`A stage holds ${MOST.changes} changes.`, true); return; }
    app.edit(() => { if (now >= 0) drop(stage, "changes", now); else push(stage, "changes", { kind: world(war, a).links.includes(b) ? "linkCut" : "linkAdd", a, b }); });
    app.show((v) => { v.tab = "changes"; });
  };
  X.goal = (kind, e, war, planet) => {
    const first = planet === undefined ? undefined : world(war, planet), city = war.planets.find((p) => p.cities && p.i !== war.earth), site = sites(war)[0], g = { kind };
    if (ON_PLANET.includes(kind) && first) g.planet = first.i;
    if (ON_SECTOR.includes(kind) && first) g.sector = first.sector;
    if (kind === "capturePlanets") g.planets = first ? [first.i] : [];
    if (kind === "galaxyShare") g.percent = 25;
    if (kind === "eliminateFaction") g.target = enemies.map(([x]) => x).find((x) => x !== e);
    if (kind === "razeCity") { const p = first && first.cities ? first : city; if (p) { g.planet = p.i; g.city = p.cities[0].slot; } }
    if (kind === "razePoi" && site) { const s = first && first.pois ? { id: first.pois[0].id, planet: first.i } : site; g.planet = s.planet; g.poi = s.id; }
    if (kind === "createZone") g.hours = 24;
    return g;
  };

  // What can be done with the planet picked on the map
  const card = (app) => {
    const { h } = GWA.ui, { war } = app.doc, { plan, chapter, stage } = X.now(app), p = world(war, app.chapterMap.selected);
    if (!p) return null;
    const near = enemies.map(([e]) => e).find((e) => p.links.some((n) => K.SIDES[(world(war, n) || {}).owner] === e));
    const e = app.view.enemy || (p.owner > 1 ? K.SIDES[p.owner] : near) || war.active[0] || "terminids", theirs = K.SIDES[p.owner] === e;
    const goals = () => ((stage.factions || {})[e] || {}).goals || [];
    const does = (text, tab, change, off) => app.button(text, () => { app.edit(change); app.show((v) => { v.tab = tab; }); }, { disabled: off });
    const aim = (text, kind) => does(text, "enemies", () => { const f = (stage.factions = stage.factions || {})[e] = (stage.factions[e] || {}); push(f, "goals", X.goal(kind, e, war, p.i)); }, goals().length >= MOST.goals);
    const freeing = p.owner > 1, ordered = freeing ? "liberate" : "hold", order = (stage.orders || []).find((o) => o.kind === ordered && !(o.targets || []).includes(p.i) && (o.targets || []).length < 16);
    const facts = [p.sector, p.owner ? `Held by ${p.owner === 1 ? "Super Earth" : "the " + GWA.owners[p.owner]}` : null, p.freed ? `${p.freed}% liberated` : null, p.zone ? `In a zone (${p.zone})` : null, p.destroyed ? "Destroyed" : null, war.battles.some((b) => b.planet === p.i) ? "Under attack" : null].filter(Boolean);
    return h("section.group.map-card", {}, h("div.item-head", {}, h("strong", {}, `${p.name} (${p.i})`), app.button("Close", () => { app.chapterMap.selected = null; app.later(); })),
      h("p", {}, facts.join(" \u00b7 ")),
      h("p.help", {}, "Linked with ", p.links.length ? p.links.map((n) => [h("button.near", { type: "button", onclick: () => { app.chapterMap.look(n); app.later(); } }, h("span.swatch", { style: `background:${COLOURS[(world(war, n) || {}).owner] || "gray"}` }), X.name(war, n)), " "]) : "nothing"),
      p.cities ? h("p.help", {}, "Cities: ", p.cities.map((c) => `${c.name} (slot ${c.slot})`).join(", ")) : null,
      p.pois ? h("p.help", {}, "Points of interest: ", p.pois.map((x) => x.name).join(", ")) : null,
      h("div.row", {}, enemies.map(([x, label]) => h("button", { type: "button", "aria-pressed": String(x === e), "data-k": "who" + x, onclick: () => app.show((v) => { v.enemy = x; }) }, h("span.swatch", { style: `background:${colour(x)}` }), label))),
      h("div.row", {}, theirs ? null : does("Plan an attack", "attacks", () => push(stage, "offensives", { faction: e, target: p.i }), full(stage, "offensives") || p.i === war.earth), theirs ? [aim("Goal: hold", "holdPlanet"), aim("Goal: fortify", "fortifyPlanet")] : aim("Goal: capture", "capturePlanet"), p.cities && p.i !== war.earth ? aim("Goal: raze a city", "razeCity") : null, p.pois ? aim("Goal: raze a site", "razePoi") : null, !p.zoneFor || p.zoneFor.includes(e) ? aim("Goal: create a zone", "createZone") : null),
      h("div.row", {}, p.i === war.earth ? null : order ? does(`Add to "${order.title || O.KINDS[ordered]}"`, "orders", () => push(order, "targets", p.i)) : does(freeing ? "Order: liberate it" : "Order: hold it", "orders", () => push(stage, "orders", { key: GWA.freeId(`order-${X.keys(plan).length + 1}`, X.keys(plan)), kind: ordered, targets: [p.i], hours: 48 }), full(stage, "orders")),
        does("Change its holder", "changes", () => push(stage, "changes", { kind: "owner", planet: p.i, owner: theirs ? "superEarth" : e }), full(stage, "changes") || p.fixed), does("Add a point of interest", "changes", () => push(stage, "changes", { kind: "poiAdd", planet: p.i, type: (war.types[0] || {}).id }), full(stage, "changes")),
        app.button("Supply line", () => { app.chapterMap.from = p.i; app.later(); })));
  };

  const item = (app, title, body, remove, more) => { const { h } = GWA.ui; return h("div.item", {}, h("div.item-head", {}, h("strong", {}, title), more || null, app.button("Remove", () => app.edit(remove), { cls: ".danger" })), body); };
  const fields = (...kids) => GWA.ui.h("div.fields", {}, kids);

  const panels = {
    enemies: (app, { stage }) => {
      const { h } = GWA.ui, { war } = app.doc, map = view(war);
      return enemies.map(([e, label]) => {
        const f = (stage.factions || {})[e], on = (yes) => { if (yes) (stage.factions = stage.factions || {})[e] = {}; else { delete stage.factions[e]; if (!Object.keys(stage.factions).length) delete stage.factions; } };
        const strength = (k, text) => app.number({ label: text, value: f[k] === undefined ? 1 : f[k], scale: 100, unit: "%", limit: { min: .5, max: 2 }, set: (v) => { if (v === 1) delete f[k]; else f[k] = v; } });
        const parts = (g) => ({
          capturePlanets: () => app.planets({ label: "Planets", value: g.planets || [], list: war.planets, most: 40, set: (v) => { g.planets = v; } }), galaxyShare: () => app.number({ label: "Share", value: g.percent, unit: "%", limit: { min: 1, max: 100, int: true }, set: put(g, "percent") }),
          eliminateFaction: () => app.select({ label: "Faction", value: g.target, options: sides.filter(([s]) => s !== e), set: put(g, "target") }),
          razeCity: () => { const p = world(war, g.planet); return [app.planet({ label: "Planet", value: g.planet, list: war.planets.filter((x) => x.cities), set: (i) => { g.planet = i; g.city = world(war, i).cities[0].slot; } }), p && p.cities ? app.select({ label: "City", value: g.city, options: p.cities.map((c) => [c.slot, `${c.name}, slot ${c.slot}`]), set: put(g, "city") }) : null]; },
          razePoi: () => app.select({ label: "Point of interest", value: g.poi, options: sites(war).map((x) => [x.id, x.label]), set: (id) => { g.poi = id; g.planet = sites(war).find((x) => x.id === id).planet; } }),
          createZone: () => app.number({ label: "Preparation", value: g.hours === undefined ? 24 : g.hours, unit: H, limit: { min: 1, max: 500, int: true }, set: put(g, "hours") }),
        }[g.kind] || (() => null))();
        return h("section.group", {}, h("div.item-head", {}, app.check({ label: `Steer the ${label}`, value: !!f, set: on })), f ? [
          fields(app.select({ label: "Doctrine", value: f.doctrine || "", options: [["", "Their own"], ...war.doctrines.map((d) => [d, capital(d)])], set: put(f, "doctrine") }), strength("aggression", "Aggression"), strength("defense", "Defence")),
          h("h4", {}, "Goals"),
          (f.goals || []).map((g, n) => item(app, GOALS[g.kind] || "Goal", fields(
            app.select({ label: "Wants to", value: g.kind, options: war.goals.filter((k) => GOALS[k]).map((k) => [k, GOALS[k]]), set: (k) => { const at = g.planet, keep = { priority: g.priority, pursuit: g.pursuit }; for (const x of Object.keys(g)) delete g[x]; Object.assign(g, X.goal(k, e, war, at)); for (const [x, v] of Object.entries(keep)) if (v !== undefined) g[x] = v; } }),
            ON_PLANET.includes(g.kind) && !["razeCity", "razePoi"].includes(g.kind) ? app.planet({ label: "Planet", value: g.planet, list: war.planets, set: put(g, "planet") }) : null,
            ON_SECTOR.includes(g.kind) ? app.select({ label: "Sector", value: g.sector, options: map.sectors.map((s) => [s, s]), set: put(g, "sector") }) : null, parts(g),
            app.number({ label: "Pursuit", value: g.pursuit === undefined ? 100 : g.pursuit, unit: "%", limit: { min: 0, max: 300, int: true }, set: put(g, "pursuit") }),
            app.number({ label: "Priority (1 is first)", value: g.priority === undefined ? n + 1 : g.priority, limit: { min: 1, max: 100, int: true }, set: put(g, "priority") })), () => drop(f, "goals", n))),
          h("div.row", {}, app.button("Add a goal", () => app.edit(() => push(f, "goals", X.goal("capturePlanet", e, war, app.chapterMap.selected === null ? undefined : app.chapterMap.selected))), { disabled: (f.goals || []).length >= MOST.goals })),
        ] : null);
      });
    },
    attacks: (app, { stage }) => {
      const { h } = GWA.ui, { war } = app.doc, list = stage.offensives || [];
      return h("section.group", {}, h("p.help", {}, "An attack starts when the enemy holds a linked planet and has room for another battle. Until then it waits, and it is dropped when the stage ends."),
        list.map((x, n) => { const p = world(war, x.target), near = p ? p.links.map((i) => world(war, i)).filter(Boolean) : [], other = x.from !== undefined && !near.some((q) => q.i === x.from);
          return item(app, p ? `Attack on ${p.name}` : "Planned attack", fields(app.select({ label: "Enemy", value: x.faction, options: enemies, set: put(x, "faction") }), app.planet({ label: "Target", value: x.target, list: war.planets.filter((q) => q.i !== war.earth), set: (i) => { x.target = i; delete x.from; } }),
            app.select({ label: "From", value: x.from === undefined ? "" : x.from, options: [["", "Any linked planet"], ...near.map((q) => [q.i, `${q.name} (${GWA.owners[q.owner] || "nobody"})`]), ...(other ? [[x.from, X.name(war, x.from)]] : [])], set: put(x, "from") }),
            app.number({ label: "Starts after", value: x.atHour, unit: H, placeholder: "early on", empty: null, limit: { min: 0, max: 500 }, set: put(x, "atHour") }), app.number({ label: "Lasts", value: x.hours === undefined ? 24 : x.hours, unit: H, limit: { min: 1, max: 48, int: true }, set: put(x, "hours") })), () => drop(stage, "offensives", n)); }),
        h("div.row", {}, app.button("Plan an attack", () => app.edit(() => push(stage, "offensives", { faction: app.view.enemy || war.active[0] || "terminids", ...(world(war, app.chapterMap.selected) && app.chapterMap.selected !== war.earth ? { target: app.chapterMap.selected } : {}) })), { disabled: full(stage, "offensives") })));
    },
    orders: (app, { plan, chapter, stage }) => {
      const { h } = GWA.ui, { war } = app.doc, map = view(war);
      return h("section.group", {}, (stage.orders || []).map((o, n) => {
        const was = o.title, words = O.words(app, o, "");
        const pay = (k, label, max) => app.number({ label, value: (o.reward || {})[k], placeholder: "usual", empty: null, limit: { min: 0, max, int: true }, set: (v) => { const r = { ...(o.reward || {}) }; put(r, k)(v); if (Object.keys(r).length) o.reward = r; else delete o.reward; } });
        words.addEventListener("change", () => { if (o.title !== was) app.edit(() => rekey(plan, chapter, o, was), "Title"); });
        return item(app, o.title || O.KINDS[o.kind] || "Order", [O.asks(app, o, map, war.orders.filter((k) => O.KINDS[k])), h("h4", {}, "Words"), words,
          app.fold("Reward and more", () => fields(pay("medals", "Medals", 250), pay("forgeCredits", "Forge Credits", 100000), app.select({ label: "Result starts a short event", value: o.effects === undefined ? "" : String(o.effects), options: [["", "As the campaign is set"], ["true", "Yes"], ["false", "No"]], set: (v) => { if (v === "") delete o.effects; else o.effects = v === "true"; } }),
            app.text({ label: "Key", value: o.key, max: 40, required: true, check: (k) => KEY.test(k) ? null : "must be 1 to 40 letters, digits, - or _", help: "Ways on refer to the order by this.", set: (k) => X.setKey(chapter, o, k.trim()) })), { key: "order" + n })], () => drop(stage, "orders", n));
      }), h("div.row", {}, app.button("Add an order", () => app.edit(() => push(stage, "orders", { key: GWA.freeId(`order-${X.keys(plan).length + 1}`, X.keys(plan)), kind: "missions", goal: 5, hours: 48 })), { disabled: full(stage, "orders") })), h("p.help", {}, "A war runs at most 8 orders at a time."));
    },
    story: (app, { stage }) => {
      const { h, group } = GWA.ui, { war } = app.doc, modifiers = war.modifiers.filter((m) => O.MODIFIERS[m]);
      return [
        group("Dispatches", (stage.dispatches || []).map((x, n) => item(app, x.title || "Dispatch", fields(app.text({ label: "Title", value: x.title, max: 80, set: (t) => put(x, "title")(t.trim()) }), app.number({ label: "Shown for", value: x.hours === undefined ? 48 : x.hours, unit: H, limit: { min: 1, max: 720, int: true }, set: put(x, "hours") }), app.text({ label: "Text", value: x.text, long: true, rows: 4, max: 800, set: (t) => put(x, "text")(t.trim()) })), () => drop(stage, "dispatches", n))),
          h("div.row", {}, app.button("Add a dispatch", () => app.edit(() => push(stage, "dispatches", {})), { disabled: full(stage, "dispatches") }))),
        group("Events", (stage.events || []).map((x, n) => { const e = war.events.find((q) => q.id === x.event); return item(app, x.event ? e ? e.title : x.event : O.MODIFIERS[x.modifier] || "Event", fields(
          app.select({ label: "Event", value: x.event ? "e:" + x.event : "m:" + x.modifier, options: [{ group: "For some hours", options: modifiers.map((m) => ["m:" + m, O.MODIFIERS[m]]) }, { group: "Random events", options: war.events.map((q) => ["e:" + q.id, q.title]) }], help: e ? e.text : null, set: (v) => { const id = v.slice(2), f = x.faction; for (const k of Object.keys(x)) delete x[k]; if (v[0] === "e") x.event = id; else { x.modifier = id; x.hours = 12; if (needsEnemy(id)) x.faction = f || war.active[0] || "terminids"; } } }),
          needsEnemy(x.modifier) ? app.select({ label: "Enemy", value: x.faction, options: enemies, set: put(x, "faction") }) : null, x.modifier ? app.number({ label: "Lasts", value: x.hours === undefined ? 12 : x.hours, unit: H, limit: { min: 1, max: 72, int: true }, set: put(x, "hours") }) : null), () => drop(stage, "events", n)); }),
          h("div.row", {}, app.button("Add an event", () => app.edit(() => push(stage, "events", { modifier: "impact", hours: 12 })), { disabled: full(stage, "events") }))),
        group("Notes", app.text({ label: "For the Game Master", value: stage.notes, long: true, max: 600, help: "Players never see them.", set: (t) => put(stage, "notes")(t.trim()) })),
      ];
    },
    changes: (app, { stage }) => {
      const { h } = GWA.ui, { war } = app.doc, all = sites(war), free = war.planets.filter((p) => !p.fixed);
      const fresh = (kind) => ({ owner: () => ({ kind, owner: "superEarth" }), poiAdd: () => ({ kind, type: (war.types[0] || {}).id }), poiRemove: () => ({ kind, ...(all[0] ? { poi: all[0].id } : {}) }) }[kind] || (() => ({ kind })))();
      return h("section.group", {}, h("p.help", {}, "These stay after the chapter ends. New sites and supply lines appear when players next load the map."),
        (stage.changes || []).map((x, n) => { const p = world(war, x.planet), planet = (k, label, list = war.planets) => app.planet({ label, value: x[k], list, set: put(x, k) }), type = war.types.find((t) => t.id === x.type);
          const parts = { owner: () => [planet("planet", "Planet", free), app.select({ label: "Goes to", value: x.owner, options: sides, set: put(x, "owner") })], poiRemove: () => app.select({ label: "Point of interest", value: x.poi, options: all.map((s) => [s.id, s.label]), set: put(x, "poi") }), linkAdd: () => [planet("a", "Between"), planet("b", "And")], linkCut: () => [planet("a", "Between"), planet("b", "And")],
            poiAdd: () => [planet("planet", "Planet"), app.select({ label: "Type", value: x.type, options: war.types.map((t) => [t.id, t.name]), help: type ? type.text : null, set: put(x, "type") }), app.select({ label: "Built by", value: x.origin || "", options: [["", "As usual for its type"], ...sides], set: put(x, "origin") }), app.text({ label: "Name", value: x.name, max: 40, placeholder: "The type's name", check: (t) => GWA.textProblem(t, 40, false), set: (t) => put(x, "name")(t.trim()) }), app.text({ label: "Note", value: x.note, max: 120, long: true, rows: 2, check: (t) => GWA.textProblem(t, 120, false), set: (t) => put(x, "note")(t.trim()) })] }[x.kind];
          return item(app, p ? `${CHANGES[x.kind]}: ${p.name}` : CHANGES[x.kind] || "Change", fields(app.select({ label: "What changes", value: x.kind, options: Object.entries(CHANGES), set: (k) => { const at = x.planet; for (const q of Object.keys(x)) delete x[q]; Object.assign(x, fresh(k), at !== undefined && ["owner", "poiAdd"].includes(k) ? { planet: at } : {}); } }), parts ? parts() : null), () => drop(stage, "changes", n)); }),
        h("div.row", {}, app.button("Add a change", () => app.edit(() => push(stage, "changes", { ...fresh("owner"), ...(free.some((p) => p.i === app.chapterMap.selected) ? { planet: app.chapterMap.selected } : {}) })), { disabled: full(stage, "changes") })));
    },
    next: (app, { plan, chapter, stage, n }) => {
      const { h } = GWA.ui, { war } = app.doc, prize = [((stage.offensives || [])[0] || {}).target, app.chapterMap.selected].find((i) => world(war, i)), first = prize === undefined ? "count:liberated:3" : `lostplanet:${prize}`, after = chapter.stages[n + 1], to = leadsTo(plan, chapter), results = chapter.stages.flatMap((s) => (s.orders || []).flatMap((o) => [[`${o.key}:done`, `${o.title || o.key} is won`], [`${o.key}:failed`, `${o.title || o.key} is lost`]]));
      return h("section.group", {}, h("p", {}, stage.hours === undefined ? "This stage lasts until one of these happens or the chapter ends." : `After ${GWA.plural(stage.hours, "war hour")}, ${after ? `${after.title || after.id} begins` : "the chapter ends"}, unless one of these happens first.`),
        (stage.next || []).map((b, i) => item(app, `To ${(to.find(([id]) => id === b.to) || ["", "nowhere"])[1]}`, [fields(app.select({ label: "Leads to", value: b.to, options: to, set: put(b, "to") }), app.select({ label: "When the order", value: b.order || "", options: [["", results.length ? "Any" : "No orders in this chapter"], ...results], set: put(b, "order") }), app.number({ label: "Not before", value: b.afterHours, unit: "war hours in", placeholder: "any time", empty: null, limit: { min: 0, max: 500 }, set: put(b, "afterHours") })),
          h("h4", {}, "And when"), C.editor(app, { text: b.when || null, planets: war.planets, first, set: put(b, "when") })], () => drop(stage, "next", i),
        [app.button("Up", () => app.edit(() => stage.next.splice(i - 1, 0, stage.next.splice(i, 1)[0])), { disabled: i === 0, title: "Checked earlier" })])),
        h("div.row", {}, app.button("Add a way on", () => app.edit(() => { const o = (stage.orders || [])[0]; push(stage, "next", { to: after ? after.id : "end", ...(o ? { order: `${o.key}:done` } : { afterHours: 12 }) }); }), { disabled: full(stage, "next") })), (stage.next || []).length > 1 ? h("p.help", {}, "They are checked from the top, and the first that fits is taken.") : null);
    },
  };

  const render = (doc, app) => {
    const { h, group } = GWA.ui, { war, plan } = doc;
    if (!war) return h("section.group.kit-start", {}, h("h2", {}, "Open your war's kit"), h("ol", {}, h("li", {}, "In the game, open F6 > Campaign > War Chapter and export the briefing. On a war server, use War Server window > Campaigns > War Chapter."), h("li", {}, "Open the ZIP here, or drop it on this page.")), h("div.row", {}, app.button("Open the kit", () => app.input.click(), { cls: ".primary" })));
    if (!app.chapterMap) app.chapterMap = new (X.map())(app);
    const now = X.now(app), { chapter, c, stage, n, tab } = now, many = plan.chapters.length > 1;
    const open = (chapter, stage = 0) => app.show((v) => { v.chapter = chapter; v.stage = stage; });
    const held = [1, 2, 3, 4].map((f) => [f, war.planets.filter((p) => p.owner === f).length]).filter(([, k]) => k);
    const count = { enemies: Object.values(stage.factions || {}).reduce((t, f) => t + (f.goals || []).length, 0), attacks: (stage.offensives || []).length, orders: (stage.orders || []).length, story: (stage.dispatches || []).length + (stage.events || []).length, changes: (stage.changes || []).length, next: (stage.next || []).length };
    // Taking a chapter or stage away also takes the ways that led to it, and the ways that waited for its orders.
    const forget = (ids, keys = []) => { for (const x of plan.chapters) for (const s of x.stages) if (s.next) { s.next = s.next.filter((b) => !ids.includes(b.to) && !(b.order && keys.includes(b.order.split(":")[0]))); if (!s.next.length) delete s.next; } };
    const keysOf = (s) => (s.orders || []).map((o) => o.key);
    const copyStage = () => {
      const s = GWA.clone(stage), map = new Map();
      s.title = `${(stage.title || "Stage").slice(0, 55)} copy`; s.id = GWA.freeId(s.title, X.ids(plan));
      for (const o of s.orders || []) { const key = GWA.freeId(o.key.toLowerCase(), [...X.keys(plan), ...map.values()]); map.set(o.key, key); o.key = key; }
      for (const b of s.next || []) if (b.order) { const [k, end] = b.order.split(":"); if (map.has(k)) b.order = `${map.get(k)}:${end}`; }
      chapter.stages.splice(n + 1, 0, s);
    };
    const move = (list, from, by) => list.splice(from + by, 0, list.splice(from, 1)[0]);
    return [
      h("div.war-line", {}, h("span", {}, `War hour ${Math.round(war.hours)}`), held.map(([f, k]) => h("span", {}, h("span.swatch", { style: `background:${COLOURS[f]}` }), `${GWA.owners[f]} ${k}`)), war.peace ? h("span", {}, "The galaxy is at peace. A chapter waits until war returns.") : null, h("span.grow"), h("span", {}, "Open a newer kit or a chapter file at any time.")),
      h("div.tabs", { role: "group", "aria-label": "Chapters" }, plan.chapters.map((x, i) => h("button", { type: "button", "aria-pressed": String(i === c), "data-k": "chapter" + i, onclick: () => open(i) }, x.title || `Chapter ${i + 1}`)), plan.chapters.length < MOST.chapters ? app.button("Add a chapter", () => { app.edit(() => { X.addChapter(plan); }); open(plan.chapters.length - 1); }) : null),
      h("section.group", {}, h("div.fields", {},
        many || plan.title ? app.text({ label: "Name of the series", value: plan.title, max: 60, set: (t) => { plan.title = t.trim(); } }) : null,
        app.text({ label: "Chapter title", value: chapter.title, max: 60, set: (t) => retitle(plan, chapter, t.trim()) }),
        app.number({ label: "Ends at the latest after", value: chapter.hours, unit: H, limit: { min: 1, max: 500, int: true }, set: (v) => { chapter.hours = v; } }),
        app.number({ label: c ? "Pause before it begins" : "Begins after", value: chapter.delayHours || 0, unit: H, limit: { min: 0, max: 240, int: true }, set: (v) => { if (v) chapter.delayHours = v; else delete chapter.delayHours; } }),
        app.text({ label: "Summary", value: chapter.summary, long: true, rows: 2, max: 600, help: "For the Game Master. The next kit repeats it.", set: (t) => put(chapter, "summary")(t.trim()) })),
      many ? h("div.row", {}, app.button("Move left", () => { app.edit(() => move(plan.chapters, c, -1)); open(c - 1); }, { disabled: c === 0 }), app.button("Move right", () => { app.edit(() => move(plan.chapters, c, 1)); open(c + 1); }, { disabled: c === plan.chapters.length - 1 }), app.button("Remove chapter", () => { app.edit(() => { plan.chapters.splice(c, 1); forget([chapter.id]); }); open(Math.max(0, c - 1)); }, { cls: ".danger" })) : null),
      h("section.group", {}, h("div.item-head", {}, h("h3", {}, "Stages"), h("span.grow"), app.button("Add a stage", () => { app.edit(() => { chapter.stages.push(X.stage(plan, chapter.stages.length + 1)); }); open(c, chapter.stages.length - 1); }, { disabled: chapter.stages.length >= MOST.stages })),
        h("div", { style: "overflow-x:auto", "data-scroll": "flow" }, X.flow(doc, chapter, n, (i) => open(c, i)))),
      h("div.map-layout.chapter-layout", {}, h("div.chapter-map", { "data-scroll": "chapter-map" }, app.chapterMap.render(), card(app)), h("div.chapter-side", {},
        h("section.group", {}, fields(app.text({ label: "Stage title", value: stage.title, max: 60, set: (t) => retitle(plan, stage, t.trim()) }), app.number({ label: "Lasts", value: stage.hours, unit: H, placeholder: "until a way on", empty: null, limit: { min: .5, max: 500 }, set: put(stage, "hours") })),
          h("div.row", {}, app.button("Move left", () => { app.edit(() => move(chapter.stages, n, -1)); open(c, n - 1); }, { disabled: n === 0 }), app.button("Move right", () => { app.edit(() => move(chapter.stages, n, 1)); open(c, n + 1); }, { disabled: n === chapter.stages.length - 1 }), app.button("Copy", () => { app.edit(copyStage); open(c, n + 1); }, { disabled: chapter.stages.length >= MOST.stages }), app.button("Remove stage", () => { app.edit(() => { chapter.stages.splice(n, 1); forget([stage.id], keysOf(stage)); }); open(c, Math.max(0, n - 1)); }, { cls: ".danger", disabled: chapter.stages.length === 1 })),
          app.fold("Advanced", () => fields(...[["Id of this stage", stage], ["Id of this chapter", chapter]].map(([label, o]) => app.text({ label, value: o.id, max: 40, required: true, check: (k) => KEY.test(k) ? null : "must be 1 to 40 letters, digits, - or _", set: (k) => X.setId(plan, o, k.trim()) }))), { key: "ids" })),
        app.tabs(TABS.map(([id, label]) => [id, label, count[id]]), tab, (id) => { app.view.tab = id; }), panels[tab](app, now))),
    ];
  };

  GWA.tools.chapter = {
    file: "my-chapter", accept: ".zip,.json,application/zip,application/json", done: "Load it from the War Chapter page.", readFile: K.readFile,
    blank: (from) => ({ war: from ? from.war : null, plan: X.blankPlan() }), keeps: (doc) => !!doc.war,
    revive: (doc) => { if (!doc.plan || !Array.isArray(doc.plan.chapters) || !doc.plan.chapters.length) throw new Error("no chapter"); return doc; },
    open: (data, doc = {}) => {
      if (GWA.isObject(data) && data.kind === "warChapter") {
        if (!doc.war) throw new Error("Open the war's kit first, because a chapter names planets of its war");
        const { plan, lost } = X.read(data, doc.war);
        return { named: true, view: {}, doc: { war: doc.war, plan }, change: (d) => { d.plan = plan; return `The chapter is open.${lost.length ? ` Left out, because the game does not know it: ${lost.slice(0, 8).join(", ")}.` : ""}`; } };
      }
      const war = K.war(data);
      return { doc: { war, plan: X.blankPlan() }, change: (d) => { const again = !!d.war; d.war = war; return again ? "The new kit is loaded and your chapter is kept. Anything that no longer fits is listed under Problems." : `The kit is loaded: ${GWA.plural(war.planets.length, "planet")} at war hour ${Math.round(war.hours)}.`; } };
    },
    build: (doc) => X.build(doc.plan),
    problems: (doc) => doc.war ? X.problems(doc) : [{ level: "error", msg: "Open the war's kit first" }],
    render, go: (p, app) => { const v = app.view; if (p.chapter !== undefined) v.chapter = p.chapter; if (p.stage !== undefined) v.stage = p.stage; if (p.tab) v.tab = p.tab; },
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
