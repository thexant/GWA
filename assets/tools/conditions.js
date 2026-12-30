"use strict";
// Victory, defeat and draw conditions, and when a scripted order starts: the text the game keeps (DirectorCondition), a tree
// of it, and the controls to build one.
(function (root) {
  const GWA = root.GWA, D = GWA.data;
  const C = GWA.conditions = {};
  C.COUNTERS = { liberated: "planets liberated", defended: "invasions defended", lost: "planets lost to enemies", missions: "missions that moved the war", missionswon: "missions won", earthfell: "times Super Earth fell", earthretaken: "times Super Earth was retaken", eliminated: "enemies eliminated", poi: "strategic facilities taken", objectives: "objectives completed", kills: "enemies killed", kills2: "Terminids killed", kills3: "Automatons killed", kills4: "Illuminate killed", samples: "samples collected" };
  C.GROUPS = { all: "All of these (AND)", any: "Any of these (OR)", atleast: "At least N of these", none: "None of these (NOT)" };
  // leaf: [label, starting numbers]
  C.LEAVES = {
    all: ["Every enemy driven out", []], elim: ["Enemy eliminated", [2]], share: ["Super Earth holds at least a share", [700]], under: ["Super Earth holds under a share", [300]], planets: ["Super Earth holds at least N planets", [200]], fewer: ["Super Earth holds fewer than N planets", [100]],
    planet: ["Super Earth holds planet", [0]], lostplanet: ["An enemy holds planet", [0]], sector: ["Super Earth holds a whole sector", [0]], sectors: ["Super Earth holds N whole sectors", [10]], fshare: ["An enemy holds at least a share", [2, 300]], alive: ["Enemy still holds planets", [2]], elimcount: ["Enemies eliminated (of those at the start)", [1]],
    earthfallen: ["Super Earth is fallen", []], earth: ["Super Earth fallen (hours in total)", [48]], obj: ["Objectives complete", ["all"]], warhours: ["War hours since the goals were set", [168]], deadline: ["Real-world deadline passed", []], count: ["Campaign record", ["missionswon", 10]],
  };
  const WHOLE = (v, min, max) => { if (!/^\d+$/.test(v)) return null; const n = Number(v); return n >= min && n <= max ? n : null; };
  const RANGES = { elim: [2, 4], alive: [2, 4], share: [1, 1000], under: [1, 1000], planets: [1, 10000], fewer: [1, 10000], planet: [0, 10000], lostplanet: [0, 10000], sector: [0, 10000], sectors: [1, 1000], elimcount: [1, 3], earth: [1, 10000], warhours: [1, 100000] };

  C.parse = (text) => {
    if (typeof text !== "string" || !text.length) throw new Error("it is empty");
    if (text.length > 600) throw new Error("it is longer than 600 characters");
    let at = 0;
    const token = () => { const start = at; while (at < text.length && !"(),".includes(text[at])) at++; return text.slice(start, at); };
    const close = () => { if (text[at] !== ")") throw new Error("a bracket is missing"); at++; };
    const node = () => {
      const word = token(), parts = word.split(":"), opens = text[at] === "(", bad = () => new Error(`${word || "an empty part"} is not known`);
      if (parts[0] === "for") { const hours = parts.length === 2 ? WHOLE(parts[1], 1, 10000) : null; if (hours === null || !opens) throw bad(); at++; const inner = node(); close(); if (inner.hours) throw new Error("a held time is inside another"); inner.hours = hours; return inner; }
      if (opens) {
        const op = { all: "all", and: "all", any: "any", or: "any", atleast: "atleast", none: "none", not: "none" }[parts[0]], n = op === "atleast" ? WHOLE(parts[1] || "", 1, 24) : null;
        if (!op || parts.length !== (op === "atleast" ? 2 : 1) || (op === "atleast" && n === null)) throw bad();
        const g = { group: op, kids: [], hours: 0 };
        if (op === "atleast") g.n = n;
        at++;
        for (;;) { g.kids.push(node()); if (text[at] === ",") { at++; continue; } close(); return g; }
      }
      const kind = parts[0], args = parts.slice(1);
      if (!C.LEAVES[kind]) throw bad();
      const leaf = (values) => { if (values.some((v) => v === null)) throw bad(); return { kind, args: values, hours: 0 }; };
      if (["all", "earthfallen", "deadline"].includes(kind)) { if (args.length) throw bad(); return leaf([]); }
      if (kind === "obj") { if (args.length !== 1) throw bad(); return leaf([args[0] === "all" ? "all" : WHOLE(args[0], 1, 8)]); }
      if (kind === "fshare") { if (args.length !== 2) throw bad(); return leaf([WHOLE(args[0], 2, 4), WHOLE(args[1], 1, 1000)]); }
      if (kind === "count") { if (args.length !== 2 || !D.counters.includes(args[0])) throw bad(); return leaf([args[0], WHOLE(args[1], 1, 1000000)]); }
      if (args.length !== 1) throw bad();
      return leaf([WHOLE(args[0], ...RANGES[kind])]);
    };
    const tree = node();
    if (at !== text.length) throw new Error(`${text.slice(at, at + 20)} does not belong there`);
    return tree;
  };
  C.text = (n) => { const core = n.group ? `${n.group}${n.group === "atleast" ? ":" + n.n : ""}(${n.kids.map(C.text).join(",")})` : [n.kind, ...n.args].join(":"); return n.hours ? `for:${n.hours}(${core})` : core; };
  const nodes = (n) => [n, ...(n.kids || []).flatMap(nodes)], depth = (n) => 1 + Math.max(0, ...(n.kids || []).map(depth));

  // null when the text is good. exists(planet) tells whether the map has a planet.
  C.problem = (text, exists = () => true) => {
    let tree;
    try { tree = C.parse(text); } catch (e) { return e.message; }
    if (nodes(tree).length > 24) return "it has more than 24 parts";
    if (depth(tree) > 4) return "it is nested more than 4 deep";
    for (const n of nodes(tree)) {
      if (["planet", "lostplanet", "sector"].includes(n.kind) && !exists(n.args[0])) return `planet ${n.args[0]} is not on the map`;
      if (n.group === "atleast" && n.n > n.kids.length) return `it asks for ${n.n} of ${n.kids.length} conditions`;
    }
    return null;
  };

  // Whether a condition is already met at the first hour. war: { holds(faction), total, owner(planet), sectorOf(planet), sectors: [[planets], ...], fallen }
  C.metAtStart = (text, war) => {
    const share = (f) => war.holds(f) / Math.max(1, war.total) * 1000, whole = (list) => list.every((i) => war.owner(i) === 1);
    const leaf = { all: () => [2, 3, 4].every((f) => !war.holds(f)), elim: ([f]) => !war.holds(f), alive: ([f]) => war.holds(f) > 0, share: ([p]) => share(1) >= p, under: ([p]) => share(1) < p, planets: ([n]) => war.holds(1) >= n, fewer: ([n]) => war.holds(1) < n, planet: ([i]) => war.owner(i) === 1, lostplanet: ([i]) => war.owner(i) > 1,
      sector: ([i]) => whole(war.sectorOf(i)), sectors: ([n]) => war.sectors.filter(whole).length >= n, fshare: ([f, p]) => share(f) >= p, earthfallen: () => war.fallen };
    const met = (n) => { if (n.hours) return false; if (!n.group) return leaf[n.kind] ? leaf[n.kind](n.args) : false; const yes = n.kids.filter(met).length; return { all: yes === n.kids.length, any: yes > 0, none: yes === 0, atleast: yes >= n.n }[n.group]; };
    try { return met(C.parse(text)); } catch { return false; }
  };

  // A sentence for a condition, for the review page.
  C.describe = (text, name = (i) => `planet ${i}`, sector = (i) => `planet ${i}'s sector`) => {
    let tree;
    try { tree = C.parse(text); } catch { return text; }
    const F = (f) => GWA.owners[f], P = (p) => `${p / 10}%`;
    const leaf = { all: () => "every enemy is driven out", elim: ([f]) => `the ${F(f)} are eliminated`, share: ([p]) => `Super Earth holds at least ${P(p)} of the galaxy`, under: ([p]) => `Super Earth holds less than ${P(p)} of the galaxy`, planets: ([n]) => `Super Earth holds at least ${n} planets`, fewer: ([n]) => `Super Earth holds fewer than ${n} planets`,
      planet: ([i]) => `Super Earth holds ${name(i)}`, lostplanet: ([i]) => `an enemy holds ${name(i)}`, sector: ([i]) => `Super Earth holds all of ${sector(i)}`, sectors: ([n]) => `Super Earth holds ${n} whole sectors`, fshare: ([f, p]) => `the ${F(f)} hold at least ${P(p)} of the galaxy`, alive: ([f]) => `the ${F(f)} still hold planets`, elimcount: ([n]) => `${GWA.plural(n, "enemy", "enemies")} of the starting ones are eliminated`,
      earthfallen: () => "Super Earth is fallen", earth: ([h]) => `Super Earth has been fallen for ${GWA.plural(h, "hour")} in total`, obj: ([n]) => n === "all" ? "every objective is complete" : `${GWA.plural(n, "objective")} are complete`, warhours: ([h]) => `${GWA.plural(h, "war hour")} have passed`, deadline: () => "the real-world deadline has passed", count: ([k, n]) => `${C.COUNTERS[k]} reach ${n}` };
    const say = (n, inner) => {
      let s;
      if (n.group) { const kids = n.kids.map((k) => say(k, true)); s = n.group === "all" ? kids.join(" and ") : n.group === "any" ? kids.join(" or ") : n.group === "none" ? `none of these is true (${kids.join("; ")})` : `at least ${n.n} of these ${n.n === 1 ? "is" : "are"} true (${kids.join("; ")})`; if (inner && kids.length > 1 && (n.group === "all" || n.group === "any")) s = `(${s})`; } else s = leaf[n.kind](n.args);
      return n.hours ? `${s}, for ${GWA.plural(n.hours, "war hour")} without a break` : s;
    };
    return say(tree, false);
  };

  // ---- the builder. o: { text, set(text or null), planets: [{ i, name, sector }], first: what a new one starts as }

  C.editor = (app, o) => {
    const { h } = GWA.ui;
    if (!o.text) return h("div.row", {}, app.button("Add a condition", () => app.edit(() => o.set(o.first || "any(all)"))));
    let tree;
    try { tree = C.parse(o.text); } catch (e) { return h("div", {}, app.text({ label: "Condition text", value: o.text, long: true, max: 600, check: C.problem, set: (t) => o.set(t.trim()) }), app.button("Remove", () => app.edit(() => o.set(null)), { cls: ".danger" })); }
    const save = () => o.set(C.text(tree)), act = (fn) => () => app.edit(() => { fn(); save(); }), on = (fn) => (v) => { fn(v); save(); };
    const count = nodes(tree).length;
    const sectors = new Map();
    for (const p of o.planets) if (!sectors.has(p.sector)) sectors.set(p.sector, p.i);
    const kinds = [{ group: "Conditions", options: Object.entries(C.LEAVES).map(([k, [label]]) => ["l:" + k, label]) }, { group: "Groups", options: Object.entries(C.GROUPS).map(([k, label]) => ["g:" + k, label]) }];
    const fresh = (kind) => ({ kind, args: ["planet", "lostplanet", "sector"].includes(kind) ? [(o.planets.find((p) => p.i !== 0) || { i: 0 }).i] : [...C.LEAVES[kind][1]], hours: 0 });
    const enemies = [2, 3, 4].map((f) => [f, GWA.owners[f]]);
    const row = (n, parent, level) => {
      const arg = (i, label, extra = {}) => app.number({ label, value: n.args[i], limit: { min: (RANGES[n.kind] || [1])[0], max: (RANGES[n.kind] || [1, 1000])[1], int: true }, set: on((v) => { n.args[i] = v; }), ...extra });
      const enemy = (i) => app.select({ label: "Enemy", value: n.args[i], options: enemies, set: on((v) => { n.args[i] = v; }) });
      const share = (i) => app.number({ label: "Share of the galaxy", value: n.args[i], scale: .1, unit: "%", limit: { min: 1, max: 1000, int: true }, set: on((v) => { n.args[i] = Math.round(v); }) });
      const parts = n.group ? [n.group === "atleast" ? app.number({ label: "How many", value: n.n, limit: { min: 1, max: Math.max(1, n.kids.length), int: true }, set: on((v) => { n.n = v; }) }) : null]
        : { elim: () => enemy(0), alive: () => enemy(0), share: () => share(0), under: () => share(0), fshare: () => [enemy(0), share(1)], planets: () => arg(0, "Planets"), fewer: () => arg(0, "Planets"), sectors: () => arg(0, "Sectors"), elimcount: () => arg(0, "Enemies"), earth: () => arg(0, "War hours"), warhours: () => arg(0, "War hours"),
          planet: () => app.planet({ label: "Planet", value: n.args[0], list: o.planets, set: on((v) => { n.args[0] = v; }) }), lostplanet: () => app.planet({ label: "Planet", value: n.args[0], list: o.planets, set: on((v) => { n.args[0] = v; }) }),
          sector: () => app.select({ label: "Sector", value: sectors.get((o.planets.find((p) => p.i === n.args[0]) || {}).sector), options: [...sectors].sort((a, b) => a[0].localeCompare(b[0])).map(([s, i]) => [i, s]), set: on((v) => { n.args[0] = v; }) }),
          obj: () => app.select({ label: "How many", value: n.args[0], options: [["all", "All of them"], ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, String(i)])], set: on((v) => { n.args[0] = v; }) }),
          count: () => [app.select({ label: "Record", value: n.args[0], options: D.counters.map((k) => [k, C.COUNTERS[k] || k]), set: on((v) => { n.args[0] = v; }) }), app.number({ label: "Reaches", value: n.args[1], limit: { min: 1, max: 1000000, int: true }, set: on((v) => { n.args[1] = v; }) })] }[n.kind]?.();
      const change = (v) => {
        const [type, k] = [v.slice(0, 1), v.slice(2)], next = type === "l" ? fresh(k) : { group: k, kids: n.kids || [{ ...n, hours: 0 }], hours: 0, ...(k === "atleast" ? { n: 1 } : {}) };
        next.hours = n.hours;
        for (const key of Object.keys(n)) delete n[key];
        Object.assign(n, next);
      };
      return h("div", {}, h("div.tree-row", {}, app.select({ label: parent ? "Condition" : "When", value: (n.group ? "g:" + n.group : "l:" + n.kind), options: kinds, set: on(change) }), parts,
        app.number({ label: "Held for", value: n.hours || null, unit: "war hours", placeholder: "at once", empty: 0, limit: { min: 0, max: 10000, int: true }, set: on((v) => { n.hours = v || 0; }) }),
        app.button("Remove", act(() => { if (parent) { parent.kids.splice(parent.kids.indexOf(n), 1); if (parent.group === "atleast") parent.n = Math.min(parent.n, Math.max(1, parent.kids.length)); } }), { cls: ".danger", disabled: parent ? parent.kids.length === 1 : true })),
      n.group ? h("div.tree", {}, n.kids.map((k) => row(k, n, level + 1)), level < 3 && count < 24 ? h("div.row", {}, app.button("Add condition", act(() => n.kids.push(fresh("all"))))) : null) : null);
    };
    const bad = C.problem(o.text, (i) => o.planets.some((p) => p.i === i));
    return h("div", {}, row(tree, null, 0), bad ? h("p.wrong", {}, `This condition will not do: ${bad}.`) : null, h("div.row", {}, app.button("Remove the condition", () => app.edit(() => o.set(null)), { cls: ".danger" })));
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
