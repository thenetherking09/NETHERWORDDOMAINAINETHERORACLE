// Novel Studio — UI layer (three novel types: general + 18+ dark + 18+ erotic).
import * as S from "./store.js";
import * as G from "./generate.js";
import * as X from "./export.js";
import * as GAL from "./gallery.js";
import * as TTS from "./tts.js";
import * as PF from "./perform.js";
import * as P from "./prompt.js";
import * as ACT from "./user-activity.js";
import { renderProse, renderProseSegmented, segmentProse, stripProse } from "./prose.js";
import { enhance, tagPickerHtml, openList, closeAll, isListOpen } from "./dropdown.js";
import {
  GENRES, TONES, PROSE_STYLES, VOCAB_LEVELS, EXPLICITNESS_LEVELS, PACING,
  FOCUS_OPTIONS, KINK_PRESETS, POV_MODES, GENDERS, TENSES, TABS, defaultBible,
  GENERAL_GENRES, GENERAL_TONES, RATINGS, VIOLENCE_LEVELS, LANG_LEVELS, TROPE_PRESETS, SCENE_PURPOSES, WORLD_KINDS, STORY_TIMES, storyTimeLabel,
  ARC_TEMPLATES, arcTemplate, arcStageLabel,
  genresForMode, genresForFlavour, tonesForMode, tonesForFlavour,
  FLAVOURS, flavourEntry, normalizeFlavour, modeForFlavour,
  PROGRESSIONS, progressionEntry,
} from "./presets.js";

const $ = (id) => document.getElementById(id);
const esc = X.escapeHtml;
const lsGet = (k, def = "") => { try { return localStorage.getItem(k) || def; } catch (e) { return def; } };
const lsSet = (k, v) => { try { if (v == null || v === "") localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } };

// Creator credit — shown in the topbar. Keep in sync with
// the $meta title/description in main.pjs and the CREDIT constant in export.js.
const CREDIT = "Thea Nightshade";

// Public library UI is hidden for now (owner decision, Dec 2026): flip to true to restore
// the tab and publish entry points. All library/publish code below stays intact.
const SHOW_PUBLIC_LIBRARY = false;

const TABC = { director: "✎", cast: "☺", bible: "❖", world: "🗺", memory: "◈" };

const ui = {
  mode: "library",
  novel: null,
  tab: "director",
  streaming: false,
  busy: false,
  status: "",
  editScene: false,
  editDraft: "",
  suggestions: [],
  suggestionsLoading: false,
  auto: null,
  metaFill: null,
  _metaAutoTried: new Set(),
  director: blankDirector(),
  theme: "dark",
  fontSize: 18,
  focusMode: false,
  closed: ["memory-rebuild"],
  closedChapters: new Set(),
  rail: { sidebar: true, panel: true },
  sidebarW: 272,
  panelW: 340,
  dockH: 0,
  panelSceneId: null,
  perfRunning: false,
  perfStatus: "",
  _hl: null,
  _playerOpen: false,
  libQuery: "",
  libAiPicks: [],
  libFilter: "all",
  wizardMode: null,
  wizardFlavour: null,
  view: "scene",
  manuscriptScope: "chapter",
  book: { open: false, blocks: [], pages: [], start: 0, spread: 1, dir: 0, flipping: false, pendingPaginate: false, novelId: null, anchor: null, returnFocus: null, chapterStarts: [] },
  libTab: "mine",
  pub: { loading: false, books: null, error: "", isDev: null, reading: null, ep: 0, filter: "all" },
  planDraft: null,
  arcDraft: null,
  worldSuggestions: null,
  page: null, // "profile" | "settings" (library-mode pages)
  profileTab: "overview",
  profileQuery: "",
  profileName: lsGet("ens_profileName.v1"),
  profileBio: lsGet("ens_profileBio.v1"),
  profileBanner: lsGet("ens_profileBanner.v1", "astral"),
  profileJoined: lsGet("ens_profileJoined.v1", new Date().toLocaleDateString(undefined, { month: "short", year: "numeric" })),
  userAvatar: ACT.getUserAvatar(),
  pendingAvatar: undefined,
  bookmarks: (() => { try { const a = JSON.parse(lsGet("ens_bookmarks.v1", "[]")); return Array.isArray(a) ? a : []; } catch (e) { return []; } })(),
};

let galState = null;
const galUrls = new Map();
const galRecs = new Map();

let memoryQueue = Promise.resolve();

function blankDirector() {
  return { beat: "", presentIds: [], location: "", time: "", mood: "", purpose: "", focus: "Balanced", pacing: "", heat: "", acts: "", avoid: "", notes: "" };
}

/* Writing flavour (`bible.flavour`: closed / explicit / dark) decides how the
   content is written and alone selects the prompt bible and flavour fields.
   Genre is only the subject — any subject can be written in any flavour.
   Legacy novels without a flavour field infer once from mode/genre. The
   stored `novel.mode` is derived from the flavour (closed→general). */
function flavourOf(novel) { const b = (novel && novel.bible) || {}; return normalizeFlavour(b.flavour, novel && novel.mode, b.genre); }
function isGeneral(novel) { return !!novel && flavourOf(novel) === "closed"; }
function isDark(novel) { return !!novel && flavourOf(novel) === "dark"; }
function isErotic(novel) { return !!novel && flavourOf(novel) === "explicit"; }
function isNonErotic(novel) { return !!novel && !isErotic(novel); }
function novelModeUi(novel) { return modeForFlavour(flavourOf(novel)); }
function isAdultMode(novel) { return !!novel && !isGeneral(novel); }
/* 18+ features are off by default (platform content-warning guidance): erotic
   entry points, filters and novels stay hidden until the user explicitly
   opts in on this device. The choice persists in settings. */
function adultEnabled() { return S.getSettings().adultFeatures === true; }
/* General public-library novels are open to every reader. 18+ public titles sit behind two
   self-declared gates: the persistent adult-features opt-in above, and a per-session age
   confirmation (sessionStorage resets when the tab closes). A page cannot verify age. */
function pubAgeConfirmed() { try { return sessionStorage.getItem("ens_pub_age18") === "1"; } catch (e) { return false; } }
function pubSetAgeConfirmed() { try { sessionStorage.setItem("ens_pub_age18", "1"); } catch (e) {} }
function pubBookMode(book) { return book && book.mode === "general" ? "general" : "erotic"; }
function pubIsAdultBook(book) { return pubBookMode(book) !== "general"; }
function pubAdultUnlocked() { return adultEnabled() && pubAgeConfirmed(); }
function pubCanReadBook(book) { return !pubIsAdultBook(book) || pubAdultUnlocked(); }
function modeBadge(novel) {
  return isGeneral(novel)
    ? `<span class="mode-badge mb-general">General</span>`
    : `<span class="mode-badge mb-erotic">18+</span>`;
}
function genresFor(novel) { return genresForFlavour(flavourOf(novel), { adultFeatures: adultEnabled() || isAdultMode(novel) }); }
function tonesFor(novel) { return tonesForFlavour(flavourOf(novel)); }

/* ---------------- small helpers ---------------- */

function splitList(str) {
  return String(str == null ? "" : str).split(",").map(s => s.trim()).filter(Boolean);
}

const NUM_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];

function chapterCustomTitle(ch) {
  const t = String(ch.title || "").trim();
  if (!t) return "";
  const norm = t.toLowerCase().replace(/^(chapter|ch)\.?\s*/, "").replace(/[^a-z0-9]/g, "");
  const word = NUM_WORDS[ch.number] || "";
  if (norm === String(ch.number) || (word && norm === word)) return "";
  return t;
}

// Line 1 of a sidebar scene entry: the author's/AI's scene title when there is
// one, otherwise the start of the beat (the pre-title behaviour).
function sceneDisplayTitle(sc) {
  const t = String((sc && sc.title) || "").trim();
  if (t) return t;
  const beat = String((sc && sc.beat) || "");
  return beat ? beat.slice(0, 90) + (beat.length > 90 ? "…" : "") : "(no beat yet)";
}

// "Opening scene" tag for a chapter's first scene. Derived from position
// (store.isOpeningScene) and rendered beside — never inside — the scene
// title, so scene.title stays exactly what the author/AI set.
function openingTagHtml(ch, sc) {
  return S.isOpeningScene(ch, sc) ? `<span class="tag opening-tag" title="The first episode of this chapter">${esc(S.OPENING_SCENE_LABEL)}</span>` : "";
}

// Records a hand-set scene title. A non-empty title is author-owned
// (titleEdited) so extraction/backfill never overwrites it; clearing the
// title hands ownership back to the AI — callers must then kick
// refillClearedSceneTitle() so the AI re-runs at once instead of leaving
// the beat-snippet fallback showing until reload / the sidebar button.
function setSceneTitle(sc, value) {
  const t = String(value || "").trim().replace(/\s+/g, " ").slice(0, 80);
  sc.title = t;
  sc.titleEdited = t !== "";
}

function options(list, selected, { valueKey, labelKey, hintKey } = {}) {
  return list.map(item => {
    const v = valueKey ? item[valueKey] : item;
    const l = labelKey ? item[labelKey] : item;
    const h = hintKey ? item[hintKey] : "";
    return `<option value="${esc(v)}"${String(v) === String(selected) ? " selected" : ""}${h ? ` data-hint="${esc(h)}"` : ""}>${esc(l)}</option>`;
  }).join("");
}

// Programmatic focus must never scroll the page: on mobile engines the default
// focus scroll jumps the layout (and, pre-fix, flashed dropdowns shut). Fields
// are always focused in situ; modal fields are first in their scroll container.
function focusNoScroll(el) {
  if (!el || typeof el.focus !== "function") return;
  try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
}

// Narrow layout = phone portrait OR short landscape (height <= 500px at desktop
// widths, where the rails would otherwise squeeze the stage). CSS mirrors this
// with max-width:820px plus #app.phone-short under max-height:500px.
function isNarrowLayout() { return window.innerWidth <= 820 || window.innerHeight <= 500; }

// When the virtual keyboard opens (visual viewport shrinks well below its last
// size), scroll ONLY the focused field's own container so the field sits above
// the keyboard — never the window or outer ancestors.
function revealFocused() {
  const el = document.activeElement;
  if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "")) return;
  const vv = window.visualViewport;
  if (!vv) return;
  let c = el.parentElement;
  while (c && c !== document.body) {
    const cs = getComputedStyle(c);
    if (/(auto|scroll)/.test(cs.overflowY) && c.scrollHeight > c.clientHeight + 4) break;
    c = c.parentElement;
  }
  if (!c || c === document.body) return;
  const r = el.getBoundingClientRect();
  const viewBottom = vv.offsetTop + vv.height;
  if (r.bottom > viewBottom) c.scrollTop = Math.max(0, c.scrollTop + (r.bottom - viewBottom) + 10);
  else if (r.top < vv.offsetTop) c.scrollTop = Math.max(0, c.scrollTop - ((vv.offsetTop - r.top) + 10));
}

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 3200);
}

// Reader-level activity (writer profile, never a story character). Best-effort:
// achievement toasts are a bonus, never a reason to interrupt writing.
function activityCtx() {
  const entries = S.getIndex();
  const visible = adultEnabled() ? entries : entries.filter(e => e.mode === "general");
  return {
    novels: entries.length,
    adultNovels: entries.filter(e => e.mode !== "general").length,
    bookmarks: ui.bookmarks.length,
    chapters: visible.reduce((a, e) => a + (e.chapters || 0), 0),
    episodes: visible.reduce((a, e) => a + (e.scenes || 0), 0),
    visits: 0,
  };
}
function logAct(kind, label = "", detail = "") {
  try {
    const entry = ACT.recordActivity(kind, label, detail);
    for (const a of ACT.checkAchievementUnlocks(ACT.loadActivity(), activityCtx())) {
      toast(`✦ Achievement unlocked: ${a.title}`);
    }
    return entry;
  } catch (e) { return null; }
}

function busy(on, msg) {
  ui.busy = on;
  ui.status = msg || "";
  renderStatus();
}

let confirmResolve = null;
function confirmDialog(message, { danger = true, yes = "Delete" } = {}) {
  return new Promise(resolve => {
    openModal({
      title: "Are you sure?",
      body: `<p class="confirm-msg">${esc(message)}</p>`,
      footer: `<button class="btn ghost" onclick="App.resolveConfirm(false)">Cancel</button>
               <button class="btn ${danger ? "danger" : "primary"}" onclick="App.resolveConfirm(true)">${esc(yes)}</button>`,
    });
    confirmResolve = resolve;
  });
}

/* ---------------- modal ---------------- */

function openModal({ title, body, footer, wide = false, onMount, icon = "" }) {
  closeModal();
  const root = $("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop" onclick="App.closeModal(event)">
      <div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true" onclick="event.stopPropagation()">
        <header class="modal-head">
          <h2>${icon ? `<span class="modal-icon">${icon}</span>` : ""}${esc(title)}</h2>
          <button class="icon-btn" onclick="App.closeModal()" aria-label="Close">✕</button>
        </header>
        <div class="modal-body">${body}</div>
        ${footer ? `<footer class="modal-foot">${footer}</footer>` : ""}
      </div>
    </div>`;
  enhance(root);
  root.querySelector(".modal-body").scrollTop = 0;
  if (onMount) onMount(root);
}
function closeModal(e) {
  if (e && e.target && !e.target.classList.contains("modal-backdrop")) return;
  closeAll();
  $("modalRoot").innerHTML = "";
  const resolve = confirmResolve;
  confirmResolve = null;
  if (resolve) resolve(false);
}
function modalKeys(e) {
  if (galState) return;
  if (e.key === "Escape" && $("modalRoot").firstElementChild) {
    if (!e.defaultPrevented && !isListOpen()) closeModal();
  }
}
document.addEventListener("keydown", modalKeys);

// Book mode keys are captured so Esc there leaves the book (and only the book) instead of falling
// through to the drawer/modal handlers below; see bookKeys() in the Book mode section.
document.addEventListener("keydown", bookKeys, true);

/* ---------------- boot ---------------- */

export async function boot() {
  window.addEventListener("novel-save-error", () => toast("Could not save changes to browser storage. Export a backup before leaving."));
  await S.initStore();
  const st = S.getSettings();
  ui.theme = st.theme || "dark";
  ui.fontSize = st.fontSize || 18;
  ui.focusMode = !!st.readerFocus;
  ui.tab = st.rightTab || "director";
  ui.closed = Array.isArray(st.closedSections) ? st.closedSections : ["memory-rebuild"];
  ui.rail.sidebar = st.railSidebar !== false;
  ui.rail.panel = st.railPanel !== false;
  ui.sidebarW = st.sidebarW || 272;
  ui.panelW = st.panelW || 340;
  ui.dockH = Number(st.dockH) > 0 ? Number(st.dockH) : 0;
  applyTheme();
  applyRails();
  setupResizers();
  // the storyteller: volume, live state → transport bar, and click-a-sentence-to-hear-it
  TTS.setVolume(ttsCfg().volume == null ? 1 : ttsCfg().volume);
  TTS.setRoom(ttsCfg().room == null ? 0.35 : ttsCfg().room);
  TTS.subscribe((st) => updatePlayer(st));
  const stageEl = $("stage");
  if (stageEl) stageEl.addEventListener("click", (e) => {
    const s = e.target && e.target.closest ? e.target.closest(".tts-s") : null;
    if (!s || !$("sceneText")) return;
    App.ttsPlayFromSentence(Number(s.dataset.i) || 0);
  });
  const scrim = $("drawerScrim");
  if (scrim) scrim.addEventListener("click", () => document.body.classList.remove("show-sidebar", "show-panel"));
  // SEO panel's "Explore Features" opens the features popup in place —
  // it must never navigate (it used to link back to this same page).
  const seoFeaturesBtn = $("seoFeaturesBtn");
  if (seoFeaturesBtn) seoFeaturesBtn.addEventListener("click", () => App.openFeaturesPopup());
  const panelEl = $("panel");
  if (panelEl) panelEl.addEventListener("change", () => { if (ui.mode === "studio" && ui.tab === "director") syncPanelFields(); });
  let rz;
  window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(applyRails, 120); });
  // Book mode re-paginates (debounced) when the window changes size — page width/height and the
  // one-page vs two-page spread both depend on it. The reading anchor is preserved across it.
  let bkRz = null;
  window.addEventListener("resize", () => {
    if (!ui.book.open) return;
    clearTimeout(bkRz);
    bkRz = setTimeout(() => bookResize(), 180);
  });
  let lastVvH = window.visualViewport ? window.visualViewport.height : 0;
  if (window.visualViewport) window.visualViewport.addEventListener("resize", () => {
    const vv = window.visualViewport;
    const shrank = vv.height < lastVvH * 0.85;
    lastVvH = vv.height;
    if (shrank) revealFocused();
  });
  window.addEventListener("pagehide", () => {
    if (ui.novel) { syncDirector(); S.flushNovel(ui.novel).catch(() => {}); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") document.body.classList.remove("show-sidebar", "show-panel");
    if ((e.ctrlKey || e.metaKey) && e.altKey && (e.key === "f" || e.key === "F") && !galState) {
      if (ui.mode === "studio" && ui.novel && !$("modalRoot").firstElementChild) { e.preventDefault(); App.openFindReplace(); }
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
      const searchEl = document.querySelector(".tb-search input") || $("profSearch") || $("tbSearch");
      if (searchEl) { e.preventDefault(); searchEl.focus(); if (searchEl.select) searchEl.select(); }
    }
  });
  initPageRouting();
  renderAll();
  logAct("visit", "Opened Novel Studio");
  const last = st.lastNovelId;
  if (!ui.page && last && S.getIndex().some((e) => e.id === last)) {
    const lastEntry = S.getIndex().find((e) => e.id === last);
    // Don't land a visitor straight in an erotic novel while 18+ features are off.
    if (lastEntry.mode === "general" || adultEnabled()) App.openNovel(last);
  }
}

// Mirror #profile / #settings (and #profile/<tab>) into the page state, and back.
const PAGE_HASHES = { profile: "#profile", settings: "#settings" };
function applyPageHash() {
  const h = String(location.hash || "");
  if (/^#profile(?:\/(overview|lists|stats))?$/.test(h)) {
    ui.page = "profile";
    ui.profileTab = h.split("/")[1] || "overview";
    return true;
  }
  if (h === "#settings") { ui.page = "settings"; return true; }
  ui.page = null;
  return false;
}
function syncPageHash() {
  try {
    const target = ui.mode === "library" && ui.page ? PAGE_HASHES[ui.page] : "";
    if (ui.page === "profile" && ui.profileTab !== "overview") {
      if (location.hash !== "#profile/" + ui.profileTab) history.replaceState(null, "", "#profile/" + ui.profileTab);
      return;
    }
    if (target) {
      if (location.hash !== target) history.replaceState(null, "", target);
    } else if (/^#(?:profile|settings)(?:\/|$)/.test(location.hash)) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  } catch (e) { /* ignore */ }
}
function initPageRouting() {
  applyPageHash();
  window.addEventListener("hashchange", () => {
    const hadPage = !!ui.page;
    const changed = applyPageHash();
    if (changed && ui.mode === "library") { closeModal(); renderAll(); window.scrollTo(0, 0); }
    else if (!changed && hadPage && ui.mode === "library") { ui.page = null; renderAll(); }
  });
}
function openPage(name, tab) {
  closeBook();
  ui.pub.reading = null;
  if (ui.novel) { syncDirector(); S.flushNovel(ui.novel).catch(() => {}); }
  closeModal(); closeDrawers(); closeProfileDropdown();
  if (galState) App.closeGallery();
  try { TTS.stop(); } catch (e) {}
  ui.novel = null; ui.mode = "library"; ui.editScene = false; ui.page = name;
  if (tab) ui.profileTab = tab;
  S.saveSettings({ lastNovelId: null }).catch(() => {});
  renderAll();
  syncPageHash();
  window.scrollTo(0, 0);
}

function applyTheme() {
  document.documentElement.dataset.theme = ui.theme;
  document.documentElement.style.setProperty("--reader-size", ui.fontSize + "px");
}

function applyRails() {
  const app = $("app");
  if (!app) return;
  const wide = !isNarrowLayout();
  app.classList.toggle("phone-short", window.innerWidth > 820 && window.innerHeight <= 500);
  app.classList.toggle("mode-library", ui.mode === "library");
  // Writing mode is a sealed workspace: hide the static SEO section below
  // the app (and lock document scroll) so scrolling a pane can never reach
  // it. The section's content is untouched static HTML — only this changes.
  const studioOpen = ui.mode === "studio" && !!ui.novel;
  document.body.classList.toggle("studio-open", studioOpen);
  if (studioOpen && (window.scrollX || window.scrollY)) window.scrollTo(0, 0);
  app.classList.toggle("hide-sidebar", wide && !ui.rail.sidebar);
  app.classList.toggle("hide-panel", wide && !ui.rail.panel);
  app.classList.toggle("focus-mode", !!ui.focusMode);
  app.style.setProperty("--sidebar-w", ui.sidebarW + "px");
  app.style.setProperty("--panel-w", ui.panelW + "px");
  // The write-scene dock's height: only a user-dragged size (ui.dockH) pins it,
  // and only above the mobile breakpoint (the ≤820px dock stays compact/auto).
  // Clamp the applied value to the viewport without erasing the saved one.
  const dockSized = wide && !!ui.dockH;
  app.classList.toggle("dock-sized", dockSized);
  if (dockSized) {
    const maxDockH = Math.max(160, Math.min(620, window.innerHeight - 300));
    app.style.setProperty("--dock-h", Math.round(Math.max(148, Math.min(ui.dockH, maxDockH))) + "px");
  } else app.style.removeProperty("--dock-h");
  const rzDock = $("rzDock");
  if (rzDock) rzDock.setAttribute("aria-valuenow", String(Math.round(ui.dockH || ($("dock") ? $("dock").getBoundingClientRect().height : 0))));
}

function setupResizers() {
  const drag = (el, axisKey, min, max, sign) => {
    if (!el) return;
    let startX = 0, startW = 0, active = false;
    el.addEventListener("pointerdown", (e) => {
      active = true;
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      el.classList.add("dragging");
      startX = e.clientX;
      startW = axisKey === "sidebarW" ? $("sidebar").getBoundingClientRect().width : $("panel").getBoundingClientRect().width;
      document.body.style.cursor = "col-resize";
      e.preventDefault();
    });
    el.addEventListener("pointermove", (e) => {
      if (!active) return;
      const delta = (e.clientX - startX) * sign;
      ui[axisKey] = Math.round(Math.max(min, Math.min(max, startW + delta)));
      applyRails();
    });
    const end = (e) => {
      if (!active) return;
      active = false;
      el.classList.remove("dragging");
      document.body.style.cursor = "";
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
      S.saveSettings({ sidebarW: ui.sidebarW, panelW: ui.panelW });
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 48 : 16;
      let dir = 0;
      if (e.key === "ArrowLeft") dir = -1;
      else if (e.key === "ArrowRight") dir = 1;
      else if (e.key === "Home") { ui[axisKey] = min; applyRails(); S.saveSettings({ sidebarW: ui.sidebarW, panelW: ui.panelW }); e.preventDefault(); return; }
      else if (e.key === "End") { ui[axisKey] = max; applyRails(); S.saveSettings({ sidebarW: ui.sidebarW, panelW: ui.panelW }); e.preventDefault(); return; }
      if (!dir) return;
      e.preventDefault();
      ui[axisKey] = Math.round(Math.max(min, Math.min(max, ui[axisKey] + dir * step * sign)));
      applyRails();
      S.saveSettings({ sidebarW: ui.sidebarW, panelW: ui.panelW });
    });
    el.addEventListener("dblclick", () => {
      ui[axisKey] = axisKey === "sidebarW" ? 272 : 340;
      applyRails();
      S.saveSettings({ sidebarW: ui.sidebarW, panelW: ui.panelW });
    });
  };
  drag($("rzLeft"), "sidebarW", 210, 460, 1);
  drag($("rzRight"), "panelW", 280, 560, -1);

  // The write-scene dock (the bottom "Next beat" panel): drag its top edge
  // up/down. ui.dockH is the pinned dock height in px (0 = auto, where the
  // beat box grows with its content as before); persisted like the rail
  // widths. Dragging up makes the panel taller.
  const DOCK_MIN = 148;
  const dockMax = () => Math.max(DOCK_MIN + 40, Math.min(620, window.innerHeight - 300));
  const clampDockH = (h) => Math.round(Math.max(DOCK_MIN, Math.min(dockMax(), h)));
  const dockSaved = () => {
    applyRails();
    S.saveSettings({ dockH: ui.dockH });
    const ta = $("dockBeat");
    if (ta) grow(ta);
  };
  const rzDock = $("rzDock");
  if (rzDock) {
    let startY = 0, startH = 0, dockActive = false;
    rzDock.addEventListener("pointerdown", (e) => {
      dockActive = true;
      try { rzDock.setPointerCapture(e.pointerId); } catch (_) {}
      rzDock.classList.add("dragging");
      startY = e.clientY;
      startH = ui.dockH || $("dock").getBoundingClientRect().height;
      document.body.style.cursor = "row-resize";
      e.preventDefault();
    });
    rzDock.addEventListener("pointermove", (e) => {
      if (!dockActive) return;
      ui.dockH = clampDockH(startH + (startY - e.clientY));
      applyRails();
    });
    const dockEnd = (e) => {
      if (!dockActive) return;
      dockActive = false;
      rzDock.classList.remove("dragging");
      document.body.style.cursor = "";
      try { rzDock.releasePointerCapture(e.pointerId); } catch (_) {}
      dockSaved();
    };
    rzDock.addEventListener("pointerup", dockEnd);
    rzDock.addEventListener("pointercancel", dockEnd);
    rzDock.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 48 : 16;
      let dir = 0;
      if (e.key === "ArrowUp") dir = 1;
      else if (e.key === "ArrowDown") dir = -1;
      else if (e.key === "Home") { ui.dockH = DOCK_MIN; dockSaved(); e.preventDefault(); return; }
      else if (e.key === "End") { ui.dockH = dockMax(); dockSaved(); e.preventDefault(); return; }
      if (!dir) return;
      e.preventDefault();
      ui.dockH = clampDockH((ui.dockH || $("dock").getBoundingClientRect().height) + dir * step);
      dockSaved();
    });
    rzDock.addEventListener("dblclick", () => { ui.dockH = 0; dockSaved(); });
  }
}

/* ---------------- the storyteller's voice ----------------
   `tts.js` is only scheduling and `perform.js` is only direction; everything in this section is
   the part the writer actually touches: warming the engine the moment a novel opens, choosing
   voices, running the AI director pass, and the little transport bar under the page. */

function ttsCfg() { return S.getTts(); }

// Every character's voice: a hand-picked one when the writer chose it, otherwise the stable
// automatic cast. Deterministic, so a character sounds the same in every session. Only used in
// "character" mode — see `voiceMode`.
function castFor(novel, cfg = ttsCfg()) {
  const narrator = cfg.narrator || PF.DEFAULT_NARRATOR;
  const auto = PF.autoCast(novel ? novel.characters : [], narrator);
  const out = { narrator };
  for (const c of (novel ? novel.characters : [])) out[c.id] = (cfg.cast && cfg.cast[c.id]) || auto[c.id];
  return out;
}

function voiceMode(cfg = ttsCfg()) {
  const m = cfg.voices;
  return (m === "gender" || m === "character") ? m : "single";
}

// The who-speaks options passed to `buildPerformance`.
function perfOpts(novel, cfg = ttsCfg()) {
  const cast = castFor(novel, cfg);
  return {
    characters: (novel ? novel.characters : []) || [],
    cast,
    narrator: cast.narrator,
    mode: voiceMode(cfg),
    femaleVoice: cfg.femaleVoice || PF.DEFAULT_FEMALE_VOICE,
    maleVoice: cfg.maleVoice || PF.DEFAULT_MALE_VOICE,
  };
}

// Warm the engine + every voice the novel will use, in the background, as soon as the studio
// opens — so pressing ▶ is instant instead of waiting for a cold model to load. In the default
// one-voice mode that is a single voice pack, not one per character.
export function warmVoice(novel) {
  const cfg = ttsCfg();
  if (cfg.enabled === false || !novel) return;
  const mode = voiceMode(cfg);
  const cast = castFor(novel, cfg);
  const voices = new Set([cast.narrator]);
  if (mode === "gender") {
    voices.add(cfg.femaleVoice || PF.DEFAULT_FEMALE_VOICE);
    voices.add(cfg.maleVoice || PF.DEFAULT_MALE_VOICE);
  } else if (mode === "character") {
    for (const c of novel.characters) voices.add(cast[c.id]);
  }
  try { TTS.warm({ engine: cfg.engine, quality: cfg.quality, room: cfg.room, voices: Array.from(voices).filter(Boolean) }); } catch (e) { console.warn(e); }
}

function povFor(novel) {
  if (!novel || !novel.bible || novel.bible.povMode !== "first") return null;
  const b = novel.bible;
  return (novel.characters || []).find((c) => c.id === b.povCharacterId)
    || (novel.characters || []).find((c) => c.protagonist) || null;
}

function buildPerf(scene) {
  const novel = ui.novel;
  if (!scene || !scene.text) return null;
  const cfg = ttsCfg();
  const notes = cfg.ai ? S.getPerformance(scene) : null;
  return PF.buildPerformance(scene.text, Object.assign(perfOpts(novel, cfg), {
    rate: cfg.rate, emphasis: cfg.emphasis, notes, unifiedDialogue: !!cfg.unifiedDialogue,
    pov: povFor(novel), present: scene.presentIds || [],
  }));
}

function fmtTime(s) {
  s = Math.max(0, Math.round(Number(s) || 0));
  const m = Math.floor(s / 60);
  return m + ":" + String(s % 60).padStart(2, "0");
}

function voiceStatusText() {
  const cfg = ttsCfg();
  const st = TTS.getState();
  if (cfg.enabled === false) return "The storyteller is off.";
  if (ui.perfRunning) return ui.perfStatus || "directing the voice…";
  if (st.phase === "loading") return "loading the voice model… " + (st.pct || 0) + "%";
  if (st.phase === "error") return "The neural voice could not start on this device — using the device's own voices.";
  if (st.engine === "system" || st.using === "system") return "Using the device's built-in voice.";
  const bits = [];
  if (st.device) bits.push(st.device + (st.dtype ? "/" + st.dtype : ""));
  if (st.warmed) bits.push("warmed");
  if (st.rtf) bits.push(st.rtf.toFixed(2) + "× realtime");
  const sc = ui.novel ? S.currentScene(ui.novel) : null;
  bits.push(sc && S.getPerformance(sc) ? "directed" : "undirected");
  return bits.join(" · ");
}

function playerStatusHtml(st) {
  const cfg = ttsCfg();
  if (ui.perfRunning) return `<span class="spinner"></span>${esc(ui.perfStatus || "directing…")}`;
  if (st.phase === "loading") return `<span class="spinner"></span>loading the voice model ${st.pct || 0}%`;
  if (st.buffering || (st.playing && !st.text)) return `<span class="spinner"></span>preparing the voice…`;
  // Error/system BEFORE the raw note: voiceEngineFailed always stores its (library,
  // jargon-heavy) message in state.note, so checking the note first made this branch
  // unreachable and left e.g. “no available backend found. ERR: [webgpu] …” on screen.
  if (st.phase === "error" || cfg.engine === "system" || st.using === "system") return `device voice`;
  if (st.note) return `<span class="pl-warn">${esc(st.note)}</span>`;
  if (st.warn) return `<span class="pl-warn">${esc(st.warn)}</span>`;
  const bits = [];
  if (st.device) bits.push(st.device + (st.dtype ? "/" + st.dtype : ""));
  if (st.rtf) bits.push(st.rtf.toFixed(2) + "×");
  return bits.join(" ") || "ready";
}

function renderPlayer() {
  const el = $("player");
  if (!el) return;
  const cfg = ttsCfg();
  const scene = ui.novel ? S.currentScene(ui.novel) : null;
  const on = ui.mode === "studio" && ui.view === "scene" && !!ui.novel && cfg.enabled !== false && !!(scene && scene.text);
  if (!on) {
    el.classList.add("hidden");
    if (ui._playerOpen) { el.innerHTML = ""; ui._playerOpen = false; }
    ui._hl = null;
    return;
  }
  el.classList.remove("hidden");
  if (!ui._playerOpen) {
    el.innerHTML = `
      <div class="pl-inner">
        <button class="icon-btn pl-play" id="plPlay" onclick="App.ttsToggle()" title="Play / pause" aria-label="Play or pause">▶</button>
        <button class="icon-btn pl-step" onclick="App.ttsStep(-1)" title="Previous sentence" aria-label="Previous sentence">⏮</button>
        <button class="icon-btn pl-step" onclick="App.ttsStep(1)" title="Next sentence" aria-label="Next sentence">⏭</button>
        <div class="pl-main">
          <div class="pl-now">
            <span class="pl-speaker" id="plSpeaker"></span>
            <span class="pl-text" id="plText"></span>
          </div>
          <div class="pl-track" id="plTrack" onclick="App.ttsTrackSeek(event)" title="Jump to a point in the reading"><div class="pl-fill" id="plFill"></div></div>
        </div>
        <span class="pl-time" id="plTime">0:00 / 0:00</span>
        <span class="pl-status" id="plStatus"></span>
        <button class="btn ghost small pl-voice" onclick="App.openVoice()" title="Voices, direction and audiobook export">🎙 Voice</button>
        <button class="icon-btn pl-stop" onclick="App.ttsStop()" title="Stop" aria-label="Stop">■</button>
      </div>`;
    ui._playerOpen = true;
  }
  updatePlayer(TTS.getState());
}

function updatePlayer(st) {
  const play = $("plPlay");
  if (!play) { highlightSpeaking(st); return; }
  const playing = !!(st.playing && !st.paused);
  play.textContent = playing ? "❚❚" : "▶";
  play.classList.toggle("playing", playing);
  const speaker = $("plSpeaker");
  if (speaker) speaker.textContent = st.speaker || "";
  const text = $("plText");
  if (text) text.textContent = st.text || (playing ? "" : "press ▶ to be read to");
  const dur = st.duration || 0;
  const el = st.elapsed || 0;
  const fill = $("plFill");
  if (fill) fill.style.width = (dur ? Math.min(100, (el / dur) * 100) : 0) + "%";
  const time = $("plTime");
  if (time) time.textContent = fmtTime(el) + " / " + fmtTime(dur);
  const status = $("plStatus");
  if (status) status.innerHTML = playerStatusHtml(st);
  highlightSpeaking(st);
}

// Follow-along: the sentence being spoken gets a highlight and is kept in view.
function highlightSpeaking(st) {
  const reader = $("sceneText");
  if (!reader) { ui._hl = null; return; }
  const want = (st.playing || st.paused) && ttsCfg().highlight !== false
    ? reader.querySelector(`.tts-s[data-i="${st.sentence || 0}"]`)
    : null;
  if (ui._hl === want) return;
  if (ui._hl && ui._hl.parentNode) ui._hl.classList.remove("speaking");
  ui._hl = want || null;
  if (!want) return;
  want.classList.add("speaking");
  const scroller = reader.closest(".stage-scroll");
  if (!scroller) return;
  const box = want.getBoundingClientRect(), r = scroller.getBoundingClientRect();
  if (box.top < r.top + 60 || box.bottom > r.bottom - 80) {
    scroller.scrollTop += box.top - r.top - r.height * 0.34;
  }
}

// The AI director pass over one scene's prose. Runs in the background during playback so it never
// delays the voice — the scene is already being read with sensible defaults.
let perfQueue = Promise.resolve();
function queuePerformance(scene) {
  const novel = ui.novel;
  if (!novel || !scene || !scene.text || ui.perfRunning) return perfQueue;
  ui.perfRunning = true;
  const setStatus = (t) => {
    ui.perfStatus = t;
    const el = $("vsStatus");
    if (el) el.textContent = t || voiceStatusText();
    renderPlayer();
  };
  setStatus("directing the voice… 0%");
  perfQueue = perfQueue.then(async () => {
    try {
      const text = scene.text;
      const { sentences } = segmentProse(text);
      const notes = await G.annotatePerformance({
        novel, sentences,
        onProgress: (p) => setStatus(`directing the voice… ${Math.round(p * 100)}%`),
      });
      if (ui.novel !== novel || scene.text !== text || !novel.chapters.some(ch => ch.scenes.includes(scene))) {
        ui.perfRunning = false; setStatus(""); return;
      }
      if (Object.keys(notes).length) S.savePerformance(scene, notes);
      await S.saveNovel(novel, { immediate: true });
      ui.perfRunning = false;
      setStatus("");
      if (Object.keys(notes).length) toast("Voice direction ready — press ▶ and it will be read the way it's written.");
      else toast("The director pass came back empty — the episode will be read plain.");
    } catch (e) {
      console.warn("voice direction failed", e);
      ui.perfRunning = false;
      setStatus("");
      toast("Couldn't direct the voice: " + (e && e.message ? e.message : e));
    }
  });
  return perfQueue;
}

/* ---------------- render ---------------- */

/* A chapter's scenes can be folded away (sidebar tree, outline, manuscript) so a long
   novel stays navigable. Ephemeral UI state only — never written into the novel record.
   Selecting a chapter or scene reopens its chapter, so the place you are working in is
   never left folded after you jump to it. */
function isChapterCollapsed(ch) {
  return !!ch && ui.closedChapters.has(ch.id);
}
function chapterToggleHtml(ch) {
  const open = !isChapterCollapsed(ch);
  const label = open ? "Hide episodes in this chapter" : "Show episodes in this chapter";
  return `<button type="button" class="icon-btn tiny ch-toggle ${open ? "" : "collapsed"}" onclick="event.stopPropagation(); App.toggleChapter('${ch.id}')" aria-expanded="${open}" aria-label="${label}" title="${label}"><span class="sec-caret" aria-hidden="true"></span></button>`;
}

function renderAll() {
  document.documentElement.dataset.mode = ui.novel ? novelModeUi(ui.novel) : "general";
  renderTopbar();
  renderSidebar();
  renderStage();
  renderPanel();
  renderPlayer();
  renderDock();
  renderStatus();
  applyRails();
  enhance(document);
}

function section(key, title, body, { actions = "", icon = "" } = {}) {
  const open = !ui.closed.includes(key);
  return `<section class="panel-section ${open ? "" : "collapsed"}" data-sec="${key}">
    <h3 class="sec-head">
      <button type="button" class="sec-toggle" onclick="App.toggleSection('${key}')" aria-expanded="${open}">
        <span class="sec-caret" aria-hidden="true"></span>
        <span class="sec-title">${icon ? `<span class="sec-icon">${icon}</span>` : ""}${esc(title)}</span>
      </button>
      ${actions}
    </h3>
    <div class="sec-body">${body}</div>
  </section>`;
}

function renderTopbar() {
  const novel = ui.novel;
  const stats = novel ? X.novelStats(novel) : null;
  $("topbar").innerHTML = `
    <button class="brand-btn" onclick="App.toLibrary()" title="Back to library">
      <span class="brand-mark" aria-hidden="true">✦</span>
      <span class="brand-text"><span class="brand-name">Novel Studio</span><span class="brand-sub">by ${CREDIT}</span></span>
    </button>
    ${novel ? `
      <span class="tb-sep" aria-hidden="true"></span>
      <button class="icon-btn rail-btn" onclick="App.toggleRail('sidebar')" title="Show / hide chapters" aria-label="Toggle chapters">☰</button>
      <button class="novel-title-btn" onclick="App.openBible()" title="Edit novel bible">
        <span class="ntb-dot" aria-hidden="true"></span>${esc(novel.title || "Untitled")}
      </button>
      ${modeBadge(novel)}
      ${stats ? `<span class="stat-line">${stats.chapters} ch · ${stats.written}/${stats.scenes} episodes · ${stats.words.toLocaleString()} words${novel.bible.targetWords ? ` · ${Math.min(100, Math.round(stats.words / novel.bible.targetWords * 100))}% of ${Number(novel.bible.targetWords).toLocaleString()}` : ""}</span>` : ""}
      <span class="topbar-spacer"></span>
      <div class="tb-tools">
        <button class="icon-btn tb-wide" onclick="App.setFontSize(-1)" title="Smaller text">A−</button>
        <button class="icon-btn tb-wide" onclick="App.setFontSize(1)" title="Larger text">A+</button>
        <button class="icon-btn tb-wide" onclick="App.toggleTheme()" title="Switch theme">◐</button>
        <button class="icon-btn tb-wide ${ui.focusMode ? "active" : ""}" onclick="App.toggleFocus()" title="Focus mode — hide the side panels" aria-pressed="${ui.focusMode}">⛶</button>
        <button class="btn ghost small tb-wide" onclick="App.openExport()">Export</button>
        <button class="icon-btn tb-narrow" onclick="App.openMore(event)" title="More actions" aria-label="More actions">⋯</button>
        <button class="icon-btn rail-btn" onclick="App.toggleRail('panel')" title="Show / hide the side panels" aria-label="Toggle panels">▤</button>
        ${avatarBtnHtml()}
      </div>
    ` : `
      <span class="topbar-spacer"></span>
      ${ui.page ? `<span class="tb-page-name">${ui.page === "profile" ? "Profile" : "Settings"}</span>` : `<form class="tb-search ns-search" id="tbSearchForm" role="search" onsubmit="return App.libAiSearch(event)">
        <span class="ns-search-glow" aria-hidden="true"></span>
        <span class="ns-search-orb" aria-hidden="true"><i></i><i></i><i></i></span>
        <input id="tbSearch" type="search" placeholder="Search your library — or ask…" value="${esc(ui.libQuery || "")}" oninput="App.libSearch(this.value)" aria-label="Search your library, or ask the AI" autocomplete="off">
        <span class="ns-search-status" id="tbSearchStatus" aria-live="polite">↵ Search library · ? ask AI</span>
        <button class="ns-search-send" type="submit" aria-label="Search" title="Search (Enter)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5.5 11.5 6.5-6.5 6.5 6.5"/></svg>
        </button>
      </form>`}
      <button class="icon-btn" onclick="App.toggleTheme()" title="Switch theme" aria-label="Switch theme">◐</button>
      ${avatarBtnHtml()}
      <button class="btn primary small" onclick="App.openNewNovel()">＋ New novel</button>
    `}
  `;
}

function initialsOf(name) {
  return String(name || "W").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "W";
}
function avatarInner() {
  return ui.userAvatar ? `<img src="${esc(ui.userAvatar)}" alt="">` : esc(initialsOf(ui.profileName || "Writer"));
}
function avatarBtnHtml() {
  return `<button class="avatar-slot" type="button" data-avatar-slot="user" onclick="App.toggleProfileDropdown(event)" title="Your profile" aria-label="Your profile" aria-expanded="false" aria-haspopup="menu">${avatarInner()}</button>`;
}

function closeProfileDropdown() {
  document.querySelector(".profile-dropdown")?.remove();
  document.querySelectorAll('[data-avatar-slot="user"]').forEach(b => b.setAttribute("aria-expanded", "false"));
}
function toggleProfileDropdown(ev) {
  const btn = ev && ev.currentTarget;
  if (document.querySelector(".profile-dropdown")) { closeProfileDropdown(); return; }
  closeProfileDropdown();
  const name = ui.profileName || "Writer";
  const row = (act, icon, label, extra = "") => `<button class="pdrop-item" type="button" data-act="${act}" onclick="App.profileDropdownAct('${act}')" role="menuitem" ${extra}>${icon}<span>${label}</span></button>`;
  const drop = document.createElement("div");
  drop.className = "profile-dropdown";
  drop.setAttribute("role", "menu");
  drop.setAttribute("aria-label", "Profile menu");
  drop.innerHTML = `<button class="pdrop-head" type="button" role="menuitem" onclick="App.profileDropdownAct('profile-open')">
      <span class="pdrop-ava">${avatarInner()}</span>
      <span class="pdrop-id"><b>${esc(name)}</b><small>Local writer</small></span>
      <span class="pdrop-chev">›</span>
    </button>
    <div class="pdrop-sep"></div>
    <div class="pdrop-items">
      ${row("profile-favorites", "★", "Favorites")}
      ${row("profile-lists", "▤", "Lists")}
      ${row("profile-stats", "◉", "Stats")}
    </div>
    <div class="pdrop-sep"></div>
    <div class="pdrop-items">
      ${row("settings", "⚙", "Settings")}
      ${row("community-login", "↗", 'Log in <small>to join community</small>', 'disabled title="Community accounts are not available yet"')}
    </div>`;
  document.body.appendChild(drop);
  if (btn) {
    const r = btn.getBoundingClientRect();
    drop.style.top = Math.min(window.innerHeight - drop.offsetHeight - 10, r.bottom + 8) + "px";
    drop.style.left = Math.max(8, Math.min(r.right - drop.offsetWidth, window.innerWidth - drop.offsetWidth - 8)) + "px";
    btn.setAttribute("aria-expanded", "true");
  }
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeProfileDropdown(); });
window.addEventListener("scroll", closeProfileDropdown, true);
document.addEventListener("click", (e) => {
  if (document.querySelector(".profile-dropdown") && !e.target.closest(".profile-dropdown, [data-avatar-slot='user']")) closeProfileDropdown();
});

function renderStatus() {
  const s = $("statusbar");
  if (!s) return;
  const parts = [];
  if (!ui.status && ui.memoryStatus) parts.push(`<span class="spinner"></span>${esc(ui.memoryStatus)}`);
  if (ui.status) parts.push(`<span class="spinner"></span>${esc(ui.status)}`);
  if (ui.auto && ui.auto.running) parts.push(`auto-writing ${ui.auto.done}/${ui.auto.total} <button class="link-btn" onclick="App.stopAuto()">stop</button>`);
  if (ui.metaFill && ui.metaFill.running) parts.push(`filling titles &amp; atmosphere ${ui.metaFill.done}/${ui.metaFill.total} <button class="link-btn" onclick="App.stopMetaFill()">stop</button>`);
  if (ui.suggestionsLoading) parts.push(`<span class="spinner"></span>thinking of beats…`);
  // Transient messages live in the (otherwise hidden) #statusMsg pill;
  // the fallback keeps this working if that span is ever removed from index.html.
  const msg = $("statusMsg") || s;
  msg.innerHTML = parts.join(" &nbsp;·&nbsp; ");
  s.classList.toggle("active", parts.length > 0);
}

function renderSidebar() {
  const sb = $("sidebar");
  if (ui.mode === "library" || !ui.novel) { sb.innerHTML = ""; sb.classList.add("empty"); return; }
  sb.classList.remove("empty");
  const novel = ui.novel;
  const chapters = novel.chapters.map((ch, ci) => {
    const collapsed = isChapterCollapsed(ch);
    const scenes = ch.scenes.map((sc, si) => {
      const active = sc.id === novel.lastSceneId;
      const wc = S.wordCount(sc.text);
      return `<button class="scene-link ${active ? "active" : ""}" onclick="App.selectScene('${ch.id}','${sc.id}')">
        <span class="sl-num">${si + 1}</span>
        <span class="sl-body">
          <span class="sl-title-row"><span class="sl-title">${esc(sceneDisplayTitle(sc))}</span>${openingTagHtml(ch, sc)}<span class="sl-edit" title="Rename episode" onclick="event.stopPropagation(); App.renameScene('${ch.id}','${sc.id}')">✎</span></span>
          <span class="sl-meta">${wc ? wc.toLocaleString() + " words" : "empty"}${sc.summary ? " · remembered ✓" : ""}</span>
          ${sc.atmosphere && sc.atmosphere.length ? `<span class="sl-atmosphere">${esc(sc.atmosphere.join(" · "))}</span>` : ""}
        </span>
      </button>`;
    }).join("");
    return `<div class="chapter-block ${ch.id === novel.lastChapterId ? "active" : ""} ${collapsed ? "collapsed" : ""}">
      <div class="chapter-head">
        ${chapterToggleHtml(ch)}
        <button class="chapter-title-btn" onclick="App.selectChapter('${ch.id}')">
          <span class="ch-num">Ch ${ch.number}</span>
          <span class="ch-title">${esc(chapterCustomTitle(ch) || (ch.title ? "" : "Untitled chapter"))}</span>
        </button>
        <button class="icon-btn tiny" onclick="App.openChapterEditor('${ch.id}')" title="Chapter settings">⋯</button>
      </div>
      ${collapsed ? "" : `${ch.goal ? `<div class="chapter-goal">${esc(ch.goal)}</div>` : ""}
      <div class="scene-list">${scenes}</div>
      <button class="add-scene-btn" onclick="App.selectChapter('${ch.id}'); App.addScene()">＋ episode</button>`}
    </div>`;
  }).join("");
  const missingMeta = S.scenesNeedingMeta(novel).length;
  const prevSidebarScroll = sb.querySelector(".sidebar-scroll") ? sb.querySelector(".sidebar-scroll").scrollTop : 0;
  sb.innerHTML = `
    <div class="sidebar-scroll">
      ${chapters || `<p class="muted pad">No chapters yet.</p>`}
    </div>
    <div class="sidebar-foot">
      ${ui.metaFill ? `<button class="btn ghost small" disabled>filling titles &amp; atmosphere ${ui.metaFill.done}/${ui.metaFill.total}…</button> <button class="btn ghost small danger-text" onclick="App.stopMetaFill()">Stop</button>` : missingMeta ? `<button class="btn ghost small" onclick="App.backfillMeta()" title="Generate episode titles and atmosphere keywords from the written prose — the story text is not changed">✨ Titles &amp; atmosphere (${missingMeta})</button>` : ""}
      <button class="btn ghost small" onclick="App.addChapter()" ${novel.chapters.length >= novel.bible.maxChapters ? "disabled" : ""}>＋ Chapter ${novel.chapters.length + 1}</button>
    </div>`;
  const scroller = sb.querySelector(".sidebar-scroll");
  if (scroller) scroller.scrollTop = prevSidebarScroll;
}

function viewBarHtml() {
  const novel = ui.novel;
  const seg = (v, label) => `<button class="${ui.view === v ? "active" : ""}" onclick="App.setView('${v}')" aria-pressed="${ui.view === v}">${label}</button>`;
  const hasText = novel.chapters.some(ch => ch.scenes.some(s => s.text && s.text.trim()));
  const bookBtn = `<button class="btn ghost small vb-book" aria-label="Book mode" onclick="App.openBook()" ${hasText ? "" : "disabled"} title="${hasText ? "Read the whole novel as a book, page by page — Esc leaves book mode" : "Nothing written yet — write an episode first, then read it here as a book"}">📖<span class="vb-book-txt"> Book mode</span></button>`;
  let right = "";
  if (ui.view === "outline") right = `<button class="btn ghost small" onclick="App.addChapter()" ${novel.chapters.length >= novel.bible.maxChapters ? "disabled" : ""}>＋ Chapter</button>`;
  else if (ui.view === "manuscript") right = `<label class="vb-scope"><span>Scope</span><select onchange="App.setManuscriptScope(this.value)"><option value="chapter" ${ui.manuscriptScope === "chapter" ? "selected" : ""}>This chapter</option><option value="novel" ${ui.manuscriptScope === "novel" ? "selected" : ""}>Whole novel</option></select></label>`;
  else right = `<span class="vb-stat">${S.novelWordCount(novel).toLocaleString()} words in this novel</span>`;
  return `<div class="viewbar">
    <div class="viewseg" role="tablist" aria-label="Stage view">
      ${seg("scene", "✒ Episode")}${seg("outline", "☰ Outline")}${seg("manuscript", "❧ Manuscript")}
    </div>
    <span class="topbar-spacer"></span>
    ${right}
    ${bookBtn}
  </div>`;
}

function outlineHtml(novel) {
  const totalWords = S.novelWordCount(novel);
  const blocks = novel.chapters.map(ch => {
    const chWords = ch.scenes.reduce((a, s) => a + S.wordCount(s.text), 0);
    const writtenCount = ch.scenes.filter(s => s.text).length;
    const collapsed = isChapterCollapsed(ch);
    const rows = ch.scenes.map((sc, si) => {
      const d = sc.director || {};
      const present = (sc.presentIds || []).map(id => (S.findCharacter(novel, id) || {}).name).filter(Boolean);
      const snippet = sc.text ? stripProse(sc.text).replace(/\s+/g, " ").slice(0, 170) : (sc.beat || "No beat yet.");
      const chips = [
        d.purpose || "",
        d.location || "",
        present.length ? present.join(", ") : "",
        sc.text ? `${S.wordCount(sc.text).toLocaleString()} words` : "not written",
        sc.summary ? "remembered ✓" : "",
        sc.continuity ? `⚠ ${sc.continuity.count} continuity` : "",
      ].filter(Boolean).map(t => `<span class="ol-chip">${esc(t)}</span>`).join("");
      return `<div class="ol-scene" onclick="App.selectScene('${ch.id}','${sc.id}')" title="Open this episode">
        <span class="ol-num">${si + 1}</span>
        <span class="ol-body">
          <span class="ol-title-row"><span class="ol-title">${esc(sceneDisplayTitle(sc))}</span>${openingTagHtml(ch, sc)}</span>
          <span class="ol-snippet">${esc(snippet)}${sc.text && stripProse(sc.text).length > 170 ? "…" : ""}</span>
          ${chips ? `<span class="ol-meta">${chips}</span>` : ""}
        </span>
        <span class="ol-acts">
          <button class="icon-btn small" ${si === 0 ? "disabled" : ""} onclick="event.stopPropagation(); App.moveScene('${ch.id}','${sc.id}',-1)" title="Move episode up">↑</button>
          <button class="icon-btn small" ${si === ch.scenes.length - 1 ? "disabled" : ""} onclick="event.stopPropagation(); App.moveScene('${ch.id}','${sc.id}',1)" title="Move episode down">↓</button>
        </span>
      </div>`;
    }).join("");
    return `<section class="outline-ch ${collapsed ? "collapsed" : ""}">
      <div class="ol-ch-head">
        ${chapterToggleHtml(ch)}
        <button class="chapter-title-btn ol-ch-title" onclick="App.selectChapter('${ch.id}')" title="Open this chapter">
          <span class="ch-num">Chapter ${ch.number}</span>
          <span class="ch-title">${esc(chapterCustomTitle(ch) || ch.title || "Untitled chapter")}</span>
        </button>
        <span class="muted small">${writtenCount}/${ch.scenes.length} episodes · ${chWords.toLocaleString()} words</span>
        <span class="topbar-spacer"></span>
        <button class="btn ghost small" onclick="App.openChapterPlanner('${ch.id}')" title="Plan this chapter's episodes with the AI">✨ Plan chapter</button>
        <button class="btn ghost small" onclick="App.openChapterEditor('${ch.id}')" title="Chapter title & goal">Goal…</button>
        <button class="btn ghost small" onclick="App.selectChapter('${ch.id}'); App.addScene()">＋ Episode</button>
      </div>
      ${collapsed ? "" : `${ch.goal ? `<p class="ol-goal">${esc(ch.goal)}</p>` : `<p class="ol-goal muted">No goal yet — <button class="link-btn" onclick="App.openChapterEditor('${ch.id}')">set one</button>, or use ✨ Plan chapter and it will derive one.</p>`}
      <div class="ol-scenes">${rows || `<p class="muted">No episodes yet.</p>`}</div>`}
    </section>`;
  }).join("");
  return `<div class="outline-wrap">
    <div class="outline-head">
      <h1>${esc(novel.title || "Untitled")}</h1>
      <p class="muted small">${novel.chapters.length} chapters · ${totalWords.toLocaleString()} words${novel.bible.targetWords ? ` · ${Math.min(100, Math.round(totalWords / novel.bible.targetWords * 100))}% of ${Number(novel.bible.targetWords).toLocaleString()} target` : ""}</p>
      <p class="arc-head-row"><button class="btn ghost small" onclick="App.openArcBrainstormer()" title="Writer's tool: brainstorm a multi-chapter arc — pick its shape (corruption, romance, mystery, redemption, survival…), who it follows, what drives it, and where they already are">🌀 Arc brainstorm…</button> <span class="muted small">Think chapters ahead: plan a whole arc's turns and beats at once — corruption, romance, mystery, redemption, revenge, survival…</span></p>
    </div>
    ${blocks}
    <button class="btn ghost" onclick="App.addChapter()" ${novel.chapters.length >= novel.bible.maxChapters ? "disabled" : ""}>＋ Add chapter ${novel.chapters.length + 1}</button>
  </div>`;
}

function manuscriptHtml(novel) {
  const scopeNovel = ui.manuscriptScope === "novel";
  const chapters = scopeNovel ? novel.chapters : [S.currentChapter(novel)].filter(Boolean);
  let total = 0;
  const body = chapters.map(ch => {
    const collapsed = scopeNovel && isChapterCollapsed(ch);
    const scenesHtml = ch.scenes.map((sc, si) => {
      const wc = S.wordCount(sc.text);
      total += wc;
      if (!sc.text) return scopeNovel ? `<p class="ms-unwritten">[${si === 0 ? S.OPENING_SCENE_LABEL : `Episode ${si + 1}`} not written yet]</p>` : "";
      const opening = si === 0 ? `<div class="ms-opening">${openingTagHtml(ch, sc)}</div>` : "";
      const head = (sc.title && sc.titleEdited) || ch.scenes.length > 1 ? `<h3 class="ms-scene">${esc(sceneDisplayTitle(sc))}</h3>` : "";
      return `${opening}${head}${renderProse(sc.text)}`;
    }).join("");
    if (collapsed) return `<div class="ms-ch-block collapsed">
      <div class="ms-ch-head">${chapterToggleHtml(ch)}<h2 class="ms-ch">Chapter ${ch.number}${chapterCustomTitle(ch) ? " · " + esc(chapterCustomTitle(ch)) : ""}</h2></div>
      <p class="ms-collapsed-note">${ch.scenes.length} episode${ch.scenes.length === 1 ? "" : "s"} hidden — use the triangle to show them.</p>
    </div>`;
    return `<div class="ms-ch-block">
      ${scopeNovel ? `<div class="ms-ch-head">${chapterToggleHtml(ch)}<h2 class="ms-ch">Chapter ${ch.number}${chapterCustomTitle(ch) ? " · " + esc(chapterCustomTitle(ch)) : ""}</h2></div>` : `<h2 class="ms-ch">Chapter ${ch.number}${chapterCustomTitle(ch) ? " · " + esc(chapterCustomTitle(ch)) : ""}</h2>`}
      ${ch.goal && scopeNovel ? "" : ""}${scenesHtml || `<p class="ms-unwritten">No written episodes in this chapter yet.</p>`}
    </div>`;
  }).join("");
  if (!body) return `<div class="empty-stage"><p>Nothing written yet.</p><button class="btn primary" onclick="App.setView('scene')">Go to the episode view</button></div>`;
  return `<article class="reader manuscript">
    ${scopeNovel ? `<h1 class="ms-book">${esc(novel.title || "Untitled")}</h1>` : ""}
    ${body}
    <p class="ms-total">${total.toLocaleString()} words${scopeNovel ? " in this manuscript" : " in this chapter"}</p>
  </article>`;
}

function renderStage() {
  const stage = $("stage");
  if (ui.mode === "library" || !ui.novel) {
    if (ui.page === "profile") { stage.innerHTML = profilePageHtml(); return; }
    if (ui.page === "settings") { stage.innerHTML = settingsPageHtml(); return; }
    stage.innerHTML = ui.pub.reading ? publicReaderHtml() : libraryHtml();
    return;
  }
  const novel = ui.novel;
  const chapter = S.currentChapter(novel);
  const scene = S.currentScene(novel);

  if (ui.view === "outline") { stage.innerHTML = `${viewBarHtml()}<div class="stage-scroll">${outlineHtml(novel)}</div>`; return; }
  if (ui.view === "manuscript") { stage.innerHTML = `${viewBarHtml()}<div class="stage-scroll">${manuscriptHtml(novel)}</div>`; return; }

  if (!chapter) { stage.innerHTML = `<div class="empty-stage"><p>No chapters yet.</p><button class="btn primary" onclick="App.addChapter()">Create chapter 1</button></div>`; return; }

  const sceneIndex = scene ? chapter.scenes.indexOf(scene) + 1 : 0;
  const wc = scene ? S.wordCount(scene.text) : 0;
  const canRead = ttsCfg().enabled !== false;
  const header = `
    <div class="scene-header">
        <div class="scene-head-main">
          <div class="scene-crumb">Chapter ${chapter.number}${chapterCustomTitle(chapter) ? " · " + esc(chapterCustomTitle(chapter)) : ""} · Episode ${sceneIndex}/${chapter.scenes.length}</div>
          ${scene ? `<div class="scene-title-row"><input id="sceneTitleInput" class="scene-title-input" type="text" maxlength="80" value="${esc(scene.title || "")}" placeholder="Episode title…" title="Episode title — type, then press Enter or click away to save. The AI never overwrites a title you set; clear it on a written episode and the AI re-titles it.${S.isOpeningScene(chapter, scene) ? " The “Opening Episode” tag beside it is separate — it is not part of the title." : ""}" onchange="App.saveCurrentSceneTitle(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault(); this.blur();}">${openingTagHtml(chapter, scene)}</div>` : ""}
        </div>
      <div class="scene-tools">
        <button class="btn ghost small mobile-only dock-reopen" onclick="App.toggleDock()" title="Show the beat box">✎ Beat</button>
        ${scene && scene.text ? `
          ${canRead ? `<button class="btn ghost small" onclick="App.ttsToggle()">▶ Read</button>` : ""}
          <button class="btn ghost small" onclick="App.toggleEditScene()">${ui.editScene ? "Cancel edit" : "Edit"}</button>
          <button class="btn ghost small" onclick="App.openFindReplace()" title="Find & replace text in this episode, chapter or whole novel (Ctrl/⌘+Alt+F)">Find & replace</button>
          <button class="btn ghost small" onclick="App.openRevise()">Revise…</button>
          <button class="btn ghost small" onclick="App.checkContinuity()" title="Audit this episode against the bible, cast and story memory">✓ Continuity${scene.continuity ? " ⚠" : ""}</button>
          <button class="btn ghost small" onclick="App.regenerate()">Regenerate</button>
           <button class="btn ghost small" onclick="App.illustrateScene()">${scene.illustration ? "Repaint" : "Illustrate"}</button>
          <button class="btn ghost small" onclick="App.openPromptStudio('scene')" title="See, edit or AI-write the prompt behind this episode's illustration">✎ Prompt</button>
          ${scene.versions && scene.versions.length ? `<button class="btn ghost small" onclick="App.openVersions()">History (${scene.versions.length})</button>` : ""}
        ` : ""}
        ${scene ? `<button class="btn ghost small danger-text" onclick="App.deleteScene()">Delete episode</button>` : ""}
      </div>
    </div>`;

  let body;
  if (!scene) {
    body = `<div class="empty-stage"><p>This chapter has no episodes yet.</p><button class="btn primary" onclick="App.addScene()">Add an episode</button></div>`;
  } else if (ui.editScene) {
    body = `<div class="edit-wrap">
        <p class="edit-hint">Story marks: <span class="px-dialogue">«speech»</span> · <span class="px-narration">‹narration›</span> · <span class="px-emph">**emphasis**</span> · everything unmarked reads as plain action.</p>
        <textarea id="editTextarea" class="edit-textarea" oninput="App.setEditDraft(this.value)">${esc(ui.editDraft)}</textarea>
        <div class="edit-actions">
          <button class="btn primary" onclick="App.saveSceneEdit()">Save</button>
          <button class="btn ghost" onclick="App.openFindReplace()" title="Find & replace text in this episode, chapter or whole novel (Ctrl/⌘+Alt+F)">Find & replace…</button>
          <button class="btn ghost" onclick="App.toggleEditScene()">Cancel</button>
        </div>
      </div>`;
  } else if (scene.text || ui.busy) {
    // When the storyteller is on, every sentence is wrapped in a span so the voice can highlight
    // it and a click can jump the reading to that line. Visually identical either way.
    const readerHtml = (canRead && scene.text) ? renderProseSegmented(scene.text) : renderProse(scene.text);
    body = `<article class="reader ${ui.focusMode ? "focus" : ""}" id="sceneText" data-mode="paras">${readerHtml}</article>`;
    if (scene.text) {
      body += `${scene.illustration ? `<figure class="scene-illustration"><img src="${esc(scene.illustration)}" alt="Episode illustration" loading="lazy"><figcaption><button class="link-btn" onclick="App.openPromptStudio('scene')">✎ Prompt</button> · <button class="link-btn" onclick="App.removeIllustration()">Remove illustration</button></figcaption>${attemptsStrip("sc:" + scene.id, scene.illustration)}</figure>` : ""}${scene.atmosphere && scene.atmosphere.length ? `<div class="scene-tagrow"><span class="scene-atmosphere-label">Atmosphere</span>${scene.atmosphere.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
      ${scene.summary ? `<details class="scene-summary"><summary>Continuity note</summary><p>${esc(scene.summary)}</p></details>` : ""}
      <div class="scene-footer">
        <button class="btn ghost small" onclick="App.continueScene()">↳ Continue episode</button>
        <span class="muted">${wc.toLocaleString()} words</span>
        ${scene.continuity ? `<span class="muted">continuity checked ${new Date(scene.continuity.at).toLocaleString()} — ${esc(scene.continuity.verdict)} (${scene.continuity.count} issue${scene.continuity.count === 1 ? "" : "s"})</span>` : ""}
      </div>`;
    }
  } else {
    body = `<div class="unwritten">
        <div class="uw-label">Beat for episode ${sceneIndex}</div>
        <p class="uw-beat">${esc(scene.beat || "No beat yet — write one in the director's box below.")}</p>
        <button class="btn primary" onclick="App.writeScene()">✒ Write this episode</button>
      </div>`;
  }

  stage.innerHTML = `${viewBarHtml()}${header}<div class="stage-scroll">${body}</div>`;
  // the previous highlight pointed at a node that no longer exists — re-find it if still playing
  ui._hl = null;
  if (TTS.getState().playing || TTS.getState().paused) highlightSpeaking(TTS.getState());
}

function libraryCardsHtml() {
  const q = (ui.libQuery || "").trim().toLowerCase();
  const base = S.getIndex().filter(e => {
    const mode = e.mode === "general" ? "general" : "erotic";
    if (!adultEnabled() && mode !== "general") return false;
    if (ui.libFilter !== "all" && mode !== ui.libFilter) return false;
    return true;
  });
  // 4.6 AI picks (from App.libAiSearch) narrow the grid semantically and
  // take precedence over the typed keyword match, like the hub's grid.
  let entries;
  if (ui.libAiPicks && ui.libAiPicks.length) {
    const byId = new Map(base.map(e => [e.id, e]));
    entries = ui.libAiPicks.map(id => byId.get(id)).filter(Boolean);
  } else {
    entries = q ? base.filter(e => `${e.title} ${e.genre} ${e.premise || ""}`.toLowerCase().includes(q)) : base;
  }
  if (!entries.length) {
    const hidden = S.getIndex().some(e => e.mode !== "general");
    const msg = S.getIndex().length
      ? (hidden && !adultEnabled() ? "No general novels match that search. (Your 18+ novels are hidden until you turn 18+ features on below.)" : "No novels match that search.")
      : (adultEnabled() ? "No novels yet — start a general novel, or an 18+ one." : "No novels yet — start a general novel.");
    return `<div class="lib-empty"><p class="muted">${msg}</p></div>`;
  }
  return entries.map(e => novelCardHtml(e)).join("");
}

function novelCardHtml(e, { showDelete = true } = {}) {
    const pct = e.targetWords ? Math.min(100, Math.round((e.words || 0) / e.targetWords * 100)) : null;
    const initials = (e.title || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
    const fav = ui.bookmarks.includes(e.id);
    // Stepped card (after the cult-ui FeatureCard pattern): three panes cycle every
    // ~3s — cover → story → progress — with numbered step pills on top (completed =
    // ✓, current = lit); the cycler/spotlight controller lives in src/main.js.
    // Title + actions stay pinned below the panes so the card stays scannable.
    const stepPills = [0, 1, 2].map(i => `<li class="nc-step${i === 0 ? " is-current" : ""}" data-goto="${i}"><button type="button" aria-label="Show ${["the cover", "the story so far", "progress"][i]}"><span class="nc-step-dot">${i + 1}</span></button></li>`).join("");
    return `
    <div class="novel-card mode-${e.mode === "general" ? "general" : "erotic"}" data-steps="3" data-step="0">
      <ol class="nc-steps" aria-hidden="false">${stepPills}</ol>
      <div class="nc-panes">
        <div class="nc-pane nc-cover is-active" data-pane onclick="App.openNovel('${e.id}')" title="Open this novel">
          <span class="nc-cover-initials">${esc(initials)}</span>
          ${modeBadge(e)}
          <button class="nc-fav ${fav ? "on" : ""}" type="button" onclick="event.stopPropagation(); App.toggleBookmark('${e.id}')" title="${fav ? "Remove from favorites" : "Add to favorites"}" aria-label="${fav ? "Remove from favorites" : "Add to favorites"}">${fav ? "★" : "☆"}</button>
        </div>
        <div class="nc-pane nc-pane-story" data-pane>
          ${e.premise ? `<p class="nc-premise">${esc(e.premise)}</p>` : `<p class="nc-premise nc-premise-empty">No premise saved yet — open the novel to shape its story.</p>`}
          <div class="nc-stats">
            <span>▤ ${e.chapters} chapters · ${e.scenes} episodes</span>
            <span>✒ ${(e.words || 0).toLocaleString()} words · ${e.characters} characters</span>
          </div>
        </div>
        <div class="nc-pane nc-pane-progress" data-pane>
          ${pct !== null ? `<p class="nc-bigpct">${pct}%</p><div class="nc-progress"><span style="width:${pct}%"></span></div><p class="nc-pane-note">${(e.words || 0).toLocaleString()} of ${(e.targetWords || 0).toLocaleString()} words · ${e.chapters} chapters</p>` : `<p class="nc-bigpct nc-bigpct-date">${e.chapters} ch</p><p class="nc-pane-note">${e.scenes} episodes · ${(e.words || 0).toLocaleString()} words</p><p class="nc-date">updated ${new Date(e.updatedAt).toLocaleString()}</p>`}
        </div>
      </div>
      <div class="nc-body">
        <div class="nc-top">
          <h3>${esc(e.title || "Untitled")}</h3>
          <span class="nc-genre">${esc(e.genre || "")}</span>
        </div>
        <div class="nc-actions">
          <button class="btn primary small" onclick="App.openNovel('${e.id}')">Open →</button>
          <button class="btn ghost small" onclick="App.toggleBookmark('${e.id}')" title="${fav ? "Remove from favorites" : "Add to favorites"}">${fav ? "★ Saved" : "☆ Favorite"}</button>
          ${showDelete ? `<button class="btn ghost small danger-text" onclick="App.confirmDeleteNovel('${e.id}')">✕ Delete</button>` : ""}
        </div>
      </div>
    </div>`;
}

function libraryHtml() {
  const allEntries = S.getIndex();
  const entries = adultEnabled() ? allEntries : allEntries.filter(e => e.mode === "general");
  const totalWords = entries.reduce((a, e) => a + (e.words || 0), 0);
  const totalChapters = entries.reduce((a, e) => a + (e.chapters || 0), 0);
  const libTabsHtml = SHOW_PUBLIC_LIBRARY ? `<div class="lib-tabs" role="tablist" aria-label="Library">
      <button class="${ui.libTab === "mine" ? "active" : ""}" onclick="App.libSetTab('mine')" role="tab" aria-selected="${ui.libTab === "mine"}">▦ My library</button>
      <button class="${ui.libTab === "public" ? "active" : ""}" onclick="App.libSetTab('public')" role="tab" aria-selected="${ui.libTab === "public"}">📚 Public library</button>
    </div>` : "";
  if (SHOW_PUBLIC_LIBRARY && ui.libTab === "public") return `<div class="library">${libTabsHtml}${publicLibraryHtml()}</div>`;
  return `
    <div class="library library-collapsed">
      ${libTabsHtml}
      <div class="library-hero">
        <canvas class="hero-gl-canvas" aria-hidden="true"></canvas>
        <div class="library-hero-copy">
          <p class="hero-eyebrow">Welcome back, writer</p>
          <h1>Write novels at the speed of <span class="hero-title-accent">thought.</span></h1>
          <p class="hero-sub">Turn your ideas into extraordinary stories — ${adultEnabled() ? "fantasy, adventure, mystery and sci-fi, plus erotica and dark crime/trauma —" : "fantasy, adventure, mystery and sci-fi —"} written episode by episode, with your cast, world and memory kept consistent. Novel saves are stored in this browser.</p>
          ${entries.length ? `
          <div class="hero-stats">
            <div class="hero-stat"><strong><span class="hero-stat-icon">▦</span>${entries.length}</strong><span>Novels total</span></div>
            <div class="hero-stat"><strong><span class="hero-stat-icon">✒</span>${totalWords.toLocaleString()}</strong><span>Words written</span></div>
            <div class="hero-stat"><strong><span class="hero-stat-icon">❧</span>${totalChapters}</strong><span>Chapters</span></div>
          </div>` : ""}
        </div>
        <div class="hero-bottom-row">
          <blockquote class="hero-quote">
            “Great stories begin with a single idea.”
            <cite>— Novel Studio</cite>
          </blockquote>
          <div class="library-head-actions">
            <label class="btn ghost file-btn">⬆ Restore backup<input type="file" accept="application/json,.json" onchange="App.restoreBackup(event)"></label>
            <button class="btn primary" onclick="App.openNewNovel()">＋ New novel</button>
          </div>
        </div>
      </div>
    </div>`;
}

/* ---------------- right panel ---------------- */

function renderPanel() {
  const p = $("panel");
  if (ui.mode === "library" || !ui.novel) { p.innerHTML = ""; p.classList.add("empty"); return; }
  p.classList.remove("empty");
  const novel = ui.novel;
  const sceneId = (S.currentScene(novel) || {}).id || null;
  if (ui.tab === "director" && ui.panelSceneId === sceneId) syncPanelFields();
  const prevScroll = p.querySelector(".panel-scroll") ? p.querySelector(".panel-scroll").scrollTop : 0;
  const tabs = TABS.map(t => `<button class="tab ${ui.tab === t.id ? "active" : ""}" onclick="App.setTab('${t.id}')">
      <span class="tab-icon">${TABC[t.id] || ""}</span><span class="tab-label">${esc(t.label)}</span>
    </button>`).join("");
  let body = "";
  if (ui.tab === "director") body = directorTab(novel);
  else if (ui.tab === "cast") body = castTab(novel);
  else if (ui.tab === "bible") body = bibleTab(novel);
  else if (ui.tab === "world") body = worldTab(novel);
  else if (ui.tab === "memory") body = memoryTab(novel);
  p.innerHTML = `<div class="tabs">${tabs}</div><div class="panel-scroll">${body}</div>`;
  const sc = p.querySelector(".panel-scroll");
  if (sc) sc.scrollTop = prevScroll;
  ui.panelSceneId = sceneId;
  enhance(p);
}

function directorTab(novel) {
  const chapter = S.currentChapter(novel);
  const scene = S.currentScene(novel);
  const cast = novel.characters;
  const d = ui.director;
  const chips = cast.length
    ? cast.map(c => `<button class="chip ${d.presentIds.includes(c.id) ? "active" : ""}" onclick="App.togglePresent('${c.id}')"><span class="chip-dot"></span>${esc(c.name || "unnamed")}</button>`).join("")
    : "";
  const sugg = ui.suggestions.map((s, i) => `
    <button class="suggestion" onclick="App.useSuggestion(${i})">
      <span class="sg-label">${esc(s.label || "beat")}</span>
      <span class="sg-beat">${esc(s.beat)}</span>
    </button>`).join("");

  const goalBody = `
    ${chapter && chapter.goal ? `<p class="muted goal-text">${esc(chapter.goal)}</p>` : `<p class="muted">No goal set for this chapter yet.</p>`}
    <button class="btn ghost small" onclick="App.openChapterEditor('${chapter ? chapter.id : ""}')">Edit chapter goal</button>`;

  const castBody = chips
    ? `<div class="chips">${chips}</div><p class="fineprint">Tagged characters are written into the episode and have their state and memories updated afterwards.</p>`
    : `<p class="muted">No characters yet — build your cast in the Cast tab.</p>`;

  const controlsBody = `
    <label class="field"><span>Location</span><input id="dcLocation" placeholder="e.g. her apartment, the hotel pool" value="${esc(d.location)}"></label>
    <label class="field"><span>Time</span><input id="dcTime" placeholder="e.g. 3am, the morning after" value="${esc(d.time)}"></label>
    <label class="field"><span>Mood</span><input id="dcMood" placeholder="e.g. tense, giddy, cruel" value="${esc(d.mood)}"></label>
    <label class="field"><span>Episode purpose</span><select id="dcPurpose">${options(SCENE_PURPOSES.map(p => ({ value: p, label: p || "Let the beat decide" })), d.purpose, { valueKey: "value", labelKey: "label" })}</select></label>
    <div class="grid2">
      <label class="field"><span>Emphasise</span><select id="dcFocus">${options(FOCUS_OPTIONS, d.focus)}</select></label>
      <label class="field"><span>Pacing</span><select id="dcPacing"><option value="">Book default</option>${options(PACING, d.pacing)}</select></label>
      ${isErotic(novel) ? `<label class="field"><span>Heat override</span><select id="dcHeat"><option value="">Book default</option>${options(EXPLICITNESS_LEVELS, d.heat, { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>` : ""}
    </div>
    <label class="field"><span>Must include</span><input id="dcActs" placeholder="${isNonErotic(novel) ? "elements that must appear in this episode" : "acts / kinks that must appear"}" value="${esc(d.acts)}"></label>
    <label class="field"><span>Avoid</span><input id="dcAvoid" placeholder="things to keep out of this episode" value="${esc(d.avoid)}"></label>
    <label class="field"><span>Extra notes</span><textarea id="dcNotes" rows="2" placeholder="anything else the episode needs">${esc(d.notes)}</textarea></label>`;

  const beatsBody = `
    <button class="btn ghost small full" onclick="App.suggestBeats()" ${ui.suggestionsLoading ? "disabled" : ""}>${ui.suggestionsLoading ? "Thinking…" : "✨ Suggest beats"}</button>
    <div class="suggestions">${sugg}</div>
    <p class="fineprint">A beat is <em>raw direction, not prose</em>: what physically and emotionally happens, in ~50–100 words. ${isDark(novel) ? "E.g. “Locked in the lighthouse since Thursday. The lamp oil runs out at midnight, the tide is rising, and she must decide whether to signal the ship or save the light for land.”" : isGeneral(novel) ? "E.g. “They reach the flooded causeway at dusk, the bridge half-submerged. Mara insists on crossing tonight; Tomas wants to wait for low water — and something moves under the surface.”" : "E.g. “He pins her against the window — the first kiss turns filthy fast, clothes torn open. She fights it at first, then stops fighting.”"}</p>`;

  const autoBody = `
    <p class="muted small">Let the author direct itself for a run of episodes, using the current controls as a loose brief.</p>
    <div class="row">
      <input id="autoCount" type="number" inputmode="numeric" min="1" max="20" value="3" class="num">
      <button class="btn ghost small" onclick="App.startAuto()" ${ui.auto && ui.auto.running ? "disabled" : ""}>▶ Write episodes</button>
      ${ui.auto && ui.auto.running ? `<button class="btn ghost small danger-text" onclick="App.stopAuto()">Stop</button>` : ""}
    </div>`;

  return `
    ${section("dir-goal", "Chapter goal", goalBody, { icon: "❖" })}
    ${section("dir-cast", scene && scene.presentIds && scene.presentIds.length ? `Who's in this episode (${scene.presentIds.length})` : "Who's in this episode", castBody, { icon: "☺" })}
    ${section("dir-controls", "Episode controls", controlsBody, { icon: "✎" })}
    ${section("dir-beats", "Beat ideas", beatsBody, { icon: "✨" })}
    ${section("dir-auto", "Auto-write", autoBody, { icon: "▶" })}`;
}

function castTab(novel) {
  const cards = novel.characters.map(c => {
    const pics = (c.gallery || []).length;
    return `
    <div class="cast-card" data-cid="${c.id}">
      <div class="cc-portrait" onclick="App.openGallery('${c.id}')" title="${pics ? pics + " pic" + (pics === 1 ? "" : "s") + " — open the gallery" : "Open the picture gallery"}">
        ${c.portrait ? `<img src="${esc(c.portrait)}" alt="">` : `<span class="cc-initial">${esc((c.name || "?").slice(0, 1).toUpperCase())}</span>`}
        ${pics ? `<span class="cc-count">${pics}</span>` : ""}
      </div>
      <div class="cc-body">
        <div class="cc-name">${esc(c.name || "unnamed")} ${c.protagonist ? `<span class="badge">POV</span>` : ""}</div>
        <div class="cc-meta">${esc(c.age)} · ${esc(c.gender)} · ${esc(c.pronouns)}${c.role ? " · " + esc(c.role) : ""}</div>
        <div class="cc-line">${esc((c.persona.personality || "").slice(0, 110))}</div>
      </div>
      <div class="cc-actions">
        <button class="icon-btn small" onclick="App.openGallery('${c.id}')" title="Gallery (${pics})">▦</button>
        <button class="icon-btn small" onclick="App.openCharacterEditor('${c.id}')" title="Edit">✎</button>
        <button class="icon-btn small danger-text" onclick="App.confirmDeleteCharacter('${c.id}')" title="Delete">🗑</button>
      </div>
    </div>`;
  }).join("");
  const body = `
    <div class="row spread cast-head">
      <span class="muted small">${novel.characters.length} character${novel.characters.length === 1 ? "" : "s"}</span>
      <div class="row">
        <button class="btn ghost small" onclick="App.openGenerateCharacter()">✨ Generate</button>
        <button class="btn primary small" onclick="App.openCharacterEditor(null)">＋ Add</button>
      </div>
    </div>
    <div class="cast-list">${cards || `<p class="muted">No characters yet. Add the people this novel is about.</p>`}</div>`;
  return section("cast-list", "Cast", body, { icon: "☺" });
}

function bibleTab(novel) {
  const b = novel.bible;
  const general = isGeneral(novel);
  const dark = isDark(novel);
  const nonErotic = isNonErotic(novel);
  const vc = novel.characters.find(c => c.id === b.povCharacterId);
  const list = (arr) => (arr && arr.length) ? arr.map(x => `<span class="tag">${esc(x)}</span>`).join(" ") : `<span class="muted">none</span>`;
  const body = `
    <dl class="kv">
      <dt>Type</dt><dd>${general ? "General novel" : dark ? "18+ Dark novel" : "18+ Explicit novel"}</dd>
      <dt>Flavour</dt><dd>${esc(flavourEntry(flavourOf(novel)).label)}</dd>
      ${b.progression && b.progression !== "none" ? `<dt>Progression</dt><dd>${esc(progressionEntry(b.progression).label)}</dd>` : ""}
      <dt>Genre</dt><dd>${esc(b.genre)}${b.subgenre ? " / " + esc(b.subgenre) : ""}</dd>
      <dt>Setting</dt><dd>${esc(b.setting || "—")}</dd>
      <dt>When it unfolds</dt><dd>${esc(storyTimeLabel(b))}</dd>
      ${b.premise ? `<dt>Premise</dt><dd>${esc(b.premise)}</dd>` : ""}
      ${b.theme ? `<dt>Theme</dt><dd>${esc(b.theme)}</dd>` : ""}
      <dt>Tone</dt><dd>${esc(b.tone)}</dd>
      <dt>Voice</dt><dd>${esc(b.proseStyle)} · ${esc(b.tense)} tense</dd>
      <dt>POV</dt><dd>${esc((POV_MODES.find(m => m.value === b.povMode) || {}).label || b.povMode)}${vc ? " — " + esc(vc.name) : ""}</dd>
      ${nonErotic ? `
      <dt>Rating</dt><dd>${esc((RATINGS.find(r => r.value === b.rating) || {}).label || b.rating)}</dd>
      <dt>Violence</dt><dd>${esc((VIOLENCE_LEVELS.find(l => l.value === b.violenceLevel) || {}).label || b.violenceLevel)}</dd>
      <dt>Language</dt><dd>${esc((LANG_LEVELS.find(l => l.value === b.langLevel) || {}).label || b.langLevel)}</dd>
      ${b.targetWords ? `<dt>Target</dt><dd>${Number(b.targetWords).toLocaleString()} words</dd>` : ""}` : `
      <dt>Heat</dt><dd>${esc((EXPLICITNESS_LEVELS.find(l => l.value === b.explicitness) || {}).label || b.explicitness)} (${esc(b.explicitness)}/5)</dd>
      <dt>Vocabulary</dt><dd>${esc((VOCAB_LEVELS.find(l => l.value === b.vocabLevel) || {}).label || b.vocabLevel)}</dd>`}
      <dt>Episode length</dt><dd>${esc(b.sceneMin)}–${esc(b.sceneMax)} words</dd>
      <dt>Chapters</dt><dd>max ${esc(b.maxChapters)} · ${esc(b.scenesPerChapter)} episodes each</dd>
    </dl>
    <button class="btn primary small full" onclick="App.openBible()">Edit novel bible</button>
    ${b.tropes && b.tropes.length ? `<h4 class="minor-head">Tropes in play</h4><div class="tagrow">${list(b.tropes)}</div>` : ""}${isErotic(novel) && b.kinks && b.kinks.length ? `<h4 class="minor-head">Kinks in play</h4><div class="tagrow">${list(b.kinks)}</div>` : ""}
    <h4 class="minor-head">${nonErotic ? "Content limits" : "Hard limits"}</h4><div class="tagrow">${list(b.limits)}</div>
    ${b.extraDirections ? `<h4 class="minor-head">Standing directions</h4><p class="muted small">${esc(b.extraDirections)}</p>` : ""}`;
  return section("bible-view", "Novel bible", body, { icon: "❖" });
}

function worldTab(novel) {
  const world = S.normalizeWorld(novel.world);
  novel.world = world;
  const total = WORLD_KINDS.reduce((a, k) => a + world[k.id].length, 0);
  const intro = `
    <p class="muted small">The established canon of this novel's places, peoples, objects and laws. The author carries all of it into every episode and the continuity check audits against it.</p>
    <div class="row wrap world-global-acts">
      <button class="btn ghost small" onclick="App.suggestWorld()" title="Extract locations, factions, items, rules and terms already established in your synopsis, recaps and facts">✨ Suggest from story</button>
      <span class="muted small">${total} entr${total === 1 ? "y" : "ies"}</span>
    </div>`;
  const sections = WORLD_KINDS.map(kind => {
    const entries = world[kind.id].map(e => `
      <div class="world-entry">
        <div class="we-body">
          <div class="we-name">${esc(e.name)}</div>
          ${e.desc ? `<div class="we-desc">${esc(e.desc)}</div>` : ""}
          ${e.tags && e.tags.length ? `<div class="tagrow">${e.tags.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
        </div>
        <div class="cc-actions">
          <button class="icon-btn small" onclick="App.openWorldEntry('${kind.id}','${e.id}')" title="Edit">✎</button>
          <button class="icon-btn small danger-text" onclick="App.confirmDeleteWorldEntry('${kind.id}','${e.id}')" title="Delete">🗑</button>
        </div>
      </div>`).join("");
    const body = `
      ${entries || `<p class="muted small">Nothing here yet — add a ${esc(kind.singular)} that matters, or use “Suggest from story” above.</p>`}
      <button class="btn ghost small full" onclick="App.openWorldEntry('${kind.id}',null)">＋ Add ${esc(kind.singular)}</button>`;
    return section("world-" + kind.id, `${kind.label} (${world[kind.id].length})`, body, { icon: "🗺" });
  }).join("");
  return section("world-intro", "World bible", intro, { icon: "🗺" }) + sections;
}

function memoryTab(novel) {
  const facts = (novel.ledger.facts || []).map((f) => `<li>${esc(f)}</li>`).join("");
  const threads = (novel.ledger.threads || []).map((t, i) => `
    <li class="thread ${t.status === "resolved" ? "resolved" : ""}">
      <span>${esc(t.text)}</span>
      <button class="link-btn" onclick="App.toggleThread(${i})">${t.status === "resolved" ? "reopen" : "resolve"}</button>
    </li>`).join("");
  const recaps = novel.chapters.filter(c => c.recap).map(c => `<details class="recap"><summary>Chapter ${c.number} recap</summary><p>${esc(c.recap)}</p></details>`).join("");
  const openThreads = (novel.ledger.threads || []).filter(t => t.status !== "resolved").length;

  return `
    ${section("mem-syn", "Synopsis", `<p class="muted small">${esc(novel.synopsis || "Not built yet.")}</p>`, { icon: "◈" })}
    ${section("mem-facts", `Established facts (${(novel.ledger.facts || []).length})`, `<ul class="factlist">${facts || `<li class="muted">none yet</li>`}</ul>`, { icon: "▪" })}
    ${section("mem-threads", `Open threads (${openThreads})`, `<ul class="threadlist">${threads || `<li class="muted">none yet</li>`}</ul>`, { icon: "⌁" })}
    ${section("mem-recaps", "Chapter recaps", recaps || `<p class="muted">none yet</p>`, { icon: "☰" })}
    ${section("memory-rebuild", "Rebuild memory", `
      <p class="muted small">Audit the current episode against the bible and memory, or re-read the prose to refresh the recap, synopsis and character states.</p>
      <button class="btn ghost small full" onclick="App.checkContinuity()">✓ Check current episode continuity</button>
      <button class="btn ghost small full" onclick="App.rebuildChapterRecap()">Rebuild current chapter recap</button>
      <button class="btn ghost small full" onclick="App.rebuildSynopsis()">Rebuild novel synopsis</button>
      <button class="btn ghost small full" onclick="App.reprocessScene()">Re-extract current episode</button>`, { icon: "⟳" })}`;
}

/* ---------------- director dock ---------------- */

const DIRECTOR_FIELDS = ["location", "time", "mood", "purpose", "focus", "pacing", "heat", "acts", "avoid", "notes"];

function syncPanelFields() {
  const g = (id) => { const e = $(id); return e ? e.value : undefined; };
  if ($("dcLocation")) ui.director.location = g("dcLocation");
  if ($("dcTime")) ui.director.time = g("dcTime");
  if ($("dcMood")) ui.director.mood = g("dcMood");
  if ($("dcPurpose")) ui.director.purpose = g("dcPurpose");
  if ($("dcFocus")) ui.director.focus = g("dcFocus");
  if ($("dcPacing")) ui.director.pacing = g("dcPacing");
  if ($("dcHeat")) ui.director.heat = g("dcHeat");
  if ($("dcActs")) ui.director.acts = g("dcActs");
  if ($("dcAvoid")) ui.director.avoid = g("dcAvoid");
  if ($("dcNotes")) ui.director.notes = g("dcNotes");
  persistDirector(false);
}

function syncDirector() {
  const beat = $("dockBeat");
  if (beat) ui.director.beat = beat.value;
  persistDirector(true);
  syncPanelFields();
}

// Scene controls belong to the scene they were set on, so switching scenes never
// bleeds one scene's overrides into another.
function persistDirector(withBeat) {
  const n = ui.novel;
  if (!n) return;
  const sc = S.currentScene(n);
  if (!sc) return;
  const d = {};
  for (const k of DIRECTOR_FIELDS) d[k] = ui.director[k] || "";
  const beatKey = sc.text ? "draftBeat" : "beat";
  if (JSON.stringify(sc.director) === JSON.stringify(d) && JSON.stringify(sc.presentIds) === JSON.stringify(ui.director.presentIds) && (!withBeat || (sc[beatKey] || "") === ui.director.beat)) return;
  sc.director = d;
  if (withBeat) {
    const b = ui.director.beat;
    if (sc.text) sc.draftBeat = b;
    else sc.beat = b;
  }
  sc.presentIds = [...ui.director.presentIds];
  S.saveNovel(n);
}

function loadDirector(sc) {
  // the reading belongs to the scene that was on screen — moving to another one ends it
  TTS.resetPlayer();
  ui.editScene = false;
  ui.suggestions = [];
  const base = blankDirector();
  if (!sc) { ui.director = base; return; }
  const d = sc.director || {};
  for (const k of DIRECTOR_FIELDS) if (d[k] != null) base[k] = d[k];
  // A written episode reopens showing the beat that wrote it (scene.beat), unless a
  // next-beat draft (draftBeat) has been typed against it since — the draft wins.
  base.beat = sc.text ? (sc.draftBeat || sc.beat || "") : (sc.beat || "");
  base.presentIds = sc.presentIds ? [...sc.presentIds] : [];
  ui.director = base;
}

function renderDock() {
  const d = $("dock");
  if (ui.mode === "library" || !ui.novel || ui.view !== "scene") { d.innerHTML = ""; d.classList.add("hidden"); const rz = $("rzDock"); if (rz) rz.classList.add("hidden"); return; }
  d.classList.remove("hidden");
  const rzDockEl = $("rzDock");
  if (rzDockEl) rzDockEl.classList.remove("hidden");
  const n = ui.novel;
  const scene = S.currentScene(n);
  const chapter = S.currentChapter(n);
  const sceneIndex = scene && chapter ? chapter.scenes.indexOf(scene) + 1 : 0;
  const words = ui.director.beat.trim() ? ui.director.beat.trim().split(/\s+/).length : 0;
  const hasText = !!(scene && scene.text);
  // The box holds this episode's own generating beat (kept after a write — see
  // generateInto/loadDirector) until the writer edits or clears it for a new one.
  const showingOwnBeat = !!(hasText && ui.director.beat.trim() && ui.director.beat === (scene.beat || ""));
  const target = `${n.bible.sceneMin}–${n.bible.sceneMax}`;
  d.innerHTML = `
    <div class="dock-inner">
      <div class="dock-row-top">
        <span class="dock-label">${hasText && !showingOwnBeat ? "Next beat" : `Beat · episode ${sceneIndex}`}</span>
        <span class="dock-hint">${showingOwnBeat ? "wrote this episode — edit & Regenerate, or Clear for a new beat" : hasText ? "continues the prose you already have" : `aims for ${target} words`}</span>
        <span class="dock-counter ${words > 0 && words < 30 ? "warn" : ""}">${words} word${words === 1 ? "" : "s"}</span>
        <span class="topbar-spacer"></span>
        <button class="link-btn" onclick="App.suggestAndFill()">✨ Surprise me</button>
        <button class="link-btn" onclick="App.clearBeat()">Clear</button>
        <button class="link-btn mobile-only dock-toggle" onclick="App.toggleDock()" title="Hide the beat box so the story fills the screen">▾ Hide</button>
      </div>
      <textarea id="dockBeat" class="dock-beat" rows="2" ${ui.busy ? "disabled" : ""} placeholder="Raw direction, ~50–100 words: what physically and emotionally happens${isDark(n) ? " — e.g. 'Barred in the lighthouse, she works the lamp shutter loose with a bent nail while the tide climbs.'" : isGeneral(n) ? " — e.g. 'They reach the flooded causeway at dusk; Mara insists on crossing tonight, Tomas wants to wait for low water.'" : " — e.g. 'He pins her against the window; the first kiss turns filthy fast.'"}">${esc(ui.director.beat)}</textarea>
      <div class="dock-actions">
        <button class="btn primary" onclick="App.writeScene()" ${ui.busy ? "disabled" : ""}>✒ ${hasText ? "Write next episode" : "Write episode"}</button>
        <button class="btn ghost" onclick="App.continueScene()" ${(!hasText || ui.busy) ? "disabled" : ""}>↳ Continue</button>
        <button class="btn ghost" onclick="App.regenerate()" ${(!hasText || ui.busy) ? "disabled" : ""}>⟳ Regenerate</button>
        <span class="dock-note">Episode controls in the Director panel</span>
      </div>
    </div>`;
  const ta = $("dockBeat");
  if (ta) {
    ta.addEventListener("input", () => { ui.director.beat = ta.value; persistDirector(true); grow(ta); updateDockCount(ta.value); });
    ta.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); App.writeScene(); }
    });
    grow(ta);
  }
}

function updateDockCount(v) {
  const c = document.querySelector(".dock-counter");
  if (!c) return;
  const n = String(v || "").trim() ? String(v).trim().split(/\s+/).length : 0;
  c.textContent = `${n} word${n === 1 ? "" : "s"}`;
  c.classList.toggle("warn", n > 0 && n < 30);
}

function grow(ta) {
  // A user-sized dock (dragged taller/shorter) sizes the beat box by flex
  // instead — clearing the inline height lets it fill the dock exactly.
  if (ui.dockH && !isNarrowLayout()) { ta.style.height = ""; return; }
  // On phones the beat box must never crowd out the story: a long beat scrolls
  // inside the textarea instead of pushing the reading pane off-screen.
  const vh = window.innerHeight || 800;
  const cap = isNarrowLayout()
    ? Math.max(56, Math.min(112, Math.floor(vh * (vh < 700 ? 0.10 : 0.14))))
    : 260;
  ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight, cap) + "px";
}

/* ---------------- actions ---------------- */

const App = {};

/* ================= profile & settings pages =================
   Reader-level pages mirroring NightshadeRPG's #profile and #settings:
   banner + avatar + bio + tabs (Overview / Lists / Stats) with a full
   activity/achievements view, and a preferences/data settings page.
   All profile data and activity stay in this browser (localStorage). */

const PROFILE_BANNERS = [
  { id: "astral", label: "Astral violet" },
  { id: "ember", label: "Warm ember" },
  { id: "midnight", label: "Midnight ink" },
];

function visibleIndex() {
  return S.getIndex().filter(e => adultEnabled() || e.mode === "general");
}
function profileActivityCtx() {
  const entries = visibleIndex();
  return Object.assign(activityCtx(), {
    chapters: entries.reduce((a, e) => a + (e.chapters || 0), 0),
    episodes: entries.reduce((a, e) => a + (e.scenes || 0), 0),
  });
}

function profileStatCard(value, label) {
  return `<div class="prof-stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
}

function profileBodyHtml() {
  const entries = visibleIndex();
  const q = (ui.profileQuery || "").trim().toLowerCase();
  const matches = (e) => !q || `${e.title} ${e.genre} ${e.premise || ""}`.toLowerCase().includes(q);
  const favs = ui.bookmarks.map(id => entries.find(e => e.id === id)).filter(Boolean).filter(matches);
  const all = entries.filter(matches);
  if (ui.profileTab === "lists") {
    const nGeneral = entries.filter(e => e.mode === "general").length;
    const filterBtn = (id, label, count) => `<button class="chip ${ui.libFilter === id ? "active" : ""}" onclick="App.libSetFilter('${id}')">${label} <span class="chip-dot"></span>${count}</button>`;
    return `<div class="prof-sect"><h2><i>★</i> <span>Favorite novels</span></h2>
      <div class="prof-grid">${favs.length ? favs.map(e => novelCardHtml(e, { showDelete: false })).join("") : `<p class="prof-empty">No favorites yet — tap ☆ on a novel to save it here.</p>`}</div></div>
      <div class="prof-sect"><h2><i>▤</i> <span>Your library</span> <button type="button" onclick="App.openNewNovel()">＋ New novel</button></h2>
      <div class="chips lib-filters">
        ${filterBtn("all", "All novels", entries.length)}
        ${filterBtn("general", "General", nGeneral)}
        ${adultEnabled() ? filterBtn("erotic", "18+", entries.length - nGeneral) : ""}
      </div>
      ${adultEnabled() ? "" : `
      <div class="adult-gate">
        <div class="adult-gate-text">
          <strong>18+ features are off</strong>
          <span>This studio can also write explicit adult (18+) novels. They stay hidden on this device until you opt in.</span>
        </div>
        <button class="btn ghost" onclick="App.enableAdultFeatures()">I'm 18+ — show 18+ features</button>
      </div>`}
      <aside class="ns-ai-answer" id="libAiAnswer" hidden aria-live="polite">
        <div class="ns-ai-answer-head">
          <span class="ns-ai-answer-kicker" id="libAiAnswerKicker">✦ AI search</span>
          <button class="ns-ai-answer-close" type="button" onclick="App.libAiClose()">Dismiss</button>
        </div>
        <p class="ns-ai-answer-text" id="libAiAnswerText"></p>
        <p class="ns-ai-answer-note">Generated by AI from your search and your library catalog — dismiss to return to keyword results.</p>
      </aside>
      <div class="prof-grid novel-grid" id="profListGrid">${libraryCardsHtml()}</div></div>`;
  }
  if (ui.profileTab === "stats") {
    const activity = ACT.loadActivity();
    const ctx = profileActivityCtx();
    const stats = ACT.computeUserStats(activity, ctx);
    const ach = ACT.computeAchievements(activity, ctx, stats);
    return ACT.renderUserStatsHtml(stats, ACT.renderAchievementsHtml(ach));
  }
  const recent = entries.filter(matches).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const words = entries.reduce((a, e) => a + (e.words || 0), 0);
  const episodes = entries.reduce((a, e) => a + (e.scenes || 0), 0);
  const acts = ACT.loadActivity();
  const ctx = profileActivityCtx();
  const st = ACT.computeUserStats(acts, ctx);
  return `<div class="prof-stat-row">
      ${profileStatCard(entries.length, "Novels")}
      ${profileStatCard(words.toLocaleString(), "Words written")}
      ${profileStatCard(episodes, "Episodes")}
      ${profileStatCard(st.streak + "d", "Current streak")}
    </div>
    <div class="prof-sect"><h2><i>★</i> <span>Favorite novels</span> <button type="button" onclick="App.profileTab('lists')">See all →</button></h2>
      <div class="prof-grid">${favs.length ? favs.slice(0, 6).map(e => novelCardHtml(e, { showDelete: false })).join("") : `<p class="prof-empty">No favorites yet — tap ☆ on a novel to save it here.</p>`}</div></div>
    <div class="prof-sect"><h2><i>✒</i> <span>Continue writing</span> <button type="button" onclick="App.profileTab('lists')">Your library →</button></h2>
      <div class="prof-grid">${recent.length ? recent.slice(0, 6).map(e => novelCardHtml(e, { showDelete: false })).join("") : `<p class="prof-empty">No novels yet — start one to see it here.</p>`}</div></div>`;
}

function profilePageHtml() {
  const name = ui.profileName || "Writer";
  const banner = PROFILE_BANNERS.some(b => b.id === ui.profileBanner) ? ui.profileBanner : "astral";
  const bio = ui.profileBio || "Build worlds, shape characters, and write the stories you want to read.";
  const acts = ACT.loadActivity().length;
  const tabs = [["overview", "Overview"], ["lists", "Lists"], ["stats", "Stats"]];
  return `<div class="prof-page">
    <div class="prof-banner prof-banner-${banner}" id="profBanner">
      <button class="prof-banner-change" type="button" onclick="App.openProfileBanner()">✎ Change banner</button>
    </div>
    <div class="prof-inner">
      <div class="prof-head">
        <div class="prof-ava-wrap">
          <div class="prof-ava" onclick="App.openProfileEdit()" title="Edit your profile photo" role="button" tabindex="0">${avatarInner()}</div>
          <button class="prof-ava-edit" type="button" onclick="App.openProfileEdit()" title="Change profile photo" aria-label="Change profile photo">✎</button>
        </div>
        <div class="prof-id">
          <h1>${esc(name)}</h1>
          <div class="prof-handle">@local-writer <span>· Joined ${esc(ui.profileJoined)}</span></div>
          <p class="prof-bio">${esc(bio)}</p>
        </div>
        <div class="prof-right">
          <div class="prof-acts">
            <button class="btn ghost small" type="button" onclick="App.openProfileEdit()">✎ Edit profile</button>
            <button class="btn ghost small" type="button" onclick="App.openProfileMenu()">☰ Menu</button>
            <button class="btn ghost small" type="button" onclick="App.shareProfile()" title="Copy profile link">↗ Share</button>
          </div>
          <div class="prof-rank">★ Writer · ${acts} ${acts === 1 ? "activity" : "activities"}</div>
        </div>
      </div>
      <div class="prof-tabs">
        ${tabs.map(([k, label]) => `<button class="prof-tab ${ui.profileTab === k ? "on" : ""}" type="button" data-tab="${k}" onclick="App.profileTab('${k}')">${label}</button>`).join("")}
        <span class="topbar-spacer"></span>
        <label class="prof-search"><span aria-hidden="true">⌕</span><input id="profSearch" type="search" placeholder="Search…" value="${esc(ui.profileQuery || "")}" oninput="App.profileSearch(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();App.libAiSearch(event)}" aria-label="Search your profile" autocomplete="off"></label>
      </div>
      <div id="profBody">${profileBodyHtml()}</div>
    </div>
  </div>`;
}

function settingsSwitch(key, on, title) {
  return `<label class="set-switch${on ? " is-on" : ""}" title="${esc(title)}">
    <input type="checkbox" role="switch" data-setting-input="${key}" ${on ? "checked" : ""} onchange="App.settingsSet('${key}', this.checked)" aria-label="${esc(title)}">
    <span class="set-switch-track" aria-hidden="true"><span class="set-switch-knob"></span></span>
    <span class="set-switch-text" data-setting-text="${key}">${on ? "On" : "Off"}</span>
  </label>`;
}
function settingsSelect(key, value, options, title) {
  return `<select class="set-select" data-setting-select="${key}" onchange="App.settingsSelect('${key}', this.value)" aria-label="${esc(title)}">
    ${options.map(([v, label]) => `<option value="${esc(v)}" ${String(value) === String(v) ? "selected" : ""}>${esc(label)}</option>`).join("")}
  </select>`;
}
function settingsRow(title, desc, control) {
  return `<div class="set-row"><div class="set-label"><h3>${esc(title)}</h3><p>${desc}</p></div>${control}</div>`;
}

function settingsPageHtml() {
  const st = S.getSettings();
  const tts = ttsCfg();
  const voiceOpts = PF.VOICE_OPTIONS.map(v => [v.id, v.label]);
  const content = `<div class="set-page">
    <div class="set-head">
      <p class="set-eyebrow">Preferences &amp; data</p>
      <h2>Settings</h2>
      <p>Your library, profile and preferences live in this browser. Only the text you send to Perchance's AI model leaves this device.</p>
    </div>

    <h3 class="set-sect-title"><span>✦</span> Content &amp; display</h3>
    <div class="set-card">
      ${settingsRow("18+ features", "Reveal 18+ novel types (Explicit and Dark flavours) and 18+ novels in your library. Every 18+ character is an adult. Turning this off hides them on this device without deleting anything.", settingsSwitch("adult", !!st.adultFeatures, "Toggle 18+ features"))}
      ${settingsRow("Theme", "Dark violet glass or a light paper theme for long reading sessions.", settingsSelect("theme", ui.theme, [["dark", "Dark"], ["paper", "Paper"]], "Theme"))}
      ${settingsRow("Reader font size", "Size of the prose in the reader and book mode.", settingsSelect("fontSize", ui.fontSize, [14, 15, 16, 17, 18, 19, 20, 22, 24, 26].map(n => [n, n + " px"]), "Reader font size"))}
      ${settingsRow("Focus mode", "Hide the side panels and dock while writing so the episode fills the screen.", settingsSwitch("focus", !!ui.focusMode, "Toggle focus mode"))}
    </div>

    <h3 class="set-sect-title"><span>✦</span> Storyteller (read aloud)</h3>
    <div class="set-card">
      ${settingsRow("Read aloud", "Enable on-device narration and the ▶ Read transport in the writer.", settingsSwitch("ttsEnabled", tts.enabled !== false, "Enable read aloud"))}
      ${settingsRow("Voice mode", "One voice for everything, one per gender, or a distinct voice for each character.", settingsSelect("voices", tts.voices || "single", PF.VOICE_MODES.map(m => [m.id, m.label]), "Voice mode"))}
      ${settingsRow("Narrator voice", "The default voice for narration and characters in single-voice mode.", settingsSelect("narrator", tts.narrator || PF.DEFAULT_NARRATOR, voiceOpts, "Narrator voice"))}
      ${settingsRow("Women's voice", "Used when Voice mode is set to gender.", settingsSelect("femaleVoice", tts.femaleVoice || PF.DEFAULT_FEMALE_VOICE, voiceOpts, "Women's voice"))}
      ${settingsRow("Men's voice", "Used when Voice mode is set to gender.", settingsSelect("maleVoice", tts.maleVoice || PF.DEFAULT_MALE_VOICE, voiceOpts, "Men's voice"))}
      ${settingsRow("Speech rate", "Narration pace.", settingsSelect("rate", tts.rate == null ? 1 : tts.rate, [[0.75, "0.75× · slow"], [0.85, "0.85×"], [0.9, "0.9×"], [1, "1× · normal"], [1.1, "1.1×"], [1.25, "1.25×"], [1.5, "1.5× · quick"]], "Speech rate"))}
      ${settingsRow("AI voice direction", "Run an AI pass over each episode to set delivery, pace and emotion. Sends that episode's text to Perchance's text model.", settingsSwitch("ttsAi", tts.ai !== false, "Toggle AI voice direction"))}
      ${settingsRow("Follow-along highlight", "Highlight each sentence as the storyteller reads it.", settingsSwitch("ttsHighlight", tts.highlight !== false, "Toggle follow-along highlight"))}
    </div>

    <h3 class="set-sect-title"><span>✦</span> Profile &amp; backup</h3>
    <div class="set-card">
      ${settingsRow("Your profile", "Display name, bio, banner and photo are stored locally in this browser — never attached to a story character.", `<div class="set-actions"><button class="btn ghost small" type="button" onclick="App.openProfile()">Open profile</button><button class="btn ghost small" type="button" onclick="App.openProfileEdit()">Edit profile</button></div>`)}
      ${settingsRow("Export full backup", "Download every novel in your library (including gallery pictures), plus your activity log and profile details as one JSON file.", `<button class="btn ghost small" type="button" onclick="App.exportFullBackup()">⬇ Export backup</button>`)}
      ${settingsRow("Restore a backup", "Import a single novel backup or a full backup above. Novels are merged by id, newest wins; existing novels are never overwritten by older copies.", `<label class="btn ghost small file-btn">⬆ Import backup<input type="file" accept="application/json,.json" onchange="App.restoreBackup(event)"></label>`)}
      ${settingsRow("Reset profile & activity", "Clear your display name, bio, banner, photo, favorites and activity stats on this device. Your novels are untouched.", `<button class="btn ghost small danger-text" type="button" onclick="App.resetProfileData()">Clear profile data</button>`)}
      <p class="set-fineprint">Novels are stored in IndexedDB via Perchance's kv-plugin; profile details, photo and activity log in localStorage. Nothing is uploaded automatically — only the text you send to Perchance's AI plugins leaves this browser.</p>
    </div>

    <div class="set-about">
      <span class="set-about-mark">✦</span>
      <div><strong>Novel Studio</strong> by ${CREDIT} · Nightshade Domain · <a href="https://perchance.org/nightshade-domain-generators" target="_blank" rel="noopener noreferrer">more generators ↗</a></div>
    </div>
  </div>`;
  return content;
}

App.profileDropdownAct = (act) => {
  closeProfileDropdown();
  if (act === "profile-open") App.openProfile();
  else if (act === "settings") App.openSettings();
  else if (act === "profile-favorites") App.openProfile("lists");
  else if (act === "profile-lists") App.openProfile("lists");
  else if (act === "profile-stats") App.openProfile("stats");
};
App.toggleProfileDropdown = (ev) => toggleProfileDropdown(ev);
App.openProfile = (tab = "overview") => { if (["overview", "lists", "stats"].includes(tab)) ui.profileTab = tab; openPage("profile"); };
App.openSettings = () => openPage("settings");
App.profileTab = (tab) => {
  if (!["overview", "lists", "stats"].includes(tab)) return;
  ui.profileTab = tab;
  syncPageHash();
  const body = $("profBody");
  if (body) body.innerHTML = profileBodyHtml();
  document.querySelectorAll(".prof-tab").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
};
App.profileSearch = (v) => {
  ui.profileQuery = v;
  ui.libQuery = v;
  ui.libAiPicks = [];
  libAiHideAnswer();
  libAiSyncInputs(v);
  const body = $("profBody");
  if (body && ui.profileTab !== "stats") body.innerHTML = profileBodyHtml();
};
App.toggleBookmark = (id) => {
  const i = ui.bookmarks.indexOf(id);
  if (i >= 0) ui.bookmarks.splice(i, 1);
  else { ui.bookmarks.push(id); logAct("bookmark", "Saved a favorite novel", (S.getIndex().find(e => e.id === id) || {}).title || ""); }
  lsSet("ens_bookmarks.v1", JSON.stringify(ui.bookmarks));
  renderAll();
};

App.openProfileEdit = () => {
  ui.pendingAvatar = ui.userAvatar;
  openModal({
    title: "Edit profile", icon: "☺",
    body: `
      <div class="prof-avatar-row">
        <div class="prof-avatar-preview" id="pfAvatarPreview">${avatarInner()}</div>
        <div class="prof-avatar-acts">
          <button class="btn ghost small" type="button" onclick="document.getElementById('pfAvatarFile').click()">✎ Change photo</button>
          <button class="btn ghost small" type="button" onclick="App.profileAvatarRemove()">Remove</button>
          <span class="prof-avatar-note">Your own profile photo — not a story character.</span>
        </div>
        <input type="file" id="pfAvatarFile" accept="image/*" hidden onchange="App.profileAvatarFile(event)">
      </div>
      <label class="field"><span>Display name</span><input type="text" id="pfName" maxlength="40" value="${esc(ui.profileName || "")}" placeholder="Your display name"></label>
      <label class="field"><span>Bio</span><textarea id="pfBio" class="modal-textarea" maxlength="300" placeholder="A few words about the stories you write…">${esc(ui.profileBio)}</textarea></label>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" onclick="App.profileSave()">Save</button>`,
  });
};
App.profileAvatarFile = async (ev) => {
  const file = ev && ev.target && ev.target.files && ev.target.files[0];
  if (!file) return;
  try {
    ui.pendingAvatar = await ACT.fileToAvatarDataUrl(file);
    const prev = $("pfAvatarPreview");
    if (prev) prev.innerHTML = `<img src="${esc(ui.pendingAvatar)}" alt="">`;
  } catch (e) { toast(e.message || "Could not process that image."); }
};
App.profileAvatarRemove = () => {
  ui.pendingAvatar = "";
  const prev = $("pfAvatarPreview");
  if (prev) prev.textContent = initialsOf(ui.profileName || "Writer");
};
App.profileSave = () => {
  const nameEl = $("pfName"), bioEl = $("pfBio");
  const nextName = nameEl ? nameEl.value.trim().slice(0, 40) : (ui.profileName || "");
  const nextBio = bioEl ? bioEl.value.trim().slice(0, 300) : (ui.profileBio || "");
  const nextAvatar = ui.pendingAvatar === undefined ? ui.userAvatar : ui.pendingAvatar;
  const avatarChanged = nextAvatar !== ui.userAvatar;
  const changed = avatarChanged || nextName !== (ui.profileName || "") || nextBio !== (ui.profileBio || "");
  ui.profileName = nextName;
  ui.profileBio = nextBio;
  ui.userAvatar = nextAvatar;
  lsSet("ens_profileName.v1", ui.profileName);
  lsSet("ens_profileBio.v1", ui.profileBio);
  ACT.saveUserAvatar(ui.userAvatar);
  if (changed) logAct(avatarChanged ? "avatar_update" : "profile_update", "Updated profile", ui.profileName);
  App.closeModal();
  renderAll();
  toast("Profile saved.");
};
App.openProfileBanner = () => {
  openModal({
    title: "Change banner", icon: "🖼",
    body: `<p class="muted small">Pick a banner for your profile page.</p>
      <div class="banner-picks">${PROFILE_BANNERS.map(b => `<button class="banner-pick prof-banner-${b.id} ${ui.profileBanner === b.id ? "on" : ""}" type="button" onclick="App.profileSetBanner('${b.id}')"><span>${esc(b.label)}</span></button>`).join("")}</div>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Close</button>`,
  });
};
App.profileSetBanner = (id) => {
  if (!PROFILE_BANNERS.some(b => b.id === id)) return;
  ui.profileBanner = id;
  lsSet("ens_profileBanner.v1", id);
  logAct("profile_update", "Changed profile banner", id);
  App.closeModal();
  renderAll();
};
App.openProfileMenu = () => {
  openModal({
    title: "Profile menu", icon: "☰",
    body: `<div class="prof-menu-grid">
        <button class="btn ghost" onclick="App.closeModal(); App.openProfileEdit()">✎ Edit profile</button>
        <button class="btn ghost" onclick="App.closeModal(); App.openProfileBanner()">🖼 Change banner</button>
        <button class="btn ghost" onclick="App.closeModal(); App.openSettings()">⚙ Settings</button>
        <button class="btn ghost" onclick="App.closeModal(); App.exportFullBackup()">⬇ Export backup</button>
      </div>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Close</button>`,
  });
};
App.shareProfile = async () => {
  const link = `https://perchance.org/${window.generatorName || "nightshade-novel-studio"}#profile`;
  try { await navigator.clipboard.writeText(link); toast("Profile link copied."); }
  catch (e) { openModal({ title: "Share profile", body: `<input class="field" type="text" readonly value="${esc(link)}">`, footer: `<button class="btn ghost" onclick="App.closeModal()">Close</button>` }); }
};

App.settingsSet = async (key, on) => {
  const el = document.querySelector(`[data-setting-input="${key}"]`);
  if (el) {
    el.checked = on;
    el.closest(".set-switch")?.classList.toggle("is-on", on);
  }
  const txt = document.querySelector(`[data-setting-text="${key}"]`);
  if (txt) txt.textContent = on ? "On" : "Off";
  if (key === "adult") { await S.saveSettings({ adultFeatures: !!on }); toast(on ? "18+ features on." : "18+ features off — 18+ novels are hidden on this device."); }
  else if (key === "focus") { ui.focusMode = !!on; applyTheme(); await S.saveSettings({ readerFocus: !!on }); }
  else if (key.startsWith("tts")) {
    const rest = key.slice(3);
    const field = rest.charAt(0).toLowerCase() + rest.slice(1);
    await S.saveTts({ [field]: !!on });
  }
};
App.settingsSelect = async (key, value) => {
  if (key === "theme") { ui.theme = value === "paper" ? "paper" : "dark"; applyTheme(); await S.saveSettings({ theme: ui.theme }); }
  else if (key === "fontSize") { ui.fontSize = Math.max(14, Math.min(26, Number(value) || 18)); applyTheme(); await S.saveSettings({ fontSize: ui.fontSize }); }
  else if (["rate", "voices", "narrator", "femaleVoice", "maleVoice"].includes(key)) {
    await S.saveTts({ [key]: key === "rate" ? Number(value) : value });
  }
};
App.exportFullBackup = async () => {
  const idx = S.getIndex();
  busy(true, "packing your library into a backup…");
  try {
    const novels = [];
    for (const e of idx) {
      let n = await S.loadNovel(e.id);
      if (!n) continue;
      try { if (GAL.stats(n).count) n = await GAL.buildBackup(n); } catch (err) { console.warn("gallery backup skipped", err); }
      novels.push(n);
    }
    const payload = {
      v: 2, app: "novel-studio", exportedAt: new Date().toISOString(),
      profile: { name: ui.profileName, bio: ui.profileBio, banner: ui.profileBanner, joined: ui.profileJoined, avatar: ui.userAvatar },
      activity: ACT.loadActivity(), settings: S.getSettings(), novels,
    };
    X.download("novel-studio-full-backup-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(payload, null, 2), "application/json");
    logAct("backup", "Exported full backup", `${novels.length} novels`);
    toast(`Full backup exported (${novels.length} novel${novels.length === 1 ? "" : "s"}).`);
  } finally { busy(false); }
};
App.resetProfileData = async () => {
  const ok = await confirmDialog("Clear your display name, bio, photo, banner, favorites and activity stats on this device? Your novels and settings are kept.", { yes: "Clear profile data" });
  if (!ok) return;
  ui.profileName = ""; ui.profileBio = ""; ui.userAvatar = ""; ui.profileBanner = "astral";
  ui.profileJoined = new Date().toLocaleDateString(undefined, { month: "short", year: "numeric" });
  ui.bookmarks = [];
  ["ens_profileName.v1", "ens_profileBio.v1", "ens_profileBanner.v1", "ens_profileJoined.v1", "ens_bookmarks.v1", "ens_achievementsSeen.v1"].forEach(k => lsSet(k, ""));
  ACT.saveUserAvatar("");
  try { localStorage.removeItem("ens_userActivity.v1"); } catch (e) {}
  renderAll();
  toast("Profile and activity cleared.");
};


App.resolveConfirm = (val) => {
  $("modalRoot").innerHTML = "";
  if (confirmResolve) { confirmResolve(val); confirmResolve = null; }
};
App.closeModal = (e) => closeModal(e);

/* ── 4.6 library AI search (after the hub's wireSearch): typing filters
   locally and instantly; Enter runs a real generateText search behind the
   morph loader stage — keywords get "Searching", questions "Pondering".
   The AI streams an answer into the panel above the grid and its PICKS:
   ids narrow the grid semantically; local results are the fallback. */
let libAiRunId = 0, libAiActiveGen = null, libAiLastMode = "search", libAiStageTimer = 0;

function libAiEls() {
  return {
    form: $("libSearchForm") || $("tbSearchForm"),
    status: $("libSearchStatus") || $("tbSearchStatus"),
    stage: $("nsMorphStage"),
    caption: $("nsMorphCaption"),
    loaderEl: $("nsAiLoader"),
    answerEl: $("libAiAnswer"),
    answerText: $("libAiAnswerText"),
    answerKicker: $("libAiAnswerKicker"),
  };
}
function libAiSetStatus(t) { const el = libAiEls().status; if (el) el.textContent = t; }
function libAiHideAnswer() {
  const a = libAiEls();
  if (a.answerEl) a.answerEl.hidden = true;
  if (a.answerText) a.answerText.textContent = "";
}
function libAiShowAnswer(mode, text, scroll) {
  const a = libAiEls();
  if (!a.answerEl || !a.answerText) return;
  if (a.answerKicker) a.answerKicker.textContent = mode === "question" ? "✦ AI answer" : "✦ AI search";
  a.answerText.textContent = text.trim();
  a.answerEl.hidden = false;
  if (scroll) a.answerEl.scrollIntoView({ block: "nearest", behavior: bookFlipReducedMotion() ? "auto" : "smooth" });
}
function libAiStopActive() {
  try { if (libAiActiveGen && libAiActiveGen.stop) libAiActiveGen.stop(); } catch (e) { /* ignore */ }
  libAiActiveGen = null;
}
function libAiIsQuestion(q) {
  const s = String(q || "").trim().toLowerCase();
  if (!s) return false;
  if (s.endsWith("?")) return true;
  return /^(what|why|how|which|who|whom|whose|when|where|can|could|should|would|is|are|was|were|do|does|did|will|tell me|explain|describe|recommend|suggest|give me|help me|i'm looking for|i am looking for|i want|i need|best|please)\b/.test(s);
}
function libAiVisibleCatalog() {
  return S.getIndex().filter(e => adultEnabled() || e.mode === "general").slice(0, 80);
}
function libAiBuildPrompt(mode, q) {
  const clean = q.replace(/["\r\n]+/g, " ").trim().slice(0, 300);
  const catalog = libAiVisibleCatalog()
    .map(e => `- ${e.id} | ${e.title} | ${e.genre || ""} | ${e.mode === "general" ? "general" : "18+"} | ${String(e.premise || "").replace(/\s+/g, " ").slice(0, 140)} | ${e.words || 0} words`)
    .join("\n") || "(the library is empty)";
  const head =
    "You are the search assistant for Novel Studio, an AI novel-writing studio. " +
    "Answer in plain text, friendly and brief. Never invent novels that are not in the catalog below.\n" +
    `Catalog (id | title | genre | mode | premise | words):\n${catalog}`;
  const task = mode === "question"
    ? `\n\nTASK: Answer this visitor question in 2-4 short sentences: "${clean}" ` +
      "If it asks about finding or recommending their novels, name them by their exact catalog titles and end with a final line exactly like: PICKS: id-one, id-two (only catalog ids, max 6). " +
      "For general questions with nothing to recommend, answer normally and include no PICKS line."
    : `\n\nTASK: The visitor searched their novel library for: "${clean}" ` +
      "Write ONE short sentence (max 35 words) naming the best-matching novel(s) by their exact catalog titles and why they fit, " +
      "then end with a final line exactly like: PICKS: id-one, id-two (only catalog ids that truly fit, best first, max 6; write PICKS: with nothing after it if nothing fits).";
  return head + task;
}
function libAiParsePicks(text) {
  const m = String(text || "").match(/PICKS:\s*([^\n\r]*)/i);
  if (!m) return [];
  const valid = new Set(libAiVisibleCatalog().map(e => e.id));
  return m[1].split(/[^a-z0-9-_]+/i).map(s => s.trim()).filter(s => valid.has(s)).slice(0, 6);
}
function libAiDisplayText(text) { return String(text || "").replace(/\s*PICKS:[\s\S]*$/i, "").trim(); }
function libAiSetLoaderWord(word) {
  const a = libAiEls();
  if (!a.loaderEl) return;
  a.loaderEl.innerHTML =
    [...word].slice(0, 10).map((ch, i) => `<span class="ns-ai-loader-letter" style="animation-delay:${(i * 0.1).toFixed(1)}s">${esc(ch)}</span>`).join("") +
    `<span class="ns-ai-loader-ring"></span>`;
}
function libAiResetStage() {
  const a = libAiEls();
  clearTimeout(libAiStageTimer);
  if (a.stage) a.stage.classList.remove("is-active", "is-leaving");
  if (a.form) a.form.classList.remove("is-thinking", "is-done");
}
function libAiStartStage(mode) {
  const a = libAiEls();
  if (!a.stage || bookFlipReducedMotion()) return false;
  libAiSetLoaderWord(mode === "question" ? "Pondering" : "Searching");
  if (a.caption) a.caption.textContent = mode === "question" ? "PONDERING YOUR QUESTION" : "SEARCHING YOUR LIBRARY";
  a.stage.classList.remove("is-leaving");
  a.stage.classList.add("is-active");
  return true;
}
function libAiEndStage(doneText) {
  const a = libAiEls();
  if (!a.stage) return;
  if (a.caption && doneText) a.caption.textContent = doneText;
  clearTimeout(libAiStageTimer);
  const shown = a.stage.classList.contains("is-active");
  libAiStageTimer = setTimeout(() => {
    a.stage.classList.remove("is-active");
    a.stage.classList.add("is-leaving");
    libAiStageTimer = setTimeout(() => a.stage.classList.remove("is-leaving"), 600);
  }, shown ? 650 : 0);
}
async function libAiRun(mode, q, myRun, onFirstText) {
  let gt = null;
  try { gt = (globalThis.root && root.generateText) || null; } catch (e) { gt = null; }
  if (!gt) return null;
  let streamed = "";
  let promise;
  try {
    promise = gt({
      instruction: libAiBuildPrompt(mode, q),
      onChunk: (d) => {
        if (myRun !== libAiRunId) return;
        streamed = (d && d.fullTextSoFar) || streamed;
        if (onFirstText) onFirstText(streamed);
      },
    });
  } catch (e) { return { text: "", error: e }; }
  libAiActiveGen = promise;
  const timeoutMs = mode === "question" ? 30000 : 15000;
  let timer = 0;
  const timeout = new Promise((res) => { timer = setTimeout(() => res("__timeout__"), timeoutMs); });
  try {
    const result = await Promise.race([
      Promise.resolve(promise).then((r) => String((r && r.text != null) ? r.text : r)),
      timeout,
    ]);
    clearTimeout(timer);
    if (result === "__timeout__") { libAiStopActive(); return { text: streamed, timedOut: true }; }
    return { text: result };
  } catch (e) {
    clearTimeout(timer);
    return { text: streamed, error: e };
  }
}
function renderLibGrid(onlyPicks) {
  const grid = document.querySelector(".novel-grid");
  if (!grid) return;
  grid.innerHTML = libraryCardsHtml();
  if (onlyPicks) {
    grid.classList.remove("is-filter-anim");
    void grid.offsetWidth;
    grid.classList.add("is-filter-anim");
    setTimeout(() => grid.classList.remove("is-filter-anim"), 750);
  }
}
function libAiSyncInputs(v) {
  const tbSearch = document.querySelector(".tb-search input");
  if (tbSearch && tbSearch.value !== v) tbSearch.value = v;
  const profSearch = $("profSearch");
  if (profSearch && profSearch.value !== v) profSearch.value = v;
  const libSearchEl = $("libSearch");
  if (libSearchEl && libSearchEl.value !== v) libSearchEl.value = v;
}

App.libSearch = (v) => {
  ui.libQuery = v;
  ui.profileQuery = v;
  ui.libAiPicks = []; // typing always returns to instant keyword filtering
  libAiHideAnswer();
  libAiSyncInputs(v);
  renderLibGrid(false); // no-op on the home page; updates the Lists grid when open
  libAiSetStatus("↵ Search library · ? ask AI");
};

App.libAiSearch = async (ev) => {
  if (ev && ev.preventDefault) ev.preventDefault();
  const q = (ui.libQuery || "").trim();
  if (!q) {
    libAiRunId++; libAiStopActive(); libAiResetStage();
    libAiSetStatus("Type a title, genre or question to begin");
    (document.querySelector(".tb-search input") || $("profSearch"))?.focus();
    return false;
  }
  // Search results live in the profile Lists page now; open it before the run.
  if (ui.page !== "profile" || ui.profileTab !== "lists") App.openProfile("lists");
  const els = libAiEls();
  const myRun = ++libAiRunId;
  libAiStopActive();
  ui.libAiPicks = [];
  const mode = libAiIsQuestion(q) ? "question" : "search";
  libAiLastMode = mode;
  libAiHideAnswer();
  if (els.form) { els.form.classList.remove("is-done"); els.form.classList.add("is-thinking"); }
  libAiStartStage(mode);
  libAiSetStatus(mode === "question" ? "Pondering…" : "Searching your library…");

  let panelShown = false;
  const res = await libAiRun(mode, q, myRun, (streamed) => {
    /* Questions: reveal the streaming answer as soon as it starts,
       fading the loader stage away behind it. */
    if (mode !== "question" || panelShown) return;
    const t = libAiDisplayText(streamed);
    if (!t) return;
    panelShown = true;
    libAiShowAnswer(mode, t);
    libAiEndStage("ANSWER READY");
  });
  if (myRun !== libAiRunId) return false; // superseded by typing / a newer submit
  if (els.form) {
    els.form.classList.remove("is-thinking");
    els.form.classList.add("is-done");
    setTimeout(() => els.form?.classList.remove("is-done"), 2600);
  }

  const raw = res ? (res.text || "") : "";
  const text = libAiDisplayText(raw);
  const picks = res ? libAiParsePicks(raw) : [];

  if (mode === "search") {
    if (picks.length) {
      ui.libAiPicks = picks;
      renderLibGrid(true);
      const n = document.querySelectorAll(".novel-grid .novel-card").length;
      libAiSetStatus(`${n} ${n === 1 ? "novel" : "novels"} found by AI`);
      if (text) libAiShowAnswer(mode, text, true);
      libAiEndStage("INSIGHT FOUND");
    } else {
      renderLibGrid(false); // local keyword results are the fallback
      libAiEndStage("NOTHING FOUND — REFINE");
    }
    return false;
  }

  /* Question mode: answer in the panel; grid shows AI picks if any,
     otherwise the full library (a general question shouldn't empty the
     grid). Local keyword results are the no-AI fallback. */
  if (picks.length) {
    ui.libAiPicks = picks;
    renderLibGrid(true);
  } else if (!res || res.error) {
    renderLibGrid(false);
  } else {
    ui.libAiPicks = [];
    ui.libQuery = "";
    libAiSyncInputs("");
    renderLibGrid(false);
  }
  if (text) {
    libAiShowAnswer(mode, text, true);
    libAiSetStatus(res.timedOut ? "AI answer (partial)" : "AI answer ready");
  } else {
    libAiShowAnswer(mode, "AI isn't available right now. Try again in a moment, or search with a few keywords like “fantasy” or “romance”.", true);
    libAiSetStatus("AI unavailable — keyword results shown");
  }
  if (!panelShown) libAiEndStage("ANSWER READY");
  return false;
};

App.libAiClose = () => {
  libAiRunId++; libAiStopActive();
  ui.libAiPicks = [];
  libAiHideAnswer();
  if (libAiLastMode === "question") { ui.libQuery = ""; ui.profileQuery = ""; libAiSyncInputs(""); }
  renderLibGrid(false);
  libAiSetStatus("↵ Search library · ? ask AI");
};
App.libSetFilter = (f) => { if (f !== "all" && f !== "general" && !adultEnabled()) return; ui.libFilter = f; renderAll(); };
/* Explicit opt-in: turns 18+ features on for this device (persisted), then
   continues wherever the user was headed. */
App.enableAdultFeatures = async (then = null) => {
  await S.saveSettings({ adultFeatures: true });
  renderAll();
  if (then === "wizard-erotic" || then === "wizard-dark") { App.openNewNovel(then === "wizard-dark" ? "dark" : "erotic"); return; }
  if (then === "wizard") { App.openNewNovel(); return; }
  toast("18+ features on — 18+ dark/erotic novels and settings are now shown on this device.");
};
App.adultOptInModal = (preselect = "erotic") => {
  openModal({
    title: "18+ features are off", icon: "🔒", wide: false,
    body: `<p>This studio can also write explicit adult (18+) novels. Those features stay hidden on this device until you opt in — nothing changes for general novels.</p>
           <p class="fineprint">Opting in just reveals the 18+ novel type, its settings and any 18+ novels already in your library. You can turn this off anytime by clearing this site's stored data.</p>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Keep them off</button><button class="btn primary" onclick="App.enableAdultFeatures('wizard-erotic')">I'm 18+ — show 18+ features</button>`,
  });
};

/* "Explore Features" (SEO panel): a features popup in place, via the shared
   modal — its header ✕, backdrop click and Esc all close it, plus the
   explicit Close button in the footer below. No navigation/reload. */
App.openFeaturesPopup = () => {
  const feat = (icon, title, text) => `
    <section class="feat-card">
      <span class="feat-icon" aria-hidden="true">${icon}</span>
      <div class="feat-text"><h3>${title}</h3><p>${text}</p></div>
    </section>`;
  openModal({
    title: "Explore Novel Studio features", icon: "✦", wide: true,
    body: `
      <p class="feat-intro">Novel Studio is an AI novel writer that runs in your browser. You direct each
      episode with a short beat; the model writes the full scene — while your cast, world and
      established story facts are carried into every prompt so long novels stay consistent.</p>
      <div class="feat-grid">
        ${feat("✎", "AI-assisted writing, episode by episode",
          "Give a scene a short beat plus director notes (location, mood, pacing, purpose) and the model plans it in movements, then writes each one at full length. Accept suggested beats, continue or regenerate any episode, or auto-write several episodes in a row.")}
        ${feat("🎭", "Writing flavours, genres &amp; progressions",
          "Three independent choices shape every novel: the writing flavour (closed-door/general, or the optional 18+ Explicit and Dark flavours behind an opt-in) decides how content is written, the genre subject — one unified list, any flavour — shelves what it is about, and the progression shapes how the theme moves across the arc. Tone, prose style, point of view and tense follow your picks.")}
        ${feat("☺", "A persistent cast",
          "Cast sheets hold each character's appearance, personality, goals, wounds, current state, memories and relationships — so people stay in character and remember earlier episodes.")}
        ${feat("🖼", "Image creation &amp; Prompt Studio",
          "Generate AI character portraits and scene illustrations, or upload your own pictures to a per-character gallery. The Prompt Studio can write and refine the image prompt for you — custom prompts, negative prompts, image size and a locked seed for reproducible results, with a test paint before you save.")}
        ${feat("◈", "Story memory &amp; continuity checks",
          "Every episode is summarised into chapter recaps and a running synopsis, with established facts and open threads that feed later scenes — and a continuity check can audit a scene against your Bible, cast and memory before you move on.")}
        ${feat("❖", "Planning: outlines, chapter planner &amp; arcs",
          "Plan a chapter beat by beat, follow the whole-novel outline as you write, or brainstorm a multi-chapter arc — each stage with its own turn — and append it as real chapters.")}
        ${feat("🗺", "World Bible &amp; era anchor",
          "Locations, factions, items, rules and glossary entries ground every scene, and a “when the story unfolds” setting (present day, historical, future…) keeps technology and details from drifting out of era.")}
        ${feat("📖", "Book mode &amp; Manuscript view",
          "Read the finished novel as a physical book: a clean cover (title, genre, total chapters), chapter openings, drop caps, two-page spreads on wide screens and single pages on a phone — with a page-flip animation and sound in sync, and your place remembered. The Manuscript view instead renders the whole novel as one continuous document.")}
        ${feat("🎙", "Storyteller voice narration",
          "Listen to a chapter read aloud on this device — one storyteller voice, separate voices by character, or by gender — with the spoken sentence highlighted, and render a scene to a WAV audiobook.")}
        ${feat("⤓", "Editing, history &amp; exports",
          "Revise scenes section by section, continue or regenerate episodes, find &amp; replace across a chapter or the whole novel, restore earlier versions from episode history, and export your novel as Markdown, plain text, HTML — or a full JSON backup, which you can import later to restore your library.")}
        ${feat("🎨", "Themes &amp; reading comfort",
          "Dark and paper themes, adjustable reading text size, collapsible and resizable panels, a focus-mode reader, and a phone-friendly drawer layout — built for long writing and reading sessions anywhere.")}
        ${feat("🔒", "Your library, your storage",
          "Novels live in your browser’s storage — no account needed, and JSON backups can be exported or restored any time.")}
      </div>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Close</button><button class="btn primary" onclick="App.closeModal(); window.scrollTo({ top: 0, behavior: 'smooth' })">Back to the studio ↑</button>`,
  });
};

App.toLibrary = async () => {
  closeBook();
  ui.pub.reading = null;
  const n = ui.novel;
  if (n) { syncDirector(); await S.flushNovel(n); }
  closeModal(); closeDrawers();
  if (galState) App.closeGallery();
  try { TTS.stop(); } catch (e) {}
  ui.novel = null; ui.mode = "library"; ui.page = null; ui.editScene = false;
  await S.saveSettings({ lastNovelId: null });
  renderAll();
  syncPageHash();
};

App.openNovel = async (id) => {
  closeBook();
  ui.pub.reading = null;
  busy(true, "opening…");
  const n = await S.loadNovel(id);
  busy(false);
  if (!n) return toast("Could not open novel");
  if (!isGeneral(n) && !adultEnabled()) return toast("18+ features must be enabled to open this novel.");
  ensureStructure(n);
  ui.novel = n; ui.mode = "studio"; ui.page = null; ui.editScene = false; ui.view = "scene";
  ui.panelSceneId = null;
  loadDirector(S.currentScene(n));
  await S.saveSettings({ lastNovelId: id });
  renderAll();
  syncPageHash();
  logAct("novel_open", "Opened novel", n.title);
  // warm the model + every voice this novel will use while the writer is still reading the page
  warmVoice(n);
  // quietly backfill titles/atmosphere for episodes written before those fields
  // existed (read-only — prose is never regenerated; see runMetaBackfill)
  maybeAutoBackfill(n);
};

function ensureStructure(novel) {
  if (!novel.chapters.length) {
    const ch = S.createChapter(1, { title: "Chapter One" });
    ch.scenes.push(S.createScene({}));
    novel.chapters.push(ch);
    novel.lastChapterId = ch.id;
    novel.lastSceneId = ch.scenes[0].id;
  }
  if (!novel.lastChapterId || !novel.chapters.some(c => c.id === novel.lastChapterId)) novel.lastChapterId = novel.chapters[0].id;
  const ch = S.currentChapter(novel);
  if (!novel.lastSceneId || !ch.scenes.some(s => s.id === novel.lastSceneId)) {
    if (!ch.scenes.length) ch.scenes.push(S.createScene({}));
    novel.lastSceneId = ch.scenes[ch.scenes.length - 1].id;
  }
}

App.selectChapter = (id) => {
  const n = ui.novel;
  syncDirector();
  n.lastChapterId = id;
  ui.closedChapters.delete(id);
  ui.view = "scene";
  const ch = S.findChapter(n, id);
  n.lastSceneId = ch.scenes.length ? ch.scenes[ch.scenes.length - 1].id : null;
  ui.editScene = false;
  loadDirector(S.currentScene(n));
  S.saveNovel(n);
  closeDrawers();
  renderAll();
};
App.selectScene = (chapterId, sceneId) => {
  const n = ui.novel;
  syncDirector();
  n.lastChapterId = chapterId; n.lastSceneId = sceneId; ui.editScene = false;
  ui.closedChapters.delete(chapterId);
  ui.view = "scene";
  loadDirector(S.currentScene(n));
  closeDrawers();
  S.saveNovel(n); renderAll();
};

function closeDrawers() { document.body.classList.remove("show-sidebar", "show-panel"); }

App.addChapter = async () => {
  const n = ui.novel;
  if (n.chapters.length >= n.bible.maxChapters) return toast(`Maximum ${n.bible.maxChapters} chapters reached.`);
  syncDirector();
  const ch = S.createChapter(n.chapters.length + 1, { title: `Chapter ${n.chapters.length + 1}` });
  ch.scenes.push(S.createScene({}));
  n.chapters.push(ch);
  n.lastChapterId = ch.id; n.lastSceneId = ch.scenes[0].id;
  loadDirector(S.currentScene(n));
  await S.saveNovel(n, { immediate: true });
  renderAll();
  // recap the chapter we just left, in the background
  const prev = n.chapters[n.chapters.length - 2];
  if (prev && prev.scenes.some(s => s.text)) queueChapterRecap(prev, n);
};

App.addScene = async () => {
  const n = ui.novel; const ch = S.currentChapter(n); if (!ch) return;
  syncDirector();
  const sc = S.createScene({});
  ch.scenes.push(sc);
  n.lastSceneId = sc.id;
  ui.editScene = false;
  loadDirector(sc);
  await S.saveNovel(n, { immediate: true });
  renderAll();
  const ta = $("dockBeat");
  if (ta) focusNoScroll(ta);
};

App.deleteScene = async () => {
  const n = ui.novel; const ch = S.currentChapter(n); const sc = S.currentScene(n);
  if (!sc) return;
  if (!(await confirmDialog("Delete this episode and its prose? This cannot be undone."))) return;
  ch.scenes = ch.scenes.filter(s => s.id !== sc.id);
  if (!ch.scenes.length) ch.scenes.push(S.createScene({}));
  n.lastSceneId = ch.scenes[ch.scenes.length - 1].id;
  loadDirector(S.currentScene(n));
  await S.saveNovel(n, { immediate: true });
  renderAll();
};

App.setEditDraft = (value) => { ui.editDraft = value; };
App.toggleEditScene = () => {
  const sc = S.currentScene(ui.novel); if (!sc) return;
  if (!ui.editScene) { ui.editDraft = sc.text || ""; ui.editScene = true; }
  else ui.editScene = false;
  renderStage();
};

App.saveSceneEdit = async () => {
  const n = ui.novel;
  const ch = S.currentChapter(n);
  const sc = S.currentScene(n);
  const ta = $("editTextarea");
  let changed = false;
  if (sc && ta && sc.text !== ta.value) {
    rememberVersion(sc, "before manual edit");
    sc.text = ta.value; invalidateScene(sc);
    TTS.resetPlayer();
    await S.flushNovel(n);
    changed = true;
  }
  ui.editScene = false;
  renderAll();
  // A manual edit invalidates the episode's memory note (summary/title/
  // atmosphere) exactly like a fresh generation does — so re-remember it the
  // same way, in the background, instead of stranding it unremembered (no
  // "remembered ✓") until the author hunts down Reprocess. Fire-and-forget,
  // not awaited: Save stays instant, the status bar shows "updating
  // memory…", and queueMemory's text-match guard drops this run if the
  // author re-edits and saves again before it gets to it. An unchanged save
  // queues nothing.
  if (changed) queueMemory(sc, ch, n);
};

/* ---------- find & replace (manual-editing aid) ---------- */

let frState = { find: "", replace: "", scope: "episode", caseSensitive: false, wholeWord: false, confirmAll: false };

function frEscapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function frRegex(find, { caseSensitive = false, wholeWord = false, global = true } = {}) {
  const body = frEscapeRe(find);
  const pat = wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])` : body;
  return new RegExp(pat, (global ? "g" : "") + (caseSensitive ? "" : "i") + "u");
}
function frPreserveCase(match, repl) {
  if (!repl || frState.caseSensitive) return repl;
  if (match.length > 1 && match === match.toUpperCase() && match !== match.toLowerCase()) return repl.toUpperCase();
  const fc = match.charAt(0);
  if (fc && fc === fc.toUpperCase() && fc !== fc.toLowerCase()) return fc.toUpperCase() + repl.slice(1);
  return repl;
}
function frReadForm() {
  const f = $("frFind"), r = $("frReplace"), s = $("frScope");
  if (!f) return;
  frState.find = f.value; frState.replace = r ? r.value : "";
  frState.scope = s ? s.value : "episode";
  frState.caseSensitive = !!($("frCase") && $("frCase").checked);
  frState.wholeWord = !!($("frWord") && $("frWord").checked);
}
// The text a scene is searched in: while its episode is open in the editor, the unsaved draft is what the writer sees.
function frSourceText(novel, sc) {
  if (ui.editScene && S.currentScene(novel) === sc) {
    const ta = $("editTextarea");
    return ta ? ta.value : (ui.editDraft || "");
  }
  return sc.text || "";
}
function frEntries() {
  const novel = ui.novel; if (!novel || !frState.find) return [];
  const curCh = S.currentChapter(novel), curSc = S.currentScene(novel);
  const list = [];
  const add = (ch, sc) => {
    if (!ch || !sc) return;
    const text = frSourceText(novel, sc);
    if (!text) return;
    const all = text.match(frRegex(frState.find, frState));
    if (!all || !all.length) return;
    const first = frRegex(frState.find, { ...frState, global: false }).exec(text);
    list.push({ ch, sc, ep: ch.scenes.indexOf(sc) + 1, count: all.length, index: first ? first.index : 0, match: first ? first[0] : "", text });
  };
  if (frState.scope === "episode") add(curCh, curSc);
  else if (frState.scope === "chapter") (curCh ? curCh.scenes : []).forEach(sc => add(curCh, sc));
  else novel.chapters.forEach(ch => ch.scenes.forEach(sc => add(ch, sc)));
  return list;
}
function frSnippetHtml(text, index, match) {
  const before = text.slice(Math.max(0, index - 45), index).replace(/\s+/g, " ").trim();
  const after = text.slice(index + match.length, index + match.length + 55).replace(/\s+/g, " ").trim();
  const pre = (index > 45 ? "…" : "") + esc(before) + (before ? " " : "");
  const post = (after ? " " : "") + esc(after) + (index + match.length + 55 < text.length ? "…" : "");
  return `${pre}<mark>${esc(match.replace(/\s+/g, " "))}</mark>${post}`;
}
function frResultsHtml(entries) {
  if (!frState.find) return `<p class="fr-empty">Type something to find — matches across the chosen scope appear here.</p>`;
  const total = entries.reduce((a, e) => a + e.count, 0);
  if (!total) return `<p class="fr-empty">No matches for “${esc(frState.find)}” ${frState.scope === "episode" ? "in this episode" : frState.scope === "chapter" ? "in this chapter" : "in the whole novel"}.</p>`;
  const eps = new Set(entries.map(e => e.sc.id)).size;
  const head = `<p class="fr-summary"><strong>${total.toLocaleString()} match${total === 1 ? "" : "es"}</strong> in ${eps} episode${eps === 1 ? "" : "s"}${frState.confirmAll ? ` — <span class="fr-warn">click “Replace all” again to confirm.</span>` : ""}</p>`;
  const rows = entries.slice(0, 40).map(e => `
    <button type="button" class="fr-row" onclick="App.frJump('${e.ch.id}','${e.sc.id}')" title="Jump to this episode and select the first match">
      <span class="fr-row-head"><span>Ch ${e.ch.number} · Ep ${e.ep} — ${esc(sceneDisplayTitle(e.sc))}</span><span class="fr-count">${e.count} match${e.count === 1 ? "" : "es"}</span></span>
      <span class="fr-snip">${frSnippetHtml(e.text, e.index, e.match)}</span>
    </button>`).join("");
  const more = entries.length > 40 ? `<p class="fr-summary">…and ${(entries.length - 40).toLocaleString()} more episodes with matches (counts above include them all).</p>` : "";
  return head + rows + more;
}
function frInvalidateAfterReplace(sc) {
  sc.processed = false;
  delete sc.continuity;
  sc.summary = "";
  const testRe = frRegex(frState.find, { caseSensitive: frState.caseSensitive, wholeWord: frState.wholeWord, global: false });
  const hit = (t) => { testRe.lastIndex = 0; return !!t && testRe.test(t); };
  if ((sc.atmosphere || []).some(hit)) sc.atmosphere = [];
  if (hit(sc.locationAtEnd)) sc.locationAtEnd = "";
}
App.frChanged = () => {
  frReadForm();
  frState.confirmAll = false;
  const box = $("frResults");
  const entries = frEntries();
  if (box) box.innerHTML = frResultsHtml(entries);
  const total = entries.reduce((a, e) => a + e.count, 0);
  const bFirst = $("frReplaceFirstBtn"), bAll = $("frReplaceAllBtn");
  if (bFirst) bFirst.disabled = !total;
  if (bAll) { bAll.disabled = !total; bAll.textContent = "Replace all"; }
};
App.openFindReplace = () => {
  const novel = ui.novel;
  if (!novel || ui.mode !== "studio") return toast("Open a novel first.");
  if (ui.busy) return toast("Wait for the current task to finish first.");
  if (!novel.chapters.some(ch => ch.scenes.some(sc => sc.text))) return toast("No written episodes to search yet.");
  let prefill = "";
  const ta = $("editTextarea");
  if (ui.editScene && ta && ta.selectionStart !== ta.selectionEnd) {
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    if (!sel.includes("\n") && sel.length <= 120) prefill = sel;
  }
  const ch = S.currentChapter(novel), sc = S.currentScene(novel);
  frState = { find: prefill, replace: "", scope: "episode", caseSensitive: false, wholeWord: false, confirmAll: false };
  const scopeLabel = frState.scope === "episode" && sc ? `This episode${ch ? ` (Ep ${ch.scenes.indexOf(sc) + 1})` : ""}` : "This episode";
  openModal({
    title: "Find & replace", icon: "⌕",
    body: `
      <label class="field"><span>Find</span><input id="frFind" type="text" value="${esc(prefill)}" placeholder="e.g. phone" oninput="App.frChanged()"></label>
      <label class="field"><span>Replace with</span><input id="frReplace" type="text" value="" placeholder="Leave empty to delete the matches" oninput="App.frChanged()"></label>
      <label class="field"><span>Where to search</span>
        <select id="frScope" onchange="App.frChanged()">
          <option value="episode" selected>${esc(scopeLabel)}</option>
          <option value="chapter">This chapter${ch ? ` (Chapter ${ch.number})` : ""}</option>
          <option value="novel">Whole novel</option>
        </select>
      </label>
      <div class="fr-checks">
        <label class="check"><input type="checkbox" id="frCase" onchange="App.frChanged()"> Match case</label>
        <label class="check"><input type="checkbox" id="frWord" onchange="App.frChanged()"> Whole word only</label>
      </div>
      <p class="muted small">When “Match case” is off, capitalization is carried over (phone → pad also makes Phone into Pad). The replacement is plain text — $ signs are not special. Click a result to jump to that episode with the match selected. Shortcut: Ctrl/⌘ + Alt + F.</p>
      <div id="frResults" class="fr-results" aria-live="polite"></div>
      <p class="fineprint">Replacing keeps a History version of every episode it changes, clears that episode's memory note (rebuild it with Reprocess or Memory rebuild) and leaves titles alone. While you are editing an episode, changes to it stay in your draft until you press Save; other episodes in chapter/novel scope are saved straight away.</p>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Close</button>
             <button class="btn ghost" id="frReplaceFirstBtn" onclick="App.frReplaceFirst()">Replace first</button>
             <button class="btn primary" id="frReplaceAllBtn" onclick="App.frReplaceAll()">Replace all</button>`,
    onMount: (r) => {
      const f = r.querySelector("#frFind"), rep = r.querySelector("#frReplace");
      f.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); App.frReplaceFirst(); } });
      rep.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); App.frReplaceAll(); } });
      focusNoScroll(f); if (prefill) f.select();
      App.frChanged();
    },
  });
};
async function frApply(firstOnly) {
  const novel = ui.novel; if (!novel) return;
  frReadForm();
  const { find, replace } = frState;
  if (!find) return toast("Type something to find first.");
  if (find === replace) return toast("Find and replace are the same — nothing to do.");
  const entries = frEntries();
  const total = entries.reduce((a, e) => a + e.count, 0);
  if (!total) return toast(`No matches for “${find}”.`);
  if (!firstOnly && !frState.confirmAll) {
    frState.confirmAll = true;
    const box = $("frResults"); if (box) box.innerHTML = frResultsHtml(entries);
    const bAll = $("frReplaceAllBtn");
    if (bAll) bAll.textContent = `Click again to replace ${total.toLocaleString()} matches`;
    return;
  }
  const note = `before find & replace: "${find.slice(0, 40)}" → "${replace.slice(0, 40)}"`;
  let replaced = 0, savedEpisodes = 0, draftTouched = false;
  for (const e of entries) {
    const sc = e.sc;
    const isDraft = ui.editScene && S.currentScene(novel) === sc;
    const srcText = frSourceText(novel, sc);
    const re = frRegex(find, { caseSensitive: frState.caseSensitive, wholeWord: frState.wholeWord, global: !firstOnly });
    let nHere = 0;
    const newText = srcText.replace(re, (m) => { nHere++; return frPreserveCase(m, replace); });
    if (newText === srcText) continue;
    replaced += nHere;
    if (isDraft) {
      ui.editDraft = newText;
      const ta = $("editTextarea"); if (ta) ta.value = newText;
      draftTouched = true;
    } else {
      rememberVersion(sc, note);
      sc.text = newText;
      frInvalidateAfterReplace(sc);
      savedEpisodes++;
    }
    if (firstOnly) break;
  }
  frState.confirmAll = false;
  if (savedEpisodes) { TTS.resetPlayer(); await S.flushNovel(novel); }
  renderAll();
  App.frChanged();
  if (!replaced) return toast("Nothing changed (replacement equals the found text).");
  const where = draftTouched && savedEpisodes ? " (this episode's change is in your draft — press Save there)"
    : draftTouched ? " in your draft — press Save to keep it" : "";
  toast(firstOnly
    ? `Replaced 1 match${where}.`
    : `Replaced ${replaced.toLocaleString()} match${replaced === 1 ? "" : "es"} in ${savedEpisodes} saved episode${savedEpisodes === 1 ? "" : "s"}${where}.`);
}
App.frReplaceFirst = async () => frApply(true);
App.frReplaceAll = async () => frApply(false);
App.frJump = (chapterId, sceneId) => {
  const novel = ui.novel; if (!novel) return;
  frReadForm();
  const ch = S.findChapter(novel, chapterId); const sc = S.findScene(ch, sceneId);
  if (!ch || !sc) return;
  closeModal();
  App.selectScene(chapterId, sceneId);
  if (!sc.text) return;
  App.toggleEditScene();
  const ta = $("editTextarea"); if (!ta) return;
  const m = frState.find ? frRegex(frState.find, { caseSensitive: frState.caseSensitive, wholeWord: frState.wholeWord, global: false }).exec(ta.value) : null;
  if (!m) return;
  focusNoScroll(ta);
  ta.setSelectionRange(m.index, m.index + m[0].length);
  const line = ta.value.slice(0, m.index).split("\n").length - 1;
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 28;
  ta.scrollTop = Math.max(0, line * lh - ta.clientHeight / 2);
};

/* ---------- scene title (editable; AI-generated until the author sets one) ---------- */

App.renameScene = (chapterId, sceneId) => {
  const n = ui.novel; if (!n) return;
  const ch = S.findChapter(n, chapterId); const sc = S.findScene(ch, sceneId);
  if (!sc) return;
  openModal({
    title: "Rename episode", icon: "✎",
    body: `<label class="field"><span>Episode title</span><input id="sceneTitleEditInput" type="text" maxlength="80" value="${esc(sc.title || "")}" placeholder="${esc(sceneDisplayTitle(sc))}"></label><p class="muted small">Leave blank to remove your title and let the AI title (or beat snippet) take over again. A title you set here is never overwritten by the AI.</p>${S.isOpeningScene(ch, sc) ? `<p class="muted small">This is the chapter's opening episode — the “Opening Episode” tag shown beside its title is separate and is not part of the title.</p>` : ""}`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" onclick="App.saveSceneTitle('${ch.id}','${sc.id}')">Save title</button>`,
    onMount: (r) => { const i = r.querySelector("#sceneTitleEditInput"); if (i) { focusNoScroll(i); i.select(); } },
  });
};

App.saveSceneTitle = async (chapterId, sceneId) => {
  const n = ui.novel; if (!n) return;
  const ch = S.findChapter(n, chapterId); const sc = S.findScene(ch, sceneId);
  if (!sc) return;
  setSceneTitle(sc, ($("sceneTitleEditInput") || {}).value || "");
  const cleared = !sc.title && !sc.titleEdited && !!String(sc.text || "").trim();
  await S.saveNovel(n, { immediate: true });
  App.closeModal(); renderAll();
  // Cleared on a written scene: hand straight back to the AI now (fire-and-
  // forget — awaiting it here would deadlock on this handler's own
  // exclusive-action lock; see refillClearedSceneTitleNow).
  if (cleared) void refillClearedSceneTitle(sc);
  else toast("Episode title saved");
};

App.saveCurrentSceneTitle = async (value) => {
  const sc = S.currentScene(ui.novel); if (!sc) return;
  setSceneTitle(sc, value);
  const cleared = !sc.title && !sc.titleEdited && !!String(sc.text || "").trim();
  await S.saveNovel(ui.novel, { immediate: true });
  renderSidebar(); renderStage();
  if (cleared) void refillClearedSceneTitle(sc);
};

App.setTab = (t) => {
  if (ui.tab === "director" && t !== "director") syncPanelFields();
  ui.tab = t; S.saveSettings({ rightTab: t }); renderPanel();
};
App.toggleDrawer = (which) => {
  const open = document.body.classList.contains("show-" + which);
  closeDrawers();
  if (!open) document.body.classList.add("show-" + which);
};
App.toggleRail = (which) => {
  if (isNarrowLayout()) { App.toggleDrawer(which); return; }
  ui.rail[which] = !ui.rail[which];
  applyRails();
  S.saveSettings(which === "sidebar" ? { railSidebar: ui.rail.sidebar } : { railPanel: ui.rail.panel });
  renderTopbar();
};
App.toggleSection = (key) => {
  const i = ui.closed.indexOf(key);
  if (i === -1) ui.closed.push(key); else ui.closed.splice(i, 1);
  S.saveSettings({ closedSections: ui.closed });
  renderPanel();
};
App.toggleChapter = (chapterId) => {
  if (ui.closedChapters.has(chapterId)) ui.closedChapters.delete(chapterId);
  else ui.closedChapters.add(chapterId);
  renderSidebar();
  if (ui.view === "outline" || ui.view === "manuscript") renderStage();
};
App.clearBeat = () => {
  ui.director.beat = "";
  persistDirector(true);
  const ta = $("dockBeat");
  if (ta) { ta.value = ""; grow(ta); updateDockCount(""); focusNoScroll(ta); }
  renderStage();
  renderSidebar();
};
App.openMore = (e) => {
  e && e.stopPropagation();
  const anchor = e && e.currentTarget ? e.currentTarget : document.querySelector(".tb-narrow");
  if (!anchor) return;
  openList({
    anchor,
    align: "end",
    items: [
      { value: "bible", label: "Novel bible", hint: "Title, genre, heat, limits", icon: "❖" },
      { value: "cast", label: "Cast", hint: "Characters in this novel", icon: "☺" },
      { value: "outline", label: "Outline", hint: "Every chapter and episode at a glance", icon: "☰" },
      { value: "manuscript", label: "Manuscript view", hint: "Read the prose continuously", icon: "❧" },
      { value: "book", label: "Book mode", hint: "Read the novel as a book, page by page", icon: "📖" },
      ...(ui.novel ? [{ value: "findreplace", label: "Find & replace", hint: "Search and swap text across episodes", icon: "⌕" }] : []),
      ...(SHOW_PUBLIC_LIBRARY && ui.novel ? [{ value: "publish", label: "Publish to public library", hint: "Post this novel for readers", icon: "📚" }] : []),
      { value: "world", label: "World bible", hint: "Locations, factions, items, rules, glossary", icon: "🗺" },
      { value: "voice", label: "The storyteller's voice", hint: "Voices, direction, audiobook", icon: "🎙" },
      { value: "export", label: "Export", hint: "Markdown, text, web page, backup", icon: "⤓" },
      { value: "theme", label: ui.theme === "dark" ? "Switch to paper theme" : "Switch to dark theme", icon: "◐" },
      { value: "focus", label: ui.focusMode ? "Exit focus mode" : "Focus mode — hide panels", icon: "⛶" },
      { value: "font-", label: "Smaller text", icon: "A−" },
      { value: "font+", label: "Larger text", icon: "A+" },
      { value: "library", label: "Back to library", icon: "‹" },
    ],
    onPick: (v) => {
      closeAll();
      if (v === "bible") App.openBible();
      else if (v === "cast") App.setTab("cast");
      else if (v === "outline") App.setView("outline");
      else if (v === "manuscript") App.setView("manuscript");
      else if (v === "book") App.openBook();
      else if (v === "findreplace") App.openFindReplace();
      else if (v === "publish") App.openPublishDialog();
      else if (v === "world") App.setTab("world");
      else if (v === "voice") App.openVoice();
      else if (v === "export") App.openExport();
      else if (v === "theme") App.toggleTheme();
      else if (v === "focus") App.toggleFocus();
      else if (v === "font-") App.setFontSize(-1);
      else if (v === "font+") App.setFontSize(1);
      else if (v === "library") App.toLibrary();
    },
  });
};
App.toggleTheme = () => { ui.theme = ui.theme === "dark" ? "paper" : "dark"; applyTheme(); S.saveSettings({ theme: ui.theme }); };
App.toggleFocus = () => {
  ui.focusMode = !ui.focusMode;
  applyRails();
  S.saveSettings({ readerFocus: ui.focusMode });
  renderTopbar();
  renderStage();
  toast(ui.focusMode ? "Focus mode on — press ⛶ again to bring the panels back." : "Focus mode off.");
};
App.toggleDock = () => {
  const app = $("app");
  const collapsed = app.classList.toggle("dock-collapsed");
  if (!collapsed) { renderDock(); const ta = $("dockBeat"); if (ta) grow(ta); }
};
App.setFontSize = (d) => { ui.fontSize = Math.max(14, Math.min(26, ui.fontSize + d)); applyTheme(); S.saveSettings({ fontSize: ui.fontSize }); };

App.togglePresent = (id) => {
  syncDirector();
  const i = ui.director.presentIds.indexOf(id);
  if (i === -1) ui.director.presentIds.push(id); else ui.director.presentIds.splice(i, 1);
  const sc = S.currentScene(ui.novel);
  if (sc) { sc.presentIds = [...ui.director.presentIds]; S.saveNovel(ui.novel); }
  renderPanel();
};

App.toggleThread = (i) => {
  const n = ui.novel; const t = n.ledger.threads[i]; if (!t) return;
  t.status = t.status === "resolved" ? "open" : "resolved";
  S.saveNovel(n); renderPanel();
};

/* ---------- generation ---------- */

// Follow-the-text scrolling. While the model writes, the reader keeps the growing text in view —
// but only while the writer is still at the bottom. Scroll up to re-read something and it lets go
// (no more being yanked back down mid-sentence); scroll back down and it picks the thread up again.
const FOLLOW_SLACK = 120;   // px from the bottom that still counts as "watching the text arrive"

function stageScrollEl() { return document.querySelector(".stage-scroll"); }

function stageAtBottom(sc) {
  if (!sc) return false;
  return sc.scrollHeight - sc.scrollTop - sc.clientHeight <= FOLLOW_SLACK;
}

// renderStage() rebuilds the whole scroll box, which drops its scroll position — so a full
// re-render (e.g. at the end of a write) is bracketed by a snapshot and a restore.
function stageSnap() {
  const sc = stageScrollEl();
  return sc ? { top: sc.scrollTop, bottom: stageAtBottom(sc) } : null;
}

function restoreStageScroll(snap) {
  if (!snap) return;
  const sc = stageScrollEl();
  if (!sc) return;
  sc.scrollTop = snap.bottom ? sc.scrollHeight : snap.top;
}

function directorSnapshot() {
  syncDirector();
  const d = { ...ui.director };
  d.presentIds = [...ui.director.presentIds];
  return d;
}

function rememberVersion(scene, note) {
  if (!scene.text) return;
  (scene.versions ||= []).push({ text: scene.text, title: scene.title || "", titleEdited: !!scene.titleEdited, atmosphere: [...(scene.atmosphere || [])], at: Date.now(), note });
  scene.versions = scene.versions.slice(-12);
}
function invalidateScene(scene) {
  scene.processed = false;
  delete scene.continuity;
  scene.summary = "";
  scene.locationAtEnd = "";
  scene.atmosphere = [];
  // An AI-written illustration prompt was derived from this text, so it expires with it and the
  // next Illustrate reads the new episode. A prompt the writer wrote survives on purpose.
  if (scene.illustrationPrompt && scene.illustrationPrompt.by === "ai") scene.illustrationPrompt = null;
  if (!scene.titleEdited) scene.title = "";
}
App.writeScene = async () => {
  const n = ui.novel; const ch = S.currentChapter(n); if (!ch) return false;
  const d = directorSnapshot();
  const beat = d.beat.trim();
  if (!beat) { toast("Write a beat first — or tap ✨ Surprise me."); return false; }
  let sc = S.currentScene(n);
  if (!sc || sc.text) {
    if (sc) sc.draftBeat = "";
    sc = S.createScene({ beat, presentIds: [...d.presentIds], director: Object.fromEntries(DIRECTOR_FIELDS.map(k => [k, d[k]])) });
    ch.scenes.push(sc);
    n.lastSceneId = sc.id;
    loadDirector(sc);
    await S.flushNovel(n);
  }
  return generateInto(sc, ch, beat, d, "write");
};

async function generateInto(scene, chapter, beat, director, mode) {
  const n = ui.novel;
  TTS.resetPlayer();
  ui.editScene = false;
  const verb = mode === "continue" ? "continuing" : "writing";
  busy(true, verb + " the episode…");
  renderAll();
  const textEl = $("sceneText");
  const onChunk = (chunk, full) => {
    if (!textEl) return;
    if (textEl.dataset.mode !== "stream") { textEl.dataset.mode = "stream"; textEl.classList.add("streaming"); }
    const scroller = stageScrollEl();
    // decide BEFORE the new text lands: appending it moves the bottom, so measuring afterwards
    // would read a scroll-up the writer never did
    const follow = stageAtBottom(scroller);
    textEl.innerHTML = renderProse(full, { streaming: true });
    if (follow) scroller.scrollTop = scroller.scrollHeight;
  };
  const onProgress = ({ call, words, min }) => {
    busy(true, `${verb} the episode… ${words.toLocaleString()} words${min ? ` / ${min.toLocaleString()} target` : ""}${call > 1 ? ` · pass ${call}` : ""}`);
  };
  const onNotice = (msg) => toast(msg);
  let ok = false;
  try {
    const args = { novel: n, chapter, scene, beat, director, onChunk, onProgress, onNotice };
    if (mode === "continue") await G.continueScene(args);
    else if (mode === "regenerate") {
      const draft = { ...scene };
      await G.writeScene({ ...args, scene: draft });
      rememberVersion(scene, "before regenerate");
      Object.assign(scene, draft, { versions: scene.versions });
    } else await G.writeScene(args);
    invalidateScene(scene);
    // Keep the beat that was just used in the dock instead of clearing it: writers
    // tweak it and Regenerate, or hit Continue to extend with the same direction.
    // It now lives in draftBeat (the scene has text), so it also survives switching
    // away and back; Clear empties it for a genuinely new next beat.
    scene.draftBeat = beat;
    ui.director.beat = beat;
    await S.flushNovel(n);
    ok = true;
  } catch (e) {
    console.error(e);
    toast("Generation failed: " + (e && e.message ? e.message : e));
  } finally {
    busy(false);
  }
  ui.editScene = false;
  const snap = stageSnap();
  renderAll();
  restoreStageScroll(snap);
  if (ok) {
    logAct("episode_written", "Wrote an episode", n.title);
    queueMemory(scene, chapter, n);
  }
  return ok;
}

App.continueScene = async () => {
  const n = ui.novel; const ch = S.currentChapter(n); const sc = S.currentScene(n);
  if (!sc || !sc.text) return;
  const prevBeat = sc.beat || "";
  const d = directorSnapshot();
  await generateInto(sc, ch, d.beat.trim() || prevBeat, d, "continue");
};

App.regenerate = async () => {
  const n = ui.novel; const ch = S.currentChapter(n); const sc = S.currentScene(n);
  if (!sc) return;
  const prevBeat = sc.beat || "";
  if (sc.text && !(await confirmDialog("Regenerate this episode? The current text is kept in history.", { danger: false, yes: "Regenerate" }))) return;
  const d = directorSnapshot();
  const beat = d.beat.trim() || prevBeat;
  if (!beat) { toast("Give it a beat first."); return; }
  return generateInto(sc, ch, beat, d, "regenerate");
};

App.openRevise = () => {
  const sc = S.currentScene(ui.novel); if (!sc || !sc.text) return;
  openModal({
    title: "Revise this episode", icon: "✎",
    body: `<p class="muted">Tell the author what to change. The rewrite replaces the episode; the old version is kept in history.</p>
           <textarea id="reviseInstruction" rows="4" class="modal-textarea" placeholder="e.g. Slower build-up. More dirty talk from her. Swap the position halfway through. Make him more dominant and her more defiant."></textarea>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" onclick="App.doRevise()">Rewrite</button>`,
    onMount: (r) => focusNoScroll(r.querySelector("#reviseInstruction")),
  });
};

App.doRevise = async () => {
  const sc = S.currentScene(ui.novel); const ch = S.currentChapter(ui.novel);
  const instruction = ($("reviseInstruction") || {}).value || "";
  if (!instruction.trim()) return toast("Describe the revision first.");
  App.closeModal();
  const n = ui.novel;
  TTS.resetPlayer();
  ui.editScene = false;
  let ok = false;
  busy(true, "rewriting the episode…");
  renderAll();
  const textEl = $("sceneText");
  const onChunk = (chunk, full) => {
    if (!textEl) return;
    if (textEl.dataset.mode !== "stream") { textEl.dataset.mode = "stream"; textEl.classList.add("streaming"); }
    const scroller = stageScrollEl();
    const follow = stageAtBottom(scroller);
    textEl.innerHTML = renderProse(full, { streaming: true });
    if (follow) scroller.scrollTop = scroller.scrollHeight;
  };
  try {
    await G.reviseScene({ novel: n, chapter: ch, scene: sc, instruction, onChunk,
      onProgress: ({ call, words }) => busy(true, `rewriting the episode… ${words.toLocaleString()} words${call > 1 ? ` · pass ${call}` : ""}`) });
    invalidateScene(sc);
    await S.flushNovel(n);
    ok = true;
  } catch (e) { toast("Revision failed: " + e.message); }
  busy(false);
  const snap = stageSnap();
  renderAll();
  restoreStageScroll(snap);
  if (ok) queueMemory(sc, ch, n);
  if (ok) logAct("episode_revised", "Revised an episode", n.title);
};

App.openVersions = () => {
  const sc = S.currentScene(ui.novel); if (!sc) return;
  const items = (sc.versions || []).map((v, i) => `
    <div class="version">
      <div class="version-head"><span>${new Date(v.at).toLocaleString()}</span><span class="muted">${esc(v.note || "")}</span>
        <button class="btn ghost small" onclick="App.restoreVersion(${i})">Restore</button></div>
      <div class="version-text">${esc(stripProse(v.text || "").slice(0, 400))}${(v.text || "").length > 400 ? "…" : ""}</div>
    </div>`).join("");
  const foot = `${items ? `<button class="btn ghost small danger-text" onclick="App.clearVersions()">Clear history</button>` : ""}<button class="btn ghost" onclick="App.closeModal()">Close</button>`;
  openModal({ title: "Episode history", icon: "⟲", wide: true, body: items || `<p class="muted">No earlier versions.</p>`, footer: foot });
};

App.clearVersions = async () => {
  const sc = S.currentScene(ui.novel); if (!sc || !(sc.versions || []).length) return;
  if (!(await confirmDialog(`Clear ${sc.versions.length} saved version${sc.versions.length === 1 ? "" : "s"} of this episode? The current text is kept. This cannot be undone.`, { danger: true, yes: "Clear history" }))) return;
  sc.versions = [];
  await S.saveNovel(ui.novel, { immediate: true });
  App.closeModal(); renderAll();
};

App.restoreVersion = async (i) => {
  const sc = S.currentScene(ui.novel); const v = sc.versions[i]; if (!v) return;
  rememberVersion(sc, "before restore");
  sc.text = v.text; invalidateScene(sc);
  TTS.resetPlayer();
  // Restore the version's title/atmosphere when it carried them (newer versions);
  // older text-only versions clear atmosphere and any AI title. A hand-set
  // current title always survives a restore.
  sc.atmosphere = Array.isArray(v.atmosphere) ? [...v.atmosphere] : [];
  if (!sc.titleEdited) sc.title = v.title || "";
  await S.saveNovel(ui.novel, { immediate: true });
  App.closeModal(); renderAll();
  // Same stranding as a manual edit (invalidateScene cleared the memory
  // note): re-remember the restored text in the background, like Save does.
  queueMemory(sc, S.currentChapter(ui.novel), ui.novel);
};

/* ---------- suggestions & auto ---------- */

App.suggestBeats = async () => {
  const n = ui.novel; const ch = S.currentChapter(n); if (!ch) return;
  ui.suggestionsLoading = true; renderStatus(); renderPanel();
  try {
    const suggestions = await G.suggestBeats({ novel: n, chapter: ch, count: 3 });
    if (ui.novel !== n || S.currentChapter(n) !== ch) return;
    ui.suggestions = suggestions;
    if (!ui.suggestions.length) toast("No suggestions came back — try again.");
  } catch (e) { toast("Could not get suggestions: " + e.message); }
  finally { ui.suggestionsLoading = false; renderStatus(); renderPanel(); }
};

App.useSuggestion = (i) => {
  const s = ui.suggestions[i]; if (!s) return;
  syncDirector();
  ui.director.beat = s.beat;
  persistDirector(true);
  renderDock();
  focusNoScroll($("dockBeat"));
};

App.suggestAndFill = async () => {
  const n = ui.novel; const ch = S.currentChapter(n); if (!ch) return;
  const sc = S.currentScene(n);
  const draft = $("dockBeat")?.value;
  toast("Thinking of a beat…");
  try {
    const s = await G.suggestBeats({ novel: n, chapter: ch, count: 1 });
    if (s[0] && ui.novel === n && S.currentScene(n) === sc && $("dockBeat")?.value === draft) {
      syncDirector(); ui.director.beat = s[0].beat; persistDirector(true); renderDock(); focusNoScroll($("dockBeat"));
    }
  } catch (e) { toast("Could not get a beat: " + e.message); }
};

App.startAuto = async () => {
  const n = ui.novel;
  const count = Math.max(1, Math.min(20, parseInt($("autoCount")?.value, 10) || 3));
  const run = ui.auto = { running: true, done: 0, total: count };
  renderStatus(); renderPanel();
  try {
    for (let i = 0; i < count && run.running; i++) {
      const ch = S.currentChapter(n);
      syncDirector();
      if (i > 0 || !ui.director.beat.trim()) {
        const [suggestion] = await G.suggestBeats({ novel: n, chapter: ch, count: 1 });
        if (!run.running) break;
        if (!suggestion) throw new Error("No new beat came back.");
        ui.director.beat = suggestion.beat;
      }
      renderDock();
      if (!(await writeAutoScene())) throw new Error("The next episode could not be written.");
      run.done++;
      renderStatus();
      await waitForMemory();
    }
    toast(run.done === count ? "Auto-write finished." : "Auto-write stopped.");
  } catch (e) { toast("Auto-write stopped: " + e.message); }
  finally { ui.auto = null; renderAll(); }
};
App.stopAuto = () => { if (ui.auto) ui.auto.running = false; renderStatus(); };

/* ---------- memory ---------- */

function queueMemory(scene, chapter, novel = ui.novel) {
  const valid = () => ui.novel === novel && novel.chapters.includes(chapter) && chapter.scenes.includes(scene);
  const text = scene.text;
  memoryQueue = memoryQueue.then(async () => {
    if (!valid() || scene.processed || !scene.text || scene.text !== text) return;
    ui.memoryStatus = "updating memory…"; renderStatus();
    try {
      const result = await G.extractSceneMemory({ novel, chapter, scene, isCurrent: valid });
      if (!result) return;
      await S.flushNovel(novel);
      if (valid()) { renderSidebar(); if (ui.tab === "memory") renderPanel(); }
    } catch (e) { console.warn("memory extraction failed", e); }
    finally { ui.memoryStatus = ""; renderStatus(); }
  });
  return memoryQueue;
}
function waitForMemory() { return memoryQueue; }

/* ---------- title & atmosphere backfill (read-only; never regenerates prose) ---------- */

let metaRefillQueue = Promise.resolve();

// Clearing a scene title resets ownership to the AI (titleEdited=false), but
// nothing re-ran the AI — the beat snippet showed until a reload (the
// once-per-session auto-backfill on open) or the sidebar button. This closes
// that gap for the one scene just cleared: queued behind any refill already
// in flight, then runMetaBackfill targeted at this scene only. Callers fire-
// and-forget it: saveSceneTitle runs under the exclusive-action lock, which
// the wait below requires to clear first (awaiting it there would deadlock).
function refillClearedSceneTitle(scene) {
  const novel = ui.novel;
  if (!novel || !scene) return metaRefillQueue;
  metaRefillQueue = metaRefillQueue.then(() => refillClearedSceneTitleNow(scene, novel))
    .catch(e => console.warn("scene title refill failed", e));
  return metaRefillQueue;
}

async function refillClearedSceneTitleNow(scene, novel) {
  // Wait until nothing owns the stage/AI (a generation sets ui.busy, the
  // rename save is an exclusive action, runMetaBackfill no-ops while any of
  // these is set) — starting now would silently do nothing and strand the
  // scene on its beat snippet. Bail whenever the scene stops needing a
  // title meanwhile: re-titled by hand, titled by extraction, or unwritten
  // (its title comes from extraction when it is first written).
  for (;;) {
    if (ui.novel !== novel) return;
    if (scene.titleEdited || String(scene.title || "").trim()) return;
    if (!String(scene.text || "").trim() || !S.sceneNeedsMeta(scene)) return;
    if (!ui.metaFill && !ui.busy && !action) break;
    await new Promise(r => setTimeout(r, 250));
  }
  const filled = await runMetaBackfill(novel, { scenes: [scene] });
  if (ui.novel !== novel || scene.titleEdited) return;
  if (String(scene.title || "").trim()) {
    if (filled) toast(`AI title: "${scene.title}"`);
    return;
  }
  if (S.sceneNeedsMeta(scene)) toast("No AI title came back — showing the beat snippet for now. Retry with ✨ Titles & atmosphere in the sidebar.");
}

// Sequentially fills missing titles/atmosphere from the finished prose. Only
// the sidebar + status bar repaint during the run, so it cannot disturb typing
// in the beat box, the reader, or playback. Stops cleanly if the author starts
// a generation, switches novel, or presses Stop; the sidebar button resumes.
async function runMetaBackfill(novel, { auto = false, scenes = null } = {}) {
  if (!novel || ui.novel !== novel || ui.metaFill || ui.busy || action) return 0;
  // Targeted runs (a just-cleared title) touch only the named scene, even
  // when other scenes in the novel are also missing titles/atmosphere.
  const targets = scenes ? scenes.filter(sc => S.sceneNeedsMeta(sc)) : S.scenesNeedingMeta(novel);
  if (!targets.length) return 0;
  if (auto && targets.length > 12) return 0; // big novels: leave it to the manual button
  ui.metaFill = { running: true, done: 0, total: targets.length };
  renderStatus(); renderSidebar();
  let filled = 0;
  try {
    for (const sc of targets) {
      if (!ui.metaFill || !ui.metaFill.running) break;
      if (ui.novel !== novel || ui.busy || action) break;
      try { if (await G.backfillSceneMeta(sc)) filled++; }
      catch (e) { console.warn("title/atmosphere backfill failed", e); }
      if (ui.novel === novel) await S.saveNovel(novel);
      ui.metaFill.done++;
      renderStatus(); renderSidebar();
      await new Promise(r => setTimeout(r, 250));
    }
  } finally {
    ui.metaFill = null;
    renderStatus(); renderSidebar();
    // repaint the stage once so the header title field + atmosphere row catch
    // up with what backfill just filled (skipped while a generation owns it,
    // or while the author is mid-type in the header title field — repainting
    // would drop their uncommitted text; committing it on blur re-renders
    // with their title anyway)
    const titleInput = $("sceneTitleInput");
    const typingTitle = titleInput && document.activeElement === titleInput
      && titleInput.value !== String((S.currentScene(novel) || {}).title || "");
    if (filled && ui.novel === novel && !ui.busy && !ui.editScene && !action && !typingTitle) renderStage();
  }
  return filled;
}

function maybeAutoBackfill(novel) {
  if (!novel || ui._metaAutoTried.has(novel.id)) return;
  ui._metaAutoTried.add(novel.id);
  setTimeout(() => {
    runMetaBackfill(novel, { auto: true })
      .then(f => { if (f && ui.novel === novel) toast(`Filled ${f} episode title${f === 1 ? "" : "s"} & atmosphere`); })
      .catch(() => {});
  }, 900);
}

App.backfillMeta = async () => {
  const n = ui.novel; if (!n || ui.metaFill) return;
  if (ui.busy || action) return toast("Wait for the current generation to finish first.");
  const filled = await runMetaBackfill(n);
  if (ui.novel !== n) return;
  renderAll();
  const missing = S.scenesNeedingMeta(n).length;
  toast(filled
    ? `Filled ${filled} episode${filled === 1 ? "" : "s"} — titles & atmosphere (prose untouched)${missing ? ` · ${missing} still missing` : ""}`
    : (missing ? "No titles/atmosphere came back — try again." : "All episodes already have titles & atmosphere."));
};

App.stopMetaFill = () => { if (ui.metaFill) ui.metaFill.running = false; renderStatus(); };

function queueChapterRecap(chapter, novel) {
  memoryQueue = memoryQueue.then(async () => {
    if (ui.novel !== novel) return;
    try {
      ui.memoryStatus = "recapping chapter…"; renderStatus();
      const copy = { ...chapter };
      await G.generateChapterRecap({ novel, chapter: copy });
      if (ui.novel !== novel) return;
      chapter.recap = copy.recap;
      await S.flushNovel(novel);
      if (ui.novel === novel && ui.tab === "memory") renderPanel();
    } catch (e) { console.warn(e); }
    finally { ui.memoryStatus = ""; renderStatus(); }
  });
  return memoryQueue;
}

App.rebuildChapterRecap = async () => {
  const ch = S.currentChapter(ui.novel); if (!ch) return;
  busy(true, "recapping chapter…");
  try { await G.generateChapterRecap({ novel: ui.novel, chapter: ch }); await S.saveNovel(ui.novel, { immediate: true }); renderPanel(); }
  catch (e) { toast("Failed: " + e.message); }
  busy(false);
};

App.rebuildSynopsis = async () => {
  busy(true, "building synopsis…");
  try { await G.generateNovelSynopsis({ novel: ui.novel }); await S.saveNovel(ui.novel, { immediate: true }); renderPanel(); }
  catch (e) { toast("Failed: " + e.message); }
  busy(false);
};

App.reprocessScene = async () => {
  const ch = S.currentChapter(ui.novel); const sc = S.currentScene(ui.novel);
  if (!sc || !sc.text) return toast("No episode to process.");
  sc.processed = false;
  busy(true, "re-reading the episode…");
  await queueMemory(sc, ch);
  busy(false); renderPanel(); renderStage();
};

App.checkContinuity = async () => {
  const n = ui.novel; if (!n) return;
  const ch = S.currentChapter(n); const sc = S.currentScene(n);
  if (!sc || !sc.text) return toast("Write the episode first — there is nothing to check yet.");
  if (ui.busy) return toast("Wait for the current generation to finish first.");
  busy(true, "checking continuity…");
  let report = null;
  try { report = await G.checkContinuity({ novel: n, chapter: ch, scene: sc }); }
  catch (e) { console.warn(e); }
  busy(false);
  if (!report) return toast("The continuity check came back empty — try again.");
  sc.continuity = { at: Date.now(), verdict: report.verdict, count: report.issues.length };
  await S.saveNovel(n, { immediate: true });
  const sevBadge = s => `<span class="sev sev-${esc(s)}">${esc(s)}</span>`;
  const issues = report.issues.length
    ? report.issues.map(i => `
      <div class="cont-issue">
        <div class="cont-issue-head">${sevBadge(i.severity)}</div>
        <p><strong>Problem:</strong> ${esc(i.what)}</p>
        ${i.canon ? `<p class="muted"><strong>Canon says:</strong> ${esc(i.canon)}</p>` : ""}
        ${i.fix ? `<p class="muted"><strong>Smallest fix:</strong> ${esc(i.fix)}</p>` : ""}
      </div>`).join("")
    : `<p class="cont-ok">✓ No contradictions found against the bible, cast states and story memory.</p>`;
  openModal({
    title: "✓ Continuity check",
    icon: "◈",
    body: `
      <p class="confirm-msg">${esc(report.verdict)}${report.issues.length ? ` — ${report.issues.length} issue${report.issues.length === 1 ? "" : "s"}` : ""}</p>
      ${issues}
      ${report.notes ? `<p class="fineprint">${esc(report.notes)}</p>` : ""}
      <p class="fineprint">This is a report only — nothing was rewritten. Use Revise with an instruction like “fix the continuity issues” to apply fixes.</p>`,
    footer: `<button class="btn primary" onclick="App.closeModal()">Done</button>`,
  });
  renderStage();
};

App.illustrateScene = async () => {
  const n = ui.novel;
  const scene = S.currentScene(n);
  if (!scene?.text) return toast("Write the episode first.");
  if (scene.illustration && !(await confirmDialog("Replace the saved illustration?", { danger: false, yes: "Repaint" }))) return;
  busy(true, "reading the episode for the illustration…");
  try {
    // The prompt: a saved one (AI-written or typed by the writer in ✎ Prompt) is used as-is;
    // otherwise the text model reads the whole episode and writes the prompt for the most
    // decisive frame, and the deterministic tag builder is the fallback if it returns nothing.
    let prompt = scene.illustrationPrompt && scene.illustrationPrompt.text ? scene.illustrationPrompt : null;
    if (!prompt) {
      const ai = await G.composeScenePrompt(scene, n);
      if (ai) {
        prompt = { text: ai.prompt, negative: ai.negative, size: "", by: "ai", seed: null };
        scene.illustrationPrompt = prompt;
      }
    }
    busy(true, "painting the episode…");
    const image = S.rasterDataUrl(await G.generateSceneIllustration(scene, n, prompt));
    if (!image) throw new Error("The image model returned no usable image.");
    const softened = !!(G.getLastPaint && G.getLastPaint().softened);
    pushAttempt("sc:" + scene.id, image, scene.illustration || null);
    scene.illustration = image;
    await S.flushNovel(n);
    logAct("image_generated", "Illustrated an episode", n.title);
    const snap = stageSnap();
    renderStage(); restoreStageScroll(snap);
    if (softened) toast("Painted a softened variant — the image model refused the first wording.");
  } catch (e) { toast("Illustration failed: " + paintFailNote(e)); }
  finally { busy(false); }
};
App.removeIllustration = async () => {
  const scene = S.currentScene(ui.novel);
  if (!scene?.illustration || !(await confirmDialog("Remove this episode illustration?"))) return;
  scene.illustration = null;
  if (ui.attempts) delete ui.attempts["sc:" + scene.id];
  await S.flushNovel(ui.novel);
  renderStage();
};

/* ---------- repaint attempts (session only) ----------
   With the built-in plugin the practical way to a good picture is a few repaints and pick the
   best. Every successful paint pushes onto a per-scene ("sc:<sceneId>") or per-character
   ("char:<charId>") list of the last 3 images. The list lives on `ui.attempts` only — never in
   the novel record — so nothing extra is saved or stored, and it empties on reload. A strip of
   thumbnails appears beside the picture when there is more than one attempt; clicking one makes
   it the current image (scenes save it at once; portraits become the pending portrait until
   Save, like a fresh generation does). */

const ATTEMPT_MAX = 3;
function attemptList(key) {
  if (!ui.attempts) ui.attempts = {};
  return ui.attempts[key] || (ui.attempts[key] = []);
}
function pushAttempt(key, dataUrl, seedUrl = null) {
  const arr = attemptList(key);
  // First paint of the session: keep the image that was already there as attempt 1, so it can be
  // restored after a repaint replaces it.
  if (!arr.length && seedUrl && seedUrl !== dataUrl) arr.push(seedUrl);
  arr.push(dataUrl);
  while (arr.length > ATTEMPT_MAX) arr.shift();
  return arr;
}
function attemptsStrip(key, current) {
  const arr = (ui.attempts && ui.attempts[key]) || [];
  if (arr.length < 2) return "";
  return `<div class="attempt-strip" data-attempts="${esc(key)}">${arr.map((u, i) => `
    <button type="button" class="attempt-thumb${u === current ? " active" : ""}" onclick="App.pickAttempt('${esc(key)}', ${i})" title="Attempt ${i + 1} of ${arr.length} — click to restore this one">
      <img src="${esc(u)}" alt="Attempt ${i + 1}">
    </button>`).join("")}</div>`;
}

function renderPortraitStrip(charId) {
  const host = $("portraitAttempts");
  if (!host) return;
  const c = ui.novel && S.findCharacter(ui.novel, charId);
  const cur = window.__pendingPortrait || (c && c.portrait) || null;
  host.innerHTML = attemptsStrip("char:" + charId, cur);
}

App.pickAttempt = async (key, i) => {
  const n = ui.novel;
  const arr = (ui.attempts && ui.attempts[key]) || [];
  const url = arr[i];
  if (!n || !url) return;
  if (key.startsWith("sc:")) {
    const scene = S.currentScene(n);
    if (!scene || scene.id !== key.slice(3) || scene.illustration === url) return;
    scene.illustration = url;
    await S.flushNovel(n);
    const snap = stageSnap();
    renderStage(); restoreStageScroll(snap);
    return;
  }
  if (key.startsWith("char:")) {
    const id = key.slice(5);
    const c = S.findCharacter(n, id);
    if (!c) return;
    window.__pendingPortrait = url;
    window.__pendingPortraitBlob = null;
    window.__pendingPortraitChar = id;
    const frame = $("portraitFrame");
    if (frame) frame.innerHTML = `<img src="${esc(url)}" alt="">`;
    revealPhotoTools(true);
    renderPortraitStrip(id);
    toast("Attempt restored — hit Save to make it the character's portrait.");
  }
};

// Plain-language image failure text, shared by Illustrate, AI portrait and the prompt studio's
// Test paint. `paintKind` is set in generate.js (network / refused / error).
function paintFailNote(e) {
  if (e && e.paintKind === "refused") return "the image model refused this prompt, even after a softened retry — open ✎ Prompt and reword it";
  if (e && e.paintKind === "network") return "couldn't reach the image model — check your connection and try again";
  return (e && e.message) || String(e);
}

/* ---------- image prompt studio ----------
   The prompt behind one picture. `scene.illustrationPrompt` / `character.portraitPrompt` hold
   { text, negative, size, by } — written by the AI (✦ Write with AI, or the first Illustrate),
   typed or corrected here by the writer, or cleared back to the automatic tag builder (↺ Reset
   to auto). Test paint makes one scratch image and never stores it; Save & paint stores the
   prompt and runs Illustrate / AI portrait. */

const PS_SIZES = [
  { value: "768x512", label: "Landscape 768×512" },
  { value: "512x768", label: "Portrait 512×768" },
  { value: "768x768", label: "Square 768×768" },
  { value: "512x512", label: "Small square 512×512" },
];

function psMode(n) { return isGeneral(n) ? "general" : isDark(n) ? "dark" : "erotic"; }
function psStyle(n) { return P.imageStyleByName(psMode(n)); }
// The "generate explicit / nude" checkbox lives in the character editor beside the portrait buttons.
function psExplicit() { const cb = $("pc_explicit"); return !!(cb && cb.checked) && isErotic(ui.novel); }

function psTarget() {
  const n = ui.novel;
  if (!n || !ui.ps) return null;
  if (ui.ps.kind === "portrait") {
    const c = S.findCharacter(n, ui.ps.charId);
    return c ? { kind: "portrait", n, c, charId: c.id } : null;
  }
  const sc = S.currentScene(n);
  return sc ? { kind: "scene", n, scene: sc } : null;
}

function psAutoText(t) {
  return t.kind === "scene"
    ? P.buildSceneIllustrationPrompt(t.scene, t.n)
    : P.buildPortraitPrompt(t.c, { explicit: psExplicit(), general: isGeneral(t.n) });
}

function psRead() {
  const ta = $("psPrompt"), neg = $("psNegative"), sz = $("psSize"), sd = $("psSeed");
  return { text: ta ? ta.value.trim() : "", negative: neg ? neg.value.trim() : "", size: sz ? sz.value : "", seed: sd ? sd.value.trim() : "" };
}
function psSyncDraft() {
  if (ui.ps) Object.assign(ui.ps, psRead());
}
// Fill the seed box with a fresh random seed (locks the NEXT paint to that seed's composition;
// painting without touching it stays random-every-time). DOM-only, no paint, no lock needed.
App.psRandomSeed = () => {
  const el = $("psSeed");
  if (!el) return;
  el.value = String(1 + Math.floor(Math.random() * 2147483646));
  focusNoScroll(el);
};

App.openPromptStudio = (kind = "scene", charId = null) => {
  const n = ui.novel;
  if (!n) return;
  if (kind === "portrait") {
    if (!charId || !S.findCharacter(n, charId)) return toast("Save the character first — the prompt is stored on the character.");
  } else if (!S.currentScene(n)) return toast("Open an episode first.");
  const prev = ui.ps && ui.ps.kind === kind && (kind === "scene" || ui.ps.charId === charId) ? ui.ps : null;
  const t = kind === "scene"
    ? { kind: "scene", n, scene: S.currentScene(n) }
    : { kind: "portrait", n, c: S.findCharacter(n, charId), charId };
  const saved = kind === "scene" ? (t.scene.illustrationPrompt || null) : (t.c.portraitPrompt || null);
  const style = psStyle(n);
  const defSize = kind === "scene" ? style.scene : style.portrait;
  const text = prev && prev.draft != null ? prev.draft : ((saved && saved.text) || psAutoText(t));
  const negative = prev && prev.negative != null ? prev.negative : ((saved && saved.negative) || style.negative);
  const size = prev && prev.size ? prev.size : ((saved && saved.size) || defSize);
  const seed = prev && prev.seed ? prev.seed : (saved && saved.seed ? String(saved.seed) : "");
  const src = saved
    ? (saved.by === "ai" ? "written by the AI" : "written by you")
    : "automatic — the AI writes it the first time you Illustrate";
  const what = kind === "scene" ? "this episode's illustration" : `the portrait of ${esc(t.c.name || "this character")}`;
  const preview = prev && prev.preview ? `<div class="ps-preview"><img src="${esc(prev.preview)}" alt="Test image"></div>` : "";
  const note = prev && prev.note ? prev.note : "";
  ui.ps = { kind, charId: kind === "portrait" ? charId : null, draft: text, negative, size, seed, preview: prev ? prev.preview : null, aiText: prev ? prev.aiText : null, note };
  openModal({
    title: kind === "scene" ? "Illustration prompt" : "Portrait prompt",
    icon: "✎", wide: true,
    body: `
      <div class="prompt-studio">
        <p class="muted small">The prompt sent to the image model for ${what}. Write it yourself, have the AI write it from ${kind === "scene" ? "the episode" : "the character sheet"}, then edit it before painting. Test paint shows the result without saving anything.</p>
        <p class="fineprint">Source: <b>${esc(src)}</b> · Mode: ${psMode(n)}${kind === "scene" ? " · a saved prompt is reused on Repaint — press ✦ Write with AI or ↺ Reset to auto after editing the scene" : ""}</p>
        <label class="field"><span>Prompt</span><textarea id="psPrompt" rows="5" class="prompt-text">${esc(text)}</textarea></label>
        <div class="grid2">
          <label class="field"><span>Negative prompt</span><input id="psNegative" value="${esc(negative)}"></label>
          <label class="field"><span>Size</span><select id="psSize">${options(PS_SIZES, size, { valueKey: "value", labelKey: "label" })}</select></label>
        </div>
        <div class="grid2">
          <label class="field"><span>Seed — blank = a new random picture every time</span><input id="psSeed" type="number" inputmode="numeric" min="1" max="2147483647" placeholder="random" value="${esc(seed)}"></label>
          <div class="field"><span>&nbsp;</span><button type="button" class="btn ghost small" onclick="App.psRandomSeed()">🎲 Random seed</button></div>
        </div>
        <p class="fineprint">A locked seed + the same prompt repaint the same composition — edit the prompt to refine that exact picture instead of re-rolling a new person/scene. After a test paint the note below tells you which seed it used, so you can type it here and lock that result.</p>
        <div class="row wrap">
          <button class="btn ghost small" onclick="App.psWriteAI()">✦ Write with AI</button>
          <button class="btn ghost small" onclick="App.psTest()">🖼 Test paint</button>
          <button class="btn primary small" onclick="App.psApply()">Save &amp; paint</button>
          <button class="btn ghost small" onclick="App.psReset()">↺ Reset to auto</button>
        </div>
        <p class="fineprint" id="psNote">${esc(note)}</p>
        ${preview}
        <p class="fineprint">Test paint makes one scratch image to check the prompt — it is never saved to the novel.</p>
      </div>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Close</button>`,
  });
};

App.psWriteAI = async () => {
  const t = psTarget();
  if (!t) return;
  psSyncDraft();
  const reopen = () => App.openPromptStudio(t.kind, t.kind === "portrait" ? t.charId : null);
  ui.ps.note = t.kind === "scene" ? "reading the episode and writing the prompt…" : "reading the character sheet and writing the prompt…";
  ui.ps.preview = null;
  reopen();
  try {
    const data = t.kind === "scene"
      ? await G.composeScenePrompt(t.scene, t.n, { size: (ui.ps && ui.ps.size) || "" })
      : await G.composePortraitPrompt(t.c, t.n, { explicit: psExplicit(), size: (ui.ps && ui.ps.size) || "" });
    if (!data) throw new Error("the model returned nothing usable — try again, or write the prompt yourself");
    Object.assign(ui.ps, {
      draft: data.prompt,
      negative: data.negative || ui.ps.negative,
      aiText: data.prompt,
      preview: null,
      note: data.focus
        ? `AI chose the frame: “${data.focus}”. Edit the prompt if you like, then Save & paint or Test paint.`
        : "AI prompt ready — edit it if you like, then Save & paint or Test paint.",
    });
  } catch (e) {
    ui.ps.note = "⚠ " + ((e && e.message) || e);
  }
  reopen();
};

App.psTest = async () => {
  const t = psTarget();
  if (!t) return;
  psSyncDraft();
  const r = psRead();
  if (!r.text) return toast("Write the prompt first.");
  const reopen = () => App.openPromptStudio(t.kind, t.kind === "portrait" ? t.charId : null);
  ui.ps.note = "painting a test image…";
  ui.ps.preview = null;
  reopen();
  busy(true, "painting a test image…");
  try {
    const style = psStyle(t.n);
    const dressed = t.kind === "portrait" && !psExplicit();
    const dataUrl = await G.testPaintPrompt(r.text, {
      novel: t.n, kind: t.kind, negative: r.negative, size: r.size, seed: r.seed || null,
      suffix: dressed ? (style.dressedSuffix || style.suffix) : style.suffix,
    });
    ui.ps.preview = S.rasterDataUrl(dataUrl);
    const lp = (G.getLastPaint && G.getLastPaint()) || {};
    const seedNote = lp.seed
      ? (String(r.seed || "") === String(lp.seed)
          ? ` Seed ${lp.seed} is locked in — repainting this prompt reproduces this picture.`
          : ` Seed used: ${lp.seed} — type it into the Seed box and Save & paint to lock this exact composition.`)
      : "";
    ui.ps.note = (lp.softened
      ? "Test image ready — the model refused the first wording, so this is a softened variant. Nothing was saved."
      : "Test image ready — nothing was saved.") + seedNote;
  } catch (e) {
    ui.ps.note = "⚠ " + paintFailNote(e);
  }
  busy(false);
  reopen();
};

App.psApply = async () => {
  const t = psTarget();
  if (!t) return;
  psSyncDraft();
  const r = psRead();
  if (!r.text) return toast("Write the prompt first.");
  // "by" records whether the writer changed what the AI wrote.
  const by = ui.ps.aiText && r.text === ui.ps.aiText ? "ai" : "manual";
  const seedNum = parseInt(r.seed, 10);
  const rec = { text: r.text, negative: r.negative, size: r.size, by, seed: Number.isInteger(seedNum) && seedNum > 0 && seedNum <= 2147483647 ? seedNum : null };
  if (t.kind === "scene") t.scene.illustrationPrompt = rec;
  else t.c.portraitPrompt = rec;
  await S.flushNovel(t.n);
  ui.ps = { note: "", preview: null };
  App.closeModal();
  if (t.kind === "scene") App.illustrateScene();
  else App.genPortrait(t.charId);
};

App.psReset = async () => {
  const t = psTarget();
  if (!t) return;
  if (t.kind === "scene") t.scene.illustrationPrompt = null;
  else t.c.portraitPrompt = null;
  await S.flushNovel(t.n);
  ui.ps = { kind: t.kind, charId: t.kind === "portrait" ? t.charId : null, note: "Reset to the automatic prompt — the AI writes it fresh the next time you Illustrate.", preview: null };
  App.openPromptStudio(t.kind, t.kind === "portrait" ? t.charId : null);
};

/* ---------- stage views: outline / manuscript ---------- */

App.setView = (v) => {
  if (ui.novel) syncDirector();
  ui.view = v;
  if (v !== "scene") { try { TTS.stop(); } catch (e) {} }
  renderAll();
};
App.setManuscriptScope = (v) => { ui.manuscriptScope = v === "novel" ? "novel" : "chapter"; renderStage(); };

/* ---------- book mode: the novel as a paginated book ----------
   A full-screen overlay (index.html #bookRoot) dims the studio behind it and shows the whole
   novel as a book: a cover page, then one page per chapter opening, episodes flowing on.
   Pagination is measured, not guessed: every block (chapter head, episode head, paragraph) is
   rendered once into a hidden column of the exact page-body width, its occupied height is read
   back, and blocks are greedily packed into pages of the exact page-body height (a paragraph
   taller than a page is split at sentence boundaries first). Rebuilt on open, on resize and on
   font-size change; the reading anchor (a block key) is carried across rebuilds and persisted
   in settings.book so reopening resumes the same passage. Exit is only the Leave Book Mode
   button or Esc (bookKeys, captured above) — clicks on the dimmed studio do nothing. */
const BOOK_SPREAD_MIN_W = 880;

function bookSpreadCount() { return window.innerWidth >= BOOK_SPREAD_MIN_W && window.innerHeight >= 560 ? 2 : 1; }

function bookRunHtml(r) {
  let h = esc(r.text);
  if (r.emphasis) h = `<span class="px-emph">${h}</span>`;
  if (r.narration) h = `<span class="px-narration">${h}</span>`;
  if (r.dialogue) h = `<span class="px-dialogue">${h}</span>`;
  return h;
}

function bookParaHtml(para) {
  return para.lines.map(l => l.sentences.map(s => s.runs.map(bookRunHtml).join("")).join("")).join("<br>");
}

function bookSentenceHtmls(para) {
  const out = [];
  para.lines.forEach(l => l.sentences.forEach(s => {
    const h = s.runs.map(bookRunHtml).join("");
    if (h.replace(/<[^>]+>/g, "").trim()) out.push(h);
  }));
  return out;
}

// The novel flattened to packable blocks. Each block carries a stable anchor key
// (chapter / scene / chapter+scene+paragraph) used for resume + re-pagination.
function buildBookBlocks(novel) {
  const blocks = [];
  const writtenChapters = novel.chapters.filter(ch => ch.scenes.some(s => s.text && s.text.trim()));
  // First page stays clean: title, genre and total chapters only (plus the frame).
  const genre = novel.bible && novel.bible.genre ? String(novel.bible.genre).trim() : "";
  blocks.push({
    type: "cover", anchor: "cover", chId: null,
    html: `<div class="bk-cover"><div class="bk-cover-frame">`
      + `<div class="bk-cover-rule" aria-hidden="true"></div>`
      + `<h2 class="bk-cover-title">${esc(novel.title || "Untitled")}</h2>`
      + `${genre ? `<div class="bk-cover-genre">${esc(genre)}</div>` : ""}`
      + `<div class="bk-cover-chapters">${writtenChapters.length} chapter${writtenChapters.length === 1 ? "" : "s"}</div>`
      + `<div class="bk-cover-rule" aria-hidden="true"></div></div></div>`,
  });
  for (const ch of novel.chapters) {
    const written = ch.scenes.filter(s => s.text && s.text.trim());
    if (!written.length) continue;
    const custom = chapterCustomTitle(ch);
    blocks.push({
      type: "chapter", anchor: `ch:${ch.id}`, chId: ch.id, chNum: ch.number, chTitle: custom, forceBreak: true,
      html: `<div class="bk-ch-head"><div class="bk-kicker">Chapter ${ch.number}</div>${custom ? `<h2 class="bk-ch-title">${esc(custom)}</h2>` : ""}<div class="bk-ch-orn" aria-hidden="true">❦</div></div>`,
    });
    let firstScene = true;
    for (const sc of written) {
      if ((sc.title && sc.titleEdited) || ch.scenes.length > 1) {
        blocks.push({
          type: "scene", anchor: `sc:${ch.id}/${sc.id}`, chId: ch.id, chNum: ch.number, scId: sc.id, keepNext: true,
          html: `<div class="bk-scene-head">${S.isOpeningScene(ch, sc) ? `<div class="bk-opening">${esc(S.OPENING_SCENE_LABEL)}</div>` : ""}<h3>${esc(sceneDisplayTitle(sc))}</h3></div>`,
        });
      }
      const { paras } = segmentProse(sc.text);
      paras.forEach((para, pi) => {
        const inner = bookParaHtml(para);
        if (!inner.replace(/<[^>]+>/g, "").trim()) return;
        const dropcap = firstScene && pi === 0;
        blocks.push({
          type: "para", anchor: `${ch.id}/${sc.id}/${pi}`, chId: ch.id, chNum: ch.number, scId: sc.id,
          para, dropcap,
          html: `<p class="bk-para${dropcap ? " bk-dropcap" : ""}">${inner}</p>`,
        });
      });
      firstScene = false;
    }
  }
  blocks.push({ type: "end", anchor: "end", chId: null, html: `<div class="bk-endmark"><span aria-hidden="true">❦</span><div>Finis</div></div>` });
  return blocks;
}

// Render every block once into a hidden column of the page-body width and read back each
// block's occupied top/height/margins from that single flow layout.
function bookMeasureBlocks(blocks, widthPx) {
  const shell = $("bkShell");
  if (!shell) return blocks.map(() => ({ top: 0, hgt: 0, mt: 0, mb: 0 }));
  const m = document.createElement("div");
  m.className = "bk-measure";
  m.style.width = widthPx + "px";
  m.setAttribute("aria-hidden", "true");
  m.innerHTML = blocks.map(b => b.html).join("");
  shell.appendChild(m);
  const els = [...m.children];
  const infos = blocks.map((b, i) => {
    const el = els[i];
    if (!el) return { top: 0, hgt: 0, mt: 0, mb: 0 };
    const cs = getComputedStyle(el);
    return { top: el.offsetTop, hgt: el.offsetHeight, mt: parseFloat(cs.marginTop) || 0, mb: parseFloat(cs.marginBottom) || 0 };
  });
  m.remove();
  return infos;
}

// A paragraph taller than a whole page is split at sentence boundaries (continuation pieces
// cancel their top margin against the previous piece's bottom margin in CSS + in the packer).
function bookExpandOversize(blocks, infos, pageH) {
  let changed = false;
  const out = [];
  blocks.forEach((b, i) => {
    if (b.type !== "para" || !b.para || infos[i].hgt <= pageH) { out.push(b); return; }
    const pieces = bookSentenceHtmls(b.para);
    if (pieces.length < 2) { out.push(b); return; }
    changed = true;
    pieces.forEach((h, pi) => {
      out.push({
        ...b, para: null,
        html: `<p class="bk-para${pi ? " bk-cont" : ""}${!pi && b.dropcap ? " bk-dropcap" : ""}">${h}</p>`,
      });
    });
  });
  return changed ? out : null;
}

// Greedy packing against the measured page-body height. `incAfter` is the height a block adds
// when it follows another on the same page (the collapsed margin gap, from the measured flow,
// minus the previous block's bottom margin already counted in `used`).
function bookPack(blocks, infos, pageH) {
  const pages = [];
  let cur = [], used = 0, prev = null;
  const newPage = () => { if (cur.length) pages.push(cur); cur = []; used = 0; prev = null; };
  const incAfter = (info, after) => {
    const gap = info.top - (after.top + after.hgt);
    return (gap - after.mb) + info.hgt + info.mb;
  };
  blocks.forEach((b, i) => {
    const info = infos[i];
    if (b.forceBreak && cur.length) newPage();
    if (cur.length && b.keepNext && infos[i + 1]) {
      // A heading must not strand at a page foot: keep it with the block that follows it.
      if (used + incAfter(info, prev) + incAfter(infos[i + 1], info) > pageH + 1) newPage();
    }
    if (cur.length && used + incAfter(info, prev) > pageH + 1) newPage();
    if (!cur.length) used = info.mt + info.hgt + info.mb;
    else used += incAfter(info, prev);
    cur.push(b); prev = info;
  });
  if (cur.length) pages.push(cur);
  return pages.length ? pages : [[]];
}

function bookChapterStarts(pages) {
  const starts = [];
  pages.forEach((pg, pi) => {
    const cb = pg.find(b => b.type === "chapter");
    if (cb) starts.push({ page: pi, label: `Chapter ${cb.chNum}${cb.chTitle ? " · " + cb.chTitle : ""}` });
  });
  return starts;
}

function bookAlignStart(idx) {
  const bk = ui.book;
  if (!bk.pages.length) return 0;
  let last = bk.pages.length - 1;
  if (bk.spread === 2 && last % 2) last--;
  let s = Math.max(0, Math.min(idx, last));
  if (bk.spread === 2 && s % 2) s--;
  return Math.max(0, s);
}

function bookPageHtml(blocks, idx, side) {
  const novel = ui.novel;
  const isCover = blocks.length === 1 && blocks[0] && blocks[0].type === "cover";
  const chBlock = blocks.find(b => b.chNum);
  const headL = isCover || side === "right" ? "" : esc(novel ? novel.title || "" : "");
  const headR = isCover || side === "left" ? "" : esc(chBlock ? `Chapter ${chBlock.chNum}` : "");
  return `<section class="bk-page bk-page--${side}${isCover ? " bk-page--cover" : ""}" aria-label="Page ${idx + 1}">`
    + `<div class="bk-page-head"><span>${headL}</span><span>${headR}</span></div>`
    + `<div class="bk-page-body">${blocks.map(b => b.html).join("")}</div>`
    + `<div class="bk-page-foot"><span>${isCover ? "" : idx + 1}</span></div></section>`;
}

function bookBlankPageHtml(side) {
  return `<section class="bk-page bk-page--${side} bk-page--blank" aria-hidden="true">`
    + `<div class="bk-page-head"><span></span><span></span></div><div class="bk-page-body"></div><div class="bk-page-foot"><span></span></div></section>`;
}

// Placeholder pages whose body sizes the real pagination (spread count may have just changed).
function bookEnsureSkeleton() {
  const spreadEl = $("bkSpread");
  if (!spreadEl) return false;
  if (spreadEl.querySelectorAll(".bk-page").length === ui.book.spread) return true;
  spreadEl.innerHTML = Array.from({ length: ui.book.spread }, (_, i) =>
    bookPageHtml([], 0, ui.book.spread === 2 ? (i === 0 ? "left" : "right") : "single")).join("");
  return true;
}

function bookSyncChapterSelect() {
  const sel = $("bkChapterSel");
  if (!sel) return;
  sel.innerHTML = `<option value="0">Cover</option>` + ui.book.chapterStarts.map(c =>
    `<option value="${c.page}">${esc(c.label)}</option>`).join("");
}

function bookRenderSpread() {
  const bk = ui.book;
  if (!bk.open || !bk.pages.length) return;
  const spreadEl = $("bkSpread");
  if (!spreadEl) return;
  const visible = bk.pages.slice(bk.start, bk.start + bk.spread);
  let html = visible.map((pg, vi) =>
    bookPageHtml(pg, bk.start + vi, bk.spread === 2 ? (vi === 0 ? "left" : "right") : "single")).join("");
  if (bk.spread === 2 && visible.length < 2) html += bookBlankPageHtml("right");
  spreadEl.innerHTML = html;
  spreadEl.classList.remove("turn-next", "turn-prev");
  if (bk.dir) { void spreadEl.offsetWidth; spreadEl.classList.add(bk.dir > 0 ? "turn-next" : "turn-prev"); bk.dir = 0; }
  const ind = $("bkPageInd");
  if (ind) ind.textContent = bk.spread === 2 && visible.length === 2
    ? `Page ${bk.start + 1}–${bk.start + 2} of ${bk.pages.length}`
    : `Page ${bk.start + 1} of ${bk.pages.length}`;
  const fill = $("bkProgFill");
  if (fill) fill.style.width = ((bk.start + visible.length) / bk.pages.length * 100).toFixed(1) + "%";
  const atStart = bk.start <= 0, atEnd = bk.start + bk.spread >= bk.pages.length;
  document.querySelectorAll("#bookRoot [data-bk-prev]").forEach(el => { el.disabled = atStart || bk.flipping; });
  document.querySelectorAll("#bookRoot [data-bk-next]").forEach(el => { el.disabled = atEnd || bk.flipping; });
  const sel = $("bkChapterSel");
  if (sel) {
    let v = 0;
    for (const c of bk.chapterStarts) if (c.page <= bk.start) v = c.page;
    sel.value = String(v);
  }
  const fd = $("bkFontDown"), fu = $("bkFontUp");
  if (fd) fd.disabled = ui.fontSize <= 14;
  if (fu) fu.disabled = ui.fontSize >= 26;
  const firstBlock = (visible[0] || []).find(b => b.anchor && b.type !== "cover") || (visible[0] || [])[0];
  bk.anchor = firstBlock ? firstBlock.anchor : null;
  if (bk.anchor && bk.novelId) {
    try { S.saveSettings({ book: { novelId: bk.novelId, anchor: bk.anchor } }).catch(() => {}); } catch (e) {}
  }
}

// (Re)measure + (re)pack at the current page size, then land on the page holding the anchor.
function bookPaginate(preserveAnchor) {
  const bk = ui.book;
  if (!bk.open) return;
  // Mid-flip the leaf geometry is stale; re-pack right after the flip lands instead.
  if (bk.flipping) { bk.pendingPaginate = true; return; }
  bk.spread = bookSpreadCount();
  const shell = $("bkShell");
  if (shell) { shell.classList.toggle("spread-2", bk.spread === 2); shell.classList.toggle("spread-1", bk.spread === 1); }
  if (!bookEnsureSkeleton()) return;
  const bodyEl = document.querySelector("#bkSpread .bk-page-body");
  if (!bodyEl || !bodyEl.clientWidth) return;
  const cs = getComputedStyle(bodyEl);
  const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  const pageW = Math.max(200, bodyEl.clientWidth - padX);
  const pageH = Math.max(160, bodyEl.clientHeight - padY);
  let blocks = bk.blocks;
  let infos = bookMeasureBlocks(blocks, pageW);
  for (let iter = 0; iter < 3; iter++) {
    const expanded = bookExpandOversize(blocks, infos, pageH);
    if (!expanded) break;
    blocks = expanded;
    infos = bookMeasureBlocks(blocks, pageW);
  }
  bk.blocks = blocks;
  bk.pages = bookPack(blocks, infos, pageH);
  bk.chapterStarts = bookChapterStarts(bk.pages);
  const anchor = preserveAnchor != null ? preserveAnchor : bk.anchor;
  let start = 0;
  if (anchor) {
    let pi = bk.pages.findIndex(pg => pg.some(b => b.anchor === anchor));
    if (pi < 0) {
      // The anchored block was re-split/re-flowed: fall back to any page of its chapter.
      const chId = String(anchor).replace(/^ch:/, "").replace(/^sc:/, "").split("/")[0];
      pi = bk.pages.findIndex(pg => pg.some(b => b.chId && b.chId === chId));
    }
    if (pi >= 0) start = pi;
  }
  bk.start = bookAlignStart(start);
  bookSyncChapterSelect();
  bookRenderSpread();
}

// Page-turn flip: a leaf (the turning page, cloned on both faces) pivots on the spine
// while the destination spread is rendered underneath, so the back face lands exactly
// over the page it becomes. The flip sound (src/audio/page-flip.wav — the smoother
// freesound_community-pageturn-102978 clip trimmed to its audible 0.02–0.54s and
// peak-normalised to 0.55, played at natural rate) lasts 520ms, and the leaf
// animation runs for BOOK_FLIP_MS, both started in the same synchronous call so
// they land together. Turns lock while a flip is in flight (buttons disable too);
// rapid key repeats/swipes are dropped.
const BOOK_FLIP_MS = 520;
let bkFlipAudio = null;
function bookFlipAudioEl() {
  if (!bkFlipAudio) {
    bkFlipAudio = new Audio("src/audio/page-flip.wav");
    bkFlipAudio.preload = "auto";
  }
  return bkFlipAudio;
}
function bookFlipSound() {
  try {
    const a = bookFlipAudioEl();
    a.currentTime = 0;
    a.playbackRate = 1;
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {}
}
function bookFlipReducedMotion() {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
}

function bookGoTo(nextStart) {
  const bk = ui.book;
  if (!bk.open || bk.flipping || !bk.pages.length) return false;
  const target = bookAlignStart(nextStart);
  if (target === bk.start) return false;
  const dir = target > bk.start ? 1 : -1;
  const spreadEl = $("bkSpread");
  const bookEl = spreadEl ? spreadEl.closest(".bk-book") : null;
  const curPages = spreadEl ? [...spreadEl.querySelectorAll(".bk-page")] : [];
  // In a two-page spread the turning leaf is the right page going forward and the left
  // page going back; single-page mode has only the one page.
  const frontSrc = bk.spread === 2 ? (dir > 0 ? curPages[1] : curPages[0]) : curPages[0];
  const frontRect = frontSrc ? frontSrc.getBoundingClientRect() : null;
  const reduce = bookFlipReducedMotion();
  if (reduce || !bookEl || !frontSrc || !frontRect || !frontRect.width || !frontRect.height) {
    // No leaf (reduced motion / no geometry): swap instantly — with the whole-spread
    // nudge unless motion is reduced — and still mark the turn with the flip sound.
    bk.start = target;
    if (!reduce) bk.dir = dir;
    bookRenderSpread();
    bookFlipSound();
    if (!reduce) {
      bk.flipping = true;
      setTimeout(() => { bk.flipping = false; if (bk.open) bookRenderSpread(); }, BOOK_FLIP_MS + 60);
    }
    return true;
  }
  const bookRect = bookEl.getBoundingClientRect();
  const frontClone = frontSrc.cloneNode(true);
  // Two-page spread: the half that is NOT turning must stay on the current page until the
  // leaf lands on it — otherwise the destination half swaps in instantly at turn start and
  // the next page shows beside/through the turning page. A static clone of that staying
  // page sits between the destination spread and the leaf for the whole flip (the leaf's
  // back face lands exactly over its footprint, so removing both at the end is seamless).
  const staySrc = bk.spread === 2 ? (dir > 0 ? curPages[0] : curPages[1]) : null;
  const stayClone = staySrc ? staySrc.cloneNode(true) : null;
  const stayRect = staySrc ? staySrc.getBoundingClientRect() : null;
  bk.flipping = true;
  bk.start = target;
  bookRenderSpread();
  const leaf = document.createElement("div");
  leaf.className = "bk-leaf";
  leaf.setAttribute("aria-hidden", "true");
  leaf.style.left = (frontRect.left - bookRect.left) + "px";
  leaf.style.top = (frontRect.top - bookRect.top) + "px";
  leaf.style.width = frontRect.width + "px";
  leaf.style.height = frontRect.height + "px";
  // Both modes pivot on the spine edge — never the page centre, which reads as a card
  // flip rather than a page turn (the phone-mode complaint).
  leaf.style.transformOrigin = dir > 0 ? "left center" : "right center";
  let frontShade = null, backShade = null;
  const faceUp = (face, isBack) => {
    face.removeAttribute("aria-label");
    face.classList.add("bk-leaf-face");
    if (isBack) face.classList.add("bk-leaf-back");
    const shade = document.createElement("div");
    shade.className = "bk-leaf-shade";
    face.appendChild(shade);
    if (isBack) backShade = shade; else frontShade = shade;
  };
  faceUp(frontClone, false);
  leaf.append(frontClone);
  if (bk.spread === 2) {
    const newPages = [...spreadEl.querySelectorAll(".bk-page")];
    const backSrc = dir > 0 ? newPages[0] : newPages[1];
    const backClone = backSrc ? backSrc.cloneNode(true) : frontClone.cloneNode(true);
    faceUp(backClone, true);
    leaf.append(backClone);
  }
  // Single-page mode is deliberately one-sided: the leaf turns 0→∓90° around the spine
  // edge and is removed edge-on (zero-width, seamless) once the destination page beneath
  // is fully revealed — no back face exists to mirror/ghost through.
  let underlay = null;
  if (stayClone && stayRect && stayRect.width) {
    underlay = stayClone;
    underlay.removeAttribute("aria-label");
    underlay.setAttribute("aria-hidden", "true");
    underlay.classList.add("bk-leaf-underlay");
    underlay.style.left = (stayRect.left - bookRect.left) + "px";
    underlay.style.top = (stayRect.top - bookRect.top) + "px";
    underlay.style.width = stayRect.width + "px";
    underlay.style.height = stayRect.height + "px";
    bookEl.appendChild(underlay);
  }
  bookEl.appendChild(leaf);
  // Sound and leaf start together — same synchronous turn, same 520ms duration.
  bookFlipSound();
  const endDeg = bk.spread === 2 ? (dir > 0 ? -180 : 180) : (dir > 0 ? -90 : 90);
  const anim = leaf.animate(
    [{ transform: "rotateY(0deg)" }, { transform: `rotateY(${endDeg}deg)` }],
    { duration: BOOK_FLIP_MS, easing: "cubic-bezier(.45,.05,.25,1)", fill: "forwards" });
  if (frontShade) frontShade.animate([{ opacity: 0 }, { opacity: .38 }], { duration: BOOK_FLIP_MS, easing: "ease-out", fill: "forwards" });
  if (backShade) backShade.animate([{ opacity: .38 }, { opacity: 0 }], { duration: BOOK_FLIP_MS, easing: "ease-in", fill: "forwards" });
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    leaf.remove();
    if (underlay) underlay.remove();
    bk.flipping = false;
    if (bk._flipTimer) { clearTimeout(bk._flipTimer); bk._flipTimer = null; }
    if (!bk.open) return;
    if (bk.pendingPaginate) { bk.pendingPaginate = false; bookPaginate(bk.anchor); }
    else bookRenderSpread();
  };
  anim.onfinish = finish;
  anim.oncancel = finish;
  bk._flipTimer = setTimeout(finish, BOOK_FLIP_MS + 350);
  return true;
}

function bookTurn(step) {
  const bk = ui.book;
  if (!bk.open || !bk.pages.length) return;
  bookGoTo(bk.start + step * bk.spread);
}

function bookResize() {
  if (!ui.book.open) return;
  bookPaginate(ui.book.anchor);
}

// Captured keydown: while the book is open this owns the keyboard. Esc leaves book mode (only
// book mode — a modal/gallery/list opened over it handles Esc first by returning false above);
// arrows/space turn pages; Tab is trapped inside the book shell.
function bookKeys(e) {
  const bk = ui.book;
  if (!bk.open) return false;
  if (galState) return false;
  if ($("modalRoot") && $("modalRoot").firstElementChild) return false;
  if (isListOpen()) return false;
  if (e.key === "Escape") {
    e.preventDefault(); e.stopImmediatePropagation();
    closeBook();
    return true;
  }
  const shell = $("bkShell");
  if (e.key === "Tab") {
    if (!shell) return false;
    const f = [...shell.querySelectorAll("button:not([disabled]), select, input")].filter(el => el.tabIndex >= 0);
    if (!f.length) return false;
    const first = f[0], last = f[f.length - 1];
    if (!shell.contains(document.activeElement)) {
      e.preventDefault(); e.stopImmediatePropagation();
      focusNoScroll(e.shiftKey ? last : first);
      return true;
    }
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); e.stopImmediatePropagation(); focusNoScroll(last); return true;
    }
    if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); e.stopImmediatePropagation(); focusNoScroll(first); return true;
    }
    return false;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const t = e.target;
  const tag = t && t.tagName ? String(t.tagName).toUpperCase() : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return false;
  if ((e.key === " " || e.key === "Enter") && tag === "BUTTON") return false;
  let handled = true;
  switch (e.key) {
    case "ArrowRight": case "PageDown": case " ": bookTurn(1); break;
    case "ArrowLeft": case "PageUp": bookTurn(-1); break;
    case "Home": bookGoTo(0); break;
    case "End": bookGoTo(bk.pages.length - 1); break;
    default: handled = false;
  }
  if (handled) { e.preventDefault(); e.stopImmediatePropagation(); }
  return handled;
}

function closeBook() {
  const bk = ui.book;
  document.body.classList.remove("book-open");
  const root = $("bookRoot");
  if (root) root.innerHTML = "";
  if (!bk.open) return;
  bk.open = false;
  bk.blocks = []; bk.pages = []; bk.chapterStarts = [];
  bk.start = 0; bk.anchor = null; bk.novelId = null; bk.dir = 0;
  bk.flipping = false; bk.pendingPaginate = false;
  if (bk._flipTimer) { clearTimeout(bk._flipTimer); bk._flipTimer = null; }
  try { if (bkFlipAudio) { bkFlipAudio.pause(); bkFlipAudio.currentTime = 0; } } catch (e) {}
  const f = bk.returnFocus;
  bk.returnFocus = null;
  if (f && f.isConnected && f.focus) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
}

App.openBook = () => {
  const novel = ui.novel;
  if (!novel || ui.mode !== "studio") return toast("Open a novel first.");
  if (ui.book.open) return;
  if (ui.busy) return toast("Wait for the current task to finish first.");
  if (!novel.chapters.some(ch => ch.scenes.some(s => s.text && s.text.trim()))) {
    return toast("Nothing written yet — write an episode first, then read it here as a book.");
  }
  openBookFor(novel);
};
// Shared by the studio (ui.novel) and the public library reader (a published novel object
// with the same chapters/scenes shape); the anchor key under settings.book.novelId keeps
// the two apart ("pub-<slug>" vs a local novel id).
function openBookFor(novelLike) {
  const novel = novelLike;
  if (!novel || ui.book.open) return;
  try { TTS.stop(); } catch (e) {}
  const bk = ui.book;
  bk.returnFocus = document.activeElement;
  bk.novelId = novel.id;
  bk.blocks = buildBookBlocks(novel);
  bk.pages = []; bk.chapterStarts = []; bk.start = 0; bk.dir = 0;
  bk.flipping = false; bk.pendingPaginate = false;
  const saved = S.getSettings().book;
  bk.anchor = saved && saved.novelId === novel.id ? saved.anchor : null;
  bk.spread = bookSpreadCount();
  bk.open = true;
  document.body.classList.add("book-open");
  $("bookRoot").innerHTML = `
    <div class="bk-backdrop">
      <div class="bk-shell ${bk.spread === 2 ? "spread-2" : "spread-1"}" id="bkShell" style="--bk-flip-ms:520ms" tabindex="-1" role="dialog" aria-modal="true" aria-label="Book mode: ${esc(novel.title || "Untitled")}" lang="en">
        <div class="bk-toolbar">
          <div class="bk-tb-left">
            <span class="bk-mark" aria-hidden="true">📖</span>
            <span class="bk-tb-title">${esc(novel.title || "Untitled")}</span>
            <label class="bk-jump"><span class="sr-only">Go to chapter</span><select id="bkChapterSel" data-ddx="1" onchange="App.bookJump(this.value)" aria-label="Go to chapter"></select></label>
          </div>
          <div class="bk-tb-right">
            <span class="bk-fontctl" role="group" aria-label="Book text size">
              <button type="button" class="icon-btn small" id="bkFontDown" onclick="App.bookFont(-1)" title="Smaller book text" aria-label="Smaller book text">A−</button>
              <button type="button" class="icon-btn small" id="bkFontUp" onclick="App.bookFont(1)" title="Larger book text" aria-label="Larger book text">A+</button>
            </span>
            <span class="bk-page-ind" id="bkPageInd"></span>
            <button type="button" class="btn primary small bk-leave" id="bkLeaveBtn" onclick="App.closeBook()">Leave Book Mode</button>
          </div>
        </div>
        <div class="bk-stage">
          <div class="bk-book">
            <div class="bk-spread" id="bkSpread"></div>
            <div class="bk-spine" aria-hidden="true"></div>
          </div>
          <button type="button" class="bk-edge prev" data-bk-prev onclick="App.bookPrev()" aria-label="Previous page" title="Previous page (←)">‹</button>
          <button type="button" class="bk-edge next" data-bk-next onclick="App.bookNext()" aria-label="Next page" title="Next page (→)">›</button>
        </div>
        <div class="bk-progress" aria-hidden="true"><div class="bk-progress-fill" id="bkProgFill"></div></div>
        <div class="bk-footbar">
          <button type="button" class="btn ghost small" data-bk-prev onclick="App.bookPrev()">‹ Prev</button>
          <span class="bk-hint">← → turn pages · <kbd>Esc</kbd> leaves book mode</span>
          <button type="button" class="btn ghost small" data-bk-next onclick="App.bookNext()">Next ›</button>
        </div>
      </div>
    </div>`;
  const spreadEl = $("bkSpread");
  // Swipe to turn — but never while the reader is selecting text: a selection drag
  // (right-to-left or left-to-right) ends with the same horizontal travel as a swipe.
  // If a non-collapsed selection inside the book exists at any point of the drag
  // (move or up), the gesture is a selection, not a turn, and the selection is left intact.
  let swipe = null;
  const bkSelActive = () => {
    try {
      const s = window.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) return false;
      const n = s.anchorNode;
      const el = n ? (n.nodeType === 1 ? n : n.parentElement) : null;
      return !!(el && spreadEl && spreadEl.contains(el));
    } catch (e) { return false; }
  };
  if (spreadEl) {
    spreadEl.addEventListener("pointerdown", (e) => {
      if (e.isPrimary) swipe = { x: e.clientX, y: e.clientY, selecting: false };
    });
    spreadEl.addEventListener("pointermove", (e) => {
      if (swipe && e.isPrimary && bkSelActive()) swipe.selecting = true;
    });
    spreadEl.addEventListener("pointerup", (e) => {
      if (!swipe || !e.isPrimary) return;
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
      const selecting = swipe.selecting || bkSelActive();
      swipe = null;
      if (selecting) return;
      if (Math.abs(dy) > Math.abs(dx) * 0.6) return; // not a horizontal turn flick
      if (dx < -56) App.bookNext(); else if (dx > 56) App.bookPrev();
    });
    spreadEl.addEventListener("pointercancel", () => { swipe = null; });
  }
  bookPaginate(bk.anchor);
  // Warm the flip clip now so the first turn's sound starts with its animation.
  try { bookFlipAudioEl().load(); } catch (e) {}
  const shell = $("bkShell");
  if (shell) shell.focus({ preventScroll: true });
  // Serif/webfonts arriving late shift line heights — re-pack once around the same anchor.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { if (ui.book.open) bookPaginate(ui.book.anchor); }).catch(() => {});
  }
}
App.closeBook = () => closeBook();
App.bookNext = () => bookTurn(1);
App.bookPrev = () => bookTurn(-1);
App.bookJump = (v) => {
  const bk = ui.book;
  if (!bk.open) return;
  const idx = parseInt(v, 10);
  if (isNaN(idx)) return;
  bookGoTo(idx);
};
App.bookFont = (d) => {
  const bk = ui.book;
  if (!bk.open) return;
  const next = Math.max(14, Math.min(26, ui.fontSize + d));
  if (next === ui.fontSize) return;
  ui.fontSize = next;
  applyTheme();
  S.saveSettings({ fontSize: ui.fontSize });
  bookPaginate(bk.anchor);
};

App.moveScene = async (chapterId, sceneId, delta) => {
  const ch = S.findChapter(ui.novel, chapterId);
  if (!ch) return;
  const i = ch.scenes.findIndex(s => s.id === sceneId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ch.scenes.length) return;
  const [moved] = ch.scenes.splice(i, 1);
  ch.scenes.splice(j, 0, moved);
  await S.saveNovel(ui.novel, { immediate: true });
  renderAll();
};

/* ---------- public library (mixed general + 18+) ----------
   The shared catalogue lives in the generator's server-plugin state (just the listing index);
   each published book's prose lives in a permanent upload file the index points at. General
   titles are open to every reader; 18+ titles are gated by the two self-declared checks
   (adult opt-in + per-session age confirmation — a page cannot verify age). Publishing or
   unpublishing requires a dev-proved connection (socket.proveDev()), and the server
   re-checks conn.isDev in every privileged handler. */

// One lazily-created socket for the whole page load; proveDev() must be called on the very
// socket that then publishes, so callers that need dev rights keep and reuse this reference.
let libSocket = null;
async function libSocketOpen() {
  if (libSocket) {
    try { await libSocket.opened; libSocket._ensOpen = true; return libSocket; }
    catch (e) { libSocket = null; }
  }
  const s = root.createServerSocket();
  libSocket = s;
  s.addEventListener("close", () => { s._ensOpen = false; if (libSocket === s) libSocket = null; });
  await s.opened;
  s._ensOpen = true;
  return s;
}
async function libRpc(method, data) {
  const s = await libSocketOpen();
  return JSON.parse(String(await s.rpc[method](data == null ? "" : data)));
}
async function libEnsureDev() {
  if (ui.pub.isDev === true) return true;
  try {
    const s = await libSocketOpen();
    ui.pub.isDev = await s.proveDev().catch(() => false);
  } catch (e) { ui.pub.isDev = false; }
  return ui.pub.isDev === true;
}

function pubSlugFor(novel) {
  return ("pub-" + String((novel && novel.id) || "novel")).toLowerCase()
    .replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
}

// The public payload: prose and listing facts only — no cast sheets, beats, director notes,
// memories, versions, illustrations or gallery leave this browser.
function buildPublicPayload(novel) {
  const chapters = [];
  for (const ch of novel.chapters) {
    const scenes = [];
    ch.scenes.forEach((sc, si) => {
      if (!sc.text || !sc.text.trim()) return;
      scenes.push({
        title: String(sc.title || "").trim() || `Episode ${si + 1}`,
        titleEdited: !!sc.titleEdited,
        text: String(sc.text),
      });
    });
    if (scenes.length) chapters.push({ number: ch.number, title: chapterCustomTitle(ch), scenes });
  }
  return {
    v: 1, kind: "ens-public-novel",
    title: novel.title || "Untitled",
    genre: (novel.bible && novel.bible.genre) || "",
    tone: (novel.bible && novel.bible.tone) || "",
    premise: (novel.bible && novel.bible.premise) || "",
    mode: novelModeUi(novel),
    words: S.novelWordCount(novel),
    chapters,
  };
}

function publicLibraryHtml() {
  if (ui.pub.loading && ui.pub.books == null) {
    return `<div class="pub-state"><span class="spinner"></span> Loading the public library…</div>`;
  }
  if (ui.pub.error && ui.pub.books == null) {
    return `<div class="pub-gate">
      <h2>The library couldn&rsquo;t be reached</h2>
      <p>${esc(ui.pub.error)}</p>
      <button class="btn primary" onclick="App.pubRefresh()">Try again</button>
      <p class="fineprint">The public library needs the generator to be open on perchance.org.</p>
    </div>`;
  }
  const books = ui.pub.books || [];
  const unlocked = pubAdultUnlocked();
  const generalBooks = books.filter(b => pubBookMode(b) === "general");
  const adultBooks = books.filter(b => pubIsAdultBook(b));
  const hiddenAdultCount = unlocked ? 0 : adultBooks.length;
  const wantedFilter = ui.pub.filter === "general" || ui.pub.filter === "erotic" ? ui.pub.filter : "all";
  const filter = !unlocked && wantedFilter === "erotic" ? "all" : wantedFilter;
  const visibleBooks = books.filter(b => pubCanReadBook(b) && (filter === "all" || pubBookMode(b) === filter));
  const footnoteHtml = `<p class="fineprint pub-footnote">General novels are open to every reader. 18+ titles stay locked until a visitor opts into 18+ features and confirms they are 18 or older; a web page cannot verify age. Only this generator's owner/editors can post or remove listings — everyone else can read. Report a listing to the studio owner to have it removed.</p>`;
  const filterChip = (id, label, count, locked = false) => `<button class="chip ${filter === id ? "active" : ""}" ${locked ? "disabled aria-disabled=\"true\"" : ""} onclick="App.pubSetFilter('${id}')">${label}${count == null ? "" : ` <span class="chip-dot"></span>${count}`}</button>`;
  const filtersHtml = `<div class="chips pub-filters" role="group" aria-label="Filter public novels">${filterChip("all", "All novels", unlocked ? books.length : generalBooks.length)}${filterChip("general", "General", generalBooks.length)}${filterChip("erotic", unlocked ? "18+" : "🔒 18+", unlocked ? adultBooks.length : null, !unlocked)}</div>`;
  const lockedHtml = hiddenAdultCount ? `<div class="pub-locked" role="note">
      <div class="pub-locked-badge" aria-hidden="true">18+</div>
      <div class="pub-locked-text"><strong>${hiddenAdultCount} 18+ title${hiddenAdultCount === 1 ? "" : "s"} locked</strong><span>General novels remain open to everyone. ${adultEnabled() ? "Confirm you are 18 or older to reveal the adult shelf." : "Opt into 18+ features first, then confirm your age to reveal the adult shelf."} This page cannot verify age.</span></div>
      ${adultEnabled() ? `<button class="btn primary small" onclick="App.pubConfirmAge()">I'm 18 or older — show 18+ titles</button>` : `<button class="btn primary small" onclick="App.enableAdultFeatures()">I'm 18+ — show 18+ features</button>`}
    </div>` : "";
  if (!books.length) {
    return `<div class="lib-section">
      <div class="lib-section-head"><h2 class="lib-section-title">Public library<span class="lib-section-count">0 novels</span></h2></div>
      <p class="muted pub-intro">General novels and the 18+ shelf posted from this studio.</p>
      <div class="pub-state pub-empty">
        <div class="pub-gate-badge muted-badge" aria-hidden="true">📚</div>
        <h2>No novels posted yet</h2>
        <p class="muted">The shelves are empty. ${ui.pub.isDev ? "Open any novel in the studio and choose <strong>Publish to public library</strong> (Export menu or ⋯ menu) to post it here." : "Check back once something has been posted."}</p>
      </div>
      ${footnoteHtml}
    </div>`;
  }
  if (!visibleBooks.length) {
    const msg = filter === "general" ? "No general novels have been posted yet." : filter === "erotic" ? "No 18+ novels have been posted yet." : "No general novels have been posted yet — the adult titles are on the locked 18+ shelf.";
    return `<div class="lib-section">
      <div class="lib-section-head"><h2 class="lib-section-title">Public library<span class="lib-section-count">0 shown</span></h2></div>
      <p class="muted pub-intro">General novels and the 18+ shelf posted from this studio.</p>
      ${filtersHtml}
      ${lockedHtml}
      <div class="pub-state pub-empty"><h2>Nothing on this shelf yet</h2><p class="muted">${msg}</p></div>
      ${footnoteHtml}
    </div>`;
  }
  const localIds = new Set(S.getIndex().map(e => e.id));
  const cards = visibleBooks.map(b => {
    const mode = pubBookMode(b);
    const mine = b.src && localIds.has(b.src);
    return `<article class="pub-card">
      <div class="pub-card-band">${modeBadge(b)}${mine ? `<span class="pub-your">Your listing</span>` : ""}</div>
      <h3 class="pub-card-title">${esc(b.title || "Untitled")}</h3>
      <p class="pub-card-meta">${esc([b.genre, b.tone].filter(Boolean).join(" · ") || (mode === "general" ? "General fiction" : "Adult fiction"))}</p>
      ${b.premise ? `<p class="pub-card-premise">${esc(b.premise)}</p>` : ""}
      <p class="pub-card-stats">${(b.chapters || 0).toLocaleString()} chapter${b.chapters === 1 ? "" : "s"} · ${(b.words || 0).toLocaleString()} words${b.updatedAt ? ` · posted ${new Date(b.updatedAt).toLocaleDateString()}` : ""}</p>
      <div class="pub-card-actions">
        <button class="btn primary small" onclick="App.pubRead('${esc(b.slug)}')">Read</button>
        ${ui.pub.isDev ? `<button class="btn ghost small danger-text" onclick="App.doUnpublish('${esc(b.slug)}')">Unpublish</button>` : ""}
      </div>
    </article>`;
  }).join("");
  return `<div class="lib-section">
    <div class="lib-section-head"><h2 class="lib-section-title">Public library<span class="lib-section-count">${visibleBooks.length} novel${visibleBooks.length === 1 ? "" : "s"}</span></h2></div>
    <p class="muted pub-intro">General novels and the 18+ shelf posted from this studio. General titles are open to everyone; 18+ titles appear after the self-declared adult confirmation.</p>
    ${filtersHtml}
    ${lockedHtml}
    <div class="pub-grid">${cards}</div>
    ${footnoteHtml}
  </div>`;
}

function publicReaderHtml() {
  const r = ui.pub.reading;
  const meta = r.meta, data = r.data;
  const ep = r.eps[ui.pub.ep] || r.eps[0];
  const crumbCh = `Chapter ${ep.ch.number}${ep.ch.title ? " · " + esc(ep.ch.title) : ""}`;
  let gi = 0;
  const toc = data.chapters.map(ch => `
    <div class="pub-toc-ch">${esc(crumbChOf(ch))}</div>
    ${ch.scenes.map(sc => {
      const i = gi++;
      return `<button class="pub-toc-ep ${i === ui.pub.ep ? "active" : ""}" onclick="App.pubSetEp(${i})" aria-current="${i === ui.pub.ep}">${esc(sc.title || `Episode ${i + 1}`)}</button>`;
    }).join("")}`).join("");
  function crumbChOf(ch) { return `Chapter ${ch.number}${ch.title ? " · " + ch.title : ""}`; }
  return `<div class="pub-reader">
    <div class="pub-reader-head">
      <button class="btn ghost small" onclick="App.pubBack()">← Public library</button>
      <div class="pub-reader-titles">
        <h1>${esc(data.title || meta.title || "Untitled")}</h1>
        <p class="muted small">${esc([data.genre || meta.genre, data.tone || meta.tone].filter(Boolean).join(" · ") || (data.mode === "general" ? "General fiction" : "Adult fiction"))} · ${data.mode === "general" ? "General" : "Adults 18+"} · ${(data.words || meta.words || 0).toLocaleString()} words · episode ${ui.pub.ep + 1} of ${r.eps.length}</p>
      </div>
      <button class="btn primary small" onclick="App.pubReadAsBook()" title="Read this book page by page (Esc leaves)">📖 Read as book</button>
    </div>
    <div class="pub-reader-body">
      <aside class="pub-toc" aria-label="Contents">${toc}</aside>
      <div class="pub-prose-col">
        <div class="pub-prose-head">
          <span class="pub-crumb">${esc(crumbCh)}</span>${openingTagHtml(ep.ch, ep.sc)}
          <h2>${esc(ep.sc.title || "")}</h2>
        </div>
        <article class="reader">${renderProse(ep.sc.text)}</article>
        <div class="pub-epnav">
          <button class="btn ghost" onclick="App.pubSetEp(ui.pub.ep-1)" ${ui.pub.ep <= 0 ? "disabled" : ""}>‹ Previous episode</button>
          <button class="btn ghost" onclick="App.pubSetEp(ui.pub.ep+1)" ${ui.pub.ep >= r.eps.length - 1 ? "disabled" : ""}>Next episode ›</button>
        </div>
      </div>
    </div>
  </div>`;
}

App.libSetTab = (t) => {
  ui.libTab = SHOW_PUBLIC_LIBRARY && t === "public" ? "public" : "mine";
  if (ui.libTab !== "public") ui.pub.reading = null;
  renderStage();
  if (ui.libTab === "public" && ui.pub.books == null && !ui.pub.loading) App.pubRefresh();
  else if (ui.libTab === "public") libEnsureDev().then(() => { if (ui.libTab === "public" && ui.mode === "library" && !ui.pub.reading) renderStage(); }).catch(() => {});
};
App.pubSetFilter = (f) => {
  ui.pub.filter = f === "general" || f === "erotic" ? f : "all";
  if (ui.pub.filter === "erotic" && !pubAdultUnlocked()) ui.pub.filter = "all";
  renderStage();
};
App.pubConfirmAge = () => {
  pubSetAgeConfirmed();
  renderStage();
  App.pubRefresh();
};
App.pubRefresh = async () => {
  if (ui.pub.loading) return;
  ui.pub.loading = true;
  ui.pub.error = "";
  if (ui.mode === "library" && ui.libTab === "public" && !ui.pub.reading) renderStage();
  try {
    const r = await libRpc("list", "");
    ui.pub.books = Array.isArray(r.books) ? r.books : [];
  } catch (e) {
    ui.pub.error = "Could not load the library right now.";
    if (ui.pub.books == null) ui.pub.books = null;
  } finally {
    ui.pub.loading = false;
  }
  if (ui.mode === "library") renderStage();
  libEnsureDev().then(() => { if (ui.mode === "library" && ui.libTab === "public" && !ui.pub.reading) renderStage(); }).catch(() => {});
};
App.pubBack = () => { ui.pub.reading = null; renderStage(); };
App.pubSetEp = (i) => {
  const r = ui.pub.reading;
  if (!r) return;
  ui.pub.ep = Math.max(0, Math.min(r.eps.length - 1, i | 0));
  renderStage();
  const scroller = document.querySelector(".stage-scroll");
  if (scroller) scroller.scrollTop = 0;
};
App.pubRead = async (slug) => {
  const book = (ui.pub.books || []).find(b => b.slug === slug);
  if (book && !pubCanReadBook(book)) {
    ui.libTab = "public"; ui.pub.filter = "all"; ui.pub.reading = null; renderStage();
    return toast("18+ titles are locked until 18+ features are on and you confirm you are 18 or older.");
  }
  if (!book) return toast("That listing is no longer in the library.");
  busy(true, "opening the book…");
  try {
    const res = await fetch(book.url, { cache: "no-store" });
    if (!res.ok) throw new Error("the book file answered HTTP " + res.status);
    const text = await res.text();
    if (text.length > 5 * 1024 * 1024) throw new Error("this book file is too large to open");
    const raw = JSON.parse(text);
    if (!raw || raw.kind !== "ens-public-novel" || !Array.isArray(raw.chapters)) throw new Error("that file is not a Novel Studio book");
    const chapters = raw.chapters.map(ch => ({
      number: ch.number || 1,
      title: String(ch.title || ""),
      scenes: (Array.isArray(ch.scenes) ? ch.scenes : [])
        .filter(s => s && typeof s.text === "string" && s.text.trim())
        .map(s => ({ title: String(s.title || ""), titleEdited: !!s.titleEdited, text: String(s.text) })),
    })).filter(ch => ch.scenes.length);
    const eps = [];
    chapters.forEach(ch => ch.scenes.forEach(sc => eps.push({ ch, sc })));
    if (!eps.length) throw new Error("no written episodes in this book");
    const data = {
      title: String(raw.title || book.title || "Untitled"),
      genre: String(raw.genre || ""), tone: String(raw.tone || ""), premise: String(raw.premise || ""),
      mode: pubBookMode(book),
      words: S.novelWordCount({ chapters }), chapters,
    };
    ui.pub.reading = { meta: book, data, eps };
    ui.pub.ep = 0;
    renderStage();
    const scroller = document.querySelector(".stage-scroll");
    if (scroller) scroller.scrollTop = 0;
  } catch (e) {
    toast("Could not open this book: " + (e && e.message ? e.message : e));
  } finally {
    busy(false);
  }
};
App.pubReadAsBook = () => {
  const r = ui.pub.reading;
  if (!r) return;
  if (!pubCanReadBook({ mode: r.data.mode })) return toast("18+ titles are locked until 18+ features are on and you confirm you are 18 or older.");
  openBookFor({
    id: "pub-" + r.meta.slug,
    title: r.data.title,
    mode: r.data.mode === "general" ? "general" : "erotic",
    bible: { genre: r.data.genre || r.meta.genre || "", tone: r.data.tone || r.meta.tone || "", premise: r.data.premise || r.meta.premise || "" },
    chapters: r.data.chapters,
  });
};

App.openPublishDialog = async () => {
  const novel = ui.novel;
  const adult = isAdultMode(novel);
  if (!novel || ui.mode !== "studio") return toast("Open a novel first.");
  if (adult && !adultEnabled()) return toast("Turn 18+ features on first (on the library screen).");
  if (ui.busy) return toast("Wait for the current task to finish first.");
  const payload = buildPublicPayload(novel);
  if (!payload.chapters.length) return toast("Nothing written yet — write an episode first, then publish it.");
  const slug = pubSlugFor(novel);
  let existing = null;
  try {
    const s = await libSocketOpen();
    if (!(await s.proveDev().catch(() => false))) {
      return toast("Only this generator's owner can publish. Open this page on perchance.org while logged in as the owner (or with the edit password), then try again.");
    }
    ui.pub.isDev = true;
    try {
      const r = JSON.parse(String(await s.rpc.list("")));
      existing = (r.books || []).find(b => b.slug === slug) || null;
    } catch (e) {}
  } catch (e) {
    return toast("Could not reach the library server: " + (e && e.message ? e.message : e));
  }
  const bytes = new Blob([JSON.stringify(payload)]).size;
  const epCount = payload.chapters.reduce((a, ch) => a + ch.scenes.length, 0);
  openModal({
    title: existing ? "Update the public listing" : adult ? "Publish to the public 18+ shelf" : "Publish to the public library", icon: adult ? "🌹" : "📚", wide: true,
    body: `
      <p><strong>${esc(payload.title || "Untitled")}</strong> will be posted to the shared public library on this generator. ${adult ? "As an 18+ novel, it will stay on the locked adult shelf until readers opt into 18+ features and confirm they are 18 or older." : "As a general novel, it will be open to every reader."}</p>
      <ul class="pub-inc">
        <li>${payload.chapters.length} chapter${payload.chapters.length === 1 ? "" : "s"} · ${epCount} written episode${epCount === 1 ? "" : "s"} · ${payload.words.toLocaleString()} words (${fmtBytes(bytes)})</li>
        <li>Included: title, genre/tone, premise and the episode prose.</li>
        <li>Type: ${adult ? "<strong>18+</strong>" : "<strong>General</strong>"}</li>
        <li><strong>Not</strong> included: cast sheets, beats/director notes, memories, version history, illustrations or gallery pictures — none of those are posted publicly.</li>
      </ul>
      <p class="fineprint">Publishing uploads this prose file to Perchance's upload service and adds it to the public catalogue; anyone who can open this generator can read it${adult ? " once they have passed the 18+ confirmation" : ""}, and anyone given the direct file link can open the file itself. Only this generator's owner/editors can post or unpublish listings. ${existing ? "Publishing again replaces this listing with the novel as it is now (the old file stays reachable by its direct link)." : ""} You can unpublish from the public library tab at any time — that removes it from the shelves.</p>`,
    footer: `${existing ? `<button class="btn ghost danger-text" onclick="App.closeModal(); App.doUnpublish('${esc(slug)}')">Unpublish</button>` : `<button class="btn ghost" onclick="App.closeModal()">Cancel</button>`}
      <button class="btn primary" onclick="App.doPublish()">${existing ? "Update listing" : "Publish to the library"}</button>`,
  });
};
App.doPublish = async () => {
  const novel = ui.novel;
  if (!novel || ui.busy) return;
  busy(true, "publishing to the public library…");
  try {
    const s = await libSocketOpen();
    if (!(await s.proveDev().catch(() => false))) throw new Error("only this generator's owner can publish (logged in as its editor on perchance.org)");
    ui.pub.isDev = true;
    const payload = buildPublicPayload(novel);
    if (!payload.chapters.length) throw new Error("nothing written yet");
    const json = JSON.stringify(payload);
    const bytes = new Blob([json]).size;
    if (bytes > 4 * 1024 * 1024) throw new Error(`this novel is ${fmtBytes(bytes)} — the publish limit is 4 MB, so it cannot be posted whole`);
    const up = await root.uploadPlugin(json);
    if (up.error || !up.url) throw new Error("the upload failed" + (up.error ? ` (${up.error})` : ""));
    const slug = pubSlugFor(novel);
    try { await root.kv.ensPubLinks.set(slug, { deletionUrl: up.deletionUrl || "", at: Date.now() }); } catch (e) {}
    const rec = {
      slug, src: String(novel.id || ""),
      mode: payload.mode === "general" ? "general" : "erotic",
      title: payload.title, genre: payload.genre, tone: payload.tone, premise: payload.premise,
      url: up.url, chapters: payload.chapters.length, words: payload.words, updatedAt: Date.now(),
    };
    const r = JSON.parse(String(await s.rpc.publish(JSON.stringify(rec))));
    if (!r.ok) throw new Error("the server refused the listing");
    ui.pub.books = null;
    closeModal();
    toast(payload.mode === "general" ? "Published 📚 Readers can find it under “Public library” on the library screen." : "Published 🌹 Readers can find it on the 18+ shelf under “Public library” (after the adult confirmation).");
  } catch (e) {
    toast("Could not publish: " + (e && e.message ? e.message : e));
  } finally {
    busy(false);
  }
};
App.doUnpublish = async (slug) => {
  if (ui.busy) return toast("Wait for the current task to finish first.");
  if (!(await confirmDialog("Remove this novel from the public library? Readers will no longer find it on the shelves. (Direct links already shared may still open the file.)", { danger: true, yes: "Unpublish" }))) return;
  busy(true, "removing from the public library…");
  try {
    const s = await libSocketOpen();
    if (!(await s.proveDev().catch(() => false))) throw new Error("only this generator's owner can unpublish");
    ui.pub.isDev = true;
    const r = JSON.parse(String(await s.rpc.unpublish(JSON.stringify({ slug }))));
    if (!r.ok) throw new Error("the server refused");
    // Best effort: delete the uploaded book file too (works within 3 days of its upload,
    // using the link saved on the owner's browser at publish time).
    try {
      const saved = await root.kv.ensPubLinks.get(slug);
      if (saved && saved.deletionUrl) await fetch(saved.deletionUrl).then(x => x.json()).catch(() => {});
      await root.kv.ensPubLinks.delete(slug);
    } catch (e) {}
    ui.pub.books = (ui.pub.books || []).filter(b => b.slug !== slug);
    if (ui.pub.reading && ui.pub.reading.meta.slug === slug) ui.pub.reading = null;
    closeModal();
    toast("Removed from the public library.");
    if (ui.mode === "library") renderStage();
  } catch (e) {
    toast("Could not unpublish: " + (e && e.message ? e.message : e));
  } finally {
    busy(false);
  }
};

/* ---------- chapter planner ---------- */

App.openChapterPlanner = (chapterId) => {
  const n = ui.novel; if (!n) return;
  const ch = S.findChapter(n, chapterId) || S.currentChapter(n);
  if (!ch) return;
  syncDirector();
  const existing = ch.scenes.filter(s => s.beat || s.text);
  openModal({
    title: `✨ Plan chapter ${ch.number}`,
    icon: "☰",
    wide: true,
    body: `
      <label class="field"><span>Chapter goal</span><textarea id="planGoal" rows="3" placeholder="What this chapter must accomplish — plot, emotion, what changes by its end. Leave blank and the planner derives one from the story so far.">${esc(ch.goal || "")}</textarea></label>
      <div class="grid2">
        <label class="field"><span>New episodes to plan</span><input id="planCount" type="number" inputmode="numeric" min="1" max="20" value="${esc(n.bible.scenesPerChapter || 6)}"></label>
      </div>
      <p class="fineprint">The planner writes <strong>beats only</strong> — no prose. You review and edit every beat before anything is added, and planned episodes are appended after the ${existing.length} episode${existing.length === 1 ? "" : "s"} already in this chapter. Writing them still happens one episode at a time with ✒ Write episode.</p>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" id="planGenBtn" onclick="App.doGeneratePlan('${ch.id}')">✨ Generate plan</button>`,
  });
};

function planItemHtml(it, i) {
  const purposeOpts = SCENE_PURPOSES.map(p => ({ value: p, label: p || "Let the beat decide" }));
  return `<div class="plan-item">
    <div class="plan-item-head">
      <label class="check plan-check"><input type="checkbox" class="plan-include" checked> Episode</label>
      <input class="plan-title" type="text" maxlength="80" value="${esc(it.title || "")}" placeholder="Episode title (optional)">
    </div>
    <textarea class="plan-beat" rows="4" placeholder="The beat — what happens, how it escalates, how it ends">${esc(it.beat || "")}</textarea>
    <div class="grid2 plan-item-meta">
      <label class="field"><span>Purpose</span><select class="plan-purpose">${options(purposeOpts, it.purpose || "", { valueKey: "value", labelKey: "label" })}</select></label>
      <label class="field"><span>Location</span><input type="text" class="plan-location" value="${esc(it.location || "")}" placeholder="optional"></label>
      <label class="field"><span>Who's present (comma-separated cast names)</span><input type="text" class="plan-present" value="${esc((it.present || []).join(", "))}" placeholder="optional"></label>
      <label class="field"><span>Mood</span><input type="text" class="plan-mood" value="${esc(it.mood || "")}" placeholder="optional"></label>
    </div>
  </div>`;
}

App.doGeneratePlan = async (chapterId) => {
  const n = ui.novel; if (!n) return;
  const ch = S.findChapter(n, chapterId) || S.currentChapter(n);
  if (!ch) return;
  const goal = kvInputs("planGoal");
  const count = Math.max(1, Math.min(20, parseInt(kvInputs("planCount"), 10) || 6));
  const btn = $("planGenBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Planning…"; }
  busy(true, `planning chapter ${ch.number}…`);
  let items = [];
  try { items = await G.planChapter({ novel: n, chapter: ch, goal, count }); } catch (e) { console.warn(e); }
  busy(false);
  if (btn && !btn.isConnected) return;
  if (!items.length) {
    toast("The planner came back empty — try again, or shorten the goal.");
    if (btn) { btn.disabled = false; btn.textContent = "✨ Generate plan"; }
    return;
  }
  ui.planDraft = { novel: n, chapterId: ch.id, goal, items };
  openModal({
    title: `✨ Chapter ${ch.number} — planned episodes`,
    icon: "☰",
    wide: true,
    body: `
      <p class="muted small">Edit anything, untick what you don't want, then add them to the chapter. Purposes and present-cast are pre-filled${isGeneral(n) ? "" : " (present names matched against your cast)"} and can be changed per episode in the Director.</p>
      ${items.map((it, i) => planItemHtml(it, i)).join("")}`,
    footer: `<button class="btn ghost" onclick="App.openChapterPlanner('${ch.id}')">← Plan settings</button><button class="btn primary" onclick="App.addPlannedScenes()">Add selected episodes</button>`,
  });
};

App.addPlannedScenes = async () => {
  const draft = ui.planDraft;
  const n = ui.novel;
  if (!draft || draft.novel !== n) return App.closeModal();
  const ch = S.findChapter(n, draft.chapterId);
  if (!ch) return App.closeModal();
  const val = (card, cls) => { const el = card.querySelector(cls); return el ? el.value : ""; };
  const planned = [];
  for (const card of document.querySelectorAll(".plan-item")) {
    const inc = card.querySelector(".plan-include");
    if (inc && !inc.checked) continue;
    const beat = val(card, ".plan-beat").trim();
    if (!beat) continue;
    const presentIds = val(card, ".plan-present").split(",").map(s => s.trim()).filter(Boolean)
      .map(name => S.charByName(n, name)).filter(Boolean).map(c => c.id);
    const director = {};
    const purpose = val(card, ".plan-purpose"); if (purpose) director.purpose = purpose;
    const location = val(card, ".plan-location").trim(); if (location) director.location = location;
    const mood = val(card, ".plan-mood").trim(); if (mood) director.mood = mood;
    const title = val(card, ".plan-title").trim();
    planned.push(S.createScene({ beat, title, titleEdited: !!title, presentIds: [...new Set(presentIds)], director }));
  }
  if (!planned.length) return toast("Nothing selected to add.");
  const plannedCount = planned.length;
  let firstAddedId = null;
  // A chapter created fresh holds one blank placeholder scene — reuse it for the first planned scene.
  if (ch.scenes.length === 1 && !ch.scenes[0].text && !ch.scenes[0].beat) {
    const first = planned.shift();
    first.id = ch.scenes[0].id;
    ch.scenes[0] = first;
    firstAddedId = first.id;
  }
  if (!firstAddedId && planned.length) firstAddedId = planned[0].id;
  ch.goal = draft.goal;
  ch.scenes.push(...planned);
  n.lastChapterId = ch.id;
  n.lastSceneId = firstAddedId || ch.scenes[0].id;
  loadDirector(ch.scenes.find(s => s.id === n.lastSceneId) || null);
  ui.planDraft = null;
  await S.saveNovel(n, { immediate: true });
  App.closeModal();
  ui.view = "outline";
  renderAll();
  toast(`Added ${plannedCount} episode${plannedCount === 1 ? "" : "s"} to chapter ${ch.number} — open one and press ✒ Write episode.`);
};

/* ---------- arc brainstormer (writer's multi-chapter thinking tool) ---------- */

App.arcTypeChanged = (value) => {
  const t = arcTemplate(value);
  const sel = $("arcStage");
  if (sel) sel.innerHTML = options(t.stages, (t.stages[t.start || 0] || {}).value || "", { valueKey: "value", labelKey: "label" });
  const lad = $("arcLadder");
  if (lad) lad.textContent = `${t.label} ladder: ${t.stages.map(s => s.label).join(" → ")}.`;
};

App.openArcBrainstormer = () => {
  const n = ui.novel; if (!n) return;
  if (n.chapters.length >= n.bible.maxChapters) return toast(`Maximum ${n.bible.maxChapters} chapters reached — free a chapter slot first.`);
  syncDirector();
  const pov = (n.characters || []).find(c => c.id === n.bible.povCharacterId) || (n.characters || []).find(c => c.protagonist) || (n.characters || [])[0];
  const targetOpts = (n.characters || []).map(c => ({ value: c.name, label: c.name + (c.role ? ` — ${c.role}` : "") }));
  const driverOpts = [{ value: "", label: "As established in the story so far" },
    ...(n.characters || []).filter(c => !pov || c.id !== pov.id).map(c => ({ value: c.name, label: c.name + (c.role ? ` — ${c.role}` : "") }))];
  const remaining = Math.max(1, n.bible.maxChapters - n.chapters.length);
  const defaultType = isErotic(n) ? "corruption" : isDark(n) ? "mystery" : "mystery";
  const dt = arcTemplate(defaultType);
  const defaultStage = (dt.stages[dt.start || 0] || {}).value || "";
  openModal({
    title: "🌀 Arc brainstormer",
    icon: "☰",
    wide: true,
    body: `
      <p class="muted small">A writer's thinking tool: <strong>brainstorm a whole arc over several new chapters</strong> — pick its shape, who it follows, what drives it, and where they already are. Each chapter gets its own stage, its own turn, and editable episode beats you approve before anything is added.</p>
      <div class="grid2">
        <label class="field"><span>Arc shape</span><select id="arcType" onchange="App.arcTypeChanged(this.value)">${options(ARC_TEMPLATES.map(t => ({ value: t.value, label: t.label })), defaultType, { valueKey: "value", labelKey: "label" })}</select></label>
        <label class="field"><span>Who the arc follows (focal character)</span><select id="arcTarget">${options(targetOpts, pov ? pov.name : "", { valueKey: "value", labelKey: "label" })}</select></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Driving force / counterpart</span><select id="arcCorrupter">${options(driverOpts, "", { valueKey: "value", labelKey: "label" })}</select></label>
        <label class="field"><span>Where they already are (starting stage)</span><select id="arcStage">${options(dt.stages, defaultStage, { valueKey: "value", labelKey: "label" })}</select></label>
      </div>
      <label class="field"><span>…or describe the driving force in your own words</span><input id="arcCorrupterText" type="text" maxlength="160" placeholder="e.g. a rival's campaign · a deadline closing in · two people dancing around a confession · scheduled phone calls from a voice she can't shake"></label>
      <div class="grid2">
        <label class="field"><span>New chapters to plan</span><input id="arcChapterCount" type="number" inputmode="numeric" min="1" max="5" value="${Math.min(4, remaining)}"></label>
        <label class="field"><span>Episodes per chapter</span><input id="arcSceneCount" type="number" inputmode="numeric" min="2" max="8" value="5"></label>
      </div>
      <label class="field"><span>Flavour — how it unfolds (optional)</span><textarea id="arcFlavour" rows="3" placeholder="e.g. scheduled calls she starts dressing for; recordings played back to her; a slow-burn almost-moment derailed by a secret; clues that turn personal; public triumphs with private costs; triumphs that curdle…"></textarea></label>
      <label class="field"><span>Where it ends up (optional)</span><textarea id="arcEndState" rows="2" placeholder="e.g. by the last chapter she is waiting by the phone and hiding the routine perfectly — or: she tells the truth, loses everything, and rebuilds on new terms"></textarea></label>
      <p class="fineprint"><span id="arcLadder">${esc(dt.label)} ladder: ${dt.stages.map(s => esc(s.label)).join(" → ")}.</span> Planning is <strong>beats only</strong> — you review and edit every chapter goal, turn and beat before anything is added, and the arc is appended as new chapters after chapter ${n.chapters.length}. Planning sends your bible, cast and story memory to the text model, like the other ✨ AI tools here.${isErotic(n) ? " In this novel, beats are staged by intent: coercion as threat, only voluntary desire as erotic." : ""}</p>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" id="arcGenBtn" onclick="App.doGenerateArcBrainstorm()">🌀 Brainstorm arc</button>`,
  });
};
/* Back-compatible alias (the tool began as a corruption-arc planner). */
App.openCorruptionArc = App.openArcBrainstormer;

function arcEpisodeHtml(it) {
  const purposeOpts = SCENE_PURPOSES.map(p => ({ value: p, label: p || "Let the beat decide" }));
  const intentOpts = isGeneral(ui.novel)
    ? [{ value: "", label: "Let the writer decide" }, { value: "non-erotic", label: "Non-erotic — no sex staged" }]
    : isDark(ui.novel)
      ? [{ value: "", label: "Let the writer decide" }, { value: "threat", label: "Threat — frightened/coerced, never aroused" }, { value: "non-erotic", label: "Non-erotic — no sex staged" }]
      : [
          { value: "", label: "Let the writer decide" },
          { value: "threat", label: "Threat — frightened/coerced, never aroused" },
          { value: "non-erotic", label: "Non-erotic — no sex staged" },
          { value: "erotic", label: "Erotic — willing, present desire" },
        ];
  return `<div class="plan-item">
    <div class="plan-item-head">
      <label class="check plan-check"><input type="checkbox" class="plan-include" checked> Episode</label>
      <input class="plan-title" type="text" maxlength="80" value="${esc(it.title || "")}" placeholder="Episode title (optional)">
    </div>
    <textarea class="plan-beat" rows="4" placeholder="The beat — what happens, how it escalates, how it ends">${esc(it.beat || "")}</textarea>
    <div class="grid2 plan-item-meta">
      <label class="field"><span>Purpose</span><select class="plan-purpose">${options(purposeOpts, it.purpose || "", { valueKey: "value", labelKey: "label" })}</select></label>
      <label class="field"><span>Staging intent</span><select class="plan-intent">${options(intentOpts, it.intent || "", { valueKey: "value", labelKey: "label" })}</select></label>
      <label class="field"><span>Location</span><input type="text" class="plan-location" value="${esc(it.location || "")}" placeholder="optional"></label>
      <label class="field"><span>Who's present (comma-separated cast names)</span><input type="text" class="plan-present" value="${esc((it.present || []).join(", "))}" placeholder="optional"></label>
      <label class="field"><span>Mood</span><input type="text" class="plan-mood" value="${esc(it.mood || "")}" placeholder="optional"></label>
    </div>
  </div>`;
}

function arcChapterHtml(ch, ci, arcType = "corruption") {
  const stageLabel = ch.stage ? arcStageLabel(arcType, ch.stage) : "";
  return `<section class="arc-chapter" data-i="${ci}">
    <div class="arc-ch-head">
      <label class="check plan-check"><input type="checkbox" class="arc-include" checked> Chapter</label>
      <input class="arc-title" type="text" maxlength="80" value="${esc(ch.title || "")}" placeholder="Chapter title (optional)">
      ${stageLabel ? `<span class="tag">${esc(stageLabel)}</span>` : ""}
      ${ch.intentMix ? `<span class="tag">${esc(ch.intentMix)}</span>` : ""}
    </div>
    <label class="field"><span>The turn — what changes in the focal character this chapter</span><textarea class="arc-shift" rows="2">${esc(ch.shift || "")}</textarea></label>
    <label class="field"><span>Chapter goal</span><textarea class="arc-goal" rows="2">${esc(ch.goal || "")}</textarea></label>
    ${ch.episodes.map(it => arcEpisodeHtml(it)).join("")}
  </section>`;
}

App.doGenerateArcBrainstorm = async () => {
  const n = ui.novel; if (!n) return;
  const remaining = Math.max(1, n.bible.maxChapters - n.chapters.length);
  const arcType = kvInputs("arcType") || "corruption";
  const template = arcTemplate(arcType);
  const targetName = kvInputs("arcTarget").trim();
  const corrupterText = kvInputs("arcCorrupterText").trim();
  const corrupter = corrupterText || kvInputs("arcCorrupter").trim();
  const startStage = kvInputs("arcStage") || (template.stages[template.start || 0] || {}).value || "";
  const chapterCount = Math.max(1, Math.min(remaining, parseInt(kvInputs("arcChapterCount"), 10) || 4));
  const scenesPerChapter = Math.max(2, Math.min(8, parseInt(kvInputs("arcSceneCount"), 10) || 5));
  const flavour = kvInputs("arcFlavour").trim();
  const endState = kvInputs("arcEndState").trim();
  const btn = $("arcGenBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Brainstorming…"; }
  busy(true, "brainstorming the arc…");
  let chapters = [];
  try { chapters = await G.planArcBrainstorm({ novel: n, arcType, targetName, corrupter, driver: corrupter, startStage, chapterCount, scenesPerChapter, flavour, endState }); } catch (e) { console.warn(e); }
  busy(false);
  if (btn && !btn.isConnected) return;
  if (!chapters.length) {
    toast("The brainstormer came back empty — try again, or fewer chapters/episodes.");
    if (btn) { btn.disabled = false; btn.textContent = "🌀 Brainstorm arc"; }
    return;
  }
  for (const ch of chapters) {
    const intents = [...new Set(ch.episodes.map(e => e.intent).filter(Boolean))];
    ch.intentMix = intents.length ? intents.join(" · ") : "";
  }
  ui.arcDraft = { novel: n, chapters, targetName, corrupter, startStage, arcType, arcLabel: template.label };
  openModal({
    title: `🌀 ${esc(template.label)} arc — planned chapters`,
    icon: "☰",
    wide: true,
    body: `
      <p class="muted small">Edit anything — titles, turns, goals, beats, staging intents — untick chapters or episodes you don't want, then add the arc. It lands as new chapters after chapter ${n.chapters.length}, each episode's Director notes carrying its stage, turn and intent. Nothing existing is touched.</p>
      ${chapters.map((ch, i) => arcChapterHtml(ch, i, arcType)).join("")}`,
    footer: `<button class="btn ghost" onclick="App.openArcBrainstormer()">← Arc settings</button><button class="btn primary" onclick="App.addArcBrainstorm()">Add arc chapters</button>`,
  });
};
App.doGenerateCorruptionArc = App.doGenerateArcBrainstorm;

App.addArcBrainstorm = async () => {
  const draft = ui.arcDraft;
  const n = ui.novel;
  if (!draft || draft.novel !== n) return App.closeModal();
  const val = (root, cls) => { const el = root.querySelector(cls); return el ? el.value : ""; };
  const newChapters = [];
  let room = Math.max(0, n.bible.maxChapters - n.chapters.length);
  document.querySelectorAll(".arc-chapter").forEach((card) => {
    if (!room) return;
    const inc = card.querySelector(".arc-include");
    if (inc && !inc.checked) return;
    const src = draft.chapters[Number(card.dataset.i)] || {};
    const number = n.chapters.length + newChapters.length + 1;
    const title = val(card, ".arc-title").trim() || `Chapter ${number}`;
    const goal = val(card, ".arc-goal").trim();
    const shift = val(card, ".arc-shift").trim();
    const stageLabel = src.stage ? arcStageLabel(draft.arcType || "corruption", src.stage) : "";
    const scenes = [];
    for (const ep of card.querySelectorAll(".plan-item")) {
      const epInc = ep.querySelector(".plan-include");
      if (epInc && !epInc.checked) continue;
      const beat = val(ep, ".plan-beat").trim();
      if (!beat) continue;
      const presentIds = val(ep, ".plan-present").split(",").map(s => s.trim()).filter(Boolean)
        .map(name => S.charByName(n, name)).filter(Boolean).map(c => c.id);
      const intent = val(ep, ".plan-intent").trim();
      const director = {};
      const purpose = val(ep, ".plan-purpose"); if (purpose) director.purpose = purpose;
      const location = val(ep, ".plan-location").trim(); if (location) director.location = location;
      const mood = val(ep, ".plan-mood").trim(); if (mood) director.mood = mood;
      const notes = [
        stageLabel ? `${draft.arcLabel || "Arc"} arc — ${stageLabel}` : "",
        shift ? `What must turn for ${draft.targetName || "the focal character"} this chapter: ${shift}` : "",
        intent ? `Staging intent: ${intent}` : "",
      ].filter(Boolean).join("\n");
      if (notes) director.notes = notes;
      const epTitle = val(ep, ".plan-title").trim();
      scenes.push(S.createScene({ beat, title: epTitle, titleEdited: !!epTitle, presentIds: [...new Set(presentIds)], director }));
    }
    if (!scenes.length) return;
    newChapters.push(S.createChapter(number, { title, goal, scenes }));
    room--;
  });
  if (!newChapters.length) return toast("Nothing selected to add.");
  const prevLast = n.chapters[n.chapters.length - 1];
  n.chapters.push(...newChapters);
  n.lastChapterId = newChapters[0].id;
  n.lastSceneId = newChapters[0].scenes[0].id;
  loadDirector(newChapters[0].scenes[0]);
  ui.arcDraft = null;
  await S.saveNovel(n, { immediate: true });
  App.closeModal();
  ui.view = "outline";
  renderAll();
  if (prevLast && prevLast.scenes.some(s => s.text)) queueChapterRecap(prevLast, n);
  toast(`Added ${newChapters.length} arc chapter${newChapters.length === 1 ? "" : "s"} — open an episode and press ✒ Write episode.`);
};
App.addCorruptionArc = App.addArcBrainstorm;

/* ---------- world bible ---------- */

App.openWorldEntry = (kind, entryId) => {
  const n = ui.novel; if (!n) return;
  n.world = S.normalizeWorld(n.world);
  const k = WORLD_KINDS.find(x => x.id === kind);
  const e = entryId ? n.world[kind].find(x => x.id === entryId) : null;
  openModal({
    title: e ? `Edit ${k.singular}` : `Add ${k.singular} to the world bible`,
    icon: "🗺",
    body: `
      <label class="field"><span>Name</span><input id="w_name" value="${esc(e ? e.name : "")}" placeholder="e.g. ${esc(kind === "locations" ? "The Salt Road" : kind === "factions" ? "The Ferrymen's Guild" : kind === "items" ? "The Drowned Bell" : kind === "rules" ? "No one crosses at night" : "Tide-mark")}" maxlength="120"></label>
      <label class="field"><span>Description</span><textarea id="w_desc" rows="4" placeholder="${esc(k.hint)} — what is established, once, plainly.">${esc(e ? e.desc : "")}</textarea></label>
      <label class="field"><span>Tags (comma-separated, optional)</span><input id="w_tags" value="${esc(e ? (e.tags || []).join(", ") : "")}" placeholder="e.g. dangerous, northern, forbidden"></label>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" onclick="App.saveWorldEntry('${kind}','${e ? e.id : ""}')">Save</button>`,
    onMount: (r) => { const i = r.querySelector("#w_name"); if (i) focusNoScroll(i); },
  });
};

App.saveWorldEntry = async (kind, entryId) => {
  const n = ui.novel; if (!n) return;
  n.world = S.normalizeWorld(n.world);
  const name = kvInputs("w_name").trim();
  if (!name) return toast("Give it a name first.");
  const data = { name, desc: kvInputs("w_desc").trim(), tags: splitList(kvInputs("w_tags")) };
  if (entryId) {
    const e = n.world[kind].find(x => x.id === entryId);
    if (e) Object.assign(e, data);
  } else {
    n.world[kind].push(S.createWorldEntry(data));
  }
  await S.saveNovel(n, { immediate: true });
  App.closeModal();
  renderAll();
};

App.confirmDeleteWorldEntry = async (kind, entryId) => {
  const n = ui.novel; if (!n) return;
  n.world = S.normalizeWorld(n.world);
  const e = n.world[kind].find(x => x.id === entryId);
  if (!await confirmDialog(`Delete "${e ? e.name : "this entry"}" from the world bible? The author will no longer be told about it.`)) return;
  n.world[kind] = n.world[kind].filter(x => x.id !== entryId);
  await S.saveNovel(n, { immediate: true });
  renderAll();
};

App.suggestWorld = async () => {
  const n = ui.novel; if (!n) return;
  if (ui.busy) return toast("Wait for the current generation to finish first.");
  busy(true, "reading your story for world entries…");
  let data = null;
  try { data = await G.suggestWorldEntries({ novel: n }); } catch (e) { console.warn(e); }
  busy(false);
  if (!data) return toast("No world entries could be extracted — write an episode or two first, then try again.");
  n.world = S.normalizeWorld(n.world);
  const candidates = [];
  for (const kind of WORLD_KINDS) {
    const have = new Set(n.world[kind.id].map(e => e.name.toLowerCase()));
    for (const e of data[kind.id] || []) {
      if (e && e.name && !have.has(e.name.toLowerCase())) {
        have.add(e.name.toLowerCase());
        candidates.push({ kind: kind.id, ...e });
      }
    }
  }
  if (!candidates.length) return toast("Everything already established is already in your world bible.");
  ui.worldSuggestions = candidates;
  const kindLabel = id => (WORLD_KINDS.find(k => k.id === id) || {}).label || id;
  openModal({
    title: "✨ Suggested world entries",
    icon: "🗺",
    wide: true,
    body: `
      <p class="muted small">Extracted from your synopsis, chapter recaps and established facts — nothing invented. Untick anything that doesn't belong.</p>
      ${candidates.map((c, i) => `
      <label class="world-suggest-item">
        <input type="checkbox" class="ws-include" data-i="${i}" checked>
        <span>
          <strong>${esc(c.name)}</strong> <span class="tag">${esc(kindLabel(c.kind))}</span>
          ${c.desc ? `<span class="we-desc">${esc(c.desc)}</span>` : ""}
          ${c.tags && c.tags.length ? `<span class="tagrow">${c.tags.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</span>` : ""}
        </span>
      </label>`).join("")}`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" onclick="App.addSuggestedWorld()">Add selected</button>`,
  });
};

App.addSuggestedWorld = async () => {
  const n = ui.novel;
  const candidates = ui.worldSuggestions || [];
  if (!n || !candidates.length) return App.closeModal();
  n.world = S.normalizeWorld(n.world);
  let added = 0;
  for (const box of document.querySelectorAll(".ws-include:checked")) {
    const c = candidates[Number(box.dataset.i)];
    if (!c) continue;
    n.world[c.kind].push(S.createWorldEntry({ name: c.name, desc: c.desc || "", tags: c.tags || [] }));
    added++;
  }
  ui.worldSuggestions = null;
  await S.saveNovel(n, { immediate: true });
  App.closeModal();
  if (ui.tab !== "world") ui.tab = "world";
  renderAll();
  toast(added ? `Added ${added} world entr${added === 1 ? "y" : "ies"} — edit them any time in the World tab.` : "Nothing selected.");
};

/* ---------- chapters ---------- */

App.openChapterEditor = (id) => {
  const n = ui.novel;
  const ch = id ? S.findChapter(n, id) : S.currentChapter(n);
  if (!ch) return;
  openModal({
    title: `Chapter ${ch.number}`,
    icon: "❖",
    body: `
      <label class="field"><span>Title</span><input id="chEdTitle" value="${esc(ch.title || "")}"></label>
      <label class="field"><span>Goal / arc of this chapter</span><textarea id="chEdGoal" rows="3" placeholder="What this chapter needs to accomplish emotionally and plot-wise.">${esc(ch.goal || "")}</textarea></label>`,
    footer: `<button class="btn ghost danger-text" onclick="App.deleteChapter('${ch.id}')" title="Remove this whole chapter and its episodes">Delete chapter</button><button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" onclick="App.saveChapterEditor('${ch.id}')">Save</button>`,
  });
};
App.saveChapterEditor = async (id) => {
  const ch = S.findChapter(ui.novel, id); if (!ch) return;
  ch.title = ($("chEdTitle") || {}).value || "";
  ch.goal = ($("chEdGoal") || {}).value || "";
  await S.saveNovel(ui.novel, { immediate: true });
  App.closeModal(); renderAll();
};
App.deleteChapter = async (id) => {
  const n = ui.novel; if (!n) return;
  const ch = S.findChapter(n, id); if (!ch) return;
  if (n.chapters.length <= 1) return toast("A novel needs at least one chapter.");
  syncDirector();
  const label = `Chapter ${ch.number}${ch.title ? ` — "${ch.title}"` : ""}`;
  if (!await confirmDialog(`Delete ${label} and all ${ch.scenes.length} of its episode${ch.scenes.length === 1 ? "" : "s"} (including any written prose)? This cannot be undone.`)) return;
  const idx = n.chapters.indexOf(ch);
  n.chapters.splice(idx, 1);
  n.chapters.forEach((c, i) => { c.number = i + 1; });
  ui.closedChapters.delete(ch.id);
  const stillThere = S.findChapter(n, n.lastChapterId);
  if (!stillThere || !stillThere.scenes.some(s => s.id === n.lastSceneId)) {
    const anchor = n.chapters[Math.max(0, idx - 1)] || n.chapters[0];
    n.lastChapterId = anchor.id;
    n.lastSceneId = (anchor.scenes[anchor.scenes.length - 1] || {}).id || "";
    if (anchor.scenes.length) loadDirector(anchor.scenes.find(s => s.id === n.lastSceneId) || anchor.scenes[0]);
  }
  try { TTS.stop(); } catch (e) {}
  await S.saveNovel(n, { immediate: true });
  App.closeModal();
  renderAll();
  toast(`${label} deleted.`);
};

/* ---------- bible ---------- */

function kvInputs(key) { return ($(key) || {}).value || ""; }

App.openBible = () => {
  const n = ui.novel; const b = n.bible;
  const general = isGeneral(n);
  const dark = isDark(n);
  const nonErotic = isNonErotic(n);
  const flavour = flavourOf(n);
  const flavourOptions = FLAVOURS.filter(f => adultEnabled() || f.value === "closed");
  const body = `
    <label class="field"><span>Writing flavour — how the content is written</span>
      <select id="b_flavour" onchange="App.bibleModeHint(this.value)">
        ${options(flavourOptions.map(f => ({ value: f.value, label: f.label, hint: f.hint })), flavour, { valueKey: "value", labelKey: "label", hintKey: "hint" })}
      </select>
    </label>
    <label class="field"><span>Story progression — how the theme moves</span>
      <select id="b_progression">${options(PROGRESSIONS.map(p => ({ value: p.value, label: p.label, hint: p.hint })), b.progression || "none", { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select>
    </label>
    <p class="fineprint mode-warn" id="b_modeWarn" hidden></p>
    <div class="grid2">
      <label class="field"><span>Title</span><input id="b_title" value="${esc(n.title)}"></label>
      <label class="field"><span>Language</span><input id="b_language" value="${esc(b.language)}"></label>
      <label class="field"><span>Genre</span><select id="b_genre">${options(genresFor(n), b.genre)}</select></label>
      <label class="field"><span>Sub-genre / tags</span><input id="b_subgenre" value="${esc(b.subgenre)}" placeholder="e.g. enemies-to-lovers, mafia"></label>
      <label class="field span2"><span>Setting</span><input id="b_setting" value="${esc(b.setting || "")}" placeholder="e.g. a rain-soaked Tokyo neighbourhood, a snowbound cabin, a locked ward"></label>
      <label class="field"><span>When the story unfolds</span><select id="b_storyTime">${options(STORY_TIMES.map(t => ({ value: t.value, label: t.value === "present" ? `Present day (${new Date().getFullYear()})` : t.label, hint: t.hint })), b.storyTime || "present", { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>
      <label class="field"><span>Exact time (detail, optional)</span><input id="b_storyTimeDetail" value="${esc(b.storyTimeDetail || "")}" placeholder="e.g. summer 2026, or 1892, or the third year of the war"></label>
      <label class="field"><span>Tone</span><select id="b_tone">${options(tonesFor(n), b.tone)}</select></label>
      <label class="field"><span>Prose voice</span><select id="b_proseStyle">${options(PROSE_STYLES, b.proseStyle)}</select></label>
      <label class="field"><span>Pacing</span><select id="b_pacing">${options(PACING, b.pacing)}</select></label>
      <label class="field"><span>Tense</span><select id="b_tense">${options(TENSES, b.tense, { valueKey: "value", labelKey: "label" })}</select></label>
      <label class="field"><span>Narration / POV</span><select id="b_povMode">${options(POV_MODES, b.povMode, { valueKey: "value", labelKey: "label" })}</select></label>
      <label class="field"><span>Viewpoint character (first person)</span><select id="b_povCharacterId">
        <option value="">auto (the protagonist)</option>
        ${options(n.characters.map(c => ({ value: c.id, label: c.name })), b.povCharacterId, { valueKey: "value", labelKey: "label" })}
      </select></label>
      <label class="field"><span>Narrator voice reads as</span><input id="b_narratorGender" value="${esc(b.narratorGender)}" placeholder="e.g. female, male, neutral — optional"></label>
      ${nonErotic ? `
      ${general ? `<label class="field"><span>Rating</span><select id="b_rating">${options(RATINGS.map(l => ({ value: l.value, label: l.label, hint: l.hint })), b.rating, { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>` : `<label class="field"><span>Rating</span><input value="Adult (18+) — fixed for Dark novels" disabled></label>`}
      <label class="field"><span>Violence level</span><select id="b_violenceLevel">${options(VIOLENCE_LEVELS.map(l => ({ value: l.value, label: `${l.value} — ${l.label}`, hint: l.hint })), b.violenceLevel, { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>
      <label class="field"><span>Language level</span><select id="b_langLevel">${options(LANG_LEVELS.map(l => ({ value: l.value, label: l.label, hint: l.hint })), b.langLevel, { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>` : `
      <label class="field"><span>Explicitness</span><select id="b_explicitness">${options(EXPLICITNESS_LEVELS.map(l => ({ value: l.value, label: `${l.value} — ${l.label}`, hint: l.hint })), b.explicitness, { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>
      <label class="field"><span>Vocabulary</span><select id="b_vocabLevel">${options(VOCAB_LEVELS.map(l => ({ value: l.value, label: `${l.value} — ${l.label}`, hint: l.hint })), b.vocabLevel, { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>`}
      <label class="field"><span>Episode length min</span><input id="b_sceneMin" type="number" inputmode="numeric" value="${esc(b.sceneMin)}"></label>
      <label class="field"><span>Episode length max</span><input id="b_sceneMax" type="number" inputmode="numeric" value="${esc(b.sceneMax)}"></label>
      <label class="field"><span>Episodes per chapter</span><input id="b_scenesPerChapter" type="number" inputmode="numeric" value="${esc(b.scenesPerChapter)}"></label>
      <label class="field"><span>Max chapters</span><input id="b_maxChapters" type="number" inputmode="numeric" value="${esc(b.maxChapters)}"></label>
      <label class="field"><span>Target novel length (words, 0 = none)</span><input id="b_targetWords" type="number" inputmode="numeric" value="${esc(b.targetWords || 0)}"></label>
      <label class="field span2"><span>Premise / logline</span><textarea id="b_premise" rows="3" placeholder="One or two sentences: who wants what, against what odds, in what world.">${esc(b.premise || "")}</textarea></label>
      <label class="field"><span>Central theme</span><input id="b_theme" value="${esc(b.theme || "")}" placeholder="e.g. found family, the price of power"></label>
      <label class="field"><span>Magic / technology system</span><input id="b_magicTech" value="${esc(b.magicTech || "")}" placeholder="how magic or tech works here, if at all"></label>
      <label class="field span2"><span>World rules — never broken</span><textarea id="b_worldRules" rows="3" placeholder="Geography, history, customs, hard rules of this world…">${esc(b.worldRules || "")}</textarea></label>
      <label class="field span2"><span>Tropes in play</span>${tagPickerHtml({ id: "b_tropes", values: b.tropes || [], presets: TROPE_PRESETS, placeholder: "Type a trope and press Enter, or browse the list…", browseLabel: `Browse ${TROPE_PRESETS.length} tropes` })}</label>
      ${isErotic(n) ? `<label class="field span2"><span>Kinks in play</span>${tagPickerHtml({ id: "b_kinks", values: b.kinks || [], presets: KINK_PRESETS, placeholder: "Type a kink and press Enter, or browse the list…", browseLabel: `Browse ${KINK_PRESETS.length} kinks` })}</label>` : ""}
      <label class="field span2"><span>${nonErotic ? "Content limits — never written" : "Hard limits — never written"}</span>${tagPickerHtml({ id: "b_limits", values: b.limits || [], presets: [], placeholder: nonErotic ? "e.g. graphic gore, animal cruelty — press Enter to add" : "e.g. scat, vore — press Enter to add", browseLabel: "Add" })}</label>
      <label class="field span2"><span>Standing directions for the author</span><textarea id="b_extra" rows="3" placeholder="Anything you always want: e.g. 'always end an episode on a physical image', 'she never says I love you'.">${esc(b.extraDirections)}</textarea></label>
    </div>
    <p class="fineprint">${general ? "This is a closed-door (general) novel: the author model never stages sexual content and keeps every character appropriate to the rating above. Genre is only the subject — the flavour decides staging." : dark ? "This is an 18+ Dark-flavour novel: suffering, sexual crime and psychological trauma are the centre; willing sex is never staged and sexual violence is written as crime/trauma, never erotica — whatever the genre subject. Every character is an adult (18+), enforced absolutely." : "This is an 18+ Explicit-flavour novel: willing sex is staged explicitly where a movement's intent is erotic, and the intent gate keeps coerced or threatened movements non-erotic — whatever the genre subject. Every character is treated as an adult (18+), enforced absolutely."}</p>`;
  openModal({ title: "Novel bible", icon: "❖", wide: true, body, footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" onclick="App.saveBible()">Save</button>` });
};

App.bibleModeHint = (v) => {
  const w = $("b_modeWarn");
  if (!w) return;
  const cur = ui.novel ? flavourOf(ui.novel) : "explicit";
  if (!v || v === cur) { w.hidden = true; w.textContent = ""; return; }
  w.hidden = false;
  w.textContent = v === "closed"
    ? "Switching to the Closed-door flavour: your chapters, episodes, cast and genre (the subject) are kept — but 18+-only settings (heat, vocabulary, kinks, anatomy) will no longer apply, and no sexual content will be staged. Save, then reopen the Bible to set rating and violence levels."
    : v === "dark"
      ? "Switching to the Dark flavour: your chapters, episodes, cast and genre are kept — flavour alone decides staging, so any subject can be written Dark. The Adult rating is fixed, violence/language fields apply, and every character is treated as an adult (anyone under 18 is raised to 18). Save, then reopen the Bible to see the Dark fields."
      : "Switching to the Explicit flavour: your chapters, episodes, cast and genre are kept — dark subjects (coercion/blackmail, captivity, trafficking…) can be written in this flavour too; the intent gate and your story progression decide each movement. Every character is treated as an adult (anyone under 18 is raised to 18). Save, then reopen the Bible to set heat, vocabulary and kinks.";
};

App.saveBible = async () => {
  const n = ui.novel; const b = n.bible;
  const num = (id, d) => { const v = parseInt(kvInputs(id), 10); return isNaN(v) ? d : v; };
  const rawFlavour = kvInputs("b_flavour");
  const newFlavour = ["closed", "explicit", "dark"].includes(rawFlavour) ? rawFlavour : flavourOf(n);
  const newMode = modeForFlavour(newFlavour);
  const flavourChanged = newFlavour !== flavourOf(n);
  n.title = kvInputs("b_title") || "Untitled Novel";
  b.language = kvInputs("b_language") || "English";
  b.genre = kvInputs("b_genre"); b.subgenre = kvInputs("b_subgenre");
  b.setting = kvInputs("b_setting"); b.tone = kvInputs("b_tone");
  if ($("b_storyTime")) b.storyTime = kvInputs("b_storyTime");
  if ($("b_storyTimeDetail")) b.storyTimeDetail = kvInputs("b_storyTimeDetail");
  if ($("b_progression")) b.progression = kvInputs("b_progression") || "none";
  b.proseStyle = kvInputs("b_proseStyle"); b.pacing = kvInputs("b_pacing");
  b.tense = kvInputs("b_tense"); b.povMode = kvInputs("b_povMode");
  b.povCharacterId = kvInputs("b_povCharacterId") || null;
  b.narratorGender = kvInputs("b_narratorGender");
  b.sceneMin = num("b_sceneMin", 500); b.sceneMax = num("b_sceneMax", 1500);
  b.scenesPerChapter = num("b_scenesPerChapter", 8); b.maxChapters = num("b_maxChapters", 17);
  b.targetWords = num("b_targetWords", 0);
  b.limits = kvInputs("b_limits").split(",").map(s => s.trim()).filter(Boolean);
  b.extraDirections = kvInputs("b_extra");
  if ($("b_explicitness")) { b.explicitness = num("b_explicitness", 5); b.vocabLevel = num("b_vocabLevel", 4); }
  if ($("b_kinks")) b.kinks = kvInputs("b_kinks").split(",").map(s => s.trim()).filter(Boolean);
  if ($("b_rating")) b.rating = kvInputs("b_rating") || b.rating;
  if ($("b_violenceLevel")) {
    b.violenceLevel = num("b_violenceLevel", 2);
    b.langLevel = kvInputs("b_langLevel") || b.langLevel;
  }
  if ($("b_premise")) {
    b.premise = kvInputs("b_premise"); b.theme = kvInputs("b_theme");
    b.worldRules = kvInputs("b_worldRules"); b.magicTech = kvInputs("b_magicTech");
    b.tropes = kvInputs("b_tropes").split(",").map(s => s.trim()).filter(Boolean);
  }
  b.flavour = newFlavour;
  n.mode = newMode;
  n.bible = S.normalizeBible(b, newMode);
  if (flavourChanged) {
    const nb = n.bible;
    // Genre is the subject and stays valid in every flavour (one unified
    // list) — reset only if it fell outside the list offered for the new
    // flavour (a closed novel saved with the adult opt-in off).
    const glist = genresForFlavour(newFlavour, { adultFeatures: adultEnabled() || newMode !== "general" });
    if (!glist.includes(nb.genre)) nb.genre = glist[0];
    // Tone follows the flavour (closed tones vs the adult list).
    const tlist = tonesForFlavour(newFlavour);
    if (!tlist.includes(nb.tone)) nb.tone = tlist[0];
    if (newMode !== "general") for (const c of n.characters || []) c.age = Math.max(18, parseInt(c.age, 10) || 18);
    // Explicitly choosing an 18+ flavour is the opt-in: reveal 18+ features.
    if (newMode !== "general") await S.saveSettings({ adultFeatures: true });
  }
  // The Dark FLAVOUR (never the genre) fixes the Adult rating and floors
  // violence. Reopen the Bible after a flavour change to see its fields.
  if (flavourOf(n) === "dark") {
    n.bible.rating = "adult";
    n.bible.violenceLevel = Math.max(3, parseInt(n.bible.violenceLevel, 10) || 3);
  }
  await S.saveNovel(n, { immediate: true });
  App.closeModal(); renderAll();
  if (flavourChanged) toast(newFlavour === "closed" ? "Switched to the Closed-door flavour. Reopen the Bible to set rating and violence levels." : newFlavour === "dark" ? "Switched to the Dark flavour. Reopen the Bible to set violence and language levels." : "Switched to the Explicit flavour. Reopen the Bible to set heat, vocabulary and kinks.");
};

/* ---------- characters ---------- */

function field(label, id, value, { type = "text", placeholder = "", rows } = {}) {
  if (type === "textarea") return `<label class="field span2"><span>${esc(label)}</span><textarea id="${id}" rows="${rows || 2}" placeholder="${esc(placeholder)}">${esc(value || "")}</textarea></label>`;
  return `<label class="field"><span>${esc(label)}</span><input id="${id}" type="${type}" value="${esc(value == null ? "" : value)}" placeholder="${esc(placeholder)}"></label>`;
}

App.openCharacterEditor = (charId) => {
  const n = ui.novel;
  const c = charId ? S.findCharacter(n, charId) : S.createCharacter({});
  if (!c) return;
  const isNew = !charId;
  const others = n.characters.filter(x => x.id !== c.id);
  const relRows = others.map(o => {
    const r = (c.relationships && c.relationships[o.id]) || {};
    return `<div class="rel-row">
      <div class="rel-name">${esc(o.name)}</div>
      <input id="rel_${o.id}_type" placeholder="relationship (lover, rival, spouse…)" value="${esc(r.type || "")}">
      <input id="rel_${o.id}_attitude" placeholder="attitude toward them" value="${esc(r.attitude || "")}">
      <input id="rel_${o.id}_dynamic" placeholder="power dynamic" value="${esc(r.dynamic || "")}">
      <input id="rel_${o.id}_sexualHistory" placeholder="sexual history between them" value="${esc(r.sexualHistory || "")}">
    </div>`;
  }).join("");
  const charArg = isNew ? "null" : "'" + c.id + "'";
  const body = `
    <div class="char-editor">
      <div class="char-portrait-col">
        <div class="portrait-frame" id="portraitFrame">
          ${c.portrait ? `<img src="${esc(c.portrait)}" alt="">` : `<span class="pf-empty">no portrait</span>`}
        </div>
        ${isNew
          ? `<p class="fineprint gal-note">Pics you upload now land in the gallery when you save.</p>`
          : `<button class="btn ghost small gal-open" onclick="App.openGallery('${c.id}')">▦ Picture gallery (${(c.gallery || []).length})</button>`}
        <label class="btn ghost small file-btn">⬆ Upload photo<input type="file" accept="image/png,image/jpeg,image/webp" onchange="App.uploadPortrait(event, ${charArg})"></label>
        <button class="btn ghost small" id="afBtn" ${c.portrait ? "" : "hidden"} onclick="App.autofillFromPhoto()">🔎 Fill appearance</button>
        <p class="fineprint">Fill appearance sends the selected photo to Perchance AI for analysis.</p>
        <label class="check" id="afOverwrap" ${c.portrait ? "" : "hidden"}><input type="checkbox" id="af_overwrite"> replace what I've written</label>
        <p class="af-status muted" id="afStatus" hidden></p>
        <button class="btn ghost small" onclick="App.genPortrait(${charArg})">✨ AI portrait</button>
        <button class="btn ghost small" onclick="App.openPromptStudio('portrait', ${charArg})" title="See, edit or AI-write the prompt behind the portrait">✎ Prompt</button>
        ${c.portrait ? `<button class="btn ghost small danger-text" onclick="App.clearPortrait()">Remove</button>` : ""}
        <div id="portraitAttempts">${isNew ? "" : attemptsStrip("char:" + c.id, c.portrait)}</div>
        ${isErotic(n) ? `<label class="check"><input type="checkbox" id="pc_explicit"> generate explicit / nude</label>` : ""}
        <label class="check"><input type="checkbox" id="chProtagonist" ${c.protagonist ? "checked" : ""}> viewpoint character</label>
      </div>
      <div class="char-fields">
        <div class="grid2">
          ${field("Name", "chName", c.name)}
          ${field(isGeneral(n) ? "Age" : "Age (18+)", "chAge", c.age, { type: "number" })}
          <label class="field"><span>Gender</span><select id="chGender">${options(GENDERS, c.gender)}</select></label>
          ${field("Pronouns", "chPronouns", c.pronouns, { placeholder: "she/her" })}
          ${field("Story role", "chRole", c.role, { placeholder: "Rival, Lover, Boss…" })}
        </div>

        <h4>Appearance</h4>
        <div class="grid2">
          ${field("Height", "ap_height", c.appearance.height)}
          ${field("Build", "ap_build", c.appearance.build)}
          ${field("Hair", "ap_hair", c.appearance.hair)}
          ${field("Eyes", "ap_eyes", c.appearance.eyes)}
          ${field("Skin", "ap_skin", c.appearance.skin)}
          ${field("Face & features", "ap_features", c.appearance.features)}
          ${field("Voice", "ap_voice", c.appearance.voice)}
          ${field("Scent", "ap_scent", c.appearance.scent)}
          ${field("Style & dress", "ap_style", c.appearance.style)}
        </div>

        ${isNonErotic(n) ? `
        <h4>Arc & abilities</h4>
        <div class="grid2">
          ${field("Arc goal — what they are trying to achieve", "pe_goal", (c.persona || {}).goal, { type: "textarea", rows: 2 })}
          ${field("Wound — what shaped them", "pe_wound", (c.persona || {}).wound, { type: "textarea", rows: 2 })}
          ${field("Flaw / blind spot", "pe_flaw", (c.persona || {}).flaw, { type: "textarea", rows: 2 })}
          ${field("Skills, gear & distinguishing marks", "an_marks", c.anatomy.marks, { type: "textarea", rows: 2 })}
        </div>` : `
        <h4>Body & anatomy (for the sex episodes)</h4>
        <div class="grid2">
          ${field("Chest / breasts", "an_chest", c.anatomy.chest)}
          ${field("Genitals", "an_genitals", c.anatomy.genitals)}
          ${field("Ass & hips", "an_ass", c.anatomy.ass)}
          ${field("Body shape", "an_build", c.anatomy.build)}
          ${field("Marks, tattoos, piercings", "an_marks", c.anatomy.marks)}
        </div>`}

        <h4>Persona</h4>
        <div class="grid2">
          ${field("Personality", "pe_personality", c.persona.personality, { type: "textarea", rows: 3 })}
          ${field("Will & drives", "pe_will", c.persona.will, { type: "textarea", rows: 3, placeholder: "What they want, and how far they'll go." })}
          ${field(isNonErotic(n) ? "Goals, wants & interests" : "Desires & fantasies", "pe_desires", c.persona.desires, { type: "textarea", rows: 3 })}
          ${isErotic(n) ? field("Arc goal", "pe_goal", (c.persona || {}).goal, { type: "textarea", rows: 2 }) : ""}
          ${isErotic(n) ? field("Wound / flaw", "pe_wound", (c.persona || {}).wound, { type: "textarea", rows: 2 }) : ""}
          ${field("Values & moral limits", "pe_values", c.persona.values, { type: "textarea", rows: 3 })}
          ${field("History", "pe_history", c.persona.history, { type: "textarea", rows: 3 })}
          ${field("Present circumstances", "pe_backstory", c.persona.backstory, { type: "textarea", rows: 3 })}
          ${field("Speech style", "pe_speech", c.persona.speech, { type: "textarea", rows: 2 })}
          ${field("Lines that sound like them", "pe_sampleLines", c.persona.sampleLines, { type: "textarea", rows: 2 })}
          ${isErotic(n) ? `<label class="field span2"><span>Kinks &amp; turn-ons</span>${tagPickerHtml({ id: "pe_kinks", values: splitList(c.persona.kinks), presets: KINK_PRESETS, placeholder: "Type a kink and press Enter, or browse the list…", browseLabel: "Browse" })}</label>` : ""}
          <label class="field span2"><span>${isNonErotic(n) ? "Hard limits / content to avoid (never cross)" : "Hard limits (never cross)"}</span>${tagPickerHtml({ id: "pe_limits", values: splitList(c.persona.limits), presets: [], placeholder: isNonErotic(n) ? "e.g. graphic gore, cruelty — press Enter to add" : "e.g. scat, vore — press Enter to add", browseLabel: "Add" })}</label>
          ${field("Secrets", "pe_secrets", c.persona.secrets, { type: "textarea", rows: 2 })}
        </div>

        <h4>Current state</h4>
        <div class="grid2">
          ${field("Location", "st_location", c.state.location)}
          ${field("Clothing", "st_clothing", c.state.clothing)}
          ${field("Physical state", "st_physical", c.state.physical, { type: "textarea", rows: 2 })}
          ${field("Emotional state", "st_emotional", c.state.emotional, { type: "textarea", rows: 2 })}
        </div>

        ${others.length ? `<h4>Relationships</h4><div class="rel-table">${relRows}</div>` : ""}
        ${c.memories && c.memories.length ? `<h4>Memory (${c.memories.length})</h4><ul class="memlist">${c.memories.slice(-25).map(m => `<li>${esc(m.text || m)}</li>`).join("")}</ul>` : ""}
      </div>
    </div>`;
  openModal({
    title: isNew ? "Add character" : `Edit ${c.name || "character"}`,
    icon: "☺",
    wide: true, body,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" onclick="App.saveCharacter(${isNew ? "null" : `'${c.id}'`})">Save character</button>`,
  });
  window.__pendingPortrait = c.portrait || null;
  window.__pendingPortraitBlob = null;
  window.__pendingPortraitChar = c.id || null;
  window.__pendingGallery = [];
};

const PHOTO_AP_KEYS = ["height", "build", "hair", "eyes", "skin", "features", "voice", "scent", "style"];
const PHOTO_AN_KEYS = ["chest", "genitals", "ass", "build", "marks"];

function setAfStatus(msg, spinning) {
  const el = $("afStatus");
  if (!el) return;
  el.hidden = !msg;
  el.innerHTML = msg ? `${spinning ? `<span class="spinner"></span> ` : ""}${esc(msg)}` : "";
}

function applyAppearanceFromPhoto(data, overwrite) {
  let filled = 0, skipped = 0;
  const put = (id, raw) => {
    const el = $(id);
    if (!el) return;
    const val = String(raw == null ? "" : raw).trim();
    if (!val) return;
    if (el.value.trim()) {
      if (!overwrite || el.value.trim() === val) { skipped++; return; }
    }
    el.value = val;
    filled++;
  };
  const ap = (data && data.appearance) || {};
  const an = (data && data.anatomy) || {};
  for (const k of PHOTO_AP_KEYS) put("ap_" + k, ap[k]);
  for (const k of PHOTO_AN_KEYS) put("an_" + k, an[k]);
  return { filled, skipped };
}

async function photoBlobForVision(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const max = 768;
    const scale = Math.min(1, max / Math.max(bmp.width || 1, bmp.height || 1));
    const w = Math.max(1, Math.round((bmp.width || 1) * scale));
    const h = Math.max(1, Math.round((bmp.height || 1) * scale));
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    cv.getContext("2d").drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    let smallest = null;
    for (const q of [0.86, 0.72, 0.6, 0.48]) {
      const out = await new Promise(r => cv.toBlob(r, "image/jpeg", q));
      if (!out) continue;
      if (out.size <= 240 * 1024) return out;
      smallest = out;
    }
    if (smallest) return smallest;
  } catch (e) {}
  return blob;
}

App.autofillFromPhoto = async (blobArg) => {
  let raw = blobArg || window.__pendingPortraitBlob || null;
  if (!raw && window.__pendingPortrait) {
    try { raw = GAL.dataUrlToBlob(window.__pendingPortrait); } catch (e) { raw = null; }
  }
  if (!raw) return toast("Upload a photo first.");
  if ($("afBtn")?.disabled) return;
  if (!/^image\/(png|jpe?g|webp)$/i.test(raw.type || "")) return toast("Use a PNG, JPEG or WebP image.");
  revealPhotoTools(true);
  const frame = $("portraitFrame");
  const portrait = window.__pendingPortrait;
  const overwrite = !!($("af_overwrite") && $("af_overwrite").checked);
  const name = ($("chName") || {}).value || "";
  const gender = ($("chGender") || {}).value || "";
  const btn = $("afBtn");
  if (btn) btn.disabled = true;
  setAfStatus("reading the photo…", true);
  try {
    const blob = await photoBlobForVision(raw);
    if (!frame?.isConnected || window.__pendingPortrait !== portrait) return;
    const data = await G.analyzeCharacterPhoto({ blob, character: { name, gender }, gender, general: isNonErotic(ui.novel) });
    if (!frame.isConnected || window.__pendingPortrait !== portrait) return;
    if (!data) throw new Error("the model returned nothing usable");
    const res = applyAppearanceFromPhoto(data, overwrite);
    const note = data.notes ? ` — ${data.notes}` : "";
    if (res.filled) {
      setAfStatus(`filled ${res.filled} field${res.filled === 1 ? "" : "s"}${res.skipped ? `, kept ${res.skipped} you'd written` : ""}${note}`);
      toast("Appearance filled from the photo — review it, then Save.");
    } else if (res.skipped) {
      setAfStatus(`nothing new — ${res.skipped} field${res.skipped === 1 ? " has" : "s have"} text already. Tick “replace” to overwrite.`);
      toast("Appearance already filled — tick “replace what I've written” to overwrite.");
    } else {
      setAfStatus(`the photo didn't show enough to describe${note}`);
      toast("The photo didn't show enough detail to describe.");
    }
  } catch (e) {
    if (frame?.isConnected) { setAfStatus(""); toast("Photo analysis failed: " + e.message); }
  } finally { if (btn) btn.disabled = false; }
};

function readCharacterForm(c) {
  const g = id => { const e = $(id); return e ? e.value : ""; };
  const num = (id, d) => { const v = parseInt(g(id), 10); return isNaN(v) ? d : v; };
  const general = isGeneral(ui.novel);
  const prevPersona = c.persona || {};
  const prevAnatomy = c.anatomy || {};
  const age = general ? Math.max(1, num("chAge", 25)) : Math.max(18, num("chAge", 25));
  c.name = g("chName").trim() || "Unnamed";
  c.age = age;
  c.gender = g("chGender"); c.pronouns = g("chPronouns"); c.role = g("chRole");
  c.protagonist = !!($("chProtagonist") && $("chProtagonist").checked);
  c.appearance = { height: g("ap_height"), build: g("ap_build"), hair: g("ap_hair"), eyes: g("ap_eyes"), skin: g("ap_skin"), features: g("ap_features"), voice: g("ap_voice"), scent: g("ap_scent"), style: g("ap_style") };
  c.anatomy = $("an_chest")
    ? { chest: g("an_chest"), genitals: g("an_genitals"), ass: g("an_ass"), build: g("an_build"), marks: g("an_marks") }
    : { ...prevAnatomy, ...($("an_marks") ? { marks: g("an_marks") } : {}) };
  c.persona = { personality: g("pe_personality"), will: g("pe_will"), desires: g("pe_desires"), goal: $("pe_goal") ? g("pe_goal") : (prevPersona.goal || ""), wound: $("pe_wound") ? g("pe_wound") : (prevPersona.wound || ""), flaw: $("pe_flaw") ? g("pe_flaw") : (prevPersona.flaw || ""), values: g("pe_values"), history: g("pe_history"), backstory: g("pe_backstory"), speech: g("pe_speech"), sampleLines: g("pe_sampleLines"), kinks: $("pe_kinks") ? g("pe_kinks") : (prevPersona.kinks || ""), limits: g("pe_limits"), secrets: g("pe_secrets") };
  c.state = { location: g("st_location"), clothing: g("st_clothing"), physical: g("st_physical"), emotional: g("st_emotional") };
  c.relationships = c.relationships || {};
  for (const o of ui.novel.characters) {
    if (o.id === c.id) continue;
    if (!$("rel_" + o.id + "_type")) continue;
    c.relationships[o.id] = {
      type: g("rel_" + o.id + "_type"),
      attitude: g("rel_" + o.id + "_attitude"),
      dynamic: g("rel_" + o.id + "_dynamic"),
      sexualHistory: g("rel_" + o.id + "_sexualHistory"),
    };
  }
  if (window.__pendingPortrait !== undefined) c.portrait = window.__pendingPortrait;
}

App.saveCharacter = async (charId) => {
  const n = ui.novel;
  let c = charId ? S.findCharacter(n, charId) : null;
  const isNew = !c;
  if (isNew) { c = S.createCharacter({}); }
  readCharacterForm(c);
  if (c.protagonist) {
    for (const other of n.characters) if (other.id !== c.id) other.protagonist = false;
    n.bible.povCharacterId = c.id;
    if (n.bible.povMode !== "third" && n.bible.povMode !== "third-omniscient") n.bible.povMode = "first";
  }
  if (!c.protagonist && n.bible.povCharacterId === c.id) n.bible.povCharacterId = null;
  if (isNew) n.characters.push(c);
  const queued = window.__pendingGallery || [];
  window.__pendingGallery = [];
  for (const it of queued) {
    try {
      const meta = await GAL.add(it.blob, { source: it.source || "uploaded" });
      c.gallery = c.gallery || [];
      if (!c.gallery.some(g => g.hash && g.hash === meta.hash)) c.gallery.push(meta);
      else await GAL.remove(meta.id);
    } catch (e) { console.warn("could not keep an uploaded pic", e); }
  }
  await S.saveNovel(n, { immediate: true });
  App.closeModal(); renderAll();
};

App.confirmDeleteCharacter = async (id) => {
  const c = S.findCharacter(ui.novel, id); if (!c) return;
  if (!(await confirmDialog(`Delete ${c.name}? Their memories and relationships go with them.`))) return;
  if (galState && galState.charId === id) App.closeGallery();
  ui.novel.characters = ui.novel.characters.filter(x => x.id !== id);
  for (const other of ui.novel.characters) if (other.relationships) delete other.relationships[id];
  if (ui.novel.bible.povCharacterId === id) {
    const prot = ui.novel.characters.find(x => x.protagonist);
    ui.novel.bible.povCharacterId = prot ? prot.id : null;
  }
  for (const chap of ui.novel.chapters) {
    for (const sc of chap.scenes) if (Array.isArray(sc.presentIds)) sc.presentIds = sc.presentIds.filter(x => x !== id);
  }
  ui.director.presentIds = ui.director.presentIds.filter(x => x !== id);
  await S.flushNovel(ui.novel);
  await GAL.removeMany((c.gallery || []).map(g => g.id));
  renderAll();
};

App.openGenerateCharacter = () => {
  openModal({
    title: "Generate a character", icon: "✨",
    body: `<p class="muted">Describe who you want in a line or two and the studio will build a full person — body, voice, will, secrets.</p>
      <textarea id="genCharDesc" rows="3" class="modal-textarea" placeholder="e.g. A 38-year-old female detective, sharp and exhausted, secretly submissive, hates that she wants him."></textarea>
      <label class="field"><span>Gender</span><select id="genCharGender">${options(GENDERS, "female")}</select></label>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" onclick="App.doGenerateCharacter()">Generate</button>`,
  });
};
App.doGenerateCharacter = async () => {
  const desc = ($("genCharDesc") || {}).value || "";
  const gender = ($("genCharGender") || {}).value || "";
  if (!desc.trim()) return toast("Describe the character first.");
  App.closeModal();
  busy(true, "inventing the character…");
  try {
    const data = await G.generateCharacterSheet({ description: desc, novel: ui.novel, gender });
    busy(false);
    if (!data) return toast("The model returned nothing usable.");
    const c = S.normalizeNovel({ mode: ui.novel.mode, characters: [data] }).characters[0];
    if (!c) return toast("The model returned nothing usable.");
    c.name ||= "Unnamed";
    if (!GENDERS.includes(c.gender)) c.gender = gender || "female";
    ui.novel.characters.push(c);
    await S.saveNovel(ui.novel, { immediate: true });
    renderAll();
    App.openCharacterEditor(c.id);
  } catch (e) { busy(false); toast("Failed: " + e.message); }
};

App.genPortrait = async (charId) => {
  const n = ui.novel;
  const c = charId ? S.findCharacter(n, charId) : null;
  if (!c) return toast("Save the character first, then generate a portrait.");
  const editor = $("portraitFrame");
  const explicit = !!($("pc_explicit") && $("pc_explicit").checked);
  busy(true, "painting the portrait…");
  try {
    const dataUrl = await G.generatePortrait(c, { explicit, general: isGeneral(n), novel: n });
    if (!editor?.isConnected) return;
    if (!S.rasterDataUrl(dataUrl)) throw new Error("Invalid portrait image.");
    const softened = !!(G.getLastPaint && G.getLastPaint().softened);
    window.__pendingPortrait = dataUrl;
    window.__pendingPortraitBlob = null;
    window.__pendingPortraitChar = charId;
    logAct("image_generated", "Generated a portrait", c.name || "");
    pushAttempt("char:" + charId, dataUrl, c.portrait || null);
    const frame = $("portraitFrame");
    if (frame) frame.innerHTML = `<img src="${esc(dataUrl)}" alt="">`;
    revealPhotoTools(true);
    renderPortraitStrip(charId);
    let kept = false;
    try { kept = !!(await galCapture(charId, GAL.dataUrlToBlob(dataUrl), "generated")); } catch (e) {}
    if (softened) toast("The image model refused the first wording, so a softened variant was painted — hit Save to keep it.");
    else toast(kept ? "Portrait ready and filed in the gallery — hit Save to make it the character's portrait." : "Portrait ready — hit Save to keep it.");
  } catch (e) { toast("Portrait failed: " + paintFailNote(e)); }
  finally { busy(false); }
};

function revealPhotoTools(on) {
  const b = $("afBtn");
  if (b) b.hidden = !on;
  const o = $("afOverwrap");
  if (o) o.hidden = !on;
  if (!on) setAfStatus("");
}

App.uploadPortrait = (event, charId) => {
  const input = event.target;
  const file = input.files && input.files[0];
  if (!file) return;
  if (file.size > GAL.MAX_FILE) { input.value = ""; return toast("Use a photo under 40 MB."); }
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type || "")) {
    input.value = "";
    return toast("Use a PNG, JPEG or WebP image.");
  }
  const reader = new FileReader();
  reader.onerror = () => toast("Could not read that portrait.");
  reader.onload = () => {
    if (!input.isConnected) return;
    window.__pendingPortrait = reader.result;
    window.__pendingPortraitBlob = file;
    const frame = $("portraitFrame");
    if (frame) frame.innerHTML = `<img src="${esc(reader.result)}" alt="">`;
    revealPhotoTools(true);
    try { input.value = ""; } catch (e) {}
    galCapture(charId, file, "uploaded");

  };
  reader.readAsDataURL(file);
};

App.clearPortrait = () => {
  window.__pendingPortrait = null;
  window.__pendingPortraitBlob = null;
  const frame = $("portraitFrame");
  if (frame) frame.innerHTML = `<span class="pf-empty">no portrait</span>`;
  revealPhotoTools(false);
  const cid = window.__pendingPortraitChar;
  if (cid && ui.attempts) delete ui.attempts["char:" + cid];
  const host = $("portraitAttempts");
  if (host) host.innerHTML = "";
};

/* ---------------- cast picture gallery ----------------
   A per-character album. Pixels live in `ens_gallery` (local IndexedDB); the novel only
   keeps the metadata list, so saving the novel never re-writes the image bytes. The
   overlay is its own layer (not `#modalRoot`) so it can open on top of the character
   editor and hand a chosen pic straight back to the portrait slot. */

const fmtBytes = GAL.fmtBytes;

function galRevokeAll() {
  for (const u of galUrls.values()) { try { URL.revokeObjectURL(u); } catch (e) {} }
  galUrls.clear();
  galRecs.clear();
}

function galForget(id) {
  for (const kind of ["thumb", "full"]) {
    const k = id + ":" + kind;
    const u = galUrls.get(k);
    if (u) { try { URL.revokeObjectURL(u); } catch (e) {} galUrls.delete(k); }
  }
  galRecs.delete(id);
}

function galUrlFor(id, kind, blob) {
  const k = id + ":" + kind;
  let u = galUrls.get(k);
  if (!u) { u = URL.createObjectURL(blob); galUrls.set(k, u); }
  return u;
}

function galChar() {
  if (!galState || !ui.novel) return null;
  return S.findCharacter(ui.novel, galState.charId);
}

// `window.__pendingPortrait` belongs to whichever character's editor is open, so only use
// it here when that editor is this character's — otherwise a stale pending portrait from a
// previous edit would be offered (and filed) under the wrong person.
function galPortraitSource(c) {
  if (!c) return null;
  if ($("portraitFrame") && window.__pendingPortraitChar === c.id && window.__pendingPortrait) return window.__pendingPortrait;
  return c.portrait || null;
}

function galIndex(id) {
  const c = galChar();
  return c ? (c.gallery || []).findIndex(g => g.id === id) : -1;
}

async function galRecord(id) {
  if (galRecs.has(id)) return galRecs.get(id) || null;
  const rec = await GAL.get(id);
  galRecs.set(id, rec || false);
  return rec || null;
}

function galSourceLabel(source) {
  if (source === "generated") return "AI portrait";
  if (source === "portrait") return "portrait";
  return "photo";
}

function galTileHtml(g) {
  const confirming = galState.confirmId === g.id;
  const actions = confirming
    ? `<div class="gal-confirm">
         <span>Delete?</span>
         <button class="btn danger small" onclick="App.galDelete('${g.id}')">Yes</button>
         <button class="btn ghost small" onclick="App.galCancelDelete()">No</button>
       </div>`
    : `<div class="gal-acts">
         <button class="gal-act" title="Use as portrait" onclick="App.galSetPortrait('${g.id}')">★</button>
         <button class="gal-act" title="Download" onclick="App.galDownload('${g.id}')">⤓</button>
         <button class="gal-act danger-text" title="Delete" onclick="App.galAskDelete('${g.id}')">🗑</button>
       </div>`;
  return `
    <figure class="gal-tile${confirming ? " confirming" : ""}">
      <div class="gal-img" data-gal-slot="${g.id}" onclick="App.galView('${g.id}')" title="Open">
        <span class="spinner"></span>
      </div>
      ${actions}
      <input class="gal-cap" value="${esc(g.caption || "")}" placeholder="${esc(galSourceLabel(g.source))}…"
        onchange="App.galCaption('${g.id}', this.value)">
    </figure>`;
}

function galGridHtml(items) {
  if (!items.length) {
    return `<div class="gal-empty">
      <p>No pics yet.</p>
      <p class="muted small">Drop images anywhere in this window, paste one with Ctrl/⌘+V, or use <strong>＋ Add photos</strong>.<br>
      They are stored only in this browser — nothing is uploaded anywhere.</p>
    </div>`;
  }
  return `<div class="gal-grid">${items.map(galTileHtml).join("")}</div>`;
}

function galViewerHtml(items) {
  const i = galState.viewer;
  const g = items[i] || {};
  return `
    <div class="gal-view">
      <div class="gal-view-bar">
        <button class="btn ghost small" onclick="App.galCloseView()">← All pics</button>
        <span class="muted small">${i + 1} / ${items.length}</span>
        <div class="gal-view-actions">
          <button class="btn ghost small" onclick="App.galMove('${g.id}', -1)" title="Move earlier" ${i === 0 ? "disabled" : ""}>◀</button>
          <button class="btn ghost small" onclick="App.galMove('${g.id}', 1)" title="Move later" ${i >= items.length - 1 ? "disabled" : ""}>▶</button>
          <button class="btn ghost small" onclick="App.galDownload('${g.id}')">⤓ Save</button>
          <button class="btn ghost small danger-text" onclick="App.galAskDelete('${g.id}')">🗑 Delete</button>
        </div>
      </div>
      <div class="gal-view-media" data-gal-slot="${g.id}">
        <span class="spinner"></span>
        ${items.length > 1 ? `<button class="gal-nav prev" onclick="App.galStep(-1)" title="Previous">‹</button>
        <button class="gal-nav next" onclick="App.galStep(1)" title="Next">›</button>` : ""}
      </div>
      <div class="gal-view-side">
        <button class="btn primary small full" onclick="App.galSetPortrait('${g.id}')">★ Use as portrait</button>
        <label class="field"><span>Caption</span><input id="galViewCap" value="${esc(g.caption || "")}" placeholder="${esc(galSourceLabel(g.source))}…" onchange="App.galCaption('${g.id}', this.value)"></label>
        <p class="muted small">${esc(g.w || "?")}×${esc(g.h || "?")} · ${fmtBytes(g.bytes)} · ${esc(galSourceLabel(g.source))}${g.createdAt ? " · " + new Date(g.createdAt).toLocaleDateString() : ""}</p>
      </div>
    </div>`;
}

function refreshGalCounts(charId) {
  if (!ui.novel) return;
  const c = S.findCharacter(ui.novel, charId);
  if (!c) return;
  const pics = (c.gallery || []).length;
  const card = document.querySelector(`.cast-card[data-cid="${charId}"]`);
  if (card) {
    const fr = card.querySelector(".cc-portrait");
    if (fr) {
      let b = fr.querySelector(".cc-count");
      if (pics) {
        if (!b) { b = document.createElement("span"); b.className = "cc-count"; fr.appendChild(b); }
        b.textContent = pics;
      } else if (b) b.remove();
      fr.title = pics ? `${pics} pic${pics === 1 ? "" : "s"} — open the gallery` : "Open the picture gallery";
    }
    const gb = card.querySelector('.cc-actions button[title^="Gallery"]');
    if (gb) gb.title = `Gallery (${pics})`;
  }
  const ebtn = document.querySelector(".gal-open");
  if (ebtn && galState && galState.charId === charId) ebtn.textContent = `▦ Picture gallery (${pics})`;
}

function renderGallery() {
  if (!galState) return;
  const c = galChar();
  if (!c) return App.closeGallery();
  refreshGalCounts(galState.charId);
  const items = c.gallery || [];
  if (galState.viewer != null && (galState.viewer < 0 || galState.viewer >= items.length)) galState.viewer = null;

  const old = document.getElementById("galOverlay");
  if (old) old.remove();
  const el = document.createElement("div");
  el.id = "galOverlay";
  el.className = "gal-overlay";
  const total = items.reduce((a, g) => a + (g.bytes || 0), 0);
  const portraitSrc = galPortraitSource(c);
  el.innerHTML = `
    <div class="gal-scrim" onclick="App.closeGallery()"></div>
    <div class="gal-card" role="dialog" aria-modal="true" aria-label="Picture gallery">
      <header class="gal-head">
        <h2><span class="modal-icon">▦</span>${esc(c.name || "character")} — pics</h2>
        <span class="muted small">${items.length ? `${items.length} pic${items.length === 1 ? "" : "s"} · ${fmtBytes(total)}` : ""}</span>
        <button class="icon-btn" onclick="App.closeGallery()" aria-label="Close">✕</button>
      </header>
      <div class="gal-bar">
        <label class="btn primary small file-btn">＋ Add photos<input type="file" accept="image/*" multiple onchange="App.galAddFiles(event)"></label>
        ${portraitSrc && !galState.keptPortrait ? `<button class="btn ghost small" onclick="App.galKeepPortrait()">＋ Add current portrait</button>` : ""}
        <span class="gal-bar-note muted small">local only</span>
      </div>
      <div class="gal-scroll">${galState.viewer != null ? galViewerHtml(items) : galGridHtml(items)}</div>
    </div>`;
  document.body.appendChild(el);
  bindGalleryDrop(el);
  if (galState.viewer != null) paintViewer(items[galState.viewer]);
  else paintThumbs(items);
}

function bindGalleryDrop(el) {
  el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("dragging"); });
  el.addEventListener("dragleave", (e) => { if (e.target === el) el.classList.remove("dragging"); });
  el.addEventListener("drop", (e) => {
    e.preventDefault();
    el.classList.remove("dragging");
    const files = [...(((e.dataTransfer || {}).files) || [])];
    if (files.length) galIngest(files);
  });
}

async function paintThumbs(items) {
  for (const g of items) {
    const slot = document.querySelector(`#galOverlay .gal-img[data-gal-slot="${g.id}"]`);
    if (!slot) continue;
    const rec = await galRecord(g.id);
    if (!rec || !rec.thumb) {
      if (document.body.contains(slot)) slot.innerHTML = `<span class="gal-missing">image data missing</span>`;
      continue;
    }
    if (document.body.contains(slot)) slot.innerHTML = `<img src="${galUrlFor(g.id, "thumb", rec.thumb)}" alt="">`;
  }
}

async function paintViewer(g) {
  const slot = document.querySelector("#galOverlay .gal-view-media");
  if (!slot || !g) return;
  const rec = await galRecord(g.id);
  if (!rec || !rec.full) {
    if (document.body.contains(slot)) slot.innerHTML = `<span class="gal-missing">image data missing</span>`;
    return;
  }
  slot.innerHTML = `<img src="${galUrlFor(g.id, "full", rec.full)}" alt="">
    ${(galChar().gallery || []).length > 1 ? `<button class="gal-nav prev" onclick="App.galStep(-1)" title="Previous">‹</button>
    <button class="gal-nav next" onclick="App.galStep(1)" title="Next">›</button>` : ""}`;
}

function galKey(e) {
  if (!galState) return;
  if (e.key === "Escape") {
    e.preventDefault();
    if (galState.confirmId) { galState.confirmId = null; renderGallery(); }
    else if (galState.viewer != null) App.galCloseView();
    else App.closeGallery();
  } else if (galState.viewer != null && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
    e.preventDefault();
    App.galStep(e.key === "ArrowRight" ? 1 : -1);
  }
}

function galPaste(e) {
  if (!galState) return;
  const dt = e.clipboardData;
  if (!dt) return;
  const files = [];
  for (const it of dt.items || []) {
    if (it.kind === "file" && /^image\//i.test(it.type)) {
      const f = it.getAsFile();
      if (f) files.push(f);
    }
  }
  if (files.length) { e.preventDefault(); galIngest(files); }
}

async function galIngest(files) {
  const n = ui.novel;
  const c = galChar();
  if (!c || ui.busy || action) return;
  const all = [...files];
  const list = all.filter(GAL.isImage);
  if (!list.length) return toast("Those files aren't images I can read.");
  busy(true, `adding ${list.length} pic${list.length === 1 ? "" : "s"} to the gallery…`);
  let added = 0, dup = 0, failed = 0;
  for (const f of list) {
    if (f.size > GAL.MAX_FILE) { failed++; continue; }
    try {
      const meta = await GAL.add(f, { source: "uploaded" });
      if ((c.gallery || []).some(g => g.hash && g.hash === meta.hash)) {
        await GAL.remove(meta.id);
        dup++;
        continue;
      }
      (c.gallery = c.gallery || []).push(meta);
      added++;
    } catch (e) {
      failed++;
    }
  }
  try { if (added) await S.flushNovel(n); }
  catch (e) { toast("Could not save gallery changes: " + e.message); return; }
  finally { busy(false); }
  if (galState) renderGallery();
  const bits = [];
  if (added) bits.push(`added ${added}`);
  if (dup) bits.push(`${dup} already here`);
  if (failed) bits.push(`${failed} couldn't be read`);
  if (all.length - list.length) bits.push(`${all.length - list.length} not images`);
  toast(bits.length ? "Gallery: " + bits.join(", ") + "." : "Nothing added.");
}

function galCapture(charId, blob, source) {
  if (!charId) {
    (window.__pendingGallery = window.__pendingGallery || []).push({ blob, source });
    return Promise.resolve({ queued: true });
  }
  const n = ui.novel;
  const c = S.findCharacter(n, charId);
  if (!c) return Promise.resolve(null);
  return GAL.add(blob, { source }).then(async (meta) => {
    if (ui.novel !== n || !n.characters.includes(c)) { await GAL.remove(meta.id); return null; }
    c.gallery = c.gallery || [];
    if (c.gallery.some(g => g.hash && g.hash === meta.hash)) { await GAL.remove(meta.id); return null; }
    c.gallery.push(meta);
    await S.flushNovel(n);
    if (galState && galState.charId === charId) renderGallery();
    return meta;
  }).catch((e) => {
    console.warn("gallery capture failed", e);
    return null;
  });
}

App.openGallery = (charId) => {
  const c = S.findCharacter(ui.novel, charId);
  if (!c) return toast("Save the character first — then their gallery opens here.");
  closeAll();
  galState = { charId, viewer: null, confirmId: null, keptPortrait: false };
  document.addEventListener("keydown", galKey);
  document.addEventListener("paste", galPaste);
  renderGallery();
};

App.closeGallery = () => {
  galState = null;
  document.removeEventListener("keydown", galKey);
  document.removeEventListener("paste", galPaste);
  galRevokeAll();
  const el = document.getElementById("galOverlay");
  if (el) el.remove();
};

App.galView = (id) => {
  const i = galIndex(id);
  if (i < 0) return;
  galState.viewer = i;
  galState.confirmId = null;
  renderGallery();
};

App.galCloseView = () => {
  if (!galState) return;
  galState.viewer = null;
  renderGallery();
};

App.galStep = (delta) => {
  if (!galState || galState.viewer == null) return;
  const c = galChar();
  if (!c) return;
  const len = (c.gallery || []).length;
  if (!len) return;
  galState.viewer = (galState.viewer + delta + len) % len;
  renderGallery();
};

App.galAddFiles = (event) => {
  const input = event.target;
  const files = [...((input.files) || [])];
  try { input.value = ""; } catch (e) {}
  if (files.length) galIngest(files);
};

App.galKeepPortrait = async () => {
  const c = galChar();
  if (!c) return;
  const src = galPortraitSource(c);
  if (!src) return toast("There's no portrait to add.");
  if (galState) galState.keptPortrait = true;
  let blob;
  try { blob = GAL.dataUrlToBlob(src); } catch (e) { return toast("Couldn't read the portrait image."); }
  const meta = await galCapture(c.id, blob, "portrait");
  if (galState) renderGallery();
  toast(meta ? "Portrait added to the gallery." : "That portrait is already in the gallery.");
};

App.galSetPortrait = async (id) => {
  const gallery = galState;
  const c = galChar();
  if (!c) return;
  const rec = await galRecord(id);
  if (!rec || !rec.full) return toast("That pic's image data is missing.");
  const dataUrl = await GAL.blobToDataUrl(rec.full);
  if (galState !== gallery) return;
  const frame = window.__pendingPortraitChar === c.id && $("portraitFrame");
  if (frame) {
    window.__pendingPortrait = dataUrl;
    window.__pendingPortraitBlob = null;
    window.__pendingPortraitChar = galState.charId;
    frame.innerHTML = `<img src="${esc(dataUrl)}" alt="">`;
    revealPhotoTools(true);
    toast("Portrait selected — hit Save character to keep it.");
  } else {
    c.portrait = dataUrl;
    await S.saveNovel(ui.novel, { immediate: true });
    renderAll();
    toast("Portrait updated.");
  }
};

App.galDownload = async (id) => {
  const c = galChar();
  if (!c) return;
  const rec = await galRecord(id);
  if (!rec || !rec.full) return toast("That pic's image data is missing.");
  const idx = galIndex(id) + 1;
  const base = X.slugify(c.name || "character") + "-" + (idx || 1);
  GAL.downloadBlob(rec.full, base + GAL.extFor(rec.full.type || (c.gallery || [])[idx - 1]?.mime));
};

App.galCaption = async (id, value) => {
  const c = galChar();
  if (!c) return;
  const g = (c.gallery || []).find(x => x.id === id);
  if (!g) return;
  const next = String(value || "").trim();
  if (next === (g.caption || "")) return;
  g.caption = next;
  await S.saveNovel(ui.novel, { immediate: true });
};

App.galAskDelete = (id) => {
  if (!galState) return;
  galState.confirmId = id;
  renderGallery();
};

App.galCancelDelete = () => {
  if (!galState) return;
  galState.confirmId = null;
  renderGallery();
};

App.galDelete = async (id) => {
  const c = galChar();
  if (!c) return;
  const old = c.gallery || [];
  c.gallery = old.filter(g => g.id !== id);
  try { await S.flushNovel(ui.novel); } catch (e) { c.gallery = old; throw e; }
  if (galState) { galState.confirmId = null; galState.viewer = null; }
  galForget(id);
  await GAL.remove(id);
  if (galState) renderGallery();
  toast("Removed from the gallery.");
};

App.galMove = async (id, delta) => {
  const c = galChar();
  if (!c || !c.gallery) return;
  const i = c.gallery.findIndex(g => g.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= c.gallery.length) return;
  const [g] = c.gallery.splice(i, 1);
  c.gallery.splice(j, 0, g);
  if (galState && galState.viewer === i) galState.viewer = j;
  await S.saveNovel(ui.novel, { immediate: true });
  if (galState) renderGallery();
};

/* ---------- new novel / delete / export ---------- */

App.openNewNovel = (preselect) => {
  if ((preselect === "erotic" || preselect === "dark") && !adultEnabled()) return App.adultOptInModal(preselect);
  ui.wizardMode = preselect === "general" ? "general" : (preselect === "erotic" || preselect === "dark") ? "erotic" : null;
  ui.wizardFlavour = preselect === "dark" ? "dark" : preselect === "erotic" ? "explicit" : null;
  if (ui.wizardMode) return App.wizardStep2();
  const card = (mode, icon, titleTxt, desc, fine) => `
    <button type="button" class="wiz-card ${ui.wizardMode === mode ? "selected" : ""}" data-mode="${mode}" onclick="App.wizardSelectMode('${mode}')" aria-pressed="${ui.wizardMode === mode}">
      <span class="wiz-card-icon">${icon}</span>
      <strong>${titleTxt}</strong>
      <span>${desc}</span>
      <small>${fine}</small>
    </button>`;
  const body = `
    <p class="wiz-q">${adultEnabled() ? `First — is this a <strong>general</strong> novel, or an <strong>18+</strong> one?` : `What kind of novel are you starting?`}</p>
    <div class="wiz-cards">
      ${card("general", "🗺", "General Novel", "Fantasy, adventure, mystery, sci-fi, horror, romance — any non-erotic story, written episode by episode.", "Rating, violence level and world rules. No erotic settings anywhere.")}
      ${adultEnabled() ? card("erotic", "🌹", "18+ Novel", "Adult fiction in ANY subject genre — you choose how it is written: Explicit erotic, or Dark trauma-realist. Coercion/blackmail, captivity, revenge and romance subjects are all available in either flavour.", "Heat/vocabulary and kink presets for the Explicit flavour; Adult rating and violence/language levels for Dark. Every character is an adult (18+).") : ""}
    </div>
    <p class="fineprint">You can switch the writing flavour and story progression later in the novel Bible — genre is only the subject. Your chapters, episodes and cast are kept either way.${adultEnabled() ? "" : ` <button type="button" class="linkbtn" onclick="App.enableAdultFeatures('wizard')">This studio also offers 18+ novels — show those too →</button>`}</p>`;
  openModal({
    title: "Start a new novel", icon: "✒", wide: true, body,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Cancel</button><button class="btn primary" id="wizNextBtn" onclick="App.wizardStep2()" ${ui.wizardMode ? "" : "disabled"}>Continue →</button>`,
  });
};

App.wizardSelectMode = (m) => {
  ui.wizardMode = m;
  document.querySelectorAll(".wiz-card").forEach(el => {
    const on = el.dataset.mode === m;
    el.classList.toggle("selected", on);
    el.setAttribute("aria-pressed", on ? "true" : "false");
  });
  const btn = $("wizNextBtn");
  if (btn) btn.disabled = false;
};

App.wizardStep2 = () => {
  const general = ui.wizardMode === "general";
  const erotic = !general;
  const glist = genresForMode(ui.wizardMode, { adultFeatures: adultEnabled() });
  const tlist = tonesForMode(ui.wizardMode);
  const flavourDefault = ui.wizardFlavour === "dark" ? "dark" : "explicit";
  const body = `
    <p class="wiz-q">${general ? "🗺 A general novel" : "🌹 An 18+ novel"} — the basics. You can change everything later in the Bible.</p>
    <div class="grid2">
      ${field("Title", "nv_title", "", { placeholder: general ? "e.g. The Salt Road" : "e.g. The Long Thaw" })}
      <label class="field"><span>Genre</span><select id="nv_genre">${options(glist, glist[0])}</select></label>
      <label class="field"><span>Tone</span><select id="nv_tone">${options(tlist, erotic ? tlist[1] : tlist[0])}</select></label>
      ${erotic ? `<label class="field"><span>Writing flavour</span><select id="nv_flavour">${options(FLAVOURS.filter(f => f.value !== "closed").map(f => ({ value: f.value, label: f.label, hint: f.hint })), flavourDefault, { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>` : `<label class="field"><span>Writing flavour</span><input value="Closed-door / general — fixed for a general novel" disabled></label>`}
      <label class="field"><span>Story progression</span><select id="nv_progression">${options(PROGRESSIONS.map(p => ({ value: p.value, label: p.label, hint: p.hint })), "none", { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>
      <label class="field"><span>Setting</span><input id="nv_setting" placeholder="${general ? "a drowned coastal kingdom, a generation ship…" : "a present-day city apartment, a snowbound cabin, a locked ward…"}"></label>
      <label class="field"><span>When the story unfolds</span><select id="nv_storyTime">${options(STORY_TIMES.filter(t => t.value !== "established").map(t => ({ value: t.value, label: t.value === "present" ? `Present day (${new Date().getFullYear()})` : t.label, hint: t.hint })), "present", { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>
      <label class="field"><span>Exact time (detail, optional)</span><input id="nv_storyTimeDetail" placeholder="e.g. summer 2026; or 1892; or the third year of the war"></label>
      ${general ? `<label class="field"><span>Rating</span><select id="nv_rating">${options(RATINGS.map(l => ({ value: l.value, label: l.label, hint: l.hint })), "teen", { valueKey: "value", labelKey: "label", hintKey: "hint" })}</select></label>` : ""}
      <label class="field span2"><span>Premise / logline</span><textarea id="nv_premise" rows="3" placeholder="Who wants what, against what odds, in what world? One or two sentences is plenty to start."></textarea></label>
      ${field("Viewpoint character's name", "nv_protagonist", "", { placeholder: "whose head are we in?" })}
      <label class="field"><span>Their gender</span><select id="nv_gender">${options(GENDERS, "female")}</select></label>
      <label class="field"><span>Narration</span><select id="nv_pov">${options(POV_MODES, "first", { valueKey: "value", labelKey: "label" })}</select></label>
      <label class="field"><span>Target length (words, 0 = none)</span><input id="nv_target" type="number" inputmode="numeric" value="${general ? 80000 : 0}"></label>
    </div>
    ${erotic ? `<label class="field span2"><span>Kinks in play (optional — Explicit flavour only)</span>${tagPickerHtml({ id: "nv_kinks", values: [], presets: KINK_PRESETS, placeholder: "Type a kink and press Enter, or browse…", browseLabel: "Browse kinks" })}</label>
    <p class="fineprint">Flavour chooses HOW the content is written; genre is only the subject — any genre (including coercion/blackmail, captivity, revenge…) can be written in any flavour. Progression is how the theme moves across the whole novel. All characters must be adults (18+); the Dark flavour fixes the Adult rating — set its violence/language levels in the Bible.</p>` : `<p class="fineprint">Flavour is fixed Closed-door for a general novel; genre is the subject. You can switch flavour (and pick any subject genre) later in the Bible once 18+ features are on.</p>`}`;
  openModal({
    title: general ? "New general novel" : "New 18+ novel", icon: "✒", wide: true, body,
    footer: `<button class="btn ghost" onclick="App.openNewNovel()">← Back</button><button class="btn primary" onclick="App.createNovel()">Create novel</button>`,
  });
};

App.createNovel = async () => {
  const audience = ui.wizardMode === "general" ? "general" : "erotic";
  const flavour = audience === "general" ? "closed" : (kvInputs("nv_flavour") === "dark" ? "dark" : "explicit");
  const mode = modeForFlavour(flavour);
  if (mode !== "general" && !adultEnabled()) await S.saveSettings({ adultFeatures: true });
  const n = S.createNovel({ mode, bible: { flavour, progression: kvInputs("nv_progression") || "none" } });
  n.mode = mode;
  n.bible = Object.assign(defaultBible(flavour), n.bible || {});
  n.bible.flavour = flavour;
  if ($("nv_progression")) n.bible.progression = kvInputs("nv_progression") || "none";
  n.title = kvInputs("nv_title") || "Untitled Novel";
  n.bible.genre = kvInputs("nv_genre") || n.bible.genre;
  n.bible.tone = kvInputs("nv_tone") || n.bible.tone;
  n.bible.setting = kvInputs("nv_setting");
  n.bible.storyTime = kvInputs("nv_storyTime") || "present";
  n.bible.storyTimeDetail = kvInputs("nv_storyTimeDetail");
  n.bible.povMode = kvInputs("nv_pov") || "first";
  if (flavour === "explicit" && $("nv_kinks")) n.bible.kinks = kvInputs("nv_kinks").split(",").map(s => s.trim()).filter(Boolean);
  if ($("nv_rating")) n.bible.rating = kvInputs("nv_rating") || "teen";
  if ($("nv_premise")) n.bible.premise = kvInputs("nv_premise");
  if ($("nv_target")) n.bible.targetWords = Math.max(0, parseInt(kvInputs("nv_target"), 10) || 0);
  // Dark-flavour defaults (Adult rating, graphic violence, strong language,
  // long-form plan) come from defaultBible("dark") above — driven by the
  // chosen FLAVOUR only, never by the genre picked.
  const name = kvInputs("nv_protagonist").trim();
  if (name) {
    const c = S.createCharacter({ name, gender: kvInputs("nv_gender") || "female", protagonist: true, pronouns: "" });
    n.characters.push(c);
    n.bible.povCharacterId = c.id;
  }
  const ch = S.createChapter(1, { title: "Chapter One" });
  ch.scenes.push(S.createScene({}));
  n.chapters.push(ch);
  n.lastChapterId = ch.id; n.lastSceneId = ch.scenes[0].id;
  await S.saveNovel(n, { immediate: true });
  logAct("novel_create", "Created a novel", n.title);
  App.closeModal();
  await openSavedNovel(n.id);
  toast(flavour === "closed" ? "General novel created. Add your cast, then direct the first episode." : flavour === "dark" ? "Dark-flavour 18+ novel created. Add your cast, then direct the first episode." : "Explicit 18+ novel created. Add your cast, then direct the first episode.");
};

App.confirmDeleteNovel = async (id) => {
  const e = S.getIndex().find(x => x.id === id);
  if (!(await confirmDialog(`Delete "${e ? e.title : "this novel"}" permanently? Export it first if you want to keep a copy.`))) return;
  try {
    const rec = await S.loadNovel(id);
    await S.deleteNovel(id);
    if (rec) await GAL.removeMany(GAL.imageIds(rec));
    logAct("novel_delete", "Deleted a novel", e ? e.title : "");
  } catch (err) {
    if (S.getIndex().some(item => item.id === id)) throw err;
    console.warn("gallery cleanup failed", err);
  }
  if (galState) App.closeGallery();
  if (ui.novel && ui.novel.id === id) {
    ui.novel = null; ui.mode = "library"; ui.editScene = false; ui.panelSceneId = null;
    ui.director = blankDirector();
    await S.saveSettings({ lastNovelId: null });
  }
  renderAll();
};

App.openExport = () => {
  const n = ui.novel;
  const s = X.novelStats(n);
  const gs = GAL.stats(n);
  openModal({
    title: "Export", icon: "⤓",
    body: `<p class="muted">${s.chapters} chapters · ${s.written}/${s.scenes} episodes written · ${s.words.toLocaleString()} words.</p>
      <div class="export-grid">
        <button class="btn ghost" onclick="App.doExport('md')">Markdown (.md)</button>
        <button class="btn ghost" onclick="App.doExport('txt')">Plain text (.txt)</button>
        <button class="btn ghost" onclick="App.doExport('html')">Web page (.html)</button>
        <button class="btn ghost" onclick="App.doExport('json')">Full backup (.json)</button>
      </div>
      <label class="check"><input type="checkbox" id="ex_imgs" ${gs.count ? "checked" : "disabled"} onchange="App.updateExportHint()"> include the cast pics (${gs.count} pic${gs.count === 1 ? "" : "s"}${gs.count ? " · " + fmtBytes(gs.bytes) : ""})</label>
      ${SHOW_PUBLIC_LIBRARY && n ? `<div class="pub-export-box"><strong>📚 Public library</strong><p class="muted small">Post this novel&rsquo;s prose to the shared library every reader of this page can browse. ${isAdultMode(n) ? (adultEnabled() ? "As an 18+ novel it will sit on the locked 18+ shelf behind the adult confirmation." : "Turn 18+ features on first (on the library screen). ") : "As a general novel it will be open to everyone. "}Cast sheets, notes and pics are not included.</p><button class="btn ghost" onclick="App.closeModal(); App.openPublishDialog()">Publish / manage listing…</button></div>` : ""}
      <p class="muted small" id="ex_hint">Backups include every character, beat, memory and version — keep one so nothing is ever lost.</p>
      <label class="btn ghost full file-btn">⬆ Restore a backup (.json)<input type="file" accept="application/json,.json" onchange="App.restoreBackup(event)"></label>`,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Close</button>`,
    onMount: () => App.updateExportHint(),
  });
};
App.updateExportHint = () => {
  const el = $("ex_hint");
  const box = $("ex_imgs");
  if (!el || !ui.novel) return;
  const gs = GAL.stats(ui.novel);
  if (!box || box.disabled || !box.checked) {
    el.textContent = "Backups include every character, beat, memory and version — keep one so nothing is ever lost.";
    return;
  }
  const approx = Math.round(gs.bytes * 1.37) + 40000;
  el.textContent = `Includes ${gs.count} pic${gs.count === 1 ? "" : "s"} — the backup file will be roughly ${fmtBytes(approx)}.`;
};
App.doExport = async (fmt) => {
  const n = ui.novel;
  logAct("export", "Exported a novel", `${(n && n.title) || ""} · ${fmt.toUpperCase()}`);
  if (fmt !== "json") { X.exportNovel(n, fmt); toast("Exported."); return; }
  const box = $("ex_imgs");
  let withImages = !box || box.checked;
  let payload = n;
  if (withImages && GAL.stats(n).count) {
    busy(true, "packing the gallery into the backup…");
    try {
      payload = await GAL.buildBackup(n);
    } catch (e) {
      console.error(e);
      withImages = false;
      payload = n;
    }
    busy(false);
  }
  X.exportNovel(payload, "json");
  const available = GAL.stats(n).count;
  const included = withImages ? GAL.stats(payload).count : 0;
  toast(included ? `Backup written with ${included}/${available} gallery pictures.` : "Backup written without gallery pictures.");
};
App.restoreBackup = async (event) => {
  const input = event && event.target;
  const file = input && input.files && input.files[0];
  if (!file) return;
  input.value = "";
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (e) {
    toast("That file isn't valid JSON.");
    return;
  }
  if (!data || typeof data !== "object") { toast("That doesn't look like a backup."); return; }
  const isBundle = Array.isArray(data.novels) && data.app === "novel-studio";
  if (!isBundle && (!data.bible || !Array.isArray(data.chapters))) {
    toast("That doesn't look like a novel backup.");
    return;
  }
  if (isBundle) {
    const existing = new Map(S.getIndex().map(e => [e.id, e]));
    let added = 0, skipped = 0, failed = 0;
    for (const item of data.novels) {
      if (!item || !item.bible || !Array.isArray(item.chapters)) { failed++; continue; }
      const old = existing.get(item.id);
      if (old && Number(old.updatedAt || 0) > Number(item.updatedAt || 0)) { skipped++; continue; }
      try {
        await restoreNovelPayload(item, { open: false, preserveId: true });
        added++;
      } catch (e) { console.error("backup item failed", e); failed++; }
    }
    // Profile details in a full backup restore only when explicitly confirmed.
    if (data.profile && typeof data.profile === "object") {
      const ok = await confirmDialog("Restore your profile details (name, bio, banner, photo) and activity log from this backup? Your current profile will be replaced.", { danger: false, yes: "Restore profile" });
      if (ok) {
        ui.profileName = String(data.profile.name || "").slice(0, 40);
        ui.profileBio = String(data.profile.bio || "").slice(0, 300);
        if (PROFILE_BANNERS.some(b => b.id === data.profile.banner)) ui.profileBanner = data.profile.banner;
        if (data.profile.joined) ui.profileJoined = String(data.profile.joined).slice(0, 40);
        ui.userAvatar = typeof data.profile.avatar === "string" ? data.profile.avatar : "";
        lsSet("ens_profileName.v1", ui.profileName);
        lsSet("ens_profileBio.v1", ui.profileBio);
        lsSet("ens_profileBanner.v1", ui.profileBanner);
        lsSet("ens_profileJoined.v1", ui.profileJoined);
        ACT.saveUserAvatar(ui.userAvatar);
        if (Array.isArray(data.activity)) {
          const clean = data.activity.filter(e => e && typeof e.t === "number" && typeof e.kind === "string");
          try { localStorage.setItem("ens_userActivity.v1", JSON.stringify(clean.slice(-2500))); } catch (e) {}
        }
      }
    }
    logAct("backup", "Imported full backup", `${added} novels`);
    renderAll();
    toast(`Backup imported: ${added} novel${added === 1 ? "" : "s"} restored${skipped ? `, ${skipped} newer kept` : ""}${failed ? `, ${failed} skipped` : ""}.`);
    return;
  }
  if (ui.novel) { syncDirector(); await S.flushNovel(ui.novel); }
  await restoreNovelPayload(data, { open: true });
};

async function restoreNovelPayload(data, { open = true, preserveId = false } = {}) {
  const n = S.normalizeNovel(data, preserveId && typeof data.id === "string" && data.id ? { id: data.id } : {});
  if (!data.title) n.title = "Restored novel";
  ensureStructure(n);
  closeModal();
  let galInfo = { restored: 0, dropped: 0 };
  try {
    galInfo = await GAL.restore(n);
  } catch (e) {
    console.error("gallery restore failed", e);
  }
  try {
    await S.saveNovel(n, { immediate: true });
    logAct("backup", "Restored a novel backup", n.title);
    const pics = galInfo.restored ? `, with ${galInfo.restored} pic${galInfo.restored === 1 ? "" : "s"}` : "";
    const lost = galInfo.dropped ? ` (${galInfo.dropped} pic${galInfo.dropped === 1 ? "" : "s"} had no image data in the backup)` : "";
    if (open) {
      toast(`Backup restored as a new novel${pics}.${lost}`);
      if (isGeneral(n) || adultEnabled()) await openSavedNovel(n.id);
      else { await returnToLibrary(); toast("18+ backup restored. Enable 18+ features to see it in the library."); }
    }
    return n;
  } catch (e) {
    console.error(e);
    if (!S.getIndex().some(e => e.id === n.id)) await GAL.removeMany(GAL.imageIds(n)).catch(() => {});
    toast("Could not save the restored novel: " + (e && e.message ? e.message : e));
  }
}

/* ---------- the storyteller's voice (transport, voices, audiobook) ---------- */

App.ttsToggle = () => {
  const st = TTS.getState();
  if (st.playing || st.paused) {
    if (st.paused) TTS.resume(); else TTS.pause();
    renderPlayer();
    return;
  }
  App.ttsSpeak();
};

App.ttsSpeak = (opts) => {
  const n = ui.novel;
  const sc = n ? S.currentScene(n) : null;
  if (ttsCfg().enabled === false) return toast("Turn on Read aloud in Voice settings first.");
  if (!sc || !sc.text) return toast("Write the episode first.");
  const perf = buildPerf(sc);
  if (!perf || !perf.segments.length) return toast("There's nothing here to read aloud.");
  try {
    TTS.speak(perf.segments, opts || {});
  } catch (e) {
    console.error(e);
    return toast("The voice couldn't start: " + (e && e.message ? e.message : e));
  }
  renderPlayer();
  // Direct the scene in the background — playback never waits for it.
  if (ttsCfg().ai && !S.getPerformance(sc)) queuePerformance(sc);
};

App.ttsPlayFromSentence = (i) => {
  if (ui.busy || action) return;
  const st = TTS.getState();
  if (st.playing || st.paused) {
    try { TTS.seekSentence(i); if (st.paused) TTS.resume(); } catch (e) {}
    renderPlayer();
  } else {
    App.ttsSpeak({ atSentence: i });
  }
};

App.ttsStop = () => { try { TTS.stop(); } catch (e) {} renderPlayer(); };
App.ttsStep = (d) => { try { TTS.step(d); } catch (e) {} renderPlayer(); };

App.ttsTrackSeek = (e) => {
  const tr = $("plTrack");
  if (!tr) return;
  const r = tr.getBoundingClientRect();
  const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
  const dur = TTS.getState().duration || 0;
  if (!dur) return;
  try { TTS.seekTime(frac * dur); } catch (err) {}
  renderPlayer();
};

const ENGINE_OPTS = [
  { value: "auto", label: "Best available (on-device neural)" },
  { value: "neural", label: "On-device neural — Kokoro" },
  { value: "system", label: "Local voices installed on this device" },
];

const QUALITY_OPTS = [
  { value: "precise", label: "Precise — cleanest (recommended)" },
  { value: "fast", label: "Fast — quicker, may hiss on some GPUs" },
];

function renderVoiceStudioStatus() {
  const el = $("vsStatus");
  if (el) el.textContent = ui.perfRunning ? (ui.perfStatus || "directing…") : voiceStatusText();
}


App.openVoice = () => {
  const n = ui.novel;
  if (!n) return;
  const cfg = ttsCfg();
  const mode = voiceMode(cfg);
  const cast = castFor(n, cfg);
  const charRows = n.characters.length
    ? n.characters.map((c) => {
        const list = [{ value: "", label: `auto — ${PF.voiceLabel(cast[c.id])}` }]
          .concat(PF.voicesForGender(c.gender).map((v) => ({ value: v.id, label: v.label })));
        return `<label class="field"><span>${esc(c.name || "unnamed")}</span>
          <select onchange="App.voiceCastSet('${c.id}', this.value)">${options(list, (cfg.cast && cfg.cast[c.id]) || "", { valueKey: "value", labelKey: "label" })}</select></label>`;
      }).join("")
    : `<p class="muted small span2">No characters yet.</p>`;
  const castBlock = mode === "character"
    ? `<h4 class="minor-head">Voice cast</h4><div class="grid2">${charRows}</div>`
    : mode === "gender"
      ? `<h4 class="minor-head">Cast</h4>
      <div class="grid2">
        <label class="field"><span>Women read as</span>
          <select onchange="App.voiceSet('femaleVoice', this.value)">${options(PF.voicesForGender("f").map((v) => ({ value: v.id, label: v.label })), cfg.femaleVoice || PF.DEFAULT_FEMALE_VOICE, { valueKey: "value", labelKey: "label" })}</select></label>
        <label class="field"><span>Men read as</span>
          <select onchange="App.voiceSet('maleVoice', this.value)">${options(PF.voicesForGender("m").map((v) => ({ value: v.id, label: v.label })), cfg.maleVoice || PF.DEFAULT_MALE_VOICE, { valueKey: "value", labelKey: "label" })}</select></label>
      </div>`
    : `<p class="muted small">One voice reads every line — narration, action and every character's dialogue alike.</p>`;
  const blurb = mode === "single"
    ? "The storyteller reads the episode aloud on this device — one voice for the whole story, leaning into the words that matter."
    : mode === "gender"
      ? "The storyteller reads the episode aloud on this device — one voice for the women and one for the men, leaning into the words that matter."
      : "The storyteller reads the episode aloud on this device — a voice for each character, leaning into the words that matter.";
  const body = `
    <div class="voice-studio">
      <p class="muted small">${blurb}</p>
      <div class="grid2">
        <label class="field"><span>Who speaks</span>
          <select onchange="App.voiceSet('voices', this.value)">${options(PF.VOICE_MODES.map((m) => ({ value: m.id, label: m.label + " — " + m.hint })), mode, { valueKey: "value", labelKey: "label" })}</select></label>
        <label class="field"><span>${mode === "character" ? "Narrator voice" : "Storyteller voice"}</span>
          <select onchange="App.voiceSet('narrator', this.value)">${options(PF.VOICE_OPTIONS.map((v) => ({ value: v.id, label: v.label })), cfg.narrator, { valueKey: "value", labelKey: "label" })}</select></label>
        <label class="field"><span>Engine</span>
          <select onchange="App.voiceSet('engine', this.value)">${options(ENGINE_OPTS, cfg.engine, { valueKey: "value", labelKey: "label" })}</select></label>
        <label class="field"><span>Voice precision</span>
          <select onchange="App.voiceSet('quality', this.value)">${options(QUALITY_OPTS, cfg.quality || "precise", { valueKey: "value", labelKey: "label" })}</select></label>
        <label class="field"><span>Emphasis — how hard it leans on the dirty words</span>
          <select onchange="App.voiceSet('emphasis', this.value)">${options(PF.EMPHASIS_LEVELS.map((e) => ({ value: e.id, label: e.label + " — " + e.hint })), cfg.emphasis, { valueKey: "value", labelKey: "label" })}</select></label>
        <label class="field"><span>Reading speed — <b id="vsRateVal">${Number(cfg.rate).toFixed(2)}×</b></span>
          <input type="range" min="0.6" max="1.5" step="0.05" value="${Number(cfg.rate)}" oninput="App.voiceSet('rate', Number(this.value))"></label>
        <label class="field"><span>Room — how close the storyteller sits</span>
          <input type="range" min="0" max="1" step="0.05" value="${cfg.room == null ? 0.35 : Number(cfg.room)}" oninput="App.voiceSet('room', Number(this.value))"></label>
      </div>
      <label class="check"><input type="checkbox" ${cfg.ai ? "checked" : ""} onchange="App.voiceSet('ai', this.checked)"> AI director — sends episode text to Perchance AI for voice direction. The model reads each line and tells the voice the mood, the pace, and what to savour.</label>
      <label class="check"><input type="checkbox" ${cfg.unifiedDialogue ? "checked" : ""} onchange="App.voiceSet('unifiedDialogue', this.checked)"> Read dialogue exactly like narration — spoken lines use the narration speed, pitch and level instead of their own dialogue delivery. (Use this if dialogue sounds like the accent shifts.)</label>
      <label class="check"><input type="checkbox" ${cfg.highlight !== false ? "checked" : ""} onchange="App.voiceSet('highlight', this.checked)"> Highlight the sentence being spoken in the reader.</label>
      <label class="check"><input type="checkbox" ${cfg.enabled !== false ? "checked" : ""} onchange="App.voiceSet('enabled', this.checked)"> Read aloud.</label>
      ${castBlock}
      <h4 class="minor-head">This episode</h4>
      <div class="row wrap">
        <button class="btn ghost small" onclick="App.voiceTest()">▶ Test the voice</button>
        <button class="btn ghost small" onclick="App.voiceDirect()">✦ Direct this episode</button>
        <button class="btn ghost small" onclick="App.voicePreRender()">⇩ Get it ready</button>
        <button class="btn ghost small" onclick="App.voiceExport()">⤓ Save it as audio</button>
      </div>
      <p class="fineprint" id="vsStatus">${esc(ui.perfRunning ? (ui.perfStatus || "directing…") : voiceStatusText())}</p>
      <p class="fineprint">The voice runs entirely on this device (Kokoro-82M). The first run downloads the model and can take a while. If neural audio is unavailable, playback can use installed local voices; WAV export still requires the neural engine.</p>
    </div>`;
  openModal({
    title: "The storyteller's voice", icon: "🎙", wide: true, body,
    footer: `<button class="btn ghost" onclick="App.closeModal()">Close</button>
             <button class="btn primary" onclick="App.closeModal(); App.ttsSpeak()">▶ Read the episode</button>`,
  });
};

App.voiceSet = async (key, val) => {
  if (key === "enabled") {
    await S.saveTts({ enabled: !!val });
    if (val) warmVoice(ui.novel);
    else { try { TTS.stop(); } catch (e) {} }
    renderAll();
    renderVoiceStudioStatus();
    return;
  }
  if (key === "volume") { TTS.setVolume(val); await S.saveTts({ volume: val }); }
  else if (key === "engine") { await S.saveTts({ engine: val }); warmVoice(ui.novel); }
  else if (key === "quality") { await S.saveTts({ quality: val }); warmVoice(ui.novel); renderVoiceStudioStatus(); }
  else if (key === "room") { TTS.setRoom(val); await S.saveTts({ room: val }); }
  else await S.saveTts({ [key]: val });
  if (key === "narrator" || key === "voices" || key === "femaleVoice" || key === "maleVoice") warmVoice(ui.novel);
  if (key === "rate") {
    const el = $("vsRateVal");
    if (el) el.textContent = Number(val).toFixed(2) + "×";
  }
  // the shape of the studio depends on the mode, so rebuild it in place when that changes
  if (key === "voices" && document.querySelector("#modalRoot .voice-studio")) App.openVoice();
  renderPlayer();
  renderStage();
  renderVoiceStudioStatus();
};

App.voiceCastSet = async (id, voice) => {
  const cast = Object.assign({}, S.getTts().cast || {});
  if (voice) cast[id] = voice; else delete cast[id];
  await S.saveTts({ cast });
  warmVoice(ui.novel);
  renderVoiceStudioStatus();
};

App.voiceTest = () => {
  if (ui.busy || action) return;
  const cfg = ttsCfg();
  const sample = "«Come here,» she said, and her voice dropped to almost nothing. «I want to hear you say my name.» ‹He stepped closer, and the room went very quiet.›";
  const perf = PF.buildPerformance(sample, Object.assign(perfOpts(ui.novel, cfg), {
    rate: cfg.rate, emphasis: cfg.emphasis, unifiedDialogue: !!cfg.unifiedDialogue,
  }));
  try {
    TTS.warm({ engine: cfg.engine, quality: cfg.quality, voices: perf.voices });
    TTS.speak(perf.segments, {});
  } catch (e) { toast("The voice couldn't start."); }
  renderPlayer();
  renderVoiceStudioStatus();
};

App.voiceDirect = async () => {
  const sc = ui.novel ? S.currentScene(ui.novel) : null;
  if (!sc || !sc.text) return toast("Write the episode first.");
  if (ui.perfRunning) return toast("Already directing this episode.");
  S.clearPerformance(sc);
  await queuePerformance(sc);
  renderVoiceStudioStatus();
};

App.voicePreRender = async () => {
  const sc = ui.novel ? S.currentScene(ui.novel) : null;
  const perf = buildPerf(sc);
  if (!perf) return toast("There's nothing to prepare yet.");
  const el = $("vsStatus");
  if (el) el.innerHTML = `<span class="spinner"></span>rendering the voice…`;
  try {
    const frac = await TTS.preRender(perf.segments, (p) => { if (el) el.textContent = `rendering the voice… ${Math.round(p * 100)}%`; });
    if (el) el.textContent = frac ? "ready — playback will start instantly now." : "the device's own voice needs no preparing.";
  } catch (e) {
    if (el) el.textContent = "rendering failed: " + (e && e.message ? e.message : e);
  }
};

App.voiceExport = async () => {
  const sc = ui.novel ? S.currentScene(ui.novel) : null;
  const perf = buildPerf(sc);
  if (!perf) return toast("There's nothing to export yet.");
  const el = $("vsStatus");
  if (el) el.innerHTML = `<span class="spinner"></span>rendering the audiobook…`;
  busy(true, "rendering the episode as audio…");
  try {
    const blob = await TTS.exportWav(perf.segments, (p) => { if (el) el.textContent = `rendering the audiobook… ${Math.round(p * 100)}%`; });
    const ch = S.currentChapter(ui.novel);
    const idx = ch ? ch.scenes.indexOf(sc) + 1 : 0;
    const name = `${ui.novel.title || "episode"} — episode ${idx}`
      .replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 70);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name + ".wav";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    if (el) el.textContent = "audiobook saved to your downloads.";
    toast("Audiobook saved.");
  } catch (e) {
    console.error(e);
    if (el) el.textContent = "export failed: " + (e && e.message ? e.message : e);
  }
  busy(false);
};

/* ---------- global exposure for inline handlers ---------- */

// Lock mutations across awaited dialogs, storage and AI calls. Non-mutating panel
// controls and the Stop button remain available while a task runs.
let action = null;
const exclusiveActions = [
  "toLibrary", "openNovel", "addChapter", "addScene", "deleteScene", "saveSceneEdit", "saveSceneTitle",
  "writeScene", "continueScene", "regenerate", "doRevise", "restoreVersion", "clearVersions", "startAuto",
  "rebuildChapterRecap", "rebuildSynopsis", "reprocessScene", "checkContinuity", "moveScene", "doGeneratePlan",
  "illustrateScene", "removeIllustration", "pickAttempt", "psWriteAI", "psTest", "psReset", "addPlannedScenes", "doGenerateArcBrainstorm", "addArcBrainstorm", "doGenerateCorruptionArc", "addCorruptionArc", "saveWorldEntry", "confirmDeleteWorldEntry", "suggestWorld", "addSuggestedWorld",
  "saveChapterEditor", "deleteChapter", "saveBible", "saveCharacter", "confirmDeleteCharacter", "doGenerateCharacter", "genPortrait",
  "createNovel", "confirmDeleteNovel", "doExport", "restoreBackup", "voiceExport", "galSetPortrait", "galDelete", "galMove", "frReplaceFirst", "frReplaceAll",
];
// These internal calls run within the same task rather than acquiring it again.
const openSavedNovel = App.openNovel;
const returnToLibrary = App.toLibrary;
const writeAutoScene = App.writeScene;
for (const name of exclusiveActions) {
  const fn = App[name];
  App[name] = async (...args) => {
    if (action || ui.busy) return toast("Wait for the current task to finish first.");
    action = name;
    try { return await fn(...args); }
    catch (e) { toast("Could not complete this action: " + e.message); }
    finally { action = null; if (ui.busy) busy(false); }
  };
}
for (const name of ["selectChapter", "selectScene", "setView", "toggleEditScene", "toggleFocus", "clearBeat", "ttsSpeak", "ttsToggle", "voiceSet"]) {
  const fn = App[name];
  App[name] = (...args) => {
    if (action || ui.busy) return toast("Wait for the current task to finish first.");
    return fn(...args);
  };
}

window.App = App;
window.ui = ui;
