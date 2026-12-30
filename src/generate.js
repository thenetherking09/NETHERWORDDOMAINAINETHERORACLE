// LLM orchestration: scene writing, continuation, revision, memory extraction, summaries, imagery.
import * as P from "./prompt.js";
import { charByName, createScene, uid, wordCount } from "./store.js";
import { balanceMarkers } from "./prose.js";
import { EMOTION_KEYS } from "./perform.js";
import { storyTimeLabel, arcTemplate } from "./presets.js";

// Rebuild a syntactically complete JSON document from a response that was cut off mid-stream:
// close a dangling string, drop a trailing comma or half-written key, then close every bracket
// that was left open. Salvages the usable prefix of a truncated extraction.
function repairJson(s) {
  const stack = []; let out = "", inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    out += ch;
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") stack.pop();
  }
  if (inStr) out = (esc ? out.slice(0, -1) : out) + '"';
  let t = out.replace(/\s+$/, "").replace(/,\s*$/, "");
  if (/:\s*$/.test(t)) t += " null";
  else if (/[{,]\s*"[^"]*"\s*$/.test(t)) t = t.replace(/([{,])\s*"[^"]*"\s*$/, "$1");
  t = t.replace(/,\s*$/, "");
  for (let i = stack.length - 1; i >= 0; i--) t += stack[i] === "{" ? "}" : "]";
  return t;
}

export function parseJson(text) {
  if (!text) return null;
  let t = String(text).trim();
  t = t.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const firstBrace = t.search(/[\{\[]/);
  if (firstBrace === -1) return null;
  const slice = t.slice(firstBrace);
  const stack = [];
  let inString = false, escaped = false;
  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") {
      stack.pop();
      if (!stack.length) {
        const complete = slice.slice(0, i + 1);
        try { return JSON.parse(complete); } catch (_) {
          try { return JSON.parse(complete.replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/gs, m => m === "," ? "" : m)); } catch (_) { return null; }
        }
      }
    }
  }
  try { return JSON.parse(repairJson(slice)); } catch (_) { return null; }
}

async function run(instruction, { onChunk, onStart } = {}, startWith) {
  const res = await root.generateText({
    instruction,
    startWith: startWith || undefined,
    onStart: onStart ? (d) => onStart(d) : undefined,
    onChunk: onChunk ? (d) => onChunk(d.textChunk, d.fullTextSoFar) : undefined,
  });
  return (res && res.text) ? res.text : String(res || "");
}

/* ---------------- length-aware scene generation ----------------
   A single model call is capped at roughly 800 words, which is far short of a full scene.
   So a scene is written as a sequence of ARC PARTS, each produced by its own fresh call
   (fresh calls are far more reliable than continuing via `startWith`, which the backend
   frequently aborts). Part boundaries land on sentence boundaries, and the parts are
   spliced into one continuous scene. */

function sceneTargets(novel) {
  const b = novel.bible || {};
  const min = Math.max(150, Number(b.sceneMin) || 500);
  const max = Math.max(min + 100, Number(b.sceneMax) || 1500);
  return { min, max };
}

// Cut the text back to its last complete sentence, so the next part can begin cleanly
// instead of dangling a half-written sentence across the seam. Prose-format marks («», ‹›,
// **) are trailing characters just like a closing quote, so a sentence ending `.»` still counts.
function trimToSentence(t) {
  const s = String(t || "").replace(/\s+$/, "");
  const m = s.match(/[\s\S]*[.!?…]["'”’)\]»›*]*(?=\s|$)/);
  return (m ? m[0] : s).trimEnd();
}

const MAX_MOVEMENTS = 5;

function genericPlan(count) {
  const base = [
    { title: "the opening", brief: "Open in the middle of the moment and take the beat's opening exactly as far as it will go, at its own intent (INTENT GATE): expand its dialogue, small actions and character responses; stage sex only if the beat stages present willing sex." },
    { title: "the escalation", brief: "Escalate the beat's own tension to its next stage, staged in full — desire only in an erotic movement, dread or tension in a threat or non-erotic one — further than the previous movement, without inventing events the beat does not contain." },
    { title: "the heart of it", brief: "The main action of the beat, beat by beat: in full anatomical detail if its intent is erotic; as fully expanded prose (dialogue, action, reactions, decisions) if it is not — plainly written, with no sensory or atmosphere padding (NATURAL NARRATIVE STYLE). Never convert fear, coercion or threat into enjoyment." },
    { title: "the climax", brief: "Drive the beat to its real climax — sexual climax and release only if the intent is erotic and willing; otherwise the emotional/plot climax the beat is driving at." },
    { title: "the closing", brief: "Land the beat's ending and end the scene cleanly — release and aftermath only in an erotic movement; closure of the moment (a door closed, a phone down, a decision made) otherwise, written ordinarily if the beat ends ordinarily, with no manufactured resonant image. This ends the scene." },
  ];
  if (count >= 5) return base;
  if (count === 4) return [base[0], base[1], base[3], base[4]];
  if (count === 3) return [base[0], base[2], base[4]];
  return [base[1], base[4]];
}

async function planMovements({ novel, chapter, beat, count, perWords, sceneSoFar }) {
  const raw = await run(P.buildScenePlanPrompt({ novel, chapter, beat, count, perWords, sceneSoFar }));
  const parsed = parseJson(raw);
  let list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.movements) ? parsed.movements : []);
  list = list.map(m => (typeof m === "string" ? { title: "", brief: m } : m)).filter(m => m && (m.brief || m.title));
  if (list.length < 2) list = genericPlan(count);
  return list.slice(0, MAX_MOVEMENTS);
}

