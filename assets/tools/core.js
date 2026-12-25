"use strict";
// What every creator tool shares and the page does not need: reading and writing the mod's JSON without losing anything,
// undo, drafts, and the checks for names and text. tests/site-tools-samples.js runs this file in Node.
(function (root) {
  const GWA = root.GWA = root.GWA || {};
  GWA.data = root.GWA_DATA;

  // ---- JSON. Campaign files hold 64-bit whole numbers, which a browser's own parser rounds. Those stay as text here.

  class Big {
    constructor(text) { this.text = text; }
    toString() { return this.text; }
    toJSON() { return Number(this.text); }
  }

  function parse(text) {
    let at = 0;
    if (text.charCodeAt(0) === 0xFEFF) at = 1;
    const fail = (what) => {
      const lines = text.slice(0, at).split("\n");
      throw new Error(`${what} at line ${lines.length}, column ${lines[lines.length - 1].length + 1}`);
    };
    const space = () => { while (at < text.length && " \t\r\n".includes(text[at])) at++; };
    const string = () => {
      const start = at++;
      while (at < text.length && text[at] !== "\"") { if (text[at] === "\n") fail("A text is not closed"); at += text[at] === "\\" ? 2 : 1; }
      if (at >= text.length) { at = start; fail("A text is not closed"); }
      at++;
      try { return JSON.parse(text.slice(start, at)); } catch { at = start; return fail("A text has a bad character"); }
    };
    const value = (depth) => {
      if (depth > 200) fail("Too many nested parts");
      space();
      const c = text[at];
      if (c === "{") {
        const out = {};
        at++; space();
        if (text[at] === "}") { at++; return out; }
        for (;;) {
          space();
          if (text[at] !== "\"") fail("Expected a key in quotes");
          const key = string();
          space();
          if (text[at] !== ":") fail("Expected ':'");
          at++;
          const item = value(depth + 1);
          if (key === "__proto__") fail("A key is not allowed");
          out[key] = item;
          space();
          if (text[at] === ",") { at++; continue; }
          if (text[at] === "}") { at++; return out; }
          fail("Expected ',' or '}'");
        }
      }
      if (c === "[") {
        const out = [];
        at++; space();
        if (text[at] === "]") { at++; return out; }
        for (;;) {
          out.push(value(depth + 1));
          space();
          if (text[at] === ",") { at++; continue; }
          if (text[at] === "]") { at++; return out; }
          fail("Expected ',' or ']'");
        }
      }
      if (c === "\"") return string();
      for (const [word, meaning] of [["true", true], ["false", false], ["null", null]]) {
        if (text.startsWith(word, at)) { at += word.length; return meaning; }
      }
      const number = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(at, at + 400));
      if (!number) fail(at >= text.length ? "The file ends too early" : "Unexpected character");
      at += number[0].length;
      const n = Number(number[0]);
      if (!Number.isFinite(n)) fail("A number is too large");
      return !number[2] && !number[3] && !Number.isSafeInteger(n) ? new Big(number[0]) : n;
    };
    const result = value(0);
    space();
    if (at < text.length) fail("Unexpected text after the end");
    return result;
  }

  const primitive = (v) => v === null || typeof v !== "object" || v instanceof Big;
  const scalar = (v) => v instanceof Big ? v.text : JSON.stringify(v === undefined ? null : v);
  const keysOf = (o) => Object.keys(o).filter((k) => o[k] !== undefined);

  function write(v) {
    if (primitive(v)) return scalar(v);
    if (Array.isArray(v)) return "[" + v.map(write).join(",") + "]";
    return "{" + keysOf(v).map((k) => JSON.stringify(k) + ":" + write(v[k])).join(",") + "}";
  }

  // One line per planet row or list item, so a file stays readable in a text editor.
  const flat = (v) => primitive(v) || (Array.isArray(v) ? v.every(primitive) : Object.values(v).every((x) => primitive(x) || (Array.isArray(x) && x.every(primitive))));
  function format(value, indent = "") {
    if (primitive(value)) return scalar(value);
    const inner = indent + "  ";
    if (Array.isArray(value)) {
      if (!value.length || value.every(primitive)) return write(value);
      return "[\n" + value.map((v) => inner + (flat(v) ? write(v) : format(v, inner))).join(",\n") + "\n" + indent + "]";
    }
    const keys = keysOf(value);
    if (!keys.length) return "{}";
    return "{\n" + keys.map((k) => inner + JSON.stringify(k) + ": " + format(value[k], inner)).join(",\n") + "\n" + indent + "}";
  }

  const clone = (v) => primitive(v) ? v : Array.isArray(v) ? v.map(clone) : Object.fromEntries(keysOf(v).map((k) => [k, clone(v[k])]));
  const equal = (a, b) => write(a) === write(b);
  GWA.json = { parse, write, format, Big };
  GWA.clone = clone;
  GWA.equal = equal;
  GWA.isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Big);

  // ---- Paths such as "highCommand.limit". "community.settings#3" is the fourth value of a "0:24:1:2" text.

  GWA.get = (from, path) => {
    const [plain, part] = path.split("#");
    let v = from;
    for (const key of plain.split(GWA.pathSplit(plain))) v = v === null || v === undefined ? undefined : v[key];
    if (part === undefined) return v;
    return typeof v === "string" ? v.split(":")[+part] : undefined;
  };
  // Strategy rules have dots in their own names, so their path uses "/" ("strategy/rules/seaf.price").
  GWA.pathSplit = (path) => path.includes("/") ? "/" : ".";
  GWA.set = (into, path, value) => {
    const [plain, part] = path.split("#");
    const keys = plain.split(GWA.pathSplit(plain));
    let at = into;
    for (const key of keys.slice(0, -1)) {
      if (at[key] === null || typeof at[key] !== "object") at[key] = {};
      at = at[key];
    }
    const last = keys[keys.length - 1];
    if (part === undefined) { if (value === undefined) delete at[last]; else at[last] = value; return; }
    const words = String(at[last]).split(":");
    words[+part] = String(value);
    at[last] = words.join(":");
  };

  // ---- Checks (DirectorPlaceNames.ValidName, DirectorNames.Valid)

  const printable = (text) => { for (const c of text) { const code = c.codePointAt(0); if (code < 32 || code > 126) return c; } return null; };

  GWA.nameProblem = (text) => {
    if (typeof text !== "string" || !text.length) return "is empty";
    if (text.length > 40) return "is longer than 40 characters";
    if (text.trim() !== text) return "starts or ends with a space";
    const bad = printable(text);
    if (bad) return `uses a character the game cannot show (${bad})`;
    if (/[;_]/.test(text)) return "uses ; or _";
    return null;
  };
  // Free text of a card or note: like a name, but longer and allowed to be empty.
  GWA.textProblem = (text, max, marks = true) => {
    if (typeof text !== "string") return "is not text";
    if (text.length > max) return `is longer than ${max} characters`;
    const bad = printable(text);
    if (bad) return `uses a character the game cannot show (${bad === "\n" ? "a line break" : bad})`;
    if (marks && /[;_]/.test(text)) return "uses ; or _";
    return null;
  };
  GWA.idProblem = (id) => /^[a-z0-9-]{1,32}$/.test(id) ? null : "must be 1 to 32 small letters, digits or -";
  GWA.fileProblem = (name) => /^[A-Za-z0-9_-]{1,32}$/.test(name) ? null : "Use 1 to 32 letters, digits, - or _ for the file name.";
  // A free id from a name: "Frontier Raiders" becomes frontier-raiders, then frontier-raiders-2.
  GWA.freeId = (name, taken) => {
    const base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28) || "new";
    let id = base;
    for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
    return id;
  };

  // Something new gets its id from the first name it is given.
  GWA.renamedId = (id, name, taken) => /^new-/.test(id) && name ? GWA.freeId(name, taken.filter((x) => x !== id)) : id;

  // A number against a limit of the catalogue: { min, max, int, above, below } (above and below: the limit itself is refused).
  GWA.numberProblem = (v, limit = {}) => {
    if (v instanceof Big) return null;
    if (typeof v !== "number" || !Number.isFinite(v)) return "needs a number";
    if (limit.int && !Number.isInteger(v)) return "needs a whole number";
    if (limit.min !== undefined && (limit.above ? v <= limit.min : v < limit.min)) return limit.above ? `must be above ${limit.min}` : `must be at least ${limit.min}`;
    if (limit.max !== undefined && (limit.below ? v >= limit.max : v > limit.max)) return limit.below ? `must be below ${limit.max}` : `must be at most ${limit.max}`;
    return null;
  };

  GWA.hex32 = () => [...root.crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  GWA.utc = () => new Date().toISOString().replace("Z", "0000Z");
  GWA.plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
  GWA.owners = ["", "Super Earth", "Terminids", "Automatons", "Illuminate"];

  // ---- Undo. The tools edit their document in place; commit() records what it was before.

  GWA.History = class {
    constructor(doc) { this.reset(doc); }
    reset(doc) { this.doc = doc; this.now = write(doc); this.past = []; this.future = []; this.key = null; }
    // Edits with the same key in quick succession (typing, dragging) are one step.
    commit(key = null, time = Date.now()) {
      const next = write(this.doc);
      if (next === this.now) return false;
      if (!(key && key === this.key && time - this.time < 1200)) { this.past.push(this.now); if (this.past.length > 150) this.past.shift(); }
      this.future = [];
      this.now = next; this.key = key; this.time = time;
      return true;
    }
    step(from, to) {
      if (!from.length) return false;
      to.push(this.now);
      this.now = from.pop();
      this.doc = parse(this.now);
      this.key = null;
      return true;
    }
    undo() { return this.step(this.past, this.future); }
    redo() { return this.step(this.future, this.past); }
  };

  // ---- Drafts, kept in this browser only

  GWA.store = {
    get(key) { try { return root.localStorage.getItem("gwa-tool-" + key); } catch { return null; } },
    set(key, value) { try { root.localStorage.setItem("gwa-tool-" + key, value); return true; } catch { return false; } },
    remove(key) { try { root.localStorage.removeItem("gwa-tool-" + key); } catch { /* storage off */ } },
  };
  // Another tool's draft, if this browser holds one that has been worked on: { name, doc }.
  GWA.draft = (tool) => {
    const text = GWA.store.get(tool);
    if (!text) return null;
    try { const d = parse(text); return d && d.doc ? d : null; } catch { return null; }
  };

  GWA.tools = GWA.tools || {};
  if (typeof module !== "undefined") module.exports = GWA;
})(typeof globalThis !== "undefined" ? globalThis : window);
