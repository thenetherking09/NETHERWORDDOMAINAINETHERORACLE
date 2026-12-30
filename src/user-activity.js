// Reader-level profile data — activity log, profile photo, stats and achievements.
// Deliberately separate from any character in a novel: this is the writer's own profile.
// All of it stays in this browser (localStorage); nothing is sent anywhere.

const KEY = "ens_userActivity.v1";
const AVATAR_KEY = "ens_userAvatar.v1";
const ACH_SEEN_KEY = "ens_achievementsSeen.v1";
const MAX_ENTRIES = 2500;
const DAY = 86400000;

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localDay = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const fmtDay = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
const fmtFullDay = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const fmtTime = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function loadActivity() {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(arr)) return [];
    return arr.filter(x => x && typeof x.t === "number" && typeof x.kind === "string")
      .map(x => ({ t: x.t, kind: x.kind, label: String(x.label || "").slice(0, 180), detail: String(x.detail || "").slice(0, 140) }));
  } catch (e) { return []; }
}

function saveActivity(arr) {
  try { localStorage.setItem(KEY, JSON.stringify(arr.slice(-MAX_ENTRIES))); } catch (e) { /* private mode */ }
}

export function recordActivity(kind, label = "", detail = "") {
  const arr = loadActivity();
  arr.push({ t: Date.now(), kind, label: String(label).slice(0, 180), detail: String(detail).slice(0, 140) });
  saveActivity(arr);
  return arr[arr.length - 1];
}

export function getUserAvatar() {
  try { return localStorage.getItem(AVATAR_KEY) || ""; } catch (e) { return ""; }
}

export function saveUserAvatar(dataUrl) {
  try {
    if (dataUrl) localStorage.setItem(AVATAR_KEY, dataUrl);
    else localStorage.removeItem(AVATAR_KEY);
  } catch (e) { /* private mode */ }
}

