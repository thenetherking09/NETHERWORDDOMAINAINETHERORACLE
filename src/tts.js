// The storyteller's voice — playback engine.
//
// Responsibilities:
//   • own the synthesis worker (Kokoro-82M, on-device) and its lifecycle: load → warm → render
//   • turn a flat list of performance segments (see perform.js) into gapless audio: a rolling
//     look-ahead render queue feeds an AudioContext whose buffers are scheduled back-to-back by
//     absolute time, so the directed pauses land exactly where they are asked for and nothing
//     ever clicks
//   • memoize synthesised PCM per (voice|speed|text) so seeking, replaying and re-reading are
//     instant, and export a scene to WAV
//   • fall back to the device voices (Web Speech API) when WebGPU is missing or a worker fails
//
// Public surface: warm(), speak(), pause(), resume(), toggle(), stop(), seek(), seekSentence(),
// step(), setVolume(), preRender(), exportWav(), subscribe(), state.

import { WORKER_SRC } from "./tts/workerSrc.js";

const TARGET_AHEAD = 9;      // seconds of audio kept scheduled ahead of the playhead
const PREBUFFER = 7;         // seconds kept rendered while paused (so resume is instant)
const MIN_START = 1.1;       // don't begin playback until this much audio is ready
const LEAD = 0.14;           // slack before the first buffer starts
const BATCH = 3;             // segments per worker job
const MEMO_LIMIT = 45 * 60;  // seconds of PCM kept in memory before the oldest is dropped
const TICK = 150;
const SR = 24000;

const state = {
  phase: "idle",       // idle | loading | ready | error
  device: null, dtype: null, pct: 0, file: "", filesSeen: 0, err: null, ms: 0,
  engine: "auto",      // user preference: auto | neural | system
  quality: "precise",  // user preference: precise (fp32) | fast (fp16 — audible fizz on WebGPU)
  using: "neural",     // what will actually speak: neural | system
  warmed: false, rtf: null, note: "",
  voices: null,
  playing: false, paused: false, buffering: false,
  k: 0, total: 0, sentence: 0, text: "", speaker: "", kind: "",
  elapsed: 0, duration: 0,
  preRendering: 0, warn: "",
};

let worker = null;
let workerUrl = null;
// The dtype the live worker was started with. The model is precision-bound, so changing this
// means tearing the worker down and loading a different set of weights (see `warm`).
let liveDtype = "fp32";
function dtypeFor(quality) { return quality === "fast" ? "fp16" : "fp32"; }
let ctx = null;
let master = null;
let roomNode = null;
let volume = 1;
let jobN = 0;
const memo = new Map();      // key → Float32Array (mono, 24 kHz)
const memoAge = [];
let memoSeconds = 0;
const warmVoices = new Set();

// Rendered audio is precision-specific, so it can never be carried across a change of dtype.
function clearMemo() { memo.clear(); memoAge.length = 0; memoSeconds = 0; }

const player = {
  segments: [],
  requested: 0,   // next segment index to hand to the worker
  ci: 0,          // next segment index to commit (schedule)
  jobId: null,    // in-flight player job, or null
  timeline: [],   // {k, start, end, node}
  nextStart: 0,
  playing: false,
  paused: false,
  started: false,
  buffering: false,
  resumeOffset: 0,
  estPrefix: [0],
  warn: "",
};

let timer = null;
let listeners = new Set();
let sys = null;
let speechVoices = [];

/* ------------------------------------------------------------------ utils */

function key(s) { return s.voice + "|" + Number(s.speed || 1).toFixed(3) + "|" + s.text; }

/* ----------------------------------------------------------- loudness (important)
   Kokoro's raw output arrives HOT and uneven: a one-word line ("Let them hear you.") peaks around
   1.7× full scale while a long sentence sits near 1.1×, so a straight per-segment gain multiplies
   the input's own overshoot into hard clipping at the audio device — audible as harsh noise and an
   unnatural sharpness on every loud/high line, worst on the shortest, most emphatic ones.

   So every rendered clip is matched to one speech loudness (RMS), then run through a soft-knee
   limiter so its peaks asymptote below the device ceiling. The performance layer's per-segment
   `gain` is applied on top of this, which is what keeps the emphasis audible without distortion. */
const TARGET_RMS = 0.10;    // ≈ -20 dBFS — a normal spoken-word level
const MAX_BOOST = 3;        // never amplify a near-silent clip into hiss
const MATCH_CURVE = 0.6;    // partial matching (see below)
const LIMIT_T = 0.5;        // soft limiter: bit-exact below this
const LIMIT_L = 0.78;       // …and asymptotically capped here (gain ≤ 1.3 keeps the sum < 1.0)

// Kokoro pads every clip with its own leading and trailing silence, and the amount varies from
// clip to clip (a long sentence tails off; a one-word line sits in a longer pocket of quiet). Left
// in, that silence is added on top of the pauses the performance asks for, so the gaps the writer
// actually hears are the directed gap PLUS an unknown, inconsistent amount of dead air — which is
// what makes a read feel both slow and uneven at once, and why identical pauses never sound
// identical. Trimming it to a short pad puts the pacing entirely in the performance's hands.
const SILENCE = 0.004;      // ≈ -48 dBFS
const TRIM_PAD = Math.round(0.02 * SR);   // 20 ms kept at each end, so onsets/decays are not cut

