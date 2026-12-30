"use strict";
// Behaviour Profile Creator: strategies.json (DirectorStrategyCatalog), and the profile editor the Scenario Creator uses.
(function (root) {
  const GWA = root.GWA, D = GWA.data;
  const F = GWA.profiles = {};
  const cap = (s) => s[0].toUpperCase() + s.slice(1);

  F.doctrines = D.doctrines.map((id) => [id, id === "none" ? "No doctrine" : cap(id)]);
  F.postures = [["none", "No posture"], ["defensive", "Defensive"], ["balanced", "Balanced"], ["aggressive", "Aggressive"], ["allout", "All-out"]];
  F.about = {
    none: "No doctrine effects.", defensive: "Fewer attacks. Front worlds are harder to take, and lost worlds are retaken first. Builds fortifications and seldom burns anything.",
    reactive: "Hits back harder the more it loses, mostly at whoever took its worlds.", aggressive: "Many attacks on weakly held worlds, with less regeneration at home. Burns more cities and lets special forces lead.",
    strategic: "Goes for worlds with points of interest and chokepoints, and protects its own. Wants whole sectors and builds behind the front.", siege: "Fewer offensives that push harder, against well-supported or valuable strongholds. Goes after SEAF regiments.",
    raiding: "Frequent, spread-out attacks on weak or damaged worlds, each one slower. Burns captured sites and avoids SEAF regiments.", breakthrough: "Concentrates attacks near its existing offensives, which move faster. Special forces lead.",
    consolidation: "Slows its attacks, strengthens the front and closes gaps. Fortifies, and helps its zone spread.", encirclement: "Targets chokepoints to cut territory apart.",
    attrition: "High regeneration and resistance on the front with steady pressure. Goes after SEAF regiments.", expansionism: "Opens many attacks on scattered, weak worlds and leaves its rear exposed. Remakes the worlds it takes.",
    counteroffensive: "Retakes lost worlds and strikes whoever took them.", disruption: "Seeks valuable worlds, chokepoints, busy junctions and worlds with points of interest, and burns the sites it takes.",
    desperation: "Attacks more and faster as its last worlds fall. Burns what it takes and lets special forces lead.",
  };
  F.metrics = [["pressure", "Recent losses (pressure)"], ["momentum", "Recent gains (momentum)"], ["share", "Share of the galaxy"], ["threatened", "Its worlds being liberated"], ["lost", "Lost worlds it remembers"],
    ["owned", "Worlds it holds"], ["borders", "Its worlds next to an opponent"], ["junctions", "Its supply chokepoints"], ["offensives", "Attacks it has under way"], ["underattack", "Attacks against its worlds"],
    ["zone", "Its worlds inside its own zone"], ["waysin", "Open ways into its zone"], ["sites", "Its points of interest standing"], ["building", "Points of interest it is building"], ["razing", "Cities and sites it is razing"], ["orders", "Major Orders against it"], ["seaf", "SEAF regiments on its front"], ["parts", "Separate pieces of its territory"]];
  const metricName = new Map(F.metrics);
  const MOST = 2.5e9;

  // "pressure>=2" as { metric, op, value }
  F.readTrigger = (when) => {
    const m = /^\s*(\w+)\s*(>=|<=)\s*(\S+)\s*$/.exec(String(when));
    return m && metricName.has(m[1]) && Number.isFinite(Number(m[3])) ? { metric: m[1], op: m[2], value: Number(m[3]) } : null;
  };
  const triggerText = (t) => { const r = F.readTrigger(t.when); return r ? `${metricName.get(r.metric)} ${r.op === ">=" ? "at least" : "at most"} ${r.metric === "share" ? `${Math.round(r.value * 1000) / 10}%` : r.value}` : String(t.when); };

  // ---- what doctrines hold and stages may change: [path, label, neutral value, limits]

  const TEN = { min: 0, max: 10 }, rows = (block, list, limit = TEN) => list.map(([k, label, d = 1, own = limit]) => [`${block}.${k}`, label, d, own]);
  const lever = (name) => rows(name, [["base", "Everywhere"], ["front", "Front worlds"], ["threatened", "Worlds being liberated"], ["rear", "Rear worlds"], ["value", "Valuable worlds"], ["outpost", "Outposts"], ["perPressure", "Added per recent loss", 0, {}], ["perMomentum", "Added per recent gain", 0, {}]], { min: 0 });
  const PACE = { min: .2, max: 3 };
  const TUNING = [
    ["Attack and defense", null, [["aggression", "Attack strength", 1, { min: 0, above: true }], ["defense", "Defense strength", 1, { min: 0, above: true }], ["aggressionPerPressure", "Attack added per recent loss", 0, {}], ["aggressionPerMomentum", "Attack added per recent gain", 0, {}], ["retaliationPerPressure", "Counterattacks added per recent loss", 0, {}]]],
    ["Tempo", "Multiplies how often it does each of these. 1 changes nothing.", [...rows("tactics", [["invasions", "Invasions of Super Earth worlds"], ["enemyWars", "Attacks on other enemies"], ["retaliation", "Counterattacks"], ["operationSpeed", "Speed of its attacks"], ["lastStandOwned", "Last stand below this many worlds", 0, { min: 0, max: 511, int: true }], ["lastStandBoost", "Last stand strength", 0, { min: 0, max: 3 }]], PACE), ["counter.chance", "Chance to answer a defeat", 1, TEN]]],
    ["Targets", "How much each kind of world draws its attacks.", rows("targets", [["recent", "Lost lately"], ["taker", "Held by whoever took its worlds"], ["consolidate", "Next to two or more of its worlds"], ["seaf", "With SEAF regiments"], ["sites", "With someone else's points of interest", 0], ["weakest", "Weakly held", 0], ["value", "Valuable", 0], ["cut", "Chokepoints", 0], ["hub", "Many supply lines", 0], ["damaged", "Damaged", 0], ["focus", "Near its attacks", 0], ["spread", "Away from its attacks", 0], ["supported", "Well supported by its worlds", 0], ["isolated", "Cut off from friends", 0], ["hard", "Strongly held", 0]], { min: 0 })],
    ["Goals it chooses", "Multiplies how much it wants each kind of goal. 0 never chooses it. Its own zone (Gloom, Void or Automaton Airspace) is only chosen above 0.", rows("goals", [["capture", "Taking worlds"], ["hold", "Holding worlds"], ["sector", "Whole sectors"], ["share", "A share of the galaxy"], ["eliminate", "Eliminating a rival"], ["raze", "Razing cities and sites"], ["join", "Joining its territories"], ["closeWay", "Closing a way in"], ["breakSeaf", "Breaking SEAF regiments"], ["fortify", "Fortifying a world"], ["zone", "Creating its zone", 0]])],
    ["Goals and Major Orders", "Multiplies how it chases its goals and answers Major Orders.", rows("pursuit", [["reach", "Reach toward goals"], ["tempo", "Tempo toward goals"], ["extra", "Extra attacks for goals"], ["hold", "Holding goal worlds"], ["respond", "Chance to answer an order"], ["digIn", "Answers by digging in"], ["pushBack", "Answers by pushing back"], ["diversion", "Answers with a diversion"], ["assault", "Answers with an assault"]])],
    ["Its zone", "Multiplies how the Gloom, the Void or the Automaton Airspace forms, spreads and holds.", rows("zones", [["seed", "Chance to form"], ["spread", "Chance to spread"], ["hold", "Strength of its worlds"], ["approach", "Attacks on worlds beside it"]])],
    ["Building points of interest", "Multiplies how it builds and which sites it prefers. The share of the limit is how much of the campaign's site limit it uses.", rows("construction", [["rate", "How often"], ["speed", "How fast", 1, { min: .1, max: 10 }], ["limit", "Share of the limit", 1, { min: 0, max: 1 }], ["front", "On the front, to attack"], ["fortify", "On the front, to defend"], ["rear", "Behind the front"], ["zone", "Inside its zone"], ["lore", "Lore sites"]])],
    ["Razing", "Multiplies the chance that it burns down what it finds on a world it takes.", rows("razing", [["cities", "Cities"], ["sites", "Points of interest"], ["haste", "How soon", 1, { min: .1, max: 10 }]])],
    ["Special forces", "Multiplies how often special forces lead its attacks and move between its worlds.", rows("forces", [["elite", "Lead attacks"], ["move", "Move"], ["spread", "Stay on both worlds"]])],
    ["Remaking worlds", "Multiplies the chance that it remakes a world it takes, and that this spreads.", rows("worlds", [["convert", "Remake a world"], ["chain", "Spread to the next world"]])],
    ["Regeneration", "Multiplies how fast its worlds recover, by where they are.", lever("regen")],
    ["Resistance", "Multiplies how hard its worlds are to liberate, by where they are.", lever("resistance")],
    ["Limits", "Regeneration and resistance multipliers stay between these.", [["min", "Lowest", .25, { min: 0, above: true }], ["max", "Highest", 4, { min: 0, above: true }]]],
  ];
  const RULES = TUNING.flatMap(([, , list]) => list), RULE = new Map(RULES.map((r) => [r[0], r])), GROUP = new Map(TUNING.flatMap(([title, , list]) => list.map(([path]) => [path, title])));
  const ruleName = (path) => `${GROUP.get(path)}: ${RULE.get(path)[1]}`;
  // Every number a stage changes, as [path, value].
  F.changes = (tuning) => Object.entries(GWA.isObject(tuning) ? tuning : {}).flatMap(([k, v]) => GWA.isObject(v) ? Object.entries(v).map(([q, x]) => [`${k}.${q}`, x]) : [[k, v]]);
  // A value as the stage has it: its own, or its doctrine's, or neutral.
  F.valueOf = (x, path) => [GWA.get(x.tuning || {}, path), GWA.get(D.strategies.doctrines[x.doctrine] || {}, path), RULE.get(path)[2]].find((v) => v !== undefined && v !== null);
  F.marks = (x) => { const v = (path) => F.valueOf(x, path); return [["zone", v("goals.zone") > 0], ["burns", Math.max(v("razing.cities"), v("razing.sites")) >= 1.3], ["builds", v("construction.rate") * v("construction.speed") >= 1.5]].filter(([, on]) => on).map(([name]) => name); };
  // The campaign rule a habit does nothing without; DirectorStrategyHabits.NeedText says the same in the game.
  const NEEDS = [[/^goals\.zone$/, ["Dynamic Faction Priorities", "the zone rules"]], [/^goals\./, "Dynamic Faction Priorities"], [/^zones\.|^construction\.zone$/, "the zone rules"], [/^razing\.cities$/, "City Razing"], [/^razing\.sites$/, "Razing points of interest"], [/^razing\./, "City Razing or Razing points of interest"],
    [/^construction\./, "Enemy construction"], [/^forces\.(move|spread)$/, "Sub-faction movement"], [/^worlds\./, "Conquest environments"]];
  F.needs = (paths) => [...new Set(paths.flatMap((p) => (NEEDS.find(([re]) => re.test(p)) || [])[1] || []))];

  F.stage = (id, name) => ({ id, name, doctrine: "none", posture: "balanced", minHours: 24, maxHours: 72, transitionHours: 6, lockHours: 6, next: [], triggers: [] });
  F.fresh = (taken) => {
    const id = GWA.freeId("new-profile", taken), hold = F.stage("hold", "Hold"), attack = F.stage("attack", "Attack");
    Object.assign(hold, { doctrine: "consolidation", posture: "defensive", next: [{ stage: "attack", weight: 1 }] });
    Object.assign(attack, { doctrine: "aggressive", posture: "aggressive", next: [{ stage: "hold", weight: 1 }] });
    return { id, name: "New profile", description: "", start: "hold", stages: [hold, attack] };
  };

  F.profileProblems = (p) => {
    const out = [], err = (msg) => out.push({ level: "error", id: p.id, msg: `${p.name || p.id}: ${msg}` }), warn = (msg) => out.push({ level: "warn", id: p.id, msg: `${p.name || p.id}: ${msg}` });
    const id = GWA.idProblem(p.id || "");
    if (id) err(`its id ${id}`);
    const text = (v, max, what) => { const bad = GWA.textProblem(v === undefined ? "" : v, max, false); if (bad) err(`${what} ${bad}`); };
    text(p.name, 40, "the name"); text(p.description, 200, "the description");
    if (!p.name) warn("it has no name");
    const stages = Array.isArray(p.stages) ? p.stages : [];
    if (stages.length < 1 || stages.length > 16) { err("it needs 1 to 16 stages"); return out; }
    const ids = stages.map((s) => s.id);
    if (new Set(ids).size !== ids.length || ids.some((s) => GWA.idProblem(s || ""))) err("its stages need ids of their own");
    if (p.start !== undefined && !ids.includes(p.start)) err("choose the stage it starts with");
    for (const s of stages) {
      const who = `stage ${s.name || s.id}`, H = (k, d) => s[k] === undefined || s[k] === null ? d : s[k];
      text(s.name, 32, `the name of ${who}`);
      if (!D.doctrines.includes(s.doctrine || "none")) err(`${who} has an unknown doctrine`);
      if (!F.postures.some(([x]) => x === (s.posture || "none"))) err(`${who} has an unknown posture`);
      const min = H("minHours", 24), max = H("maxHours", 72), move = H("transitionHours", 6), lock = H("lockHours", 6);
      if (!(min > 0)) err(`${who} must last longer than 0 hours`);
      else if (!(max >= min)) err(`${who} has a longest time below its shortest`);
      else if (max > MOST) err(`${who} lasts too long`);
      if (!(move >= 0 && move <= MOST) || !(lock >= 0 && lock <= MOST)) err(`${who} has a transition or trigger wait below 0`);
      text(s.report, 120, `the war report of ${who}`);
      if (s.tuning !== undefined && s.tuning !== null && !GWA.isObject(s.tuning)) err(`${who} has habits the game cannot read`);
      for (const [path, v] of F.changes(s.tuning)) {
        if (path === "counter.anyFront" && typeof v === "boolean") continue;
        const bad = RULE.has(path) ? GWA.numberProblem(v, RULE.get(path)[3]) : "is not a habit the game knows";
        if (bad) err(`${who}, ${RULE.has(path) ? ruleName(path) : path}: ${bad}`);
      }
      if (!(F.valueOf(s, "max") >= F.valueOf(s, "min"))) err(`${who} has a highest limit below its lowest`);
      for (const n of s.next || []) {
        if (!ids.includes(n.stage)) err(`${who} leads to a stage that does not exist`);
        if (n.weight !== undefined && !(n.weight >= 0)) err(`${who} has a weight below 0`);
      }
      for (const t of s.triggers || []) { if (!F.readTrigger(t.when)) err(`${who} has a trigger the game cannot read (${t.when})`); if (!ids.includes(t.goto)) err(`${who} has a trigger to a stage that does not exist`); }
    }
    const reach = new Set([p.start || ids[0]]);
    for (let grew = true; grew;) { grew = false; for (const s of stages) if (reach.has(s.id)) for (const to of [...(s.next || []).filter((n) => n.weight !== 0).map((n) => n.stage), ...(s.triggers || []).map((t) => t.goto)]) if (!reach.has(to)) { reach.add(to); grew = true; } }
    for (const s of stages) if (!reach.has(s.id)) warn(`nothing leads to stage ${s.name || s.id}`);
    return out;
  };

  // ---- the diagram: stages in a row, what follows above, triggers below

  F.flow = (p, chosen, pick) => {
    const NS = "http://www.w3.org/2000/svg", s = (tag, a, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); e.append(...kids); return e; };
    const W = 170, GAP = 46, H = 74, n = p.stages.length, width = n * W + (n + 1) * GAP, far = Math.max(1, n - 1), lift = 34 + 22 * Math.min(far, 5), height = H + lift * 2, top = lift;
    const at = new Map(p.stages.map((x, i) => [x.id, GAP + i * (W + GAP)]));
    const svg = s("svg", { viewBox: `0 0 ${width} ${height}`, class: "flow", role: "img", "aria-label": "How the stages lead to each other", style: `min-width:${Math.min(width, 140 * n + 60)}px;max-width:${width}px` });
    svg.append(s("defs", {}, ...[["n", "#ffe710"], ["t", "#8d9097"]].map(([id, c]) => s("marker", { id: "arrow-" + id, viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: "auto" }, s("path", { d: "M0 0 8 4 0 8z", fill: c })))));
    const edge = (from, to, below, label) => {
      if (!at.has(from) || !at.has(to)) return;
      const a = at.get(from), b = at.get(to), y = below ? top + H : top, dir = below ? 1 : -1;
      const steps = Math.round(Math.abs(b - a) / (W + GAP)), bend = 16 + 22 * Math.min(Math.max(steps, 1), 5);
      const x1 = a + W * (b > a ? .72 : b < a ? .28 : .3), x2 = b + W * (b > a ? .36 : b < a ? .64 : .7);
      svg.append(s("path", { d: `M${x1} ${y}C${x1} ${y + dir * bend * 1.25} ${x2} ${y + dir * bend * 1.25} ${x2} ${y + dir * 2}`, fill: "none", stroke: below ? "#8d9097" : "#ffe710", "stroke-width": 1.6, "stroke-dasharray": below ? "5 4" : "none", "marker-end": `url(#arrow-${below ? "t" : "n"})` }, s("title", {}, label)));
    };
    for (const x of p.stages) {
      const next = (x.next || []).filter((e) => e.weight !== 0), total = next.reduce((t, e) => t + (e.weight === undefined ? 1 : e.weight), 0);
      for (const e of next) edge(x.id, e.stage, false, `${Math.round(100 * (e.weight === undefined ? 1 : e.weight) / total)}% of the time`);
      for (const t of x.triggers || []) edge(x.id, t.goto, true, triggerText(t));
    }
    const short = (t) => t.length > 20 ? t.slice(0, 19) + "\u2026" : t;
    p.stages.forEach((x, i) => {
      const g = s("g", { style: "cursor:pointer" }, s("rect", { x: at.get(x.id), y: top, width: W, height: H, fill: i === chosen ? "#33363c" : "#1d1f23", stroke: x.id === (p.start || p.stages[0].id) ? "#ffe710" : "#4a4d54", "stroke-width": 2 }),
        s("text", { x: at.get(x.id) + 11, y: top + 24, "font-size": 15, "font-weight": 700 }, short(x.name || x.id)),
        s("text", { x: at.get(x.id) + 11, y: top + 44, "font-size": 12.5, style: "fill:#b6b8bd" }, short(`${(F.doctrines.find(([d]) => d === (x.doctrine || "none")) || ["", x.doctrine])[1]}`)),
        s("text", { x: at.get(x.id) + 11, y: top + 62, "font-size": 12, style: "fill:#ffe710" }, F.marks(x).join(", ")));
      g.addEventListener("click", () => pick(i));
      svg.append(g);
    });
    return svg;
  };

  // ---- the editor. touch() runs before a change: the Behaviour tool uses it to copy a built-in profile into the file.

  F.editor = (app, p, touch = () => {}, rename = null) => {
    const { h, group } = GWA.ui, on = (fn) => (x) => { touch(); fn(x); }, act = (fn) => () => app.edit(() => { touch(); fn(); });
    const at = Math.min(app.view.stage || 0, p.stages.length - 1), stageList = p.stages.map((s) => [s.id, s.name || s.id]);
    const open = (i) => app.show((v) => { v.stage = i; });
    const x = p.stages[at];
    const list = (key) => { if (!Array.isArray(x[key])) x[key] = []; return x[key]; };
    const hours = (label, key, fallback, help, above) => app.number({ label, value: x[key] === undefined || x[key] === null ? fallback : x[key], unit: "war hours", limit: { min: 0, above, max: MOST }, help, set: on((v) => { x[key] = v; }) });
    const total = (x.next || []).reduce((t, e) => t + (e.weight === undefined ? 1 : e.weight), 0);
    return [
      group("Profile", h("div.fields", {},
        app.text({ label: "Name", value: p.name, max: 40, check: (v) => GWA.textProblem(v, 40, false), set: on((v) => { p.name = v.trim(); if (rename) rename(p); }) }),
        app.select({ label: "Starts with", value: p.start === undefined ? p.stages[0].id : p.start, options: stageList, set: on((v) => { p.start = v; }) }),
        app.text({ label: "Description", value: p.description, long: true, rows: 2, max: 200, check: (v) => GWA.textProblem(v, 200, false), help: "Shown where the profile is chosen in the game.", set: on((v) => { p.description = v.trim(); }) }))),
      group("Stages", h("p", {}, "The faction moves from stage to stage. Yellow arrows are what may follow when a stage ends. Dashed arrows are triggers that end it early. Yellow words mark stages that work toward a zone, burn or build. Choose a stage to edit it."),
        h("div", { style: "overflow-x:auto", "data-scroll": "flow" }, F.flow(p, at, open)),
        h("div.row", {}, p.stages.map((s, i) => app.button(s.name || s.id, () => open(i), { pressed: i === at })),
          p.stages.length < 16 ? app.button("Add stage", () => { app.edit(() => { touch(); const id = GWA.freeId("stage", p.stages.map((s) => s.id)); p.stages.push(F.stage(id, `Stage ${p.stages.length + 1}`)); }); open(p.stages.length - 1); }) : null)),
      h("section.group", {}, h("div.item-head", {}, h("strong", {}, x.name || x.id),
        app.button("Move left", act(() => { p.start = p.start === undefined ? p.stages[0].id : p.start; p.stages.splice(at - 1, 0, p.stages.splice(at, 1)[0]); app.view.stage = at - 1; }), { disabled: at === 0 }),
        app.button("Move right", act(() => { p.start = p.start === undefined ? p.stages[0].id : p.start; p.stages.splice(at + 1, 0, p.stages.splice(at, 1)[0]); app.view.stage = at + 1; }), { disabled: at === p.stages.length - 1 }),
        app.button("Remove stage", act(() => {
          p.stages.splice(at, 1);
          for (const s of p.stages) { if (s.next) s.next = s.next.filter((n) => n.stage !== x.id); if (s.triggers) s.triggers = s.triggers.filter((t) => t.goto !== x.id); }
          if (p.start === x.id) p.start = p.stages[0].id;
          app.view.stage = Math.max(0, at - 1);
        }), { cls: ".danger", disabled: p.stages.length === 1 })),
      h("div.fields", {},
        app.text({ label: "Stage name", value: x.name, max: 32, check: (v) => GWA.textProblem(v, 32, false), set: on((v) => { x.name = v.trim(); }) }),
        app.select({ label: "Doctrine", value: x.doctrine || "none", options: F.doctrines, help: F.about[x.doctrine || "none"], set: on((v) => { x.doctrine = v; }) }),
        app.select({ label: "Posture", value: x.posture || "none", options: F.postures, help: "How hard it attacks and defends during the stage.", set: on((v) => { x.posture = v; }) }),
        hours("Lasts at least", "minHours", 24, null, true), hours("Lasts at most", "maxHours", 72, null, true),
        hours("Change over", "transitionHours", 6, "How long the move into this stage takes."), hours("Triggers wait", "lockHours", 6, "No trigger ends the stage before this."),
        app.text({ label: "War report", value: x.report || "", max: 120, check: (v) => GWA.textProblem(v, 120, false), help: "What War Developments says when the stage begins. {faction} becomes the enemy's name. Empty: the usual words.", set: on((v) => { if (v.trim()) x.report = v.trim(); else delete x.report; }) })),
      habits(),
      h("h4", {}, "What may follow"),
      (x.next || []).length ? null : h("p.help", {}, "Nothing follows. The stage starts again unless a trigger ends it."),
      (x.next || []).map((n, i) => h("div.tree-row", {}, app.select({ label: "Stage", value: n.stage, options: stageList, set: on((v) => { x.next[i].stage = v; }) }),
        app.number({ label: "Weight", value: n.weight === undefined ? 1 : n.weight, limit: { min: 0 }, unit: total > 0 ? `${Math.round(100 * (n.weight === undefined ? 1 : n.weight) / total)}%` : "", set: on((v) => { x.next[i].weight = v; }) }),
        app.button("Remove", act(() => x.next.splice(i, 1)), { cls: ".danger" }))),
      h("div.row", {}, app.button("Add a next stage", act(() => list("next").push({ stage: (p.stages.find((s) => s.id !== x.id && !(x.next || []).some((n) => n.stage === s.id)) || p.stages[0]).id, weight: 1 })))),
      h("h4", {}, "Triggers"), h("p.help", {}, "Checked in order. The first one that holds moves the faction to its stage."),
      (x.triggers || []).map((t, i) => {
        const r = F.readTrigger(t.when) || { metric: "pressure", op: ">=", value: 1 }, put = (more) => { const q = { ...r, ...more }; x.triggers[i].when = `${q.metric}${q.op}${q.value}`; };
        return h("div.tree-row", {}, app.select({ label: "When", value: r.metric, options: F.metrics, set: on((v) => put({ metric: v, ...((v === "share") !== (r.metric === "share") ? { value: v === "share" ? 0.1 : 1 } : {}) })) }),
          app.select({ label: "Is", value: r.op, options: [[">=", "at least"], ["<=", "at most"]], set: on((v) => put({ op: v })) }),
          app.number({ label: "Value", value: r.value, scale: r.metric === "share" ? 100 : undefined, unit: r.metric === "share" ? "%" : "", set: on((v) => put({ value: v })) }),
          app.select({ label: "Go to", value: t.goto, options: stageList, set: on((v) => { x.triggers[i].goto = v; }) }),
          app.button("Remove", act(() => x.triggers.splice(i, 1)), { cls: ".danger" }));
      }),
      h("div.row", {}, app.button("Add trigger", act(() => list("triggers").push({ when: "pressure>=2", goto: (p.stages.find((s) => s.id !== x.id) || x).id }))))),
    ];

    // What the stage changes of its doctrine, and a list to add another value from.
    function habits() {
      const own = F.changes(x.tuning).filter(([path]) => RULE.has(path)), has = new Set(own.map(([path]) => path)), base = (path) => F.valueOf({ doctrine: x.doctrine }, path);
      const put = (path, v) => {
        if (!GWA.isObject(x.tuning)) x.tuning = {};
        GWA.set(x.tuning, path, v);
        for (const k of Object.keys(x.tuning)) if (GWA.isObject(x.tuning[k]) && !Object.keys(x.tuning[k]).length) delete x.tuning[k];
        if (!Object.keys(x.tuning).length) delete x.tuning;
      };
      const needs = F.needs(own.map(([path]) => path));
      return [h("h4", {}, "Habits"), h("p.help", {}, own.length ? "What this stage changes of its doctrine." : "This stage follows its doctrine. Add a habit to make it differ."),
        h("div", { style: "display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:0 22px" }, own.map(([path, v]) => h("div.tree-row", {}, app.number({ label: ruleName(path), value: v, limit: RULE.get(path)[3], help: `Doctrine: ${base(path)}`, set: on((n) => put(path, n)) }),
          app.button("Remove", act(() => put(path, undefined)), { cls: ".danger" })))),
        h("div.fields", {}, app.select({ label: "Add a habit", value: "", options: [["", "Choose"], ...RULES.filter(([path]) => !has.has(path)).map(([path]) => [path, ruleName(path)])], set: on((path) => { if (path) put(path, base(path)); }) })),
        needs.length ? h("p.help", {}, `In the campaign these habits need: ${needs.join(", ")}.`) : null];
    }
  };

  F.problems = (doc) => {
    const out = [], err = (id, msg) => out.push({ level: "error", id, msg });
    if (!doc.profiles.length && !Object.keys(doc.doctrines || {}).length && doc.halfLifeHours === undefined) out.push({ level: "warn", id: null, msg: "Nothing is added or changed yet" });
    if (doc.halfLifeHours !== undefined && !(doc.halfLifeHours > 0)) err("doctrines", "The memory of losses and gains must be longer than 0 hours");
    const seen = new Set();
    for (const p of doc.profiles) {
      if (seen.has(p.id)) err(p.id, `${p.name || p.id}: another profile uses the id ${p.id}`);
      seen.add(p.id);
      if (!p.remove) out.push(...F.profileProblems(p));
    }
    if (D.strategies.profiles.length + doc.profiles.filter((p) => !p.remove && !D.strategies.profiles.some((b) => b.id === p.id)).length > 128) err(null, "The game shows at most 128 profiles");
    for (const [name, own] of Object.entries(doc.doctrines || {})) {
      if (!D.strategies.doctrines[name]) { err("d:" + name, `${name} is not a doctrine`); continue; }
      for (const [path, label, , limit] of RULES) { const v = GWA.get(own, path); if (v === undefined || v === null) continue; const bad = GWA.numberProblem(v, limit); if (bad) err("d:" + name, `${cap(name)}, ${label}: ${bad}`); }
      const all = { min: .25, max: 4, ...D.strategies.doctrines[name], ...own };
      if (!(all.max >= all.min)) err("d:" + name, `${cap(name)}: the highest limit is below the lowest`);
    }
    return out;
  };

  GWA.tools.profile = {
    file: "strategies", fixed: "strategies.json", blank: () => ({ profiles: [] }), problems: F.problems,
    done: "Put it in userdata\\architect and restart the game.",
    open(file) {
      if (!GWA.isObject(file)) throw new Error("This is not a strategies.json file.");
      if (GWA.isObject(file.war) && Array.isArray(file.war.planets)) {
        const own = GWA.get(file, "war.dynamics.profiles") || [];
        if (!own.length) throw new Error("This campaign has no profiles of its own.");
        return { doc: { profiles: GWA.clone(own) }, note: `Took ${GWA.plural(own.length, "profile")} from the campaign.` };
      }
      if (typeof file.id === "string" && Array.isArray(file.stages)) return { doc: { profiles: [GWA.clone(file)] } };
      const list = file.profiles === undefined ? [] : file.profiles;
      if ((file.profiles === undefined && file.doctrines === undefined && file.halfLifeHours === undefined) || !Array.isArray(list) || list.some((p) => !GWA.isObject(p) || typeof p.id !== "string" || (!p.remove && !Array.isArray(p.stages)))) throw new Error("This is not a strategies.json file.");
      return { doc: { ...GWA.clone(file), profiles: GWA.clone(list) } };
    },
    build(doc) { const out = GWA.clone(doc); if (out.doctrines && !Object.keys(out.doctrines).length) delete out.doctrines; return out; },
    go(p, app) { if (p.id) { app.view.at = p.id; app.view.stage = 0; } },

    render(doc, app) {
      const { h, group } = GWA.ui, v = app.view, built = new Map(D.strategies.profiles.map((p) => [p.id, p])), own = new Map(doc.profiles.map((p) => [p.id, p]));
      const valid = (id) => id && (own.has(id) || built.has(id) || id === "doctrines" || (id.startsWith("d:") && D.strategies.doctrines[id.slice(2)]));
      if (!valid(v.at)) v.at = doc.profiles.length ? doc.profiles[0].id : D.strategies.profiles[0].id;
      const pick = (id) => () => app.show((w) => { w.at = id; w.stage = 0; });
      const row = (id, name, note) => h("button", { type: "button", "aria-pressed": String(v.at === id), "data-k": "p:" + id, onclick: pick(id) }, name, note ? h("small", {}, note) : null);
      const add = (p) => { app.edit(() => doc.profiles.push(p)); pick(p.id)(); };
      const taken = () => [...built.keys(), ...own.keys()];
      const side = h("div.side-list", { "data-scroll": "profiles" }, app.button("New profile", () => add(F.fresh(taken())), { cls: ".primary" }),
        h("h3", {}, "In this file"), doc.profiles.length ? doc.profiles.map((p) => row(p.id, p.name || (built.get(p.id) || p).name || p.id, p.remove ? "removed" : built.has(p.id) ? "changed" : "new")) : h("p.help", {}, "Nothing yet."),
        h("h3", {}, "Built in"), D.strategies.profiles.filter((p) => !own.has(p.id)).map((p) => row(p.id, p.name)),
        h("h3", {}, "Advanced, doctrine tuning"), row("doctrines", "Memory", doc.halfLifeHours !== undefined ? "changed" : null), Object.keys(D.strategies.doctrines).map((d) => row("d:" + d, cap(d), doc.doctrines && doc.doctrines[d] ? "changed" : null)));
      return h("div.with-list", {}, side, h("div", {}, v.at === "doctrines" ? memory() : v.at.startsWith("d:") ? doctrine(v.at.slice(2)) : profile(v.at)));

      function profile(id) {
        const mine = own.get(id), base = built.get(id), p = mine && !mine.remove ? mine : GWA.clone(base || mine);
        const head = h("div.group", {}, h("div.item-head", {}, h("strong", {}, p.name || id), h("span.help", {}, base ? mine ? mine.remove ? "Built in, removed" : "Built in, changed" : "Built in" : "New profile")),
          h("div.row", {}, app.button("Make a copy", () => { const name = `${(p.name || id).slice(0, 38)} 2`; add({ ...GWA.clone(p), id: GWA.freeId(name, taken()), name }); }),
            base && !(mine && mine.remove) ? app.button("Remove from the game", () => app.edit(() => { doc.profiles = doc.profiles.filter((x) => x.id !== id); doc.profiles.push({ id, remove: true }); }), { cls: ".danger" }) : null,
            base && mine ? app.button("As built in", () => app.edit(() => { doc.profiles = doc.profiles.filter((x) => x.id !== id); })) : null,
            base ? null : app.button("Delete", () => app.edit(() => { doc.profiles = doc.profiles.filter((x) => x.id !== id); }), { cls: ".danger" })),
          base ? h("p.help", {}, "Changing this profile replaces the built-in one. A campaign that already uses it keeps the copy in its save.")
            : app.text({ label: "Id", value: id, max: 32, check: GWA.idProblem, required: true, help: "Campaigns remember the profile by this.", set: (x) => { mine.id = x.trim(); app.view.at = mine.id; } }));
        if (mine && mine.remove) return [head, group("", h("p", {}, "This profile is taken out of the lists in the game."))];
        return [head, F.editor(app, p, () => { if (!doc.profiles.some((x) => x.id === p.id)) doc.profiles.push(p); }, base ? null : (x) => { x.id = app.view.at = GWA.renamedId(x.id, x.name, taken()); })];
      }
      function memory() {
        return group("Memory of losses and gains", h("p", {}, "Recent losses (pressure) and recent gains (momentum) fade by half over this time. Every profile and doctrine uses it."),
          h("div.fields", {}, app.number({ label: "Fades by half in", value: doc.halfLifeHours === undefined ? D.strategies.halfLifeHours : doc.halfLifeHours, unit: "war hours", limit: { min: 0, above: true }, set: (x) => { if (x === D.strategies.halfLifeHours) delete doc.halfLifeHours; else doc.halfLifeHours = x; } })));
      }
      function doctrine(name) {
        const base = D.strategies.doctrines[name], mine = (doc.doctrines || {})[name] || {};
        const put = (path, d) => (x) => {
          if (!doc.doctrines) doc.doctrines = {};
          const at = doc.doctrines[name] || (doc.doctrines[name] = {}), normal = GWA.get(base, path);
          GWA.set(at, path, x === (normal === undefined ? d : normal) ? undefined : x);
          for (const k of Object.keys(at)) if (GWA.isObject(at[k]) && !Object.keys(at[k]).length) delete at[k];
          if (!Object.keys(at).length) delete doc.doctrines[name];
        };
        return [h("div.group", {}, h("div.item-head", {}, h("strong", {}, cap(name)), Object.keys(mine).length ? app.button("As built in", () => app.edit(() => { delete doc.doctrines[name]; })) : null), h("p", {}, F.about[name]),
          h("p.help", {}, "Every campaign on this installation uses these values wherever the doctrine is chosen.")),
        TUNING.map(([title, help, list]) => group(title, help ? h("p.help", {}, help) : null, h("div.fields", {}, list.map(([path, label, d, limit]) => {
          const b = GWA.get(base, path), normal = b === undefined ? d : b, m = GWA.get(mine, path);
          return app.number({ label, value: m === undefined ? normal : m, limit, help: m !== undefined && m !== normal ? `Built in: ${normal}` : null, set: put(path, d) });
        }))))];
      }
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
