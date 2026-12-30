import { boot } from "./ui.js";

// The platform serves the generator iframe with an empty lang attribute;
// the app is English, so declare it for assistive tech and crawlers.
document.documentElement.lang = "en";

boot();

// Fade-in scrollbars (see the scrollbars block in src/styles.css): scrollbars are
// transparent at rest and only appear while their pane is actually scrolling.
// A capture-phase listener catches every scroller (panes, modals, the document)
// without any of them having to opt in; the class is removed ~900ms after the
// last scroll event in that element.
{
  const timers = new WeakMap();
  const markScrolling = (el) => {
    if (!el || el === document || el.nodeType !== 1) {
      el = document.documentElement;
    }
    el.classList.add("ns-scrolling");
    clearTimeout(timers.get(el));
    timers.set(el, setTimeout(() => el.classList.remove("ns-scrolling"), 900));
  };
  document.addEventListener("scroll", (e) => markScrolling(e.target), { capture: true, passive: true });
}

// Stepped library cards (see "Novel Studio 3.1" in src/styles.css): each novel card
// cycles cover → story → progress panes every ~3s (the cult-ui useNumberCycler
// pattern), pauses while hovered/focused, jumps when a step pill is clicked, and a
// radial spotlight follows the cursor (--ns-x/--ns-y, the mouse-move glow). All
// delegated on document, so library re-renders need no rewiring. Under
// prefers-reduced-motion nothing cycles and cards open on the Story pane.
{
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const setStep = (card, idx) => {
    const panes = card.querySelectorAll("[data-pane]");
    if (!panes.length) return;
    const total = panes.length;
    idx = ((idx % total) + total) % total;
    card.dataset.step = String(idx);
    panes.forEach((p, i) => p.classList.toggle("is-active", i === idx));
    card.querySelectorAll(".nc-step").forEach((s, i) => {
      s.classList.toggle("is-current", i === idx);
      s.classList.toggle("is-completed", i < idx);
      const dot = s.querySelector(".nc-step-dot");
      if (dot) dot.textContent = i < idx ? "✓" : String(i + 1);
    });
  };
  const armCard = (card, delay = 3000) => { card.dataset.next = String(Date.now() + delay); };
  const initCards = () => {
    document.querySelectorAll(".novel-card[data-steps]").forEach((card) => {
      if (!card.dataset.init) {
        card.dataset.init = "1";
        armCard(card);
        if (reducedMotion) setStep(card, 1);
      }
    });
  };
  // step pills: jump straight to that pane (and restart this card's 3s clock)
  document.addEventListener("click", (e) => {
    const pill = e.target.closest ? e.target.closest(".nc-step") : null;
    if (!pill) return;
    const card = pill.closest(".novel-card");
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    setStep(card, Number(pill.dataset.goto || 0));
    armCard(card);
  });
  // cursor spotlight (rAF-batched; --ns-x/--ns-y feed the ::before radial in CSS)
  let spotEvent = null, spotQueued = false;
  document.addEventListener("mousemove", (e) => {
    spotEvent = e;
    if (spotQueued) return;
    spotQueued = true;
    requestAnimationFrame(() => {
      spotQueued = false;
      const ev = spotEvent;
      if (!ev || !ev.target || !ev.target.closest) return;
      const card = ev.target.closest(".novel-card, .pub-card, .wiz-card, .ns-bento-card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--ns-x", `${Math.round(ev.clientX - r.left)}px`);
      card.style.setProperty("--ns-y", `${Math.round(ev.clientY - r.top)}px`);
    });
  }, { passive: true });
  // the cycler: 1s poll, advancing every card whose 3s is due and that is not
  // hovered/focused (hovering a card to read its premise must not yank it away).
  // (No document.hidden guard: the editor preview tab reports hidden even while
  // visible, and browsers throttle timers in truly hidden tabs on their own.)
  initCards();
  setInterval(() => {
    if (reducedMotion) return;
    initCards();
    document.querySelectorAll(".novel-card[data-steps]").forEach((card) => {
      if (card.matches(":hover") || card.contains(document.activeElement)) { armCard(card); return; }
      if (Date.now() >= Number(card.dataset.next || 0)) {
        setStep(card, Number(card.dataset.step || 0) + 1);
        armCard(card);
      }
    });
  }, 1000);
}