// A response is "truncated" when the model did not choose to stop: it either hit the output
// cap ("artificial") or the stream died mid-flight ("error" — usually a transient "stale"
// stall, which this backend produces often on long outputs). Truncated prose is still
// usable, but it can never be taken as the scene's ending, so a truncated FINALE always
// triggers another finale call.
function endsClean(t) { return /[.!?…]["'”’)\]»›*]*\s*$/.test(t || ""); }
function isTruncated(res) {
  const sr = (res && res.stopReason) || "natural";
  return sr !== "natural" && sr !== "user";
}

function pause(ms) { return new Promise(r => setTimeout(r, ms)); }

// One segment = one model call, retried while the backend keeps stalling. Returns the
// longest response seen and whether it was truncated.
async function attemptSegment({ instruction, prefix = "", onChunk, retries = 3, minWords = 0, acceptWords = 500 }) {
  let best = "", bestTruncated = true;
  for (let r = 0; r < retries; r++) {
    let res = null;
    try {
      res = await root.generateText({
        instruction,
        onChunk: onChunk ? (d) => onChunk(d.textChunk, prefix + d.fullTextSoFar) : undefined,
      });
    } catch (e) {
      console.error("[novel] generation call failed", e);
    }
    const piece = String((res && res.text) || "").trim();
    const truncated = isTruncated(res) || !endsClean(piece);
    if (!truncated && wordCount(piece) >= minWords && piece) return { piece, truncated };
    if (wordCount(piece) > wordCount(best)) { best = piece; bestTruncated = truncated; }   // the model finished of its own accord
    if (wordCount(piece) >= acceptWords) break;              // long enough to be worth keeping
    if (r + 1 < retries) await pause(900 + r * 1400);                 // back off before retrying a stalled stream
  }
  return { piece: best, truncated: bestTruncated };
}

// Writes a scene as a sequence of planned movements. Always returns prose that ends on a
// completed sentence.
async function writeSceneByPlan({ novel, chapter, scene, beat, director = {}, existingText = "", targetMin, targetMax, onChunk, onProgress, onNotice }) {
  const { min: bMin, max: bMax } = sceneTargets(novel);
  const min = targetMin != null ? targetMin : bMin;
  const max = targetMax != null ? Math.max(targetMax, min + 100) : Math.max(bMax, min + 100);

  let text = existingText || "";
  const wordsToWrite = Math.max(400, max - wordCount(text));
  const count = Math.min(MAX_MOVEMENTS, Math.max(3, Math.round(wordsToWrite / 450)));
  const perWords = Math.round(wordsToWrite / count);

  let plan = [];
  try {
    plan = await planMovements({ novel, chapter, beat, count, perWords, sceneSoFar: trimToSentence(text).slice(-2000) });
  } catch (e) {
    console.error("[novel] scene plan failed", e);
    plan = genericPlan(count);
  }
  if (onProgress) onProgress({ call: 0, words: wordCount(text), min, max, partCount: plan.length, phase: "planning" });

  let i = 0;              // index into the plan
  let attempts = 0;
  let finaleCalls = 0;
  let ended = false;
  const startTime = Date.now();
  const TIME_BUDGET = 330000;   // ~5.5 min of wall clock per scene, then finish with what we have

  while (attempts < 12) {
    const done = wordCount(text);
    const pastPlan = i >= plan.length;
    if (pastPlan && ended) break;
    if (pastPlan && finaleCalls >= 3) break;
    if (done > max * 1.5) break;
    if (Date.now() - startTime > TIME_BUDGET) break;
    if (done >= max && i < plan.length - 1) i = plan.length - 1;

    attempts++;
    const isLast = i >= plan.length - 1;
    const entry = i < plan.length
      ? plan[i]
      : { title: "the resolution", brief: "Bring the beat to its very end at its own intent (INTENT GATE): the final escalation, then its real climax — sexual climax and release only if the beat stages present willing sex; otherwise the emotional/plot climax — and end the scene cleanly, ordinarily if the beat ends ordinarily. This ends the scene." };
    const remaining = Math.max(1, Math.max(plan.length, i + 1) - i);
    const wordsTarget = i < plan.length
      ? Math.max(200, Math.round((max - done) / remaining))
      : Math.max(200, min - done);
    const base = text;
    const isOpening = !base;

    const instruction = P.buildSceneMovementPrompt({
      novel, chapter, scene, beat, director, plan,
      index: i, brief: entry.brief || entry.title, wordsTarget, isLast, isOpening,
      sceneSoFar: (base || text).slice(-2200),
    });
    if (onProgress) onProgress({ call: attempts, words: done, min, max, partCount: plan.length, label: entry.title || ("movement " + (i + 1)) });

    const { piece, truncated } = await attemptSegment({ instruction, prefix: base ? base + "\n\n" : "", onChunk, minWords: 25 });
    if (isLast) finaleCalls++;
    const usable = balanceMarkers(truncated ? trimToSentence(piece) : piece);
    if (wordCount(usable) < 25) { i++; await pause(400); continue; }

    text = base ? base + "\n\n" + usable : usable;
    if (isLast) ended = !truncated && wordCount(text) >= min;
    i++;
    await pause(400);
  }

  if (text === existingText) throw new Error("The model returned no usable prose. Your existing text and beat were kept.");
  const finished = text;
  if (!ended && onNotice) {
    onNotice(wordCount(finished) >= min
      ? "The episode was cut short by the model — use ↳ Continue to extend it."
      : "The model kept stalling, so the episode came out shorter than requested — use ↳ Continue to extend it.");
  }
  return { text: finished, plan, ended };
}

export async function writeScene({ novel, chapter, scene, beat, director, onChunk, onProgress, onNotice }) {
  const { text, ended } = await writeSceneByPlan({ novel, chapter, scene, beat, director, onChunk, onProgress, onNotice });
  scene.text = text;
  scene.beat = beat;
  scene.presentIds = (director && director.presentIds) ? [...director.presentIds] : [];
  scene.updatedAt = Date.now();
  scene.ended = ended;
  return scene;
}

export async function continueScene({ novel, chapter, scene, beat, director, onChunk, onProgress, onNotice }) {
  const existing = scene.text ? scene.text.replace(/\s+$/, "") : "";
  if (!existing) return writeScene({ novel, chapter, scene, beat, director, onChunk, onProgress, onNotice });
  const { min: sceneMin, max: sceneMax } = sceneTargets(novel);
  const startWords = wordCount(existing);
  const { text, ended } = await writeSceneByPlan({
    novel, chapter, scene, beat, director, existingText: existing,
    targetMin: startWords + sceneMin, targetMax: startWords + sceneMax,
    onChunk, onProgress, onNotice,
  });
  scene.text = text;
  scene.processed = false;
  if (!scene.beat && beat) scene.beat = beat;
  scene.updatedAt = Date.now();
  scene.ended = ended;
  return scene;
}

/* ---------------- revision ----------------
   Long scenes are revised section by section (each call rewrites one ~500-word paragraph
   group) so a rewrite cannot be cut off halfway and lose the rest of the scene. */

export async function reviseScene({ novel, chapter, scene, instruction, onChunk, onProgress }) {
  const original = scene.text || "";
  const origWords = wordCount(original);
  if (!original.trim()) throw new Error("There is no episode text to revise yet.");

  let rewritten;
  if (origWords <= 620) {
    const instr = P.buildRevisionPrompt({ novel, chapter, scene, instruction });
    const { piece } = await attemptSegment({ instruction: instr, onChunk, retries: 3, minWords: Math.max(80, Math.round(origWords * 0.6)), acceptWords: Math.max(300, origWords) });
    rewritten = String(piece || "").trim();
  } else {
    const paragraphs = original.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
    const sections = [];
    let cur = [], curW = 0;
    for (const p of paragraphs) {
      cur.push(p); curW += wordCount(p);
      if (curW >= 520) { sections.push(cur.join("\n\n")); cur = []; curW = 0; }
    }
    if (cur.length) sections.push(cur.join("\n\n"));
    if (sections.length < 2) sections.splice(0, sections.length, original);

    const outSections = [];
    for (let idx = 0; idx < sections.length; idx++) {
      const acc = outSections.join("\n\n");
      const instr = P.buildSectionRewritePrompt({
        novel, chapter, instruction,
        section: sections[idx],
        before: outSections.length ? outSections[outSections.length - 1] : "",
        after: idx + 1 < sections.length ? sections[idx + 1] : "",
        sectionIndex: idx + 1, sectionCount: sections.length,
      });
      if (onProgress) onProgress({ call: idx + 1, words: wordCount(acc), total: sections.length });
      const secWords = wordCount(sections[idx]);
      const { piece } = await attemptSegment({
        instruction: instr,
        prefix: acc ? acc + "\n\n" : "",
        onChunk, retries: 3,
        minWords: Math.max(80, Math.round(secWords * 0.6)),
        acceptWords: Math.max(400, secWords),
      });
      outSections.push(wordCount(piece) < Math.max(20, Math.round(secWords * 0.45)) ? sections[idx] : piece.trim());
    }
    rewritten = outSections.join("\n\n");
  }

  rewritten = balanceMarkers(rewritten);

  if (wordCount(rewritten) < Math.min(origWords * 0.5, 120)) {
    throw new Error("The rewrite came back too short to replace the episode — the original was kept.");
  }

  scene.versions = scene.versions || [];
  scene.versions.push({ text: original, title: scene.title || "", titleEdited: !!scene.titleEdited, atmosphere: [...(scene.atmosphere || [])], at: Date.now(), note: "revision: " + instruction.slice(0, 120) });
  if (scene.versions.length > 12) scene.versions.shift();
  scene.text = rewritten;
  scene.processed = false;
  scene.updatedAt = Date.now();
  return scene;
}

/* ---------------- memory extraction ---------------- */

/* ---------------- memory extraction ----------------
   Split into small calls — one for the scene, one per character — because the model reliably
   stalls on long, many-field JSON documents, and a stalled stream truncates the tail (which used
   to lose the character memories entirely). Each call is retried and its truncated JSON repaired. */

// How complete an extraction looks. 2 means "everything we came for is here".
const asList = (v) => Array.isArray(v) ? v : [];

function sceneExtractScore(d) {
  return (String(d.summary || "").trim() ? 1 : 0)
    + ((normalizeAtmosphere(d.atmosphere).length || asList(d.facts).length || asList(d.threads).length || normalizeTitle(d.title)) ? 1 : 0);
}
function backfillScore(d) {
  return (String(d.title || "").trim() ? 1 : 0) + ((d.atmosphere || []).length ? 1 : 0);
}

// Episode titles: plain trimmed text, no surrounding quotes, capped length. A
// leading "Opening episode" (or legacy "Opening scene") is stripped from AI titles: that label is a
// separate tag the app puts beside a chapter's first episode, never part of
// the title itself. (Hand-set titles bypass this — the author owns those.)
function normalizeTitle(v) {
  return String(v || "").trim().replace(/^["'“”]+|["'“”]+$/g, "").replace(/^opening (?:scene|episode)\b\s*(?:[:—–-]\s*)?/i, "").replace(/\s+/g, " ").slice(0, 80).trim();
}

// Atmosphere: 3-5 mood keywords. Accepts an array or a comma/dot-separated
// string, lowercases, drops empties and near-duplicates, caps at 5.
function normalizeAtmosphere(v) {
  const raw = Array.isArray(v) ? v : String(v || "").split(/[,·•]/);
  const out = [];
  for (const item of raw) {
    const w = String(item || "").toLowerCase().trim().replace(/\s+/g, " ");
    if (w && !out.includes(w)) out.push(w);
    if (out.length >= 5) break;
  }
  return out;
}
function characterExtractScore(d) {
  return (String(d.memory || "").trim() ? 1 : 0)
    + ((String(d.physical || "").trim() || String(d.emotional || "").trim() || String(d.clothing || "").trim()) ? 1 : 0);
}

// One JSON-producing call, retried while the backend keeps cutting the response short. Keeps
// whichever attempt scored highest.
async function callJson(instruction, scoreFn, tries = 3) {
  let best = null, bestScore = -1;
  for (let attempt = 0; attempt < tries; attempt++) {
    let raw = "", truncated = false;
    try {
      const res = await root.generateText({ instruction });
      raw = (res && res.text) || "";
      truncated = isTruncated(res);
    } catch (e) { console.error("[novel] extraction call failed", e); }
    const data = parseJson(raw);
    if (data) {
      const score = scoreFn(data);
      if (score > bestScore) { bestScore = score; best = data; }
      if (score >= 2) break;                      // got what we came for
      if (!truncated && score >= 1) break;        // the model finished of its own accord
    }
    if (attempt < tries - 1) await pause(800 + attempt * 1000);
  }
  return best;
}

// Who was on-page: the director's cast when it was recorded, otherwise whoever is named in the text.
function sceneCast(novel, scene) {
  const byId = (scene.presentIds || []).map(id => novel.characters.find(c => c.id === id)).filter(Boolean);
  if (byId.length) return byId;
  const text = String(scene.text || "").toLowerCase();
  return (novel.characters || []).filter(c => {
    const nm = String(c.name || "").trim().toLowerCase();
    if (!nm) return false;
    return text.includes(nm) || text.includes(nm.split(/\s+/)[0]);
  });
}

export async function extractSceneMemory({ novel, chapter, scene, isCurrent = () => true }) {
  const textAtStart = scene.text;
  const valid = () => scene.text === textAtStart && isCurrent();
  const sceneData = await callJson(P.buildSceneExtractPrompt({ novel, chapter, scene }), sceneExtractScore);
  if (!valid()) return null;
  const updates = [];
  for (const c of sceneCast(novel, scene)) {
    const d = await callJson(P.buildCharacterExtractPrompt({ novel, chapter, scene, character: c }), characterExtractScore);
    if (!valid()) return null;
    if (d && characterExtractScore(d)) updates.push({ c, d });
    await pause(400);
  }
  if (!valid()) return null;
  novel.ledger = novel.ledger || { facts: [], threads: [] };
  if (!sceneData || !sceneExtractScore(sceneData)) return null;
  {
    if (typeof sceneData.summary === "string" && sceneData.summary.trim()) scene.summary = sceneData.summary.trim();
    // Title/atmosphere replace the old content tags. A title the author set by
    // hand (titleEdited) is never overwritten by extraction.
    if (!scene.titleEdited) {
      const t = normalizeTitle(sceneData.title);
      if (t) scene.title = t;
    }
    if (sceneData.atmosphere !== undefined) scene.atmosphere = normalizeAtmosphere(sceneData.atmosphere);
    scene.tags = [];
    scene.locationAtEnd = sceneData.locationAtEnd || "";
    for (const f of asList(sceneData.facts)) {
      const text = String(f).trim();
      if (text && !novel.ledger.facts.includes(text)) novel.ledger.facts.push(text);
    }
    if (novel.ledger.facts.length > 200) novel.ledger.facts = novel.ledger.facts.slice(-200);
    for (const t of asList(sceneData.threads)) {
      const text = String(t?.text || (typeof t === "string" ? t : "")).trim();
      if (!text) continue;
      const existing = novel.ledger.threads.find(x => x.text.toLowerCase() === text.toLowerCase());
      if (existing) { existing.status = (t && t.status) || existing.status; }
      else novel.ledger.threads.push({ text, status: (t && t.status) || "open", chapterNumber: chapter.number });
    }
    if (novel.ledger.threads.length > 120) novel.ledger.threads = novel.ledger.threads.slice(-120);
  }

  for (const { c, d } of updates) {
    if (!novel.characters.includes(c)) continue;
    c.state = c.state || {};
    if (d.physical) c.state.physical = d.physical;
    if (d.emotional) c.state.emotional = d.emotional;
    if (d.clothing) c.state.clothing = d.clothing;
    if (d.location) c.state.location = d.location;
    if (d.memory) {
      c.memories = c.memories || [];
      const memText = String(d.memory);
      if (memText && !c.memories.some(m => String((m && m.text) || m) === memText)) {
        c.memories.push({ text: memText, chapter: chapter.number, sceneId: scene.id });
      }
      if (c.memories.length > 80) c.memories = c.memories.slice(-80);
    }
    for (const rc of asList(d.relationshipChanges)) {
      const other = charByName(novel, rc?.with);
      if (!other || other.id === c.id) continue;
      c.relationships = c.relationships || {};
      const rel = c.relationships[other.id] || {};
      if (rc.note) {
        const note = String(rc.note);
        const seen = String(rel.sexualHistory || "").split(" → ").filter(Boolean);
        if (!seen.includes(note)) rel.sexualHistory = seen.concat(note).join(" → ");
      }
      c.relationships[other.id] = rel;
    }
  }

  scene.processed = true;
  return { scene: sceneData, characters: updates.map(u => u.c.name) };
}

// Read-only backfill of title + atmosphere for scenes written before those
// fields existed. Reads the finished prose and fills ONLY the missing fields —
// it never touches scene.text, the summary, the ledger or character state, and
// never overwrites a hand-edited title. Returns true if anything was filled.
export async function backfillSceneMeta(scene) {
  if (!scene || !String(scene.text || "").trim()) return false;
  const needTitle = !String(scene.title || "").trim() && !scene.titleEdited;
  const needAtmosphere = !Array.isArray(scene.atmosphere) || !scene.atmosphere.length;
  if (!needTitle && !needAtmosphere) return false;
  const textAtStart = scene.text;
  const d = await callJson(P.buildSceneBackfillPrompt(scene), backfillScore, 2);
  if (!d || scene.text !== textAtStart) return false;
  let changed = false;
  if (needTitle && !scene.titleEdited && !scene.title) {
    const t = normalizeTitle(d.title);
    if (t) { scene.title = t; changed = true; }
  }
  if (needAtmosphere && !scene.atmosphere?.length) {
    const a = normalizeAtmosphere(d.atmosphere);
    if (a.length) { scene.atmosphere = a; changed = true; }
  }
  return changed;
}

export async function generateChapterRecap({ novel, chapter }) {
  const written = chapter.scenes.filter(s => s.text || s.summary).length;
  const { piece } = await attemptSegment({
    instruction: P.buildChapterRecapPrompt({ novel, chapter }),
    retries: 3, minWords: 40, acceptWords: Math.max(200, Math.min(450, written * 24)),
  });
  if (!piece.trim()) throw new Error("No recap came back; the previous recap was kept.");
  // Coverage guard: a recap that only saw the chapter's tail comes back far too
  // thin for its episode count. Refuse it rather than overwrite a good recap
  // (this is exactly how a complete recap got silently replaced before).
  if (written >= 4 && wordCount(piece) < written * 12) throw new Error(`Recap came back too thin (${wordCount(piece)} words for ${written} episodes); the previous recap was kept.`);
  chapter.recap = piece.trim();
  return chapter.recap;
}

export async function generateNovelSynopsis({ novel }) {
  const { piece } = await attemptSegment({
    instruction: P.buildSynopsisPrompt({ novel }),
    retries: 3, minWords: 60, acceptWords: 280,
  });
  if (!piece.trim()) throw new Error("No synopsis came back; the previous synopsis was kept.");
  novel.synopsis = piece.trim();
  return novel.synopsis;
}

/* ---------------- director's assistant ---------------- */

export async function suggestBeats({ novel, chapter, count = 3 }) {
  const instruction = P.buildBeatSuggestPrompt({ novel, chapter, count });
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await run(instruction);
    const data = parseJson(raw);
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.beats) ? data.beats : null);
    if (list && list.length) return list.map(d => (typeof d === "string" ? { label: d.slice(0, 40), beat: d } : d)).filter(d => d && d.beat);
    await pause(700);
  }
  return [];
}

export async function planChapter({ novel, chapter, goal = "", count = 6 }) {
  const cleanCount = Math.max(1, Math.min(20, parseInt(count, 10) || 6));
  const instruction = P.buildChapterPlanPrompt({ novel, chapter, goal, count: cleanCount });
  for (let attempt = 0; attempt < 2; attempt++) {
    const data = parseJson(await run(instruction));
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.scenes) ? data.scenes : null);
    if (list && list.length) {
      return list.map(d => {
        if (typeof d === "string") return { title: "", purpose: "", beat: d, present: [], location: "", mood: "" };
        if (!d || !d.beat) return null;
        return {
          title: String(d.title || "").slice(0, 80),
          purpose: String(d.purpose || "").slice(0, 60),
          beat: String(d.beat).slice(0, 2000),
          present: Array.isArray(d.present) ? d.present.map(x => String(x)).filter(Boolean).slice(0, 12) : [],
          location: String(d.location || "").slice(0, 120),
          mood: String(d.mood || "").slice(0, 120),
        };
      }).filter(Boolean).slice(0, cleanCount + 3);
    }
    await pause(700 + attempt * 800);
  }
  return [];
}

