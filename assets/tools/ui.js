"use strict";
// The page side every creator tool shares: controls, the toolbar (New, Open, Undo, Redo, Download), the problems list and
// the draft kept in this browser. A tool supplies GWA.tools.<id> with blank, open, build, problems and render.
(function (root) {
  const GWA = root.GWA;
  const ui = GWA.ui = {};

  const h = ui.h = (tag, attrs, ...kids) => {
    const [name, ...classes] = tag.split(".");
    const el = document.createElement(name || "div");
    if (classes.length) el.className = classes.join(" ");
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "style") el.style.cssText = v;
      else if (k in el && typeof v !== "string") el[k] = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...kids.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
    return el;
  };

  // ---- the page a tool runs on

  class App {
    constructor(id, host) {
      this.id = id; this.def = GWA.tools[id]; this.host = host; this.view = {}; this.open = {};
      const kept = GWA.draft(id);
      let doc = null;
      if (kept) { try { doc = this.def.revive ? this.def.revive(kept.doc) : kept.doc; } catch { doc = null; } }
      this.name = kept && kept.name ? kept.name : this.def.file;
      // A preset nobody has edited yet is kept for the next visit, but it is no work to lose.
      this.begun = doc && kept.begun ? kept.begun : null;
      this.restored = !!doc && !this.begun;
      this.choosing = !doc && !!this.def.presets;
      this.history = new GWA.History(doc || this.def.blank());
      this.build();
      if (this.begun && this.def.begun) this.def.begun(this.begun, this);
      document.addEventListener("pointerdown", () => { this.pressed = true; }, true);
      for (const end of ["pointerup", "pointercancel"]) document.addEventListener(end, () => { this.pressed = false; if (this.waiting) this.later(); }, true);
      document.addEventListener("keydown", (e) => this.shortcut(e));
      root.addEventListener("pagehide", () => this.keep());
      this.render();
    }

    get doc() { return this.history.doc; }

    build() {
      const button = (text, act, cls = "") => h("button" + cls, { type: "button", onclick: act }, text);
      this.undoButton = button("Undo", () => this.undo());
      this.redoButton = button("Redo", () => this.redo());
      this.input = h("input", { type: "file", accept: this.def.accept || ".json,application/json", hidden: true, onchange: () => { const f = this.input.files[0]; this.input.value = ""; if (f) this.read(f); } });
      this.nameInput = this.def.fixed ? h("span.file-fixed", {}, this.def.fixed) : h("input.file-name", { type: "text", "aria-label": "File name", value: this.name, maxlength: 32, spellcheck: "false", oninput: () => { this.name = this.nameInput.value.trim(); this.keepSoon(); } });
      this.status = h("button.status", { type: "button", onclick: () => this.showProblems() });
      this.bar = h("div.tool-bar", {},
        button("New", () => this.fresh()), button("Open file", () => this.input.click()), this.undoButton, this.redoButton, h("span.grow"), this.status,
        h("span.file", {}, this.nameInput, this.def.fixed ? null : h("span", {}, ".json")), button("Download", () => this.download(), ".primary"), this.input);
      this.message = h("div.tool-message", { hidden: true, role: "status" });
      this.starts = h("section.starts", { "aria-label": "Start from", hidden: true });
      this.body = h("div.tool-body");
      this.list = h("section.problems", { "aria-label": "Problems", tabindex: -1 });
      this.host.replaceChildren(this.bar, this.message, this.starts, this.body, this.list);
      this.renderStarts();
      this.host.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) e.preventDefault(); });
      this.host.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); this.read(f); } });
      if (this.restored) this.say("Your work from last time is still here. New starts over.");
    }

    say(text, bad = false) {
      this.message.replaceChildren(h("span", {}, text), h("button", { type: "button", "aria-label": "Close", onclick: () => { this.message.hidden = true; } }, "\u00d7"));
      this.message.className = "tool-message" + (bad ? " bad" : "");
      this.message.hidden = false;
    }

    // Every edit goes through here: change the document, then commit. Edits with the same key close together undo as one.
    edit(change, key = null) {
      change(this.doc);
      if (this.def.tidy) this.def.tidy(this.doc);
      if (this.history.commit(key)) this.keepSoon();
      this.later();
    }
    // A change to what is shown only (a tab, a selection).
    show(change) { change(this.view); this.later(); }

    // Redrawing while a button is held down would swallow its click, so it waits for the release.
    later() {
      if (this.pressed) { this.waiting = true; return; }
      this.waiting = false;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.render(), 0);
    }

    render() {
      const at = document.activeElement, key = at && this.body.contains(at) ? at.dataset.k : null;
      const range = key && at.selectionStart !== undefined && at.type === "text" ? [at.selectionStart, at.selectionEnd] : null;
      const scrolls = [...this.body.querySelectorAll("[data-scroll]")].map((e) => [e.dataset.scroll, e.scrollTop, e.scrollLeft]);
      this.count = {};
      this.found = this.def.problems(this.doc);
      const next = this.def.render(this.doc, this);
      this.body.replaceChildren(...[next].flat(9).filter((n) => n));
      for (const [name, top, left] of scrolls) { const e = this.body.querySelector(`[data-scroll="${name}"]`); if (e) { e.scrollTop = top; e.scrollLeft = left; } }
      if (key) {
        const again = [...this.body.querySelectorAll("[data-k]")].find((e) => e.dataset.k === key);
        if (again) { again.focus({ preventScroll: true }); if (range) { try { again.setSelectionRange(...range); } catch { /* not a text field now */ } } }
      }
      this.undoButton.disabled = !this.history.past.length;
      this.redoButton.disabled = !this.history.future.length;
      this.renderProblems();
      if (this.def.after) this.def.after(this.doc, this);
    }

    renderProblems() {
      const errors = this.found.filter((p) => p.level === "error"), warnings = this.found.filter((p) => p.level !== "error");
      this.status.textContent = errors.length ? GWA.plural(errors.length, "error") : warnings.length ? GWA.plural(warnings.length, "note") : "No problems";
      this.status.className = "status" + (errors.length ? " bad" : warnings.length ? " warn" : "");
      const shown = [...errors, ...warnings].slice(0, 60);
      const item = (p) => h("li", { class: p.level === "error" ? "bad" : "warn" }, this.def.go ? h("button", { type: "button", onclick: () => { this.def.go(p, this); this.later(); this.body.scrollIntoView({ block: "start" }); } }, p.msg) : p.msg);
      this.list.hidden = !this.found.length;
      this.list.replaceChildren(h("h2", {}, "Problems"),
        h("p", {}, errors.length ? "The game would refuse this file. Fix the errors to download it." : "The file can be downloaded. These notes are worth a look."),
        h("ul", {}, shown.map(item)), ...(this.found.length > shown.length ? [h("p", {}, `And ${this.found.length - shown.length} more.`)] : []));
    }
    showProblems() { if (this.found.length) { this.list.scrollIntoView({ block: "start" }); this.list.focus({ preventScroll: true }); } }

    keepSoon() { clearTimeout(this.saving); this.saving = setTimeout(() => this.keep(), 400); }
    keep() {
      clearTimeout(this.saving);
      if (!this.history.past.length && !this.history.future.length && !this.restored && !this.opened && !this.begun) return;
      GWA.store.set(this.id, GWA.json.write({ name: this.name, begun: this.begun && !this.changed ? this.begun : undefined, doc: this.doc }));
    }

    undo() { if (this.history.undo()) { this.keepSoon(); this.later(); } }
    redo() { if (this.history.redo()) { this.keepSoon(); this.later(); } }
    shortcut(e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const typing = e.target.matches && e.target.matches("input[type=text], input[type=search], input[type=number], textarea");
      const key = e.key.toLowerCase();
      if (key === "z" && !typing) { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); }
      if (key === "y" && !typing) { e.preventDefault(); this.redo(); }
    }

    replace(doc, name, opened) {
      this.history.reset(doc);
      this.view = {};
      this.opened = opened; this.restored = false; this.begun = null;
      this.choosing = false; this.renderStarts();
      if (name) { this.name = name; if (!this.def.fixed) this.nameInput.value = name; }
      this.keepSoon();
      this.render();
    }
    get changed() { return !!(this.history.past.length || this.history.future.length || this.opened || this.restored); }
    mayLose() { return !this.changed || root.confirm("Start over? The work on this page is lost unless you downloaded it."); }

    // What a new document can start from, for a tool with presets: { id, label, help, make }.
    renderStarts() {
      this.starts.hidden = !this.choosing;
      if (!this.choosing) { this.starts.replaceChildren(); return; }
      this.starts.replaceChildren(h("div.item-head", {}, h("h2", {}, "Start from"), h("button", { type: "button", onclick: () => { this.choosing = false; this.renderStarts(); } }, "Close")),
        h("div.start-list", {}, this.def.presets.map((p) => h("button.start", { type: "button", onclick: () => this.begin(p) }, h("strong", {}, p.label), h("span.size", {}, this.def.size(p.make())), h("span.about", {}, p.help)))));
    }
    begin(preset) {
      if (!this.mayLose()) return;
      this.message.hidden = true;
      if (this.def.begun) this.def.begun(preset.id, this);
      this.replace(preset.make(), this.def.file, false);
      this.begun = preset.id;
      this.keep();
    }
    fresh() {
      if (this.def.presets) { this.choosing = !this.choosing; this.renderStarts(); if (this.choosing) this.starts.scrollIntoView({ block: "nearest" }); return; }
      if (!this.mayLose()) return;
      this.message.hidden = true;
      this.replace(this.def.blank(this.doc), this.def.file, false);
      GWA.store.remove(this.id);
      clearTimeout(this.saving);
      // What a tool carries over (the war of a chapter) is there on the next visit too.
      if (this.def.keeps && this.def.keeps(this.doc)) GWA.store.set(this.id, GWA.json.write({ name: this.name, doc: this.doc }));
    }
    async read(file) {
      try {
        const result = this.def.open(this.def.readFile ? await this.def.readFile(file) : GWA.json.parse(await file.text()), this.doc);
        // A tool can take another tool's file into the work on the page.
        const name = file.name.replace(/\.json$/i, "").replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 32);
        if (result.change) {
          let said;
          this.edit((doc) => { said = result.change(doc); });
          if (result.view) this.view = result.view;
          if (result.named && name) { this.name = name; this.nameInput.value = name; }
          this.say(said);
          return;
        }
        this.replace(result.doc, this.def.fixed ? null : name || this.def.file, true);
        this.say(`Opened ${file.name}.${result.note ? " " + result.note : ""}`);
      } catch (error) { this.say(`${file.name} could not be opened. ${error.message}${/[.!?]$/.test(error.message) ? "" : "."}`, true); }
    }
    download() {
      if (document.activeElement) document.activeElement.blur();
      setTimeout(() => {
        this.render();
        const bad = this.def.fixed ? null : GWA.fileProblem(this.name);
        if (bad) { this.say(bad, true); this.nameInput.focus(); return; }
        const errors = this.found.filter((p) => p.level === "error");
        if (errors.length) { this.say(`${GWA.plural(errors.length, "error")} to fix first: ${errors[0].msg}.`, true); this.showProblems(); return; }
        const name = this.def.fixed || this.name + ".json";
        const link = h("a", { href: URL.createObjectURL(new Blob([GWA.json.format(this.def.build(this.doc)) + "\n"], { type: "application/json" })), download: name });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 2000);
        this.say(`Downloaded ${name}. ${this.def.done || ""}`);
      }, 0);
    }

    // ---- controls. Each takes { label, value, set, help, key }; set receives the new value inside edit().

    key(label) { this.count[label] = (this.count[label] || 0) + 1; return `${label}#${this.count[label]}`; }

    field(o, control, cls = "") {
      const id = "f" + (this.ids = (this.ids || 0) + 1);
      control.id = id;
      return h("div.field" + cls, {}, h("label", { for: id }, o.label), h("div.control", {}, control, o.unit ? h("span.unit", {}, o.unit) : null, o.extra || null),
        o.problem ? h("p.wrong", {}, o.problem) : null, o.help ? h("p.help", {}, o.help) : null);
    }

    // limit: { min, max, int, above, below }. empty: what an emptied field means (undefined keeps the old value).
    number(o) {
      const limit = o.limit || {};
      const shown = o.value === null || o.value === undefined ? "" : String(o.value instanceof GWA.json.Big ? o.value : Number((o.value * (o.scale || 1)).toPrecision(12)));
      const problem = o.value === null || o.value === undefined ? null : GWA.numberProblem(o.value, limit);
      const hint = [limit.min !== undefined && limit.min > -1e9 ? limit.min * (o.scale || 1) : null, limit.max !== undefined && limit.max < 1e9 ? limit.max * (o.scale || 1) : null];
      const input = h("input", {
        type: "number", value: shown, step: limit.int && !o.scale ? 1 : "any", placeholder: o.placeholder || "", "data-k": this.key(o.label), disabled: o.disabled,
        title: hint[0] !== null && hint[1] !== null ? `${+hint[0].toFixed(5)} to ${+hint[1].toFixed(5)}` : "", "aria-invalid": problem ? "true" : null,
        onchange: () => {
          const text = input.value.trim();
          if (text === "") { if (o.empty !== undefined) this.edit(() => o.set(o.empty), o.label); else this.later(); return; }
          const v = Number(text) / (o.scale || 1);
          if (Number.isFinite(v)) this.edit(() => o.set(limit.int ? Math.round(v * 1e6) / 1e6 : Number(v.toPrecision(12))), o.label);
        },
      });
      return this.field({ ...o, problem: problem ? `This ${problem}.` : null }, input, ".narrow");
    }
    text(o) {
      const problem = o.check ? o.check(o.value || "") : null;
      const tag = o.long ? "textarea" : "input";
      const input = h(tag, {
        type: o.long ? null : "text", rows: o.long ? o.rows || 3 : null, maxlength: o.max, placeholder: o.placeholder || "", "data-k": this.key(o.label), spellcheck: o.long ? "true" : "false",
        "aria-invalid": problem ? "true" : null, onchange: () => this.edit(() => o.set(input.value), o.label),
      });
      input.value = o.value === null || o.value === undefined ? "" : o.value;
      return this.field({ ...o, problem: problem && (o.value || o.required) ? `This ${problem}.` : null }, input, o.long ? ".wide" : "");
    }
    // options: [[value, label], ...] or [{ group, options }]
    select(o) {
      const same = (v) => String(v) === String(o.value);
      const make = (list) => list.map(([v, label]) => h("option", { value: String(v), selected: same(v) }, label));
      const flat = o.options.flatMap((x) => Array.isArray(x) ? [x] : x.options);
      const known = flat.some(([v]) => same(v));
      const input = h("select", { "data-k": this.key(o.label), disabled: o.disabled, onchange: () => { const hit = flat.find(([v]) => String(v) === input.value); if (hit) (o.quiet ? this.show(() => o.set(hit[0])) : this.edit(() => o.set(hit[0]))); } },
        known ? null : h("option", { value: "", selected: true, disabled: true }, o.value === null || o.value === undefined || o.value === "" ? o.none || "Choose" : String(o.value)),
        o.options.map((x) => Array.isArray(x) ? make([x]) : h("optgroup", { label: x.group }, make(x.options))));
      return this.field(o, input);
    }
    check(o) {
      const input = h("input", { type: "checkbox", checked: !!o.value, "data-k": this.key(o.label), disabled: o.disabled, onchange: () => (o.quiet ? this.show(() => o.set(input.checked)) : this.edit(() => o.set(input.checked))) });
      return h("div.field.tick", {}, h("label", {}, input, h("span", {}, o.label)), o.help ? h("p.help", {}, o.help) : null);
    }
    // Several of a few: options [[value, label]], value is the list of chosen ones.
    several(o) {
      return h("fieldset.field.wide", {}, h("legend", {}, o.label), h("div.choices", {}, o.options.map(([v, label]) => {
        const input = h("input", { type: "checkbox", checked: o.value.includes(v), "data-k": this.key(o.label + v), onchange: () => this.edit(() => o.set(o.options.map(([x]) => x).filter((x) => x === v ? input.checked : o.value.includes(x)))) });
        return h("label", {}, input, h("span", {}, label));
      })), o.help ? h("p.help", {}, o.help) : null);
    }
    button(text, act, o = {}) { return h("button" + (o.cls || ""), { type: "button", title: o.title, disabled: o.disabled, "aria-pressed": o.pressed === undefined ? null : String(o.pressed), "data-k": this.key("b:" + text), onclick: act }, text); }

    // One of the game's planet card pictures. own: what shows without a choice (an id, or null for the game's own).
    picture(o) {
      const all = GWA.data.poiPictures, now = all.list.findIndex((p) => p.id === (o.value || o.own)), rows = Math.ceil(all.cells / all.columns);
      const view = (n) => h("span.card-picture" + (n < 0 || n >= all.cells ? ".none" : ""), { "aria-hidden": "true", style: n < 0 || n >= all.cells ? null : `background-size:${all.columns * 100}% ${rows * 100}%;background-position:${n % all.columns / (all.columns - 1) * 100}% ${Math.floor(n / all.columns) / (rows - 1) * 100}%` });
      const groups = [...new Set(all.list.map((p) => p.group))];
      return h("div.field.wide", {}, h("span.label", {}, "Card picture"), h("div.row", {}, view(now), h("span", {}, now < 0 ? "The game's own" : all.list[now].name, o.value ? null : h("span.help", {}, ` (${o.usual})`)),
        o.value ? this.button(o.reset, () => this.edit(() => o.set(undefined))) : null),
        this.fold("Choose a picture", () => h("div.card-pictures", { "data-scroll": "pictures" }, groups.map((g) => [h("h4", {}, g), h("div.card-grid", {}, all.list.map((p, n) => p.group !== g ? null
          : h("button", { type: "button", "aria-pressed": String(p.id === o.value), "data-k": `pic${o.key}:${p.id}`, onclick: () => this.edit(() => o.set(p.id)) }, view(n), p.name)))])), { key: "pic" + o.key }));
    }

    // A planet by typing its name. set gets the planet number; list limits which planets are offered.
    planet(o) {
      const all = o.list, byName = new Map(all.map((p) => [`${p.name} (${p.i})`, p.i]));
      const id = "pl" + (this.ids = (this.ids || 0) + 1);
      const now = all.find((p) => p.i === o.value);
      const input = h("input", {
        type: "text", list: id, "aria-label": o.label, placeholder: o.placeholder || "Type a planet's name", "data-k": this.key(o.label), spellcheck: "false",
        onchange: () => {
          const text = input.value.trim();
          const hit = byName.has(text) ? byName.get(text) : (all.find((p) => p.name.toLowerCase() === text.toLowerCase()) || all.find((p) => String(p.i) === text) || {}).i;
          if (hit === undefined) { this.later(); return; }
          if (o.clear) input.value = "";
          if (o.quiet) this.show(() => o.set(hit)); else this.edit(() => o.set(hit));
        },
      });
      input.value = now && !o.clear ? `${now.name} (${now.i})` : "";
      return this.field(o, h("span.combo", {}, input, h("datalist", { id }, all.map((p) => h("option", { value: `${p.name} (${p.i})` })))));
    }
    planets(o) {
      return h("div.field.wide", {}, h("span.label", {}, o.label), h("div.chips", {}, o.value.map((i) => {
        const p = o.list.find((x) => x.i === i);
        return h("button.chip", { type: "button", title: "Remove", onclick: () => this.edit(() => o.set(o.value.filter((x) => x !== i))) }, p ? p.name : `planet ${i}`, h("span", {}, "\u00d7"));
      })), o.value.length < (o.most || 999) ? this.planet({ label: "Add a planet", list: o.list.filter((p) => !o.value.includes(p.i)), clear: true, set: (i) => o.set([...o.value, i]) }) : null, o.help ? h("p.help", {}, o.help) : null);
    }

    // A block that opens and closes, and stays that way between redraws.
    fold(title, body, o = {}) {
      const key = o.key || title;
      const open = this.open[key] === undefined ? !!o.open : this.open[key];
      return h("details.fold", { open, ontoggle: (e) => { if (e.target.isConnected && e.target.open !== open) { this.open[key] = e.target.open; if (e.target.open) this.later(); } } },
        h("summary", {}, title, o.note ? h("span.note-inline", {}, o.note) : null), open ? h("div.fold-body", {}, typeof body === "function" ? body() : body) : null);
    }
    tabs(items, now, set) {
      return h("div.tabs", { role: "group" }, items.map(([id, label, badge]) => h("button", { type: "button", "aria-pressed": String(id === now), "data-k": "tab:" + id, onclick: () => this.show(() => set(id)) }, label, badge ? h("span.badge", {}, String(badge)) : null)));
    }
  }
  ui.App = App;
  ui.group = (title, ...kids) => h("section.group", {}, title ? h("h3", {}, title) : null, kids);
  ui.grid = (...kids) => h("div.fields", {}, kids);
  ui.note = (text) => h("p.help", {}, text);

  ui.start = () => {
    const host = document.querySelector("[data-tool]");
    if (!host) return;
    if (!GWA.data) { host.textContent = "The game data for this page did not load. Reload the page."; return; }
    root.gwaTool = new App(host.dataset.tool, host);
  };
})(window);
