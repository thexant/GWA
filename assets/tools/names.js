"use strict";
// Name List Creator: name-lists.json (DirectorNameLists). Only the lists in the file replace the built-in ones.
(function (root) {
  const GWA = root.GWA, D = GWA.data;
  const N = GWA.names = {};
  N.LISTS = [
    ["Words", [["syllableStarts", "Word starts", "Every made-up word begins with one of these. Planets, sectors and cities all use the word."], ["syllableMiddles", "Word middles", "Two words in three get one of these in the middle."], ["syllableEnds", "Word endings", "Every made-up word ends with one of these."]]],
    ["Planets", [["planetSuffixes", "Planet endings", "Added after a planet's word. Start an entry with a space to keep it apart from the word."]]],
    ["Cities", [["cityPrefixes", "City beginnings", "Placed before a city's word. End an entry with a space to keep it apart."], ["citySuffixes", "City endings", "Added after a city's word."]]],
    ["Megafactories", [["factoryNames", "Factory names", "Whole names. Each is used once in a campaign."], ["factoryKinds", "Factory kinds", "Used when every factory name is taken, as in Forge-Complex Sigma-12."], ["factoryDesignators", "Factory designators", "The word before the number."]]],
  ];
  const INFO = new Map(N.LISTS.flatMap(([, list]) => list).map((x) => [x[0], x]));
  const KEYS = [...INFO.keys()];
  const whole = (key) => key === "factoryNames";
  const mayBeEmpty = (key) => !whole(key);

  N.entryProblem = (key, entry) => {
    if (typeof entry !== "string") return "is not text";
    if (whole(key)) return GWA.nameProblem(entry);
    return GWA.textProblem(entry, 40);
  };
  N.problems = (doc) => {
    const out = [], err = (id, msg) => out.push({ level: "error", id, msg });
    const own = KEYS.filter((k) => doc[k] !== undefined);
    if (!own.length) out.push({ level: "warn", id: null, msg: "No list is changed yet" });
    for (const key of own) {
      const list = doc[key], label = INFO.get(key)[1];
      if (!Array.isArray(list) || !list.length) { err(key, `${label}: the list is empty`); continue; }
      for (const entry of new Set(list)) { const bad = N.entryProblem(key, entry); if (bad) err(key, `${label}: "${entry}" ${bad}`); }
      if (["syllableStarts", "syllableEnds"].includes(key) && list.every((e) => typeof e !== "string" || !e.trim())) err(key, `${label}: at least one entry must have letters`);
    }
    return out;
  };

  // Example names, put together as the game does it (DirectorPlaceNames).
  N.sample = (doc, kind, random = Math.random) => {
    const list = (k) => doc[k] || D.nameLists[k], pick = (k) => { const l = list(k); return l.length ? l[Math.floor(random() * l.length)] : ""; };
    const word = () => { const s = pick("syllableStarts") + (random() < 2 / 3 ? pick("syllableMiddles") : "") + pick("syllableEnds"); return s; };
    const text = kind === "sector" ? word() : kind === "planet" ? word() + pick("planetSuffixes") : kind === "city" ? pick("cityPrefixes") + word() + pick("citySuffixes") : kind === "factory" ? pick("factoryNames") : `${pick("factoryKinds")} ${pick("factoryDesignators")}-${1 + Math.floor(random() * 99)}`;
    return text.trim().slice(0, 40);
  };

  GWA.tools.names = {
    file: "name-lists", fixed: "name-lists.json", blank: () => ({}), problems: N.problems,
    done: "Put it in userdata\\director and restart the game.",
    open(file) {
      if (!GWA.isObject(file) || !KEYS.some((k) => Array.isArray(file[k]))) throw new Error("This is not a name-lists.json file.");
      return { doc: GWA.clone(file) };
    },
    build: (doc) => GWA.clone(doc),
    go(p, app) { if (p.id) app.view.at = p.id; },

    render(doc, app) {
      const { h, group } = GWA.ui, v = app.view;
      if (!INFO.has(v.at)) v.at = KEYS.find((k) => doc[k] !== undefined) || KEYS[0];
      const [key, label, help] = INFO.get(v.at), list = doc[key] || D.nameLists[key];
      const side = h("div.side-list", {}, N.LISTS.map(([title, items]) => [h("h3", {}, title), items.map(([k, name]) => h("button", { type: "button", "aria-pressed": String(k === v.at), "data-k": "l:" + k, onclick: () => app.show((w) => { w.at = k; }) }, name, doc[k] !== undefined ? h("small", {}, "changed") : null))]));
      const blanks = list.filter((e) => e === "").length, words = list.filter((e) => e !== "");
      const put = (some, empty) => { doc[key] = [...Array(Math.max(0, Math.min(500, empty))).fill(""), ...some]; };
      const samples = (title, kind) => [h("h4", {}, title), h("div.sample", {}, Array.from({ length: 8 }, () => h("span", {}, N.sample(doc, kind) || "(empty)")))];
      return h("div.with-list", {}, side, h("div", {},
        group(label, h("p", {}, help), h("div.fields", {},
          app.text({ label: `Entries, one per line (${words.length})`, value: words.join("\n"), long: true, rows: 16, check: (text) => { const bad = text.split("\n").filter((e) => e !== "").map((e) => [e, N.entryProblem(key, e)]).find(([, b]) => b); return bad ? `has an entry that will not do: "${bad[0]}" ${bad[1]}` : null; },
            help: "Repeat an entry to make it likelier.", set: (text) => put(text.split(/\r?\n/).filter((e) => e !== ""), blanks) }),
          mayBeEmpty(key) ? app.number({ label: "Empty entries", value: blanks, limit: { min: 0, max: 500, int: true }, help: `How many entries add nothing. ${list.length ? Math.round(100 * blanks / list.length) : 0}% of names get none.`, set: (n) => put(words, n) }) : null),
        doc[key] !== undefined ? h("div.row", {}, app.button("As built in", () => app.edit(() => { delete doc[key]; }))) : h("p.help", {}, "The game's own list. It is left out of the file until you change it.")),
        group("Examples", samples("Planets", "planet"), samples("Sectors", "sector"), samples("Cities", "city"), samples("Megafactories", "factory"), samples("Megafactories, once the names are used up", "spare"), h("div.row", {}, app.button("More examples", () => app.show(() => {}))))));
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
