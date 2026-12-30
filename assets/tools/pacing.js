"use strict";
// Pacing Preset Creator: pacing-presets.json (DirectorPacingPresets), and the pacing controls the Settings and Scenario
// Creators use.
(function (root) {
  const GWA = root.GWA, D = GWA.data;
  const P = GWA.pacing = {};
  const RANGE = new Map(D.pacingFields.map((f) => [f.key, f])), FIELD = new Map(GWA.paceFields.map((f) => [f.key, f]));
  const BUILT = D.pacing.presets, STYLE = 7;
  const META = ["title", "targetHours", "victory", "name", "description"];
  P.PRESETS = D.pacing.order.map((id) => [id, BUILT[id].title]);
  P.styleKeys = GWA.paceFields.filter((f) => f.group === STYLE).map((f) => f.key);

  // Every value of a preset: its own over the shared play style over the game's defaults.
  P.full = (own, profile = D.pacing.profile) => ({ ...Object.fromEntries(D.pacingFields.map((f) => [f.key, f.def])), ...profile, ...Object.fromEntries(Object.entries(own).filter(([k]) => RANGE.has(k))) });
  // What a campaign keeps in its save for a preset.
  P.forCampaign = (id) => { const preset = BUILT[id], full = P.full(preset); return { name: id, victory: preset.victory || "all", ...full }; };

  const VICTORY = [["all", "Drive out every enemy"], ["elim:2", "Eliminate the Terminids"], ["elim:3", "Eliminate the Automatons"], ["elim:4", "Eliminate the Illuminate"], ["share:750", "Hold 75% of the galaxy"], ["share:900", "Hold 90% of the galaxy"], ["rand", "A random goal"], ["off", "No end to the war"]];
  P.victoryOk = (text) => text === "off" || text === "rand" || (typeof text === "string" && text.length > 0 && text.split(",").every((part) => {
    const m = /^(all|obj:all)$|^(elim|share|obj|earth|lose):(\d+)$/.exec(part);
    if (!m) return false;
    if (m[1]) return true;
    const [low, high] = { elim: [2, 4], share: [1, 1000], obj: [1, 8], earth: [1, 1000], lose: [1, 1000] }[m[2]], n = Number(m[3]);
    return n >= low && n <= high;
  }));

  // Problems of a set of values, as [label text]. full holds every key.
  P.valueProblems = (values, full) => {
    const out = [];
    for (const [k, v] of Object.entries(values)) {
      if (META.includes(k)) continue;
      const f = RANGE.get(k);
      if (!f) { out.push(`the game does not know the value ${k}`); continue; }
      const bad = GWA.numberProblem(v, f);
      if (bad) out.push(`${FIELD.has(k) ? FIELD.get(k).label : k} ${bad}`);
    }
    if (!D.speeds.includes(full.ship)) out.push("the ship-time speed is not one the game has");
    if (full.invmax < full.invmin) out.push("the longest defense window is below the shortest");
    if (full.warmax < full.warmin) out.push("the longest enemy war is below the shortest");
    if (full.st + full.sa + full.si > 260) out.push("the starting fronts take more than 260 planets");
    if (values.victory !== undefined && !P.victoryOk(values.victory)) out.push("the victory condition is not one the game reads");
    return out;
  };

  // The controls for one group of values. get(key) is the shown value, put(key) the setter, base(key) the value to compare with.
  P.controls = (app, group, { get, put, base }) => {
    const { h } = GWA.ui;
    return h("div.fields", {}, GWA.paceFields.filter((f) => f.group === group).map((f) => {
      const v = get(f.key), was = base ? base(f.key) : undefined, changed = was !== undefined && was !== v;
      const help = [f.help, changed ? `Was ${f.kind === "speed" ? GWA.speedLabel(was) : f.kind === "bool" ? was ? "on" : "off" : was}.` : ""].filter(Boolean).join(" ") || null;
      if (f.kind === "speed") return app.select({ label: f.label, value: v, options: D.speeds.map((s) => [s, GWA.speedLabel(s)]), help, set: put(f.key) });
      if (f.kind === "bool") return app.check({ label: f.label, value: v === 1, help, set: (x) => put(f.key)(x ? 1 : 0) });
      if (f.kind === "seafmode") return app.select({ label: f.label, value: v, options: [[0, "Automatic"], [1, "Always present"], [2, "Never present"]], help, set: put(f.key) });
      return app.number({ label: f.label, value: v, unit: f.unit === "x" ? "\u00d7" : f.unit, limit: RANGE.get(f.key), help, set: put(f.key) });
    }));
  };

  const order = (doc) => doc.order || D.pacing.order;
  P.problems = (doc) => {
    const out = [], err = (id, msg) => out.push({ level: "error", id, msg });
    if (!Object.keys(doc.presets).length && !doc.order && !doc.profile) out.push({ level: "warn", id: null, msg: "Nothing is added or changed yet" });
    const style = { ...D.pacing.profile, ...(doc.profile || {}) };
    if (doc.profile) for (const bad of P.valueProblems(doc.profile, P.full({}, style))) err("style", `Your play style: ${bad}`);
    if (!order(doc).length) err(null, "At least one preset must stay in the list");
    if (new Set(order(doc)).size !== order(doc).length) err(null, "A preset is listed twice");
    for (const id of order(doc)) {
      const preset = { ...(BUILT[id] || {}), ...(doc.presets[id] || {}) }, who = preset.title || id;
      if (!BUILT[id] && !doc.presets[id]) { err(null, `${id} is listed but has no values`); continue; }
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(id) || ["classic", "custom", "balanced"].includes(id.toLowerCase())) err(id, `${who}: the id ${id} cannot be used`);
      if (preset.title !== undefined && (GWA.nameProblem(preset.title) || /[:,]/.test(preset.title))) err(id, `${who}: the title ${GWA.nameProblem(preset.title) || "uses : or ,"}`);
      const hours = preset.targetHours;
      if (!Array.isArray(hours) || hours.length !== 2 || !(hours[0] > 0) || !(hours[1] >= hours[0])) err(id, `${who}: give its hours of play, the longest at least the shortest`);
      for (const bad of P.valueProblems(doc.presets[id] || {}, P.full(preset, style))) err(id, `${who}: ${bad}`);
    }
    for (const id of Object.keys(doc.presets)) if (!order(doc).includes(id)) out.push({ level: "warn", id, msg: `${doc.presets[id].title || id} is not listed, so the game does not show it` });
    return out;
  };

  GWA.tools.pacing = {
    file: "pacing-presets", fixed: "pacing-presets.json", blank: () => ({ presets: {} }), problems: P.problems,
    done: "Put it in userdata\\architect and restart the game.",
    open(file) {
      if (!GWA.isObject(file) || !(GWA.isObject(file.presets) || Array.isArray(file.order) || GWA.isObject(file.profile)) || (file.presets !== undefined && (!GWA.isObject(file.presets) || Object.values(file.presets).some((p) => !GWA.isObject(p)))) || (file.order !== undefined && !Array.isArray(file.order))) throw new Error("This is not a pacing-presets.json file.");
      return { doc: { ...GWA.clone(file), presets: GWA.clone(file.presets || {}) } };
    },
    build(doc) { const out = GWA.clone(doc); if (!Object.keys(out.presets).length) delete out.presets; return out; },
    go(p, app) { if (p.id) app.view.at = p.id; },

    render(doc, app) {
      const { h, group } = GWA.ui, v = app.view, listed = order(doc);
      const ids = [...new Set([...listed, ...D.pacing.order, ...Object.keys(doc.presets)])];
      if (v.at !== "style" && !ids.includes(v.at)) v.at = Object.keys(doc.presets)[0] || listed[0] || ids[0];
      const whole = (id) => ({ ...(BUILT[id] || {}), ...(doc.presets[id] || {}) });
      const pick = (id) => () => app.show((w) => { w.at = id; });
      const setOrder = (next) => { if (GWA.equal(next, D.pacing.order)) delete doc.order; else doc.order = next; };
      const add = (from) => {
        const title = from ? `${whole(from).title.slice(0, 38)} 2` : "New preset", id = GWA.freeId(title, [...ids, "classic", "custom", "balanced"]);
        app.edit(() => { doc.presets[id] = { ...GWA.clone(whole(from || "standard")), title }; setOrder([...listed, id]); });
        pick(id)();
      };
      const row = (id) => h("button", { type: "button", "aria-pressed": String(v.at === id), "data-k": "s:" + id, onclick: pick(id) }, whole(id).title || id, h("small", {}, !listed.includes(id) ? "hidden" : !BUILT[id] ? "new" : doc.presets[id] ? "changed" : ""));
      const side = h("div.side-list", {}, app.button("New preset", () => add(null), { cls: ".primary" }), h("h3", {}, "Presets"), ids.map(row), h("h3", {}, "Shared"), h("button", { type: "button", "aria-pressed": String(v.at === "style"), onclick: pick("style") }, "Your play style", doc.profile ? h("small", {}, "changed") : null));
      return h("div.with-list", {}, side, h("div", {}, v.at === "style" ? style() : preset(v.at)));

      function style() {
        const now = { ...D.pacing.profile, ...(doc.profile || {}) };
        return group("Your play style", h("p", {}, "The game uses these to estimate how long a war takes and to turn missions into war time. Every preset shares them."),
          P.controls(app, STYLE, { get: (k) => now[k], base: (k) => D.pacing.profile[k], put: (k) => (x) => { const p = { ...(doc.profile || {}), [k]: x }; if (x === D.pacing.profile[k]) delete p[k]; if (Object.keys(p).length) doc.profile = p; else delete doc.profile; } }));
      }
      function rename(id, to) {
        if (id === to) return;
        doc.presets = Object.fromEntries(Object.entries(doc.presets).map(([k, p]) => [k === id ? to : k, p]));
        setOrder(listed.map((x) => x === id ? to : x));
        v.at = to;
      }
      function preset(id) {
        const base = BUILT[id], own = doc.presets[id], all = whole(id), full = P.full(all, { ...D.pacing.profile, ...(doc.profile || {}) }), at = listed.indexOf(id);
        // A built-in preset's file entry holds only what differs from it.
        const set = (k) => (x) => {
          const p = doc.presets[id] || (doc.presets[id] = {});
          const normal = base ? base[k] === undefined ? (RANGE.get(k) || {}).def : base[k] : undefined;
          if (base && GWA.equal(x, normal === undefined ? null : normal)) delete p[k]; else p[k] = x;
          if (base && !Object.keys(p).length) delete doc.presets[id];
        };
        const hours = all.targetHours || [1, 2], victory = all.victory || "all";
        return [h("section.group", {}, h("div.item-head", {}, h("strong", {}, all.title || id), h("span.help", {}, base ? own ? "Built in, changed" : "Built in" : "New preset")),
          h("div.row", {}, app.button("Make a copy", () => add(id)), app.button("Move up", () => app.edit(() => { const l = [...listed]; l.splice(at - 1, 0, l.splice(at, 1)[0]); setOrder(l); }), { disabled: at < 1 }), app.button("Move down", () => app.edit(() => { const l = [...listed]; l.splice(at + 1, 0, l.splice(at, 1)[0]); setOrder(l); }), { disabled: at < 0 || at === listed.length - 1 }),
            base ? at < 0 ? app.button("Show in the game", () => app.edit(() => setOrder([...listed, id]))) : app.button("Hide from the game", () => app.edit(() => setOrder(listed.filter((x) => x !== id))), { disabled: listed.length === 1 }) : app.button("Delete", () => app.edit(() => { delete doc.presets[id]; setOrder(listed.filter((x) => x !== id)); }), { cls: ".danger" }),
            base && own ? app.button("As built in", () => app.edit(() => { delete doc.presets[id]; })) : null),
          h("div.fields", {}, app.text({ label: "Title", value: all.title, max: 40, required: true, check: (t) => GWA.nameProblem(t) || (/[:,]/.test(t) ? "uses : or ," : null), set: (x) => { set("title")(x.trim()); if (!base) rename(id, GWA.renamedId(id, x.trim(), [...ids, "classic", "custom", "balanced"])); } }),
            app.number({ label: "Hours of play, shortest", value: hours[0], unit: "h", limit: { min: 0, above: true }, help: "How long you expect the war to last. It is only shown beside the preset.", set: (x) => set("targetHours")([x, Math.max(x, hours[1])]) }),
            app.number({ label: "Hours of play, longest", value: hours[1], unit: "h", limit: { min: hours[0] }, set: (x) => set("targetHours")([hours[0], x]) }),
            app.select({ label: "How the war is won", value: victory, options: VICTORY.some(([x]) => x === victory) ? VICTORY : [...VICTORY, [victory, `Kept from the file (${victory})`]], set: set("victory") }))),
        GWA.paceGroups.map((title, g) => g === STYLE ? null : group(title, P.controls(app, g, { get: (k) => full[k], put: set, base: base ? (k) => P.full(base)[k] : null })))];
      }
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