function trimSilence(pcm) {
  const n = pcm.length;
  if (!n) return pcm;
  let a = 0, b = n - 1;
  while (a < n && (pcm[a] < SILENCE && pcm[a] > -SILENCE)) a++;
  if (a >= n) return new Float32Array(Math.round(0.05 * SR));   // an all-silent clip: a short beat
  while (b > a && (pcm[b] < SILENCE && pcm[b] > -SILENCE)) b--;
  const s = Math.max(0, a - TRIM_PAD);
  const e = Math.min(n, b + 1 + TRIM_PAD);
  if (s === 0 && e === n) return pcm;
  return pcm.slice(s, e);
}

// scale + soft-limit; identity-fast when nothing needs doing
function shaped(pcm, scale) {
  const n = pcm.length;
  const head = LIMIT_L - LIMIT_T;
  let hot = false;
  for (let i = 0; i < n; i++) { const a = pcm[i] * scale; if (a > LIMIT_T || a < -LIMIT_T) { hot = true; break; } }
  if (!hot) {
    if (Math.abs(scale - 1) < 1e-3) return pcm;
    const flat = new Float32Array(n);
    for (let i = 0; i < n; i++) flat[i] = pcm[i] * scale;
    return flat;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = pcm[i] * scale;
    const a = v < 0 ? -v : v;
    out[i] = a <= LIMIT_T ? v : (v < 0 ? -1 : 1) * (LIMIT_T + head * Math.tanh((a - LIMIT_T) / head));
  }
  return out;
}

// Match a freshly rendered clip toward the common loudness — but only part of the way. Matching
// every clip to one exact RMS removes the dynamics of the delivery, and a read with no dynamics
// is one of the most recognisable things about synthetic speech: a whisper and a shout arrive at
// the same level. Raising the ratio to a power (0.6 ≈ a gentle 2.5:1 compressor) keeps the
// performance's own loud/soft shape while still pulling the wildest clip back into range, and the
// limiter catches whatever is left. Silence and blips are left alone.
function levelPcm(pcm) {
  const n = pcm.length;
  if (!n) return pcm;
  let sum = 0, peak = 0;
  for (let i = 0; i < n; i++) { const v = pcm[i]; sum += v * v; const a = v < 0 ? -v : v; if (a > peak) peak = a; }
  const rms = Math.sqrt(sum / n);
  if (!(rms > 1e-4) || !(peak > 1e-4)) return pcm;
  const s = Math.min(MAX_BOOST, Math.pow(TARGET_RMS / rms, MATCH_CURVE));
  if (Math.abs(s - 1) < 0.01 && peak <= LIMIT_T) return pcm;
  return shaped(pcm, s);
}

function memoize(k, pcm) {
  if (!k || memo.has(k)) return;
  const buf = pcm && pcm.length ? levelPcm(trimSilence(pcm)) : new Float32Array(240);
  memo.set(k, buf);
  memoAge.push(k);
  memoSeconds += buf.length / SR;
  while (memoSeconds > MEMO_LIMIT && memoAge.length > 1) {
    const old = memoAge.shift();
    const p = memo.get(old);
    if (p) { memoSeconds -= p.length / SR; memo.delete(old); }
  }
}

// Measured against the model itself: Kokoro speaks at roughly 3.55 words/second at speed 1, and a
// drawn-out moan is its own, much slower utterance — so the timeline (the progress bar, seeking and
// the buffer-ahead maths) reflects what will actually be heard rather than a guess.
function estDuration(s) {
  const words = String(s.text || "").trim().split(/\s+/).filter(Boolean).length || 1;
  const wps = s.kind === "moan" ? 1.7 : 3.55;
  return words / wps / Number(s.speed || 1) + ((s.gapBefore || 0) + (s.gapAfter || 0)) / 1000;
}

/* ----------------------------------------------------------------- room tone
   A voice recorded in a real room is never dry, and the total dryness of synthesised speech is a
   large part of why it sounds synthesised — every line hangs in a vacuum, and the beats between
   lines are digital silence, which no real recording has. A short, dark, quiet room tail fixes
   both: the voice comes from somewhere, and the pauses fill with room tone.

   It is deliberately small — a close, dead room, the kind an audiobook is read in — not an effect.
   The reverb is defined once, in `applyRoom` below, and used two ways so that what is played and
   what is exported are the same signal: playback convolves with the impulse response of this same
   function, the export runs it directly. */
const ROOM_COMBS = [25.31, 26.94, 28.96, 30.75, 32.24, 33.81, 35.31, 36.67];  // ms — parallel comb delays
const ROOM_ALLPASS = [[12.61, 0.5], [10.0, 0.5], [7.73, 0.5], [5.10, 0.5]];     // ms, coefficient — diffusion
const ROOM_DAMP = 0.32;                          // one-pole lowpass in the comb feedback (dark tail)
const ROOM_WET_MAX = 0.6;                        // wet level at room = 1
const ROOM_IR_SEC = 0.5;

let room = 0.35;   // 0 (dry) … 1 (roomy)

// room 0..1 → wet + feedback. A roomier setting is both louder and slightly longer.
function roomParams(v) {
  const r = Math.max(0, Math.min(1, Number(v) || 0));
  return { wet: r * ROOM_WET_MAX, fb: 0.32 + r * 0.14 };
}

