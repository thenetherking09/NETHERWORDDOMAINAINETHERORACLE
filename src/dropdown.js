// Themed dropdown / listbox / tag-picker widgets.
// Native <select> elements keep working (they stay in the DOM as the value holder)
// but are replaced on screen by a consistent, searchable, keyboard-friendly menu.

const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

let layerEl = null;
let current = null;

function layer() {
  if (!layerEl || !layerEl.isConnected) {
    layerEl = document.createElement("div");
    layerEl.id = "ddLayer";
    document.body.appendChild(layerEl);
  }
  return layerEl;
}

export function isListOpen() { return !!current; }

export function closeAll() {
  if (!current) return;
  const { el, anchor } = current;
  current = null;
  if (anchor) anchor.classList.remove("dd-open");
  el.classList.add("closing");
  setTimeout(() => el.remove(), 90);
}

function rectOf(el) {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

function place(menu, anchor, align) {
  const r = anchor.getBoundingClientRect();
  // Available space is the visual viewport (smaller than the layout viewport
  // when a mobile keyboard is up or the URL bar shows), so re-placement after
  // a resize keeps the menu on the visible screen instead of under the keyboard.
  const vv = window.visualViewport;
  const vw = vv && vv.width ? vv.width : window.innerWidth;
  const vh = vv && vv.height ? vv.height : window.innerHeight;
  const ox = vv ? vv.offsetLeft : 0;
  const oy = vv ? vv.offsetTop : 0;
  const w = Math.min(Math.max(r.width, 210), vw - 16);
  menu.style.width = w + "px";
  menu.style.visibility = "hidden";
  menu.style.left = "-9999px";
  menu.style.top = "0px";
  const mh = menu.offsetHeight;
  let left = align === "end" ? r.right - w : r.left;
  left = Math.max(ox + 8, Math.min(left, ox + vw - w - 8));
  let top = r.bottom + 5;
  if (top + mh > oy + vh - 8) top = Math.max(oy + 8, r.top - 5 - mh);
  menu.style.left = left + "px";
  menu.style.top = top + "px";
  menu.style.visibility = "";
  return rectOf(anchor);
}

// Focusing must never scroll the page: in mobile Firefox/WebKit the default
// focus scroll both jumps the layout and fires the scroll handler below,
// which used to flash the menu shut the moment it opened.
function focusNoScroll(el) {
  if (!el || typeof el.focus !== "function") return;
  if (current) current.openedAt = performance.now();
  try { el.focus({ preventScroll: true }); }
  catch { el.focus(); }
}

function rePlaceCurrent() {
  if (!current) return;
  if (!current.anchor || !current.anchor.isConnected) { closeAll(); return; }
  current.rect = place(current.el, current.anchor, current.align);
}

// Only dismiss when the anchor has *really* moved in the viewport. Scrolls
// elsewhere, scrolls inside the menu, and focus/URL-bar jitter that leave the
// anchor where it was must not close it. In the first moments after opening
// (or after a toggle refocus) an engine that scrolls despite preventScroll
// moves the anchor too — re-place onto the anchor instead of closing.
const ANCHOR_MOVE_TOLERANCE = 2;
const OPEN_SETTLE_MS = 350;

function anchorReallyMoved() {
  if (!current || !current.anchor || !current.rect) return false;
  if (!current.anchor.isConnected) return true;
  const r = rectOf(current.anchor), p = current.rect;
  if ((!r.width || !r.height) && p.width > 0 && p.height > 0) return true;
  return Math.abs(r.left - p.left) > ANCHOR_MOVE_TOLERANCE
    || Math.abs(r.top - p.top) > ANCHOR_MOVE_TOLERANCE
    || Math.abs(r.right - p.right) > ANCHOR_MOVE_TOLERANCE
    || Math.abs(r.bottom - p.bottom) > ANCHOR_MOVE_TOLERANCE;
}

function onScrollAway(e) {
  if (!current) return;
  if (e.target && current.el.contains(e.target)) return;
  if (!anchorReallyMoved()) return;
  if (performance.now() - (current.openedAt || 0) < OPEN_SETTLE_MS) { rePlaceCurrent(); return; }
  closeAll();
}

let resizeRaf = 0;
function onResize() {
  if (!current) return;
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    rePlaceCurrent();
  });
}