export async function planArcBrainstorm({ novel, arcType = "corruption", targetName = "", corrupter = "", driver = "", startStage = "", chapterCount = 4, scenesPerChapter = 5, flavour = "", endState = "" }) {
  const cleanChapters = Math.max(1, Math.min(5, parseInt(chapterCount, 10) || 4));
  const cleanScenes = Math.max(2, Math.min(8, parseInt(scenesPerChapter, 10) || 5));
  const template = arcTemplate(arcType);
  const instruction = P.buildArcBrainstormPrompt({ novel, arcType: template.value, targetName, corrupter, driver, startStage, chapterCount: cleanChapters, scenesPerChapter: cleanScenes, flavour, endState });
  const cleanEpisode = (d) => {
    if (typeof d === "string") return { title: "", purpose: "", beat: d, intent: "", present: [], location: "", mood: "" };
    if (!d || !d.beat) return null;
    return {
      title: String(d.title || "").slice(0, 80),
      purpose: String(d.purpose || "").slice(0, 60),
      beat: String(d.beat).slice(0, 2000),
      intent: ["threat", "non-erotic", "erotic"].includes(String(d.intent || "").toLowerCase()) ? String(d.intent).toLowerCase() : "",
      present: Array.isArray(d.present) ? d.present.map(x => String(x)).filter(Boolean).slice(0, 12) : [],
      location: String(d.location || "").slice(0, 120),
      mood: String(d.mood || "").slice(0, 120),
    };
  };
  let startIdx = template.stages.findIndex(s => s.value === startStage);
  if (startIdx < 0) startIdx = Math.min(template.stages.length - 1, template.start || 0);
  const cleanStage = (rawStage, chapterIdx) => {
    // The ladder position is determined by the requested start stage + chapter
    // order, not by the model's wording (it labels stages loosely, or not at
    // all, and a wrong label would silently re-stage the whole arc).
    const expected = template.stages[Math.min(template.stages.length - 1, startIdx + chapterIdx)].value;
    const raw = String(rawStage || "").toLowerCase().trim();
    const found = template.stages.find(s => s.value === raw || (raw && raw.includes(s.value)) || (raw.length > 3 && s.label.toLowerCase().includes(raw)));
    return found && found.value === expected ? found.value : expected;
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const data = parseJson(await run(instruction));
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.chapters) ? data.chapters : null);
    if (list && list.length) {
      const chapters = list.map((d, ci) => {
        if (!d || typeof d !== "object") return null;
        const episodes = (Array.isArray(d.episodes) ? d.episodes : []).map(cleanEpisode).filter(Boolean).slice(0, cleanScenes + 2);
        if (!episodes.length) return null;
        return {
          title: String(d.title || "").slice(0, 80),
          stage: cleanStage(d.stage, ci),
          shift: String(d.shift || "").slice(0, 600),
          goal: String(d.goal || "").slice(0, 600),
          episodes,
        };
      }).filter(Boolean).slice(0, cleanChapters + 1);
      if (chapters.length) return chapters;
    }
    await pause(700 + attempt * 800);
  }
  return [];
}