// Resize an uploaded photo to a small square JPEG so it fits comfortably in localStorage.
export function fileToAvatarDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith("image/")) { reject(new Error("Choose an image file.")); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not decode that image."));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        try { resolve(canvas.toDataURL("image/jpeg", 0.86)); }
        catch (e) { reject(new Error("Could not process that image.")); }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ---------- Stats computation (30-day window, previous 30 days for comparison) ----------
const ROWS = [
  ["Active days", (c) => c.activeDays],
  ["Novels created", (c) => c.kinds.novel_create || 0],
  ["Episodes written", (c) => c.kinds.episode_written || 0],
  ["Words written (est.)", (c) => Math.round((c.kinds.episode_written || 0) * 900)],
  ["Images generated", (c) => c.kinds.image_generated || 0],
  ["Exports & backups", (c) => (c.kinds.export || 0) + (c.kinds.backup || 0)],
  ["Profile updates", (c) => (c.kinds.profile_update || 0) + (c.kinds.avatar_update || 0)],
  ["Visits", (c) => c.kinds.visit || 0],
];

function collection(entries, startMs, endMs) {
  const inside = entries.filter(e => e.t >= startMs && e.t < endMs);
  const kinds = {};
  const days = {};
  for (const e of inside) {
    kinds[e.kind] = (kinds[e.kind] || 0) + 1;
    const k = dayKey(new Date(e.t));
    days[k] = (days[k] || 0) + 1;
  }
  return { entries: inside, kinds, days, activeDays: Object.keys(days).length, total: inside.length };
}

function streaks(activity, today) {
  const keys = new Set(activity.map(e => dayKey(new Date(e.t))));
  let current = 0;
  let cursor = new Date(today);
  if (!keys.has(dayKey(cursor))) cursor = new Date(cursor.getTime() - DAY);
  while (keys.has(dayKey(cursor))) { current++; cursor = new Date(cursor.getTime() - DAY); }
  if (!keys.size) return { current: 0, best: 0 };
  const sorted = [...keys].sort();
  let best = 0, run = 0, prev = null;
  for (const k of sorted) {
    if (prev) {
      const diff = Math.round((new Date(k + "T00:00:00") - new Date(prev + "T00:00:00")) / DAY);
      run = diff === 1 ? run + 1 : 1;
    } else run = 1;
    if (run > best) best = run;
    prev = k;
  }
  return { current, best };
}

function signed(n) { return n > 0 ? "+" + n : String(n); }

export function computeUserStats(activity, ctx = {}) {
  const now = Date.now();
  const today = localDay(now);
  const start = new Date(today.getTime() - 29 * DAY);
  const prevEnd = new Date(start.getTime());
  const prevStart = new Date(prevEnd.getTime() - 29 * DAY);
  const endMs = today.getTime() + DAY;

  const cur = collection(activity, start.getTime(), endMs);
  const prev = collection(activity, prevStart.getTime(), prevEnd.getTime());

  const days = [];
  let busiest = { count: 0, date: null };
  for (let i = 0; i < 30; i++) {
    const d = new Date(start.getTime() + i * DAY);
    const count = cur.days[dayKey(d)] || 0;
    days.push({ date: d, count, label: d.getDate() });
    if (count > busiest.count) busiest = { count, date: d };
  }
  const maxDay = Math.max(1, ...days.map(d => d.count));
  const st = streaks(activity, today);
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => ({ name, count: 0 }));
  for (const d of days) weekdays[(d.date.getDay() + 6) % 7].count += d.count;
  const maxWd = Math.max(1, ...weekdays.map(w => w.count));

  const recent = [...activity].sort((a, b) => b.t - a.t).slice(0, 36);
  const groups = [];
  for (const e of recent) {
    const key = dayKey(new Date(e.t));
    let g = groups.find(x => x.key === key);
    if (!g) { g = { key, date: fmtDay(new Date(e.t)), items: [] }; groups.push(g); }
    g.items.push({ ...e, time: fmtTime(e.t) });
  }

  const allTimeKinds = {};
  for (const e of activity) allTimeKinds[e.kind] = (allTimeKinds[e.kind] || 0) + 1;
  const activeDaysAll = new Set(activity.map(e => dayKey(new Date(e.t)))).size;
  const firstDay = activity.length ? localDay(Math.min(...activity.map(e => e.t))) : today;
  const daysOnSite = Math.max(1, Math.round((today - firstDay) / DAY) + 1);
  const last24 = activity.filter(e => e.t > now - DAY).length;

  const compareRows = ROWS.map(([label, fn]) => {
    const thisVal = fn(cur), prevVal = fn(prev);
    return { label, thisVal, prevVal, change: thisVal - prevVal };
  });

  const library = [
    { label: "Novels in your library", count: ctx.novels || 0, color: "#8b6dff" },
    { label: "Favorite novels", count: ctx.bookmarks || 0, color: "#b79cff" },
    { label: "Chapters", count: ctx.chapters || 0, color: "#6a4dff" },
    { label: "Episodes written", count: ctx.episodes || 0, color: "#30d158" },
    { label: "18+ novels", count: ctx.adultNovels || 0, color: "#fb5e92" },
  ];
  const libTotal = library.reduce((a, s) => a + s.count, 0);

  const communityRows = [
    ["Visits", ctx.visits || allTimeKinds.visit || 0],
    ["Novels created", allTimeKinds.novel_create || 0],
    ["Episodes written", allTimeKinds.episode_written || 0],
    ["Episodes revised", allTimeKinds.episode_revised || 0],
    ["Images generated", allTimeKinds.image_generated || 0],
    ["Exports & backups", (allTimeKinds.export || 0) + (allTimeKinds.backup || 0)],
    ["Bookmarks saved", ctx.bookmarks || 0],
    ["Days on Novel Studio", daysOnSite],
    ["Actions in last 24 hours", last24],
  ];

  return {
    range: `${fmtDay(start)} – ${fmtDay(today)}`,
    prevRange: `${fmtFullDay(prevStart)} – ${fmtFullDay(new Date(prevEnd.getTime() - DAY))}`,
    total: cur.total, activeDays: cur.activeDays, streak: st.current, bestStreak: st.best,
    days, maxDay, weekdays, maxWd, busiest, compareRows, groups, library, libTotal,
    communityRows, activeDaysAll,
  };
}

// ---------- Achievements (derived from real logged activity + library state) ----------
export const ACHIEVEMENTS = [
  { id: "first-visit", icon: "✦", title: "First Steps", desc: "Open Novel Studio for the first time.", goal: 1, measure: m => m.visits },
  { id: "first-novel", icon: "▦", title: "Opening Chapter", desc: "Create your first novel.", goal: 1, measure: m => m.novelCreate },
  { id: "first-episode", icon: "✒", title: "First Page", desc: "Write your first episode.", goal: 1, measure: m => m.episodes },
  { id: "episodes-10", icon: "▤", title: "Turning Pages", desc: "Write 10 episodes.", goal: 10, measure: m => m.episodes },
  { id: "episodes-50", icon: "❖", title: "Chapter Chronicler", desc: "Write 50 episodes.", goal: 50, measure: m => m.episodes },
  { id: "novels-3", icon: "▣", title: "Private Library", desc: "Have 3 novels in your library.", goal: 3, measure: m => m.novels },
  { id: "images-1", icon: "◉", title: "Visual Muse", desc: "Generate your first portrait or illustration.", goal: 1, measure: m => m.images },
  { id: "images-5", icon: "❋", title: "Gallery Keeper", desc: "Generate 5 images.", goal: 5, measure: m => m.images },
  { id: "exports-1", icon: "⤓", title: "Take It With You", desc: "Export a novel or full backup.", goal: 1, measure: m => m.exports },
  { id: "profile-1", icon: "☺", title: "Make It Yours", desc: "Update your profile details or photo.", goal: 1, measure: m => m.profileEdits },
  { id: "active-3", icon: "☼", title: "Regular Writer", desc: "Be active on 3 different days.", goal: 3, measure: m => m.activeDays },
  { id: "streak-7", icon: "✵", title: "Seven-Day Flame", desc: "Keep a 7-day activity streak.", goal: 7, measure: m => m.bestStreak },
];