function applyRoom(x, v, sr) {
  const { wet, fb } = roomParams(v);
  const n = x.length;
  if (!(wet > 1e-4) || n < 8) return x;
  const dly = ROOM_COMBS.map((ms) => Math.max(1, Math.round(ms * sr / 1000)));
  const acc = new Float32Array(n);
  for (const d of dly) {
    const buf = new Float32Array(d + 1);
    let idx = 0, lp = 0;
    for (let i = 0; i < n; i++) {
      const y = buf[idx];
      acc[i] += y;
      lp = y * (1 - ROOM_DAMP) + lp * ROOM_DAMP;
      buf[idx] = x[i] + lp * fb;
      idx = (idx + 1) % (d + 1);
    }
  }
  const inv = 1 / dly.length;
  let sig = acc;
  for (let i = 0; i < n; i++) sig[i] *= inv;
  for (const [ms, g] of ROOM_ALLPASS) {
    const d = Math.max(1, Math.round(ms * sr / 1000));
    const buf = new Float32Array(d);
    const o = new Float32Array(n);
    let idx = 0;
    for (let i = 0; i < n; i++) {
      const b = buf[idx];
      const v2 = sig[i] + g * b;
      o[i] = b - g * v2;
      buf[idx] = v2;
      idx = (idx + 1) % d;
    }
    sig = o;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = x[i] + sig[i] * wet;
  return out;
}

// The impulse response of the room at the context's own sample rate, so the live playback and the
// exported WAV are the same sound. The dry path is part of the IR (a unit impulse at sample 0), so
// the convolver replaces the signal rather than adding to it, and room = 0 makes it a bare delay.
const irCache = new Map();
function roomIr(sr, v) {
  const r = Math.max(0, Math.min(1, Number(v) || 0));
  const k = sr + "|" + r.toFixed(3);
  const hit = irCache.get(k);
  if (hit) return hit;
  const n = Math.max(64, Math.round(sr * ROOM_IR_SEC));
  const imp = new Float32Array(n);
  imp[0] = 1;
  const buf = ctx.createBuffer(1, n, sr);
  buf.copyToChannel(applyRoom(imp, r, sr), 0);
  irCache.set(k, buf);
  return buf;
}

export function setRoom(v) {
  room = Math.max(0, Math.min(1, Number(v) || 0));
  applyRoomGraph();
}

function applyRoomGraph() {
  if (!ctx || !roomNode) return;
  try { roomNode.buffer = roomIr(ctx.sampleRate, room); } catch (e) { console.warn("room tone unavailable:", e); }
}

// A detune is a resample: to play a clip back at 2^(cents/1200) of its rate, its samples must be
// read that much slower. Playback gets this free from the AudioBufferSourceNode; the export has to
// do it by hand, or the saved audiobook would lose the low register the moans are delivered in.
function resample(src, rate) {
  if (!(rate > 0) || Math.abs(rate - 1) < 1e-6) return src;
  const n = src.length;
  const out = new Float32Array(Math.max(1, Math.round(n / rate)));
  for (let j = 0; j < out.length; j++) {
    const t = j * rate;
    const i0 = Math.floor(t);
    const f = t - i0;
    const a = i0 > 0 ? src[i0 - 1] : 0, b = i0 < n ? src[i0] : 0;
    const c = i0 + 1 < n ? src[i0 + 1] : 0, d = i0 + 2 < n ? src[i0 + 2] : 0;
    out[j] = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - 3 * c + d - a) * f * f * f);
  }
  return out;
}

function rateOf(s) { return Math.pow(2, (s.pitch || 0) / 1200); }

function emit(force) {
  const sig = [state.phase, state.pct, state.device, state.playing, state.paused, state.buffering,
    state.k, state.total, state.using, state.engine, state.note, state.preRendering,
    Math.round(state.elapsed), state.text].join("|");
  if (!force && sig === emit._sig) return;
  emit._sig = sig;
  for (const fn of listeners) { try { fn(state); } catch (e) { console.error(e); } }
}

export function subscribe(fn) { listeners.add(fn); fn(state); return () => listeners.delete(fn); }
export function getState() { return state; }

/* ------------------------------------------------------- worker lifecycle */

let cancelPreRender = null;

function voiceEngineFailed(message) {
  const active = player.playing || player.paused;
  const paused = player.paused;
  const segments = player.segments;
  const at = state.k;
  cancelPreRender?.(new Error(message));
  stop();
  worker?.terminate();
  worker = null;
  if (workerUrl) { URL.revokeObjectURL(workerUrl); workerUrl = null; }
  state.phase = "error"; state.err = message; state.note = message;
  state.using = "system";
  loadSpeechVoices();
  if (active && !paused && segments.length) {
    try { sysPlay(segments, at); } catch (e) { state.note = e.message; }
  }
  emit(true);
}

function ensureWorker() {
  if (worker) return worker;
  try {
    const blob = new Blob([WORKER_SRC], { type: "text/javascript" });
    workerUrl = URL.createObjectURL(blob);
    worker = new Worker(workerUrl, { type: "module" });
  } catch (e) {
    voiceEngineFailed("Could not start the neural voice engine.");
    return null;
  }
  worker.onmessage = onWorkerMessage;
  worker.onerror = (e) => {
    voiceEngineFailed("Voice engine error: " + (e.message || "unknown"));
  };
  return worker;
}

