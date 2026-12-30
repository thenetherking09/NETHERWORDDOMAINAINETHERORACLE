// Persistence + data model. Everything lives in IndexedDB via kv-plugin (local-only).
import { defaultBible, WORLD_KINDS, isStoryTimeValue, normalizeFlavour, modeForFlavour, isProgressionValue } from "./presets.js";

const NOVELS_FOLDER = "ens_novels";
const META_FOLDER = "ens_meta";

export function uid(prefix = "id") {
  return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

// The storyteller-voice settings. They are global (not per-novel) so a voice cast and a
// narrator are chosen once and every novel benefits — the per-character voices live in `cast`,
// keyed by character id, and simply don't match characters in other novels.
export const TTS_DEFAULTS = {
  enabled: true,
  engine: "auto",       // auto | neural | system
  quality: "precise",   // precise (fp32, clean) | fast (fp16 — quicker but adds a faint fizz on GPU)
  voices: "single",     // single (one voice for everything) | gender (one per gender) | character
  narrator: "af_heart",
  femaleVoice: "af_heart",
  maleVoice: "am_michael",
  cast: {},             // { [characterId]: voiceId } — only used in "character" mode
  rate: 1,
  emphasis: "full",     // off | subtle | full | lecherous
  unifiedDialogue: false, // false: dialogue has its own delivery; true: dialogue is read with the narration delivery
  room: 0.35,           // 0 = dry … 1 = roomy (a close, dead room is the default)
  ai: true,             // run the AI director pass over the scene
  highlight: true,      // follow-along highlight in the reader
  volume: 1,
};

let index = [];
let settings = { theme: "dark", fontSize: 17, lastNovelId: null, rightTab: "director", readerFocus: false, adultFeatures: false, tts: Object.assign({}, TTS_DEFAULTS) };
const listeners = new Set();
const saveTimers = new Map();
const deletedIds = new Set();
let writes = Promise.resolve();
let settingsWrites = Promise.resolve();

function enqueueWrite(fn) {
  const result = writes.then(fn);
  writes = result.catch(() => {});
  return result;
}

function persistSettings() {
  const snapshot = structuredClone(settings);
  settingsWrites = settingsWrites.then(() => metaFolder().set("settings", snapshot)).catch(reportSaveError);
  return settingsWrites;
}

function reportSaveError(error) {
  console.error("Local storage write failed", error);
  window.dispatchEvent(new Event("novel-save-error"));
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { for (const fn of listeners) { try { fn(); } catch (e) { console.error(e); } } }

function novelsFolder() { return root.kv[NOVELS_FOLDER]; }
function metaFolder() { return root.kv[META_FOLDER]; }

export async function initStore() {
  try {
    const s = await metaFolder().get("settings");
    if (s && typeof s === "object") {
      const { tts, ...rest } = s;
      settings = Object.assign(settings, rest);
      settings.tts = Object.assign({}, TTS_DEFAULTS, tts || {});
      if (!settings.tts.cast || typeof settings.tts.cast !== "object") settings.tts.cast = {};
    }
    const idx = await metaFolder().get("index");
    if (Array.isArray(idx)) index = idx.filter(e => e && safeId(e.id)).map(e => ({ ...e, mode: e.mode === "general" ? "general" : "erotic" }));
    // Recover novel records saved before an interrupted library-index write.
    const ids = new Set(await novelsFolder().keys());
    index = index.filter(e => ids.delete(e.id));
    for (const id of ids) {
      if (!safeId(id)) continue;
      const n = await novelsFolder().get(id);
      if (n) {
        const norm = normalizeNovel(n, { id });
        const ts = Number(n.updatedAt);
        if (isFinite(ts) && ts > 0) norm.updatedAt = ts;
        upsertIndex(norm);
      }
    }
  } catch (e) {
    console.warn("initStore: starting fresh", e);
  }
}

export function getIndex() { return index; }
export function getSettings() { return settings; }

export async function saveSettings(patch) {
  Object.assign(settings, patch);
  await persistSettings();
}

/* ---------- storyteller voice ---------- */

export function getTts() { return settings.tts || (settings.tts = Object.assign({}, TTS_DEFAULTS)); }

export async function saveTts(patch) {
  const p = Object.assign({}, patch);
  settings.tts = Object.assign({}, settings.tts, p);
  // `cast` is replaced wholesale when given (so a voice can be cleared back to auto), unlike the
  // scalar settings which merge.
  if (p.cast) settings.tts.cast = Object.assign({}, p.cast);
  await persistSettings();
  return settings.tts;
}

// Cheap content fingerprint (FNV-1a, 32-bit). The direction saved for a scene is keyed to the
// prose it was written for, so editing or regenerating the text silently invalidates it instead
// of playing the old direction over new words.
export function textHash(text) {
  let h = 0x811c9dc5;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

// `{ [sentenceIndex]: {speaker, emotion, pace, pause, hit[]} }` for the scene's current text.
// The direction stays valid while the prose it was made from is still a PREFIX of the scene, so
// ↳ Continue keeps the direction for the part already read and only the new tail is undirected.
//
// `v` is the keying version. Version 1 keyed every note one sentence too late (the director's
// line numbers are 1-based — see `annotatePerformance`), so old notes are slid back into place by
// `migratePerformances` when a novel is opened rather than thrown away and re-directed.
const PERF_VERSION = 2;

export function getPerformance(scene) {
  if (!scene || !scene.perf || !scene.perf.notes) return null;
  const text = String(scene.text || "");
  const len = Math.min(scene.perf.len == null ? text.length : scene.perf.len, text.length);
  if (scene.perf.hash !== textHash(text.slice(0, len))) return null;
  return scene.perf.notes;
}

export function savePerformance(scene, notes) {
  if (!scene) return;
  const text = String(scene.text || "");
  scene.perf = { hash: textHash(text), len: text.length, notes: notes || {}, at: Date.now(), v: PERF_VERSION };
}

// Repair direction saved before the indexing fix. Returns true if anything was rewritten (so the
// caller can persist it). The very first sentence's note, if any, is left where it is: that slot
// was always positional, so it is already pointing at the right line.
function migratePerf(scene) {
  const p = scene && scene.perf;
  if (!p || !p.notes || p.v === PERF_VERSION) return false;
  const fixed = {};
  for (const k of Object.keys(p.notes)) {
    const i = Number(k);
    if (!Number.isFinite(i)) continue;
    const j = Math.max(0, i - 1);
    fixed[j] = p.notes[k];
  }
  p.notes = fixed;
  p.v = PERF_VERSION;
  return true;
}

export function migratePerformances(novel) {
  let changed = false;
  for (const ch of (novel && novel.chapters) || []) {
    for (const sc of ch.scenes || []) if (migratePerf(sc)) changed = true;
  }
  return changed;
}

export function clearPerformance(scene) { if (scene) scene.perf = null; }

/* ---------- model constructors ---------- */

export function createWorldEntry(partial = {}) {
  return Object.assign({ id: uid("world"), name: "", desc: "", tags: [] }, partial);
}

// Normalise whatever a novel carries (older novels have none) into the five
// world collections of {id,name,desc,tags} entries. Bare strings become a
// name-only entry so hand-edited backups still load.
export function normalizeWorld(input) {
  const out = {};
  for (const kind of WORLD_KINDS) {
    const list = input && Array.isArray(input[kind.id]) ? input[kind.id] : [];
    out[kind.id] = list.map(e => {
      if (typeof e === "string") return createWorldEntry({ name: e });
      if (!e || typeof e !== "object") return null;
      return createWorldEntry({
        id: safeId(e.id) ? e.id : uid("world"),
        name: String(e.name || ""),
        desc: String(e.desc || ""),
        tags: Array.isArray(e.tags) ? e.tags.map(t => String(t)) : [],
      });
    }).filter(e => e && (e.name || e.desc));
  }
  return out;
}

export function createNovel(partial = {}) {
  const now = Date.now();
  // Flavour is authoritative: resolve it first (a partial bible's flavour, else
  // the legacy mode word, else the legacy genre inference), then derive the
  // stored mode from it. Bible defaults follow the flavour, never the genre.
  const flavour = normalizeFlavour(partial.bible?.flavour, partial.mode, partial.bible?.genre);
  const mode = modeForFlavour(flavour);
  const novel = Object.assign({
    id: uid("novel"),
    title: "Untitled Novel",
    mode,
    createdAt: now,
    updatedAt: now,
    bible: defaultBible(flavour),
    characters: [],
    chapters: [],
    world: normalizeWorld(null),
    ledger: { facts: [], threads: [] },
    synopsis: "",
    lastChapterId: null,
    lastSceneId: null,
  }, partial);
  novel.world = normalizeWorld(novel.world);
  // A partial bible without a flavour field keeps the resolved flavour's mode.
  novel.mode = modeForFlavour(normalizeFlavour(novel.bible?.flavour, novel.mode, novel.bible?.genre));
  return novel;
}

export function createCharacter(partial = {}) {
  return Object.assign({
    id: uid("char"),
    name: "",
    age: 25,
    gender: "female",
    pronouns: "she/her",
    role: "",
    protagonist: false,
    portrait: null,
    gallery: [],
    appearance: { height: "", build: "", hair: "", eyes: "", skin: "", features: "", voice: "", scent: "", style: "" },
    anatomy: { chest: "", genitals: "", ass: "", build: "", marks: "" },
    persona: { personality: "", will: "", desires: "", goal: "", wound: "", flaw: "", values: "", history: "", backstory: "", speech: "", sampleLines: "", kinks: "", limits: "", secrets: "" },
    state: { location: "", clothing: "", physical: "", emotional: "" },
    memories: [],
    relationships: {},
  }, partial);
}

export function createChapter(number, partial = {}) {
  return Object.assign({
    id: uid("ch"),
    number,
    title: "",
    goal: "",
    recap: "",
    scenes: [],
    createdAt: Date.now(),
  }, partial);
}

export function createScene(partial = {}) {
  return Object.assign({
    id: uid("sc"),
    beat: "",
    text: "",
    title: "",
    titleEdited: false,
    atmosphere: [],
    summary: "",
    tags: [],
    locationAtEnd: "",
    processed: false,
    versions: [],
    createdAt: Date.now(),
  }, partial);
}

const record = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
const list = (v) => Array.isArray(v) ? v : [];
const string = (v) => typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
const safeId = (v) => typeof v === "string" && /^[a-z0-9_-]{1,100}$/i.test(v) && !Object.hasOwn(Object.prototype, v);
export const rasterDataUrl = (v) => typeof v === "string" && /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[a-z0-9+/]+=*$/i.test(v) ? v : null;
// A saved image prompt — typed by the writer or written by the AI: { text, negative, size, by, seed }
// or null. Only the plugin's four resolutions survive; a blank size means "the mode default".
// `seed` is the optional locked seed (null = random every paint; a positive integer reproduces
// the same composition, so a good frame can be refined by editing the prompt instead of re-rolling).
export function normalizeImagePrompt(v) {
  const p = v && typeof v === "object" && !Array.isArray(v) ? v : {};
  const text = typeof p.text === "string" ? p.text.trim().slice(0, 1600) : "";
  if (!text) return null;
  const size = typeof p.size === "string" ? p.size : "";
  const seedRaw = Number(p.seed);
  return {
    text,
    negative: typeof p.negative === "string" ? p.negative.trim().slice(0, 600) : "",
    size: /^(?:512x512|512x768|768x512|768x768)$/.test(size) ? size : "",
    by: p.by === "ai" ? "ai" : "manual",
    seed: Number.isInteger(seedRaw) && seedRaw > 0 && seedRaw <= 2147483647 ? seedRaw : null,
  };
}
const int = (v, fallback, low, high = Number.MAX_SAFE_INTEGER) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : fallback;
};

export function normalizeBible(input, mode) {
  const src = record(input);
  /* Flavour migration: a stored flavour wins; a legacy bible (no flavour
     field) infers once from its mode/genre — the old genre-driven rule —
     so every existing novel keeps exactly its previous behaviour. */
  const flavour = normalizeFlavour(src.flavour, mode, src.genre);
  const b = Object.assign(defaultBible(flavour), src);
  for (const [key, val] of Object.entries(defaultBible(flavour))) {
    if (typeof val === "string") b[key] = typeof b[key] === "string" ? b[key] : val;
    else if (Array.isArray(val)) b[key] = list(b[key]).map(string).filter(Boolean);
  }
  b.flavour = flavour;
  b.progression = isProgressionValue(b.progression) ? b.progression : "none";
  /* Era anchor: a novel saved before storyTime existed keeps the era its setting
     and prose already established ("established") — never force the present day
     onto an existing historical/fantasy novel. An unknown non-empty value (e.g. a
     hand-edited backup) becomes "custom" with the old text kept as the detail. */
  if (!Object.prototype.hasOwnProperty.call(src, "storyTime")) {
    b.storyTime = "established";
  } else if (!isStoryTimeValue(b.storyTime)) {
    const old = String(b.storyTime || "").trim();
    b.storyTime = "custom";
    if (old && !String(b.storyTimeDetail || "").trim()) b.storyTimeDetail = old;
  }
  b.storyTimeDetail = typeof b.storyTimeDetail === "string" ? b.storyTimeDetail : "";
  b.sceneMin = int(b.sceneMin, 500, 150);
  b.sceneMax = int(b.sceneMax, 1500, b.sceneMin + 100);
  b.sceneMax = Math.max(b.sceneMax, b.sceneMin + 100);
  b.scenesPerChapter = int(b.scenesPerChapter, 8, 1, 20);
  b.maxChapters = int(b.maxChapters, 17, 1);
  b.targetWords = int(b.targetWords, 0, 0);
  return b;
}

// Backups are untrusted. Preserve valid IDs (relationship/scene references depend on them),
// but never put arbitrary file content into an inline handler or image URL.
export function normalizeNovel(input, { id = uid("novel") } = {}) {
  const src = record(input);
  const n = createNovel({ ...src, id, mode: src.mode === "general" ? "general" : "erotic" });
  const seen = new Set();
  const cleanId = (value, prefix) => {
    const next = safeId(value) && !seen.has(value) ? value : uid(prefix);
    seen.add(next);
    return next;
  };
  const fields = (defaults, value) => Object.fromEntries(Object.keys(defaults).map(k => [k, string(record(value)[k])]));
  const entries = (v) => list(v).filter(x => x && typeof x === "object" && !Array.isArray(x));
  const ts = Number(src.updatedAt);
  if (isFinite(ts) && ts > 0) n.updatedAt = ts;
  n.title = string(src.title).trim() || "Untitled Novel";
  n.synopsis = string(src.synopsis);
  n.bible = normalizeBible(src.bible, n.mode);
  n.ledger = {
    facts: list(src.ledger?.facts).map(string).filter(Boolean),
    threads: list(src.ledger?.threads).map(t => ({ ...record(t), text: string(t?.text ?? t), status: t?.status === "resolved" ? "resolved" : "open" })).filter(t => t.text),
  };
  const charDefaults = createCharacter();
  n.characters = entries(src.characters).map(c => {
    const out = createCharacter({ ...c, id: cleanId(c.id, "char") });
    for (const k of ["name", "gender", "pronouns", "role"]) out[k] = string(out[k]);
    out.age = int(c.age, 25, n.mode === "general" ? 1 : 18);
    for (const k of ["appearance", "anatomy", "persona", "state"]) out[k] = fields(charDefaults[k], c[k]);
    out.portrait = rasterDataUrl(c.portrait);
    out.portraitPrompt = normalizeImagePrompt(c.portraitPrompt);
    out.memories = list(c.memories).filter(Boolean);
    out.relationships = Object.fromEntries(Object.entries(record(c.relationships)).filter(([k, v]) => safeId(k) && v && typeof v === "object"));
    out.gallery = entries(c.gallery).map(g => ({ ...g, id: cleanId(g.id, "pic") }));
    return out;
  });
  n.chapters = entries(src.chapters).map((ch, i) => createChapter(i + 1, {
    ...ch, id: cleanId(ch.id, "ch"), number: int(ch.number, i + 1, 1),
    title: string(ch.title), goal: string(ch.goal), recap: string(ch.recap),
    scenes: entries(ch.scenes).map(sc => createScene({
      ...sc, id: cleanId(sc.id, "sc"), title: string(sc.title), text: string(sc.text), beat: string(sc.beat),
      draftBeat: typeof sc.draftBeat === "string" ? sc.draftBeat : undefined,
      director: Object.fromEntries(Object.entries(record(sc.director)).map(([k, v]) => [k, string(v)])),
      summary: string(sc.summary), locationAtEnd: string(sc.locationAtEnd), illustration: rasterDataUrl(sc.illustration),
      illustrationPrompt: normalizeImagePrompt(sc.illustrationPrompt),
      presentIds: list(sc.presentIds).filter(safeId), atmosphere: list(sc.atmosphere).map(string).filter(Boolean),
      versions: entries(sc.versions).map(v => ({ ...v, text: string(v.text), atmosphere: list(v.atmosphere).map(string) })),
    })),
  }));
  for (const kind of WORLD_KINDS) for (const e of n.world[kind.id]) e.id = cleanId(e.id, "world");
  migratePerformances(n);
  return n;
}

/* ---------- helpers ---------- */

export function wordCount(text) {
  if (!text) return 0;
  return (text.trim().match(/\S+/g) || []).length;
}

export function novelWordCount(novel) {
  let n = 0;
  for (const ch of novel.chapters) for (const sc of ch.scenes) n += wordCount(sc.text);
  return n;
}

export function findCharacter(novel, id) { return novel?.characters.find(c => c.id === id) || null; }
export function charByName(novel, name) {
  if (!novel || !String(name || "").trim()) return null;
  const n = String(name).trim().toLowerCase();
  return novel.characters.find(c => c.name.trim().toLowerCase() === n)
    || novel.characters.find(c => c.name.trim() && (c.name.trim().toLowerCase().startsWith(n) || n.startsWith(c.name.trim().toLowerCase())))
    || null;
}
export function findChapter(novel, id) { return novel.chapters.find(c => c.id === id) || null; }
export function findScene(chapter, id) { return chapter ? (chapter.scenes.find(s => s.id === id) || null) : null; }

// The first episode of a chapter is its opening episode. "Opening Episode" is a
// derived tag shown beside that episode's title — never stored in, or part of,
// the title itself — so it follows the position: reordering episodes moves the
// tag to the new first episode, and deleting the opener passes it to the next.
export const OPENING_SCENE_LABEL = "Opening Episode";
export function isOpeningScene(chapter, scene) {
  if (!chapter || !scene || !Array.isArray(chapter.scenes) || !chapter.scenes.length) return false;
  const first = chapter.scenes[0];
  const id = typeof scene === "string" ? scene : scene.id;
  return first === scene || (!!id && first.id === id);
}

export function currentChapter(novel) {
  if (!novel || !novel.chapters.length) return null;
  return findChapter(novel, novel.lastChapterId) || novel.chapters[novel.chapters.length - 1];
}

export function currentScene(novel) {
  const ch = currentChapter(novel);
  if (!ch) return null;
  return findScene(ch, novel.lastSceneId) || ch.scenes[ch.scenes.length - 1] || null;
}

// True when a written scene still needs an AI title and/or atmosphere keywords.
// A non-empty hand-set title counts as present; clearing a title re-enables
// AI refill (titleEdited is reset on blank).
export function sceneNeedsMeta(sc) {
  if (!sc || !String(sc.text || "").trim()) return false;
  const noAtmosphere = !Array.isArray(sc.atmosphere) || !sc.atmosphere.length;
  const noTitle = !String(sc.title || "").trim() && !sc.titleEdited;
  return noAtmosphere || noTitle;
}

export function scenesNeedingMeta(novel) {
  const out = [];
  for (const ch of (novel && novel.chapters) || []) for (const sc of ch.scenes || []) if (sceneNeedsMeta(sc)) out.push(sc);
  return out;
}

/* ---------- persistence ---------- */

function indexEntry(novel) {
  const scenes = novel.chapters.reduce((a, c) => a + c.scenes.length, 0);
  return {
    id: novel.id,
    title: novel.title,
    mode: novel.mode === "general" ? "general" : "erotic",
    genre: novel.bible.genre,
    premise: novel.bible.premise || novel.bible.setting || "",
    targetWords: novel.bible.targetWords || 0,
    updatedAt: novel.updatedAt,
    chapters: novel.chapters.length,
    scenes,
    words: novelWordCount(novel),
    characters: novel.characters.length,
  };
}

function upsertIndex(novel) {
  const entry = indexEntry(novel);
  const i = index.findIndex(e => e.id === novel.id);
  if (i === -1) index.push(entry); else index[i] = entry;
  index.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveNovel(novel, { immediate = false } = {}) {
  if (!novel || deletedIds.has(novel.id)) return;
  novel.updatedAt = Date.now();
  const doWrite = () => enqueueWrite(async () => {
    if (deletedIds.has(novel.id)) return;
    await novelsFolder().set(novel.id, novel);
    upsertIndex(novel);
    await metaFolder().set("index", index);
    window.dispatchEvent(new CustomEvent("novel-saved", { detail: { id: novel.id } }));
  });
  clearTimeout(saveTimers.get(novel.id));
  saveTimers.delete(novel.id);
  if (immediate) return doWrite();
  saveTimers.set(novel.id, setTimeout(() => {
    saveTimers.delete(novel.id);
    doWrite().catch(reportSaveError);
  }, 600));
}

export async function flushNovel(novel) { return saveNovel(novel, { immediate: true }); }

export async function loadNovel(id) {
  await writes;
  try {
    const n = await novelsFolder().get(id);
    if (!n) return null;
    const norm = normalizeNovel(n, { id });
    const ts = Number(n.updatedAt);
    if (isFinite(ts) && ts > 0) norm.updatedAt = ts;
    return norm;
  } catch (e) { console.error("loadNovel failed", e); return null; }
}

export async function deleteNovel(id) {
  deletedIds.add(id);
  clearTimeout(saveTimers.get(id));
  saveTimers.delete(id);
  return enqueueWrite(async () => {
    try { await novelsFolder().delete(id); }
    catch (e) { deletedIds.delete(id); throw e; }
    index = index.filter(e => e.id !== id);
    try { await metaFolder().set("index", index); } catch (e) { reportSaveError(e); }
    window.dispatchEvent(new CustomEvent("novel-deleted", { detail: { id } }));
  });
}

// Writes an imported novel with its original timestamp, without emitting a novel-saved event.
export async function importNovel(novel) {
  if (!novel || !safeId(novel.id)) return;
  const clean = normalizeNovel(novel, { id: novel.id });
  const ts = Number(novel.updatedAt);
  if (isFinite(ts) && ts > 0) clean.updatedAt = ts;
  await enqueueWrite(async () => {
    await novelsFolder().set(clean.id, clean);
    upsertIndex(clean);
    await metaFolder().set("index", index);
  });
}
