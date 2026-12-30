// Prose markup — the model marks each voice in the story text so the page can style it:
//
//   «dialogue»    spoken aloud  → shown bold + italic, with the marks (and any quotation
//                                 marks) removed
//   ‹narration›   description, setting, exposition, reflection → shown grey
//   **emphasis**  a physical beat that must land → shown bold
//   unmarked      action — a character physically doing something → normal body text
//
// The marks are never part of the prose: the reader strips them, exports strip them, and the
// prompts forbid quotation marks. Parsing is deliberately forgiving — a model stream gets cut
// off mid-marker all the time, so rendering never depends on the marks being balanced
// (unclosed marks simply run to the end of the text).

export const PROSE_MARKS = {
  dialogueOpen: "«", dialogueClose: "»",
  narrationOpen: "‹", narrationClose: "›",
  emphasis: "**",
};

export function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// A model that habitually wraps speech in quotes will produce «"Stop"» — drop the redundant
// quotation marks that sit directly against a dialogue mark.
function normalize(marked) {
  return String(marked == null ? "" : marked)
    .replace(/\r/g, "")
    .replace(/«\s*["“”]\s*/g, "«")
    .replace(/\s*["“”]\s*»/g, "»");
}

// Split marked prose into runs of text, each tagged with the voices active over it.
export function proseRuns(marked) {
  const s = normalize(marked);
  const runs = [];
  let buf = "";
  const active = { d: false, n: false, e: false };
  const push = () => {
    if (!buf) return;
    runs.push({ text: buf, dialogue: active.d, narration: active.n, emphasis: active.e });
    buf = "";
  };
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "*" && s[i + 1] === "*") { push(); active.e = !active.e; i++; continue; }
    const ch = s[i];
    if (ch === "«") { push(); active.d = true; continue; }
    if (ch === "‹") { push(); active.n = true; continue; }
    if (ch === "»") { push(); active.d = false; continue; }
    if (ch === "›") { push(); active.n = false; continue; }
    buf += ch;
  }
  push();
  return runs;
}

function inlineHtml(line) {
  return proseRuns(line).map(r => {
    let h = escapeHtml(r.text);
    if (r.emphasis) h = `<span class="px-emph">${h}</span>`;
    if (r.narration) h = `<span class="px-narration">${h}</span>`;
    if (r.dialogue) h = `<span class="px-dialogue">${h}</span>`;
    return h;
  }).join("");
}

/* ---------------- sentence segmentation (shared by the reader and the voice) ----------------
   The reader wraps each sentence in a span and the performer synthesises one stretch of audio
   per sentence-clause. Both MUST agree on where the sentences are, or the follow-along highlight
   would drift away from the voice — so both take their boundaries from `segmentProse` below.
   Splitting is mark-aware: a mark left open across a sentence boundary stays open, so
   «Come here. You're mine.» yields two dialogue sentences, not one dialogue and one action. */

const ABBREV = /(?:\b(?:mr|mrs|ms|dr|st|vs|etc|jr|sr|prof|sgt|capt|ltd|inc|approx)\.)$/i;
// Characters that may sit between a sentence's closing punctuation and the following space.
const CLOSERS = "»›*";

function splitLineSentences(line) {
  const out = [];
  const active = { d: false, n: false, e: false };
  let runs = [];
  let buf = "";
  const pushRun = () => {
    if (!buf) return;
    runs.push({ text: buf, dialogue: active.d, narration: active.n, emphasis: active.e });
    buf = "";
  };
  const flush = () => {
    pushRun();
    if (runs.length) out.push({ text: runs.map((r) => r.text).join(""), runs });
    runs = [];
  };
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "*" && line[i + 1] === "*") { pushRun(); active.e = !active.e; i++; continue; }
    if (ch === "«") { pushRun(); active.d = true; continue; }
    if (ch === "‹") { pushRun(); active.n = true; continue; }
    if (ch === "»") { pushRun(); active.d = false; continue; }
    if (ch === "›") { pushRun(); active.n = false; continue; }
    buf += ch;
    if (".!?…".indexOf(ch) === -1) continue;
    // A sentence ends here only if the next real character (looking past any closing marks —
    // «stop.» He… must split) is whitespace or the end of the line.
    let j = i + 1;
    if (line[j] === "*" && line[j + 1] === "*") j += 2;
    else while (j < line.length && CLOSERS.indexOf(line[j]) !== -1) j++;
    const next = line[j];
    if (next !== undefined && !/\s/.test(next)) continue;      // "3.5", "?!", "…"
    // An ellipsis inside a sentence is not a sentence end. Writers trail off mid-line —
    // «yes... oh god, yes..» — and splitting at the last dot made the first fragment its
    // own sentence (downstream: its own slow clip with a long silence after it, heard as
    // a drawn-out "yes…" and then a wait). An ellipsis run continues the sentence when
    // the words after it are still the same stretch — a lowercase continuation anywhere,
    // or any continuation while a dialogue/narration mark is still open. An ellipsis
    // right before a closing mark («Yes...» she said) or before a capitalised new
    // sentence in plain prose still ends the sentence as before.
    const ellipsis = ch === "…" || (ch === "." && i > 0 && line[i - 1] === ".");
    if (ellipsis && j === i + 1) {
      let k = j;
      while (k < line.length && /\s/.test(line[k])) k++;
      const word = line[k] || "";
      if (/[a-z]/.test(word) || active.d || active.n) continue;
    }
    if (ch === ".") {
      if (/\d$/.test(buf.slice(0, -1))) continue;              // decimals
      if (ABBREV.test(buf)) continue;                          // Mr. / etc.
    }
    // take the closing marks that terminate this sentence into the sentence itself
    while (i + 1 < line.length && CLOSERS.indexOf(line[i + 1]) !== -1) {
      i++;
      if (line[i] === "*" && line[i + 1] === "*") { pushRun(); active.e = !active.e; i++; }
      else if (line[i] === "»") { pushRun(); active.d = false; }
      else if (line[i] === "›") { pushRun(); active.n = false; }
      else if (line[i] === "*") { pushRun(); active.e = !active.e; }
    }
    let k = i + 1;
    while (k < line.length && /\s/.test(line[k])) { buf += line[k]; k++; }
    i = k - 1;
    flush();
  }
  flush();
  return out;
}