function onWorkerMessage(e) {
  const m = e.data || {};
  if (m.t === "state") {
    state.phase = m.phase;
    if (m.device) state.device = m.device;
    if (m.dtype) state.dtype = m.dtype;
    if (typeof m.ms === "number") state.ms = m.ms;
    if (m.voices) state.voices = m.voices;
    if (m.err) state.err = m.err;
    if (m.phase === "ready") {
      state.pct = 100;
      state.using = state.engine === "system" ? "system" : "neural";
      // A backend that became ready supersedes an earlier attempt's failure note
      // (e.g. WebGPU unavailable, then WASM loaded fine) — don't leave the stale
      // warning showing in the player over a working engine.
      if (/unavailable/.test(state.note || "")) state.note = "";
      applyWarmVoices();
    } else if (m.phase === "error") {
      voiceEngineFailed(m.err || "The neural voice model could not load.");
      return;
    }
    emit(true);
  } else if (m.t === "progress") {
    state.pct = m.pct || 0;
    state.file = m.file || "";
    state.filesSeen = m.files || 0;
    emit(true);
  } else if (m.t === "warn") {
    state.note = m.msg || "";
    emit(true);
  } else if (m.t === "warmed") {
    state.warmed = true;
    // A successful synthesis supersedes an earlier warm-up failure note — without this the
    // stale "warm-up synthesis failed" stayed on screen forever, even while lines played.
    if (/warm-up synthesis failed|unavailable/.test(state.note || "")) state.note = "";
    emit(true);
  } else if (m.t === "warmdone") {
    // Deliberately NOT state.warmed: warmdone also fires after a FAILED warm-up synthesis
    // (the cache pass still runs), and only a real synthesis may claim "warmed".
    emit(true);
  } else if (m.t === "seg") {
    // the worker echoes the payload it rendered, so the memo key can never be mis-attributed
    memoize(m.voice + "|" + Number(m.speed || 1).toFixed(3) + "|" + m.text, m.pcm);
    tick();
  } else if (m.t === "segfail") {
    if (m.jobId === player.jobId) memoize(m.voice + "|" + Number(m.speed || 1).toFixed(3) + "|" + m.text, new Float32Array(240));
    if (!player.warn) player.warn = "a line could not be voiced";
    tick();
  } else if (m.t === "jobend") {
    if (m.jobId === player.jobId) player.jobId = null;
    if (typeof m.rtf === "number" && m.rtf > 0) state.rtf = m.rtf;
    emit();
    tick();
  } else if (m.t === "fatal") {
    voiceEngineFailed(m.msg || "The voice engine stopped unexpectedly.");
  }
}

function applyWarmVoices() {
  if (!worker) return;
  const list = Array.from(warmVoices);
  warmVoices.clear();
  worker.postMessage({ t: "warm", voices: list });
}

// Start (or extend) the warm-up. `voices` = every voice id the performance will actually use,
// so their ~700 KB voice packs are fetched while the user is still typing.
// `quality` picks the precision: "precise" = fp32 (clean, the default), "fast" = fp16 (quicker,
// but the WebGPU fp16 path renders with a broadband fizz — see workerSrc's `attemptsFor`).
// A change of precision means different weights, so the worker is torn down and reloaded.
export function warm({ engine, voices, quality, room: roomV } = {}) {
  if (engine && engine !== state.engine) {
    cancelPreRender?.(new Error("Voice engine changed."));
    resetPlayer();
    state.engine = engine;
    state.using = engine === "system" ? "system" : "neural";
    state.note = "";
  }
  if (voices) for (const v of voices) if (v) warmVoices.add(v);
  if (quality && quality !== state.quality) {
    state.quality = quality;
    if (state.engine !== "system") state.using = "neural";
  }
  if (roomV != null && Number(roomV) !== room) { room = Math.max(0, Math.min(1, Number(roomV) || 0)); applyRoomGraph(); }
  ensureAudioCtx();
  if (state.engine === "system" || state.using === "system") { loadSpeechVoices(); return; }

  const want = dtypeFor(state.quality);
  if (want !== liveDtype) {
    liveDtype = want;
    if (worker) {
      // the memo and the timeline hold audio from the old precision — drop both
      cancelPreRender?.(new Error("Voice precision changed."));
      resetPlayer();
      try { worker.terminate(); } catch (e) {}
      worker = null;
      if (workerUrl) { try { URL.revokeObjectURL(workerUrl); } catch (e) {} workerUrl = null; }
      clearMemo();
    }
    state.phase = "idle";
    state.device = null; state.dtype = null; state.warmed = false; state.pct = 0; state.rtf = null;
    emit(true);
  }

  if (!ensureWorker()) return;
  if (state.phase === "idle" || state.phase === "error") {
    state.phase = "loading";
    state.err = null;
    state.pct = 0;
    emit(true);
    worker.postMessage({ t: "init", dtype: want });
  } else if (state.phase === "ready") {
    applyWarmVoices();
  }
}