/* Back-compatible alias (the corruption template through the same planner). */
export const planCorruptionArc = planArcBrainstorm;

export async function suggestWorldEntries({ novel }) {
  const instruction = P.buildWorldSuggestPrompt({ novel });
  for (let attempt = 0; attempt < 2; attempt++) {
    const data = parseJson(await run(instruction));
    if (data && typeof data === "object" && !Array.isArray(data)) {
      const out = {};
      for (const kind of ["locations", "factions", "items", "rules", "glossary"]) {
        const list = Array.isArray(data[kind]) ? data[kind] : [];
        out[kind] = list.map(e => {
          if (typeof e === "string") return { name: e, desc: "", tags: [] };
          if (!e || !e.name) return null;
          return {
            name: String(e.name).slice(0, 120),
            desc: String(e.desc || "").slice(0, 600),
            tags: Array.isArray(e.tags) ? e.tags.map(t => String(t)).filter(Boolean).slice(0, 6) : [],
          };
        }).filter(Boolean).slice(0, 6);
      }
      if (Object.values(out).some(l => l.length)) return out;
    }
    await pause(700 + attempt * 800);
  }
  return null;
}

export async function generateCharacterSheet({ description, novel, gender }) {
  const instruction = P.buildCharacterSheetPrompt({ description, novel, gender });
  for (let attempt = 0; attempt < 3; attempt++) {
    const data = parseJson(await run(instruction));
    if (data && data.name) return data;
    await pause(800 + attempt * 900);
  }
  return null;
}