// Marked prose → paragraph/line/sentence structure. `paras` mirrors renderProse's own layout
// (one <p> per block, or one <p> per line when the text is a single block), so this can drive
// rendering as well as speech.
export function segmentProse(marked) {
  const s = normalize(marked).trim();
  const empty = { singleBlock: true, paras: [], sentences: [] };
  if (!s) return empty;
  const blocks = s.split(/\n\s*\n/);
  const singleBlock = blocks.length === 1;
  const paras = (singleBlock ? blocks[0].split(/\n/).map((l) => [l]) : blocks.map((b) => b.split(/\n/)))
    .map((lines) => ({ lines: lines.map((line) => ({ sentences: splitLineSentences(line) })) }));
  const sentences = [];
  paras.forEach((p) => {
    const lastLine = p.lines.length - 1;
    p.lines.forEach((l, li) => {
      l.sentences.forEach((sent, si) => {
        sent.i = sentences.length;
        const last = si === l.sentences.length - 1;
        sent.break = !last ? "none" : (singleBlock || li === lastLine) ? "para" : "line";
        sentences.push(sent);
      });
    });
  });
  return { singleBlock, paras, sentences };
}

// Marked text → styled HTML with every sentence wrapped in a speakable span (the reader uses
// this so the voice can highlight what it is saying). Visually identical to renderProse.
export function renderProseSegmented(marked) {
  const { paras } = segmentProse(marked);
  return paras.map((p) => `<p>${p.lines.map((l) =>
    l.sentences.map((sent) => `<span class="tts-s" data-i="${sent.i}">${sent.runs.map(runHtml).join("")}</span>`).join("")
  ).join("<br>")}</p>`).join("");
}

function runHtml(r) {
  let h = escapeHtml(r.text);
  if (r.emphasis) h = `<span class="px-emph">${h}</span>`;
  if (r.narration) h = `<span class="px-narration">${h}</span>`;
  if (r.dialogue) h = `<span class="px-dialogue">${h}</span>`;
  return h;
}

// Marked text → styled HTML paragraphs (used by the reader and the HTML export).
export function renderProse(marked, { streaming = false } = {}) {
  let t = normalize(marked);
  // mid-stream: hide a lone "*" that is about to become "**"
  if (streaming && t.endsWith("*") && !t.endsWith("**")) t = t.slice(0, -1);
  t = t.trim();
  if (!t) return "";
  const blocks = t.split(/\n\s*\n/);
  if (blocks.length === 1) return t.split(/\n/).map(line => `<p>${inlineHtml(line)}</p>`).join("");
  return blocks.map(b => `<p>${inlineHtml(b).replace(/\n/g, "<br>")}</p>`).join("");
}

// Marked text → plain text with the marks removed. Plain prose has no way to show a dialogue
// style, so callers exporting to a text file can re-wrap speech in quotation marks.
export function stripProse(marked, { dialogueQuotes = false } = {}) {
  const runs = proseRuns(marked);
  let out = "";
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i], prev = runs[i - 1];
    if (dialogueQuotes && r.dialogue && !(prev && prev.dialogue)) out += "“";
    if (dialogueQuotes && !r.dialogue && prev && prev.dialogue) out += "”";
    out += r.text;
  }
  if (dialogueQuotes && runs.length && runs[runs.length - 1].dialogue) out += "”";
  return out;
}

// Append the closers for any mark left open at the end of a (possibly truncated) scene, so the
// stored text is always well-formed for editing and for feeding back to the model.
export function balanceMarkers(text) {
  const s = String(text == null ? "" : text);
  const a = { d: false, n: false, e: false };
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "*" && s[i + 1] === "*") { a.e = !a.e; i++; continue; }
    if (s[i] === "«") a.d = true; else if (s[i] === "»") a.d = false;
    else if (s[i] === "‹") a.n = true; else if (s[i] === "›") a.n = false;
  }
  let out = s;
  if (a.e) out += "**";
  if (a.n) out += "›";
  if (a.d) out += "»";
  return out;
}