function ensureAudioCtx() {
  if (ctx) return ctx;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = volume;
    // Safety net: the performance layer's emphasis gains sit on top of the per-clip loudness match,
    // so a peak can still nudge past full scale. A brickwall-ish compressor tames that musically
    // instead of letting the output device hard-clip it (which is pure buzzy noise).
    try {
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -1;
      lim.knee.value = 0;
      lim.ratio.value = 20;
      lim.attack.value = 0.002;
      lim.release.value = 0.12;
      try {
        // the room sits between the mix and the limiter, so the reverb is part of the recording
        roomNode = ctx.createConvolver();
        roomNode.normalize = false;   // the IR already carries the dry path at unity
        master.connect(roomNode);
        roomNode.connect(lim);
      } catch (e2) {
        roomNode = null;
        master.connect(lim);
      }
      lim.connect(ctx.destination);
    } catch (e) {
      roomNode = null;
      master.connect(ctx.destination);
    }
    applyRoomGraph();
  } catch (e) {
    console.warn("no AudioContext", e);
  }
  return ctx;
}

/* ------------------------------------------------------------- system TTS */

function loadSpeechVoices() {
  if (typeof speechSynthesis === "undefined") return;
  const grab = () => { speechVoices = (speechSynthesis.getVoices() || []).filter(v => v.localService === true); emit(true); };
  grab();
  speechSynthesis.onvoiceschanged = grab;
}

function pickSystemVoice(gender) {
  const en = speechVoices.filter((v) => /^en/i.test(v.lang));
  const all = en.length ? en : speechVoices;
  if (!all.length) return null;
  const female = /female|zira|samantha|karen|moira|tessa|victoria|susan|fiona|serena|allison|ava|joanna|salli|kendra|kimberly|aria|jenny|michelle|emma|amelie|google uk english female/i;
  const male = /\bmale\b|david|mark|daniel|alex|fred|tom|oliver|arthur|guy|ryan|matthew|brian|russell|george|james|reuben/i;
  const want = gender === "m" ? male : female;
  const other = gender === "m" ? female : male;
  // A named voice of the right gender first; failing that, any voice that is not explicitly the
  // other gender. Falling straight to all[0] is how a device whose English list starts with a man
  // ends up reading the heroine.
  return all.find((v) => want.test(v.name)) || all.find((v) => !other.test(v.name)) || all[0];
}

function sysStop() {
  if (sys) sys.dead = true;
  sys = null;
  try { speechSynthesis.cancel(); } catch (e) {}
}

function sysPlay(segments, from) {
  sysStop();
  loadSpeechVoices();
  if (!speechVoices.length) throw new Error("No local device voice is available. Try the neural engine or install a local voice.");
  const s = { i: from, dead: false };
  sys = s;
  state.total = segments.length;
  state.playing = true;
  state.paused = false;
  state.buffering = false;
  const segAt = (i) => segments[i] || {};
  const step = () => {
    if (s.dead) return;
    if (state.paused) { s.waiting = true; return; }
    if (s.i >= segments.length) { sys = null; state.playing = false; state.elapsed = state.duration; emit(true); return; }
    const seg = segAt(s.i);
    const u = new SpeechSynthesisUtterance(String(seg.text || "").replace(/\s+/g, " ").trim());
    const v = pickSystemVoice(seg.gender);
    if (v) u.voice = v;
    u.rate = Math.max(0.4, Math.min(2, Number(seg.speed || 1)));
    u.pitch = seg.pitch ? Math.max(0, 1 + seg.pitch / 1200) : 1;
    u.volume = Math.max(0, Math.min(1, seg.gain == null ? 1 : seg.gain)) * volume;
    u.onstart = () => {
      if (s.dead) return;
      state.k = s.i;
      state.sentence = seg.sentence || 0;
      state.text = seg.text || "";
      state.speaker = seg.speaker || "";
      state.kind = seg.kind || "";
      state.elapsed = player.estPrefix[s.i] || 0;
      emit(true);
    };
    u.onend = () => { if (!s.dead) { s.i++; setTimeout(step, Math.max(0, seg.gapAfter || 0)); } };
    const failed = () => {
      if (s.dead) return;
      state.note = "The local voice could not speak this text.";
      stop();
    };
    u.onerror = failed;
    try { speechSynthesis.speak(u); } catch (e) { failed(); }
  };
  s.step = step;
  emit(true);
  step();
}

/* --------------------------------------------------------------- playback */

function stopNodes() {
  for (const e of player.timeline) { try { e.node.onended = null; e.node.stop(); e.node.disconnect(); } catch (err) {} }
  player.timeline = [];
}

// Clips are synthesised independently, so where one ends and the next begins the pitch, tempo and
// level can all step. Butting them with no overlap makes those steps audible as a lurch, so every
// clip is faded in/out and each joins the next with a short crossfade. Now that clips butt together
// (their own silence is trimmed), the join is speech-to-speech, so the fade is a touch longer.
const FADE = 0.02;

function schedule(s, pcm, offset) {
  if (!ctx) return;
  if (!pcm.length) pcm = new Float32Array(240);
  const rate = rateOf(s);
  const buf = ctx.createBuffer(1, pcm.length, SR);
  buf.copyToChannel(pcm, 0);
  const node = ctx.createBufferSource();
  node.buffer = buf;
  // A detune with pitch-preservation off is a resample: it moves the formants too, which is a lie
  // about who is speaking. It is only set when the performance actually asked for it (moans, and a
  // whisper of it on narration) — an unbent clip is played back bit-exact.
  if (s.pitch) {
    if (typeof node.detune !== "undefined") node.detune.value = s.pitch;
    if (typeof node.preservesPitch !== "undefined") node.preservesPitch = false;
  }
  const gainVal = s.gain == null ? 1 : s.gain;
  const g = ctx.createGain();
  node.connect(g);
  g.connect(master);
  const now = ctx.currentTime;
  let when = player.nextStart;
  if (!when || when < now + LEAD) when = now + LEAD;
  if (!offset) when += (s.gapBefore || 0) / 1000;
  const played = Math.max(0, buf.duration - (offset || 0));
  const dur = played / rate;
  const fade = dur > FADE * 3 ? FADE : 0;
  if (fade && !offset) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gainVal, when + fade); }
  else g.gain.setValueAtTime(gainVal, when);
  if (fade) { g.gain.setValueAtTime(gainVal, when + dur - fade); g.gain.linearRampToValueAtTime(0, when + dur); }
  try {
    if (offset) node.start(when, Math.min(offset, buf.duration - 0.001));
    else node.start(when);
  } catch (e) { return; }
  player.timeline.push({ k: s.k, start: when, end: when + dur, node, est: estDuration(s) });
  player.nextStart = when + dur - fade + (s.gapAfter || 0) / 1000;
}

