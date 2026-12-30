// The performance: marked prose → a directed list of voiced segments.
//
// This is the "lewd storyteller" layer. It decides, sentence by sentence and clause by clause:
//   • WHO is speaking — dialogue takes the speaking character's own voice, narration and action
//     take the narrator's, using the marked prose (see prose.js) rather than any guessing about
//     quotation marks
//   • HOW it is delivered — speed, gain, pitch bend and the silence before/after each clause,
//     derived from the kind of prose, the sentence punctuation, and (when the AI director pass
//     has run) per-sentence emotion and pace notes
//   • WHERE to lean in — the explicit words and drawn-out moans get slower, lower, louder and
//     are framed with a beat of silence, so the dirty parts land the way a person would tell them
//
// Everything downstream (tts.js) is just scheduling: it renders these segments and plays them
// back to back, honouring the gaps.

import { segmentProse } from "./prose.js";

/* --------------------------------------------------------------- voicebook */

export const VOICE_OPTIONS = [
  { id: "af_heart", label: "Heart — warm US woman", g: "f" },
  { id: "af_bella", label: "Bella — bold US woman", g: "f" },
  { id: "af_nicole", label: "Nicole — close, murmuring", g: "f" },
  { id: "af_sarah", label: "Sarah — bright US woman", g: "f" },
  { id: "af_sky", label: "Sky — light US woman", g: "f" },
  { id: "af_aoede", label: "Aoede — storybook US woman", g: "f" },
  { id: "af_kore", label: "Kore — even US woman", g: "f" },
  { id: "af_nova", label: "Nova — cool US woman", g: "f" },
  { id: "af_alloy", label: "Alloy — flat US woman", g: "f" },
  { id: "bf_emma", label: "Emma — British woman", g: "f" },
  { id: "bf_isabella", label: "Isabella — British woman", g: "f" },
  { id: "bf_alice", label: "Alice — British woman", g: "f" },
  { id: "bf_lily", label: "Lily — British woman", g: "f" },
  { id: "am_michael", label: "Michael — measured US man", g: "m" },
  { id: "am_fenrir", label: "Fenrir — deep US man", g: "m" },
  { id: "am_puck", label: "Puck — playful US man", g: "m" },
  { id: "am_eric", label: "Eric — even US man", g: "m" },
  { id: "am_onyx", label: "Onyx — dark US man", g: "m" },
  { id: "am_echo", label: "Echo — dry US man", g: "m" },
  { id: "am_liam", label: "Liam — young US man", g: "m" },
  { id: "am_adam", label: "Adam — rough US man", g: "m" },
  { id: "bm_george", label: "George — British man", g: "m" },
  { id: "bm_fable", label: "Fable — British narrator", g: "m" },
  { id: "bm_lewis", label: "Lewis — British man", g: "m" },
  { id: "bm_daniel", label: "Daniel — British man", g: "m" },
];

export const NARRATOR_PRESETS = [
  { id: "af_heart", label: "Warm woman" },
  { id: "af_bella", label: "Bold woman" },
  { id: "af_nicole", label: "Sultry murmur" },
  { id: "bf_emma", label: "British woman" },
  { id: "am_michael", label: "Measured man" },
  { id: "am_fenrir", label: "Deep man" },
  { id: "bm_george", label: "British gentleman" },
];

export const DEFAULT_NARRATOR = "af_heart";
export const DEFAULT_FEMALE_VOICE = "af_heart";
export const DEFAULT_MALE_VOICE = "am_michael";

// How many voices read the scene.
//   single    — ONE storyteller reads everything, dialogue included. This is the default: choosing
//               a voice in the studio means that one voice reads the whole story, and no character
//               is ever re-cast (which is what used to happen whenever a man spoke).
//   gender    — one voice for the women, one for the men (two voices total).
//   character — a distinct voice per character, the old behaviour.
export const VOICE_MODES = [
  { id: "single", label: "One voice", hint: "one storyteller reads the whole episode" },
  { id: "gender", label: "Two voices", hint: "one for the women, one for the men" },
  { id: "character", label: "A voice per character", hint: "each character keeps their own voice" },
];

export function modeLabel(id) {
  const m = VOICE_MODES.find((x) => x.id === id);
  return m ? m.label : "One voice";
}

export const EMPHASIS_LEVELS = [
  { id: "off", label: "Flat", hint: "read it straight — no leaning on words" },
  { id: "subtle", label: "Subtle", hint: "a light touch on the explicit words" },
  { id: "full", label: "Full", hint: "savour every dirty word, beats between clauses" },
  { id: "lecherous", label: "Lecherous", hint: "slow, heavy, unhurried — pure filth" },
];

const F_POOL = ["af_bella", "af_sarah", "af_sky", "af_aoede", "af_nova", "af_kore", "bf_emma", "bf_isabella", "af_heart", "af_nicole", "af_alloy", "bf_lily"];
const M_POOL = ["am_michael", "am_fenrir", "am_puck", "am_eric", "am_onyx", "am_echo", "am_liam", "bm_george", "bm_fable", "bm_lewis", "am_adam", "bm_daniel"];

export function voiceLabel(id) {
  const v = VOICE_OPTIONS.find((x) => x.id === id);
  return v ? v.label : (id || "");
}

export function isMaleVoice(id) { return /^[ab]m/.test(String(id || "")); }