// Magnifying dock (see "Novel Studio 3.2" in src/styles.css): the topbar icon
// cluster and the storyteller transport swell toward the cursor with a
// spring-smoothed scale (tent falloff, like the framer-motion Dock's
// distance transform) and gain floating tooltips from their titles
// (DockLabel pattern; title → data-tip + aria-label, native tooltip retired).
// Scale-only, so no target ever moves. Skipped entirely on touch devices and
// under prefers-reduced-motion. Containers (#topbar/#player) are persistent
// elements whose innards re-render, so listeners + a MutationObserver live
// on them and always act on the current buttons.
{
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CLUSTERS = [
    { rootSel: "#topbar", itemSel: ".icon-btn", maxBoost: 0.38, distance: 110 },
    { rootSel: "#player", itemSel: ".pl-play, .pl-step, .pl-stop", maxBoost: 0.5, distance: 90 },
  ];
  // tooltips from titles (also gives title-only buttons an accessible name)
  const applyTips = (root, itemSel) => {
    root.querySelectorAll(itemSel).forEach((btn) => {
      const title = btn.getAttribute("title");
      if (title && !btn.dataset.tip) {
        btn.dataset.tip = title;
        if (!btn.hasAttribute("aria-label")) btn.setAttribute("aria-label", title);
        btn.removeAttribute("title");
      }
    });
  };
  const states = new WeakMap(); // el -> {s, v, target}
  const active = new Set();
  let rafId = null;
  const stateOf = (el) => {
    let st = states.get(el);
    if (!st) { st = { s: 1, v: 0, target: 1 }; states.set(el, st); }
    return st;
  };
  const tick = () => {
    let settled = true;
    for (const el of active) {
      const st = states.get(el);
      if (!st) continue;
      st.v += (st.target - st.s) * 0.18; // spring stiffness
      st.v *= 0.72;                      // damping
      st.s += st.v;
      if (Math.abs(st.target - st.s) > 0.002 || Math.abs(st.v) > 0.002) settled = false;
      else st.s = st.target;
      if (st.s > 1.001) {
        el.style.transform = `scale(${st.s.toFixed(3)})`;
        el.style.zIndex = "6";
      } else {
        el.style.transform = "";
        el.style.zIndex = "";
      }
    }
    if (!settled) { rafId = requestAnimationFrame(tick); return; }
    rafId = null;
    active.clear();
  };
  const kick = () => { if (!rafId) rafId = requestAnimationFrame(tick); };
  for (const { rootSel, itemSel, maxBoost, distance } of CLUSTERS) {
    const root = document.querySelector(rootSel);
    if (!root) continue;
    applyTips(root, itemSel);
    new MutationObserver(() => applyTips(root, itemSel)).observe(root, { childList: true, subtree: true });
    if (!finePointer || reducedMotion) continue;
    root.addEventListener("pointermove", (e) => {
      root.querySelectorAll(itemSel).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        const d = Math.abs(e.clientX - (r.left + r.width / 2));
        const influence = Math.max(0, 1 - d / distance);
        stateOf(el).target = 1 + maxBoost * influence;
        active.add(el);
      });
      kick();
    }, { passive: true });
    root.addEventListener("pointerleave", () => {
      root.querySelectorAll(itemSel).forEach((el) => { stateOf(el).target = 1; active.add(el); });
      kick();
    });
  }
}

// #statusbar is pinned to the viewport bottom (see styles.css); keep
// --statusbar-h in sync with its real height so #app always reserves
// exactly the space it occupies.
const statusbarEl = document.getElementById("statusbar");
if (statusbarEl && typeof ResizeObserver !== "undefined") {
  const syncStatusbarHeight = () =>
    document.documentElement.style.setProperty("--statusbar-h", `${statusbarEl.offsetHeight}px`);
  syncStatusbarHeight();
  new ResizeObserver(syncStatusbarHeight).observe(statusbarEl);
}