let listenersBound = false;
function bindGlobal() {
  if (listenersBound) return;
  listenersBound = true;
  document.addEventListener("pointerdown", (e) => {
    if (!current) return;
    if (current.el.contains(e.target)) return;
    if (current.anchor && current.anchor.contains(e.target)) return;
    closeAll();
  }, true);
  // Resize (rotation, URL bar, zoom, virtual keyboard) re-places the menu
  // onto its anchor — it must never dismiss it: focusing a search box alone
  // can resize the viewport in mobile engines, which flashed menus shut.
  window.addEventListener("resize", onResize);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", onResize);
  window.addEventListener("scroll", onScrollAway, true);
}

/**
 * Generic themed menu.
 * items: [{ value, label, hint?, disabled?, checked?, group? }]
 * onPick(value, item)  — called on selection
 * onToggle(value, item) — if provided, menu stays open and items toggle
 */
export function openList({ anchor, items = [], onPick, onToggle, search = false, selected = null, placeholder = "Search…", emptyText = "Nothing here", align = "start", header = "" }) {
  bindGlobal();
  closeAll();
  const menu = document.createElement("div");
  menu.className = "dd-menu";
  menu.setAttribute("role", "listbox");

  if (header) {
    const h = document.createElement("div");
    h.className = "dd-header";
    h.textContent = header;
    menu.appendChild(h);
  }

  let searchInput = null;
  if (search) {
    const box = document.createElement("div");
    box.className = "dd-search";
    box.innerHTML = `<span class="dd-search-icon">⌕</span><input type="text" placeholder="${esc(placeholder)}" aria-label="Search options">`;
    menu.appendChild(box);
    searchInput = box.querySelector("input");
  }

  const list = document.createElement("div");
  list.className = "dd-list";
  menu.appendChild(list);

  const empty = document.createElement("div");
  empty.className = "dd-empty";
  empty.textContent = emptyText;
  empty.hidden = true;
  menu.appendChild(empty);

  const byValue = new Map();
  items.forEach((it, i) => {
    if (it.group) {
      const g = document.createElement("div");
      g.className = "dd-group";
      g.textContent = it.group;
      list.appendChild(g);
      return;
    }
    const b = document.createElement("button");
    b.type = "button";
    b.className = "dd-item";
    b.dataset.value = String(it.value);
    b.dataset.idx = String(i);
    if (it.disabled) b.disabled = true;
    const isSel = it.checked != null ? it.checked : (selected != null && String(it.value) === String(selected));
    if (isSel) b.classList.add("is-selected");
    b.setAttribute("role", "option");
    b.setAttribute("aria-selected", isSel ? "true" : "false");
    b.innerHTML = `<span class="dd-check">${isSel ? "✓" : ""}</span>
      ${it.icon ? `<span class="dd-icon">${esc(it.icon)}</span>` : ""}
      <span class="dd-item-body"><span class="dd-item-label">${esc(it.label)}</span>${it.hint ? `<span class="dd-item-hint">${esc(it.hint)}</span>` : ""}</span>`;
    list.appendChild(b);
    byValue.set(String(it.value), { b, it });
  });

  layer().appendChild(menu);
  current = { el: menu, anchor, align, rect: null, openedAt: performance.now() };
  if (anchor) anchor.classList.add("dd-open");
  current.rect = place(menu, anchor, align);

  const visibleButtons = () => [...list.querySelectorAll(".dd-item")].filter((b) => !b.hidden && !b.disabled);

  function scrollItemIntoList(b) {
    // Adjust ONLY the menu list's own scrollTop — scrollIntoView would also
    // scroll window/page/modal ancestors (and fire onScrollAway).
    const lr = list.getBoundingClientRect(), r = b.getBoundingClientRect();
    if (r.top < lr.top) list.scrollTop -= lr.top - r.top;
    else if (r.bottom > lr.bottom) list.scrollTop += r.bottom - lr.bottom;
  }

  function focusFirst(at = "selected") {
    const all = visibleButtons();
    all.forEach((b) => b.classList.remove("focused"));
    const sel = at === "end" ? all.at(-1) : at === "start" ? all[0] : all.find((b) => b.classList.contains("is-selected")) || all[0];
    if (sel) { sel.classList.add("focused"); scrollItemIntoList(sel); }
  }
  function move(delta) {
    const all = visibleButtons();
    if (!all.length) return;
    let i = all.findIndex((b) => b.classList.contains("focused"));
    i = i === -1 ? (delta > 0 ? 0 : all.length - 1) : (i + delta + all.length) % all.length;
    all.forEach((b) => b.classList.remove("focused"));
    all[i].classList.add("focused");
    scrollItemIntoList(all[i]);
  }
  function accept() {
    const all = visibleButtons();
    const b = all.find((x) => x.classList.contains("focused"));
    if (b) pick(b);
  }
  function pick(b) {
    const ev = onToggle || onPick;
    if (!ev || current?.el !== menu || !anchor?.isConnected) return;
    const it = byValue.get(b.dataset.value).it;
    if (onToggle) {
      const now = !b.classList.contains("is-selected");
      b.classList.toggle("is-selected", now);
      b.setAttribute("aria-selected", now ? "true" : "false");
      b.querySelector(".dd-check").textContent = now ? "✓" : "";
      onToggle(it.value, it);
      if (searchInput) setTimeout(() => { focusNoScroll(searchInput); if (current?.el === menu) rePlaceCurrent(); }, 0);
    } else {
      onPick(it.value, it);
    }
  }

  menu.addEventListener("click", (e) => {
    const b = e.target.closest(".dd-item");
    if (b && !b.disabled) pick(b);
  });
  menu.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Home") { e.preventDefault(); focusFirst("start"); }
    else if (e.key === "End") { e.preventDefault(); focusFirst("end"); }
    else if (e.key === "Enter") { e.preventDefault();
      const item = e.target.closest(".dd-item");
      if (item) pick(item); else accept(); }
    else if (e.key === "Escape") { e.preventDefault(); closeAll(); focusNoScroll(anchor); }
  });

  if (searchInput) {
    searchInput.addEventListener("input", () => {
      const q = searchInput.value.trim().toLowerCase();
      let any = false;
      for (const b of list.querySelectorAll(".dd-item")) {
        const it = byValue.get(b.dataset.value).it;
        const hay = (it.label + " " + (it.hint || "")).toLowerCase();
        const show = !q || hay.includes(q);
        b.hidden = !show;
        if (show) any = true;
      }
      empty.hidden = any;
      focusFirst();
    });
    setTimeout(() => {
      focusNoScroll(searchInput);
      if (current?.el === menu) rePlaceCurrent();
    }, 0);
  } else {
    setTimeout(() => {
      menu.tabIndex = -1;
      focusNoScroll(menu);
      focusFirst();
      if (current?.el === menu) rePlaceCurrent();
    }, 0);
  }

  return { close: closeAll };
}