export async function analyzeCharacterPhoto({ blob, character, gender, general = false }) {
  const text = P.buildAppearanceFromPhotoPrompt({ character, gender, general });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await root.generateText({ instruction: [text, blob] });
      const data = parseJson((res && res.text) ? res.text : String(res || ""));
      if (data && (data.appearance || data.anatomy)) return data;
    } catch (e) {
      if (attempt === 1) throw e;
    }
    await pause(700 + attempt * 800);
  }
  return null;
}

/* ---------------- continuity check ---------------- */

export async function checkContinuity({ novel, chapter, scene }) {
  const instruction = P.buildContinuityPrompt({ novel, chapter, scene });
  for (let attempt = 0; attempt < 2; attempt++) {
    const data = parseJson(await run(instruction));
    if (data && (data.verdict || Array.isArray(data.issues))) {
      return {
        verdict: String(data.verdict || "checked"),
        issues: Array.isArray(data.issues) ? data.issues.filter(i => i && i.what).slice(0, 20).map(i => ({
          severity: ["high", "medium", "low"].includes(String(i.severity || "").toLowerCase()) ? String(i.severity).toLowerCase() : "medium",
          what: String(i.what || ""),
          canon: String(i.canon || ""),
          fix: String(i.fix || ""),
        })) : [],
        notes: String(data.notes || ""),
      };
    }
    await pause(800 + attempt * 900);
  }
  return null;
}

