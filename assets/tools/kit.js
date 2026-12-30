"use strict";
// The kit a running war exports for whoever writes a War Chapter (DirectorChapterKit): finds war.json in the ZIP and keeps
// what the Chapter Creator needs of it. The kit's other files are for people and are not read.
(function (root) {
  const GWA = root.GWA;
  const K = GWA.kit = {};
  const MOST_ZIP = 32 << 20, MOST_WAR = 16 << 20;
  K.ENEMIES = ["terminids", "automatons", "illuminate"];
  K.SIDES = ["", "superEarth", ...K.ENEMIES];

  // ---- the ZIP

  async function inflate(bytes, size) {
    if (typeof root.DecompressionStream !== "function") throw new Error("This browser cannot open ZIP files. Update it, or unpack the kit and open its war.json");
    const reader = new Blob([bytes]).stream().pipeThrough(new root.DecompressionStream("deflate-raw")).getReader();
    const out = new Uint8Array(size);
    let at = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (at + value.length > size) { reader.cancel().catch(() => {}); throw new Error(); }
        out.set(value, at);
        at += value.length;
      }
    } catch { throw new Error("The ZIP is damaged. Export the kit again"); }
    if (at !== size) throw new Error("The ZIP is damaged. Export the kit again");
    return out;
  }

  // The text of the file called name, in whatever folder it is.
  K.unzip = async (bytes, name) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), damaged = () => new Error("The ZIP is damaged. Export the kit again");
    let end = bytes.length - 22;
    for (const last = Math.max(0, end - 65535); end >= last && view.getUint32(end, true) !== 0x06054b50; end--);
    if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw damaged();
    try {
      let at = view.getUint32(end + 16, true);
      for (let n = view.getUint16(end + 10, true); n > 0; n--) {
        if (view.getUint32(at, true) !== 0x02014b50) throw damaged();
        const method = view.getUint16(at + 10, true), packed = view.getUint32(at + 20, true), size = view.getUint32(at + 24, true), long = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true);
        const path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + long));
        at += 46 + long + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
        if (path.split(/[\\/]/).pop().toLowerCase() !== name) continue;
        if (size > MOST_WAR) throw new Error(`Its ${name} is too large`);
        if (view.getUint32(start, true) !== 0x04034b50 || ![0, 8].includes(method)) throw damaged();
        const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
        if (from + packed > bytes.length) throw damaged();
        const data = bytes.subarray(from, from + packed);
        return new TextDecoder().decode(method === 8 ? await inflate(data, size) : data);
      }
    } catch (error) { throw error instanceof RangeError ? damaged() : error; }
    throw new Error(`It has no ${name}. Choose the ZIP that Export briefing saved`);
  };

  // A kit, its war.json, or a chapter: whatever the author opens, as JSON.
  K.readFile = async (file) => {
    if (file.size > MOST_ZIP) throw new Error("The file is too large");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    return GWA.json.parse(zip ? await K.unzip(bytes, "war.json") : new TextDecoder().decode(bytes));
  };

  // ---- the war

  const list = (v) => Array.isArray(v) ? v : [], text = (v, other = "") => typeof v === "string" ? v : other, whole = (v) => Number.isInteger(v);
  const words = (v) => list(v).filter((x) => typeof x === "string");
  const cityName = (name) => /^[a-z]+$/.test(name) ? name[0].toUpperCase() + name.slice(1) : name.startsWith("own:") || !name ? "City" : name;

  K.war = (w) => {
    if (!GWA.isObject(w) || w.kind !== "warChapterBriefing") throw new Error("This is not a war's data. Choose the ZIP that Export briefing saved");
    if (w.schema !== 1) throw new Error("This kit comes from a newer version of Galactic War Architect than this page knows");
    const side = (name) => Math.max(0, K.SIDES.indexOf(name)), allowed = GWA.isObject(w.allowed) ? w.allowed : {}, factions = GWA.isObject(w.factions) ? w.factions : {}, rules = GWA.isObject(w.rules) ? w.rules : {};
    const planets = list(w.planets).filter((p) => GWA.isObject(p) && whole(p.index) && text(p.name)).map((p) => {
      const at = list(p.position), o = { i: p.index, name: p.name, sector: text(p.sector), owner: side(p.owner), links: list(p.links).filter(whole), x: Number(at[0]) || 0, y: Number(at[1]) || 0 };
      if (text(p.usualName)) o.usual = p.usualName;
      if (text(p.usualSector)) o.usualSector = p.usualSector;
      if (typeof p.liberatedPercent === "number") o.freed = p.liberatedPercent;
      if (p.destroyed === true) o.destroyed = true;
      if (p.fixedOwner === true) o.fixed = true;
      if (text(p.zone)) o.zone = p.zone;
      const cities = list(p.cities).filter((c) => GWA.isObject(c) && whole(c.slot)).map((c) => ({ slot: c.slot, name: cityName(text(c.name)) }));
      const pois = list(p.pois).filter((x) => GWA.isObject(x) && whole(x.id)).map((x) => ({ id: x.id, type: text(x.type), name: text(x.name, "Site"), by: side(x.builtBy) }));
      if (cities.length) o.cities = cities;
      if (pois.length) o.pois = pois;
      if (Array.isArray(p.zoneFor)) o.zoneFor = words(p.zoneFor);
      return o;
    });
    if (!planets.length) throw new Error("The kit names no worlds. Export it again");
    return {
      hours: Number(w.warHours) || 0, peace: w.peace === true, earth: whole(w.superEarth) ? w.superEarth : 0, planets,
      active: K.ENEMIES.filter((f) => GWA.isObject(factions[f]) && factions[f].active === true && factions[f].worlds > 0),
      battles: list(w.battles).filter((b) => GWA.isObject(b) && whole(b.planet)).map((b) => ({ planet: b.planet, attacker: side(b.attacker) })),
      cityRazing: rules.cityRazing === true, poiRazing: rules.poiRazing === true,
      doctrines: words(allowed.doctrines), goals: words(allowed.goals), orders: words(allowed.orderKinds), modifiers: words(allowed.modifiers),
      events: list(allowed.events).filter((e) => GWA.isObject(e) && text(e.id)).map((e) => ({ id: e.id, title: text(e.title, e.id), text: text(e.text) })),
      types: list(allowed.poiTypes).filter((t) => GWA.isObject(t) && text(t.id)).map((t) => ({ id: t.id, name: text(t.name, t.id), text: text(t.description) })),
    };
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