function achievementMeasures(activity, ctx = {}, stats = null) {
  const kinds = {};
  for (const e of activity) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
  const s = stats || computeUserStats(activity, ctx);
  return {
    visits: Math.max(ctx.visits || 0, kinds.visit || 0),
    novelCreate: (kinds.novel_create || 0) + (ctx.novels || 0),
    episodes: Math.max(ctx.episodes || 0, kinds.episode_written || 0),
    novels: ctx.novels || 0,
    images: kinds.image_generated || 0,
    exports: (kinds.export || 0) + (kinds.backup || 0),
    profileEdits: (kinds.profile_update || 0) + (kinds.avatar_update || 0),
    activeDays: s.activeDaysAll,
    bestStreak: s.bestStreak,
  };
}

export function computeAchievements(activity, ctx = {}, stats = null) {
  const m = achievementMeasures(activity, ctx, stats);
  return ACHIEVEMENTS.map(a => {
    const raw = Math.max(0, Number(a.measure(m)) || 0);
    return { ...a, value: Math.min(raw, a.goal), raw, unlocked: raw >= a.goal };
  });
}

export function checkAchievementUnlocks(activity, ctx = {}) {
  let seen = new Set();
  try { seen = new Set(JSON.parse(localStorage.getItem(ACH_SEEN_KEY) || "[]")); } catch (e) { /* ignore */ }
  const list = computeAchievements(activity, ctx);
  const fresh = list.filter(a => a.unlocked && !seen.has(a.id));
  for (const a of list) if (a.unlocked) seen.add(a.id);
  try { localStorage.setItem(ACH_SEEN_KEY, JSON.stringify([...seen])); } catch (e) { /* private mode */ }
  return fresh;
}

export function renderAchievementsHtml(list) {
  const unlocked = list.filter(a => a.unlocked).length;
  const pct = list.length ? Math.round((unlocked / list.length) * 100) : 0;
  const cards = list.map(a => `<div class="st-ach ${a.unlocked ? "unlocked" : ""}" data-achievement="${esc(a.id)}" title="${esc(a.desc)}">
    <div class="st-ach-ic">${a.icon}</div>
    <div class="st-ach-body">
      <div class="st-ach-title"><b>${esc(a.title)}</b><span>${a.unlocked ? "Unlocked" : `${Math.min(a.value, a.goal)} / ${a.goal}`}</span></div>
      <p>${esc(a.desc)}</p>
      <div class="st-ach-track"><div class="st-ach-fill" style="width:${Math.min(100, Math.round((a.value / a.goal) * 100))}%"></div></div>
    </div>
  </div>`).join("");
  return `<section class="st-achievements">
    <h2><i>✦</i> <span>Achievements</span> <em>${unlocked} / ${list.length} unlocked</em></h2>
    <div class="st-ach-summary"><div class="st-ach-summary-bar"><div style="width:${pct}%"></div></div><span>${pct}% complete</span></div>
    <div class="st-ach-grid">${cards}</div>
  </section>`;
}