/* ---------------- performance direction (the storyteller voice) ----------------
   One small JSON call per slice of the scene, because a full scene is far too many lines for a
   single response to survive the backend's stalls. Notes are keyed by sentence index, so a slice
   that comes back short or garbled only loses its own lines — the rest of the scene still plays
   with sensible defaults. */

const NOTE_CHUNK = 36;

function validEmotion(e) {
  const s = String(e || "").trim().toLowerCase();
  return EMOTION_KEYS.indexOf(s) !== -1 ? s : "";
}

function normalizeNote(x) {
  const out = {};
  if (x && x.speaker) out.speaker = String(x.speaker).trim().replace(/^["']|["']$/g, "");
  const emo = validEmotion(x && x.emotion);
  if (emo) out.emotion = emo;
  const pace = Number(x && x.pace);
  if (Number.isFinite(pace) && Math.abs(pace) > 0.05) out.pace = Math.max(-1, Math.min(1, pace));
  const pause = Number(x && x.pause);
  if (Number.isFinite(pause) && pause > 30) out.pause = Math.max(0, Math.min(800, pause));
  if (Array.isArray(x && x.hit)) {
    const hit = x.hit.map((h) => String(h).trim()).filter((h) => h && h.length <= 42).slice(0, 3);
    if (hit.length) out.hit = hit;
  }
  return (out.speaker || out.emotion || out.pace || out.pause || out.hit) ? out : null;
}

export async function annotatePerformance({ novel, sentences = [], onProgress } = {}) {
  const notes = {};
  const total = sentences.length;
  if (!total) return notes;

  // Map one JSON response onto the sentence indices it was written for. The prompt numbers the
  // lines from ONE ("1. …", "2. …"), so the number the model echoes is one greater than the
  // sentence index it belongs to. Subtracting one here is what puts a line's direction on the line
  // it was written for — without it every note lands on the next sentence, so a character gets the
  // previous speaker's voice (and the wrong emotion, pace and emphasis). A model that omits `i` (or
  // echoes a number outside this batch) falls back to its position in the list.
  const collect = (data, nums) => {
    if (!Array.isArray(data)) return;
    data.forEach((x, k) => {
      const n = Number(x && x.i);
      let idx = Number.isFinite(n) ? Math.round(n) - 1 : nums[k];
      if (nums.indexOf(idx) === -1) idx = nums[k];
      if (!Number.isFinite(idx) || idx < 0 || idx >= total) return;
      const note = normalizeNote(x);
      if (note) notes[idx] = note;
    });
  };

  for (let start = 0; start < total; start += NOTE_CHUNK) {
    const slice = sentences.slice(start, start + NOTE_CHUNK);
    const nums = slice.map((_, k) => start + k);
    const need = Math.max(3, Math.floor(slice.length * 0.5));
    const data = await callJson(P.buildPerformancePrompt({ novel, sentences: slice, nums }), (d) => {
      if (!Array.isArray(d)) return 0;
      const good = d.filter((x) => x && (x.speaker || x.emotion || x.pace || x.hit)).length;
      return good >= need ? 2 : (good ? 1 : 0);
    }, 2);
    collect(data, nums);
    // A stalled stream can cut a chunk short: the model is told to cover every line, but a response
    // that dies at line 21 of 36 still passes (it scored over half), and those lines then fall back
    // to guessing the speaker — which is exactly how the wrong voice takes a line. So ask once more,
    // for only the lines that came back empty.
    const gaps = nums.filter((i) => !notes[i]);
    if (gaps.length && gaps.length < slice.length) {
      const gapData = await callJson(
        P.buildPerformancePrompt({ novel, sentences: gaps.map((i) => sentences[i]), nums: gaps }),
        (d) => (Array.isArray(d) && d.length ? 1 : 0), 2);
      collect(gapData, gaps);
    }
    if (onProgress) onProgress(Math.min(1, (start + slice.length) / total));
    if (start + NOTE_CHUNK < total) await pause(350);
  }
  return notes;
}

/* ---------------- imagery ----------------
   Every studio image goes through paintImage: the built-in text-to-image plugin with the mode's
   style suffix (quality/style tags + the "no text" guard, presets.js IMAGE_STYLES), its default
   negative prompt and guidance, and one of the plugin's four resolutions. On top of that sit:
     • deterministic prompts (prompt.js buildPortraitPrompt / buildSceneIllustrationPrompt),
     • AI-written prompts — the text model reads the whole episode (composeScenePrompt) or the
       character sheet (composePortraitPrompt), picks one frozen frame and writes the prompt,
     • the writer's own prompt, typed or corrected in the prompt studio and saved on the scene
       (scene.illustrationPrompt) or character (character.portraitPrompt) as {text, negative, size, by}.
   Precedence: saved prompt → AI-written → deterministic. */

const PLUGIN_SIZES = ["512x512", "512x768", "768x512", "768x768"];
function safeSize(size, fallback) { return PLUGIN_SIZES.includes(size) ? size : fallback; }

/* Failure classification + one softened retry.
   The plugin doesn't document its error shape, so this is a heuristic with a hard bound: a thrown
   paint error carries `.paintKind` — "network" (couldn't reach the plugin / timed out), "refused"
   (the image model declined the prompt) or "error" (anything else) — and the UI turns that into a
   plain-language message. A likely refusal gets ONE automatic retry with the wording softened
   (crude anatomy words → clinical ones, "explicit"/"uncensored" dropped); the composition, frame,
   negative prompt, guidance and resolution are unchanged. No loops. */
const PAINT_REFUSE_RE = /refus|block|polic|nsfw|safety|flag|not allowed|inappropriate|disallow|violat|censor|explicit|sexual|adult content/i;
const PAINT_NETWORK_RE = /network|fetch|offline|load failed|abort|timeout|timed out|connection/i;

function paintError(kind, message) {
  const e = new Error(message || "image generation returned nothing");
  e.paintKind = kind;
  return e;
}

async function paintOnce(full, opts) {
  let result;
  try {
    result = await root.generateImage(full, opts);
  } catch (e) {
    const msg = String((e && e.message) || e || "");
    if (PAINT_REFUSE_RE.test(msg)) throw paintError("refused", msg);
    if (PAINT_NETWORK_RE.test(msg)) throw paintError("network", msg);
    throw paintError("error", msg || "the image model failed");
  }
  if (result && result.dataUrl) return { dataUrl: result.dataUrl, seed: result.inputs && Number.isFinite(Number(result.inputs.seed)) ? Math.round(Number(result.inputs.seed)) : null };
  const msg = String((result && result.error) || "");
  if (PAINT_REFUSE_RE.test(msg)) throw paintError("refused", msg);
  if (PAINT_NETWORK_RE.test(msg)) throw paintError("network", msg);
  throw paintError("error", msg || "the image model returned no image");
}

/* Union of the mode's default negative and a custom/AI one (was: custom REPLACED the default,
   so an AI-written short list silently lost every anatomy-defect term). Deduped, order kept:
   mode defaults first, then the writer's own additions. */
function mergeNegatives(base, extra) {
  const seen = new Set();
  const out = [];
  for (const chunk of [base, extra]) {
    for (const term of String(chunk || "").split(",")) {
      const t = term.trim();
      const key = t.toLowerCase();
      if (!t || seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
  }
  return out.join(", ").slice(0, 900);
}

/* A locked seed, in the one form the plugin reliably honours: embedded in the prompt string
   as (seed:::N), which it parses before reading options (a plain `seed` option number is read
   as `.evaluateItem` and evaporates). Same seed + prompt + size + guidance ≈ same picture
   (verified live: identical composition, minor pixel noise) — that is what lets a writer lock
   a good frame's composition and refine the prompt instead of re-rolling a new person. */
function lockableSeed(seed) {
  const n = Math.round(Number(seed));
  return Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : null;
}
function withSeed(prompt, seed) {
  const n = lockableSeed(seed);
  return n ? `${prompt} (seed:::${n})` : prompt;
}

// Crude → clinical wording swaps for the refusal retry. Only words, never the composition.
const SOFTEN_SWAPS = [
  [/\bpussies\b/gi, "vulvas"], [/\bpussy\b/gi, "vulva"], [/\bcunts?\b/gi, "vulva"],
  [/\bcocks\b/gi, "penises"], [/\bcock\b/gi, "penis"], [/\bdicks?\b/gi, "penis"],
  [/\barse\b/gi, "buttocks"], [/\bass\b/gi, "buttocks"], [/\btitties\b/gi, "breasts"], [/\btits\b/gi, "breasts"],
  [/\bfucking\b/gi, "having sex"], [/\bfucked\b/gi, "having sex"], [/\bfucks\b/gi, "has sex"], [/\bfuck\b/gi, "sex"],
  [/\bcumming\b/gi, "climaxing"], [/\bcum\b/gi, "climax"],
  [/\bsucking\b/gi, "orally pleasing"], [/\bsucks\b/gi, "orally pleases"], [/\bblowjob\b/gi, "oral sex"],
  [/\bdildos?\b/gi, "toy"], [/\bstraddles\b/gi, "sits over"], [/\bspread\b/gi, "parted"], [/\bnipples\b/gi, "chest"],
];

function softenPrompt(prompt, suffix) {
  let p = prompt, changed = false;
  for (const [re, rep] of SOFTEN_SWAPS) {
    const next = p.replace(re, rep);
    if (next !== p) { p = next; changed = true; }
  }
  // "explicit erotic photograph" → "erotic photograph"
  const p2 = p.replace(/\bexplicit\s+/gi, "");
  if (p2 !== p) { p = p2; changed = true; }
  const s = suffix.split(",").map((x) => x.trim()).filter((x) => x && !/^(?:explicit|uncensored|nude|naked)$/i.test(x)).join(", ");
  if (s !== suffix) changed = true;
  return changed ? { prompt: p, suffix: s } : null;
}

// What the last paint really sent: { prompt, softened, seed }. The UI reads it to tell the writer
// a softened variant was painted after a refusal, and to show the seed a random paint landed on
// (so it can be typed into the prompt studio to lock that composition).
let lastPaint = { prompt: "", softened: false, seed: null };
export function getLastPaint() { return lastPaint; }

async function paintImage(prompt, { negative = "", guidance = 7, resolution = "768x512", seed = null, suffix = "" } = {}) {
  const basePrompt = String(prompt || "").trim();
  const baseSuffix = String(suffix || "").trim();
  const clean = [basePrompt, baseSuffix].filter(Boolean).join(", ");
  const full = withSeed(clean, seed);
  lastPaint = { prompt: clean, softened: false, seed: lockableSeed(seed) };   // reset so a failed paint never echoes an older result
  const opts = { resolution };
  if (negative) opts.negativePrompt = String(negative).trim();
  const g = Number(guidance);
  if (Number.isFinite(g)) opts.guidanceScale = Math.max(1, Math.min(30, g));
  try {
    const r = await paintOnce(full, opts);
    lastPaint = { prompt: clean, softened: false, seed: r.seed != null ? r.seed : lockableSeed(seed) };
    return r.dataUrl;
  } catch (e) {
    if (!e || e.paintKind !== "refused") throw e;
    const soft = softenPrompt(basePrompt, baseSuffix);
    if (!soft) throw e;                                   // nothing to soften — don't burn a retry
    const clean2 = [soft.prompt, soft.suffix].filter(Boolean).join(", ");
    let r2;
    try {
      r2 = await paintOnce(withSeed(clean2, seed), opts);
    } catch (e2) {
      if (e2 && e2.paintKind === "refused") e2.message = "the image model refused this prompt, even with softer wording";
      throw e2;
    }
    lastPaint = { prompt: clean2, softened: true, seed: r2.seed != null ? r2.seed : lockableSeed(seed) };
    return r2.dataUrl;
  }
}

function portraitMode(novel, general) {
  if (general || (novel && P.isGeneralMode(novel))) return "general";
  if (novel && P.isDarkMode(novel)) return "dark";
  return "erotic";
}

export async function generatePortrait(character, { explicit = false, general = false, novel = null } = {}) {
  const mode = portraitMode(novel, general);
  const style = P.imageStyleByName(mode);
  const isExplicit = explicit && mode === "erotic";
  const saved = character && character.portraitPrompt;
  const auto = P.buildPortraitPrompt(character, { explicit: isExplicit, general: mode === "general" });
  return paintImage((saved && saved.text) || auto, {
    negative: mergeNegatives(style.negative, saved && saved.negative),
    guidance: style.guidance,
    resolution: safeSize(saved && saved.size, style.portrait),
    seed: (saved && saved.seed) || null,
    suffix: isExplicit ? style.suffix : (style.dressedSuffix || style.suffix),
  });
}

export async function generateSceneIllustration(scene, novel, override = null) {
  const style = P.imageStyle(novel);
  const saved = override || scene.illustrationPrompt || null;
  const auto = P.buildSceneIllustrationPrompt(scene, novel);
  return paintImage((saved && saved.text) || auto, {
    negative: mergeNegatives(style.negative, saved && saved.negative),
    guidance: style.guidance,
    resolution: safeSize(saved && saved.size, style.scene),
    seed: (saved && saved.seed) || null,
    suffix: style.suffix,
  });
}

// Model-written prompts arrive wrapped in all sorts of punctuation — strip fences, a "prompt:"
// label, wrapping quotes and newlines so the tag string is clean.
function cleanAiPrompt(s) {
  return String(s || "")
    .replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/, "")
    .replace(/^\s*(?:positive\s+)?prompt\s*:\s*/i, "")
    .replace(/^["“'']+|["”'']+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1500);
}

function promptScore(d) {
  const p = d && typeof d.prompt === "string" ? d.prompt.trim() : "";
  if (p.length < 25) return 0;
  return (p.length <= 1300 ? 1 : 0) + (typeof d.negative === "string" && d.negative.trim() ? 1 : 0);
}

// AI reads the episode → {prompt, negative, focus} or null. Never throws; callers fall back to
// the deterministic prompt.
export async function composeScenePrompt(scene, novel, { size = "" } = {}) {
  let data = null;
  try { data = await callJson(P.buildSceneImagePromptPrompt({ novel, scene, size }), promptScore, 2); }
  catch (e) { console.warn("[novel] illustration prompt writer failed", e); }
  if (!data || !cleanAiPrompt(data.prompt)) return null;
  return {
    prompt: cleanAiPrompt(P.scrubImageNames(data.prompt, novel)),
    negative: typeof data.negative === "string" ? data.negative.trim().slice(0, 500) : "",
    focus: typeof data.focus === "string" ? data.focus.trim().slice(0, 60) : "",
  };
}

// AI reads the character sheet → {prompt, negative} or null.
export async function composePortraitPrompt(character, novel, { explicit = false, size = "" } = {}) {
  let data = null;
  try { data = await callJson(P.buildPortraitImagePromptPrompt({ novel, character, explicit, size }), promptScore, 2); }
  catch (e) { console.warn("[novel] portrait prompt writer failed", e); }
  if (!data || !cleanAiPrompt(data.prompt)) return null;
  return {
    prompt: cleanAiPrompt(P.scrubImageNames(data.prompt, novel)),
    negative: typeof data.negative === "string" ? data.negative.trim().slice(0, 500) : "",
  };
}

// One test image for the prompt studio — never saved to the novel.
export async function testPaintPrompt(prompt, { novel = null, kind = "scene", negative = "", size = "", seed = null, suffix = "" } = {}) {
  const style = P.imageStyle(novel);
  const fallback = kind === "portrait" ? style.portrait : style.scene;
  return paintImage(prompt, {
    negative: mergeNegatives(style.negative, negative),
    guidance: style.guidance,
    resolution: safeSize(size, fallback),
    seed: lockableSeed(seed),
    suffix: suffix || style.suffix,
  });
}
