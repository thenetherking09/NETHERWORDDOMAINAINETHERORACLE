/* Novel Studio 4.2 — premium home-page motion (after raycast.com)
   1. Hero: the Raycast hero's WebGL glass-band shader (procedural bands with
      animated colour, film grain and pointer displacement), recoloured to
      the Domain violet and scoped to the library hero canvas. Replaces the
      static boy-reading artwork; pauses off-screen / when hidden, renders a
      single still frame under prefers-reduced-motion, and rebinds whenever
      the library re-renders (the canvas node is recreated each render).
   2. SEO demo window: a living mini Novel Studio launcher (Raycast section-2
      style) — typed search, cycling episode rows, swapping detail pane with
      progress, dock highlight. Replaces the static flame-book artwork.
   3. Scroll reveals for the SEO section (staggered), Raycast slide-in style.
   Everything is progressive enhancement: without JS/WebGL the static first
   frame (server-rendered markup + CSS gradient fallbacks) still looks done. */

const prefersReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ── 1 · hero glass-band shader ─────────────────────────────────────────── */
const HERO_FRAG = `
precision highp float;
uniform vec2 resolution; uniform float time; uniform vec2 pointer; uniform float intro;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 p = (gl_FragCoord.xy / resolution - .5) * vec2(resolution.x / resolution.y, 1.) * 967.;
  p.y = -p.y;
  float c = cos(.73), s = sin(.73);
  float u = c * p.x - s * p.y;
  float v = s * p.x + c * p.y;
  float stripe = floor(u / 93. + .5);
  float f = fract(u / 93. + .5);
  float offset = pointer.x * 30. + pointer.y * 30.;
  float wave = sin(time * .35 + stripe * .4) * 28.;
  float start = -310. + max(0., -stripe - 0.2) * 112.;
  float end = 330. + min(0., stripe) * 70. - max(0., stripe - .2) * 113.;
  start += max(0., stripe) * 95. + offset + stripe * pointer.x * 15. + wave;
  end += -offset + stripe * pointer.y * 15. + wave;
  float n = hash(gl_FragCoord.xy + floor(time * 12.) * .007);
  float grain = (n - .5) * 64.;
  float curve = pow(abs((f - .52) * 2.), 3.);
  float bend = curve * 43.;
  float top = smoothstep(start - 40., start + 40., v + grain - bend);
  float bottom = 1. - smoothstep(end - 40., end + 40., v + grain + bend);
  float edge = smoothstep(0., .014, f) * (1. - smoothstep(.986, 1., f));
  float visible = top * bottom * edge;
  float light = 1.0 + .08 * sin(time * .3 + stripe * .6) + .04 * (f - .5);
  vec3 bg = vec3(7., 8., 10.) / 255.;
  vec3 deep = vec3(.38, .26, .95);
  vec3 lite = vec3(.68, .56, 1.12);
  vec3 band = mix(deep, lite, clamp(fract(stripe * .37) + f * .45, 0., 1.)) * light;
  vec3 color = mix(bg, band, visible * intro);
  float rim = exp(-pow((f - .02) * 110., 2.)) * .07;
  float envelope = exp(-pow(v / 650., 4.)) * exp(-pow(u / 560., 4.));
  color += vec3(.42, .32, .9) * rim * envelope;
  color += vec3(.10, .06, .30) * pow(1. - f, 4.) * envelope * (1. - visible);
  float falloff = 1. - smoothstep(520., 920., length(p * vec2(.85, 1.)));
  color = mix(bg, color, falloff);
  color *= .985 + n * .03;
  gl_FragColor = vec4(color, 1.);
}`;

let heroSession = null;

