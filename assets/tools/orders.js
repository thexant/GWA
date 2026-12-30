"use strict";
// Major Orders: the settings of the orders the game writes itself (used by the Settings and Scenario Creators) and the
// scripted orders of a scenario (DirectorMajorOrders, DirectorScriptedOrder, DirectorOrderAction).
(function (root) {
  const GWA = root.GWA, D = GWA.data;
  const O = GWA.orders = {};
  O.KINDS = { defend: "Defend a planet", liberate: "Liberate specific planets", sector: "Liberate a sector", push: "Liberate any N planets", purge: "Purge an enemy's last planets", hold: "Hold specific planets", retake: "Retake Super Earth", kill: "Kill N enemies", samples: "Collect N samples", holdsector: "Hold a sector", missions: "Win N missions", tasks: "Custom objectives", destroy: "Destroy a factory", secure: "Secure a city", attacks: "Defend against N attacks", netgain: "Liberate more planets than lost", compound: "Multi-objective order", choice: "Choice order", deny: "Allow no losses" };
  const GOALS = ["push", "kill", "samples", "missions", "attacks", "netgain"];
  const TIERS = [[0, "Any"], [1, "Common"], [2, "Rare"], [3, "Super"]];
  const H = "war hours", MAXGOAL = 10000000;
  const hoursLimit = { min: 0, max: 10000, above: true };

  O.settingsProblems = (mo) => {
    const out = [];
    const range = (o, a, b, what, limit) => { for (const k of [a, b]) if (o[k] !== undefined && o[k] !== null) { const bad = GWA.numberProblem(o[k], limit); if (bad) out.push(`Major Orders, ${what}: ${bad}`); } const d = { cooldownMinHours: 6, cooldownMaxHours: 12, minHours: 24, maxHours: 72 }; const low = o[a] === undefined || o[a] === null ? o === mo ? d[a] : undefined : o[a], high = o[b] === undefined || o[b] === null ? o === mo ? d[b] : undefined : o[b]; if (low !== undefined && high !== undefined && high < low) out.push(`Major Orders, ${what}: the longest or highest is below the shortest or lowest`); };
    range(mo, "cooldownMinHours", "cooldownMaxHours", "pause between orders", hoursLimit); range(mo, "minHours", "maxHours", "order length", hoursLimit);
    for (const [k, r] of Object.entries(mo.kinds || {})) { const n = O.KINDS[k] || k; range(r, "minHours", "maxHours", `${n}, length`, hoursLimit); range(r, "goalMin", "goalMax", `${n}, goal`, { min: 1, max: MAXGOAL, int: true }); if (r.weight !== undefined && r.weight !== null && !(r.weight >= 0 && r.weight <= 100)) out.push(`Major Orders, ${n}: the weight must be 0 to 100`); }
    const r = mo.rewards;
    if (r) for (const [a, b, cap, what] of [["forgeMin", "forgeMax", 100000, "Forge Credits"], ["highCommandMedalsMin", "highCommandMedalsMax", 250, "High Command's medals"], ["highCommandForgeMin", "highCommandForgeMax", 100000, "High Command's Forge Credits"]]) if (!(r[a] >= 0) || !(r[b] >= r[a]) || r[b] > cap) out.push(`Major Orders, ${what}: give a range from 0 to ${cap}, lowest first`);
    const st = mo.standing || {};
    for (const [t, max, what] of [[st.title, 60, "title"], [st.brief, 400, "briefing"], [st.summary, 200, "summary"]]) if (t && GWA.textProblem(t, max, false)) out.push(`Standing order, ${what}: ${GWA.textProblem(t, max, false)}`);
    for (const [k, t] of Object.entries(mo.text || {})) for (const [part, max] of [["titles", 60], ["briefs", 400], ["success", 200], ["failure", 200]]) for (const line of t[part] || []) if (!line || GWA.textProblem(line, max, false)) out.push(`Major Order texts, ${k === "*" ? "every kind" : O.KINDS[k] || k}: a line ${line ? GWA.textProblem(line, max, false) : "is empty"}`);
    if (mo.chainChance !== undefined && mo.chainChance !== null && !(mo.chainChance >= 0 && mo.chainChance <= 1)) out.push("Operations: the chance must be 0% to 100%");
    return out;
  };

  // read(): the settings shown; write(): the same, ready to change
  O.settings = (app, read, write) => {
    const { h, group } = GWA.ui, mo = read(), put = (k) => (v) => { const w = write(); if (v === undefined || v === null) delete w[k]; else w[k] = v; };
    const or = (k, d) => mo[k] === undefined || mo[k] === null ? d : mo[k];
    const rewards = { dynamicCurrencies: 1, forgeMin: 10, forgeMax: 25, highCommandMedalsMin: 0, highCommandMedalsMax: 0, highCommandForgeMin: 0, highCommandForgeMax: 0, ...(mo.rewards || {}) }, reward = (k) => (v) => { write().rewards = { ...rewards, [k]: v }; };
    const standing = mo.standing || {}, stand = (k) => (v) => { const s = { ...standing, [k]: v }; for (const x of Object.keys(s)) if (s[x] === "" || s[x] === false || (Array.isArray(s[x]) && !s[x].length)) delete s[x]; put("standing")(Object.keys(s).length ? s : null); };
    const kind = (k) => (mo.kinds || {})[k] || {}, setKind = (k, part) => (v) => { const w = write(), kinds = { ...(w.kinds || {}) }, r = { ...(kinds[k] || {}) }; if (v === undefined || v === null || (part === "enabled" && v === true)) delete r[part]; else r[part] = v; if (Object.keys(r).length) kinds[k] = r; else delete kinds[k]; if (Object.keys(kinds).length) w.kinds = kinds; else delete w.kinds; };
    const lines = (t) => t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const which = app.view.orderText || "*", text = (mo.text || {})[which] || {}, setText = (part) => (v) => { const w = write(), all = { ...(w.text || {}) }, t = { ...(all[which] || {}) }, list = lines(v); if (list.length) t[part] = list; else delete t[part]; if (Object.keys(t).length) all[which] = t; else delete all[which]; if (Object.keys(all).length) w.text = all; else delete w.text; };
    const generated = Object.keys(O.KINDS).filter((k) => k !== "tasks");
    return [
      group("Orders", h("div.fields", {}, app.check({ label: "Dynamic Major Orders", value: mo.dynamic === true, help: "The game writes orders that fit the war.", set: put("dynamic") }), app.check({ label: "Show the victory conditions as a standing order", value: mo.showVictory !== false, set: put("showVictory") }), app.check({ label: "Results start a short event", value: mo.effects !== false, set: put("effects") }),
        app.number({ label: "Orders at once", value: or("maxDynamic", 1), limit: { min: 1, max: 4, int: true }, set: put("maxDynamic") }),
        app.number({ label: "Pause between orders, shortest", value: or("cooldownMinHours", 6), unit: H, limit: hoursLimit, set: put("cooldownMinHours") }), app.number({ label: "Pause between orders, longest", value: or("cooldownMaxHours", 12), unit: H, limit: hoursLimit, set: put("cooldownMaxHours") }),
        app.number({ label: "Order length, shortest", value: or("minHours", 24), unit: H, limit: hoursLimit, set: put("minHours") }), app.number({ label: "Order length, longest", value: or("maxHours", 72), unit: H, limit: hoursLimit, set: put("maxHours") }),
        app.number({ label: "Chance an order starts an operation", value: or("chainChance", .35), scale: 100, unit: "%", limit: { min: 0, max: 1 }, help: "An operation is a chain of orders, each following the last.", set: put("chainChance") }), app.number({ label: "Most phases in an operation", value: or("chainMaxSteps", 4), limit: { min: 2, max: 5, int: true }, set: put("chainMaxSteps") }))),
      group("Rewards", h("div.fields", {}, app.select({ label: "Dynamic orders pay", value: rewards.dynamicCurrencies, options: [[0, "Nothing"], [1, "Medals"], [2, "Forge Credits"], [3, "Medals and Forge Credits"]], set: reward("dynamicCurrencies") }), app.number({ label: "Forge Credits, lowest", value: rewards.forgeMin, limit: { min: 0, max: 100000, int: true }, set: reward("forgeMin") }), app.number({ label: "Forge Credits, highest", value: rewards.forgeMax, limit: { min: 0, max: 100000, int: true }, set: reward("forgeMax") })),
        app.fold("What High Command may promise", () => h("div.fields", {}, app.number({ label: "Medals, lowest", value: rewards.highCommandMedalsMin, limit: { min: 0, max: 250, int: true }, set: reward("highCommandMedalsMin") }), app.number({ label: "Medals, highest", value: rewards.highCommandMedalsMax, limit: { min: 0, max: 250, int: true }, set: reward("highCommandMedalsMax") }), app.number({ label: "Forge Credits, lowest offer", value: rewards.highCommandForgeMin, limit: { min: 0, max: 100000, int: true }, set: reward("highCommandForgeMin") }), app.number({ label: "Forge Credits, highest offer", value: rewards.highCommandForgeMax, limit: { min: 0, max: 100000, int: true }, set: reward("highCommandForgeMax") })))),
      h("section.group", {}, app.fold("Each kind of order", () => [h("p.help", {}, "Empty fields use the installation's values. A higher weight makes a kind more likely."), generated.map((k) => { const r = kind(k); return h("div.tree-row", {}, h("div", { style: "flex:0 0 250px" }, app.check({ label: O.KINDS[k], value: r.enabled !== false, set: setKind(k, "enabled") })),
        ...[["weight", "Weight", { min: 0, max: 100 }], ["minHours", "Shortest", hoursLimit], ["maxHours", "Longest", hoursLimit], ...(GOALS.includes(k) ? [["goalMin", "Lowest goal", { min: 1, max: MAXGOAL, int: true }], ["goalMax", "Highest goal", { min: 1, max: MAXGOAL, int: true }]] : [])].map(([part, label, limit]) => h("div", { style: "flex:0 1 130px" }, app.number({ label, value: r[part], placeholder: "usual", empty: null, limit, set: setKind(k, part) })))); })], { key: "orderkinds" })),
      h("section.group", {}, app.fold("Standing order", () => h("div.fields", {}, app.text({ label: "Title", value: standing.title, max: 60, check: (t) => GWA.textProblem(t, 60, false), set: stand("title") }), app.check({ label: "Hide the condition lines", value: standing.hideLines === true, set: stand("hideLines") }), app.text({ label: "Briefing", value: standing.brief, long: true, max: 400, check: (t) => GWA.textProblem(t, 400, false), set: stand("brief") }), app.text({ label: "Summary", value: standing.summary, long: true, rows: 2, max: 200, check: (t) => GWA.textProblem(t, 200, false), set: stand("summary") }), app.text({ label: "Condition lines of your own, one per line", value: (standing.winLines || []).join("\n"), long: true, set: (t) => stand("winLines")(lines(t)) })), { key: "standing" })),
      h("section.group", {}, app.fold("Your own order texts", () => [h("p.help", {}, "One per line. The game picks one for each order. You can use {planet}, {planets}, {enemy}, {sector}, {goal}, {count}, {tier}, {hours} and {progress}."),
        h("div.fields", {}, app.select({ label: "For", value: which, options: [["*", "Every kind"], ...generated.map((k) => [k, O.KINDS[k] + ((mo.text || {})[k] ? " (changed)" : "")])], quiet: true, set: (k) => { app.view.orderText = k; } })),
        h("div.fields", {}, [["titles", "Titles"], ["briefs", "Briefings"], ["success", "When it succeeds"], ["failure", "When it fails"]].map(([part, label]) => app.text({ label, value: (text[part] || []).join("\n"), long: true, set: setText(part) })))], { key: "ordertexts" })),
    ];
  };

  // ---- scripted orders

  O.ACTIONS = { transfer: "A planet changes hands", science: "Science Points", requisition: "Requisition", intel: "Intel on an enemy", profile: "An enemy changes its behaviour profile", modifier: "A temporary event", attack: "An enemy attacks a planet", event: "A random event happens", emergence: "An enemy emerges somewhere new", posture: "Super Earth Command changes its posture" };
  O.MODIFIERS = { surge: "Enemy surge", seaf: "SEAF reinforcements", impact: "Mission impact boost", ceasefire: "Ceasefire", stratagem: "Extra stratagem" };
  const NEEDS = ["surge", "ceasefire"], POSTURES = [[1, "Offensive"], [2, "Balanced"], [3, "Defensive"], [4, "Hold the line"], [5, "Total Mobilization"]];
  O.action = (kind, planet) => ({ kind, ...{ transfer: { faction: 1, planet }, science: { amount: 10 }, requisition: { amount: 1000 }, intel: { faction: 2, amount: 1 }, profile: { faction: 2, profile: D.strategies.profiles[0].id }, modifier: { effect: "seaf", hours: 12 }, attack: { faction: 2, planet, hours: 12 }, event: { profile: D.events[0].id }, emergence: { faction: 2 }, posture: { amount: 1, hours: 24 } }[kind] });
  const ORDER = { liberate: "planets", hold: "planets", sector: "sector", holdsector: "sector", push: "enemy", purge: "enemy" };

  O.actionProblem = (a, world) => {
    const enemy = a.faction >= 2 && a.faction <= 4, planet = world.editable(a.planet), within = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
    switch (a.kind) {
      case "transfer": return !(a.faction >= 1 && a.faction <= 4) ? "choose who takes the planet" : !planet ? "choose a planet that can change hands" : null;
      case "science": case "requisition": return within(a.amount, 1, 1000000) ? null : "the amount must be 1 to 1,000,000";
      case "intel": return !enemy ? "choose an enemy" : within(a.amount, 1, 32) ? null : "the amount must be 1 to 32";
      case "profile": return !enemy ? "choose an enemy" : !world.profiles.some(([id]) => id === a.profile) ? "choose a behaviour profile" : null;
      case "modifier": return !O.MODIFIERS[a.effect] ? "choose the event" : !within(a.hours, 1, 72) ? "it must last 1 to 72 hours" : NEEDS.includes(a.effect) !== enemy ? NEEDS.includes(a.effect) ? "choose an enemy" : "it takes no enemy" : null;
      case "attack": return !enemy ? "choose an enemy" : !planet ? "choose a planet that can be attacked" : within(a.hours, 1, 48) ? null : "it must last 1 to 48 hours";
      case "event": return a.profile && a.profile.length <= 64 ? null : "choose the event";
      case "emergence": return enemy ? null : "choose an enemy";
      case "posture": return within(a.amount, 1, 5) && within(a.hours, 1, 72) ? null : "choose a posture and 1 to 72 hours";
      default: return `the consequence ${a.kind} is not known`;
    }
  };

  // world: { exists(i), editable(i), planets, sectors, profiles }
  O.scriptProblems = (list, world) => {
    const out = [], keys = list.map((s) => s.key);
    if (list.length > 32) out.push(["error", null, "At most 32 scripted orders fit in a scenario"]);
    list.forEach((s, n) => {
      const who = `Order ${s.title || s.key || n + 1}`, err = (m) => out.push(["error", n, `${who}: ${m}`]), warn = (m) => out.push(["warn", n, `${who}: ${m}`]);
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(s.key || "")) err("its key must be 1 to 40 letters, digits, - or _");
      else if (keys.indexOf(s.key) !== n) err(`another order uses the key ${s.key}`);
      const kind = s.kind || (s.tasks ? "tasks" : "");
      if (!D.authoredKinds.includes(kind)) err("choose what it asks for");
      if (kind === "tasks" && !(s.tasks || []).length) err("it has no objectives");
      if (![0, 2, 3, 4, undefined].includes(s.faction)) err("choose an enemy, or any");
      const targets = s.targets || [];
      if (targets.length > 16) err("it has more than 16 planets");
      if (targets.some((t) => !world.exists(t))) err("one of its planets is not on the map");
      if (["liberate", "hold"].includes(kind) && !targets.length) err("choose at least one planet");
      if (["sector", "holdsector"].includes(kind) && !s.sector) err("choose the sector");
      if (s.sector && !world.sectors.includes(s.sector)) err(`the sector ${s.sector} is not known`);
      if (["push", "purge"].includes(kind) && !s.faction) err("choose the enemy");
      if (GOALS.includes(kind) && !(s.goal >= 1)) err("set the goal");
      if (s.goal !== undefined && (GWA.numberProblem(s.goal, { min: 0, max: MAXGOAL, int: true }))) err("the goal must be a whole number up to 10,000,000");
      if (s.hours !== undefined && GWA.numberProblem(s.hours, hoursLimit)) err("it must last above 0 and up to 10,000 hours");
      for (const [t, max, what] of [[s.title, 60, "title"], [s.brief, 400, "briefing"], [s.success, 200, "success text"], [s.failure, 200, "failure text"]]) if (t && GWA.textProblem(t, max, false)) err(`the ${what} ${GWA.textProblem(t, max, false)}`);
      if (s.reward && (GWA.numberProblem(s.reward.medals || 0, { min: 0, max: 250, int: true }) || GWA.numberProblem(s.reward.forgeCredits || 0, { min: 0, max: 100000, int: true }))) err("it can pay up to 250 medals and 100,000 Forge Credits");
      for (const [list2, what] of [[s.onSuccess, "success"], [s.onFailure, "failure"]]) { if ((list2 || []).length > 6) err(`at most 6 consequences on ${what}`); for (const a of list2 || []) { const bad = O.actionProblem(a, world); if (bad) err(`on ${what}, ${(O.ACTIONS[a.kind] || a.kind || "a consequence").toLowerCase()}: ${bad}`); } }
      const i = s.issue || {};
      if (i.atHour !== undefined && i.atHour !== null && GWA.numberProblem(i.atHour, { min: 0, max: 1000000 })) err("its start hour must be 0 to 1,000,000");
      if (i.after) { const [key, end] = i.after.split(":"); if (!keys.includes(key) || (end !== undefined && !["done", "failed"].includes(end))) err("it follows an order that does not exist"); else if (key === s.key) err("it cannot follow itself"); }
      const when = typeof i.when === "string" ? i.when : i.when && i.when.text;
      if (when) { const bad = GWA.conditions.problem(when, world.exists); if (bad) err(`its start condition will not do: ${bad}`); }
      if (kind === "retake" && !world.fallen) warn("it asks to retake Super Earth, which has not fallen at the start");
    });
    return out;
  };

  O.freshScript = (list) => ({ key: GWA.freeId("order", list.map((s) => s.key)), kind: "missions", faction: 0, goal: 5, hours: 48, title: "", brief: "" });

  // ---- the parts an order has wherever it is written: a scenario's scripted order (below) and a War Chapter's (chapter.js)

  const ENEMIES = [[2, "Terminids"], [3, "Automatons"], [4, "Illuminate"]];
  const setter = (s) => (k, blank) => (x) => { if (x === undefined || x === null || x === "" || x === blank) delete s[k]; else s[k] = x; };
  O.asks = (app, s, world, kinds) => {
    const { h } = GWA.ui, put = setter(s), kind = s.kind || (s.tasks ? "tasks" : ""), counted = ["kill", "samples", "missions"].includes(kind);
    const enemies = ENEMIES, anyEnemy = [[0, "Any"], ...ENEMIES];
    const needsPlanets = ["liberate", "hold"].includes(kind) || counted, needsSector = ["sector", "holdsector"].includes(kind) || counted || kind === "push";
    return h("div.fields", {}, app.select({ label: "What it asks for", value: kind, options: kinds.map((k) => [k, O.KINDS[k]]), set: (x) => { s.kind = x; if (x !== "tasks") delete s.tasks; if (!(["liberate", "hold", "kill", "samples", "missions"].includes(x))) delete s.targets; if (!["sector", "holdsector", "push", "kill", "samples", "missions"].includes(x)) delete s.sector; if (x !== "samples") delete s.tier; if (GOALS.includes(x)) s.goal = { push: 3, kill: 5000, samples: 100, missions: 5, attacks: 3, netgain: 5 }[x]; else delete s.goal; if (["push", "purge"].includes(x) && !s.faction) s.faction = 2; } }),
      ["push", "purge", "kill", "missions", "attacks", "netgain"].includes(kind) ? app.select({ label: "Enemy", value: s.faction || 0, options: ["push", "purge"].includes(kind) ? enemies : anyEnemy, set: put("faction") }) : null,
      GOALS.includes(kind) ? app.number({ label: { push: "Planets to liberate", kill: "Enemies to kill", samples: "Samples to collect", missions: "Missions to win", attacks: "Attacks to repel", netgain: "Planets to fill the bar" }[kind], value: s.goal, limit: { min: 1, max: MAXGOAL, int: true }, set: put("goal") }) : null,
      kind === "samples" ? app.select({ label: "Samples", value: s.tier || 0, options: TIERS, set: put("tier", 0) }) : null,
      needsSector ? app.select({ label: counted || kind === "push" ? "Only in this sector" : "Sector", value: s.sector || "", options: [...(counted || kind === "push" ? [["", "Anywhere"]] : []), ...world.sectors.map((x) => [x, x])], set: put("sector") }) : null,
      app.number({ label: "Time to finish", value: s.hours === undefined ? 48 : s.hours, unit: H, limit: hoursLimit, set: put("hours") }),
      needsPlanets ? app.planets({ label: counted ? "Only on these planets (none: anywhere)" : "Planets", value: s.targets || [], list: world.planets, most: 16, set: (x) => { if (x.length) s.targets = x; else delete s.targets; } }) : null);
  };
  O.words = (app, s, placeholder = "Written by the game") => {
    const { h } = GWA.ui, put = setter(s);
    return h("div.fields", {}, app.text({ label: "Title", value: s.title, max: 60, placeholder, check: (t) => GWA.textProblem(t, 60, false), set: (t) => put("title")(t.trim()) }), app.text({ label: "Briefing", value: s.brief, long: true, max: 400, check: (t) => GWA.textProblem(t, 400, false), set: (t) => put("brief")(t.trim()) }), app.text({ label: "When it succeeds", value: s.success, long: true, rows: 2, max: 200, check: (t) => GWA.textProblem(t, 200, false), set: (t) => put("success")(t.trim()) }), app.text({ label: "When it fails", value: s.failure, long: true, rows: 2, max: 200, check: (t) => GWA.textProblem(t, 200, false), set: (t) => put("failure")(t.trim()) }));
  };

  O.scriptEditor = (app, list, world, attach) => {
    const { h } = GWA.ui, v = app.view;
    if (!(v.script < list.length)) v.script = list.length ? 0 : -1;
    const n = v.script, s = list[n], open = (i) => app.show((w) => { w.script = i; });
    const names = list.map((x, i) => x.title || (O.KINDS[x.kind] ? `${O.KINDS[x.kind]} (${x.key})` : x.key || `Order ${i + 1}`));
    const side = h("div.side-list", { "data-scroll": "scripts" }, list.length < 32 ? app.button("New order", () => { app.edit(() => { attach(); list.push(O.freshScript(list)); }); open(list.length - 1); }, { cls: ".primary" }) : null, list.length ? list.map((x, i) => h("button", { type: "button", "aria-pressed": String(i === n), "data-k": "o:" + i, onclick: () => open(i) }, names[i])) : h("p.help", {}, "No scripted orders."));
    if (!s) return h("div.with-list", {}, side, h("div.group", {}, h("p", {}, "Scripted orders tell your story. Each one starts at an hour you set, after another order, or when a condition is met, and has its own words and consequences.")));
    const kind = s.kind || (s.tasks ? "tasks" : "");
    const issue = s.issue || {}, setIssue = (k) => (x) => { const i = { ...issue }; if (x === undefined || x === null || x === "") delete i[k]; else i[k] = x; if (Object.keys(i).length) s.issue = i; else delete s.issue; };
    const [after, end] = (issue.after || "").split(":"), when = typeof issue.when === "string" ? issue.when : issue.when ? issue.when.text : null;
    const enemies = ENEMIES;
    const actions = (key, title) => {
      const acts = s[key] || [], edit = (i, k) => (x) => { s[key][i][k] = x; };
      return [h("h4", {}, title), acts.map((a, i) => {
        const field = { faction: (l = enemies, label = "Enemy") => app.select({ label, value: a.faction, options: l, set: edit(i, "faction") }), planet: () => app.planet({ label: "Planet", value: a.planet, list: world.planets.filter((p) => world.editable(p.i)), set: edit(i, "planet") }), amount: (label, max) => app.number({ label, value: a.amount, limit: { min: 1, max, int: true }, set: edit(i, "amount") }), hours: (max) => app.number({ label: "Lasts", value: a.hours, unit: H, limit: { min: 1, max, int: true }, set: edit(i, "hours") }) };
        const parts = { transfer: () => [field.planet(), field.faction([1, 2, 3, 4].map((f) => [f, GWA.owners[f]]), "Goes to")], science: () => field.amount("Points", 1000000), requisition: () => field.amount("Requisition", 1000000), intel: () => [field.faction(), field.amount("Plans revealed", 32)], profile: () => [field.faction(), app.select({ label: "Profile", value: a.profile, options: world.profiles, set: edit(i, "profile") })],
          modifier: () => [app.select({ label: "Event", value: a.effect, options: Object.entries(O.MODIFIERS), set: (x) => { a.effect = x; if (NEEDS.includes(x)) { if (!a.faction) a.faction = 2; } else delete a.faction; } }), NEEDS.includes(a.effect) ? field.faction() : null, field.hours(72)], attack: () => [field.faction(), field.planet(), field.hours(48)], event: () => app.select({ label: "Event", value: a.profile, options: D.events.map((e) => [e.id, e.title]), set: edit(i, "profile") }), emergence: () => field.faction(), posture: () => [app.select({ label: "Posture", value: a.amount, options: POSTURES, set: edit(i, "amount") }), field.hours(72)] }[a.kind];
        return h("div.tree-row", {}, app.select({ label: "What happens", value: a.kind, options: Object.entries(O.ACTIONS), set: (x) => { s[key][i] = O.action(x, (world.planets.find((p) => world.editable(p.i)) || {}).i); } }), parts ? parts() : null, app.button("Remove", () => app.edit(() => { s[key].splice(i, 1); if (!s[key].length) delete s[key]; }), { cls: ".danger" }));
      }), acts.length < 6 ? h("div.row", {}, app.button(key === "onSuccess" ? "Add a consequence of success" : "Add a consequence of failure", () => app.edit(() => { (s[key] || (s[key] = [])).push(O.action(key === "onSuccess" ? "requisition" : "modifier")); if (key === "onFailure") Object.assign(s[key][s[key].length - 1], { effect: "surge", faction: 2 }); }))) : null];
    };
    return h("div.with-list", {}, side, h("div", {},
      h("section.group", {}, h("div.item-head", {}, h("strong", {}, names[n]), app.button("Move up", () => { app.edit(() => list.splice(n - 1, 0, list.splice(n, 1)[0])); open(n - 1); }, { disabled: n === 0 }), app.button("Move down", () => { app.edit(() => list.splice(n + 1, 0, list.splice(n, 1)[0])); open(n + 1); }, { disabled: n === list.length - 1 }), app.button("Copy", () => { app.edit(() => list.push({ ...GWA.clone(s), key: GWA.freeId(s.key, list.map((x) => x.key)) })); open(list.length - 1); }, { disabled: list.length >= 32 }), app.button("Delete", () => app.edit(() => list.splice(n, 1)), { cls: ".danger" })),
        O.asks(app, s, world, D.authoredKinds.filter((k) => k !== "tasks" || kind === "tasks")),
        kind === "tasks" ? h("p.help", {}, `This order holds ${GWA.plural((s.tasks || []).length, "custom objective")} from the file. They are kept as they are.`) : null),
      GWA.ui.group("Words", O.words(app, s)),
      GWA.ui.group("When it starts", h("p.help", {}, "Every condition you fill in must be met. With none, it starts with the war."), h("div.fields", {}, app.number({ label: "Not before", value: issue.atHour, unit: "war hours in", placeholder: "any time", empty: null, limit: { min: 0, max: 1000000 }, set: setIssue("atHour") }),
        app.select({ label: "After the order", value: after || "", options: [["", "None"], ...list.map((x, i) => [x.key, names[i]]).filter(([k]) => k !== s.key)], set: (k) => setIssue("after")(k ? end ? `${k}:${end}` : k : null) }), after ? app.select({ label: "And it", value: end || "", options: [["", "has ended"], ["done", "succeeded"], ["failed", "failed"]], set: (e) => setIssue("after")(e ? `${after}:${e}` : after) }) : null),
        h("h4", {}, "And when"), GWA.conditions.editor(app, { text: when, planets: world.planets, set: setIssue("when") })),
      GWA.ui.group("Rewards and consequences", h("div.fields", {}, ...[["medals", "Medals", 250], ["forgeCredits", "Forge Credits", 100000]].map(([k, label, max]) => app.number({ label, value: (s.reward || {})[k] || 0, limit: { min: 0, max, int: true }, set: (x) => { const r = { medals: 0, forgeCredits: 0, ...(s.reward || {}), [k]: x }; if (r.medals || r.forgeCredits) s.reward = r; else delete s.reward; } }))), actions("onSuccess", "If it succeeds"), actions("onFailure", "If it fails")),
      h("section.group", {}, app.fold("Advanced", () => h("div.fields", {}, app.text({ label: "Key", value: s.key, max: 40, required: true, check: (k) => /^[A-Za-z0-9_-]{1,40}$/.test(k) ? null : "must be 1 to 40 letters, digits, - or _", help: "Other orders refer to it by this.", set: (k) => { const old = s.key; s.key = k.trim(); for (const x of list) if (x.issue && x.issue.after && x.issue.after.split(":")[0] === old) x.issue.after = x.issue.after.replace(old, s.key); } }), app.select({ label: "Result starts a short event", value: s.effects === undefined ? "" : String(s.effects), options: [["", "As the campaign is set"], ["true", "Yes"], ["false", "No"]], set: (x) => { if (x === "") delete s.effects; else s.effects = x === "true"; } })), { key: "scriptadv" }))));
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
