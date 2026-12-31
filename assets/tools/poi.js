"use strict";
// POI Type Creator: poi-types.json, the types added to or changed from the built-in list (DirectorPoiTypes, DirectorPoiLevers).
(function (root) {
  const GWA = root.GWA, D = GWA.data;
  const BUILT = new Map(D.poi.types.map((t) => [t.id, t]));
  const LEVERS = new Map(D.poiLevers.map((l) => [l.id, l]));
  const FACTIONS = [2, 3, 4];
  const P = GWA.poi = {};
  P.KNOWN = ["id", "name", "category", "origin", "native", "placement", "names", "words", "description", "effects", "build"];

  // A type as the game sees it: the built-in values under the file's own.
  P.whole = (t) => ({ ...(BUILT.get(t.id) || { name: "", category: "lore", origin: 0, names: [], words: [], description: "", effects: [] }), ...t });
  // The map styles whose card can have a picture.
  P.pictured = (style) => D.poiStyles.some((s) => s.id === style) && style !== "plain" && style !== "gateway";
  P.blank = () => ({ types: [] });
  P.newType = (doc, name) => ({ id: GWA.freeId(name, [...BUILT.keys(), ...doc.types.map((t) => t.id)]), name, category: "strategic", origin: 0, native: { style: "factory" }, placement: { 1: 1, 2: 1, 3: 1, 4: 1 }, names: ["{word} Site"], words: ["Alpha", "Bravo"], description: "", effects: [] });

  const SCOPES = { planet: "on its planet", links: "on its planet and the worlds linked to it", sector: "in its whole sector", global: "everywhere" };
  const WHEN = { held: "", always: "", superEarth: " while Super Earth holds it", enemy: " while an enemy holds it", present: ", whoever holds it" };
  P.effectText = (e) => {
    const lever = LEVERS.get(e.lever), label = lever ? lever.label : e.lever;
    const side = { holder: "its holder's ", origin: "its builder's ", enemy: "enemy ", superEarth: "Super Earth's " }[e.on] || "";
    const when = WHEN[e.when] === undefined ? Array.isArray(e.when) ? ` while held by ${e.when.map((o) => GWA.owners[o]).join(" or ")}` : "" : WHEN[e.when];
    if (lever && lever.kind === "Seaf") return `${e.value ? "SEAF allies join missions" : "No SEAF allies join missions"} ${SCOPES[e.scope] || ""}${when}.`;
    if (lever && lever.kind === "Weather") return `No natural hazards or severe weather in missions ${SCOPES.planet}${when}.`;
    if (lever && lever.kind === "EnemyType") return `${(D.types.find((t) => t.id === e.value) || { name: "A special force" }).name} appear in missions ${SCOPES[e.scope] || ""}${when}.`;
    if (lever && lever.kind === "NativeEffect") return `${(D.effects.find((x) => x.id === e.value) || { name: `Game effect ${e.value}` }).name} applies in missions ${SCOPES[e.scope] || ""}${when}.`;
    if (lever && lever.kind === "Share") return `Ships in orbit refuel at ${Math.round(e.value * 1000) / 10}% of the drydock rate ${SCOPES[e.scope] || ""}${when}.`;
    const percent = Math.round((e.value - 1) * 1000) / 10;
    const amount = percent === 0 ? "no change to" : `${percent > 0 ? "+" : "\u2212"}${Math.abs(percent)}%`;
    const target = lever && lever.kind === "Faction" ? ` for ${e.target === "holder" || !e.target ? "its holder" : e.target === "origin" ? "its builder" : `the ${GWA.owners[e.target]}`}` : "";
    return `${amount} ${side}${label}${target}${lever && lever.kind === "Faction" ? "" : ` ${SCOPES[e.scope] || ""}`}${when}.`;
  };

  P.problems = (doc) => {
    const out = [], err = (id, msg) => out.push({ level: "error", id, msg }), warn = (id, msg) => out.push({ level: "warn", id, msg });
    if (!doc.types.length && !doc.limits) warn(null, "Nothing is added or changed yet");
    if (doc.limits) {
      const { min, max } = { ...D.poi.limits, ...doc.limits };
      if (!(min > 0) || !(max >= min)) err(null, "Combined limits: the lowest must be above 0 and the highest at least as high");
    }
    const seen = new Set();
    for (const own of doc.types) {
      const t = P.whole(own), who = t.name || own.id;
      if (GWA.idProblem(own.id || "")) err(own.id, `${who}: the id ${GWA.idProblem(own.id || "")}`);
      if (seen.has(own.id)) err(own.id, `${who}: another type uses the id ${own.id}`);
      seen.add(own.id);
      if (own.remove) { if (!BUILT.has(own.id)) err(own.id, `${who}: only a built-in type can be removed`); continue; }
      const name = GWA.nameProblem(t.name);
      if (name) err(own.id, `${own.id}: the name ${name}`);
      if (!["lore", "strategic"].includes(t.category)) err(own.id, `${who}: choose Strategic or Lore`);
      if (GWA.textProblem(t.description || "", 200)) err(own.id, `${who}: the description ${GWA.textProblem(t.description || "", 200)}`);
      if (t.native && (t.native.style !== undefined ? !D.poiStyles.some((s) => s.id === t.native.style) : !D.effects.some((x) => x.place && x.id === t.native.effect))) err(own.id, `${who}: choose how it looks on the galaxy map`);
      if (t.native && t.native.picture !== undefined && !(P.pictured(t.native.style) && D.poiPictures.list.some((p) => p.id === t.native.picture))) err(own.id, `${who}: choose another card picture`);
      for (const [o, w] of Object.entries(t.placement || {})) if (!(w >= 0)) err(own.id, `${who}: the placement weight for ${GWA.owners[o]} must be 0 or more`);
      for (const n of t.names || []) if (GWA.nameProblem(n)) err(own.id, `${who}: the name pattern "${n}" ${GWA.nameProblem(n)}`);
      for (const w of t.words || []) if (GWA.nameProblem(w) || w.length > 24) err(own.id, `${who}: the word "${w}" ${GWA.nameProblem(w) || "is longer than 24 characters"}`);
      if ((t.names || []).some((n) => n.includes("{word}")) && !(t.words || []).length) err(own.id, `${who}: its names use {word}, so it needs words`);
      const longest = Math.max(0, ...(t.words || []).map((w) => w.length));
      for (const n of t.names || []) if (n.includes("{word}") && n.length - 6 + longest > 40) err(own.id, `${who}: the name pattern "${n}" gets longer than 40 characters`);
      if (t.build) {
        if (!Array.isArray(t.build.factions) || t.build.factions.some((f) => !FACTIONS.includes(f))) err(own.id, `${who}: choose which enemies build it`);
        if (!D.poiRoles.includes(t.build.role || "any")) err(own.id, `${who}: choose where enemies build it`);
        if (t.build.weight !== undefined && !(t.build.weight > 0)) err(own.id, `${who}: its construction weight must be above 0`);
      }
      (t.effects || []).forEach((e, n) => {
        const where = `${who}, effect ${n + 1}`, lever = LEVERS.get(e.lever);
        if (!lever) { warn(own.id, `${where}: ${e.lever} is not known, so it does nothing`); return; }
        if (typeof e.value !== "number" || !Number.isFinite(e.value)) { err(own.id, `${where}: needs a value`); return; }
        if (lever.kind === "Planet" || lever.kind === "Faction") { if (!(e.value > 0)) err(own.id, `${where}: the change must leave something above 0%`); }
        if (lever.kind === "Share" && !(e.value > 0 && e.value <= 1)) err(own.id, `${where}: the refuelling rate must be above 0% and at most 100%`);
        if (lever.kind === "EnemyType" && !D.types.some((x) => x.id === e.value)) err(own.id, `${where}: choose a force`);
        if (lever.kind === "NativeEffect" && !D.effects.some((x) => x.id === e.value)) err(own.id, `${where}: the game effect ${e.value} cannot be used`);
        if (Array.isArray(e.when) ? e.when.some((o) => !(o >= 1 && o <= 4)) : !["held", "always", "superEarth", "enemy", "lost", "present"].includes(e.when || "always")) err(own.id, `${where}: choose when it works`);
        if ((lever.kind === "Weather") !== (e.when === "present") || lever.kind === "Weather" && (e.value !== 1 || (e.scope || "planet") !== "planet")) err(own.id, `${where}: calm weather works on its own planet, whoever holds it, and nothing else does`);
        if (!["any", "holder", "origin", "superEarth", "enemy"].includes(e.on || "any")) err(own.id, `${where}: choose which worlds it works on`);
        if (lever.kind === "Seaf" && e.value !== 0 && e.value !== 1) err(own.id, `${where}: choose whether SEAF allies join`);
        if (!SCOPES[e.scope || "planet"]) err(own.id, `${where}: choose where it works`);
      });
      if (t.category === "lore" && (t.effects || []).length) warn(own.id, `${who}: is a Lore type but has effects`);
      if (t.category === "strategic" && !(t.effects || []).length) warn(own.id, `${who}: is a Strategic type without effects`);
    }
    return out;
  };

  GWA.tools.poi = {
    file: "poi-types", fixed: "poi-types.json", blank: P.blank, problems: P.problems,
    done: "Put it in userdata\\architect and restart the game.",
    open(file) {
      if (!GWA.isObject(file) || (file.types !== undefined && !Array.isArray(file.types)) || (file.types === undefined && !GWA.isObject(file.limits)) || (file.types || []).some((t) => !GWA.isObject(t) || typeof t.id !== "string")) throw new Error("This is not a poi-types.json file.");
      return { doc: { ...GWA.clone(file), types: GWA.clone(file.types || []) } };
    },
    build: (doc) => GWA.clone(doc),
    go(p, app) { if (p.id) app.view.at = p.id; },

    render(doc, app) {
      const { h, group } = GWA.ui, v = app.view;
      const own = new Map(doc.types.map((t) => [t.id, t]));
      const all = [...BUILT.keys(), ...doc.types.map((t) => t.id).filter((id) => !BUILT.has(id))];
      if (!v.at || !all.includes(v.at)) v.at = doc.types.length ? doc.types[0].id : all[0];
      const row = (id) => { const t = P.whole(own.get(id) || { id }); return h("button", { type: "button", "aria-pressed": String(v.at === id), "data-k": "t:" + id, onclick: () => app.show((w) => { w.at = id; }) }, t.name || id, own.has(id) ? h("small", {}, own.get(id).remove ? "removed" : BUILT.has(id) ? "changed" : "new") : null); };
      const mine = all.filter((id) => own.has(id)), rest = all.filter((id) => !own.has(id));
      const list = h("div.side-list", { "data-scroll": "types" },
        app.button("New type", () => { let t; app.edit(() => { t = P.newType(doc, "New Site"); doc.types.push(t); }); app.show((w) => { w.at = t.id; }); }, { cls: ".primary" }),
        h("h3", {}, "In this file"), mine.length ? mine.map(row) : h("p.help", {}, "Nothing yet."),
        ["strategic", "lore"].map((c) => [h("h3", {}, c === "lore" ? "Built in, Lore" : "Built in, Strategic"), rest.filter((id) => (BUILT.get(id).category || "lore") === c).map(row)]),
        h("h3", {}, "Shared"), h("button", { type: "button", "aria-pressed": String(v.at === "limits"), onclick: () => app.show((w) => { w.limits = !w.limits; }) }, "Combined limits"));
      return h("div.with-list", {}, list, h("div", {}, v.limits ? limits(doc, app) : null, editor(doc, app, v.at, own.get(v.at))));
    },
  };

  function limits(doc, app) {
    const { h, group } = GWA.ui, now = { ...D.poi.limits, ...(doc.limits || {}) };
    const set = (k) => (x) => { doc.limits = { ...now, [k]: x }; };
    return group("Combined limits", h("p", {}, "However many points of interest change the same value, the total stays between these."), h("div.fields", {},
      app.number({ label: "Lowest", value: now.min, scale: 100, unit: "%", limit: { min: 0, above: true }, set: set("min") }), app.number({ label: "Highest", value: now.max, scale: 100, unit: "%", limit: { min: now.min }, set: set("max") })),
    doc.limits ? h("div.row", {}, app.button("As built in", () => app.edit(() => { delete doc.limits; }))) : null);
  }

  function editor(doc, app, id, own) {
    const { h, group } = GWA.ui, t = P.whole(own || { id }), built = BUILT.get(id);
    // The first change to a built-in type adds it to the file; only the changed fields are written.
    const set = (field) => (value) => {
      let at = doc.types.find((x) => x.id === id);
      if (!at) { at = { id }; doc.types.push(at); }
      if (value === undefined || (built && GWA.equal(value, built[field] === undefined ? null : built[field]))) delete at[field]; else at[field] = value;
      if (built && Object.keys(at).length === 1) doc.types.splice(doc.types.indexOf(at), 1);
    };
    const head = h("div.group", {}, h("div.item-head", {}, h("strong", {}, t.name || id), h("span.help", {}, built ? own ? own.remove ? "Built in, removed" : "Built in, changed" : "Built in" : "New type")),
      h("div.row", {}, built && !(own && own.remove) ? app.button("Remove from the game", () => app.edit(() => { doc.types = doc.types.filter((x) => x.id !== id); doc.types.push({ id, remove: true }); }), { cls: ".danger" }) : null,
        built && own ? app.button("As built in", () => app.edit(() => { doc.types = doc.types.filter((x) => x.id !== id); })) : null,
        app.button("Make a copy", () => { const name = (t.name.slice(0, 38) + " 2"), copy = { ...GWA.clone(t), id: GWA.freeId(name, [...BUILT.keys(), ...doc.types.map((x) => x.id)]), name }; app.edit(() => doc.types.push(copy)); app.show((w) => { w.at = copy.id; }); }),
        built ? null : app.button("Delete", () => app.edit(() => { doc.types = doc.types.filter((x) => x.id !== id); }), { cls: ".danger" })));
    if (own && own.remove) return [head, group("", h("p", {}, "This type is taken out of the game: it is no longer placed, and campaigns that already have one keep the marker without its effects."))];
    const native = t.native === undefined || t.native === null ? "factory" : GWA.isObject(t.native) ? t.native.effect !== undefined && t.native.effect !== null ? "effect" : t.native.style : "none";
    const build = t.build || { factions: t.origin >= 2 ? [t.origin] : [], role: "any", weight: 1 };
    const lines = (text) => text.split("\n").map((x) => x.trim()).filter(Boolean);
    return [head,
      group("What it is", h("div.fields", {},
        app.text({ label: "Name", value: t.name, max: 40, check: GWA.nameProblem, required: true, set: (x) => { set("name")(x.trim()); const at = doc.types.find((y) => y.id === id); if (!built) app.view.at = at.id = GWA.renamedId(id, x.trim(), [...BUILT.keys(), ...doc.types.map((y) => y.id)]); } }),
        built ? null : app.text({ label: "Id", value: id, max: 32, check: GWA.idProblem, required: true, help: "Campaigns remember the type by this. Do not change it once you play with it.", set: (x) => { const at = doc.types.find((y) => y.id === id); at.id = x.trim(); app.view.at = at.id; } }),
        app.select({ label: "Kind", value: t.category || "lore", options: [["strategic", "Strategic (has effects)"], ["lore", "Lore (no effect)"]], set: set("category") }),
        app.select({ label: "Built by", value: t.origin || 0, options: [[0, "Whoever holds the planet when it appears"], ...[1, 2, 3, 4].map((o) => [o, GWA.owners[o]])], help: "Its effects work only while its builder holds it.", set: set("origin") }),
        app.text({ label: "Description", value: t.description, long: true, max: 200, check: (x) => GWA.textProblem(x, 200), set: (x) => set("description")(x.trim()) }))),
      group("Names", h("div.fields", {},
        app.text({ label: "Name patterns, one per line", value: (t.names || []).join("\n"), long: true, rows: 5, help: "{word} becomes one of the words.", set: (x) => set("names")(lines(x)) }),
        app.text({ label: "Words, one per line", value: (t.words || []).join("\n"), long: true, rows: 5, set: (x) => set("words")(lines(x)) })),
      h("div.sample", {}, [0, 1, 2, 3].map((n) => { const names = t.names || [], words = t.words || []; return names.length ? h("span", {}, names[n % names.length].replace("{word}", words.length ? words[(n * 3) % words.length] : "")) : null; }))),
      group("Where it appears", h("p.help", {}, "How often random placement picks this type on worlds each side holds, compared with the other types. 0 keeps it off those worlds."),
        h("div.fields", {}, [1, 2, 3, 4].map((o) => app.number({ label: GWA.owners[o], value: t.placement ? t.placement[o] || 0 : 1, limit: { min: 0 }, set: (x) => set("placement")({ ...(t.placement || { 1: 1, 2: 1, 3: 1, 4: 1 }), [o]: x }) })))),
      group("On the galaxy map", h("div.fields", {},
        app.select({ label: "Card", value: native, none: "Planet card only", options: [["none", "Planet card only"], ...D.poiStyles.map((s) => [s.id, s.label]), ["effect", "Another game effect"]], help: "The game's own marker it looks like on the war table.", set: (x) => set("native")(x === "none" ? false : x === "effect" ? { effect: D.effects.find((e) => e.place).id } : { style: x, ...(t.native && t.native.picture && P.pictured(x) ? { picture: t.native.picture } : {}) }) }),
        native === "effect" ? app.select({ label: "Game effect", value: t.native.effect, options: D.effects.filter((e) => e.place).map((e) => [e.id, `${e.name} (${e.id})`]), set: (x) => set("native")({ effect: x }) }) : null,
        P.pictured(native) ? app.picture({ key: id, value: t.native && t.native.picture, own: null, usual: "the card's own", reset: "Use the card's own", set: (x) => set("native")({ style: native, ...(x ? { picture: x } : {}) }) }) : null)),
      effects(app, t, set("effects")),
      group("Enemy construction", app.several({ label: "Enemies that build it themselves", value: build.factions || [], options: FACTIONS.map((f) => [f, GWA.owners[f]]), help: "Used while enemy construction is on in the campaign.", set: (x) => set("build")({ ...build, factions: x }) }),
        (build.factions || []).length ? h("div.fields", {},
          app.select({ label: "Where", value: build.role || "any", options: [["any", "Anywhere"], ["front", "On the front, to attack"], ["fortify", "On the front, to defend"], ["rear", "Behind the front"]], set: (x) => set("build")({ ...build, role: x }) }),
          app.number({ label: "Weight", value: build.weight === undefined ? 1 : build.weight, limit: { min: 0, above: true }, help: "Compared with the other types it can build.", set: (x) => set("build")({ ...build, weight: x }) })) : null)];
  }

  function effects(app, t, set) {
    const { h, group } = GWA.ui, list = t.effects || [];
    const change = (n, more) => set(list.map((e, k) => k === n ? Object.fromEntries(Object.entries({ ...e, ...more }).filter(([, x]) => x !== undefined)) : e));
    const levers = [["Planet", "War on the planet"], ["Faction", "The faction"], ["Share", "Battle Fleet"]].map(([kind, label]) => ({ group: label, options: D.poiLevers.filter((l) => l.kind === kind).map((l) => [l.id, l.label[0].toUpperCase() + l.label.slice(1)]) }));
    levers.push({ group: "In missions", options: D.poiLevers.filter((l) => l.kind !== "Planet" && l.kind !== "Faction" && l.kind !== "Share").map((l) => [l.id, l.label[0].toUpperCase() + l.label.slice(1)]) });
    const start = (id) => { const l = LEVERS.get(id); if (l.kind === "Weather") return { when: "present", lever: id, scope: "planet", value: 1 }; return { when: "held", lever: id, scope: "planet", value: l.kind === "Seaf" ? 1 : l.kind === "EnemyType" ? D.types[0].id : l.kind === "NativeEffect" ? D.effects.find((e) => e.place).id : l.kind === "Share" ? 0.5 : 1.25, ...(l.kind === "Faction" ? { scope: undefined, target: "holder" } : l.kind === "Planet" || l.kind === "Share" ? { on: "any" } : {}) }; };
    return group("Effects", list.length ? null : h("p", {}, "No effects."), list.map((e, n) => {
      const l = LEVERS.get(e.lever), kind = l ? l.kind : "";
      const when = Array.isArray(e.when) ? "owners" : e.when || "held";
      return h("div.item", {}, h("div.item-head", {}, h("strong", {}, P.effectText(e)), app.button("Remove", () => app.edit(() => set(list.filter((x, k) => k !== n))), { cls: ".danger" })), h("div.fields", {},
        app.select({ label: "What changes", value: e.lever, options: levers, set: (x) => set(list.map((y, k) => k === n ? Object.fromEntries(Object.entries({ ...start(x), ...(LEVERS.get(x).kind === "Weather" || e.when === "present" ? {} : { when: e.when || "held" }) }).filter(([, z]) => z !== undefined)) : y)) }),
        kind === "Planet" || kind === "Faction" ? app.number({ label: "Strength", value: e.value, scale: 100, unit: "%", limit: { min: 0, above: true }, help: "100% changes nothing, 125% is a quarter more.", set: (x) => change(n, { value: x }) }) : null,
        kind === "Share" ? app.number({ label: "Refuelling rate", value: e.value, scale: 100, unit: "%", limit: { min: 0, above: true, max: 1 }, help: "100% is as fast as a drydock. Where several reach a world, only the strongest counts.", set: (x) => change(n, { value: x }) }) : null,
        kind === "Seaf" ? app.select({ label: "SEAF allies", value: e.value, options: [[1, "Join missions"], [0, "Stay away"]], set: (x) => change(n, { value: x }) }) : null,
        kind === "EnemyType" ? app.select({ label: "Force", value: e.value, options: FACTIONS.map((f) => ({ group: GWA.owners[f], options: D.types.filter((x) => x.faction === f).map((x) => [x.id, x.name]) })), set: (x) => change(n, { value: x }) }) : null,
        kind === "NativeEffect" ? app.select({ label: "Game effect", value: e.value, options: D.effects.map((x) => [x.id, x.name.startsWith("game effect") ? `Unnamed (${x.id})` : `${x.name} (${x.id})`]), set: (x) => change(n, { value: x }) }) : null,
        kind === "Faction" ? app.select({ label: "For", value: e.target || "holder", options: [["holder", "Whoever holds it"], ["origin", "Its builder"], ...FACTIONS.map((f) => [f, `The ${GWA.owners[f]}`])], set: (x) => change(n, { target: x }) })
          : kind === "Weather" ? null : app.select({ label: "Where", value: e.scope || "planet", options: [["planet", "Its planet"], ["links", "Its planet and linked worlds"], ["sector", "Its sector"], ["global", "Everywhere"]], set: (x) => change(n, { scope: x }) }),
        kind === "Planet" || kind === "Share" ? app.select({ label: "Which worlds there", value: e.on || "any", options: [["any", "All of them"], ["holder", "Those its holder holds"], ["origin", "Those its builder holds"], ["superEarth", "Super Earth's"], ["enemy", "Enemy worlds"]], set: (x) => change(n, { on: x }) }) : null,
        kind === "Weather" ? null : app.select({ label: "When", value: when, options: [["held", "While its builder holds it"], ["superEarth", "Only if Super Earth holds it"], ["enemy", "Only if an enemy holds it"], ...(["always", "owners"].includes(when) ? [[when, when === "always" ? "Always" : "Chosen holders"]] : [])], set: (x) => change(n, { when: x === "owners" ? e.when : x }) })));
    }), h("div.row", {}, app.button("Add effect", () => app.edit(() => set([...list, Object.fromEntries(Object.entries(start("resistance")).filter(([, x]) => x !== undefined))])))));
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
