"use strict";
// Scenario Creator: a whole campaign file (DirectorCampaignState), built in steps. The map half is galaxy.js, the settings
// half rules.js, orders orders.js and behaviour profiles profile.js; this file adds owners, forces, enemies and goals.
(function (root) {
  const GWA = root.GWA, D = GWA.data, G = GWA.galaxy, R = GWA.rules, F = GWA.profiles, O = GWA.orders, C = GWA.conditions;
  const S = GWA.scenario = {};
  const H = "war hours", HOUR = 3600000000, ENEMIES = [2, 3, 4];
  S.STEPS = [["start", "Start"], ["planets", "Planets and forces"], ["enemies", "Enemies"], ["goals", "Victory and defeat"], ["orders", "Major Orders"], ["worlds", "Special worlds"], ["rules", "Pacing and rules"], ["review", "Review"]];

  // ---- starting points

  const parsed = (text) => GWA.json.parse(text);
  const stamp = (c) => { c.campaignId = GWA.hex32(); c.createdUtc = c.lastActiveUtc = GWA.utc(); return G.ensure(c); };
  S.blank = () => stamp(parsed(D.clean));
  S.original = () => stamp(parsed(D.original));
  S.example = (id) => stamp(parsed(D.examples.find((e) => e.id === id).campaign));
  S.EXAMPLES = { "fallen-earth": "Super Earth starts fallen.", "homeworld-assault": "Take the three enemy homeworlds.", "last-stand": "Super Earth holds out against three enemies.", "multi-faction-conflict": "Three enemies who also fight each other.", "profile-driven-campaign": "A faction that follows its own behaviour profile.", "shifting-tides": "Enemies whose behaviour keeps changing.", "short-solo-campaign": "A short war against one enemy.", "special-worlds": "Hive Worlds, Void Forests and Megafactories.", "super-earth-dominant": "A strong Super Earth cleans up the borders." };
  S.title = (id) => id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

  S.faction = (c, f) => c.war.factions.find((x) => x.faction === f);
  S.planet = (c, i) => c.planets.find((p) => p.index === i);
  S.owner = (c, i) => { const p = S.planet(c, i); return p ? p.owner : 1; };
  S.underWay = (c) => !!(c.war && (Number(c.war.simMicroseconds) > 0 || (c.war.events || []).length));

  S.holds = (c, owner) => c.planets.filter((p) => p.owner === owner && !G.removed(c, p.index)).length;

  // The game wants a row for every planet, removed ones too, and nothing else about planets that are gone.
  S.tidy = (c) => {
    const all = G.all(c), known = new Set(all.map((p) => p.i)), on = new Set(all.filter((p) => !p.removed).map((p) => p.i)), rows = new Map(c.planets.map((p) => [p.index, p]));
    if (c.planets.length !== all.length || c.planets.some((p) => !known.has(p.index))) c.planets = all.map((p) => rows.get(p.i) || { index: p.i, owner: 1, health: p.health });
    for (const p of all) { const r = S.planet(c, p.i); if (Number(r.health) > p.health) r.health = p.health; }
    for (const k of ["types", "typePins", "seaf", "seafLiberation", "planetResistance", "conquests", "factoryRolls", "caveRolls"]) if (Array.isArray(c[k]) && c[k].some((r) => !on.has(r.planet))) c[k] = c[k].filter((r) => on.has(r.planet));
  };
  S.setOwner = (c, i, owner) => {
    const row = S.planet(c, i);
    if (!row || row.owner === owner) return;
    row.owner = owner; row.health = G.planet(c, i).health;
    for (const k of ["types", "typePins", "conquests"]) if (Array.isArray(c[k])) c[k] = c[k].filter((r) => r.planet !== i);
  };
  S.setFallen = (c, fallen) => { c.war.earthFallen = fallen; if (!fallen) { S.setOwner(c, 0, 1); return; } if (S.owner(c, 0) === 1) S.setOwner(c, 0, 2); };
  const rowOf = (list, i) => list.find((r) => r.planet === i);
  const putRow = (list, i, row) => { const at = list.findIndex((r) => r.planet === i); if (at >= 0) list.splice(at, 1); if (row) { const next = list.findIndex((r) => r.planet > i); list.splice(next < 0 ? list.length : next, 0, row); } };

  // The same war before its first hour: the map, who holds it, the settings, the goals and the scripted orders.
  S.fromBeginning = (c) => {
    const out = S.blank(), copy = (k) => { if (c[k] !== undefined) out[k] = GWA.clone(c[k]); };
    G.intoCampaign(out, G.fromCampaign(c));
    for (const k of ["planets", "types", "typePins", "seaf", "seafLiberation", "planetResistance", "typeRules", "typeMoves", "identities", "seafUniform", "largerMissions", "autoApply", "seed"]) copy(k);
    const s = GWA.settingsFrom(c);
    for (const page of R.PAGES) for (const k of page.own) { const v = GWA.get(s, k); if (v !== undefined) GWA.set(out, k, GWA.clone(v)); }
    if (GWA.isObject(c.pacing)) { out.pacing = GWA.clone(c.pacing); out.balance = null; }
    out.war.earthFallen = c.war.earthFallen;
    if (GWA.get(c, "war.dynamics.profiles")) out.war.dynamics.profiles = GWA.clone(c.war.dynamics.profiles);
    for (const f of ENEMIES) { const from = S.faction(c, f), to = S.faction(out, f); if (from) for (const k of ["active", "aggression", "rules", "dynamics", "goals", "nextGoalId", "autoPursuit", "strategy"]) if (from[k] !== undefined) to[k] = GWA.clone(from[k]); }
    if (Array.isArray(c.emergences)) out.emergences = c.emergences.map((e) => ({ rules: e.rules, due: null, generation: 0 }));
    for (const k of ["enabled", "budget", "earnPercent", "costPercent", "cityIncome", "megacityIncome"]) if (GWA.get(c, "colonization." + k) !== undefined) out.colonization[k] = c.colonization[k];
    for (const k of Object.keys(out.valor)) if (!["countermandReady", "wallets", "credited"].includes(k) && GWA.get(c, "valor." + k) !== undefined) out.valor[k] = c.valor[k];
    for (const k of ["enabled", "mode", "earnPercent", "commission", "modulePrice", "maxShips", "shipsPerPlayer", "hoursPerJump", "repairRequisition", "logistics"]) if (GWA.get(c, "fleet." + k) !== undefined) out.fleet[k] = GWA.clone(c.fleet[k]);
    for (const k of ["rules", "campaignRules", "airspace"]) if (GWA.get(c, "zones." + k) !== undefined) out.zones[k] = GWA.clone(c.zones[k]);
    const g = c.scenario.goals;
    out.scenario.goals = { ...GWA.clone(g), outcome: 0, keepPlaying: false, earthFallenMicroseconds: 0, objectives: (g.objectives || []).map((x) => ({ ...x, base: 0, heldMicroseconds: 0, done: false })) };
    for (const k of ["win", "lose", "draw"]) out.scenario.goals[k] = g[k] ? { text: g[k].text } : null;
    if (GWA.get(c, "scenario.majorOrders.scripted")) out.scenario.majorOrders.scripted = c.scenario.majorOrders.scripted.map((o) => { const x = GWA.clone(o); if (GWA.isObject(GWA.get(x, "issue.when"))) x.issue.when = x.issue.when.text; return x; });
    S.tidy(out);
    return out;
  };

  // Takes: what the other tools hold, or a file of theirs. Each returns a sentence about what it did.
  S.takeMap = (c, map) => { const owners = new Map(c.planets.map((p) => [p.index, p.owner])); G.intoCampaign(c, map); S.tidy(c); for (const p of c.planets) if (owners.get(p.index) === undefined) p.owner = 1; for (const i of c.galaxy.removed) S.setOwner(c, i, 1); return `The map is in the scenario: ${G.summary(c)}.`; };
  S.takeSettings = (c, settings) => {
    let left = false;
    for (const page of R.PAGES) for (const k of page.own) {
      const v = GWA.get(settings, k);
      if (v === undefined || k === "balance") continue;
      if (k === "pacing" && GWA.isObject(settings.balance)) continue;
      const merged = GWA.isObject(v) && GWA.isObject(GWA.get(c, k)) && k !== "pacing" ? { ...GWA.get(c, k), ...GWA.clone(v) } : GWA.clone(v);
      GWA.set(c, k, merged);
    }
    if (GWA.isObject(settings.balance)) left = true; else if (settings.pacing !== undefined) c.balance = null;
    return `The settings are in the scenario.${left ? " War Balance is worked out inside the game, so it was left out. Import and apply the settings file in the campaign to use it." : ""}`;
  };
  S.takeProfiles = (c, list) => {
    const own = c.war.dynamics.profiles || (c.war.dynamics.profiles = []);
    const add = list.filter((p) => !p.remove);
    for (const p of add) { const at = own.findIndex((x) => x.id === p.id); if (at >= 0) own[at] = GWA.clone(p); else own.push(GWA.clone(p)); }
    return `${GWA.plural(add.length, "behaviour profile")} added to the scenario.`;
  };

  S.profileList = (c) => { const own = GWA.get(c, "war.dynamics.profiles") || [], ids = new Set(own.map((p) => p.id)); return [...own.map((p) => [p.id, `${p.name || p.id} (this scenario)`]), ...D.strategies.profiles.filter((p) => !ids.has(p.id)).map((p) => [p.id, p.name])]; };
  S.world = (c) => {
    const live = G.all(c).filter((p) => !p.removed), on = new Map(live.map((p) => [p.i, p]));
    return { planets: live, exists: (i) => on.has(i), editable: (i) => i !== 0 && on.has(i), sectors: D.sectors, profiles: S.profileList(c), fallen: c.war.earthFallen === true };
  };

  // ---- enemies

  const LADDER = { Calm: [.5, .75, 1, 1, 1, 1, .5, 1], Normal: [3, 1.5, 1.25, 1, 1, 1, 2, 1.25], Offensive: [5, 3, 1.5, 1, 1, 1, 3, 1.5], Outbreak: [8, 8, 2, 1, 1, 1, 4, 2] };
  const BEHAVIOUR = [["frequency", "Invasion frequency"], ["conquestSpeed", "Conquest speed"], ["attack", "Attack strength"], ["defense", "Defense strength"], ["regeneration", "Regeneration"], ["resistance", "Resistance"], ["retaliationFrequency", "Counterattack frequency"], ["retaliationStrength", "Counterattack strength"]];
  const TIMERS = [["invasionTimer", "New invasion every"], ["warTimer", "New war with another enemy every"], ["retaliationTimer", "Counterattack after"]];
  const MODES = [["static", "Static"], ["random", "Random fluctuation"], ["gradual", "Gradual shifts"], ["phases", "Behavioural phases"], ["hybrid", "Hybrid"], ["profile", "Behavioural profile"]];
  const DYNAMICS = [["aggressionMin", "Lowest attack"], ["aggressionMax", "Highest attack"], ["defenseMin", "Lowest defense"], ["defenseMax", "Highest defense"], ["intervalMinHours", "Changes every, shortest", H], ["intervalMaxHours", "Changes every, longest", H], ["driftPerHour", "Drift per war hour"], ["phaseMinHours", "Phase lasts, shortest", H], ["phaseMaxHours", "Phase lasts, longest", H], ["transitionHours", "Transition", H], ["weightDefensive", "Defensive weight"], ["weightBalanced", "Balanced weight"], ["weightAggressive", "Aggressive weight"], ["weightAllOut", "All-out weight"], ["surgeChance", "Chance of a surge", "%"], ["surgeMinHours", "Surge lasts, shortest", H], ["surgeMaxHours", "Surge lasts, longest", H]];
  const GOALS = ["", "Capture a planet", "Hold / defend a planet", "Capture a sector", "Hold / defend a sector", "Capture selected planets", "Capture a galaxy percentage", "Eliminate a faction", "Capture and raze a city", "Capture and raze a POI"];
  const RULE = ["Starting planets with special forces", "Copy the source planet's forces", "Standard forces", "Random special forces", "Chance of each extra type"];
  const forces = (f) => D.types.filter((t) => t.faction === f).map((t) => [t.id, t.id >= 5700 ? `${t.name} (needs the Illuminate Cultists mod)` : t.name]);
  const words = (list, n) => list[n].split(":").map(Number), wide = (f) => (1 << (forces(f).length + 1)) - 1;
  const above = { min: 0, above: true };
  const factionLimit = (path) => D.limits["war.factions.0." + path];
  const timerProblem = (min, max) => min === 0 && max === 0 ? null : !(min >= 1 / 60 && max <= 10000) ? "must be 0.0167 to 10,000 hours, or 0 and 0 for none" : max < min ? "has its longest below its shortest" : null;

  // ---- problems

  S.problems = (c) => {
    const out = [], err = (id, msg, more) => out.push({ level: "error", id, msg, ...more }), warn = (id, msg, more) => out.push({ level: "warn", id, msg, ...more });
    out.push(...G.problems(c, (i) => S.owner(c, i)).map((p) => ({ ...p, id: "planets" })));
    const w = S.world(c), name = (i) => G.name(c, i);
    if (c.war.earthFallen ? S.owner(c, 0) === 1 : S.owner(c, 0) !== 1) err("planets", c.war.earthFallen ? "Super Earth has fallen, so an enemy must hold it" : "Super Earth must hold its own planet, or start as fallen", { planet: 0 });
    for (const p of c.planets) if (!(p.owner >= 1 && p.owner <= 4)) err("planets", `${name(p.index)}: choose who holds it`, { planet: p.index });
    for (const r of c.planetResistance || []) if (GWA.numberProblem(r.percent, { min: 0, max: 20 })) err("planets", `${name(r.planet)}: resistance must be 0% to 20% per war hour`, { planet: r.planet });
    for (const f of ENEMIES) {
      const x = S.faction(c, f), who = GWA.owners[f], e = (msg) => err("enemies", `${who}: ${msg}`, { faction: f }), n = S.holds(c, f);
      if (!x) { e("its settings are missing from the file"); continue; }
      if (x.active && !n && !(c.emergences && c.emergences[f - 2] && c.emergences[f - 2].due)) warn("enemies", `${who}: takes part in the war but holds no planet`, { faction: f });
      if (!x.active && n) warn("enemies", `${who}: holds ${GWA.plural(n, "planet")} but does not take part in the war, so it never attacks`, { faction: f });
      if (x.rules) {
        for (const [k, label] of BEHAVIOUR) { const bad = GWA.numberProblem(x.rules[k], ["frequency", "regeneration", "retaliationFrequency"].includes(k) ? { min: 0 } : above); if (bad) e(`${label.toLowerCase()} ${bad}`); }
        const chance = GWA.numberProblem(x.rules.counterChance === undefined ? 100 : x.rules.counterChance, { min: 0, max: 300, int: true }); if (chance) e(`counterattack chance ${chance}`);
        for (const [k, label] of TIMERS) { const bad = timerProblem(x.rules[k + "Min"] || 0, x.rules[k + "Max"] || 0); if (bad) e(`${label.toLowerCase()} ${bad}`); }
      }
      const dyn = x.dynamics || {};
      for (const [k, label] of DYNAMICS) { const v = dyn[k], bad = v === undefined ? null : GWA.numberProblem(v, factionLimit("dynamics." + k)); if (bad) e(`${label.toLowerCase()} ${bad}`); }
      for (const [a, b, what] of [["aggressionMin", "aggressionMax", "attack"], ["defenseMin", "defenseMax", "defense"], ["intervalMinHours", "intervalMaxHours", "time between changes"], ["phaseMinHours", "phaseMaxHours", "phase length"], ["surgeMinHours", "surgeMaxHours", "surge length"]]) if (dyn[b] < dyn[a]) e(`the highest ${what} is below the lowest`);
      const st = x.strategy || {};
      if (dyn.mode === "profile" && !st.profile) e("choose a behaviour profile");
      if (st.profile && !w.profiles.some(([id]) => id === st.profile)) warn("enemies", `${who}: the profile ${st.profile} is not in this scenario. The game needs a strategies.json that has it`, { faction: f });
      if (dyn.mode && dyn.mode !== "static" && !GWA.get(c, "war.dynamics.enabled")) warn("enemies", `${who}: its dynamic behaviour is off until you switch it on under Pacing and rules, Enemy behaviour`, { faction: f });
      for (const g of x.goals || []) for (const bad of goalProblems(c, w, f, g)) e(`goal ${g.id}, ${bad}`);
      const r = words(c.typeRules, f - 2);
      if (r.slice(0, 5).some((v) => !(Number.isInteger(v) && v >= 0 && v <= 100))) e("the chances of special forces must be whole numbers from 0% to 100%");
      if (r[1] + r[2] + r[3] !== 100) e(`where new offensives' forces come from must total 100% (now ${r[1] + r[2] + r[3]}%)`);
      if (x.active && !((r[5] === undefined ? 65535 : r[5]) & wide(f))) e("allow at least one kind of force");
      if (Array.isArray(c.typeMoves)) { const m = words(c.typeMoves, f - 2); if (!(m[1] >= 0 && m[1] <= 100 && m[2] >= 1 && m[3] >= m[2] && m[3] <= 720 && m[4] >= 1 && m[4] <= 20 && m[5] >= 0 && m[5] <= 100 && m[6] >= 0 && m[6] <= 8)) e("special forces on the move: check the hours (shortest first, up to 720) and the chances"); }
      const em = c.emergences && c.emergences[f - 2];
      if (em) { const v = em.rules.split(":"), unit = [1, 24, 168][+v[2]]; if (!(+v[0] >= 0 && +v[1] >= +v[0] && +v[1] * unit <= 1000000)) e("emergence: give a delay with the shortest first, up to 1,000,000 war hours"); if (!(Number.isInteger(+v[3]) && +v[3] >= 1 && +v[3] <= 512)) e("emergence: it can claim 1 to 512 planets"); }
    }
    const own = GWA.get(c, "war.dynamics.profiles") || [];
    if (own.length > 48) err("enemies", "A scenario holds at most 48 behaviour profiles of its own", { faction: "profiles" });
    own.forEach((p, i) => { if (own.findIndex((x) => x.id === p.id) !== i) err("enemies", `Two behaviour profiles use the id ${p.id}`, { faction: "profiles", profile: p.id }); out.push(...F.profileProblems(p).map((x) => ({ ...x, id: "enemies", faction: "profiles", profile: p.id }))); });
    goalsProblems(c, w, err, warn);
    for (const [level, n, msg] of O.scriptProblems(GWA.get(c, "scenario.majorOrders.scripted") || [], w)) out.push({ level, id: "orders", msg, script: n });
    worldProblems(c, err);
    const num = (path, label, limit, id = "rules", page = "extras") => { const v = GWA.get(c, path); if (v === undefined || v === null) return; const bad = GWA.numberProblem(v, limit); if (bad) err(id, `${label}: ${bad}`, { page }); };
    for (const [path, label, o] of EXTRA) if (o.limit) num(path, label, o.limit);
    out.push(...R.problems(c).map((p) => ({ ...p, page: p.id, id: p.id === "orders" ? "orders" : "rules" })));
    if (S.underWay(c)) warn("start", "This war is already under way. Changing who holds a planet that is being fought over can make the game refuse the file");
    return out;
  };

  function goalProblems(c, w, f, g) {
    const out = [];
    if (!(Number.isInteger(g.priority) && g.priority >= 1 && g.priority <= 1000000)) out.push("the priority must be 1 to 1,000,000");
    if (g.pursuit !== undefined && !(Number.isInteger(g.pursuit) && g.pursuit >= 0 && g.pursuit <= 300)) out.push("the pursuit must be 0% to 300%");
    if (!GOALS[g.kind]) out.push("choose what it wants");
    if ([1, 2, 3, 4, 8, 9].includes(g.kind) && (!w.exists(g.planet) || (G.base(g.planet) || {}).off)) out.push("choose a planet that takes part in the war");
    if (g.kind === 5 && !(g.planets || []).length) out.push("choose its planets");
    if ((g.planets || []).some((i) => !w.exists(i) || (G.base(i) || {}).off)) out.push("one of its planets is not in the war");
    if (g.kind === 6 && !(Number.isInteger(g.percent) && g.percent >= 1 && g.percent <= 100)) out.push("the share must be 1% to 100%");
    if (g.kind === 7 && (g.targetFaction === f || !(g.targetFaction >= 1 && g.targetFaction <= 4))) out.push("choose another faction to eliminate");
    if (g.kind === 8 && !(g.targetId >= 0 && g.targetId <= 7)) out.push("choose the city");
    if (g.kind === 9 && !c.pois.some((p) => p.id === g.targetId && p.planet === g.planet)) out.push("choose a point of interest on that planet");
    return out;
  }

  // ---- victory and defeat

  const OBJECTIVES = [["capture", "Hold a planet once"], ["hold", "Hold a planet for a time"], ["sector", "Hold a whole sector"], ["liberate", "Liberate a number of planets"], ["defend", "Win a number of defenses"], ["eliminate", "Eliminate an enemy"]];
  function goalsProblems(c, w, err, warn) {
    const g = c.scenario.goals, e = (m) => err("goals", m);
    if (GWA.numberProblem(g.winSharePermille, { min: 0, max: 1000, int: true }) || GWA.numberProblem(g.loseSharePermille, { min: 0, max: 1000, int: true })) e("Shares of the galaxy must be 0% to 100%");
    if (GWA.numberProblem(g.loseEarthHours, { min: 0, max: 10000, int: true })) e("Defeat after Super Earth has been fallen: use 0 to 10,000 whole war hours");
    if ((g.objectives || []).length > 8) e("At most 8 objectives fit in a scenario");
    (g.objectives || []).forEach((x, n) => {
      const who = `Objective ${n + 1}`;
      if (["capture", "hold"].includes(x.kind) && !w.exists(x.target)) e(`${who}: choose a planet on the map`);
      if (x.kind === "hold" && GWA.numberProblem(x.hours, { min: 1, max: 500, int: true })) e(`${who}: hold it for 1 to 500 war hours`);
      if (x.kind === "sector" && !w.planets.some((p) => p.sector === x.sector)) e(`${who}: choose a sector that has planets`);
      if (["liberate", "defend"].includes(x.kind) && GWA.numberProblem(x.count, { min: 1, max: 1000, int: true })) e(`${who}: use a number from 1 to 1,000`);
      if (x.kind === "eliminate" && !ENEMIES.includes(x.target)) e(`${who}: choose an enemy`);
    });
    const by = new Map();
    for (const p of w.planets) by.set(p.sector, [...(by.get(p.sector) || []), p.i]);
    const start = { holds: (f) => S.holds(c, f), total: w.planets.length, owner: (i) => S.owner(c, i), sectorOf: (i) => by.get((G.planet(c, i) || {}).sector) || [], sectors: [...by.values()], fallen: c.war.earthFallen === true };
    const ends = (why) => { if (!S.underWay(c)) warn("goals", `The war would end in its first hour. At the start, ${why} is already met`); };
    if (g.enabled) for (const [on, text, why] of [[g.winAll, "all", "victory by driving out every enemy"], [g.winEliminate, `elim:${g.winEliminate}`, "victory by eliminating an enemy"], [g.winSharePermille, `share:${g.winSharePermille}`, "victory by share of the galaxy"], [g.loseSharePermille, `under:${g.loseSharePermille}`, "defeat by share of the galaxy"]]) if (on && C.metAtStart(text, start)) ends(why);
    if (g.winObjectives > (g.objectives || []).length) e(`Victory needs ${g.winObjectives} objectives, but the list has ${(g.objectives || []).length}`);
    for (const [k, what] of [["win", "victory"], ["lose", "defeat"], ["draw", "draw"]]) if (g[k]) { const bad = C.problem(g[k].text, w.exists); if (bad) e(`The ${what} condition will not do: ${bad}`); else if (g.enabled && C.metAtStart(g[k].text, start)) ends(`the ${what} condition`); }
    if ((usesDeadline(g)) && !g.deadlineUtc) e("A condition uses the real-world deadline. Set its date");
    if (g.enabled && !g.winAll && !g.winEliminate && !g.winSharePermille && !g.winObjectives && !g.loseEarthHours && !g.loseSharePermille && !g.win && !g.lose && !g.draw && !g.deadlineUtc) warn("goals", "Victory and defeat are on, but nothing ends the war");
    if (!g.enabled && (g.win || g.lose || g.draw || (g.objectives || []).length)) warn("goals", "Victory and defeat are off, so the conditions here are not used");
  }
  const usesDeadline = (g) => ["win", "lose", "draw"].some((k) => g[k] && /\bdeadline\b/.test(g[k].text));

  // ---- special worlds and zones

  const CONQUEST = { hivecaves: ["Hive Caves", 2], hive: ["Hive World", 2], supercolony: ["Supercolony", 2], megafactory: ["Megafactory regions", 3], magma: ["Magma world", 3], void: ["Void Forest", 4], voidsky: ["Void Sky", 4], singularity: ["Singularity", 4] };
  const RULE0 = { enabled: false, chance: 25 }, FACTORY0 = { min: 1, max: 2, intervalMinHours: 12, intervalMaxHours: 24 }, CHAIN0 = { enabled: false, bonus: 20, chance: 10, intervalMinHours: 24, intervalMaxHours: 48, maxPerRoll: 2, cap: 12 };
  const pct = { min: 0, max: 100, int: true }, month = { min: 1, max: 720, int: true };
  const CHAIN = [["bonus", "Extra chance beside a source", pct, "%"], ["chance", "Chance for each neighbour", pct, "%"], ["intervalMinHours", "Spreads every, shortest", month, H], ["intervalMaxHours", "Spreads every, longest", month, H], ["maxPerRoll", "Most planets each time", { min: 1, max: 20, int: true }], ["cap", "Most planets at once (0: no limit)", { min: 0, max: 500, int: true }]];
  const ZONE = [["seedChance", "Seed chance", pct, "%"], ["seedMinHours", "Seed roll every, shortest", month, H], ["seedMaxHours", "Seed roll every, longest", month, H], ["spreadChance", "Spread chance", pct, "%"], ["spreadMinHours", "Spread roll every, shortest", month, H], ["spreadMaxHours", "Spread roll every, longest", month, H], ["maxPlanets", "Most planets a zone", { min: 1, max: 100, int: true }], ["maxRadius", "Largest radius (supply links)", { min: 0, max: 10, int: true }], ["maxZones", "Most zones at once", { min: 1, max: 8, int: true }]];
  const ZONECOST = [["researchSp", "Campaign: Science Points", { min: 0, max: 1000000, int: true }], ["upgradeFc", "Upgrade: Forge Credits per player", { min: 0, max: 1000000, int: true }], ["gatewayRequisition", "Campaign: Requisition", { min: 0, max: 10000000, int: true }], ["penaltyHp", "Penalty: health", { min: 10, max: 100, int: true }, "%"], ["penaltyDrain", "Penalty: drain per tier", { min: 0, max: 20, int: true }, "% a minute"]];
  const ORDERS = [[0, "Skip this order"], [1, "Collect samples"], [2, "Kill enemies"], [3, "Win missions"], [4, "Destroy factories"]], TIERS = [[0, "Any"], [1, "Common"], [2, "Rare"], [3, "Super"]];
  const long = { min: 1, max: 2000, int: true }, wait = { min: 0, max: 720, int: true };
  const CAMPAIGN = [["squadPercent", "More per extra squad", { min: 0, max: 500, int: true }, "%"], ["approachHours", "Time to take an approach world", long, H], ["holdHours", "Time to hold the border world", wait, H], ["cooldownHours", "Cooldown after a failure", wait, H]];
  const GROW = [["growHours", "Limits rise every", wait, H], ["growPlanets", "More planets", { min: 0, max: 20, int: true }], ["growRadius", "More radius (supply links)", { min: 0, max: 5, int: true }], ["growMax", "Up to", { min: 1, max: 100, int: true }, "planets"]];
  const CAVES0 = { enabled: false, chance: 15, intervalMinHours: 48, intervalMaxHours: 96 }, CAVES = [["chance", "Chance", pct, "%"], ["intervalMinHours", "Tries every, shortest", month, H], ["intervalMaxHours", "Tries every, longest", month, H]];
  const caveGrowth = (c) => ({ ...CAVES0, ...(GWA.get(c, "scenario.conquestEnvironments.caveGrowth") || {}) });
  const STORMS0 = { enabled: false, chance: 25, intervalMinHours: 48, intervalMaxHours: 96, cap: 2 }, STORMS = [...CAVES, ["cap", "Most storms at once", { min: 1, max: 50, int: true }]];
  const storms = (c) => ({ ...STORMS0, ...(GWA.get(c, "scenario.conquestEnvironments.storms") || {}) });
  const conquest = (c, k) => { const r = GWA.get(c, "scenario.conquestEnvironments." + k) || {}; return { ...RULE0, ...(k === "megafactory" ? FACTORY0 : {}), ...r, chain: { ...CHAIN0, ...(r.chain || {}) } }; };
  const zoneRule = (c, k) => ({ ...D.zoneRules, ...((c.zones.rules || {})[k] || {}) }), zoneCampaign = (c, k) => ({ ...D.zoneCampaignRules[k], ...((c.zones.campaignRules || {})[k] || {}) });
  function worldProblems(c, err) {
    const check = (who, o, list, tab) => { for (const [k, label, limit] of list) { const bad = GWA.numberProblem(o[k], limit); if (bad) err("worlds", `${who}, ${label.toLowerCase()}: ${bad}`, { tab }); } };
    const order = (who, o, a, b, what, tab) => { if (o[b] < o[a]) err("worlds", `${who}: the longest or highest ${what} is below the shortest or lowest`, { tab }); };
    for (const [k, [label]] of Object.entries(CONQUEST)) {
      const r = conquest(c, k);
      check(label, r, [["chance", "Chance", pct], ...(k === "megafactory" ? [["min", "Fewest factories", { min: 1, max: 7, int: true }], ["max", "Most factories", { min: 1, max: 7, int: true }], ["intervalMinHours", "Shortest build time", month], ["intervalMaxHours", "Longest build time", month]] : [])], "conquest");
      if (k === "megafactory") { order(label, r, "min", "max", "number of factories", "conquest"); order(label, r, "intervalMinHours", "intervalMaxHours", "build time", "conquest"); }
      check(`${label}, spreading`, r.chain, CHAIN, "conquest"); order(`${label}, spreading`, r.chain, "intervalMinHours", "intervalMaxHours", "time", "conquest");
    }
    check("Hive Caves growing", caveGrowth(c), CAVES, "conquest"); order("Hive Caves growing", caveGrowth(c), "intervalMinHours", "intervalMaxHours", "time", "conquest");
    check("Exostorms appearing", storms(c), STORMS, "conquest"); order("Exostorms appearing", storms(c), "intervalMinHours", "intervalMaxHours", "time", "conquest");
    for (const [k, label] of G.ZONES) {
      const r = zoneRule(c, k), z = zoneCampaign(c, k);
      check(label, r, [...ZONE, ...ZONECOST], k); order(label, r, "seedMinHours", "seedMaxHours", "seed time", k); order(label, r, "spreadMinHours", "spreadMaxHours", "spread time", k);
      if (k === "void" && r.maxZones !== 1) err("worlds", "The Void: the game shows one Void at a time", { tab: k });
      check(label, z, [...CAMPAIGN, ...GROW, ["autoDelay", "Delay", wait]], k);
      for (const [n, what] of [["first", "first order"], ["second", "second order"]]) { check(`${label}, ${what}`, z, [[n + "Goal", "Goal", { min: 1, max: z[n] === 4 ? 20 : 1000000, int: true }], [n + "Hours", "Time limit", long]], k); }
    }
  }

  // ---- extras: [path, label, { limit, unit, help, options, scale }], a check box without either

  const EXTRA = [
    ["colonization.enabled", "Strategy Mode", { group: "Strategy Mode", help: "Requisition, Science Points, purchases and building." }], ["colonization.budget", "Starting Requisition", { group: "Strategy Mode", limit: { min: 0, max: 1000000000, int: true } }], ["colonization.earnPercent", "Requisition earned", { group: "Strategy Mode", unit: "%", limit: D.limits["colonization.earnPercent"] }], ["colonization.costPercent", "Prices", { group: "Strategy Mode", unit: "%", limit: D.limits["colonization.costPercent"] }], ["colonization.cityIncome", "Income from a city", { group: "Strategy Mode", unit: "Requisition a day", limit: D.limits["colonization.cityIncome"] }], ["colonization.megacityIncome", "Income from a megacity", { group: "Strategy Mode", unit: "Requisition a day", limit: D.limits["colonization.megacityIncome"] }],
    ["valor.enabled", "Command Influence", { group: "Command Influence", help: "Medals petition and countermand Major Orders." }], ["valor.earnPercent", "Medals credited", { group: "Command Influence", unit: "%", limit: { min: 0, max: 500, int: true } }], ["valor.petitionPrice", "Petition price", { group: "Command Influence", unit: "medals", limit: { min: 0, max: 250, int: true } }], ["valor.voteCap", "Vote cap", { group: "Command Influence", unit: "medals", limit: { min: 1, max: 1000, int: true } }], ["valor.countermandPrice", "Countermand price", { group: "Command Influence", unit: "medals", limit: { min: 0, max: 1000, int: true } }], ["valor.windowHours", "Petition window", { group: "Command Influence", unit: H, limit: { min: 1, max: 48, int: true } }], ["valor.cooldownHours", "Countermand cooldown", { group: "Command Influence", unit: H, limit: { min: 0, max: 720, int: true } }],
    ["fleet.enabled", "Battle Fleet", { group: "Battle Fleet", help: "Warships bought with Forge Credits." }], ["fleet.mode", "Wallets on a war server", { group: "Battle Fleet", options: [["personal", "Each player has their own"], ["shared", "Shared"], ["off", "Off"]] }], ["fleet.earnPercent", "Forge Credits earned", { group: "Battle Fleet", unit: "%", limit: { min: 0, max: 500, int: true } }], ["fleet.commission", "Commission price", { group: "Battle Fleet", unit: "Forge Credits", limit: { min: 0, max: 1000000, int: true } }], ["fleet.modulePrice", "Module price", { group: "Battle Fleet", unit: "Forge Credits", limit: { min: 0, max: 1000000, int: true } }], ["fleet.hoursPerJump", "Travel for each jump", { group: "Battle Fleet", unit: H, limit: { min: 0, max: 72 } }], ["fleet.repairRequisition", "Repair price", { group: "Battle Fleet", unit: "Requisition", limit: { min: 0, max: 1000000, int: true } }],
    ["identities.mode", "Helldiver Identities", { group: "Players", options: [[0, "Off"], [1, "On"], [2, "Each player chooses (war servers)"]], help: "Each life is a soldier with a name, a rank and a history." }], ["names.enabled", "Use this scenario's own place names", { group: "Players" }], ["diplomacy.enabled", "Diplomacy", { group: "Players", help: "Its rules are on the Diplomacy page." }],
  ];
  S.EXTRA = EXTRA;

  // ---- the page

  GWA.tools.scenario = {
    file: "my-scenario", blank: S.blank, tidy: S.tidy, problems: S.problems,
    done: "Put it in userdata\\architect\\imports and import it in F6 > Campaign.",
    open(file) {
      if (!GWA.isObject(file)) throw new Error("This is not a campaign file.");
      if (file.kind === "map" && GWA.isObject(file.map)) return { change: (c) => S.takeMap(c, file.map) };
      if (file.kind === "gameplaySettings" && GWA.isObject(file.settings)) return { change: (c) => S.takeSettings(c, file.settings) };
      if (!file.war && Array.isArray(file.profiles)) return { change: (c) => S.takeProfiles(c, file.profiles) };
      if (!Array.isArray(file.planets) || !GWA.isObject(file.war)) throw new Error("This is not a campaign file.");
      if (file.schemaVersion < D.schemaVersion) throw new Error("This campaign was saved by an older version. Import it in the game, export it again and open that file.");
      if (file.schemaVersion > D.schemaVersion) throw new Error("This campaign was saved by a newer version than this page knows. Reload the page, or use the campaign's own version.");
      const doc = GWA.clone(file), base = parsed(D.clean);
      for (const [k, v] of Object.entries(base)) if (doc[k] === undefined) doc[k] = GWA.clone(v);
      for (const at of ["scenario", "war", "colonization", "valor", "fleet", "identities", "zones"]) for (const [k, v] of Object.entries(base[at])) if (doc[at] && doc[at][k] === undefined) doc[at][k] = GWA.clone(v);
      return { doc: G.ensure(doc), note: S.underWay(doc) ? "This war is under way. The Start step can set it back to its beginning." : null };
    },
    build: (doc) => { const c = GWA.clone(doc); if (c.identities) c.identities.enabled = c.identities.mode === 1; return c; },
    go(p, app) {
      const v = app.view;
      v.step = p.id;
      if (p.id === "planets" && app.mapEditor) { if (p.planet !== null && p.planet !== undefined && G.planet(app.doc, p.planet)) app.mapEditor.look(p.planet); else app.mapEditor.side = "galaxy"; }
      if (p.faction) v.faction = p.faction;
      if (p.profile) v.profile = p.profile;
      if (p.script !== undefined) { v.orderTab = "scripted"; v.script = p.script; } else if (p.id === "orders") v.orderTab = "settings";
      if (p.tab) v.world = p.tab;
      if (p.page && p.id === "rules") v.page = p.page;
    },
    render(c, app) {
      const { h } = GWA.ui, v = app.view;
      if (!S.STEPS.some(([id]) => id === v.step)) v.step = "start";
      const at = S.STEPS.findIndex(([id]) => id === v.step), errors = (id) => app.found.filter((p) => p.id === id && p.level === "error").length;
      const go = (id) => () => { app.show((w) => { w.step = id; }); app.body.scrollIntoView({ block: "start" }); };
      return [h("nav.steps-nav", { "aria-label": "Steps" }, S.STEPS.map(([id, label]) => h("button", { type: "button", "aria-pressed": String(id === v.step), "data-k": "step:" + id, onclick: go(id) }, label, errors(id) ? h("span.badge", {}, String(errors(id))) : null))),
        STEP[v.step](app, c), h("div.row", {}, at > 0 ? app.button("Back", go(S.STEPS[at - 1][0])) : null, at < S.STEPS.length - 1 ? app.button(`Next, ${S.STEPS[at + 1][1]}`, go(S.STEPS[at + 1][0]), { cls: ".primary" }) : null)];
    },
  };

  // A number of an object, written through put(key, value).
  const numbers = (app, list, from, put) => list.map(([k, label, limit, unit, help]) => app.number({ label, value: from[k], limit, unit, help: help || null, set: (x) => put(k, x) }));

  const STEP = {
    start(app, c) {
      const { h, group } = GWA.ui, changed = () => app.history.past.length || app.opened || app.restored;
      const begin = (make, what) => () => { if (changed() && !root.confirm("Start over? The scenario on this page is lost unless you downloaded it.")) return; const doc = make(); app.replace(doc, null, true); app.say(`Started from ${what}.`); };
      const take = (tool, act, ready) => { const d = GWA.draft(tool); return d && (!ready || ready(d.doc)) ? act(d) : null; };
      const from = [
        take("map", (d) => h("div.item", {}, h("div.item-head", {}, h("strong", {}, `Map ${d.name || ""}`), app.button("Use this map", () => { let said; app.edit((doc) => { said = S.takeMap(doc, d.doc); }); app.say(said); })), h("p.help", {}, G.summary(G.ensure(d.doc))))),
        take("profile", (d) => h("div.item", {}, h("div.item-head", {}, h("strong", {}, "Behaviour profiles"), app.button("Add these profiles", () => { let said; app.edit((doc) => { said = S.takeProfiles(doc, d.doc.profiles); }); app.say(said); })), h("p.help", {}, d.doc.profiles.filter((p) => !p.remove).map((p) => p.name || p.id).join(", "))), (doc) => (doc.profiles || []).some((p) => !p.remove)),
        take("settings", (d) => h("div.item", {}, h("div.item-head", {}, h("strong", {}, `Settings ${d.name || ""}`), app.button("Use these settings", () => { let said; app.edit((doc) => { said = S.takeSettings(doc, d.doc); }); app.say(said); })), h("p.help", {}, R.PAGES.filter((p) => R.has(d.doc, p)).map((p) => p.title).join(", "))), (doc) => Object.keys(doc).length > 0),
      ].filter(Boolean);
      return [group("Start from", h("div.row", {}, app.button("Peaceful galaxy", begin(S.blank, "a galaxy that Super Earth holds")), app.button("Original war", begin(S.original, "the original Galactic War"))), h("p.help", {}, "In a peaceful galaxy Super Earth holds every planet. The original war gives each enemy its starting worlds."),
        h("h4", {}, "Examples"), h("div.fields", {}, D.examples.map((e) => h("div.item", {}, h("div.item-head", {}, h("strong", {}, S.title(e.id)), app.button("Use", begin(() => S.example(e.id), S.title(e.id)))), h("p.help", {}, S.EXAMPLES[e.id] || ""))))),
      group("From the other creators", from.length ? from : h("p", {}, "Work you have in the Map, Behaviour Profile or Gameplay Settings Creator in this browser shows up here."), h("p.help", {}, "You can also open one of their files with Open file. It is added to this scenario.")),
      S.underWay(c) ? group("This war is under way", h("p", {}, `It has run for ${Math.floor(Number(c.war.simMicroseconds) / HOUR)} war hours. You can keep it that way, or set the same map, owners, settings, goals and scripted orders back to the first hour.`), app.button("Set back to the beginning", () => { app.edit((doc) => { const next = S.fromBeginning(doc); for (const k of Object.keys(doc)) delete doc[k]; Object.assign(doc, next); }); app.say("The war is back at its first hour."); })) : null,
      group("Seed", h("div.fields", {}, app.number({ label: "Seed", value: c.seed, limit: { min: 0, max: 4294967295, int: true }, help: "The war rolls its chances from this number. The same scenario and seed start the same way.", set: (x) => { c.seed = x; } })))];
    },

    planets(app, c) {
      const { h, group } = GWA.ui;
      if (!app.mapEditor) app.mapEditor = new GWA.MapEditor(app, {
        map: () => app.doc,
        resized: (i, was, now) => { const r = S.planet(app.doc, i); if (r && was > 0) r.health = Math.round(Number(r.health) / was * now); },
        removed: (i) => S.setOwner(app.doc, i, 1),
        war: { owner: (i) => S.owner(app.doc, i), setOwner: (i, o) => S.setOwner(app.doc, i, o), planet: (i, p) => planetWar(app, app.doc, i, p) },
      });
      const editor = app.mapEditor;
      return editor.render([{ id: "owners", label: "Owners", render: () => {
        const live = G.all(c).filter((p) => !p.removed), count = (o) => S.holds(c, o), v = app.view;
        const fill = (owner) => () => app.edit(() => { for (const p of live) if (p.i !== 0) S.setOwner(c, p.i, owner(p)); });
        const start = () => { const o = new Map(parsed(D.original).planets.map((p) => [p.index, p.owner])); return (p) => o.get(p.i) || 1; };
        const sectors = [...new Set(live.map((p) => p.sector))].sort();
        return [group("Who holds the galaxy", h("table", {}, h("tbody", {}, [1, 2, 3, 4].map((o) => h("tr", {}, h("td", {}, h("span.f" + o, {}, GWA.owners[o])), h("td", {}, GWA.plural(count(o), "planet")))))), h("div.row", {}, app.button("Everything to Super Earth", fill(() => 1)), app.button("As in the original war", () => fill(start())()))),
          group("Give a whole sector", h("div.fields", {}, app.select({ label: "Sector", value: v.sector || "", quiet: true, options: sectors.map((s) => [s, G.sectorName(c, s)]), set: (s) => { v.sector = s; } }), app.select({ label: "To", value: v.sectorOwner || 2, quiet: true, options: [1, 2, 3, 4].map((o) => [o, GWA.owners[o]]), set: (o) => { v.sectorOwner = o; } })), app.button("Give the sector", () => app.edit(() => { for (const p of live) if (p.sector === v.sector && p.i !== 0) S.setOwner(c, p.i, v.sectorOwner || 2); }), { disabled: !v.sector })),
          group("Super Earth", h("div.fields", {}, app.check({ label: "Super Earth has fallen", value: c.war.earthFallen === true, set: (x) => S.setFallen(c, x) }), c.war.earthFallen ? app.select({ label: "Held by", value: S.owner(c, 0), options: ENEMIES.map((o) => [o, GWA.owners[o]]), set: (o) => S.setOwner(c, 0, o) }) : null))];
      } }]);
    },

    enemies(app, c) {
      const { h, group } = GWA.ui, v = app.view;
      if (![2, 3, 4, "profiles"].includes(v.faction)) v.faction = 2;
      const f = v.faction, own = GWA.get(c, "war.dynamics.profiles") || [];
      const tabs = app.tabs([...ENEMIES.map((x) => [x, GWA.owners[x]]), ["profiles", "Behaviour profiles", own.length || null]], f, (id) => { v.faction = id; });
      if (f === "profiles") return [tabs, profiles(app, c, own)];
      const x = S.faction(c, f), dyn = x.dynamics || (x.dynamics = {}), st = x.strategy || { doctrine: "none", profile: null };
      const rules = x.rules || GWA.clone(S.faction(parsed(D.clean), f).rules), rule = (k, val) => { x.rules = { ...rules, launch: true, [k]: val }; };
      const now = Object.keys(LADDER).find((n) => LADDER[n].every((val, i) => rules[BEHAVIOUR[i][0]] === val));
      const setMode = (m) => { x.dynamics.mode = m; if (m !== "static") { R.ensure(c, "war.dynamics"); c.war.dynamics.enabled = true; } };
      const names = S.profileList(c), mode = dyn.mode || "static", chosen = [...own, ...D.strategies.profiles].find((p) => p.id === st.profile);
      const shown = DYNAMICS.filter(([k]) => mode === "static" || mode === "profile" ? false : /^surge/.test(k) ? true : /^(phase|transition|weight)/.test(k) ? ["phases", "hybrid"].includes(mode) : k === "driftPerHour" ? ["gradual", "hybrid"].includes(mode) : true);
      return [tabs,
        group("In the war", h("div.fields", {}, app.check({ label: "Takes part in the war", value: x.active, help: "Off, it keeps its planets and never attacks.", set: (a) => { x.active = a; } }), app.select({ label: "Behaviour", value: now || null, none: "Your own values", options: Object.keys(LADDER).map((n) => [n, n]), set: (n) => { x.rules = { ...rules, launch: true, ...Object.fromEntries(BEHAVIOUR.map(([k], i) => [k, LADDER[n][i]])) }; } }))),
        h("section.group", {}, app.fold("Behaviour in numbers", () => [h("p.help", {}, "1 is the normal strength. 0 turns off invasions, regeneration or counterattacks."), h("div.fields", {}, numbers(app, BEHAVIOUR.map(([k, l]) => [k, l, ["frequency", "regeneration", "retaliationFrequency"].includes(k) ? { min: 0 } : above, "\u00d7"]), rules, rule), numbers(app, [["invasions", "Invasions at once (0: no limit)", { min: 0, max: 1000, int: true }], ["enemyWars", "Wars with other enemies at once (0: no limit)", { min: 0, max: 1000, int: true }]], rules, rule), app.number({ label: "Counterattack chance", value: rules.counterChance === undefined ? 100 : rules.counterChance, unit: "%", limit: { min: 0, max: 300, int: true }, help: "Scales the chance that this enemy answers a lost world or a repelled attack. Its doctrine and goals set that chance.", set: (a) => rule("counterChance", a) }), app.check({ label: "Joins fights between others", value: rules.joinWars !== false, set: (a) => rule("joinWars", a) })),
          h("h4", {}, "Fixed timers"), h("p.help", {}, "Used in place of the frequencies. 0 and 0 leaves a timer off."), h("div.fields", {}, TIMERS.map(([k, l]) => [app.number({ label: `${l}, shortest`, value: rules[k + "Min"] || 0, unit: H, limit: { min: 0, max: 10000 }, set: (a) => rule(k + "Min", a) }), app.number({ label: `${l}, longest`, value: rules[k + "Max"] || 0, unit: H, limit: { min: 0, max: 10000 }, set: (a) => rule(k + "Max", a) })]))], { key: "behaviour" })),
        group("Dynamic behaviour", h("div.fields", {}, app.select({ label: "Mode", value: mode, options: MODES, set: setMode }),
          mode === "profile" ? app.select({ label: "Profile", value: st.profile, options: names, help: chosen ? chosen.description : null, set: (id) => { x.strategy = { ...st, profile: id }; } }) : app.select({ label: "Doctrine", value: st.doctrine || "none", options: F.doctrines, help: F.about[st.doctrine || "none"], set: (d) => { x.strategy = { ...st, doctrine: d }; } })),
          shown.length ? h("div.fields", {}, shown.map(([k, l, unit]) => app.number({ label: l, value: dyn[k], unit: unit || null, scale: unit === "%" ? 100 : undefined, limit: factionLimit("dynamics." + k), set: (a) => { x.dynamics[k] = a; } }))) : null),
        goals(app, c, f, x), rosters(app, c, f), emergence(app, c, f)];
    },

    goals(app, c) {
      const { h, group } = GWA.ui, g = c.scenario.goals, w = S.world(c), list = g.objectives || (g.objectives = []);
      const put = (k) => (x) => { g[k] = x; g.enabled = true; };
      const sectors = [...new Set(w.planets.map((p) => p.sector))].sort();
      const condition = (k, title, help) => group(title, h("p.help", {}, help), C.editor(app, { text: g[k] ? g[k].text : null, planets: w.planets, set: (t) => { g[k] = t ? (g[k] && g[k].text === t ? g[k] : { text: t }) : null; if (t) g.enabled = true; } }), g[k] && !C.problem(g[k].text, w.exists) ? h("p", {}, `${title} when ${C.describe(g[k].text, (i) => G.name(c, i), (i) => `the ${G.sectorName(c, (G.planet(c, i) || {}).sector)} sector`)}.`) : null);
      const deadline = g.deadlineUtc ? new Date(g.deadlineUtc) : null, local = deadline && !isNaN(deadline) ? new Date(deadline - deadline.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
      const date = h("input", { type: "datetime-local", "data-k": app.key("deadline"), onchange: () => { const t = date.value ? new Date(date.value) : null; app.edit(() => { g.deadlineUtc = t && !isNaN(t) ? t.toISOString().replace("Z", "0000Z") : null; if (t) g.enabled = true; }); } });
      date.value = local;
      return [group("Victory and defeat", h("div.fields", {}, app.check({ label: "The war can be won and lost", value: g.enabled, help: "Off, the war goes on for as long as you play.", set: (x) => { g.enabled = x; } }))),
        group("Win when any of these is met", h("div.fields", {}, app.check({ label: "Every enemy is driven out", value: g.winAll, set: put("winAll") }), app.select({ label: "An enemy is eliminated", value: g.winEliminate, options: [[0, "Not used"], ...ENEMIES.map((o) => [o, GWA.owners[o]])], set: put("winEliminate") }), app.number({ label: "Super Earth holds", value: g.winSharePermille, scale: .1, unit: "% of the galaxy", limit: { min: 0, max: 1000, int: true }, help: "0 is not used.", set: put("winSharePermille") }), app.select({ label: "Objectives complete", value: g.winObjectives, options: [[0, "Not used"], [-1, "All of them"], ...list.map((_, i) => [i + 1, `At least ${i + 1}`])], set: put("winObjectives") }))),
        group("Lose when any of these is met", h("div.fields", {}, app.number({ label: "Super Earth has been fallen for", value: g.loseEarthHours, unit: H, limit: { min: 0, max: 10000, int: true }, help: "0 is not used.", set: put("loseEarthHours") }), app.number({ label: "Super Earth holds less than", value: g.loseSharePermille, scale: .1, unit: "% of the galaxy", limit: { min: 0, max: 1000, int: true }, help: "0 is not used.", set: put("loseSharePermille") }))),
        group("Objectives", h("p.help", {}, "They show in the campaign and count for the objective conditions."), list.map((x, i) => {
          const parts = { capture: () => app.planet({ label: "Planet", value: x.target, list: w.planets, set: (p) => { x.target = p; } }), hold: () => [app.planet({ label: "Planet", value: x.target, list: w.planets, set: (p) => { x.target = p; } }), app.number({ label: "For", value: x.hours, unit: H, limit: { min: 1, max: 500, int: true }, set: (n) => { x.hours = n; } })], sector: () => app.select({ label: "Sector", value: x.sector, options: sectors.map((s) => [s, G.sectorName(c, s)]), set: (s) => { x.sector = s; } }),
            liberate: () => app.number({ label: "Planets", value: x.count, limit: { min: 1, max: 1000, int: true }, set: (n) => { x.count = n; } }), defend: () => app.number({ label: "Defenses", value: x.count, limit: { min: 1, max: 1000, int: true }, set: (n) => { x.count = n; } }), eliminate: () => app.select({ label: "Enemy", value: x.target, options: ENEMIES.map((o) => [o, GWA.owners[o]]), set: (o) => { x.target = o; } }) }[x.kind];
          return h("div.tree-row", {}, app.select({ label: `Objective ${i + 1}`, value: x.kind, options: OBJECTIVES, set: (k) => { list[i] = S.objective(k, w, sectors); } }), parts ? parts() : null, app.button("Remove", () => app.edit(() => { list.splice(i, 1); if (g.winObjectives > list.length) g.winObjectives = list.length; }), { cls: ".danger" }));
        }), list.length < 8 ? h("div.row", {}, app.button("Add an objective", () => app.edit(() => { list.push(S.objective("liberate", w, sectors)); g.enabled = true; }))) : null),
        condition("win", "Victory", "Added to the list above. Combine any conditions here."), condition("lose", "Defeat", "Added to the list above."), condition("draw", "Draw", "The war ends with neither side winning."),
        group("Real-world deadline", h("div.fields", {}, h("div.field", {}, h("label", {}, "Ends at (your time)"), h("div.control", {}, date), h("p.help", {}, "When it passes, the share of the galaxy decides the war, unless your own conditions use the deadline.")), app.number({ label: "Super Earth wins with at least", value: g.deadlineSharePermille, scale: .1, unit: "% of the galaxy", limit: { min: 0, max: 1000, int: true }, set: (x) => { g.deadlineSharePermille = x; } })), g.deadlineUtc ? app.button("Remove the deadline", () => app.edit(() => { g.deadlineUtc = null; })) : null)];
    },

    orders(app, c) {
      const v = app.view, mo = c.scenario.majorOrders, list = mo.scripted || [];
      if (!["settings", "scripted"].includes(v.orderTab)) v.orderTab = "scripted";
      return [app.tabs([["scripted", "Scripted orders", list.length || null], ["settings", "Orders the game writes"]], v.orderTab, (t) => { v.orderTab = t; }),
        v.orderTab === "settings" ? R.render(app, c, R.page("orders")) : O.scriptEditor(app, list, S.world(c), () => { mo.scripted = list; })];
    },

    worlds(app, c) {
      const { h, group } = GWA.ui, v = app.view, tabs = [["conquest", "Conquest"], ...G.ZONES.map(([id, label]) => [id, label])];
      if (!tabs.some(([id]) => id === v.world)) v.world = "conquest";
      const head = app.tabs(tabs, v.world, (id) => { v.world = id; });
      if (v.world === "conquest") {
        const put = (k, part) => (x) => { const all = c.scenario.conquestEnvironments, { chain, ...r } = conquest(c, k), had = (all[k] || {}).chain; all[k] = { ...r, ...(had ? { chain: had } : {}), [part]: x }; };
        return [head, group("What a conquest leaves behind", h("p", {}, "When an enemy captures a planet it may reshape it. The planet returns to normal when it changes hands."), h("p.help", {}, "To place a special world at the start, or a point of interest, select the planet under Planets and forces.")),
          Object.entries(CONQUEST).map(([k, [label, f]]) => { const r = conquest(c, k); return group(`${label} (${GWA.owners[f]})`, h("div.fields", {}, app.check({ label: "Can appear", value: r.enabled, set: put(k, "enabled") }), app.number({ label: "Chance on a capture", value: r.chance, unit: "%", limit: pct, set: put(k, "chance") }), k === "megafactory" ? numbers(app, [["min", "Fewest factories", { min: 1, max: 7, int: true }], ["max", "Most factories", { min: 1, max: 7, int: true }], ["intervalMinHours", "Builds more every, shortest", month, H], ["intervalMaxHours", "Builds more every, longest", month, H]], r, (part, x) => put(k, part)(x)) : null),
            app.fold("Spreading to neighbours", () => h("div.fields", {}, app.check({ label: "Spreads through its territory", value: r.chain.enabled, set: (x) => put(k, "chain")({ ...r.chain, enabled: x }) }), numbers(app, CHAIN, r.chain, (part, x) => put(k, "chain")({ ...r.chain, [part]: x }))), { key: "chain" + k }),
            k === "hivecaves" ? app.fold("Growing into Hive Worlds", () => { const g = caveGrowth(c), grow = (part, x) => { c.scenario.conquestEnvironments.caveGrowth = { ...g, [part]: x }; }; return h("div.fields", {}, app.check({ label: "Cave worlds can become Hive Worlds", value: g.enabled, set: (x) => grow("enabled", x) }), numbers(app, CAVES, g, grow)); }, { key: "caveGrowth" }) : null); }),
          group("Exostorms (Illuminate)", (() => { const g = storms(c), put = (part, x) => { c.scenario.conquestEnvironments.storms = { ...g, [part]: x }; }; return h("div.fields", {}, app.check({ label: "Appear by themselves", value: g.enabled, help: "Over any Illuminate world. No capture is needed.", set: (x) => put("enabled", x) }), numbers(app, STORMS, g, put)); })()),
          group(null, app.check({ label: "Magma stays when the Automatons lose the world", value: c.scenario.conquestEnvironments.persistMagma !== false, set: (x) => { c.scenario.conquestEnvironments.persistMagma = x; } }))];
      }
      const k = v.world, [, label, f] = G.ZONES.find(([id]) => id === k), r = zoneRule(c, k), z = zoneCampaign(c, k), air = k === "airspace";
      const put = (part, x) => { if (!GWA.isObject(c.zones.rules)) c.zones.rules = {}; c.zones.rules[k] = { ...r, ...(k === "airspace" ? { mode: "campaign", research: false } : {}), [part]: x }; }, putZ = (part, x) => { if (!GWA.isObject(c.zones.campaignRules)) c.zones.campaignRules = {}; c.zones.campaignRules[k] = { ...z, [part]: x }; };
      const placed = c.zones.zones.filter((q) => q.kind === k).length;
      const step = (n, title) => { const kind = z[n]; return [h("h4", {}, title), h("div.fields", {}, app.select({ label: "Order", value: kind, options: ORDERS, set: (x) => { putZ(n, x); if (x === 4 && c.zones.campaignRules[k][n + "Goal"] > 20) c.zones.campaignRules[k][n + "Goal"] = 3; } }), kind ? [app.number({ label: "Goal", value: z[n + "Goal"], limit: { min: 1, max: kind === 4 ? 20 : 1000000, int: true }, set: (x) => putZ(n + "Goal", x) }), kind === 1 ? app.select({ label: "Samples", value: z[n + "Tier"], options: TIERS, set: (x) => putZ(n + "Tier", x) }) : null, app.number({ label: "Time limit", value: z[n + "Hours"], unit: H, limit: long, set: (x) => putZ(n + "Hours", x) })] : null)]; };
      return [head, group(label, h("p", {}, `A spreading region of ${GWA.owners[f]} worlds with its own rules. ${placed ? `${GWA.plural(placed, "zone is", "zones are")} on the map at the start.` : "None is on the map at the start. Place one under Planets and forces, on the Zones tab."}`), h("div.fields", {}, app.check({ label: "Seeds and spreads by itself", value: r.enabled, set: (x) => put("enabled", x) }), air ? null : app.check({ label: "Research required", value: r.research, help: "Off, it can be entered from the start.", set: (x) => put("research", x) }), app.check({ label: air ? "Foothold required" : "Gateway required", value: r.gateway, set: (x) => put("gateway", x) }), air ? null : app.select({ label: "Entry", value: r.mode, options: [["campaign", "Campaign-wide unlock"], ["player", "Per-player upgrade (Forge Credits)"]], set: (x) => put("mode", x) }))),
        h("section.group", {}, app.fold("Growth", () => h("div.fields", {}, numbers(app, k === "void" ? ZONE.filter(([p]) => p !== "maxZones") : ZONE, r, put)), { key: "zgrowth" })), air ? null : h("section.group", {}, app.fold("Costs and penalty", () => h("div.fields", {}, numbers(app, ZONECOST, r, put)), { key: "zcost" })),
        h("section.group", {}, app.fold("High Command's campaign against it", () => [step("first", "First order"), step("second", "Second order"), h("h4", {}, "The way in"), h("div.fields", {}, numbers(app, CAMPAIGN, z, putZ), app.check({ label: "Launch by itself", value: z.auto === 1, set: (x) => putZ("auto", x ? 1 : 0) }), numbers(app, [["autoDelay", "Delay", wait, H]], z, putZ)), h("h4", {}, "Growth while ignored"), h("div.fields", {}, numbers(app, GROW, z, putZ))], { key: "zcampaign" }))];
    },

    rules(app, c) {
      const { h, group } = GWA.ui, v = app.view, pages = [...R.PAGES.filter((p) => p.id !== "orders"), { id: "extras", title: "Economy and extras" }];
      if (!pages.some((p) => p.id === v.page)) v.page = "pace";
      const page = pages.find((p) => p.id === v.page), errors = new Set(app.found.filter((p) => p.id === "rules" && p.level === "error").map((p) => p.page));
      const side = h("div.side-list", { "data-scroll": "rules" }, pages.map((p) => h("button", { type: "button", "aria-pressed": String(p === page), "data-k": "r:" + p.id, onclick: () => app.show((w) => { w.page = p.id; }) }, p.title, errors.has(p.id) ? h("small", {}, "to fix") : null)));
      const extras = () => { const groups = [...new Set(EXTRA.map(([, , o]) => o.group))]; return [groups.map((g) => group(g, h("div.fields", {}, EXTRA.filter(([, , o]) => o.group === g).map(([path, label, o]) => { const value = GWA.get(c, path), set = (x) => GWA.set(c, path, x); return o.options ? app.select({ label, value, options: o.options, help: o.help, set }) : o.limit ? app.number({ label, value, unit: o.unit, limit: o.limit, help: o.help, set }) : app.check({ label, value: value === true, help: o.help, set }); })))), larger(app, c)]; };
      return h("div.with-list", {}, side, h("div", {}, page.intro ? h("section.group", {}, h("h2", {}, page.title), h("p", {}, page.intro), page.id === "pace" ? h("p.help", {}, "War Balance is worked out inside the game. To use it, import this scenario and then set it in F6, or apply a settings file.") : null) : null, page.id === "extras" ? extras() : R.render(app, c, page)));
    },

    review(app, c) {
      const { h, group } = GWA.ui, g = c.scenario.goals, w = S.world(c), name = (i) => G.name(c, i), scripted = c.scenario.majorOrders.scripted || [];
      const line = (label, text) => h("tr", {}, h("td", {}, label), h("td", {}, text));
      const pace = GWA.isObject(c.pacing) ? (GWA.pacing.PRESETS.find(([id]) => id === c.pacing.name) || [0, "Your own values"])[1] : "Classic";
      const win = [g.winAll && "every enemy is driven out", g.winEliminate && `the ${GWA.owners[g.winEliminate]} are eliminated`, g.winSharePermille && `Super Earth holds ${g.winSharePermille / 10}% of the galaxy`, g.winObjectives && (g.winObjectives < 0 ? "every objective is complete" : `${g.winObjectives} objectives are complete`), g.win && C.describe(g.win.text, name)].filter(Boolean);
      const lose = [g.loseEarthHours && `Super Earth has been fallen for ${g.loseEarthHours} war hours`, g.loseSharePermille && `Super Earth holds less than ${g.loseSharePermille / 10}%`, g.lose && C.describe(g.lose.text, name)].filter(Boolean);
      return [group("Your scenario", h("table", {}, h("tbody", {}, line("Map", G.summary(c)), [1, 2, 3, 4].map((o) => { const n = S.holds(c, o), x = o > 1 && S.faction(c, o); return line(GWA.owners[o], `${GWA.plural(n, "planet")}${x ? x.active ? `, ${MODES.find(([m]) => m === ((x.dynamics || {}).mode || "static"))[1].toLowerCase()}` : ", not in the war" : ""}`); }),
        line("The home world", c.war.earthFallen ? `Fallen, held by the ${GWA.owners[S.owner(c, 0)]}` : "Safe"), line("Victory", g.enabled ? win.length ? `When ${win.join(", or ")}` : "No condition set" : "Endless war"), g.enabled ? line("Defeat", lose.length ? `When ${lose.join(", or ")}` : "No condition set") : null, g.objectives.length ? line("Objectives", String(g.objectives.length)) : null,
        line("Major Orders", [scripted.length ? GWA.plural(scripted.length, "scripted order") : null, c.scenario.majorOrders.dynamic ? "written by the game" : null].filter(Boolean).join(", ") || "None"), line("Pacing", pace), line("Strategy Mode", c.colonization.enabled ? "On" : "Off")))),
      group("Ready", app.found.some((p) => p.level === "error") ? h("p", {}, "Fix the errors in the list below, then download the file.") : h("p", {}, "The file is ready. Name it at the top and press Download."))];
    },
  };

  S.objective = (kind, w, sectors) => ({ kind, target: ["capture", "hold"].includes(kind) ? (w.planets.find((p) => p.i !== 0) || { i: 0 }).i : kind === "eliminate" ? 2 : 0, sector: kind === "sector" ? sectors[0] : "", count: kind === "liberate" ? 10 : kind === "defend" ? 5 : 0, hours: kind === "hold" ? 48 : 0, base: 0, heldMicroseconds: 0, done: false });

  // ---- parts of the steps

  function planetWar(app, c, i, p) {
    const { h, group } = GWA.ui, row = S.planet(c, i);
    if (!row) return null;
    const f = row.owner, out = [], types = (rowOf(c.types, i) || { effects: [] }).effects, special = types.filter((t) => t !== 0), resist = rowOf(c.planetResistance, i), seaf = rowOf(c.seaf, i);
    const setTypes = (list, mixed) => { const effects = [...(mixed && list.length ? [0] : []), ...list].sort((a, b) => a - b); putRow(c.types, i, effects.length ? { planet: i, effects } : null); if (Array.isArray(c.typePins)) c.typePins = c.typePins.filter((t) => t.planet !== i); };
    if (f > 1) {
      out.push(h("div.fields", {}, app.number({ label: "Liberated so far", value: 1 - Number(row.health) / p.health, scale: 100, unit: "%", limit: { min: 0, max: 1 }, set: (x) => { row.health = Math.round(p.health * (1 - Math.min(1, Math.max(0, x)))); } }), app.number({ label: "Resistance", value: resist ? resist.percent : null, empty: null, placeholder: "usual", unit: "% per war hour", limit: { min: 0, max: 20 }, help: "How fast the enemy regains the planet.", set: (x) => putRow(c.planetResistance, i, x === null ? null : { planet: i, percent: x }) })));
      out.push(app.several({ label: "Special forces", value: special, options: forces(f), help: special.length ? null : "With none chosen, its standard forces hold the planet.", set: (list) => setTypes(list, types.includes(0)) }));
      if (special.length) out.push(app.check({ label: "Mixed with standard forces", value: types.includes(0), set: (x) => setTypes(special, x) }));
    }
    out.push(app.select({ label: "SEAF on the planet", value: seaf ? String(seaf.on) : "", options: [["", "As the campaign is set"], ["true", "Always"], ["false", "Never"]], set: (x) => putRow(c.seaf, i, x === "" ? null : { planet: i, on: x === "true" }) }));
    return group("At the start of the war", out);
  }

  function goals(app, c, f, x) {
    const { h } = GWA.ui, list = x.goals || (x.goals = []), w = S.world(c), war = w.planets.filter((p) => !(G.base(p.i) || {}).off);
    const sectors = new Map();
    for (const p of war) if (!sectors.has(p.sector)) sectors.set(p.sector, p.i);
    const planet = (g, label = "Planet") => app.planet({ label, value: g.planet, list: war, set: (i) => { g.planet = i; } });
    const parts = (g) => ({ 1: () => planet(g), 2: () => planet(g), 5: () => app.planets({ label: "Planets", value: g.planets || [], list: war, set: (l) => { g.planets = l.sort((a, b) => a - b); } }), 6: () => app.number({ label: "Share", value: g.percent, unit: "% of the galaxy", limit: { min: 1, max: 100, int: true }, set: (n) => { g.percent = n; } }), 7: () => app.select({ label: "Faction", value: g.targetFaction, options: [1, 2, 3, 4].filter((o) => o !== f).map((o) => [o, GWA.owners[o]]), set: (o) => { g.targetFaction = o; } }),
      8: () => [planet(g), app.select({ label: "City", value: g.targetId, options: G.regions(c, g.planet).filter((r) => r.profile !== "megafactory").map((r) => [r.slot, G.regionName(c, g.planet, r.slot) || `Region ${r.slot + 1}`]), help: "Needs city razing under Pacing and rules.", set: (n) => { g.targetId = n; } })], 9: () => app.select({ label: "Point of interest", value: g.targetId, options: c.pois.filter((p) => p.origin !== f).map((p) => [p.id, `${p.name || (G.poiType(p.type) || { name: p.type }).name}, ${G.name(c, p.planet)}`]), set: (n) => { g.targetId = n; g.planet = c.pois.find((p) => p.id === n).planet; } }) }[g.kind] || (() => app.select({ label: "Sector", value: sectors.get((G.planet(c, g.planet) || {}).sector), options: [...sectors].sort((a, b) => a[0].localeCompare(b[0])).map(([s, i]) => [i, G.sectorName(c, s)]), set: (i) => { g.planet = i; } })))();
    return h("section.group", {}, app.fold("Goals", () => [h("p.help", {}, "What the faction tries to reach. The highest priority comes first, and pursuit says how hard it leans on a goal."),
      list.map((g, n) => h("div.item", {}, h("div.item-head", {}, h("strong", {}, GOALS[g.kind] || "Goal"), app.button("Remove", () => app.edit(() => list.splice(n, 1)), { cls: ".danger" })), h("div.fields", {}, app.select({ label: "Wants to", value: g.kind, options: GOALS.slice(1).map((l, i) => [i + 1, l]), set: (k) => { const first = c.pois.find((p) => p.origin !== f); Object.assign(g, { kind: k, planets: [], targetFaction: f === 2 ? 3 : 2, targetId: k === 9 && first ? first.id : 0 }); if (k === 9 && first) g.planet = first.planet; } }), parts(g), app.number({ label: "Priority", value: g.priority, limit: { min: 1, max: 1000000, int: true }, set: (v) => { g.priority = v; } }), app.number({ label: "Pursuit", value: g.pursuit === undefined ? 100 : g.pursuit, unit: "%", limit: { min: 0, max: 300, int: true }, set: (v) => { g.pursuit = v; } }), app.check({ label: "In force", value: g.enabled, set: (v) => { g.enabled = v; } })))),
      h("div.row", {}, app.button("Add a goal", () => app.edit(() => { const id = Math.max(x.nextGoalId || 1, ...list.map((g) => g.id + 1)); list.push({ id, priority: 100, pursuit: 100, enabled: true, kind: 1, planet: (war.find((p) => p.i !== 0 && S.owner(c, p.i) !== f) || war[0]).i, percent: 50, targetFaction: f === 2 ? 3 : 2, targetId: 0, planets: [] }); x.nextGoalId = id + 1; }))),
      h("div.fields", {}, app.number({ label: "Pursuit of goals it sets itself", value: x.autoPursuit === undefined ? 100 : x.autoPursuit, unit: "%", limit: { min: 0, max: 300, int: true }, set: (v) => { x.autoPursuit = v; } }))], { key: "goals", note: list.length ? String(list.length) : null }));
  }

  function rosters(app, c, f) {
    const { h } = GWA.ui, r = words(c.typeRules, f - 2), list = forces(f);
    if (r[5] === undefined) r[5] = 65535;
    const put = (n, x) => { r[n] = x; c.typeRules[f - 2] = r.join(":"); };
    const bits = [[1, "Standard forces"], ...list.map(([, label], i) => [1 << (i + 1), label])], sum = (l) => l.reduce((t, b) => t + b, 0), allowed = r[5] & wide(f);
    const m = Array.isArray(c.typeMoves) ? words(c.typeMoves, f - 2) : null, move = (n, x) => { m[n] = x; c.typeMoves[f - 2] = m.join(":"); };
    return h("section.group", {}, app.fold("Special forces", () => [h("div.fields", {}, numbers(app, [[0, RULE[0], pct, "%", "Used when a new galaxy is generated."], [4, RULE[4], pct, "%", "Random forces pick one type, then roll this for each further one."]], r, put)),
      h("h4", {}, "Where new offensives' forces come from"), h("div.fields", {}, numbers(app, [1, 2, 3].map((n) => [n, RULE[n], pct, "%"]), r, put)), r[1] + r[2] + r[3] === 100 ? h("p.help", {}, "These three total 100%.") : h("p.wrong", {}, `These three must total 100%. Now ${r[1] + r[2] + r[3]}%.`),
      app.several({ label: "Allowed forces in new territory", value: bits.map(([b]) => b).filter((b) => allowed & b), options: bits, set: (l) => put(5, l.length === bits.length ? 65535 : sum(l)) }),
      m ? [h("h4", {}, "Movement between its own worlds"), h("div.fields", {}, app.check({ label: "Special forces move between linked worlds", value: m[0] === 1, set: (x) => move(0, x ? 1 : 0) }), numbers(app, [[1, "Chance for each force", pct, "%"], [2, "Check every, shortest", month, H], [3, "Check every, longest", month, H], [4, "Most moves per check", { min: 1, max: 20, int: true }], [5, "Spread instead of relocating", pct, "%"], [6, "Most special forces per world (0: no limit)", { min: 0, max: 8, int: true }]], m, move)), app.several({ label: "Stationary forces", value: bits.slice(1).map(([b]) => b).filter((b) => m[7] & b), options: bits.slice(1), set: (l) => move(7, sum(l)) })] : null], { key: "rosters" }));
  }

  // Blacklists are 512 bits, a planet each, as 128 hex digits.
  const readMask = (t) => { const out = []; if (t && t.length === 128) for (let p = 0; p < 512; p++) if (parseInt(t.substr((p >> 3) * 2, 2), 16) & (1 << (p & 7))) out.push(p); return out; };
  const writeMask = (list) => { if (!list.length) return "-"; const b = new Array(64).fill(0); for (const p of list) b[p >> 3] |= 1 << (p & 7); return b.map((x) => x.toString(16).toUpperCase().padStart(2, "0")).join(""); };
  S.readMask = readMask; S.writeMask = writeMask;
  function emergence(app, c, f) {
    const { h } = GWA.ui, e = (c.emergences || [])[f - 2];
    if (!e) return null;
    const v = e.rules.split(":"), put = (n, x) => { v[n] = String(x); e.rules = v.join(":"); if (e.due) schedule(true); };
    // A pending arrival has a fixed time. The middle of the chosen range is used here, since the game draws the time itself only when it schedules one.
    const schedule = (on) => { const unit = [1, 24, 168][+v[2]]; e.due = on ? Math.round((+v[0] + +v[1]) / 2 * unit * HOUR) + Number(c.war.simMicroseconds || 0) : null; if (on && !Number(e.generation)) e.generation = 1; };
    const list = v[6] === "-" ? [] : v[6].split(",").map(Number), unit = ["war hours", "war days", "war weeks"][+v[2]];
    return h("section.group", {}, app.fold("Emergence", () => [h("p.help", {}, "The faction appears somewhere in the galaxy, or brings reinforcements, after a delay the players do not see. A scripted order can also set it off."),
      h("div.fields", {}, app.check({ label: "Arrives by itself", value: !!e.due, help: e.due ? `Around war hour ${Math.round(Number(e.due) / HOUR)}.` : null, set: schedule }), app.select({ label: "Delay in", value: +v[2], options: [[0, "War hours"], [1, "War days"], [2, "War weeks"]], set: (x) => put(2, x) }), app.number({ label: "Shortest delay", value: +v[0], unit, limit: { min: 0, max: 1000000 }, set: (x) => put(0, x) }), app.number({ label: "Longest delay", value: +v[1], unit, limit: { min: 0, max: 1000000 }, set: (x) => put(1, x) }), app.number({ label: "Planets to claim", value: +v[3], limit: { min: 1, max: 512, int: true }, set: (x) => put(3, x) }), app.check({ label: "May take other enemies' planets", value: v[4] === "1", set: (x) => put(4, x ? 1 : 0) }), app.check({ label: "All claimed planets are linked", value: v[5] === "1", set: (x) => put(5, x ? 1 : 0) })),
      app.several({ label: "Special forces it brings", value: list.filter((t) => t !== 0), options: forces(f), set: (l) => put(6, l.length ? [...(list.includes(0) ? [0] : []), ...l].join(",") : "-") }),
      app.planets({ label: "Never claims", value: readMask(v[7]), list: G.all(c).filter((p) => !p.removed), set: (l) => put(7, writeMask(l)) })], { key: "emergence", note: e.due ? "pending" : null }));
  }

  function profiles(app, c, own) {
    const { h, group } = GWA.ui, v = app.view;
    const at = own.find((p) => p.id === v.profile) || own[0], taken = () => [...D.strategies.profiles.map((p) => p.id), ...own.map((p) => p.id)];
    const add = (p) => { app.edit(() => { R.ensure(c, "war.dynamics"); (c.war.dynamics.profiles || (c.war.dynamics.profiles = [])).push(p); }); app.show((w) => { w.profile = p.id; w.stage = 0; }); };
    const uses = (id) => ENEMIES.filter((f) => ((S.faction(c, f) || {}).strategy || {}).profile === id).map((f) => GWA.owners[f]).join(", ");
    const move = (from, to) => { for (const f of ENEMIES) { const st = S.faction(c, f).strategy; if (st && st.profile === from) st.profile = to; } for (const o of c.scenario.majorOrders.scripted || []) for (const a of [...(o.onSuccess || []), ...(o.onFailure || [])]) if (a.kind === "profile" && a.profile === from) a.profile = to; };
    const side = h("div.side-list", { "data-scroll": "own" }, app.button("New profile", () => add(F.fresh(taken())), { cls: ".primary", disabled: own.length >= 48 }), h("h3", {}, "In this scenario"), own.length ? own.map((p) => h("button", { type: "button", "aria-pressed": String(p === at), "data-k": "sp:" + p.id, onclick: () => app.show((w) => { w.profile = p.id; w.stage = 0; }) }, p.name || p.id, uses(p.id) ? h("small", {}, uses(p.id)) : null)) : h("p.help", {}, "None."),
      app.select({ label: "Copy a built-in profile", value: "", options: D.strategies.profiles.map((p) => [p.id, p.name]), quiet: true, set: (id) => { const b = D.strategies.profiles.find((p) => p.id === id), name = `${b.name.slice(0, 36)} 2`; add({ ...GWA.clone(b), id: GWA.freeId(name, taken()), name }); } }));
    return h("div.with-list", {}, side, h("div", {}, at ? [group(null, h("div.item-head", {}, h("strong", {}, at.name || at.id), app.button("Delete", () => app.edit(() => { own.splice(own.indexOf(at), 1); if (!own.length) delete c.war.dynamics.profiles; move(at.id, null); }), { cls: ".danger" }))), F.editor(app, at, () => {}, (p) => { const was = p.id; p.id = v.profile = GWA.renamedId(p.id, p.name, taken()); move(was, p.id); })] : group("Behaviour profiles", h("p", {}, "A profile written here travels inside the scenario, so other players need no extra file. Choose it for an enemy with the Behavioural profile mode."))));
  }

  function larger(app, c) {
    const { h, group } = GWA.ui, now = { enabled: false, impactPermille: 1200, server: "off", citySplit: false, share: 100, ...(c.largerMissions || {}) }, put = (k) => (x) => { c.largerMissions = { ...now, [k]: x }; };
    return group("Larger Missions", h("div.fields", {}, app.check({ label: "Larger Missions", value: now.enabled, help: "Fight across twice the map.", set: put("enabled") }), app.number({ label: "Share of missions", value: now.share, unit: "%", limit: pct, set: put("share") }), app.number({ label: "Progress from a larger mission", value: now.impactPermille, scale: .1, unit: "%", limit: LARGER, set: put("impactPermille") })));
  }
  const LARGER = { min: 1000, max: 1500, int: true };
})(typeof globalThis !== "undefined" ? globalThis : window);