function bufferedFrom(from) {
  let t = 0;
  for (let i = from; i < player.segments.length; i++) {
    const s = player.segments[i];
    const pcm = memo.get(key(s));
    if (!pcm) break;
    t += pcm.length / SR / rateOf(s) + ((s.gapBefore || 0) + (s.gapAfter || 0)) / 1000;
  }
  return t;
}

function scheduledAhead() {
  if (!ctx || !player.timeline.length) return 0;
  return Math.max(0, player.timeline[player.timeline.length - 1].end - ctx.currentTime);
}

function commit() {
  if (!ctx || !player.playing) return;
  const segs = player.segments;
  if (!player.started) {
    const have = bufferedFrom(player.ci);
    if (player.ci < segs.length && have < MIN_START) { player.buffering = true; return; }
    player.started = true;
    player.buffering = false;
    player.nextStart = 0;
  }
  while (player.ci < segs.length) {
    const s = segs[player.ci];
    const pcm = memo.get(key(s));
    if (!pcm) break;
    schedule(s, pcm, player.resumeOffset | 0);
    player.resumeOffset = 0;
    player.ci++;
  }
  if (player.ci >= segs.length && player.timeline.length) {
    const last = player.timeline[player.timeline.length - 1];
    if (ctx.currentTime > last.end + 0.3) {
      state.playing = false;
      state.paused = false;
      stopTicker();
      emit(true);
    }
  }
}

function requestBatch() {
  const segs = player.segments;
  if (player.jobId !== null || !worker) return;
  if (state.phase !== "ready") return;
  if (player.requested >= segs.length) return;
  const batch = [];
  let i = player.requested;
  while (i < segs.length && batch.length < BATCH) {
    const s = segs[i];
    if (!memo.has(key(s))) batch.push({ k: s.k, text: s.text, voice: s.voice, speed: Number(s.speed || 1) });
    i++;
  }
  player.requested = i;
  if (!batch.length) return;
  const jobId = ++jobN;
  player.jobId = jobId;
  worker.postMessage({ t: "render", jobId, segs: batch });
}

function tick() {
  if (state.engine === "system" || state.using === "system") return;
  if (player.playing) {
    if (scheduledAhead() < TARGET_AHEAD) requestBatch();
    commit();
  } else if (player.paused) {
    if (bufferedFrom(player.ci) < PREBUFFER && player.requested < player.segments.length) requestBatch();
  }
  state.buffering = player.buffering;
  state.warn = player.warn;
  updateFromClock();
  emit();
}

function startTicker() { if (!timer) timer = setInterval(tick, TICK); }
function stopTicker() { if (timer) { clearInterval(timer); timer = null; } }

function updateFromClock() {
  if (!ctx || !player.timeline.length) return;
  const t = ctx.currentTime;
  let cur = null;
  for (const e of player.timeline) { if (t >= e.start) cur = e; else break; }
  while (player.timeline.length > 1 && t > player.timeline[0].end + 0.6) player.timeline.shift();
  if (cur) {
    // The clock walks the estimate smoothly instead of jumping a whole segment at a time, so the
    // progress read-out moves the way the voice does and actually reaches the end of the scene.
    const within = Math.max(0, Math.min(cur.est || 0, t - cur.start));
    state.elapsed = (player.estPrefix[cur.k] || 0) + within;
    if (cur.k !== state.k) {
      const s = player.segments[cur.k] || {};
      state.k = cur.k;
      state.sentence = s.sentence || 0;
      state.text = s.text || "";
      state.speaker = s.speaker || "";
      state.kind = s.kind || "";
    }
  }
}

export function indexOfSentence(n) {
  for (let i = 0; i < player.segments.length; i++) if ((player.segments[i].sentence || 0) >= n) return i;
  return Math.max(0, player.segments.length - 1);
}

function begin(segments, { at = 0, atSentence = null } = {}) {
  const list = segments.map((s, i) => Object.assign({}, s, { k: i, speed: Number(s.speed || 1) }));
  player.warn = "";
  player.segments = list;
  player.estPrefix = [0];
  for (let i = 0; i < list.length; i++) player.estPrefix.push(player.estPrefix[i] + estDuration(list[i]));
  let start = atSentence != null ? indexOfSentence(atSentence) : at;
  start = Math.max(0, Math.min(list.length - 1, start));
  state.total = list.length;
  state.duration = player.estPrefix[list.length] || 0;
  player.ci = start;
  player.requested = start;
  player.started = false;
  player.resumeOffset = 0;
  player.nextStart = 0;
  player.buffering = bufferedFrom(start) < MIN_START;
  player.playing = true;
  player.paused = false;
  state.playing = true;
  state.paused = false;
  state.buffering = player.buffering;
  const s0 = list[start] || {};
  state.k = start;
  state.sentence = s0.sentence || 0;
  state.text = s0.text || "";
  state.speaker = s0.speaker || "";
  state.kind = s0.kind || "";
  state.elapsed = player.estPrefix[start] || 0;
  return start;
}

