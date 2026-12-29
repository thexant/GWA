"use strict";
// The galaxy map and its planet panel, shared by the Map Creator and the Scenario Creator. The rules are in galaxy.js.
// A campaign adds who holds each planet: options.war = { owner(i), setOwner(i, owner), planet(i, app) for more controls }.
(function (root) {
  const GWA = root.GWA, G = GWA.galaxy, D = GWA.data;
  const NS = "http://www.w3.org/2000/svg";
  const COLOURS = ["", "var(--f1)", "var(--f2)", "var(--f3)", "var(--f4)"];
  const ZONE_COLOURS = { gloom: "var(--f2)", void: "var(--f4)", airspace: "var(--f3)" };
  const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.append(e); return e; };

  const TOOLS = [
    ["select", "Select", "Click a planet to edit it. Drag to move the map, use the wheel or two fingers to zoom."],
    ["paint", "Paint owners", "Pick who holds the planets, then click them or drag over them."],
    ["move", "Move planets", "Drag a planet to a new place."],
    ["add", "Add planet", "Click an empty place inside the galaxy to add a planet there."],
    ["links", "Supply lines", "Click two planets to link them, or to remove the line between them. Your first change turns the original network into your own."],
    ["zone", "Paint zone", "Pick a zone and a tier under Zones, then click the planets."],
  ];

  class MapEditor {
    constructor(app, options) {
      this.app = app; this.options = options;
      this.box = { x: -1.06, y: -1.06, w: 2.12, h: 2.12 };
      this.tool = options.war ? "paint" : "select";
      this.brush = 2; this.selected = null; this.start = null; this.side = "planet"; this.labels = false; this.tier = 1; this.zone = null; this.gone = null;
      this.pointers = new Map();
      this.svg = svgEl("svg", { class: "map-svg", role: "img", "aria-label": "Map of the galaxy" });
      this.svg.addEventListener("pointerdown", (e) => this.down(e));
      this.svg.addEventListener("pointermove", (e) => this.moved(e));
      for (const end of ["pointerup", "pointercancel"]) this.svg.addEventListener(end, (e) => this.up(e));
      this.svg.addEventListener("wheel", (e) => { e.preventDefault(); this.zoom(this.point(e), e.deltaY < 0 ? 0.82 : 1.22); }, { passive: false });
    }
    get map() { return this.options.map(); }
    // Removed planets stay visible to be put back, unless most of the galaxy is removed: then they would only be in the way.
    get showGone() { return this.gone === null ? this.map.galaxy.removed.length <= 60 : this.gone; }

    // ---- the view
    point(e) {
      const r = this.svg.getBoundingClientRect(), s = Math.max(this.box.w / r.width, this.box.h / r.height);
      return { x: this.box.x + this.box.w / 2 + (e.clientX - r.left - r.width / 2) * s, y: this.box.y + this.box.h / 2 + (e.clientY - r.top - r.height / 2) * s, s };
    }
    zoom(at, by) {
      const w = Math.min(Math.max(this.box.w * by, 0.08), 2.8), f = w / this.box.w;
      this.box = { x: at.x - (at.x - this.box.x) * f, y: at.y - (at.y - this.box.y) * f, w, h: w };
      this.draw();
    }
    hit(at, reach = 15) {
      let best = null, d = reach * at.s;
      const gone = this.showGone;
      for (const p of G.all(this.map)) { if (p.removed && !gone) continue; const far = Math.hypot(p.x - at.x, -p.y - at.y); if (far < d) { d = far; best = p; } }
      return best;
    }
    look(i) {
      this.selected = i; this.side = "planet";
      const p = G.planet(this.map, i);
      if (!p) return;
      const inside = p.x > this.box.x && p.x < this.box.x + this.box.w && -p.y > this.box.y && -p.y < this.box.y + this.box.h;
      if (!inside || this.box.w > 1.6) { const w = Math.min(this.box.w, 0.8); this.box = { x: p.x - w / 2, y: -p.y - w / 2, w, h: w }; }
    }

    // ---- the pointer
    down(e) {
      if (e.button) return;
      this.svg.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pointers.size > 1) { this.finish(); this.act = { kind: "pinch" }; return; }
      const at = this.point(e), hit = this.hit(at, e.pointerType === "touch" ? 24 : 15);
      this.act = { kind: "pan", x: e.clientX, y: e.clientY, hit, far: false };
      if (this.tool === "move" && hit && !hit.removed) { this.act.kind = "drag"; this.selected = hit.i; }
      if (this.tool === "paint" && hit && this.options.war) { this.act.kind = "paint"; this.paint(hit); }
      if (this.tool === "zone" && hit) { this.act.kind = "tier"; this.paintZone(hit); }
    }
    moved(e) {
      if (!this.act || !this.pointers.has(e.pointerId)) return;
      const before = this.pointers.get(e.pointerId);
      if (this.act.kind === "pinch") {
        const others = [...this.pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
        if (others.length) {
          const [ox, oy] = others[0], was = Math.hypot(before[0] - ox, before[1] - oy), now = Math.hypot(e.clientX - ox, e.clientY - oy);
          this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
          if (was > 5 && now > 5) this.zoom(this.point({ clientX: (e.clientX + ox) / 2, clientY: (e.clientY + oy) / 2 }), was / now);
        }
        return;
      }
      if (!this.act.far && Math.hypot(e.clientX - this.act.x, e.clientY - this.act.y) < 4) return;
      this.act.far = true;
      const at = this.point(e);
      if (this.act.kind === "pan") { this.box.x -= (e.clientX - before[0]) * at.s; this.box.y -= (e.clientY - before[1]) * at.s; this.draw(); }
      if (this.act.kind === "drag") { G.move(this.map, this.act.hit.i, at.x, -at.y); this.act.changed = true; this.draw(); }
      if (this.act.kind === "paint") { const p = this.hit(at, 9); if (p) this.paint(p); }
      if (this.act.kind === "tier") { const p = this.hit(at, 9); if (p) this.paintZone(p); }
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
    }
    up(e) {
      this.pointers.delete(e.pointerId);
      const act = this.act;
      if (!act || act.kind === "pinch") { if (!this.pointers.size) this.act = null; return; }
      if (act.changed) { this.finish(); return; }
      this.act = null;
      if (act.far || e.type === "pointercancel") return;
      const at = this.point(e), hit = act.hit;
      if (this.tool === "add" && !hit) {
        if (Math.hypot(at.x, at.y) > 1) { this.app.say("Planets have to be inside the circle.", true); return; }
        let i = null;
        this.app.edit(() => { i = G.add(this.map, at.x, -at.y); if (i !== null && this.options.added) this.options.added(i); });
        if (i === null) this.app.say("The galaxy cannot take more added planets.", true); else { this.selected = i; this.side = "planet"; }
        return;
      }
      if (this.tool === "links") {
        if (!hit || hit.removed || this.start === hit.i) { this.start = null; this.draw(); return; }
        if (this.start === null) { this.start = hit.i; this.draw(); return; }
        const from = this.start;
        this.start = hit.i;
        this.app.edit(() => G.toggleLink(this.map, from, hit.i));
        return;
      }
      this.selected = hit ? hit.i : null;
      if (hit) this.side = "planet";
      this.app.later();
    }
    finish() { const act = this.act; this.act = null; if (act && act.changed) this.app.edit(() => {}); }
    paint(p) {
      const war = this.options.war;
      if (p.removed || war.owner(p.i) === this.brush) return;
      if (p.i === G.EARTH && this.brush !== 1) { this.app.say("Super Earth starts under Super Earth. A fallen Super Earth is set under Victory and defeat.", true); return; }
      war.setOwner(p.i, this.brush); this.act.changed = true; this.draw();
    }
    paintZone(p) {
      const zone = this.map.zones.zones.find((z) => z.id === this.zone);
      if (!zone) { this.side = "zones"; this.app.say("Add or choose a zone first.", true); this.app.later(); return; }
      if (p.removed || p.i === G.EARTH || (p.i === zone.source && this.tier !== 4)) return;
      const now = zone.planets.find((q) => q.planet === p.i);
      if (this.tier === "none" ? !now : now && now.tier === this.tier) return;
      G.setTier(this.map, zone, p.i, this.tier === "none" ? null : this.tier);
      this.act.changed = true; this.draw();
    }

    // ---- drawing
    draw() {
      const m = this.map, box = this.box, k = box.w / 2.12, r = 0.0088 * Math.max(k, 0.2), svg = this.svg;
      const px = box.h / (svg.clientHeight || 780); // one screen pixel, so names keep a readable size at any zoom
      const gone = this.showGone, planets = G.all(m).filter((p) => !p.removed || gone || p.i === this.selected), by = new Map(planets.map((p) => [p.i, p]));
      svg.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);
      svg.setAttribute("class", "map-svg" + (this.tool === "select" ? "" : " pick"));
      const g = svgEl("g", {});
      svgEl("circle", { class: "m-edge", cx: 0, cy: 0, r: 1 }, g);
      for (const z of m.zones.zones) for (const { planet, tier } of z.planets) { const p = by.get(planet); if (p) svgEl("circle", { class: "m-zone", cx: p.x, cy: -p.y, r: 0.034 + 0.006 * tier, fill: ZONE_COLOURS[z.kind] || "gray" }, g); }
      for (const [a, b] of G.links(m)) { const p = by.get(a), q = by.get(b); if (p && q) svgEl("line", { class: "m-link" + (m.links ? " own" : ""), x1: p.x, y1: -p.y, x2: q.x, y2: -q.y }, g); }
      for (const p of planets) if (p.moved) svgEl("line", { class: "m-ghost", x1: p.fromX, y1: -p.fromY, x2: p.x, y2: -p.y }, g);
      const label = (x, y, size, text, cls, middle) => { const t = svgEl("text", { x, y, "font-size": size, "stroke-width": size * 0.22, ...(cls ? { class: cls } : {}), ...(middle ? { "text-anchor": "middle" } : {}) }, g); t.textContent = text; };
      const near = this.labels || k < 0.42;
      if (!near) {
        const sectors = new Map();
        for (const p of planets) if (!p.removed) { if (!sectors.has(p.sector)) sectors.set(p.sector, []); sectors.get(p.sector).push(p); }
        for (const [key, list] of sectors) label(list.reduce((t, p) => t + p.x, 0) / list.length, -list.reduce((t, p) => t + p.y, 0) / list.length - r * 2, 10.5 * px, G.sectorName(m, key), "sector", true);
      }
      const poi = new Set(m.pois.map((p) => p.planet)), changed = new Set(m.environments.map((e) => e.planet)), heaven = new Set(m.celestial.filter((c) => c.state > 1).map((c) => c.planet));
      for (const p of planets) {
        const owner = this.options.war ? this.options.war.owner(p.i) : 0;
        const dot = svgEl("circle", { class: "m-dot" + (p.removed ? " gone" : ""), cx: p.x, cy: -p.y, r, style: `fill:${owner ? COLOURS[owner] : p.added ? "var(--accent)" : "#c9cac4"}` }, g);
        svgEl("title", {}, dot).textContent = `${p.name} (${p.i}), ${G.sectorName(m, p.sector)}${p.removed ? ", removed" : owner ? `, ${GWA.owners[owner]}` : ""}`;
        if (p.removed) continue;
        if (changed.has(p.i) || heaven.has(p.i)) svgEl("circle", { class: "m-mark", cx: p.x, cy: -p.y, r: r * 1.7 }, g);
        if (poi.has(p.i)) svgEl("rect", { class: "m-mark poi", x: p.x - r * 2, y: -p.y - r * 2, width: r * 4, height: r * 4 }, g);
        if (near || p.i === this.selected || p.i === this.start) label(p.x + r * 2.3, -p.y + 4 * px, 12 * px, p.name);
      }
      for (const i of [this.selected, this.start]) { const p = i === null ? null : by.get(i); if (p) svgEl("circle", { class: "m-sel", cx: p.x, cy: -p.y, r: r * 2.7 }, g); }
      svg.replaceChildren(g);
    }

    // ---- the page around it
    render(side) {
      const app = this.app, { h } = GWA.ui, m = this.map, war = this.options.war;
      if (this.selected !== null && !G.planet(m, this.selected)) this.selected = null;
      this.draw();
      const pick = (id) => { this.tool = id; this.start = null; if (id === "zone") this.side = "zones"; app.later(); };
      const bar = h("div.map-tools", {}, TOOLS.filter(([id]) => id !== "paint" || war).map(([id, label]) => app.button(label, () => pick(id), { pressed: this.tool === id })),
        this.tool === "paint" && war ? [1, 2, 3, 4].map((o) => h("button", { type: "button", "aria-pressed": String(this.brush === o), "data-k": "brush" + o, onclick: () => { this.brush = o; app.later(); } }, h("span.swatch", { style: `background:${COLOURS[o]}` }), GWA.owners[o])) : null,
        h("span.grow"), h("label", {}, h("input", { type: "checkbox", checked: this.labels, onchange: (e) => { this.labels = e.target.checked; app.later(); } }), "All names"),
        m.galaxy.removed.length ? h("label", {}, h("input", { type: "checkbox", checked: this.showGone, onchange: (e) => { this.gone = e.target.checked; app.later(); } }), "Removed planets") : null,
        app.button("+", () => this.zoom({ x: this.box.x + this.box.w / 2, y: this.box.y + this.box.h / 2 }, 0.7), { title: "Zoom in" }), app.button("\u2212", () => this.zoom({ x: this.box.x + this.box.w / 2, y: this.box.y + this.box.h / 2 }, 1.4), { title: "Zoom out" }),
        app.button("Whole map", () => { this.box = { x: -1.06, y: -1.06, w: 2.12, h: 2.12 }; this.draw(); }));
      const hint = h("p.map-hint", {}, TOOLS.find(([id]) => id === this.tool)[2]);
      const find = app.planet({ label: "Find a planet", list: G.all(m), quiet: true, clear: true, set: (i) => this.look(i) });
      const extra = side || [];
      const tabs = app.tabs([["planet", "Planet"], ["zones", "Zones", m.zones.zones.length], ["galaxy", "Galaxy"], ...extra.map((x) => [x.id, x.label])], this.side, (id) => { this.side = id; });
      const own = extra.find((x) => x.id === this.side);
      const panel = own ? own.render() : this.side === "zones" ? this.zones() : this.side === "galaxy" ? this.galaxy() : this.planet();
      return h("div.map-layout", {}, h("div.map-stage", {}, bar, this.svg, hint), h("div.map-side", {}, h("div.group", {}, find), tabs, panel));
    }

    planet() {
      const app = this.app, { h, group } = GWA.ui, m = this.map, war = this.options.war, i = this.selected;
      if (i === null) return h("div.group", {}, h("p", {}, "Click a planet on the map, or find it by name."));
      const p = G.planet(m, i), env = G.env(m, i), a = G.added(m, i);
      if (p.removed) return group(p.name, h("p", {}, "This planet is removed from the map."), app.button("Put it back", () => app.edit(() => G.restore(m, i))));
      const base = G.base(i), fields = (...kids) => h("div.fields", {}, kids);
      const setEnv = (change) => G.setEnv(m, i, change);
      const out = [];
      out.push(group(`${p.name}`, fields(
        app.text({ label: "Name", value: p.name, max: 40, check: GWA.nameProblem, required: true, help: base && p.renamed ? `Originally ${base.n}. Empty the field to go back.` : null, set: (v) => G.rename(m, i, v.trim() || (base ? "" : p.name)) }),
        war ? app.select({ label: "Held by", value: war.owner(i), options: [1, 2, 3, 4].map((o) => [o, GWA.owners[o]]), disabled: i === G.EARTH, set: (o) => war.setOwner(i, o) }) : null,
        app.select({ label: "Sector", value: p.sector, options: D.sectors.map((s) => [s, G.sectorName(m, s)]), set: (s) => G.setSector(m, i, s) }),
        a ? app.select({ label: "Biome", value: a.biome, options: D.biomes.filter((b) => b.regular).map((b) => [b.id, b.label]), set: (v) => { a.biome = v; } }) : null,
        a ? app.number({ label: "Health", value: a.maxHealth, limit: { int: true, min: 1, max: 15000000 }, help: "How much work it takes to liberate. Most planets have 1,000,000.", set: (v) => { if (this.options.resized) this.options.resized(i, a.maxHealth === undefined ? 1000000 : a.maxHealth, v); a.maxHealth = v; } }) : null),
        h("p.help", {}, `Planet number ${i}. ${GWA.plural((G.neighbours(m).get(i) || []).length, "supply line")}.${p.blocked ? " The game has no missions there." : ""}`),
        h("div.row", {}, p.moved ? app.button("Move back", () => app.edit(() => G.moveBack(m, i))) : null,
          i === G.EARTH ? null : app.button("Remove from the map", () => app.edit(() => { G.remove(m, i); if (this.options.removed) this.options.removed(i); }), { cls: ".danger" }))));
      if (war && war.planet) out.push(war.planet(i, p));

      const surface = G.SURFACES.find(([id]) => id === env.surface);
      if (i !== G.EARTH) {
        const biomes = D.biomes.filter((b) => b.select).map((b) => [b.id, b.label]);
        const isNative = !!G.NATIVE[i];
        out.push(group("Surface", fields(
          app.select({ label: "Surface", value: env.surface, options: G.SURFACES.filter(([id]) => id !== "native" || isNative).map(([id, label]) => [id, id === "native" ? G.NATIVE[i].label : label]), help: surface ? surface[2] : null, set: (v) => setEnv((e) => { e.surface = v; }) }),
          env.surface === "hive" ? app.select({ label: "Hive World", value: env.hive || "", options: G.HIVES, set: (v) => setEnv((e) => { e.hive = v; }) }) : null,
          !a && (env.surface === "original" || env.surface === "standard") ? app.select({ label: "Biome", value: env.biome || "", options: [["", `As in the game${G.biome(p.biome) ? ` (${G.biome(p.biome).label})` : ""}`], ...biomes], set: (v) => setEnv((e) => { e.biome = v; }) }) : null,
          env.biome ? app.select({ label: "When another faction holds it", value: env.fallback || "", options: [["", "The game's own fallback"], ...biomes.filter(([id]) => id !== env.biome && G.biome(id).regular)], help: "Used by biomes that belong to one faction, such as a supercolony.", set: (v) => setEnv((e) => { if (v) e.fallback = v; else delete e.fallback; }) }) : null,
          app.select({ label: "Sky", value: env.sky || "", options: [["", "Ordinary"], ["void", "Void Sky"], ["gloom", "Gloom"]], help: env.sky === "void" ? "Active while the Illuminate hold the planet." : env.sky === "gloom" ? "Active while the Terminids hold the planet." : null, set: (v) => setEnv((e) => { e.sky = v; }) }),
          G.cavesAllowed(m, i, env) ? app.check({ label: "Hive Caves", value: !!env.caves, help: "Cave systems over the planet's own biome, while the Terminids hold it.", set: (v) => setEnv((e) => { e.caves = v; }) }) : null)));
        out.push(this.regions(i, p, env, setEnv));
      }
      out.push(this.pois(i));
      out.push(this.looks(i));
      return out;
    }

    regions(i, p, env, setEnv) {
      const app = this.app, { h, group } = GWA.ui, m = this.map;
      if (env.surface === "hive" || env.surface === "void") return group("Cities and factories", h("p", {}, "This surface has no regions."));
      if (env.surface === "native") return group("Cities and factories", h("p", {}, "The native special world has its own layout."));
      const regions = G.regions(m, i), changed = Array.isArray(env.regions);
      const own = (change) => app.edit(() => setEnv((e) => { e.regions = G.regions(m, i).map((r) => ({ ...r })); change(e); }));
      const kinds = (r) => G.REGIONS.filter(([id]) => id !== "own" || p.regions.includes(r.slot));
      return group("Cities and factories", regions.length ? regions.map((r) => h("div.region-row", {}, h("span", {}, String(r.slot + 1)),
        h("select", { "aria-label": "Kind of region", "data-k": `rk${i}/${r.slot}`, onchange: (e) => { const v = e.target.value; own((env2) => { const at = env2.regions.find((x) => x.slot === r.slot); G.setRegionKind(at, v); delete at.source; const used = env2.regions.filter((x) => x !== at && x.profile === at.profile).map((x) => x.source === undefined || x.source === null ? x.slot : x.source); if (v !== "own" && used.includes(at.slot)) { let s = 0; while (used.includes(s)) s++; at.source = s; } }); } },
          kinds(r).map(([id, label]) => h("option", { value: id, selected: id === G.regionKind(r) }, id === "own" ? (p.factories.includes(r.slot) ? "Original factory" : "Original city") : label))),
        (() => { const box = h("input", { type: "text", "aria-label": "Region name", maxlength: 40, placeholder: "Name (optional)", "data-k": `rn${i}/${r.slot}`, onchange: () => app.edit(() => G.renameRegion(m, i, r.slot, box.value.trim())) }); box.value = G.regionName(m, i, r.slot); return box; })(),
        h("button", { type: "button", "aria-label": "Remove region", title: "Remove", onclick: () => { own((e) => { e.regions = e.regions.filter((x) => x.slot !== r.slot); }); app.edit(() => G.renameRegion(m, i, r.slot, "")); } }, "\u00d7")))
        : h("p", {}, "No regions."),
      h("div.row", {}, regions.length < 7 ? [["settlement", "Add settlement"], ["town", "Add town"], ["city", "Add city"], ["megacity", "Add megacity"], ["megafactory", "Add Megafactory"]].map(([id, label]) => app.button(label, () => app.edit(() => G.addRegion(m, i, id)))) : null,
        changed ? app.button("As in the game", () => app.edit(() => setEnv((e) => { e.regions = null; }))) : null),
      regions.some((r) => r.profile === "megafactory") ? h("p.help", {}, "Megafactories appear while the Automatons hold the planet. Seven of them make it a Megafactory world.") : null);
    }

    pois(i) {
      const app = this.app, { h, group } = GWA.ui, m = this.map, here = m.pois.filter((p) => p.planet === i);
      const owner = this.options.war ? this.options.war.owner(i) : 1;
      const types = (now) => { const list = ["strategic", "lore"].map((c) => ({ group: c === "lore" ? "Lore (no effect)" : "Strategic", options: D.poi.types.filter((t) => (t.category || "lore") === c).map((t) => [t.id, t.name]) })); return now && !G.poiType(now) ? [[now, `${now} (your own type)`], ...list] : list; };
      return group("Points of interest", here.map((poi) => {
        const type = G.poiType(poi.type);
        return h("div.item", {}, h("div.fields", {},
          app.select({ label: "Type", value: poi.type, options: types(poi.type), help: type ? type.description : null, set: (v) => { poi.type = v; } }),
          app.text({ label: "Name", value: poi.name, max: 40, placeholder: "The game picks one", check: (v) => v ? GWA.nameProblem(v) : null, set: (v) => { poi.name = v.trim() || null; } }),
          app.select({ label: "Built by", value: poi.origin, options: [1, 2, 3, 4].map((o) => [o, GWA.owners[o]]), help: "Its effects work only while its builder holds the planet.", set: (v) => { poi.origin = v; } }),
          app.text({ label: "Note", value: poi.note, max: 120, check: (v) => GWA.textProblem(v, 120), set: (v) => { poi.note = v.trim() || null; } })),
        h("div.row", {}, app.button("Remove", () => app.edit(() => { m.pois.splice(m.pois.indexOf(poi), 1); }), { cls: ".danger" })));
      }), app.select({ label: "Add a point of interest", value: "", none: "Choose a type", options: types(null), set: (v) => G.addPoi(m, i, v, owner) }));
    }

    looks(i) {
      const app = this.app, { h, group } = GWA.ui, m = this.map;
      if (i === G.EARTH) return null;
      const state = G.row(m.celestial, i), card = G.row(m.celestialCards, i) || {}, burn = G.row(m.burn, i);
      return h("div.group", {}, app.fold("Celestial state and burn", () => h("div.fields", {},
        app.select({ label: "Celestial state", value: state ? state.state : 0, options: G.CELESTIAL, help: "Normal removes a marker the game gives this planet. The others close the planet to missions.", set: (v) => G.setCelestial(m, i, v) }),
        app.text({ label: "Card title", value: card.title, max: 40, check: (v) => GWA.textProblem(v, 40), help: "Shown on the planet's card for a celestial state.", set: (v) => G.setCard(m, i, (c) => { c.title = v.trim(); }) }),
        app.text({ label: "Card text", value: card.text, max: 190, long: true, check: (v) => GWA.textProblem(v, 190), set: (v) => G.setCard(m, i, (c) => { c.text = v.trim(); }) }),
        app.number({ label: "Burn (glassed look)", value: burn ? burn.level : 0, limit: { int: true, min: 0, max: 100 }, unit: "of 100", set: (v) => G.setBurn(m, i, v) })),
      { open: !!(state || burn || card.title || card.text), key: "looks" }));
    }

    zones() {
      const app = this.app, { h, group } = GWA.ui, m = this.map, v = app.view;
      if (!m.zones.zones.some((z) => z.id === this.zone)) this.zone = m.zones.zones.length ? m.zones.zones[0].id : null;
      const kind = v.zoneKind || "gloom", list = G.all(m).filter((p) => !p.removed && p.i !== G.EARTH);
      const name = (z) => (G.ZONES.find(([id]) => id === z.kind) || [0, z.kind])[1];
      return [group("Zones", h("p", {}, "The Gloom, the Void and the Automaton Airspace cover linked worlds around a source planet. The higher the tier, the harder the worlds are."),
        m.zones.zones.map((z) => h("div.item" + (z.id === this.zone ? ".on" : ""), {}, h("div.item-head", {}, h("strong", {}, `${name(z)} around ${G.name(m, z.source)}`), h("span.help", {}, GWA.plural(z.planets.length, "planet"))),
          h("div.row", {}, app.button("Paint", () => { this.zone = z.id; this.tool = "zone"; app.later(); }, { pressed: this.zone === z.id && this.tool === "zone" }),
            app.button("Remove", () => app.edit(() => { m.zones.zones.splice(m.zones.zones.indexOf(z), 1); }), { cls: ".danger" })))),
        this.zone !== null ? app.select({ label: "Tier to paint", value: this.tier, quiet: true, options: [[1, "Light"], [2, "Moderate"], [3, "Heavy"], [0, "Freed"], ["none", "Take out of the zone"]], help: "The source planet keeps the Source tier.", set: (t) => { this.tier = t; } }) : null),
      group("Add a zone", h("div.fields", {},
        app.select({ label: "Kind", value: kind, quiet: true, options: G.ZONES.map(([id, label]) => [id, label]), set: (x) => { v.zoneKind = x; } }),
        app.planet({ label: "Source planet", list, value: v.zoneSource === undefined ? this.selected : v.zoneSource, quiet: true, set: (x) => { v.zoneSource = x; } }),
        app.number({ label: "Size (supply links)", value: v.zoneRadius === undefined ? 2 : v.zoneRadius, limit: { int: true, min: 0, max: 10 }, set: (x) => { v.zoneRadius = x; } })),
      h("div.row", {}, app.button("Add zone", () => {
        const source = v.zoneSource === undefined ? this.selected : v.zoneSource;
        if (source === null || !G.exists(m, source) || source === G.EARTH) { app.say("Choose a source planet first.", true); return; }
        if (G.zoneAt(m, source)) { app.say(`${G.name(m, source)} is already in a zone.`, true); return; }
        if (kind === "void" && m.zones.zones.some((z) => z.kind === "void")) { app.say("The game shows one Void at a time.", true); return; }
        const size = v.zoneRadius === undefined ? 2 : v.zoneRadius;
        app.edit(() => { this.zone = G.addZone(m, kind, source, Math.min(10, Math.max(0, Math.round(size)))); });
      })))];
    }

    galaxy() {
      const app = this.app, { h, group } = GWA.ui, m = this.map;
      const live = G.all(m).filter((p) => !p.removed), sectors = [...new Set(live.map((p) => p.sector))].sort();
      const regions = live.reduce((n, p) => n + (G.env(m, p.i).surface === "native" ? 0 : G.regions(m, p.i).length), 0);
      return [group("Overview", h("p", {}, `${GWA.plural(live.length, "planet")}, ${GWA.plural(G.links(m).length, "supply line")}, ${GWA.plural(regions, "region")} of ${G.REGION_CAPACITY}, ${GWA.plural(m.pois.length, "point of interest", "points of interest")}.`),
        m.galaxy.removed.length ? app.fold("Removed planets", () => h("div.chips", {}, m.galaxy.removed.map((i) => h("button.chip", { type: "button", onclick: () => app.edit(() => G.restore(m, i)) }, `Put back ${G.name(m, i)}`))), { note: String(m.galaxy.removed.length) }) : null),
      group("Supply lines", h("p", {}, m.links ? "This map has its own supply lines." : "The original network. Planets you add or move get the shortest links."),
        h("div.row", {}, m.links ? app.button("Back to the original network", () => app.edit(() => { m.links = null; m.playerLinks = []; })) : app.button("Edit the supply lines", () => { this.tool = "links"; app.later(); }),
          G.cutOff(m).length ? app.button("Connect cut-off planets", () => app.edit(() => {
            for (let lost = G.cutOff(m); lost.length; lost = G.cutOff(m)) {
              const from = G.planet(m, lost[0]), out = new Set(lost), to = G.nearest(m, from.x, from.y, (p) => !out.has(p.i));
              if (!to) break;
              G.toggleLink(m, from.i, to.i);
            }
          })) : null)),
      group("Whole map", h("div.row", {},
        app.button("Remove every city and factory", () => app.edit(() => G.clearRegions(m))),
        app.button("Remove all points of interest", () => app.edit(() => { m.pois = []; }), { disabled: !m.pois.length }))),
      group("Sector names", h("div.fields.pair", {}, sectors.map((s) => app.text({ label: s, value: G.sectorName(m, s), max: 40, check: GWA.nameProblem, set: (v) => G.renameSector(m, s, v.trim()) }))))];
    }
  }
  GWA.MapEditor = MapEditor;

  if (GWA.tools.map) {
    GWA.tools.map.done = "Put it in imports\\maps, then import it in F6 > Campaign > Maps.";
    GWA.tools.map.render = (doc, app) => {
      if (!app.mapEditor) app.mapEditor = new MapEditor(app, { map: () => app.doc });
      return app.mapEditor.render();
    };
    GWA.tools.map.begun = (id, app) => {
      app.mapEditor = new MapEditor(app, { map: () => app.doc });
      if (id === "blank") app.mapEditor.tool = "add";
    };
    GWA.tools.map.go = (p, app) => { if (p.planet !== null && p.planet !== undefined && G.planet(app.doc, p.planet)) app.mapEditor.look(p.planet); else app.mapEditor.side = "galaxy"; };
  }
})(window);