/* ---------------- native <select> enhancement ---------------- */

function syncLabel(wrap, sel) {
  const label = wrap.querySelector(".dd-label");
  if (!label) return;
  const opt = sel.selectedOptions && sel.selectedOptions[0];
  label.textContent = opt ? opt.textContent.trim() : "";
  wrap.classList.toggle("dd-empty-value", !opt || opt.value === "");
}

function itemsFromSelect(sel) {
  return [...sel.options].map((o) => ({
    value: o.value,
    label: o.textContent.trim(),
    hint: o.dataset.hint || "",
    disabled: o.disabled,
  }));
}

function enhanceSelect(sel) {
  const wrap = document.createElement("div");
  wrap.className = "dd";
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  sel.hidden = true;
  sel.tabIndex = -1;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "dd-btn";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.innerHTML = `<span class="dd-label"></span><span class="dd-caret" aria-hidden="true"></span>`;
  wrap.appendChild(btn);
  syncLabel(wrap, sel);

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (current && current.anchor === btn) { closeAll(); return; }
    const items = itemsFromSelect(sel);
    openList({
      anchor: btn,
      items,
      selected: sel.value,
      search: items.length > 11,
      placeholder: "Filter…",
      onPick: (v) => {
        sel.value = v;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        sel.dispatchEvent(new Event("input", { bubbles: true }));
        syncLabel(wrap, sel);
        closeAll();
        focusNoScroll(btn);
      },
    });
  });
  btn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      btn.click();
    }
  });
}