function stopHero() {
  if (!heroSession) return;
  cancelAnimationFrame(heroSession.raf);
  try { heroSession.gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch (e) { /* already gone */ }
  heroSession = null;
}

function startHero(canvas) {
  stopHero();
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!gl) return; // CSS gradient fallback behind the canvas
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, "attribute vec2 position;void main(){gl_Position=vec4(position,0.,1.);}"));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, HERO_FRAG));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const pos = gl.getAttribLocation(prog, "position");
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ["resolution", "time", "pointer", "intro"]) U[n] = gl.getUniformLocation(prog, n);

  const reduced = prefersReduced();
  let raf = 0, start = performance.now(), px = 0, py = 0, tx = 0, ty = 0, visible = true;

  const draw = (now) => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H); }
    px += (tx - px) * 0.045; py += (ty - py) * 0.045;
    gl.uniform2f(U.resolution, canvas.width, canvas.height);
    gl.uniform1f(U.time, reduced ? 9.5 : (now - start) / 1000);
    gl.uniform2f(U.pointer, px, py);
    gl.uniform1f(U.intro, reduced ? 1 : 1 - Math.exp(-(now - start) / 500));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    /* no document.hidden gate: the editor preview tab reports hidden while
       visible (same trap that froze the library cards) — rAF/IO handle rest */
    if (visible) draw(now);
  };
  const onMove = (e) => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    tx = ((e.clientX - r.left) / r.width) * 2 - 1;
    ty = 1 - ((e.clientY - r.top) / r.height) * 2;
  };
  const io = ("IntersectionObserver" in window)
    ? new IntersectionObserver((es) => { visible = es[0].isIntersecting; }, { threshold: 0 })
    : null;
  if (io) io.observe(canvas);
  if (!reduced) {
    window.addEventListener("pointermove", onMove, { passive: true });
    raf = requestAnimationFrame(loop);
  } else {
    draw(performance.now());
  }
  heroSession = {
    canvas, gl, raf,
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      if (io) io.disconnect();
    },
  };
}

/* the library re-renders the stage (canvas node recreated) — rebind on swap */
function watchHeroCanvas() {
  const stage = document.querySelector("#stage");
  if (!stage) return;
  const check = () => {
    const c = stage.querySelector(".hero-gl-canvas");
    if (heroSession && heroSession.canvas !== c) { heroSession.dispose(); stopHero(); }
    if (c && (!heroSession || heroSession.canvas !== c)) startHero(c);
    if (!c && heroSession) { heroSession.dispose(); stopHero(); }
  };
  check();
  new MutationObserver(check).observe(stage, { childList: true, subtree: true });
}

/* ── 2 · SEO launcher-window demo ───────────────────────────────────────── */
const SCENARIOS = [
  {
    q: "Write episode 9…", row: 2, dock: 0,
    kicker: "Sample novel · Ch 1 Ep 9", title: "The Seventh Spring",
    text: "Mara marked the waterline on the milestone for the third time. By dawn the valley road would be under water — and her map still ended one valley short.",
    m1l: "Words", m1v: "743 drafted", m2l: "Memory", m2v: "3 facts kept", prog: 38, action: "Write episode",
  },
  {
    q: "Narrate this chapter…", row: 3, dock: 1,
    kicker: "Storyteller", title: "Chapter 1, read aloud",
    text: "“The ferry bell rang twice. Wren folded the letter, tucked it inside her coat, and stepped down to the jetty.” — a sample chapter, narrated sentence by sentence as you read along.",
    m1l: "Voice", m1v: "Warm narrator", m2l: "Progress", m2v: "0:00 / 4:12", prog: 64, action: "Play",
  },
  {
    q: "Find & replace: road → track…", row: 0, dock: 2,
    kicker: "Find & replace", title: "12 matches in this novel",
    text: "Every “road” becomes a “track” — across one episode, a chapter, or the whole manuscript. Earlier drafts stay in version history.",
    m1l: "Scope", m1v: "Whole novel", m2l: "Versions", m2v: "kept safe", prog: 82, action: "Replace all",
  },
];

function initSeoDemo() {
  const root = document.querySelector(".seo-art");
  const typeEl = document.querySelector("#seoTypeText");
  const swapEl = document.querySelector("#seoSwap");
  if (!root || !typeEl || !swapEl) return;
  const rows = [...root.querySelectorAll(".seo-win-row")];
  const tiles = [...root.querySelectorAll(".seo-dock-tile")];
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

  const applyScenario = (s) => {
    set("seoDetailKicker", s.kicker);
    set("seoDetailTitle", s.title);
    set("seoDetailText", s.text);
    set("seoMetaLabel1", s.m1l); set("seoMetaVal1", s.m1v);
    set("seoMetaLabel2", s.m2l); set("seoMetaVal2", s.m2v);
    set("seoWinAction", s.action);
    const fill = document.getElementById("seoProgFill");
    if (fill) fill.style.width = s.prog + "%";
    rows.forEach((r, i) => r.classList.toggle("is-active", i === s.row));
    tiles.forEach((t, i) => t.classList.toggle("is-active", i === s.dock));
  };

  if (prefersReduced()) { applyScenario(SCENARIOS[0]); return; }

  let inView = false;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((es) => { inView = es[0].isIntersecting; }, { threshold: 0.08 }).observe(root);
  } else inView = true;

  const sleep = (ms) => new Promise((res) => {
    let waited = 0;
    const tick = () => {
      if (!inView) { waited += 120; if (waited < ms * 4) return setTimeout(tick, 120); }
      res();
    };
    setTimeout(tick, ms);
  });
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));

  (async () => {
    let idx = 0;
    applyScenario(SCENARIOS[0]);
    await sleep(600);
    while (true) {
      const s = SCENARIOS[idx];
      /* type the query */
      typeEl.textContent = "";
      for (const ch of s.q) { typeEl.textContent += ch; await wait(38); }
      await sleep(650);
      /* swap detail pane + highlight */
      swapEl.classList.add("is-swap");
      await wait(340);
      applyScenario(s);
      swapEl.classList.remove("is-swap");
      await sleep(3200);
      idx = (idx + 1) % SCENARIOS.length;
    }
  })();
}

