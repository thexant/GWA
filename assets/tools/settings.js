"use strict";
// Gameplay Settings Creator: {"kind":"gameplaySettings","schema":1,"settings":{...}} (DirectorSettingsPreset). A page left
// out of the file keeps the campaign's own values.
(function (root) {
  const GWA = root.GWA, D = GWA.data, R = GWA.rules;
  const KEYS = ["schemaVersion", "war", "missions", "scenario", "highCommand", "typeRules", "pacing", "balance", "multiFaction", "objectives", "planetHealth", "borrowedTerrain", "cityRazing", "emergences", "community", "strategy", "diplomacy", "command", "failures", "offline", "terminal", "tactical", "personalOrders", "zones"];
  const has = (doc, page) => page.id === "pace" ? doc.pacing !== undefined || doc.balance !== undefined : R.has(doc, page);

  GWA.tools.settings = {
    file: "my-settings", blank: () => ({}),
    done: "Put it in userdata\\architect\\imports\\settings and import it in F6.",
    open(file) {
      if (GWA.isObject(file) && file.kind === "map") throw new Error("This is a map. Open it in the Map Creator.");
      if (GWA.isObject(file) && Array.isArray(file.planets) && GWA.isObject(file.war)) return { doc: GWA.settingsFrom(file), note: "Took the gameplay settings of the campaign." };
      if (!GWA.isObject(file) || file.kind !== "gameplaySettings" || file.schema !== 1 || !GWA.isObject(file.settings)) throw new Error("This is not a gameplay settings file.");
      const unknown = Object.keys(file.settings).find((k) => !KEYS.includes(k));
      if (unknown) throw new Error(`The game does not know the setting ${unknown}.`);
      return { doc: GWA.clone(file.settings) };
    },
    build(doc) {
      const settings = GWA.clone(doc);
      // War Balance works out these High Command values itself; the ones set here are kept as set.
      if (GWA.isObject(settings.balance) && GWA.isObject(settings.highCommand)) {
        const solved = ["limit", "seafHours", "seafCooldown", "liberation", "defense", "dssHours", "dssCooldown", "bombardment", "mechLiberation", "mechDefense", "dssEffectCooldown", "jointLiberation", "jointDefense"];
        const set = solved.filter((k) => settings.highCommand[k] !== undefined && settings.highCommand[k] !== R.defaults.highCommand[k]).map((k) => "hc." + k);
        settings.balance.pins = [...new Set([...(settings.balance.pins || []), ...set])].sort();
      }
      return { kind: "gameplaySettings", schema: 1, settings: { schemaVersion: settings.schemaVersion || D.schemaVersion, ...settings } };
    },
    problems(doc) {
      const out = R.problems(doc);
      if (!R.PAGES.some((p) => has(doc, p))) out.push({ level: "warn", id: null, msg: "No page is included yet" });
      return out;
    },
    go(p, app) { if (p.id) app.view.at = p.id; },
    render(doc, app) {
      const { h } = GWA.ui, v = app.view;
      if (!R.page(v.at)) v.at = (R.PAGES.find((p) => has(doc, p)) || R.PAGES[0]).id;
      const page = R.page(v.at), on = has(doc, page);
      const side = h("div.side-list", { "data-scroll": "pages" }, h("h3", {}, "Pages"), R.PAGES.map((p) => h("button", { type: "button", "aria-pressed": String(p === page), "data-k": "g:" + p.id, onclick: () => app.show((w) => { w.at = p.id; }) }, p.title, has(doc, p) ? h("small", {}, "in the file") : null)));
      return h("div.with-list", {}, side, h("div", {}, h("section.group", {}, h("h2", {}, page.title), h("p", {}, page.intro), app.check({ label: "Include in this file", value: on, help: on ? null : "Left out, so campaigns keep their own values.", set: (x) => { if (x) R.include(doc, page); else R.exclude(doc, page); } })), on ? R.render(app, doc, page) : null));
    },
  };

  // The settings a campaign file holds, without what is under way in it.
  GWA.settingsFrom = (campaign) => {
    const out = {};
    for (const page of R.PAGES) for (const k of page.own) { const v = GWA.get(campaign, k); if (v !== undefined && !(v === null && k !== "pacing" && k !== "balance")) GWA.set(out, k, GWA.clone(v)); }
    if (out.war && out.war.dynamics) delete out.war.dynamics.profiles;
    if (out.failures) for (const k of ["resistance", "modifiers", "support", "surges", "applied"]) delete out.failures[k];
    if (out.multiFaction) delete out.multiFaction.perPlanet;
    const s = out.scenario || {};
    if (s.opModifiers) delete s.opModifiers.planets;
    if (s.intel) { delete s.intel.revealed; delete s.intel.pending; }
    if (s.events) { delete s.events.lastFired; delete s.events.undo; }
    if (s.majorOrders) { const { scripted, active, log, chains, ...rest } = s.majorOrders; s.majorOrders = { ...rest, current: null, nextId: 1, nextAt: 0, recent: [] }; }
    return out;
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