export function enhance(root = document) {
  const scope = root.querySelectorAll ? root : document;
  for (const sel of scope.querySelectorAll("select:not([data-ddx])")) {
    sel.dataset.ddx = "1";
    enhanceSelect(sel);
  }
  for (const tp of scope.querySelectorAll(".tagpick:not([data-tpx])")) {
    tp.dataset.tpx = "1";
    enhanceTagPick(tp);
  }
}

/* ---------------- tag picker (kinks, limits, …) ---------------- */

export function tagPickerHtml({ id, values = [], presets = [], placeholder = "", browseLabel = "Browse…" }) {
  return `<div class="tagpick" data-tpid="${esc(id)}" data-presets="${esc(presets.join("\u0001"))}">
    <div class="tagpick-chips"></div>
    <div class="tagpick-row">
      <input class="tagpick-input" type="text" placeholder="${esc(placeholder)}" autocomplete="off">
      <button type="button" class="btn ghost small tagpick-browse">${esc(browseLabel)}</button>
    </div>
    <input type="hidden" id="${esc(id)}" value="${esc(values.join(", "))}">
  </div>`;
}

function readValues(tp) {
  return (tp.querySelector("input[type=hidden]").value || "").split(",").map((s) => s.trim()).filter(Boolean);
}
function writeValues(tp, vals) {
  tp.querySelector("input[type=hidden]").value = vals.join(", ");
}

function renderChips(tp) {
  const box = tp.querySelector(".tagpick-chips");
  const vals = readValues(tp);
  box.innerHTML = vals.map((v) => `<span class="tagpick-chip">${esc(v)}<button type="button" class="tagpick-x" data-v="${esc(v)}" aria-label="Remove">✕</button></span>`).join("");
  box.classList.toggle("is-empty", vals.length === 0);
}

function addValue(tp, raw) {
  const parts = String(raw || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return;
  const vals = readValues(tp);
  for (const p of parts) if (!vals.some((v) => v.toLowerCase() === p.toLowerCase())) vals.push(p);
  writeValues(tp, vals);
  renderChips(tp);
}

function enhanceTagPick(tp) {
  const presets = (tp.dataset.presets || "").split("\u0001").filter(Boolean);
  const input = tp.querySelector(".tagpick-input");
  const browse = tp.querySelector(".tagpick-browse");
  renderChips(tp);

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); addValue(tp, input.value); input.value = ""; }
    else if (e.key === "Backspace" && !input.value) {
      const vals = readValues(tp);
      vals.pop();
      writeValues(tp, vals);
      renderChips(tp);
    }
  });
  input.addEventListener("blur", () => { if (input.value.trim()) { addValue(tp, input.value); input.value = ""; } });
  tp.querySelector(".tagpick-chips").addEventListener("click", (e) => {
    const x = e.target.closest(".tagpick-x");
    if (!x) return;
    writeValues(tp, readValues(tp).filter((v) => v !== x.dataset.v));
    renderChips(tp);
  });
  browse.addEventListener("click", () => {
    const selected = readValues(tp).map((v) => v.toLowerCase());
    const custom = readValues(tp).filter((v) => !presets.some((p) => p.toLowerCase() === v.toLowerCase()));
    const items = [
      ...presets.map((p) => ({ value: p, label: p, checked: selected.includes(p.toLowerCase()) })),
      ...custom.map((p) => ({ value: p, label: p, checked: true })),
    ];
    openList({
      anchor: browse,
      items,
      search: true,
      placeholder: "Search kinks…",
      header: "Toggle to add or remove",
      align: "end",
      onToggle: (v) => {
        const vals = readValues(tp);
        const i = vals.findIndex((x) => x.toLowerCase() === v.toLowerCase());
        if (i === -1) vals.push(v); else vals.splice(i, 1);
        writeValues(tp, vals);
        renderChips(tp);
      },
    });
  });
}