export function speak(segments, opts = {}) {
  if (!segments || !segments.length) return;
  if (state.engine !== "system" && state.using !== "system" && !ensureWorker()) state.using = "system";
  const useSystem = state.engine === "system" || state.using === "system";
  if (useSystem) {
    const list = segments.map((s, i) => Object.assign({}, s, { k: i, speed: Number(s.speed || 1) }));
    player.segments = list;
    player.estPrefix = [0];
    for (let i = 0; i < list.length; i++) player.estPrefix.push(player.estPrefix[i] + estDuration(list[i]));
    state.duration = player.estPrefix[list.length] || 0;
    const at = opts.atSentence != null ? indexOfSentence(opts.atSentence) : (opts.at || 0);
    sysPlay(list, Math.max(0, Math.min(list.length - 1, at)));
    return;
  }
  if (!ctx) ensureAudioCtx();
  if (!ctx) throw new Error("Web Audio is unavailable.");
  if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  if (state.phase === "idle") warm({});
  stopNodes();
  if (player.jobId !== null && worker) { worker.postMessage({ t: "cancel", jobId: player.jobId }); player.jobId = null; }
  begin(segments, opts);
  startTicker();
  tick();
  emit(true);
}

export function pause() {
  if (state.engine === "system" || state.using === "system") {
    if (sys) { try { speechSynthesis.pause(); } catch (e) {} state.playing = false; state.paused = true; emit(true); }
    return;
  }
  if (!player.playing) return;
  if (ctx) {
    const t = ctx.currentTime;
    let cur = null;
    for (const e of player.timeline) { if (t >= e.start) cur = e; else break; }
    if (cur) {
      const s = player.segments[cur.k];
      player.resumeOffset = Math.max(0, (t - cur.start) * rateOf(s));
      player.ci = cur.k;
      state.k = cur.k;
    }
  }
  stopNodes();
  player.playing = false;
  player.paused = true;
  player.started = false;
  state.playing = false;
  state.paused = true;
  emit(true);
}

export function resume() {
  if (state.engine === "system" || state.using === "system") {
    if (sys) {
      try { speechSynthesis.resume(); } catch (e) {}
      state.playing = true; state.paused = false;
      if (sys.waiting) { sys.waiting = false; sys.step(); }
      emit(true);
    }
    return;
  }
  if (!player.paused) return;
  if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  player.paused = false;
  player.playing = true;
  player.started = false;
  player.buffering = bufferedFrom(player.ci) < MIN_START;
  state.paused = false;
  state.playing = true;
  startTicker();
  tick();
  emit(true);
}

export function toggle() {
  if (state.playing) pause();
  else if (state.paused) resume();
}

export function stop() {
  sysStop();
  stopNodes();
  if (player.jobId !== null && worker) worker.postMessage({ t: "cancel", jobId: player.jobId });
  player.jobId = null;
  player.playing = false;
  player.paused = false;
  player.ci = 0;
  player.started = false;
  player.resumeOffset = 0;
  state.playing = false;
  state.paused = false;
  state.buffering = false;
  state.k = 0;
  state.sentence = 0;
  state.elapsed = 0;
  state.text = "";
  state.speaker = "";
  state.kind = "";
  player.warn = "";
  stopTicker();
  emit(true);
}

export function seek(k) {
  if (state.engine === "system" || state.using === "system") {
    if (player.segments.length) sysPlay(player.segments, Math.max(0, Math.min(player.segments.length - 1, k)));
    return;
  }
  if (!player.segments.length) return;
  k = Math.max(0, Math.min(player.segments.length - 1, k));
  stopNodes();
  player.ci = k;
  player.started = false;
  player.resumeOffset = 0;
  player.nextStart = 0;
  player.buffering = player.playing && bufferedFrom(k) < MIN_START;
  const s = player.segments[k] || {};
  state.k = k;
  state.sentence = s.sentence || 0;
  state.text = s.text || "";
  state.speaker = s.speaker || "";
  state.elapsed = player.estPrefix[k] || 0;
  if (player.playing) { startTicker(); tick(); }
  emit(true);
}

export function seekSentence(n) { seek(indexOfSentence(n)); }

// Scrub along the estimated timeline (the player's progress bar) — maps a time in seconds to the
// segment playing then, and seeks to it.
export function seekTime(sec) {
  const p = player.estPrefix;
  if (!p || p.length < 2) return;
  const t = Math.max(0, Math.min(p[p.length - 1] - 0.01, Number(sec) || 0));
  let k = 0;
  for (let i = 0; i < player.segments.length; i++) { if (p[i] <= t) k = i; else break; }
  seek(k);
}

export function step(delta) {
  if (!player.segments.length) return;
  const s = player.segments[Math.min(player.segments.length - 1, state.k)] || {};
  seekSentence((s.sentence || 0) + delta);
}

