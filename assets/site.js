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
    // the role sections, their entries under "On this page" and their reference tables
    for (const s of document.querySelectorAll("[data-role]")) {
      const role = s.dataset.role;
      s.hidden = choice !== "solo" && (role === "solo" || order.indexOf(role) > rank);
    }
    for (const b of document.querySelectorAll(".role-switch button")) b.setAttribute("aria-pressed", String(b.dataset.show === choice));
    const note = document.querySelector(".role-empty");
    if (note) note.hidden = [...document.querySelectorAll(".role-section")].some((s) => !s.hidden);
    const empty = ![...document.querySelectorAll(".reference-group")].some((g) => !g.hidden);
    for (const e of document.querySelectorAll(".reference, .to-reference")) e.hidden = empty;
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
  // a link to a heading further down lands in the right place once the hidden sections are gone
  if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();

// "On this page" sits above the chapter on a narrow screen, so it starts folded there
if (matchMedia("(max-width: 900px)").matches) document.querySelector(".contents details")?.removeAttribute("open");

// Install: each download button goes straight to its file in the newest release. Without an answer from GitHub the
// buttons keep opening the release's page.
(async () => {
  const links = document.querySelectorAll("a[data-file]");
  if (links.length === 0) return;
  try {
    const answer = await fetch("https://api.github.com/repos/thexant/GWA/releases/latest");
    if (!answer.ok) return;
    const release = await answer.json();
    for (const link of links) {
      const [start, end] = link.dataset.file.split("*");
      const file = release.assets.find((a) => a.name.startsWith(start) && a.name.endsWith(end) && /^[0-9.]+$/.test(a.name.slice(start.length, a.name.length - end.length)));
      if (file) link.href = file.browser_download_url;
    }
    const version = document.getElementById("release-version");
    if (version) version.textContent = `Version ${release.tag_name.replace(/^v/, "")} · `;
  } catch { /* offline or blocked: the release's page */ }
})();