export function voicesForGender(g) {
  const want = /^m/i.test(g || "") ? "m" : "f";
  return VOICE_OPTIONS.filter((v) => v.g === want);
}

// Deterministic, collision-free casting: a character keeps the same voice between sessions, and
// two characters never share one while voices are still available.
export function autoCast(characters, narrator = DEFAULT_NARRATOR) {
  const used = new Set([narrator]);
  const out = {};
  for (const c of characters || []) {
    const pool = /^m/i.test(c.gender || "") ? M_POOL : F_POOL;
    const pick = pool.find((v) => !used.has(v)) || pool[0];
    used.add(pick);
    out[c.id] = pick;
  }
  return out;
}

/* -------------------------------------------------------------- delivery */

const EMPH = { off: 0, subtle: 0.5, full: 1, lecherous: 1.7 };
const SPEED_MIN = 0.62, SPEED_MAX = 1.55;

// base delivery per kind of prose
//
// `pitch` is a detune, i.e. a real resampling of the clip: it shifts the formants as well as the
// pitch. That is worth a lot on a moan (the voice drops into a lower register and slows at the
// same time) but it is a lie about the speaker anywhere else, so narration keeps only a whisper
// of it and action and dialogue none at all — naturalness comes from tempo and pause, which is
// exactly where a human puts it.
const BASE = {
  dialogue:  { speed: 0.99,  gain: 1.05, pitch: 0,   gb: 45,  ga: 0 },
  narration: { speed: 0.955, gain: 0.90, pitch: -10, gb: 15,  ga: 0 },
  action:    { speed: 0.985, gain: 1.00, pitch: 0,   gb: 0,   ga: 0 },
  // A sexual sound is savoured: a little slower, a touch louder, the register dropped, and a beat
  // of silence around it so it hangs in the air. Moderate values on purpose — a moan dragged to a
  // crawl or sunk through a huge detune stops sounding like a person and starts sounding like a
  // slowed tape, which is the opposite of erotic.
  moan:      { speed: 0.80,  gain: 1.12, pitch: -70, gb: 110, ga: 190 },
};

// How hard a charged phrase is leant on. The lean is now almost entirely *time*: the phrase is
// slowed a little and framed by a real beat of silence, and nothing about the voice itself is
// warped. (Was: a separate one-word clip at 0.78× speed, -85 cents and ~300 ms of silence around
// it — then a phrase-level version that still bent the pitch. A pitch bend detunes the words
// themselves, which is one of the clearest "this is a machine" tells.)
const LEAN = { speed: 0.055, gain: 0.05, gb: 95, ga: 175 };

// an emotion note from the AI director pass → how it colours the line
const EMOTION = {
  neutral:    { speed: 1.00, gain: 1.00, pitch: 0,   gap: 0 },
  tender:     { speed: 0.94, gain: 0.90, pitch: -30, gap: 40 },
  teasing:    { speed: 1.02, gain: 1.02, pitch: 10,  gap: 30 },
  playful:    { speed: 1.04, gain: 1.02, pitch: 30,  gap: 20 },
  breathless: { speed: 0.90, gain: 0.98, pitch: -40, gap: 90 },
  desperate:  { speed: 1.06, gain: 1.05, pitch: 20,  gap: 20 },
  commanding: { speed: 0.97, gain: 1.06, pitch: -60, gap: 60 },
  mocking:    { speed: 1.03, gain: 1.04, pitch: 45,  gap: 40 },
  cruel:      { speed: 0.94, gain: 1.06, pitch: -70, gap: 70 },
  reverent:   { speed: 0.90, gain: 0.94, pitch: -50, gap: 90 },
  aching:     { speed: 0.91, gain: 0.96, pitch: -35, gap: 80 },
};

// The emotion vocabulary the AI director is allowed to use (also written into
// `buildPerformancePrompt`, which lists these exact words — keep the two in sync).
export const EMOTION_KEYS = Object.keys(EMOTION);

// The words worth leaning on. Tier 1 is the blunt vocabulary of the act; tier 2 is the charged
// vocabulary around it, and only lights up at Full and above so a Subtle read stays clean.
const TIER1 = ["cunt", "cunts", "cock", "cocks", "dick", "dicks", "pussy", "pussies", "clit", "clits",
  "clitoris", "cum", "cums", "cumming", "semen", "jizz", "fuck", "fucks", "fucked", "fucking",
  "fucker", "tits", "tit", "nipple", "nipples", "arse", "asshole", "assholes", "balls", "shaft", "anus",
  "orgasm", "orgasms", "climax", "ejaculate", "penis", "vagina", "erection", "boner", "slut", "sluts",
  "whore", "bitch", "horny", "naked", "nude"];
const TIER2 = ["wet", "wetter", "slick", "soaked", "dripping", "drenched", "hard", "harder", "hardest",
  "stiff", "thick", "deep", "deeper", "deepest", "tight", "tighter", "thrust", "thrusts", "thrusting",
  "grind", "grinding", "ride", "riding", "suck", "sucks", "sucking", "swallow", "swallowing", "tongue",
  "taste", "tasting", "mouth", "throat", "moan", "moans", "moaning", "groan", "groans", "whimper",
  "shudder", "shudders", "tremble", "trembles", "quiver", "pant", "panting", "gasp", "gasps", "claw",
  "spread", "spreads", "stretch", "stretching", "flesh", "sweat", "filthy", "dirty", "pleasure",
  "desire", "hunger", "ache", "aching", "inside", "faster"];