export function renderUserStatsHtml(s, achievementsHtml = "") {
  const bars = s.days.map((d, i) => {
    const showLabel = i === 0 || i === 9 || i === 19 || i === 29;
    const h = d.count ? Math.max(8, Math.round((d.count / s.maxDay) * 82)) : 3;
    return `<div class="st-bar-wrap" title="${esc(fmtFullDay(d.date))}: ${d.count} ${d.count === 1 ? "activity" : "activities"}">
      <div class="st-bar ${d.count ? "on" : "zero"}" style="height:${h}%"></div>
      <span class="st-bar-lbl">${showLabel ? d.label : ""}</span>
    </div>`;
  }).join("");

  const compare = s.compareRows.map(r => `<tr>
    <th>${esc(r.label)}</th><td>${r.thisVal}</td><td>${r.prevVal}</td>
    <td class="${r.change > 0 ? "pos" : r.change < 0 ? "neg" : ""}">${signed(r.change)}</td></tr>`).join("");

  const recent = s.groups.length ? s.groups.map(g => `<div class="st-rgroup">
    <span class="st-rdate">${esc(g.date)}</span>
    <div class="st-ritems">${g.items.map(it => `<div class="st-ritem" title="${esc(it.label)}${it.detail ? " — " + esc(it.detail) : ""}">
      <i>▶</i><div><div>${esc(it.label || "Activity")} <span class="st-ritem-time">· ${esc(it.time)}</span></div>${it.detail ? `<b>${esc(it.detail)}</b>` : ""}</div>
    </div>`).join("")}</div>
  </div>`).join("") : `<p class="st-empty">No activity recorded yet. Create a novel, write an episode, or save a favorite to see your history here.</p>`;

  const weekdays = s.weekdays.map(w => `<div class="st-wd" title="${esc(w.name)}: ${w.count} ${w.count === 1 ? "activity" : "activities"}">
    <div class="st-wd-track"><div class="st-wd-bar" style="height:${Math.max(4, Math.round((w.count / s.maxWd) * 100))}%"></div></div>
    <span>${w.name}</span><b>${w.count}</b>
  </div>`).join("");

  let acc = 0;
  const stops = s.library.map(l => {
    const from = s.libTotal ? (acc / s.libTotal) * 100 : 0;
    acc += l.count;
    const to = s.libTotal ? (acc / s.libTotal) * 100 : 0;
    return `${l.color} ${from.toFixed(2)}% ${to.toFixed(2)}%`;
  }).join(", ");
  const donutBg = s.libTotal ? `conic-gradient(${stops})` : "conic-gradient(var(--surface3) 0% 100%)";
  const legend = s.library.map(l => `<div class="st-leg"><span><i style="background:${l.color}"></i>${esc(l.label)}</span><b>${l.count}</b></div>`).join("");

  const comm = s.communityRows.map(([k, v]) => `<div class="st-drow"><span>${esc(k)}</span><b>${v}</b></div>`).join("");

  return `<div class="st">
    <div class="st-hero">
      <div class="st-hero-left">
        <div class="st-range">${esc(s.range)}</div>
        <div class="st-big"><b>${s.total}</b> ${s.total === 1 ? "activity" : "activities"}</div>
        <div class="st-sub">Across ${plural(s.activeDays, "active day")}</div>
        <div class="st-streak"><i>✦</i><div><b>${s.streak}-day streak</b><small>Best streak: ${plural(s.bestStreak, "day")}</small></div></div>
      </div>
      <div class="st-chart"><div class="st-chart-grid"></div><div class="st-bars">${bars}</div></div>
    </div>

    <div class="st-toprow">
      <div class="st-panel st-compare">
        <h2>Period comparison</h2>
        <p class="st-note">Compared with ${esc(s.prevRange)}</p>
        <table class="st-table"><thead><tr><th>Activity</th><th>This period</th><th>Previous</th><th>Change</th></tr></thead><tbody>${compare}</tbody></table>
        <p class="st-busiest"><i>✦</i> Busiest day ${s.busiest.date ? `· ${esc(fmtDay(s.busiest.date))} · ${plural(s.busiest.count, "activity", "activities")}` : "· no activity yet"}</p>
      </div>
      <div class="st-panel st-recent">
        <h2>Recent activity</h2>
        <div class="st-recent-scroll">${recent}</div>
      </div>
    </div>
    ${achievementsHtml}

    <section class="st-weekday">
      <h2>Activity by weekday</h2>
      <div class="st-wd-grid">${weekdays}</div>
    </section>

    <div class="st-bottom">
      <section class="st-bottom-sect">
        <h2><i>☺</i> <span>Your writing</span> <em>All time</em></h2>
        <div class="st-dotted">${comm}</div>
      </section>
      <section class="st-bottom-sect">
        <h2><i>▤</i> <span>Story library</span> <em>All time</em></h2>
        <div class="st-donutrow">
          <div class="st-donut" style="background:${donutBg}"><div class="st-donut-hole"><b>${s.libTotal}</b><span>items</span></div></div>
          <div class="st-legend">${legend}</div>
        </div>
      </section>
    </div>
    <p class="st-footnote">Your activity log, profile details and photo are stored locally in this browser — never tied to a story character.</p>
  </div>`;
}