export function setVolume(v) {
  volume = Math.max(0, Math.min(1, v));
  if (master) master.gain.value = volume;
}

export function hasSegments() { return player.segments.length > 0; }

/* --------------------------------------------------------------- pre-render */

export function preRender(segments, onProgress) {
  if (state.engine === "system" || state.using === "system") return Promise.resolve(0);
  if (cancelPreRender) return Promise.reject(new Error("An audio render is already running."));
  if (state.phase === "idle") warm();
  const w = worker;
  if (!w) return Promise.reject(new Error("The neural voice engine is unavailable."));
  const list = segments.map((s, k) => ({ ...s, k, speed: Number(s.speed || 1) }));
  const todo = list.filter(s => !memo.has(key(s)));
  if (!todo.length) return Promise.resolve(1);
  return new Promise((resolve, reject) => {
    let done = list.length - todo.length, i = 0, jobId, timer;
    const finish = (error) => {
      clearTimeout(timer);
      w.removeEventListener("message", onMsg);
      if (error && jobId != null && worker === w) w.postMessage({ t: "cancel", jobId });
      cancelPreRender = null;
      state.preRendering = 0; emit(true);
      if (error) reject(error); else resolve(done / list.length);
    };
    const watch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => finish(new Error("The voice engine stopped responding.")), 120000);
    };
    const next = () => {
      if (i >= todo.length) return finish();
      const batch = todo.slice(i, i + BATCH);
      i += batch.length;
      jobId = ++jobN;
      watch();
      w.postMessage({ t: "render", jobId, segs: batch.map(({ k, text, voice, speed }) => ({ k, text, voice, speed })) });
    };
    function onMsg(e) {
      const m = e.data || {};
      if (m.jobId !== jobId) return;
      if (m.t === "seg" || m.t === "segfail") {
        watch();
        if (m.t === "segfail") return finish(new Error("The neural voice could not render every line."));
        state.preRendering = ++done / list.length;
        if (onProgress) onProgress(state.preRendering);
        emit(true);
      } else if (m.t === "jobend") {
        if (m.err || m.cancelled) return finish(new Error(m.err || "Audio rendering was cancelled."));
        next();
      }
    }
    cancelPreRender = finish;
    w.addEventListener("message", onMsg);
    next();
  });
}

export function cachedFraction(segments) {
  if (!segments.length) return 0;
  let have = 0;
  for (const s of segments) if (memo.has(key(s))) have++;
  return have / segments.length;
}

/* ------------------------------------------------------------------ export */

function wavBlob(chunks, sampleRate) {
  let n = 0;
  for (const c of chunks) n += c.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(buf);
  const str = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
  str(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); str(8, "WAVE");
  str(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  str(36, "data"); dv.setUint32(40, n * 2, true);
  let off = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++) {
      let v = c[i];
      v = v < -1 ? -1 : v > 1 ? 1 : v;
      dv.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([buf], { type: "audio/wav" });
}

// Join rendered clips with a short crossfade. Clips are synthesised one at a time, so where one
// ends and the next begins the tempo and level can step; butting them makes those steps audible.
// A gap (a zero-filled part) crossfades harmlessly — it just fades the next clip in.
function crossfadeParts(parts, fade) {
  const n = parts.length;
  const f = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const fi = i === 0 ? 0 : Math.min(fade, parts[i].length, parts[i - 1].length);
    f.push(fi);
    total += parts[i].length - fi;
  }
  const out = new Float32Array(Math.max(1, total));
  let at = 0;
  for (let i = 0; i < n; i++) {
    const p = parts[i];
    const fi = f[i];
    const fo = i + 1 < n ? f[i + 1] : 0;
    const start = at - fi;
    for (let j = 0; j < p.length; j++) {
      let v = p[j];
      if (fi && j < fi) v *= j / fi;
      if (fo && j >= p.length - fo) v *= (p.length - 1 - j) / fo;
      out[start + j] += v;
    }
    at = start + p.length;
  }
  return out;
}

export async function exportWav(segments, onProgress) {
  if (!segments.length || !(await preRender(segments, onProgress))) throw new Error("WAV export needs the neural voice engine.");
  const parts = [];
  for (let i = 0; i < segments.length; i++) {
    const s = Object.assign({}, segments[i], { k: i, speed: Number(segments[i].speed || 1) });
    const pcm = memo.get(key(s));
    const gap = Math.round((((s.gapBefore || 0) + (s.gapAfter || 0)) / 1000) * SR);
    if (pcm) {
      const dry = shaped(pcm, s.gain == null ? 1 : s.gain);
      // playback detunes the clip; the export has to resample by the same factor to match it
      parts.push(s.pitch ? resample(dry, rateOf(s)) : dry);
    } else {
      throw new Error("Audio could not be prepared for the entire episode.");
    }
    if (gap > 0) parts.push(new Float32Array(gap));
  }
  const mixed = crossfadeParts(parts, Math.round(SR * FADE));
  return wavBlob([applyRoom(mixed, room, SR)], SR);
}

export function resetPlayer() {
  stop();
  player.segments = [];
  player.ci = 0;
  player.requested = 0;
  player.started = false;
  player.playing = false;
  player.paused = false;
  state.playing = false;
  state.paused = false;
  state.k = 0;
  state.total = 0;
  state.duration = 0;
  player.estPrefix = [0];
  stopTicker();
  emit(true);
}
