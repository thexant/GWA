"use strict";
// How to play: the role switcher. "Everything" shows every section (a single-player campaign holds every role);
// a role shows its own sections and those of the roles below it. The choice is kept between pages.
(() => {
  const order = ["player", "highcommand", "gamemaster", "admin"];
  const key = "gwa-guide-role";
  const switches = document.querySelectorAll(".role-switch");
  if (switches.length === 0) return;

  function apply(choice) {
    const rank = order.indexOf(choice);
    for (const s of document.querySelectorAll(".role-section")) {
      const role = s.dataset.role;
      s.hidden = choice !== "solo" && (role === "solo" || order.indexOf(role) > rank);
    }
    for (const t of document.querySelectorAll(".guide-list .tag")) {
      t.classList.toggle("dim", choice !== "solo" && order.indexOf(t.dataset.tag) > rank);
    }
    for (const b of document.querySelectorAll(".role-switch button")) b.setAttribute("aria-pressed", String(b.dataset.show === choice));
    const note = document.querySelector(".role-empty");
    if (note) note.hidden = [...document.querySelectorAll(".role-section")].some((s) => !s.hidden);
  }

  let saved = "solo";
  try { saved = localStorage.getItem(key) || "solo"; } catch { /* storage off: the default */ }
  if (saved !== "solo" && order.indexOf(saved) < 0) saved = "solo";
  for (const b of document.querySelectorAll(".role-switch button")) {
    b.addEventListener("click", () => {
      try { localStorage.setItem(key, b.dataset.show); } catch { /* storage off */ }
      apply(b.dataset.show);
    });
  }
  apply(saved);
})();
