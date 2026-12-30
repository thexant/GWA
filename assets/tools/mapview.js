"use strict";
// The galaxy map's view: panning, zooming, pinching and finding the planet under the pointer. The Map and Scenario Creators
// (mapedit.js) and the Chapter Creator (chapter.js) draw their own map on it.
(function (root) {
  const GWA = root.GWA, NS = "http://www.w3.org/2000/svg";
  const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.append(e); return e; };
  const whole = () => ({ x: -1.06, y: -1.06, w: 2.12, h: 2.12 });

  class MapView {
    constructor() {
      this.box = whole(); this.pointers = new Map();
      this.svg = svgEl("svg", { class: "map-svg", role: "img", "aria-label": "Map of the galaxy" });
      this.svg.addEventListener("pointerdown", (e) => this.down(e));
      this.svg.addEventListener("pointermove", (e) => this.moved(e));
      for (const end of ["pointerup", "pointercancel"]) this.svg.addEventListener(end, (e) => this.up(e));
      this.svg.addEventListener("wheel", (e) => { e.preventDefault(); this.zoom(this.point(e), e.deltaY < 0 ? 0.82 : 1.22); }, { passive: false });
    }

    // ---- what a map fills in
    planets() { return []; }      // those that can be clicked: { i, x, y }
    draw() {}
    begin(hit) {}                 // a press; may turn this.act.kind into something other than "pan"
    drag(at) {}                   // a drag that is not panning
    click(at, hit) {}
    finish() { this.act = null; }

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
      for (const p of this.planets()) { const far = Math.hypot(p.x - at.x, -p.y - at.y); if (far < d) { d = far; best = p; } }
      return best;
    }
    center(p) {
      const inside = p.x > this.box.x && p.x < this.box.x + this.box.w && -p.y > this.box.y && -p.y < this.box.y + this.box.h;
      if (!inside || this.box.w > 1.6) { const w = Math.min(this.box.w, 0.8); this.box = { x: p.x - w / 2, y: -p.y - w / 2, w, h: w }; }
    }
    zoomButtons(app) {
      const by = (f) => () => this.zoom({ x: this.box.x + this.box.w / 2, y: this.box.y + this.box.h / 2 }, f);
      return [app.button("+", by(0.7), { title: "Zoom in" }), app.button("\u2212", by(1.4), { title: "Zoom out" }), app.button("Whole map", () => { this.box = whole(); this.draw(); })];
    }

    // ---- the pointer
    down(e) {
      if (e.button) return;
      this.svg.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pointers.size > 1) { this.finish(); this.act = { kind: "pinch" }; return; }
      const hit = this.hit(this.point(e), e.pointerType === "touch" ? 24 : 15);
      this.act = { kind: "pan", x: e.clientX, y: e.clientY, hit, far: false };
      this.begin(hit);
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
      if (this.act.kind === "pan") { this.box.x -= (e.clientX - before[0]) * at.s; this.box.y -= (e.clientY - before[1]) * at.s; this.draw(); } else this.drag(at);
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
    }
    up(e) {
      this.pointers.delete(e.pointerId);
      const act = this.act;
      if (!act || act.kind === "pinch") { if (!this.pointers.size) this.act = null; return; }
      if (act.changed) { this.finish(); return; }
      this.act = null;
      if (act.far || e.type === "pointercancel") return;
      this.click(this.point(e), act.hit);
    }
  }
  GWA.MapView = MapView;
  GWA.svgEl = svgEl;
})(window);