/* ── 3 · scroll reveals ─────────────────────────────────────────────────── */
function initReveals() {
  const targets = document.querySelectorAll("#seo-content .seo-panel, #seo-content .seo-column, #seo-content .seo-feature, #seo-content .seo-marquee, #seo-content .ns-reveal");
  if (!targets.length) return;
  if (prefersReduced() || !("IntersectionObserver" in window)) return; // CSS keeps them visible
  targets.forEach((el) => el.classList.add("seo-reveal"));
  document.querySelectorAll("#seo-content .seo-feature").forEach((el, i) => {
    el.style.transitionDelay = (i % 6) * 55 + "ms";
  });
  document.querySelectorAll("#seo-content .ns-bento-card").forEach((el, i) => {
    el.style.transitionDelay = (i % 3) * 80 + "ms";
  });
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) {
      e.target.classList.add("in");
      io.unobserve(e.target);
      /* clear the stagger delay afterwards so hover transitions stay snappy */
      setTimeout(() => { e.target.style.transitionDelay = ""; }, 1000);
    }
  }, { threshold: 0.12 });
  targets.forEach((el) => io.observe(el));
  /* geometry fallback: some embedded previews throttle IntersectionObserver */
  const revealFallback = () => {
    for (const el of targets) {
      if (el.classList.contains("in")) continue;
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight * 0.92) {
        el.classList.add("in");
        io.unobserve(el);
        setTimeout(() => { el.style.transitionDelay = ""; }, 1000);
      }
    }
  };
  addEventListener("scroll", revealFallback, { passive: true });
  addEventListener("resize", revealFallback, { passive: true });
  revealFallback();
}

/* ── 4 · final CTA: back to the hero, into the new-novel wizard ─────────── */
function initCta() {
  const btn = document.getElementById("seoCtaBtn");
  if (btn) btn.addEventListener("click", () => {
    const reduced = prefersReduced();
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    setTimeout(() => {
      const b = document.querySelector('.library-hero [onclick*="openNewNovel"]');
      if (b) b.click();
    }, reduced ? 60 : 700);
  });
  /* 4.5 footer: live copyright year + back-to-top */
  const yearEl = document.getElementById("nsYear");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  const topBtn = document.getElementById("nsFooterTopBtn");
  if (topBtn) topBtn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: prefersReduced() ? "auto" : "smooth" });
  });
}

/* static SEO markup exists at boot — the hero canvas appears with the first
   library render (main.js boots before this module finishes evaluating) */
watchHeroCanvas();
initSeoDemo();
initReveals();
initCta();

/* ── 5 · Mote particle wordmark: lazy-load the 559 KB data + Three.js only
   when the brand band comes near the viewport ────────────────────────────── */
const moteCanvas = document.getElementById("mote");
if (moteCanvas) {
  let moteLoading = false;
  let moteTimer = 0;
  const checkMote = async () => {
    if (moteLoading || !moteCanvas.isConnected) return;
    const r = moteCanvas.getBoundingClientRect();
    if (r.top > innerHeight + 400 || r.bottom < -400) return;
    moteLoading = true;
    clearInterval(moteTimer);
    try {
      const { initMote } = await import("./mote.js");
      await initMote(moteCanvas);
    } catch (err) {
      console.warn("Mote particle wordmark unavailable:", err);
      moteCanvas.closest(".ns-mote-stage")?.classList.add("is-fallback");
    }
  };
  moteTimer = setInterval(checkMote, 300);
  checkMote();
}