const MOAN_RE = /^(?:ah|oh|mm|mmm|ooh|aah|unh|uhn|ngh|hnn|hmm|mph|mhm|ahn)$/i;

// A line that is exactly one of these is not a sentence — it is a sound she makes, or a word said
// as a sound: a drawn-out "Yes…", a "Please…", a "More." It wants the slow, low, savoured delivery
// a moan gets rather than the flat weight of an ordinary line. The whole line has to be one of
// them, so prose that merely contains "more" or "deeper" is untouched.
const UTTERANCE_RE = /^(?:yes+|please+|more|god|fuck+|harder|deeper+|faster|there|dont|ohh?|ahh?|uhh?|mmm+|hmm+)$/i;

function isMoan(text) {
  const t = String(text).trim().toLowerCase().replace(/['’]/g, "").replace(/[^a-z]/g, "");
  if (!t) return false;
  if (MOAN_RE.test(t) || UTTERANCE_RE.test(t)) return true;
  // a single drawn-out syllable ("Ahhh…", "Mmmm…", "Nnnghh")
  return t.length >= 3 && t.length <= 8 && /(.)\1/.test(t) && /^[aomuhnye]/.test(t);
}

// Strong non-consent markers in a sentence: a plea to stop, blackmail, stolen videos, naked
// fear words. Such a sentence is read as distress — never as a moan, never leant on as a
// savoury erotic phrase, and never "breathless" with desire (see the guard in
// buildPerformance).
const DISTRESS_RE = /\b(please stop|stop it|stop this|let me go|leave me alone|blackmail\w*|private videos?|stolen videos?|frightened|terrified)\b/i;

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Clean marked prose into something the phonemiser reads well: no marks, no quotation marks,
// em-dashes become commas (a beat, not a machine gun). An ellipsis becomes a comma too: fed
// to the model as "…", it trails off inside the clip — the vowel before it is lengthened
// ("yes…" comes back as a drawn-out "eeerr-yes") — whereas a comma is just the breath the
// writer meant, and a sentence-final trailing-off is already carried by the beat of silence
// the performer puts after the clip.
function ttsText(t) {
  const out = String(t == null ? "" : t)
    .replace(/[«»‹›]/g, "")
    .replace(/\*\*/g, "")
    .replace(/[“”"]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, ", ")
    .replace(/…|\.{2,}/g, ",")
    .replace(/\s+/g, " ")
    .replace(/,\s*,/g, ",")
    .replace(/^[\s,;:.…]+/, "")
    .replace(/[\s,;:]+$/, "")
    .trim();
  // a fragment with nothing pronounceable in it (stray punctuation left by a clause split) is
  // dropped rather than voiced
  return /[A-Za-z0-9]/.test(out) ? out : "";
}

// Kokoro's intonation resets at every clip: a sentence cut into four comma-clips comes back as
// four little statements, each with its own statement-final fall, and that is the single biggest
// reason a synthetic read sounds synthetic. So a run is kept WHOLE — the model handles commas,
// and handles them the way a reader does, with a breath inside one arc — and it is split only
// when it is genuinely too long to sit in one clip, at a comma near the target length so the
// break lands where a breath would.
const CLIP_WORDS = 34;   // aim for clips this long when a run must be broken
const CLIP_MAX = 46;     // a run at or under this is never broken at all

function phraseGroups(text) {
  const whole = String(text || "").trim();
  if (!whole) return [];
  const count = whole.split(/\s+/).filter(Boolean).length;
  if (count <= CLIP_MAX) return joinFragments([whole]);

  const parts = whole.split(/(?<=[,;:])\s+/).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return joinFragments([whole]);
  const out = [];
  let cur = "";
  for (const p of parts) {
    const next = cur ? cur + " " + p : p;
    if (cur && next.split(/\s+/).length > CLIP_WORDS) { out.push(cur); cur = p; }
    else cur = next;
  }
  if (cur) out.push(cur);
  return joinFragments(out);
}

// A comma split can leave a bare connector standing alone ("…to the cold glass, and [then
// **Tom** crossed…]"). Spoken as its own clip that sounds broken, so a leading conjunction is
// folded into its neighbour — backwards when there is one, so it still leads into the
// emphasised word that follows.
const CONNECT = /^(?:and|but|or|nor|yet|so|as|if|when|while|because|though|although|since|until|unless|that|which|who|then|till|til)$/i;

function joinFragments(list) {
  const out = [];
  for (const raw of list) {
    const t = String(raw).trim();
    if (!t) continue;
    const words = t.split(/\s+/);
    const stub = words.length <= 3 && CONNECT.test(words[0].replace(/[^A-Za-z]/g, ""));
    if (out.length && stub) out[out.length - 1] += " " + t;
    else out.push(t);
  }
  if (out.length > 1) {
    const words = out[0].split(/\s+/);
    if (words.length <= 3 && CONNECT.test(words[0].replace(/[^A-Za-z]/g, ""))) {
      out[1] = out[0] + " " + out[1];
      out.shift();
    }
  }
  return out;
}

// How many words worth leaning on a clause carries. The lean is applied to the *phrase* around
// them, never to the word alone: cutting a single dirty word out as its own clip resets the
// model's intonation mid-sentence and reads as an awkward lurch. Leaning on the phrase keeps the
// delivery flowing while the charge still lands.
function savoryHits(text, level, forced) {
  const src = [];
  if (forced && forced.length) for (const f of forced) src.push(escapeRe(f));
  if (level) for (const w of (level >= 1 ? TIER1.concat(TIER2) : TIER1)) src.push(w);
  if (!src.length) return 0;
  const re = new RegExp("\\b(?:" + src.join("|") + ")\\b", "gi");
  let n = 0, m;
  while ((m = re.exec(text))) { n++; if (re.lastIndex === m.index) re.lastIndex++; }
  return n;
}

// A clip needs enough words to have a shape. A one- or two-word fragment comes back from the
// model over-articulated (it has nothing to build an arc on) and butts awkwardly against its
// neighbours, so short same-speaker fragments are folded into a neighbour. Moans are deliberate
// one-word utterances and are never folded.
const MIN_CHUNK_WORDS = 3;
const wordCount = (t) => String(t).split(/\s+/).filter(Boolean).length;

function mergeShortChunks(chunks) {
  const out = [];
  for (const c of chunks) {
    const prev = out[out.length - 1];
    const sameVoice = prev && prev.dlg === c.dlg;
    const mergeable = sameVoice && !prev.moan && !c.moan;
    if (mergeable && (wordCount(c.text) < MIN_CHUNK_WORDS || wordCount(prev.text) < MIN_CHUNK_WORDS)) {
      prev.text = (prev.text + " " + c.text).replace(/\s+/g, " ").trim();
      prev.marked = prev.marked || c.marked;
      prev.hits += c.hits;
    } else {
      out.push(Object.assign({}, c));
    }
  }
  return out;
}

/* ------------------------------------------------------ speaker attribution */

function stripMarks(s) { return String(s || "").replace(/[«»‹›*]/g, ""); }

function lastMentioned(text, characters) {
  let best = null, bestPos = -1;
  for (const c of characters) {
    if (!c.name) continue;
    const re = new RegExp("\\b" + escapeRe(c.name) + "\\b", "gi");
    let m;
    while ((m = re.exec(text))) { if (m.index > bestPos) { bestPos = m.index; best = c; } }
  }
  return best;
}

function byName(characters, name) {
  const n = String(name || "").trim().toLowerCase();
  if (!n) return null;
  return characters.find((c) => c.name && c.name.toLowerCase() === n)
    // the director often writes just the first name ("Thea") for a character whose full name is
    // longer ("Thea Nightshade"), so a prefix either way still counts
    || characters.find((c) => c.name && (c.name.toLowerCase().startsWith(n) || n.startsWith(c.name.toLowerCase())))
    || null;
}

// The last speech tag in a stretch of prose — "she said", "he replied", "Xavier whispered",
// "…," I asked. A tag names the speaker directly, which makes it a far stronger signal than a
// bare name mentioned nearby, and in a first-person novel an "I" tag resolves to the viewpoint
// character without any guessing. (Subject pronouns only: "his"/"her" usually describe somebody
// else's body in the same sentence — "he replied, his voice low" — and reading those as the
// speaker is precisely how the wrong voice takes a line.)
const SAY = "said|says|say|asked|asks|replied|replies|whispered|whispers|murmured|murmurs|breathed|growled|hissed|snapped|answered|added|continued|muttered|mumbled|moaned|gasped|sighed|laughed|sobbed|shouted|screamed|begged|ordered|promised|warned|teased|taunted|drawled|rumbled|rasped|repeated|insisted|purred|whimpered|admitted|confessed|countered|corrected|agreed|offered|called|told|lied|lies|smiled|grinned|chuckled|giggled|grunted|croaked|cooed|huffed|barked|yelled|howled|pleaded|implored|entreated|urged|assured|reassured|soothed|consoled|declared|announced|retorted|smirked|sneered|spat|sang|choked|jeered|quipped|joked|scoffed|responded|demanded|commanded|coaxed|chided|scolded|grumbled|wailed|keened|stammered|stuttered|blurted|volunteered|mused|recalled|explained|elaborated|conceded|echoed";

// A speech verb followed by "nothing"/"no more" is not an attribution — it says the opposite
// ("I said nothing, and watched him"), so it must never name a speaker.
const SAY_AFTER = "\\b(?!\\s+(?:nothing|no\\s+more|not\\s+a\\s+word|never)\\b)";
// A tag = a subject, up to two words, then a speech verb. Shared by `nearestTag`, `lastTag` and
// `isAttributionTail` so the three can never drift apart.
const TAG_SRC = "\\b(I|he|she|they|[A-Z][\\w'’-]+(?:\\s+[A-Z][\\w'’-]+)?)\\s+(?:\\w+\\s+){0,2}?(?:" + SAY + ")" + SAY_AFTER;
function tagRegex() { return new RegExp(TAG_SRC, "g"); }

// The speech tag that belongs to a spoken line is the one sitting *by the quotation marks* — not
// merely the last one in the sentence. Both of these are common, and they point at different
// people:
//   "«Mine,» Xavier said, and I laughed."   → Xavier (the tag after the quote; "I laughed" is a
//                                              reaction, not a tag)
//   "Xavier laughed. «Mine,» he said."      → "he" (the tag after the quote, not the laugh before)
// So: a tag that FOLLOWS a quotation beats one that only precedes it, and among equals the nearest
// to the quote wins. A tag *inside* a quotation is somebody's spoken words, not an attribution,
// and is ignored entirely.
function dialogueSpans(runs) {
  const spans = [];
  let off = 0;
  for (const r of runs) {
    if (r.dialogue) spans.push([off, off + r.text.length]);
    off += r.text.length;
  }
  return spans;
}

function parseTag(who) {
  if (who === "I" || who === "I'm" || who === "I've") return { first: true };
  if (/^he$/i.test(who)) return { pron: "m" };
  if (/^she$/i.test(who)) return { pron: "f" };
  if (/^they$/i.test(who)) return {};   // no gender to read from "they"
  return { name: who };
}

function nearestTag(text, spans) {
  if (!spans || !spans.length) return null;
  const re = tagRegex();
  let best = null, m;
  while ((m = re.exec(text))) {
    const start = m.index, end = start + m[0].length;
    let after = Infinity, before = Infinity;
    for (const span of spans) {
      if (start >= span[1]) after = Math.min(after, start - span[1]);
      else if (end <= span[0]) before = Math.min(before, span[0] - end);
    }
    if (after === Infinity && before === Infinity) continue;   // inside the quotation itself
    const cand = { tag: parseTag(m[1]), tier: after < Infinity ? 0 : 1, dist: after < Infinity ? after : before };
    if (!best || cand.tier < best.tier || (cand.tier === best.tier && cand.dist < best.dist)) best = cand;
  }
  return best ? best.tag : null;
}

// The tag for a sentence, using the runs so the quotation positions are known.
function localTag(sent) {
  if (!sent || !sent.runs) return {};
  return nearestTag(sent.runs.map((r) => r.text).join(""), dialogueSpans(sent.runs)) || {};
}

// The tag for a line, allowing the sentence right after it: quotation marks close a sentence, so
// the very common "«What is this?» I whispered, the words barely escaping my lips." puts the tag
// in the *next* sentence. Only a following sentence that is pure narration (no speech of its own)
// can belong to this line — and `nearestTag` already prefers a tag that follows the quotation.
function lineTag(sent, sentences) {
  const next = sentences && sentences[sent.i + 1];
  if (!next || !next.runs || next.runs.some((r) => r.dialogue)) return localTag(sent);
  const runs = sent.runs.concat([{ text: " ", dialogue: false, narration: false, emphasis: false }], next.runs);
  return nearestTag(runs.map((r) => r.text).join(""), dialogueSpans(runs)) || {};
}

// The last speech tag in a stretch of plain prose (used for the sentences *before* the line, where
// there are no mark positions to work with). The tag that counts is the last one — a sentence
// often carries more than one, and it is the final arrangement that names the speaker.
function lastTag(text) {
  const tail = String(text || "").slice(-260);
  const re = tagRegex();
  let last = null, m;
  while ((m = re.exec(tail))) last = parseTag(m[1]);
  return last || {};
}

// The last gendered pronoun in a stretch of narration — "«Don't,» she breathed." is the single
// most common way a speaker is tagged, and it resolves the whole male/female cast at once.
function pronounIn(text) {
  const tail = String(text).slice(-200);
  const re = /\b(he|she|himself|herself)\b/gi;
  let last = null, m;
  while ((m = re.exec(tail))) last = /^h/i.test(m[1]) ? "m" : "f";
  return last;
}

function genderPool(characters, g, present) {
  const match = (c) => (/^m/i.test(c.gender || "")) === (g === "m");
  const here = present && present.length ? present.filter(match) : [];
  return here.length ? here : characters.filter(match);
}

// Who, from a pool of equally-referenced characters, is most likely the speaker: the one who
// spoke last, then the last one to speak in that gender (a scene is a conversation, so the person
// who just said something is the best guess), then whoever stands last in the cast.
function pickFrom(pool, memo, g) {
  if (!pool.length) return null;
  if (memo.last && pool.indexOf(memo.last) !== -1) return memo.last;
  const prev = memo.byGender && memo.byGender[g];
  if (prev && pool.indexOf(prev) !== -1) return prev;
  return pool[pool.length - 1];
}

function resolveFrom(text, characters, memo, pov, present, prior, preTag) {
  const tag = preTag || lastTag(text);
  // "…," I said — in a first-person novel that can only be the viewpoint character, and it is
  // worth taking before anything else, because the same sentence usually also names whoever was
  // being spoken to.
  if (tag.first && pov) return pov;
  if (tag.pron) {
    const pool = genderPool(characters, tag.pron, present);
    if (pool.length) {
      // An ambiguous pronoun ("he said") gives the gender but not the person, and the sentence's
      // own narration usually doesn't name them — so the name has to come from the narration that
      // led here: whoever was last *named* of that gender is who "he" means. Falling straight to a
      // guess from the cast is how a character ends up with a stranger's voice — and worse, with
      // one whose gender happens to match, which is exactly the "why is a man reading Thea's line"
      // bug. Only when no one of that gender has been named nearby do we guess.
      const named = lastMentioned(text, pool) || lastMentioned(prior || "", pool);
      if (named) return named;
      return pickFrom(pool, memo, tag.pron);
    }
  }
  if (tag.name) {
    const named = byName(characters, tag.name);
    if (named) return named;
  }
  const byNameHit = lastMentioned(text, characters);
  if (byNameHit) return byNameHit;
  const pg = pronounIn(text);
  if (!pg) return null;
  const pool = genderPool(characters, pg, present);
  if (!pool.length) return null;
  return lastMentioned(text, pool) || pickFrom(pool, memo, pg);
}

// The last sentence before `i` that contains a spoken line. A speech tag sits with the line it
// attributes, so the narration the *previous* line owns must not be read as this line's.
function prevDialogueIndex(sentences, i) {
  for (let k = i - 1; k >= 0; k--) {
    const s = sentences[k];
    if (s && s.runs && s.runs.some((r) => r.dialogue)) return k;
  }
  return null;
}

// "he said, his voice an easy slide." — the tail of the line before it. A quotation is often split
// into several sentences ("…breathtaking, Lisa." / "Truly,") and the tag that names its speaker
// lands in a sentence of its own right after; when that happens the tag belongs to THAT line, not
// to the next one.
const TAG_HEAD = new RegExp("^\\s*(I|he|she|they|[A-Z][\\w'’-]+(?:\\s+[A-Z][\\w'’-]+)?)\\s+(?:\\w+\\s+){0,2}?(?:" + SAY + ")" + SAY_AFTER);
function isAttributionTail(text) {
  return TAG_HEAD.test(String(text || "").slice(0, 120));
}

// Best-guess speaker for a dialogue sentence: the director's note, then the sentence's own
// narration/action, then the narration since the previous spoken line, then the viewpoint's own
// action, then whoever spoke last.
function attributeSpeaker(sent, sentences, characters, memo, pov, present) {
  if (!characters.length) return null;
  const narration = (s) => s.runs.filter((r) => !r.dialogue).map((r) => r.text).join(" ");
  const local = narration(sent);
  // The narration leading into the line, for resolving a bare pronoun tag ("…," he said) — the
  // sentence itself rarely names him, the paragraph that set the scene usually does. A window of a
  // few sentences back: long enough to catch a name, short enough that someone who was named and
  // then left the page doesn't outweigh who is actually here. (`lastMentioned` takes the *latest*
  // mention in that window, so it is recency-weighted rather than merely present-or-absent.)
  const PRIOR_SENTENCES = 8;
  const prior = sentences.slice(Math.max(0, sent.i - PRIOR_SENTENCES), sent.i).map(narration).join(" ");
  const here = resolveFrom(local, characters, memo, pov, present, prior, lineTag(sent, sentences));
  if (here) return here;
  // Only the narration *after* the previous spoken line can attribute this one — and the tail that
  // carries that line's own tag is part of that line. Reading it again, which the old fixed
  // two-sentence window did, hands the reply to whoever spoke last instead of whoever is answering.
  // (Heard: "«I'm not here for you, Xavier.»" read in Xavier's voice because "Xavier murmured" had
  // tagged his own line a moment earlier.)
  const prev = prevDialogueIndex(sentences, sent.i);
  let stop = prev;
  while (stop != null && stop + 1 < sent.i) {
    const nxt = sentences[stop + 1];
    // only pure narration can be another line's attribution tail — never a spoken line
    if (nxt.runs.some((r) => r.dialogue) || !isAttributionTail(narration(nxt))) break;
    stop++;
  }
  const from = stop != null ? stop + 1 : Math.max(0, sent.i - 2);
  const gapSents = sentences.slice(from, sent.i);
  const gap = gapSents.map(narration).join(" ").trim();
  // a real speech tag in that narration names this speaker
  const gapTag = lastTag(gap);
  if (gapTag.name || gapTag.pron || gapTag.first) {
    const byTag = resolveFrom(gap, characters, memo, pov, present);
    if (byTag) return byTag;
  }
  // An untagged line in a first-person novel whose *last* preceding narration is the viewpoint's own
  // action is the viewpoint speaking — "I leaned back against the wall and looked him in the eye.
  // «Then ask me, Xavier.»" The action immediately before a quote is who is saying it. This is
  // taken before the looser signals below, because a stray pronoun in describing *someone else*
  // ("…the friendly mask he wore") otherwise hands the viewpoint's own line to a man.
  const lastGap = gapSents.filter((s) => narration(s).trim()).pop();
  const lastGapText = lastGap ? narration(lastGap).trim() : "";
  if (pov && /^I\b/.test(lastGapText)) return pov;
  const namedInGap = lastMentioned(gap, characters);
  if (namedInGap) return namedInGap;
  const pg = pronounIn(gap);
  if (pg) {
    const pool = genderPool(characters, pg, present);
    if (pool.length) return lastMentioned(gap, pool) || pickFrom(pool, memo, pg);
  }
  if (memo.last) return memo.last;
  return pov || characters.find((x) => x.protagonist) || characters[0] || null;
}

/* ------------------------------------------------------------- variation */

// A deterministic 32-bit hash. The same line always gets the same sway, so a re-read, a seek and
// an exported WAV are identical to what was heard the first time — no drift, no surprises.
function hash32(s) {
  const str = String(s || "");
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function sway(text, salt) { return ((hash32(salt + "|" + text) % 2001) / 1000) - 1; } // [-1, 1)

// Where each sentence sits in its paragraph. The last sentence of a paragraph lands (a shade
// slower, a longer beat) and the first lifts off — the shape a person gives a passage read aloud,
// and precisely what a flat "every sentence delivered the same" read is missing.
function paragraphPositions(sentences) {
  const out = [];
  let start = 0;
  const close = (end) => {
    const count = end - start;
    for (let i = start; i < end && i < sentences.length; i++) {
      out[sentences[i].i] = { index: i - start, count, first: i === start, last: i === end - 1 };
    }
  };
  for (let i = 0; i < sentences.length; i++) if (sentences[i].break === "para") { close(i + 1); start = i + 1; }
  close(sentences.length);
  return out;
}

/* ---------------------------------------------------------------- builder */

export function buildPerformance(marked, {
  characters = [],
  cast = {},                 // { narrator: voiceId, [charId]: voiceId }
  narrator = DEFAULT_NARRATOR,
  mode = "single",           // single | gender | character — see VOICE_MODES
  maleVoice = DEFAULT_MALE_VOICE,
  femaleVoice = DEFAULT_FEMALE_VOICE,
  rate = 1,
  emphasis = "full",
  notes = null,              // { [sentenceIndex]: {speaker, emotion, pace, pause, hit:[...]} }
  pov = null,                // the viewpoint character, when the novel is written in first person
  present = [],              // character ids in this scene, when the scene knows who is on the page
  unifiedDialogue = false,   // true: dialogue uses the narration delivery (speed/pitch/gain/gaps)
                             // instead of its own dialogue delivery — an A/B for the "accent shift"
                             // listeners hear on spoken lines (see the `dlg` branches below)
} = {}) {
  const { sentences } = segmentProse(marked);
  const level = EMPH[emphasis] == null ? 1 : EMPH[emphasis];
  const narratorVoice = cast.narrator || narrator || DEFAULT_NARRATOR;
  const maleV = cast.male || maleVoice || DEFAULT_MALE_VOICE;
  const femaleV = cast.female || femaleVoice || narratorVoice;
  const auto = autoCast(characters, narratorVoice);
  // Which voice a spoken line gets. In the default `single` mode the storyteller's voice reads
  // every line, so a character's gender never changes the voice mid-scene.
  const voiceFor = (speaker) => {
    if (!speaker) return narratorVoice;
    if (mode === "gender") return /^m/i.test(speaker.gender || "") ? maleV : femaleV;
    if (mode === "character") return cast[speaker.id] || auto[speaker.id] || narratorVoice;
    return narratorVoice;
  };
  const segments = [];
  const usedVoices = new Set([narratorVoice]);
  const memo = { last: null, byGender: { m: null, f: null } };
  const presentChars = present && present.length ? characters.filter((c) => present.indexOf(c.id) !== -1) : [];
  const pos = paragraphPositions(sentences);
  let pitchDrift = 0;   // cents — wanders across the passage (see the sway block below)

  for (const sent of sentences) {
    const note = notes && notes[sent.i] ? notes[sent.i] : null;
    const distress = DISTRESS_RE.test(sent.text || "");
    // A frightened plea / threat sentence is never breathless-with-desire: a director's
    // "breathless" there is panic, and panic is read desperate (faster), not savoured.
    const emoKey = distress && note && note.emotion === "breathless" ? "desperate" : (note && note.emotion);
    const emo = emoKey && EMOTION[emoKey] ? EMOTION[emoKey] : null;
    const pace = note && note.pace ? Math.max(-1, Math.min(1, note.pace)) : 0;
    const pp = pos[sent.i] || { index: 0, count: 1, first: true, last: true };
    const jSpeed = sway(sent.text, "r");
    const jGain = sway(sent.text, "g");
    pitchDrift = Math.max(-34, Math.min(34, pitchDrift * 0.6 + sway(sent.text, "p") * 16));

    // who is speaking: the director's word if we have it, else the last character named before
    // the line (their name, or the name of whoever spoke last)
    const dlgRun = sent.runs.find((r) => r.dialogue);
    let speaker = null;
    if (dlgRun) {
      if (note && note.speaker) speaker = byName(characters, note.speaker);
      // A first-person speech tag in the narration around a spoken line ("«Stop,» I whispered" /
      // "I lied") cannot belong to anyone but the viewpoint character — it is written down, where
      // the director's note is a judgement call — so it outranks the note. (No POV character means
      // a third-person novel, and then there is nothing to override with.)
      if (pov && lineTag(sent, sentences).first) speaker = pov;
      if (!speaker) speaker = attributeSpeaker(sent, sentences, characters, memo, pov, presentChars);
      if (speaker) {
        memo.last = speaker;
        memo.byGender[/^m/i.test(speaker.gender || "") ? "m" : "f"] = speaker;
      }
    }

    // chunks, in reading order
    const raw = [];
    for (const run of sent.runs) {
      const dlg = !!run.dialogue;
      const marked = !!run.emphasis;
      const kind = run.narration ? "narration" : dlg ? "dialogue" : "action";
      const clean = ttsText(run.text);
      if (!clean) continue;
      for (const group of phraseGroups(clean)) {
        const text = ttsText(group);
        if (!text) continue;
        raw.push({
          text, kind, dlg, marked,
          hits: distress ? 0 : savoryHits(text, level, note && note.hit),
          moan: !distress && isMoan(text),
        });
      }
    }
    const chunks = mergeShortChunks(raw);
    if (!chunks.length) continue;

    const last = chunks.length - 1;
    chunks.forEach((ch, ci) => {
      const kind = ch.moan ? "moan" : ch.kind;
      // Unified delivery: a spoken line is delivered exactly like narration text — same base
      // speed/pitch/gain. Everything content-based (emotion, sway, lean, moan) still applies.
      const effKind = unifiedDialogue && ch.dlg && kind === "dialogue" ? "narration" : kind;
      const base = BASE[effKind] || BASE.action;
      let speed = base.speed, gain = base.gain, pitch = base.pitch;
      let gb = base.gb, ga = base.ga;

      // The line's emotion and pace colour every chunk the same way, so nothing wobbles between
      // one clause and the next — the pacing change is felt across the line, not as a jolt. The
      // register bend is left small on purpose, because the bend is a resample and stacking it up
      // is what makes a voice stop sounding like a person.
      if (emo) {
        speed *= 1 + (emo.speed - 1);
        gain *= 1 + (emo.gain - 1);
        pitch += emo.pitch;
      }
      if (pace) speed *= 1 + pace * (ch.dlg && !unifiedDialogue ? 0.14 : 0.10);

      // No two sentences are delivered at exactly the same tempo, level or pitch. Sameness is the
      // clearest "this is a machine" tell there is; a small, deterministic sway — a couple of
      // percent either way, and a handful of cents on the register — breaks it while staying
      // completely in character. The pitch sway matters most: a read that sits on one note for a
      // whole paragraph is instantly recognisable as synthetic. It is a mean-reverting random walk
      // (see `pitchDrift` per sentence) rather than an independent jitter, because that is how a
      // real reader's baseline behaves — it drifts a little and comes back, it does not teleport
      // between lines. It is kept to tens of cents because the bend is a resample, and a large one
      // would move the formants — a lie about who is speaking.
      speed *= 1 + jSpeed * 0.025;
      gain *= 1 + jGain * 0.05;
      speed *= 1 + sway(ch.text, "c") * 0.012;   // a breath of acceleration inside the sentence
      pitch += pitchDrift * (ch.dlg && !unifiedDialogue ? 1.25 : kind === "moan" ? 0.5 : 1);

      // the paragraph's shape: it lifts off, and it lands
      if (pp.count > 2) {
        if (pp.last) speed *= 0.975;
        else if (pp.first) speed *= 1.012;
      }

      // A short stretch of narration or action is nearly always connective tissue — a speech tag
      // ("she breathed"), a beat, a "not yet" — and a person says those quickly and quietly, on the
      // way to the next real line. Given the weight of a full sentence they land as clipped little
      // asides, which is one of the loudest "machine" tells in a read.
      const tag = !ch.dlg && kind !== "moan" && wordCount(ch.text) <= 4;
      if (tag) { speed *= 1.05; gain *= 0.93; }

      // Lean on a charged phrase: a marked beat always lands; the blunt vocabulary only leans at
      // the emphasis level the user chose. The lean is time, not timbre.
      const markedLean = ch.marked ? Math.max(0.6, Math.min(1.2, level)) : 0;
      const hitsLean = ch.hits ? Math.min(1.3, level) : 0;
      const lean = Math.max(markedLean, hitsLean);
      if (lean > 0) {
        speed *= 1 - LEAN.speed * lean;
        gain *= 1 + LEAN.gain * lean;
        gb += LEAN.gb * lean;
        ga += LEAN.ga * lean;
      }

      // the line's own breath goes once, at its start, and the director's pause with it — not
      // repeated before every clause
      if (ci === 0) {
        if (emo) gb += emo.gap;
        if (note && note.pause) gb += Math.max(0, Math.min(800, note.pause));
      }

      speed = Math.max(SPEED_MIN, Math.min(SPEED_MAX, speed * rate));
      pitch = Math.max(-300, Math.min(200, pitch));

      if (ci === last) {
        // A sentence's beat scales with how much breath it took to say: a long line earns a longer
        // pause, a short one does not get a dramatic silence it has not paid for.
        let g = sent.break === "para" ? 560 : sent.break === "line" ? 320 : 200;
        g += Math.min(150, Math.max(0, wordCount(ch.text) - 6) * 6);
        if (pp.last && pp.count > 1) g += 60;   // the paragraph lands
        if (tag) g = Math.max(120, g - 80);     // a throwaway tag does not earn a silence
        // A person's pauses are never the same length twice. A small deterministic wobble on the
        // beat keeps the read from ticking like a metronome — the pauses are the one part of the
        // delivery a listener hears as rhythm, and an exactly-even rhythm is machine rhythm.
        g = Math.max(90, g + sway(sent.text, "t") * 55);
        const tail = String(sent.text || "").trim().slice(-1);
        if (tail === "…") g += 220;
        else if (tail === "!") g += 50;
        if (ch.dlg && !unifiedDialogue) g += 40;
        ga += g;
      } else {
        ga += 110;   // a run broken for length: the break sits where a comma was
      }

      const voice = ch.dlg && speaker ? voiceFor(speaker) : narratorVoice;
      usedVoices.add(voice);

      segments.push({
        text: ch.text,
        voice,
        speed: Math.round(speed * 1000) / 1000,
        gain: Math.round(gain * 100) / 100,
        pitch: Math.round(pitch),
        gapBefore: Math.round(gb),
        gapAfter: Math.round(ga),
        kind: lean > 0 ? (ch.hits ? "hit" : "beat") : kind,
        gender: isMaleVoice(voice) ? "m" : "f",
        speaker: speaker && ch.dlg ? speaker.name : "",
        sentence: sent.i,
      });
    });
  }

  return { segments, sentences: sentences.length, voices: Array.from(usedVoices) };
}

// Every voice a scene will need — used to warm them before playback starts.
export function performanceVoices(segments) {
  const s = new Set();
  for (const x of segments) s.add(x.voice);
  return Array.from(s);
}
