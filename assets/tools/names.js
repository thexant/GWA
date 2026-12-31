"use strict";
// Name List Creator: name-lists.json (DirectorNameLists). Only the lists in the file replace the built-in ones.
(function (root) {
  const GWA = root.GWA, D = GWA.data;
  const N = GWA.names = {};
  N.LISTS = [
    ["Name shapes", [["planetPatterns", "Planet shapes", "How a planet's name is put together: {word}, {name}, {suffix}, {namesake}, {adjective}, {feature}, {roman}, {number}."], ["sectorPatterns", "Sector shapes", "How a sector's name is put together: {word}, {name}, {namesake}, {adjective}, {feature}, {roman}, {number}."], ["cityPatterns", "City shapes", "How a city's name is put together: {word}, {prefix}, {suffix}, {namesake}, {adjective}, {feature}, {roman}, {number}."]]],
    ["Words", [["syllableStarts", "Word starts", "Every made-up word begins with one of these."], ["syllableMiddles", "Word middles", "Two words in three get one of these in the middle."], ["syllableEnds", "Word endings", "Every made-up word ends with one of these."]]],
    ["Place words", [["namesakes", "Namesakes", "Surnames places are named after, the {namesake} of a shape."], ["placeAdjectives", "Adjectives", "The {adjective} of a shape."], ["placeFeatures", "Features", "The {feature} of a shape, such as Landing or Ridge."]]],
    ["Planets and sectors", [["planetNames", "Planet names", "Whole planet names, the {name} of a planet shape."], ["sectorNames", "Sector names", "Whole sector names, the {name} of a sector shape."], ["planetSuffixes", "Planet endings", "The {suffix} of a planet shape. Start an entry with a space to keep it apart from the word."]]],
    ["Cities", [["cityPrefixes", "City beginnings", "The {prefix} of a city shape. End an entry with a space to keep it apart."], ["citySuffixes", "City endings", "The {suffix} of a city shape."], ["cityNames", "City names", "Whole city names, the {name} of a city shape. The built-in list is empty."]]],
    ["Megafactories", [["factoryNames", "Factory names", "Whole names. Each is used once in a campaign."], ["factoryKinds", "Factory kinds", "Used when every factory name is taken, as in Forge-Complex Sigma-12."], ["factoryDesignators", "Factory designators", "The word before the number."]]],
  ];
  const INFO = new Map(N.LISTS.flatMap(([, list]) => list).map((x) => [x[0], x]));
  const KEYS = [...INFO.keys()];
  const whole = (key) => ["factoryNames", "planetNames", "sectorNames", "cityNames"].includes(key);
  const PATTERNS = {
    planetPatterns: ["word", "name", "suffix", "namesake", "adjective", "feature", "roman", "number"],
    cityPatterns: ["word", "name", "prefix", "suffix", "namesake", "adjective", "feature", "roman", "number"],
    sectorPatterns: ["word", "name", "namesake", "adjective", "feature", "roman", "number"],
  };
  const WORDED = ["syllableStarts", "placeAdjectives", "placeFeatures", "namesakes", ...Object.keys(PATTERNS)];
  const mayBeEmpty = (key) => !whole(key) && !WORDED.slice(1).includes(key);

  N.entryProblem = (key, entry) => {
    if (typeof entry !== "string") return "is not text";
    if (whole(key)) return GWA.nameProblem(entry);
    const unknown = PATTERNS[key] && [...entry.matchAll(/\{([a-z]+)\}/g)].find((m) => !PATTERNS[key].includes(m[1]));
    return unknown ? "uses " + unknown[0] + ", which this shape does not have" : GWA.textProblem(entry, 40);
  };
  const PARTS = ["add", "remove"];
  // The list names are rolled from: the file's or the built-in one, with the file's single additions and removals.
  const effective = (doc, key) => {
    const part = (p) => (GWA.isObject(doc[p]) && Array.isArray(doc[p][key]) ? doc[p][key] : []);
    const base = doc[key] || D.nameLists[key] || [];
    return [...base, ...part("add").filter((e) => !base.includes(e))].filter((e) => !part("remove").includes(e));
  };
  N.problems = (doc) => {
    const out = [], err = (id, msg) => out.push({ level: "error", id, msg });
    const own = KEYS.filter((k) => doc[k] !== undefined);
    for (const p of PARTS) for (const [key, list] of Object.entries(GWA.isObject(doc[p]) ? doc[p] : {}))
      for (const entry of INFO.has(key) && Array.isArray(list) ? list : []) { const bad = N.entryProblem(key, entry); if (bad) err(key, `${INFO.get(key)[1]}: "${entry}" ${bad}`); }
    if (!own.length && !PARTS.some((p) => doc[p])) out.push({ level: "warn", id: null, msg: "No list is changed yet" });
    for (const key of own) {
      const list = doc[key], label = INFO.get(key)[1];
      if (!Array.isArray(list) || !list.length && key !== "cityNames") { err(key, `${label}: the list is empty`); continue; }
      for (const entry of new Set(list)) { const bad = N.entryProblem(key, entry); if (bad) err(key, `${label}: "${entry}" ${bad}`); }
      if (WORDED.includes(key) && list.every((e) => typeof e !== "string" || !e.trim())) err(key, `${label}: at least one entry must have letters`);
    }
    return out;
  };

  // Example names, put together as the game does it (DirectorPlaceNames).
  N.sample = (doc, kind, random = Math.random) => {
    const list = (k) => effective(doc, k), pick = (k) => { const l = list(k); return l.length ? l[Math.floor(random() * l.length)] : ""; };
    const word = () => pick("syllableStarts") + (random() < 2 / 3 ? pick("syllableMiddles") : "") + pick("syllableEnds");
    const roman = (n) => "X".repeat(Math.floor(n / 10)) + ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"][n % 10];
    const shape = () => {
      const fill = {
        word, name: () => pick(kind + "Names"), prefix: () => pick("cityPrefixes"),
        suffix: () => pick(kind === "city" ? "citySuffixes" : "planetSuffixes"), namesake: () => pick("namesakes"),
        adjective: () => pick("placeAdjectives"), feature: () => pick("placeFeatures"),
        roman: () => roman(2 + Math.floor(random() * 29)), number: () => String(2 + Math.floor(random() * 29)),
      };
      // the game gives whole city names a share of the rolls when no city shape asks for them
      if (kind === "city" && list("cityNames").length && !list("cityPatterns").some((p) => p.includes("{name}")) && random() < 1 / 3) return pick("cityNames");
      return pick(kind + "Patterns").replace(/\{([a-z]+)\}/g, (all, k) => (fill[k] ? fill[k]() : all));
    };
    const text = ["planet", "sector", "city"].includes(kind) ? shape() : kind === "factory" ? pick("factoryNames") : `${pick("factoryKinds")} ${pick("factoryDesignators")}-${1 + Math.floor(random() * 99)}`;
    return text.trim().slice(0, 40);
  };

  GWA.tools.names = {
    file: "name-lists", fixed: "name-lists.json", blank: () => ({}), problems: N.problems,
    done: "Put it in userdata\\architect and restart the game.",
    open(file) {
      if (!GWA.isObject(file) || ![...KEYS, ...PARTS].some((k) => (PARTS.includes(k) ? GWA.isObject(file[k]) : Array.isArray(file[k])))) throw new Error("This is not a name-lists.json file.");
      return { doc: GWA.clone(file) };
    },
    build: (doc) => GWA.clone(doc),
    go(p, app) { if (p.id) app.view.at = p.id; },

    render(doc, app) {
      const { h, group } = GWA.ui, v = app.view;
      if (!INFO.has(v.at)) v.at = KEYS.find((k) => doc[k] !== undefined) || KEYS[0];
      const [key, label, help] = INFO.get(v.at), list = effective(doc, key);
      const side = h("div.side-list", {}, N.LISTS.map(([title, items]) => [h("h3", {}, title), items.map(([k, name]) => h("button", { type: "button", "aria-pressed": String(k === v.at), "data-k": "l:" + k, onclick: () => app.show((w) => { w.at = k; }) }, name, doc[k] !== undefined ? h("small", {}, "changed") : null))]));
      const blanks = list.filter((e) => e === "").length, words = list.filter((e) => e !== "");
      const put = (some, empty) => { for (const p of PARTS) if (doc[p]) delete doc[p][key]; doc[key] = [...Array(Math.max(0, Math.min(500, empty))).fill(""), ...some]; };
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
