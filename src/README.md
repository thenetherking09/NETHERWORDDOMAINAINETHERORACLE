# Novel Studio

Created by **Thea Nightshade** (Nightshade Domain — the author's group of own Perchance
generators). The credit lives in four places that must stay in sync: `$meta` title/description/tags
(main.pjs), the topbar (`CREDIT` in `src/ui.js`), the MD/TXT/HTML exports (`CREDIT` in
`src/export.js`), and the site footer in `#seo-content` (`.ns-footer` in index.html + `src/images/nightshade-logo.webp`).

A local-only, AI-written novel studio built on Perchance, organised around three independent
axes chosen when a novel is created (and switchable later in the Bible editor): a **writing
flavour** — **Closed-door/general** (any non-erotic story, rating/violence/language levels),
**18+ Explicit** (the explicit erotic bible + intent gate), or **18+ Dark** (trauma-realist:
Adult rating fixed, willing sex never staged, sexual violence as crime/trauma) — a **genre
subject** from one unified list (fantasy/mystery/sci-fi subjects, erotic-romance subjects, and
the dark adult subjects: sexual assault & survival, revenge, sex-crime, coercion/blackmail &
mind-break, captivity, stalking, cult/institutional abuse, sex trafficking, exploitation,
gangrape/predatory, war — any subject in any flavour), and a **story progression** (how the
theme moves: none, corruption, survival, romance, mystery, revenge…). The flavour alone
decides how content is written (heat/vocabulary/kink fields for Explicit; violence/language +
fixed Adult rating for Dark; rating levels for Closed; premise/theme/tropes/world rules in
every flavour), with the progression as its trajectory — so a blackmail subject can be a
closed-door thriller, an Explicit corruption arc, or a Dark survival story. Every 18+ character
is an adult. Existing novels created before the flavour field existed infer it once on load
from their old mode/genre (general→Closed, dark-block genre→Dark, else Explicit), and novels
saved by the short-lived separate "dark" mode migrate the same way. The user directs each scene with a short raw "beat"; the model writes the full
scene while keeping a persistent cast whose memories, physical state, and relationships carry
forward between scenes. Nothing leaves the device except the text sent to the text model.
Per-flavour accent: violet/gold for Closed-door (the Nightshade Domain identity), violet/rose for the 18+ flavours (`html[data-mode]`, derived-mode).

## Files

| file | role |
| --- | --- |
| `main.pjs` | imports (`ai-text-plugin`, `kv-plugin`, `text-to-image-plugin`, `upload-plugin`, `server-plugin`) + `$meta` |
| `index.html` | body skeleton: `#topbar #sidebar #stage #panel #dock #statusbar #modalRoot #toast`, plus the static `#seo-content` section after `#app` (SEO/about copy, never written by JS) + `<script type="module" src="src/main.js">` |
| `src/main.js` | imports `boot()` from `ui.js` and calls it; keeps `--statusbar-h` in sync with the pinned status bar, and adds the fade-in-scrollbar `.ns-scrolling` listener (see "Interface") |
| `src/presets.js` | all option lists (flavours, unified subject genres, progressions, tones, prose styles, vocab levels, explicitness levels, pacing, focus, kink presets, POV modes, genders, tenses) + `defaultBible()` + `TABS` |
| `src/store.js` | data-model constructors, kv-plugin persistence (`ens_novels`, `ens_meta`), word counts, current-chapter/scene helpers |
| `src/prompt.js` | every prompt builder — one function per call the model makes (see below) |
| `src/generate.js` | all LLM orchestration: scene writing/continuation, revision, memory extraction, recaps, synopsis, beat suggestions, character sheets, portraits, illustrations |
| `src/export.js` | Markdown / plain text / HTML / JSON export + `novelStats` |
| `src/prose.js` | the story's on-page format marks (below): parse / render / strip helpers shared by the reader, the editor and the exports |
| `src/perform.js` | the voice "direction" layer: the voice modes (`VOICE_MODES`), the voice list per gender, narrator presets, emotion keys, emphasis levels, `autoCast()` (per-character mode only), speaker attribution, and `buildPerformance()` → `{segments, sentences, voices}` |
| `src/tts.js` | the playback engine: owns the synthesis worker, the gapless look-ahead scheduler, the PCM memo, seeking, WAV export, and the Web Speech fallback |
| `src/tts/workerSrc.js` | the synthesis worker **as a string** (`WORKER_SRC`, bundled via a Blob URL) — Kokoro-82M on WebGPU/wasm through `kokoro-js` |
| `src/gallery.js` | per-character picture gallery: image encode/decode (`processImage`), the local `ens_gallery` blob store, `add`/`get`/`remove`/`removeMany`, backup embed/restore helpers |
| `src/ui.js` | all rendering + the `window.App` handler surface; `boot()` wires storage, theme, rails, resizers, page-hash routing and the first render |
| `src/dropdown.js` | themed dropdown/listbox/tag-picker widgets (see below) |
| `src/user-activity.js` | local profile activity log (`ens_userActivity.v1`), avatar encode/decode, 30-day stats/comparisons, streaks, library donut and 12 achievements |
| `src/styles.css` | dark + paper themes, responsive shell (drawer layout under 820px); the 3.0 base + the 4.0 Raycast system (see "Interface" below) live in the token blocks at the top + the final "Novel Studio 3.0"/"4.0" sections |
| `src/images/library-hero-v2.jpg` | library hero banner art (moonlit castle + writer silhouette, generated) |
| `src/images/seo-magic-book.jpg` | SEO/about panel art (magical glowing book, generated) |
| `src/images/cover-general.jpg`, `cover-erotic.jpg` | library card cover art per novel mode (generated) |
| `src/audio/page-flip.wav` | Book-mode page-turn sound (0.52s trimmed/normalised derivative of the smoother freesound pageturn clip, played at natural rate = 520ms, synced with the leaf animation) |

## Data model (kv-plugin, local to the browser)

`novel = { id, title, bible, characters[], chapters[{ scenes[] }], ledger{facts,threads}, synopsis,
lastChapterId, lastSceneId }`

- `character = { id, name, age, gender, pronouns, role, protagonist, portrait, gallery[],
  appearance{}, anatomy{}, persona{personality,will,desires,values,history,backstory,speech,sampleLines,kinks,limits,secrets},
  state{location,clothing,physical,emotional}, memories[], relationships{} }`
- `scene = { id, beat, text, title, titleEdited, atmosphere[], summary, tags[], locationAtEnd, presentIds[], director{location,time,mood,focus,pacing,heat,acts,avoid,notes}, processed, ended, versions[] }` — `title`/`atmosphere` are the sidebar's line 1 and atmosphere-keyword line: AI-filled by extraction/backfill (and the chapter-planner/arc-brainstorm episode drafts) under one shared standard — `EPISODE_TITLE_GUIDE` in `prompt.js` makes the AI silently weigh several candidates and output only the strongest: a brief (2–6 word) **metaphoric, literary title** drawn from the story's own imagery, unique to that episode, with no literal plot labels ("She Leaves Home") and no generic stock phrases ("Dark Secrets"). A hand-set `title` (`titleEdited`) is never overwritten. `tags` is legacy-only (no longer generated or displayed). The chapter's first episode additionally carries a derived **"Opening Episode" tag** (`store.isOpeningScene`/`OPENING_SCENE_LABEL` — position-based, never stored in `title`/`tags`, so reorder/delete moves it): rendered beside the title in the sidebar, episode header, Outline and Manuscript, and into the MD/TXT/HTML exports as a separate label. The writing/planner/extraction prompts know episode 1 is the chapter opener and are told never to bake "Opening Episode" into an AI title (`generate.normalizeTitle` also strips a leading one, including the legacy "Opening scene"). **Terminology:** a `scene` record is presented to the user as an **Episode** everywhere (UI, exports, Bible labels); the stored field/function names (`chapters[].scenes`, `createScene`, …) stay `scene*` so existing novels load unchanged.

Stored in IndexedDB through `kv-plugin` under `ens_novels` (one record per novel) and `ens_meta`
(settings + library index). It is **local-only** — the export menu is the way to get a novel out
or move it to another browser. There is no automatic cloud sync of personal novels.

Picture-gallery **pixels** are the one exception to "everything lives in the novel record": they go
in a separate `ens_gallery` folder keyed by image id (`{full, thumb, w, h}` as Blobs), while the novel
keeps only each pic's **metadata** (`{id, caption, source, createdAt, w, h, bytes, mime, hash}`) in
`character.gallery[]`. That keeps every novel save cheap — a novel save re-serialises the record but
never re-writes image bytes, and a 3MB photo album doesn't inflate `ens_novels`.

## Novel flavours, genres & progressions (three independent axes)

- **Flavour** (`bible.flavour`: `closed` / `explicit` / `dark`) decides HOW the content is
  written and alone selects the prompt bible and flavour-conditional fields. **Genre** is only
  the subject/shelving — one unified list (`ALL_GENRES` in `presets.js`: general + erotic-romance
  + dark subjects, deduped) selectable in any flavour, each dark subject carrying a
  flavour-neutral `subjectGenreNote()` in `prompt.js` (what the subject tracks, never how to
  stage it). **Progression** (`bible.progression`, `PROGRESSIONS` — the arc-template shapes plus
  `none`) is how the theme moves across the novel; with the flavour it decides staging
  (flavour = ceiling, progression = trajectory — see `progressionLine()`). Tones follow the
  flavour (`tonesForFlavour`: closed list vs the merged adult list).
  `flavourOf()` (`ui.js`/`prompt.js`) resolves via `normalizeFlavour()` in `presets.js`;
  `isDarkGenre()` survives ONLY as the one-time legacy inference inside it. The stored
  `novel.mode` (`"general"`/`"erotic"`, legacy `"dark"`→erotic) is DERIVED from the flavour
  (`modeForFlavour`: closed→general) and kept for the library filters/badges and the public
  library records. The accent follows the derived mode via `html[data-mode]` (violet/gold vs
  violet/rose, both themes) — `renderAll()` sets it.
- **+ New novel** opens the two-card gate ("general, or 18+?"); picking a card (or the library's
  create-cards) goes to step 2 with **Writing flavour** (Closed fixed for the General card;
  Explicit/Dark for 18+ — `openNewNovel('dark')` preselects Dark) and **Story progression**
  selects, the unified genre list (a closed novel with the adult opt-in off sees the general
  subjects only — `genresForFlavour(flavour, { adultFeatures })`), premise for all, rating for
  Closed, kinks for 18+ (applied only under Explicit). Bible defaults follow the FLAVOUR only
  (`defaultBible(flavour)`: Dark → Adult rating, violence 4, strong language, 6×24, 80k target) —
  never the genre. Switching flavour/progression later lives in the Bible editor's "Writing
  flavour" + "Story progression" selects with an inline warning; on save the derived mode flips,
  the tone resets only if it is not in the new flavour's tone list (genre never resets under the
  unified list except the opt-in-off closed edge), and characters are clamped to 18+ when
  switching **to** an 18+ flavour. Saving under the **Dark flavour** (create or switch) fixes the
  Adult rating and floors violence at 3 — **reopen the Bible after a flavour change** to see that
  flavour's fields. Chapters/scenes/cast and the genre subject are always kept; the other
  flavours' Bible fields stay in the record but stop applying. **Migration:** a legacy bible
  without `flavour` infers once in `normalizeBible()` (store.js) — general→closed, dark-block
  genre→dark, else explicit — so existing novels behave exactly as before (e.g. *Enbo Recreated*,
  `Survival / Stranded` + erotic mode, migrates to Explicit; it can now pick the
  `Sexual Coercion and Mind Break` subject with Explicit flavour + Corruption progression).
- **18+ opt-in gate (content-warning fix)**: `settings.adultFeatures` defaults to `false`;
  `adultEnabled()` in `ui.js` is the single check. While off, the default experience shows no
  erotic surfaces — neutral library subtitle, only the General create card (`newCardsHtml()`),
  no 18+ filter chip, erotic novels filtered out of `libraryCardsHtml()` and of the header
  stats, the wizard shows only the General card (plus a small opt-in link), `openNewNovel('erotic')`
  opens `App.adultOptInModal()` instead of step 2, a closed novel's Bible flavour select hides the
  18+ options, and boot won't auto-open an 18+ `lastNovelId`. The library "18+ features are
  off" banner button calls `App.enableAdultFeatures()` (persists via `saveSettings`, re-renders,
  then continues to the wizard if invoked from there). Switching a novel **to** 18+ in the
  Bible also turns the setting on. `$meta` description/tags are neutral for the same reason.
  Turning it back off is just clearing this site's stored data (kv `ens_meta` settings).
- Mode-conditional UI: Bible view/editor fields, Director (heat override + "acts/kinks" placeholder
  are Erotic-flavour-only; **Scene purpose** `director.purpose` is shared), Cast editor (anatomy section
  and kink picker Erotic-flavour-only; General and Dark-flavour 18+ get Arc & abilities + goal/wound/flaw persona fields,
  which now exist for both modes), portrait explicit checkbox, beat examples, library filter chips.
  `readCharacterForm` preserves anatomy/kinks when their inputs are absent (General/Dark-flavour editor), and
  age is clamped to 18+ in both 18+ flavours.
- Prompts branch at `styleBible()` on the FLAVOUR: Closed uses `generalStyleBible()` (rating/violence/language
  lines, premise/theme/tropes/world rules/magic-tech, `GENERAL_NATURAL_RULES`, no INTENT GATE);
  Dark uses `darkStyleBible()` (same Bible shape, rating fixed Adult, all characters 18+, the
  flavour-neutral subject note + progression line, and staging discipline
  mirroring the intent gate's threat class: sexual crime/coercion/captivity written as
  crime/trauma, never erotic, never victim arousal; willing sex never staged); Explicit uses the erotic bible + INTENT GATE
  (now also carrying premise/theme/tropes/world rules/magic-tech and the subject/progression notes, so a dark
  subject under Explicit — e.g. blackmail + Corruption progression — stages threat movements as threat and
  only becomes erotic where the progression has made the character voluntarily seeking).
  The planner classifies movements by story function (action/dialogue/revelation/emotional/
  travel/climax) for both non-erotic flavours (Closed + Dark) and `buildSceneMovementPrompt` uses neutral opening/escalation/finale/length
  lines. Extraction, recap, beat suggestions, character sheets, photo autofill, the voice-director
  prompt, portraits and scene illustrations all branch on the same flavour helpers (with
  Dark-specific task wording where the distinction matters). Explicit-flavour prompts are unchanged apart from the added bible lines.
- **Continuity check** (`App.checkContinuity` → `generate.js:checkContinuity` →
  `prompt.js:buildContinuityPrompt`): audits the current scene against Bible+cast+memory and
  reports `{verdict, issues[{severity,what,canon,fix}], notes}` — report only, never rewrites.
  The stamp (`scene.continuity {at,verdict,count}`) shows in the scene footer. Buttons: scene
  tools row and Memory → Rebuild memory.
- Library: the home page is just the hero (`libraryHtml()` has no `.lib-section` / `.novel-grid`);
  the novel grid, All/General/18+ filter chips, 18+-off gate and AI answer panel live on
  **Profile → Lists**. Cards use the stepped cover/story/progress panes with favorites star and
  target-length progress bar (`bible.targetWords`, index entry carries `mode/premise/targetWords`).
  The home topbar's `.tb-search` is a `<form class="tb-search ns-search">` that reuses the
  orb-search CSS of the old `#libSearchForm`; typing syncs `ui.libQuery`/`ui.profileQuery` with
  `#profSearch`, and Enter opens `#profile/lists` and runs the AI search there. There is no
  settings gear on home — Settings is in the profile dropdown. `.library-collapsed` lets the
  hero grow (capped at `min(58dvh, 640px)`) and centre, so tall viewports don't leave a large
  empty region under it. `.library` (max-width 1680px) and the SEO panel below it (1640px,
  with a top border on `#seo-content`) share one column measure.

## Interface — 4.0 Raycast system (on top of the 3.0 base)

The UI was rebuilt on the Raycast website's design system (raycast.com via the 18 captured
sections the user supplied — screenshots/ZIPs kept in `scratch/raycast/` during that session):
near-black `#07080a` canvas, **Inter** everywhere (headlines 600 with tight negative tracking),
**JetBrains Mono** for microcopy (eyebrows, stats line, kbd chips, statusbar), hairline
`rgba(255,255,255,.08)` borders with inset top highlights, and floating glass window chrome —
the topbar is a pill nav (blur 20px, radius 16), sidebar/panel/stage/dock/player are inset
glass tiles, and modals are Raycast dialogs (blurred dark glass, radius 16). Brand adaptation:
the accent follows the novel mode instead of Raycast red — violet for General, rose for 18+
(`--accent/--violet` tokens restated in the 4.0 blocks; paper theme is the neutral light
version: white glass, black-alpha hairlines, near-black primary buttons). Signature pieces:
white pill primaries (`#e7e7e7`, radius 8, black ring + white glow shadow), hairline ghost
buttons, segmented pill controls (panel tabs, viewbar, library filters) with the radial
`#5a5a5a→#1a1a1a` active pill, launcher-style rows (selected = white 10% fill), keycap `kbd`
chips, and the centered hero (64px headline — "Write novels at the speed of thought." — pill
eyebrow, mono microcopy stats line, white CTA over the glow artwork with a dark centre scrim).
Library novel cards follow the extension-marketplace cards: tinted gradient by mode, hairline
ring, sentence-case titles, pill genre tag. Tokens are plain per-theme values (no `color-mix()`).
- **Scrollbars (the "poor-looking scrollbar" fix, from 3.0):** overlay-style — the thumb is fully
  transparent at rest (`scrollbar-color: transparent` / transparent WebKit thumb on an 8px gutter)
  and fades in as a violet gradient **only while that pane scrolls** (`.ns-scrolling`, toggled by a
  capture-phase listener in `src/main.js`, removed ~900ms after the last scroll) or is hovered
  (known panes). Horizontal strips (topbar, tabs) never show one. It works for every scroller
  (panes, modals, dropdowns, document) without per-element wiring, and the reserved width is
  constant so nothing shifts.
- **One uniform home page (4.1):** in library mode the *document* is the only
  scroller — `#app` grows with its content (`body:not(.studio-open)` rules + the
  `mode-library` class from `applyRails()`), the library pane no longer traps
  scrolling (`overflow: visible`), the floating topbar pins fixed over the whole
  page, and the static SEO section continues directly below the library at the
  same side insets/column measure. No nested scroll regions on the home page;
  the single document scrollbar is the fade-in overlay one. Opening a novel
  restores the sealed 100dvh studio and hides the SEO section, as before.
- **Premium home-page motion (4.2, `src/seo-anim.js`):** both static artworks are gone.
  The library hero background is now Raycast's WebGL glass-band shader (violet bands,
  pointer displacement, film grain, intro fade) on a `.hero-gl-canvas` in the hero
  markup — it pauses off-screen/hidden, renders one still frame under
  `prefers-reduced-motion`, falls back to a CSS gradient without WebGL, and rebinds
  via a MutationObserver whenever the library re-renders. The hero is borderless (4.3):
  the canvas is oversized (`width:136%; height:152%` — never `width:auto`, which for a
  replaced-element canvas collapses to its pixel-buffer size) and edge-masked so the
  bands dissolve into the page with no visible box; `#app.mode-library` clips the
  horizontal bleed. Neither animation gates on `document.hidden` (false positive in the
  editor preview). The SEO art column is a
  living launcher-window demo (traffic-light bar, typed search + caret, cycling
  episode rows, swapping detail pane with meta/progress rows, action footer, dock
  tiles; 3 scenarios loop, paused off-screen). Plus a genre marquee reel under the
  SEO panel and staggered scroll-reveals (`seo-reveal`/`in`) across the SEO section.
- **Home sections 3–7 (4.4):** the page now runs seven Raycast-style sections — cast &
  memory split (animated fact rows + continuity meter), storyteller split (CSS waveform
  + synced sentence highlight), a six-card bento grid (book mode, image studio, versions,
  find & replace, export, comfort) with cursor spotlight, genres & flavours with the
  marquee reel, and a final CTA that scrolls home and opens the new-novel wizard. The
  original SEO panel copy is shortened (the sections carry the detail). The Nightshade
  credit that used to sit in the fixed `#statusbar` now lives in a proper in-flow site
  footer (`.ns-footer`, Raycast-style link columns) at the end of `#seo-content`; the
  statusbar itself only appears while a transient status message is active and collapses
  to nothing otherwise (`--statusbar-h` re-syncs via ResizeObserver).
- **Library AI search (4.6, after the hub):** the in-page search is an animated orb form —
  typing filters instantly, Enter runs a real `generateText` search behind a morph loader
  stage (“Searching” / “Pondering”), streams an answer panel above the grid, and the AI's
  PICKS narrow the library semantically (keyword results remain the fallback).
- **Mote particle wordmark (4.10):** a dark inset showcase band between Genres and the final
  CTA (`.ns-mote-band`, `#mote`) renders the user's 59,870-particle “Novel Studios / Nightshade
  Domain” wordmark with MODE 8 magnet cursor interaction. The attached HTML's DATA, shaders and
  interaction were ported to `src/mote.js` as an ES module with lazy Three.js import from
  esm.sh, off-screen pause and a reduced-motion still frame; `src/seo-anim.js` lazy-loads it
  only when the band approaches the viewport (geometry poll fallback for throttled IO).
- **Stepped library cards (3.1, restyled in 4.0):** each novel card is a stepped feature card
  (after the cult-ui `FeatureCard` pattern, reimplemented in vanilla): its body cycles
  cover → story (premise + stats) → progress (% of target) panes every ~3s with fade-scale
  transitions, numbered step pills on top (completed = violet ✓, current = lit white, future =
  muted) jump to a pane on click, and a radial spotlight follows the cursor (`--ns-x/--ns-y`).
  The delegated controller lives in `src/main.js`: it pauses a card while hovered/focused (so a
  premise being read is never yanked away), and under `prefers-reduced-motion` nothing cycles
  (cards open on the Story pane). Title, genre and Open/Delete stay pinned below the panes; the
  cover pane still opens the novel. The spotlight also covers the public-library and wizard cards.
- **Magnifying dock (3.2):** the topbar icon cluster and the storyteller transport
  (play/step/stop) get the macOS-dock treatment (after the framer-motion `Dock`): icons swell
  toward the cursor with spring-smoothed scale (tent falloff ~110px; scale-only so no click
  target ever moves, unlike the original's width animation), and hovered/focused icons float a
  `DockLabel`-style tooltip (Raycast-glass styled in 4.0). Titles are converted to `data-tip` +
  `aria-label` by a `MutationObserver` on the persistent `#topbar`/`#player` shells. Text
  buttons, the writing dock and list-row actions are deliberately excluded. Fully skipped on
  touch pointers and under `prefers-reduced-motion` (tooltips still show).


## When the story unfolds (era anchor)

- Each novel Bible carries `storyTime` + `storyTimeDetail` (`STORY_TIMES`/`storyTimeLabel`
  in `presets.js`): **when the story unfolds**. New novels default to **Present day** (the
  wizard step 2 and the Bible editor both show the dropdown + an optional exact-time detail
  box, e.g. "summer 2026" — present resolves to the current calendar year at prompt time, so
  it never goes stale). Other eras are one pick away (recent past, 20th century, historical,
  near/far future, fantasy world's own era, custom). `prompt.js:storyTimeLine()` renders it
  into all three style bibles right under Setting ("When the story unfolds: …" with a
  no-era-drift/no-anachronism instruction) and into the character-sheet prompts; scene
  illustrations (`generate.js`) and the MD/TXT/HTML export headers ("Set in …") carry it too.
  The read-only Bible tab shows it as "When it unfolds".
- **Legacy migration**: a novel saved before this field existed has no `storyTime` key, so
  `normalizeBible` (`store.js`) sets it to `"established"` — the era its setting/prose already
  established — instead of forcing the present day onto an existing historical/fantasy novel.
  Open its Bible and pick Present day (or any era) to anchor it. An unknown hand-edited value
  becomes `"custom"` with the old text preserved as the detail.

## Outline, Manuscript view, Chapter planner & World Bible

- **Stage views** (`ui.view`: scene | outline | manuscript, switched by the viewbar above the
  stage or the ⋯ menu): the dock and storyteller player only exist in Scene view. Selecting a
  chapter/scene always returns to Scene view. `App.setView` syncs the director scratch first.
- **Outline** (`outlineHtml`): every chapter as a card — goal, written/total scenes and words,
  per-scene rows (title, prose-or-beat snippet, purpose/location/present/words/remembered/
  continuity chips, ↑↓ reorder via `App.moveScene`). Per chapter: ✨ Plan chapter, Goal…, ＋ Scene.
- **Collapsible chapters** (`chapterToggleHtml`/`isChapterCollapsed`/`App.toggleChapter`): a ▾/▸
  button on every chapter header — sidebar tree, Outline cards, and Manuscript whole-novel scope —
  hides/shows that chapter's scenes (plus its goal and ＋ scene button); the header stays visible
  with its counts. The folded set is `ui.closedChapters`, ephemeral per-session UI state only
  (never written into the novel record or settings); `App.selectChapter`/`App.selectScene` delete
  the chapter from it, so jumping to a chapter always reopens it. Manuscript "this chapter" scope
  has no toggle (the one chapter is the whole page), and its word total still counts folded
  chapters. Sidebar scroll position is preserved across the re-render.
- **Chapter planner** (`App.openChapterPlanner` → `generate.js:planChapter` →
  `prompt.js:buildChapterPlanPrompt`): goal + scene count in, an editable list of beats out
  (title/purpose/present-names/location/mood pre-filled, present names resolved via
  `charByName`). Adding appends after existing scenes, reuses the single blank placeholder scene
  of a fresh chapter, sets it current and **must `loadDirector` it** (otherwise the next
  `syncDirector` wipes the planned controls — the bug the outline screenshot caught).
- **Arc brainstormer** (Outline head → 🌀 Arc brainstorm…, all novel types; `App.openArcBrainstormer`
  → `generate.js:planArcBrainstorm` → `prompt.js:buildArcBrainstormPrompt`, templates in
  `presets.js:ARC_TEMPLATES`): the writer's multi-chapter thinking tool. Arc shape (corruption /
  mind-break, redemption, slow-burn romance, mystery unravelling, survival, power ascent,
  revenge, tragedy/fall, identity, family fracture & repair, or Custom) + focal character +
  driving force/counterpart + starting stage + chapter/episode counts + flavour/end-state in,
  several NEW append-only chapters out — each with its template stage, the turn it must achieve
  (`shift`), a goal, and editable episode beats carrying a stage-appropriate `intent` hint
  (threat → non-erotic → erotic only where a character is voluntarily seeking, Erotic flavour
  only; General is always non-erotic, Dark never erotic). Applying appends real chapters
  (respecting `maxChapters`), stamps each episode's Director notes with arc/stage/turn/intent,
  and never touches existing chapters. The chapter editor's **Delete chapter** (added with this
  tool) is the undo for a brainstormed chapter.
- **Manuscript view** (`manuscriptHtml`): the prose of this chapter or the whole novel rendered
  continuously on the paper sheet (`renderProse`, no TTS spans), scene titles as subheads,
  unwritten scenes marked; scope toggle in the viewbar.
- **Book mode** (`App.openBook` — "Book mode" section in `ui.js`): the whole novel as a physical
  book in a full-screen `#bookRoot` overlay (index.html) over a dulled studio (`body.book-open`
  dims `#app` + a dark, blurred backdrop at z-90, so no tool is reachable). Entry: the viewbar
  📖 button (disabled until an episode is written) or the ⋯ menu. The novel is flattened to
  blocks (a clean first/cover page — **book title, genre and total (written) chapters only**
  inside the frame design, no premise, word count, tone, "A Novel" kicker or mode badge —
  then per written chapter: chapter head, episode heads, `segmentProse` paragraphs)
  and **paginated by measurement**: blocks are rendered once into a hidden `.bk-measure` column
  of the exact page-body width, heights/margins are read back, and blocks are greedily packed
  into pages of the exact page-body height (episode heads keep with the next block; a paragraph
  taller than a page is split at sentence boundaries). Two pages side by side on ≥880px
  viewports (with spine shading, running heads, folios, and a blank right page when the count
  is odd), one page below that; chapters always start a new page, the chapter's first paragraph
  gets a drop cap, and a ❦ Finis mark closes the book. Turning: Prev/Next buttons, edge
  chevrons, ←/→/PgUp/PgDn/Space/Home/End, touch swipe, and the chapter jump select — every
  turn goes through `bookGoTo`, which plays a real **page-flip leaf animation synced with the
  flip sound**: the destination spread renders underneath while a cloned leaf (current page
  on its front, destination page on its back) pivots on the spine for exactly the sound's
  length, both started in the same call. In a two-page spread a static **underlay clone of
  the staying (non-turning) current page** covers that half for the whole flip — otherwise
  the destination half would swap in instantly at turn start and the next page would show
  through beside the turning page; the leaf's back lands exactly over the underlay, so
  removing both at the end is seamless. In single-page (phone) mode the leaf is one-sided
  and turns around the spine **edge** (0→∓90°, removed edge-on at the spine as the
  destination is fully revealed) — a centre pivot reads as a card flip, not a page turn.
  The touch swipe is ignored while the reader is selecting text (a non-collapsed selection
  inside the book at any point of the drag, either direction) and for non-horizontal drags,
  so selection drags never turn the page and the selection is left intact.
  The sound is `src/audio/page-flip.wav` — the smoother `freesound_community-pageturn-102978.mp3`
  clip (replacing the harsher oxidvideos clip, whose noise fatigues on repeated flips)
  trimmed to its audible 0.02–0.54s, peak-normalised to 0.55 (gain ~2.2×; the source peaks
  at 0.25 with quiet swells, RMS ≈ −32 dBFS) and played at natural rate = **520ms**
  (`BOOK_FLIP_MS`, kept in sync with the `--bk-flip-ms` fallback animation). Turns lock while
  a flip is in flight (nav buttons disable; rapid keys/swipes drop; a resize/font re-pack
  requested mid-flip is deferred until the leaf lands). Under `prefers-reduced-motion` the
  turn is instant (sound still marks it); closing the book stops the sound. Plus A−/A+ reader-size
  controls. Re-pagination on resize (debounced) and font change preserves the reading anchor —
  a stable block key (`chapterId/sceneId/paraIndex`) persisted in `settings.book {novelId,
  anchor}`, which also resumes the same passage when the book is reopened. Exit is deliberately
  narrow: the **Leave Book Mode** button or **Esc** only (a capture-phase `bookKeys` handler owns
  the keyboard while open — arrows/space turn, Tab is trapped in the shell, and Esc is yielded
  to an open modal/gallery/list first; clicks on the dulled studio behind do nothing), and
  leaving restores focus to the control that opened it. Opening the book stops the storyteller;
  going to the library or opening another novel closes it (`closeBook` in `toLibrary`/`openNovel`).
- **Public library** (server-plugin index + `uploadPlugin` bodies, "Public library"
  section in `ui.js`): a mixed shared catalogue every visitor to this generator can browse on the
  landing screen's **Public library** tab, next to My library. **Its UI entry points are currently
  hidden** behind `SHOW_PUBLIC_LIBRARY = false` in `src/ui.js` (tab, ⋯-menu item and Export publish
  box; flipping the flag to `true` restores them — the server script, reader and publish code are
  untouched). It carries general novels and an
  18+ shelf in the same catalogue (All / General / 18+ filters). The server script
  (`<script type="text/x-server-plugin">` in index.html) keeps only a compact JSON index in its
  durable `state` (`NSL1` magic + length + `{v,books[]}`; record = slug, validated mode
  (`general`/`erotic`; a missing/legacy mode defaults to `erotic`), source novel id, title,
  genre/tone, premise, chapter/word counts, updatedAt, and the book file's URL) behind three
  RPCs — `list` for anyone, `publish`/`unpublish` gated on `conn.isDev` (the platform's
  proved-editor flag, never a client-claimed password; all fields length/count-capped and the
  URL must be an https uploads.dev URL). A published book's prose is a permanent
  `uploadPlugin` file holding the prose-only payload from `buildPublicPayload` (title/genre/
  tone/premise + written episodes' title/text — cast, beats, director notes, memories, versions
  and gallery stay local), so readers fetch it straight from the CDN and the server never
  streams novel text. Publishing lives in the Export modal (any novel — general or 18+) and the ⋯ menu:
  `App.openPublishDialog` proves dev on the lazily-held socket (`libSocketOpen`/`libEnsureDev`),
  shows exactly what will be public, then `App.doPublish` uploads (≤4 MB) and registers the
  record; `App.doUnpublish` removes the record and best-effort deletes the file via the
  `deletionUrl` saved in the owner's kv `ensPubLinks` (only works within 3 days of upload —
  after that, unpublishing removes the listing while an already-shared direct file link may
  still resolve). Republish uploads a new edition file and repoints the record.
  **Access is split by type**: general listings and general reading are open to every visitor with
  no adult gate. Only the 18+ shelf is locked, by the persistent 18+ opt-in
  (`adultEnabled()`) plus a per-session confirmation (`sessionStorage ens_pub_age18`, reset
  when the tab closes); until both pass, adult titles/premises are hidden behind a locked-shelf
  panel while general novels remain visible — a Perchance page cannot verify anyone's age, and
  the UI copy says so. Only proved generator editors can publish/unpublish; all other visitors
  can read. The reader (`publicReaderHtml`: TOC + episode
  prose + prev/next) validates the fetched payload's shape/size before rendering (all listing
  and book text is escaped), and its **Read as book** reuses Book mode via `openBookFor(...)`
  with anchor id `pub-<slug>`. Production goes live only when the generator is **saved** with
  the server script (the editor preview runs the one-tab emulator); sockets also only work
  with the generator open on perchance.org.
- **World Bible** (`novel.world`, `store.normalizeWorld`/`createWorldEntry`, kinds in
  `WORLD_KINDS`): five collections (locations, factions, items, rules, glossary) of
  `{id,name,desc,tags}` entries, edited in the **World** panel tab (CRUD modal per entry) and
  rendered into every prompt by `prompt.worldBlock()` inside both style bibles (so writing,
  planning, extraction and continuity all see it). ✨ Suggest from story
  (`generate.js:suggestWorldEntries`) extracts already-established entries from
  synopsis/recaps/facts into a checkbox modal — never invents. JSON backups carry `world`;
  restore normalises it.
  Generalized era/tech canon belongs here rather than only in ledger facts (facts are
  prompt-sliced to the last 40, World entries are not): e.g. *Enbo Recreated* pins its
  2330 common-sense tech in World entries — Malhotra home, Glob (recording/feeds OFF by
  Tanuja's own doing, sensors still local), communication pads, hovering pods, biometric
  seals/adaptive homes, repair drones/nanites, and "2330 technology is mundane" — so beats
  need not restate generic future elements every scene. Keep descs ≤300 chars: `worldBlock()`
  truncates each description at 300.

## How generation works (important)

The backend caps a **single model call at roughly 800 words** and **frequently stalls mid-stream** on
long outputs (observed 20–50% of long calls die at 100–400 words with `stopReason: "error"` and an
`error: stale` toast). Short calls (~50 words) essentially always succeed. Two consequences shape the
whole design:

1. **A scene is never one call.** `writeSceneByPlan()` first asks for a plan (3–5 "movements", via
   `buildScenePlanPrompt`), then writes one movement per call (`buildSceneMovementPrompt`), splicing
   the pieces on sentence boundaries (`trimToSentence`). The last movement is told explicitly to
   land its climax (sexual only where that movement's intent is erotic — see "Intent gate" below) and end the scene.
2. **Every call is retry-tolerant.** `attemptSegment()` retries a stalled/truncated stream up to 3
   times with backoff, keeps the longest piece, and stops early once a response is non-truncated
   *and* long enough (`minWords`/`acceptWords`). Loop guards: `attempts < 12`, stop past
   `max * 1.5` words, and a 330 s wall-clock `TIME_BUDGET` per scene. `isTruncated()` treats anything
   other than `stopReason: "natural" | "user"` as truncated.

Continuing a scene with `startWith` is **not** used: the backend aborts those requests (`error:
stale`) far too often. `continueScene()` instead re-runs the movement writer with the existing text
as `existingText` and targets shifted up by the scene budget.

Because a scene can still come out short, `writeSceneByPlan()` returns `ended`, and reports honestly
through `onNotice(...)` when the model could not finish — `ui.js` turns that into a toast
("use ↳ Continue to extend it"). `scene.ended` is persisted. **Never add a silent fallback here**:
a scene that stops mid-arc must say so.

`reviseScene()` rewrites long scenes **section by section** (paragraph groups of ~520 words, each call
seeing its neighbours) using the same retry machinery; a section whose best attempt is under 45% of
the original is left as the original rather than shredded.

`extractSceneMemory()` is also split into small calls — one for the scene
(`buildSceneExtractPrompt` → summary/title/atmosphere/location/facts/threads) and one per on-page character
(`buildCharacterExtractPrompt` → state/memory/relationship shifts) — because a single many-field JSON
document reliably truncated and lost the character memories. Extraction JSON is passed through
`parseJson()`, which repairs a truncated document (`repairJson`: close the dangling string, drop a
half-written key, close open brackets) so a stalled stream still yields usable continuity data.

**Chapter recaps are summary-based, never full-prose.** `buildChapterRecapPrompt` sends one line per
episode — its extracted `summary`, or a capped head+tail excerpt when no summary exists — behind a
lean header (title/genre/setting/cast names + earlier chapters' recaps), never the style/cast/memory
bibles and never the chapter's full text. The old builder did the opposite (`body.slice(-24000)`
behind ~50k of bibles): the prompt ran to ~74k chars, the model backend's middle-out truncation cut
it to ~23k, and the "recap" only ever saw the last episode or two — silently overwriting a good
recap when `App.addChapter` auto-recapped the chapter just left. `generateChapterRecap` also refuses
a too-thin result (<12 words per written episode) and keeps the previous recap instead.

After generation/revision the UI queues that extraction automatically (`queueMemory` in `ui.js`,
background, status-bar "updating memory…"). A **manual editor Save** (`App.saveSceneEdit`) and a
**History restore** (`App.restoreVersion`) invalidate the episode the same way (`invalidateScene`:
`processed=false`, summary/location/atmosphere cleared, AI title cleared) and likewise re-queue
extraction for the changed text — fire-and-forget, only when the text actually changed, with
`queueMemory`'s text-match guard dropping a queued run superseded by a re-edit-and-save before it
starts. (Before this, a manual save stranded the episode unremembered — no summary, no
"remembered ✓" — until a manual Reprocess; the title/atmosphere backfill on reload masked it
partly.) Find & replace stays the deliberate exception: it clears memory and leaves the rebuild
to the author (Reprocess / Memory rebuild), since a bulk replace may be one of several passes.

`backfillSceneMeta(scene)` is the read-only sibling for scenes written before title/atmosphere
existed: a lean JSON call (`buildSceneBackfillPrompt`) that fills ONLY missing `title`/`atmosphere`
from the finished prose — never the text, summary, ledger or characters. The UI runs it automatically
once per novel on open (≤12 missing scenes; sidebar + status bar only, stops if generation starts)
and otherwise via the sidebar footer's "✨ Titles & atmosphere (n)" button. Clearing a scene's title
(header field or ✎ rename modal) on a written scene immediately re-runs it targeted at that scene
only (`refillClearedSceneTitle` → `runMetaBackfill(novel, { scenes: [scene] })` in `ui.js`, queued
serially and waiting out any running generation/lock rather than no-op'ing); unwritten scenes get
their title from extraction when they are first written.

Prompts are written prefix-cache-friendly: the shared blocks (`styleBible` → `characterBible` →
`memoryBlock` → `storySoFar` → `previousSceneText`) come first and identical across calls in a group,
with only the TASK tail changing.

## Intent gate (what kind of moment is being written)

Every movement is classified by the planner (`buildScenePlanPrompt` emits a per-movement `intent`: `erotic`, `non-erotic` or `threat`) and the writer obeys it (`movementIntentLine` + `normalizeIntent` in `prompt.js`). The novel's explicitness/vocabulary settings are a **ceiling for erotic passages, never a quota**:

- **erotic** — present, willing sex staged now: full crude vocabulary, acts in sequence, arousal/orgasm for the willing participants, sexual climax in the finale.
- **non-erotic** — no sex staged (domestic life, dialogue, travel, routine...): the beat is written in **extended form** — every raw element expanded through dialogue, small actions, reactions and decisions at full length (never sensory/atmosphere padding — see "Natural narrative style" below) — with no invented undressing/foreplay/aroused bodies/orgasm. Ordinary breathing/sweat/trembling/shame stays ordinary.
- **threat** — sex only mentioned/taunted/recorded/threatened (blackmail, stolen videos, coercion): written as threat/horror. The victim is never aroused/enjoying/orgasming (panic signs are panic, never relabelled desire), described acts are not replayed as erotic flashbacks, crude words live only in the threatener's dialogue, and the finale climax is emotional/plot, not sexual.
- **mixed** beats keep movements segregated; one unwilling/frightened/coerced participant makes that portion `threat`, whatever the beat mentions.

When in doubt the writer must choose non-erotic/threat — never upgrade intent to reach a heat or length target. The gate lives in `styleBible` (`INTENT_RULES`, so every call carries it), the per-movement task tail (opening body-state, escalation, finale and length are all intent-conditional), the extraction/recap prompts (memory must never canonize a victim's non-existent enjoyment), the revision prompts, beat suggestions, and the voice-direction prompt. In `perform.js`, a sentence with strong non-consent markers (`DISTRESS_RE`: please stop, blackmail, private/stolen videos, frightened...) is never delivered as a moan or a savoured lean, and a director's "breathless" there is downgraded to "desperate".

## Natural narrative style (plain, reader-oriented prose)

All prose-writing calls carry `NATURAL_NARRATIVE_RULES` (`prompt.js`, inside `styleBible()` between the ABSOLUTE RULES and the INTENT GATE, so it sits in the cached prefix and reaches scene movements, continuations, section rewrites and revisions alike). It applies to **every** passage — erotic, non-erotic and threat — and does **not** reduce explicitness: where the beat stages present, willing sex, the INTENT GATE and the explicitness/vocabulary settings still apply in full. What it removes is decorative padding around the story, including around the sex:

- **No sensory cataloguing.** Sounds, smells, textures, temperatures, breath/heartbeat inventories are out unless a detail carries plot, danger or a decision — then stated plainly, once ("The vacuum cleaner roared, a droning hum that filled the room."). A latch clicking is a latch clicking: no echoing house, ringing void, or heavy silence added after it.
- **No overexplained emotions.** A feeling is stated plainly once when it matters ("I froze.") and then carried by dialogue, decisions and actions — never analysed, repeated in new words, or mirrored by the surroundings.
- **Figurative language is sparing, never default.** Plain literal sentences are the norm; metaphor/personification ("a jolt of electricity", "the silence was heavier than before") only rarely, briefly, when plain words would say less. Bodies and acts are named literally in erotic passages.
- **Ordinary stays ordinary.** Routine actions, pauses and endings are not inflated into profound moments, and scenes do not end on manufactured resonant images (every prompt that used to demand a "strong closing image" now asks for a clear final beat — ordinary if the beat ends ordinarily).
- **Length comes from story, not padding.** Word counts are reached by expanding the beat's dialogue, actions, reactions and decisions — never by sensory detail, atmosphere-building, repeated interiority or emotional commentary. Every descriptive sentence must contribute characterization, plot, tension or understanding, or it goes.
- Sentence length varies with the action, not with ornament (no stacked ", masking… / leaving… / providing…" tails); implications obvious from context are not explained.

This is prompt-only: scenes already written keep their text exactly as-is (regenerate/revise individual scenes to apply the new style to them). The scene-focus preset was renamed accordingly: "Sensory immersion" → "Sensory detail (only where it matters)".

## Story format marks (`src/prose.js`)

The story is written with each voice marked **in place**, so the page can show which is which.
The marks are markup, never prose: they are stripped for display and the prompts forbid quotation
marks entirely.

| mark | voice | on the page |
| --- | --- | --- |
| `«…»` | dialogue — anything said aloud | bold + italic, marks (and any quotation marks) removed |
| `‹…›` | narration — description, setting, atmosphere, exposition, reflection | grey (`--muted`) |
| `**…**` | the one action beat that must land | bold |
| unmarked | action — a character physically doing something | normal body text |

- `PROSE_FORMAT_RULES` (`prompt.js`) is the block that teaches the model the marks, and it is part
  of `styleBible()`, so every prose-writing call (scene movements, section rewrites, revisions)
  carries it *and* it stays in the cached prefix. `styleBible(novel, { prose: false })` omits it on
  the calls that return JSON or archival summaries (scene plan, memory extraction,
  synopsis, beat suggestions) — that keeps their prompts lean and stops marks leaking into extracted
  data. The movement / rewrite tasks repeat a one-line "keep the marks" reminder in their volatile
  tail.
- `renderProse()` → styled HTML paragraphs (used by the reader and the HTML export);
  `stripProse()` → plain text with the marks gone (`{ dialogueQuotes: true }` re-wraps speech in
  “ ” for the md/txt exports, which have no way to show a dialogue style); `balanceMarkers()`
  closes any mark a truncated stream left open before the text is stored.
- Parsing is deliberately forgiving — an unclosed mark simply runs to the end of the text, and a
  lone trailing `*` is hidden while streaming (the model is usually mid-`**`). Nothing depends on
  the marks being balanced, so a cut-off stream never renders garbage.
- The glyphs are defined in `PROSE_MARKS` (`prose.js`) *and* written into the `PROSE_FORMAT_RULES`
  string — change both together.
- `trimToSentence()` / `endsClean()` (`generate.js`) treat `» › *` as trailing punctuation. Without
  that, a movement ending on `.»` does not look like a finished sentence and the scene stitching
  trims back too far.
- Text written before this feature has no marks and renders exactly as before (all normal body
  text), so old scenes are untouched. In the editor the marks are visible in the textarea (with a
  legend line above it) — that's the source view; the reader and all exports hide them.

## Find & replace

A dedicated manual-editing aid (`App.openFindReplace` in `ui.js`, after `saveSceneEdit`): search the **episode text** of this episode / this chapter / the whole novel for a literal string, with optional **Match case** and **Whole word only** (unicode letter/digit boundaries). Entry points: the scene-tools row button, the editor's action row, the ⋯ menu ("Find & replace", studio only), and **Ctrl/⌘+Alt+F**. Results update live as you type — a total match count plus one row per matching episode (count + a snippet around the first match with the match highlighted); clicking a row jumps to that episode, opens it in the editor and selects the first match. **Replace first** changes the first match in scope order; **Replace all** is two-click confirmed (the button arms, then confirms). The replacement is literal text (`$` patterns are not expanded) and, when Match case is off, capitalization is carried over (`phone`→`pad` also makes `Phone` into `Pad`, ALL-CAPS stays ALL-CAPS). Typed with a selection in the editor, the selected text prefills Find; Enter in Find = Replace first, Enter in Replace = Replace all's first (arming) click.

Saved-text replacements behave like a manual edit per changed episode: `rememberVersion(sc, 'before find & replace: "…" → "…"')`, `processed=false`, continuity stamp deleted, `summary` cleared, and `atmosphere`/`locationAtEnd` cleared only when they contain the find text; titles are never touched. While an episode is open in the editor, replacements for *that* episode apply to the draft (`ui.editDraft` + textarea, still needing Save — which then versions as usual); other episodes in chapter/novel scope save immediately. Busy-gated like other mutations (`frReplaceFirst`/`frReplaceAll` are exclusive actions, and the modal refuses to open while busy). Rebuilt memory is the writer's call afterwards (Reprocess / Memory rebuild).

## Scene version history

Each scene keeps its last ~12 previous texts in `scene.versions[]` (`{ text, at, note }`). Versions
are pushed before a regenerate, before a revision, and before a restore. In the reader's scene tools
the **History (N)** button opens the modal (`App.openVersions`); each entry can be **Restore**d, and
the modal footer has a **Clear history** button (`App.clearVersions`) that empties `scene.versions`
after a confirmation. Clearing never touches the scene's current text — it only drops the saved
earlier versions.

## The storyteller's voice (`src/tts.js`, `src/tts/workerSrc.js`, `src/perform.js`)

The studio reads a scene aloud **entirely on the device** — no text is ever sent anywhere to be
spoken. By default a **single storyteller voice reads the whole scene** (narration, action and every
character's dialogue alike), it leans on the words that matter, highlights the sentence being spoken
in the reader, and can render a whole scene to a WAV "audiobook".

**Voice modes (`settings.tts.voices`, `VOICE_MODES` in `perform.js`).** `single` is the default and
the one most writers want: choose a voice in the studio and it reads every line, so a character's
gender never re-casts the voice mid-scene. `gender` gives one voice to the women and one to the men
(`femaleVoice`/`maleVoice`); `character` keeps a distinct voice per character (the old behaviour,
driven by `castFor()` + `autoCast()`). `buildPerformance` takes the mode and resolves the voice once
per line through `voiceFor(speaker)`; `warmVoice()` warms only the voices the mode can actually use
(one pack in `single`, not one per character). The studio hides the irrelevant controls — the
per-character cast table appears only in `character` mode, the two gender voices only in `gender`.

**Engine.** Kokoro-82M (`onnx-community/Kokoro-82M-v1.0-ONNX`) through `kokoro-js`, run in a
module worker created from a Blob URL. The import is jsDelivr's `+esm` bundle, NOT esm.sh: kokoro-js's voice loader branches on `fs/promises` having a `readFile`, and esm.sh's unenv polyfill has one that only throws (`[unenv] fs.readFile is not implemented yet!`), so every synthesis through esm.sh dies at voice loading; jsDelivr's bundle stubs `fs` without `readFile`, so it takes the fetch/Cache-API branch and works (verified live for multiple voices). Do not "fix" the import back to esm.sh. The worker source lives in `src/tts/workerSrc.js` as the
string `WORKER_SRC` and is therefore **not** parsed as normal JS — **never put a backtick or `${`
in it**, or the whole module dies. The engine picks WebGPU + fp32 when available (≈0.9× realtime on
this hardware), falls back to wasm/q8, and finally to the device's own voices via the Web Speech
API. In GPU-less contexts (the editor preview included) `navigator.gpu` exists but no adapter
does, so the WebGPU attempt fails with ONNX's `no available backend found. ERR: [webgpu] Error:
Failed to get GPU adapter…` and the wasm attempt fails there too — playback then uses system
voices and the player shows `device voice` (the raw error stays in `state.err`/console; a failed
attempt's warning note is cleared once a later backend becomes ready or synthesis warms). The user-facing knob is `settings.tts.engine` (`auto` | `neural` | `system`). `pickSystemVoice()`
matches the device's English voices by name for the gender the segment asks for; when it finds no
voice of that gender it now takes any voice that is *not* explicitly named as the opposite gender
rather than `all[0]` — on a device whose English voice list starts with a man, that fallback read the
heroine in a male voice.

**Precision (`settings.tts.quality`).** `precise` (default) renders WebGPU weights in fp32;
`fast` uses fp16. This is not a cosmetic choice — **fp16 on the WebGPU backend synthesises with a
broadband fizz/hiss**. Measured on the same sentence at 24 kHz: fp16 band power 0–1 kHz 0.60,
1–2 kHz 0.11, 2–4 kHz 0.05, **4–6 kHz 0.18** (spectral centroid ≈2 kHz) versus fp32 0–1 kHz 0.90,
4–6 kHz 0.010 (centroid ≈850 Hz) — i.e. ~17% of fp16's output power sits in a 2 kHz-wide band
above the formants, heard as a grainy, stringy buzz on every line, and fp16 also runs ~1.6× hotter
(rms 0.1254 vs 0.077, peak 2.05 vs 0.71). fp32 costs ~1.45× the render time (RTF 0.92 vs 0.63
measured) — still faster than realtime. A `vision` check of a stacked spectrogram confirmed it:
the fp16 panel was a broadband fuzzy texture obscuring the harmonic stripes; the fp32 panel was
clean speech. **Keep fp32 as the default and treat fp16 as an explicit user trade-off.** Switching
precision tears the worker down, drops the PCM memo and the prepared timeline, and reloads — the
old-precision audio must never be played back against the new setting.

**Warm-up.** `warmVoice(novel)` (called by `App.openNovel`) tells the worker to start the model and
to fetch every voice the novel will use — one pack in the default `single` mode, two in `gender`,
one per character in `character`. Voice packs are `voices/<id>.bin` from the HF repo, cached
in the Cache API store **`kokoro-voices`**. This is what makes pressing ▶ feel instant instead of
waiting for a cold model. The worker caches the packs FIRST, then test-synthesises one plain sentence ("The voice is ready.") twice; a failure clears `warmP` so the next warm retries instead of caching the failure forever, and the main thread clears a stale "warm-up synthesis failed" note on the next successful synthesis (`tts.js` "warmed" handler).

**Worker protocol.** client → `{t:"init" | "warm", voices | "render", jobId, segs | "cancel",
jobId}`; worker → `{t:"state",phase,...}` | `progress` | `warmed` | `warmdone` | `seg` (echoes the
payload it rendered so the memo key can't be mis-attributed) | `segfail` | `jobend` | `fatal`.
`seg`/`segfail`/`jobend` are handled by `tick()`, the single scheduler step.

**Playback.** `speak(segments)` flattens `perform.js` output into a segment list, then a single
`tick()` (every 150 ms) keeps ~9 s of audio scheduled ahead (`TARGET_AHEAD`) and schedules buffers
back-to-back on an `AudioContext` by *absolute time*, so pauses land exactly where the direction
asks and nothing clicks. Playback only starts once ≥1.1 s is ready (`MIN_START`) — before that the
transport shows "preparing the voice…". Synthesised PCM is memoized by `voice|speed|text`
(`MEMO_LIMIT` = 45 min of audio, oldest dropped first), which is what makes seeking, replaying and
re-exports instant. If the model is still downloading, the status line shows `loading the voice
model N%`.

**Loudness (do not remove).** Kokoro's raw output is **hot and uneven** — measured on this build, a
one-word line (`"Let them hear you."`) peaks at **2.1× full scale** while a long sentence sits near
1.1×, and raw RMS varies ~4.4 dB across a scene. Feeding that through the performance layer's gains
(up to ~1.3) clips hard at the output device, which is audible as a harsh buzz / "sharpness" that is
worst on exactly the short, loud, emphatic lines. So `levelPcm()` matches every freshly rendered clip
to one speech loudness (`TARGET_RMS` ≈ -20 dBFS, boost capped at 3×), and `shaped()` soft-limits it
with a tanh knee (`LIMIT_T`/`LIMIT_L`) so peaks asymptote below the device ceiling; the per-segment
`gain` is then applied on top, which is what keeps the emphasis audible without distortion. Measured
after the fix: per-segment output RMS spread 1.4 dB, peaks ≤ 0.78, **zero** clipped samples.
`ensureAudioCtx()` also wires the mix through a brickwall-ish `DynamicsCompressor` as a safety net.
Both `levelPcm` and `shaped` live in `tts.js` and are applied at `memoize()` time, so playback, the
memo, seeking and the WAV export all get the same, already-safe audio.

**This is not the same problem as the fp16 fizz.** Levels and precision are independent: a render
can be perfectly levelled (zero clipped samples) and *still* sound "stringy" purely because the
WebGPU fp16 weights produced the buzz above. If the user reports an abnormal timbre after a level
fix, check `state.dtype` and the 4–6 kHz band power before touching `levelPcm` again.

**Direction** (`perform.js`). `buildPerformance(markedText, {characters, cast, narrator, mode,
maleVoice, femaleVoice, rate, emphasis, notes, pov})` turns marked prose into segments. `mode` picks
how many voices read the scene (see "Voice modes" above) and each spoken line's voice comes from
`voiceFor(speaker)`: the narrator in `single`, `maleVoice`/`femaleVoice` by `speaker.gender` in
`gender`, and `cast[speaker.id]` → `autoCast()` in `character` (a hand-picked
`settings.tts.cast[id]` always wins there). The narrator is `settings.tts.narrator` (default
`af_heart`). `notes` is the AI director pass: a map from **sentence index** to
`{speaker, emotion, pace, pause, hit[]}`.

Who a line belongs to is decided by the director's `speaker` first, then by the line's own
attribution. That attribution is a speech tag **found by position, not by order**: `lineTag()` /
`localTag()` pick the tag sitting *by the quotation marks* (a tag that follows a quotation beats one
that only precedes it, nearest wins, and a tag inside a quotation is somebody's spoken words and is
ignored) — so "«Mine,» Xavier said, and I laughed." is Xavier's line, not the POV's. `lineTag()` also
looks at the sentence *after* the quote, because the marks close a sentence: "«What is this?» I
whispered, the words barely escaping my lips." puts the tag in the next sentence, and missing it was
why that line was read in a man's voice. `lastTag()` (the last tag in a stretch of plain prose) is
only used for the narration *after the previous spoken line*, where the mark positions are gone. A
first-person tag ("…," I said / I whispered / I lied) resolves to `pov`, the novel's viewpoint
character, and it **outranks the director's note** — it is written down, where the note is a
judgement call. Otherwise the narration since the last line is read in order: a speech tag there
names the speaker, then — in a first-person novel — the viewpoint's own action immediately before
the quote is the viewpoint speaking ("I leaned back against the wall and looked him in the eye.
«Then ask me, Xavier.»"), then a bare name mention, subject pronouns (`he`/`she` only — possessives
like "his" usually belong to somebody else in the same sentence), and finally whoever spoke last.
Getting this wrong is audible: the wrong voice takes the line.

Three details exist purely because that fallback was audible-bad:
- **The `SAY` verb list must cover the verbs the prose actually uses.** A missing one is not a
  cosmetic gap: "«I was doing just fine,» I lied," was unresolvable because `lied` was not in the
  list, so the tag was never seen and a male character's voice took the heroine's line. Anything
  from *lied* to *chuckled*, *grunted*, *pleaded*, *scoffed* or *muttered* has to be there.
- **The previous line's tag must not attribute the next line.** A quotation is often split into
  several sentences ("…breathtaking, Lisa." / "Truly,") with the tag in one of its own ("he said, his
  voice an easy slide."), so the fallback window starts *after the previous line's attribution tail*
  (`isAttributionTail`) rather than at a fixed two sentences back. Before that fix,
  "«I'm not here for you, Xavier.»" was read in Xavier's voice because "Xavier murmured" had tagged
  his own line a moment earlier — measured on a real scene, the undirected attribution went from 6
  wrong of 29 dialogue lines to 0.
- **A bare pronoun tag looks back for a name before it guesses.** "«You look like you've seen a
  ghost,» he said" names nobody in its own sentence, so `resolveFrom` searches the narration of the
  last `PRIOR_SENTENCES` (8) sentences for the most recently *named* character of that gender before
  falling back to the cast guess (`pickFrom`, which is little better than a coin flip). The lookback
  is recency-weighted (`lastMentioned` takes the latest mention) and bounded, so someone who was
  named and then left the page cannot outweigh who is actually here.

**One clip per sentence, not per clause (do not reintroduce clause-level splitting).** Kokoro
re-synthesises every clip independently, so its intonation restarts at each clip boundary, and a
sentence cut into comma-clips comes back as several little statements, each with its own
statement-final fall — the single biggest reason a synthetic read sounds synthetic. `phraseGroups()`
therefore keeps a run **whole** (`CLIP_MAX` = 46 words is never broken; a longer run is split only at
a comma near `CLIP_WORDS` = 34, i.e. where a breath would fall) and leaves commas to the model, which
handles them the way a reader does: a breath inside one arc. A whole-clause lean then still lands:
`savoryHits()` counts the charged words (TIER1/TIER2 + the director's `hit[]`) in the clip and
`LEAN` in `perform.js` slows the **whole clip** a little and frames it with a real beat of silence
(−5.5% speed, +5% gain, +95 ms before, +175 ms after, all scaled by the emphasis level). The lean is
**time, not timbre** — an earlier version bent the pitch (−22 cents) and that detunes the words
themselves, one of the clearest "this is a machine" tells. `mergeShortChunks()` folds any 1–2 word
fragment into a neighbouring same-speaker clip (`MIN_CHUNK_WORDS` = 3, moans excluded) so no clip is
ever a lone over-articulated word. `**marked**` beats always lean (floor 0.6), the blunt vocabulary
only at the user's emphasis level. Per-sentence emotion/pace colour **every** clip of the line
identically (so nothing wobbles between the clauses of one sentence), and the emotion's `gap` and the
director's `pause` are added **once, to the line's first clip**. `schedule()` in `tts.js` fades every
clip in/out (`FADE` = 20 ms) and overlaps each join by that fade, so clips that differ in
speed/pitch cross-fade instead of butting together.

**Naturalness levers (all in `perform.js` unless noted; all deterministic via `hash32`/`sway` so a
re-read, a seek and the exported WAV are byte-identical to what was heard).** Sameness is the tell,
so no two sentences are delivered alike:

- **Register drift** — `pitchDrift` is a mean-reverting random walk (step `sway(text,"p") × 16`,
  `× 0.6` back toward zero, clamped ±34 cents), added as `pitch += pitchDrift × (dialogue 1.25 /
  narration·action 1 / moan 0.5)`. A real reader's baseline drifts gradually and returns; a read that
  sits on one note for a paragraph — or teleports between lines — is instantly recognisable as
  synthetic. Kept to tens of cents because the bend is a resample and a large one would move the
  formants (a lie about who is speaking).
- **Tempo/level sway** — ±2.5% speed, ±5% gain per sentence, plus ±1.2% per clip, so a long line
  accelerates and eases like speech rather than a metronome.
- **Paragraph arc** — the first sentence of a paragraph lifts off (1.012×), the last lands (0.975×,
  +60 ms).
- **Pause wobble** — the closing beat (para 560 / line 320 / mid 200 ms, +6 ms per word past six,
  +220 for a trailing `…`, +40 for dialogue) gets ±55 ms of deterministic sway, floored at 90 ms.
- **Tag rule** — a ≤4-word stretch of non-dialogue is connective tissue ("she breathed", "not yet")
  and is said faster and quieter (1.05×, 0.93×) with a shorter beat.
- **Emotion and pace from the director** — the AI director's `emotion`/`pace` note colours every
  chunk of the line the same way, so the change is felt across the line rather than as a jolt between
  clauses. The register bend keeps the director's own value, because the bend is a resample and
  stacking it is what makes a voice stop sounding like a person. There is no note when the director
  pass has not run, but the emphasis lean and the moan rules still shape a raw read.
- **Unified dialogue delivery (optional A/B, `settings.tts.unifiedDialogue`, default off)** — by
  default dialogue has its own `BASE` delivery plus ×1.25 pitch-drift and ×0.14 pace scaling, which
  listeners can hear as the accent/timbre shifting for a spoken line and returning for narration.
  With the Voice-studio checkbox on, dialogue chunks use the narration `BASE` and the same drift/
  pace/gap rules as other text; content-based colouring (director emotion, sway, lean, moan) is
  unchanged, since it already applies to every kind of text. `buildPerformance` takes this as
  `unifiedDialogue`.
- **Whole-line utterances read as sounds, not sentences** — `MOAN_RE`/`UTTERANCE_RE`/`isMoan()` treat
  a line that is *entirely* one of them ("Yes…", "Please.", "More.", "oh god", "Ahhh…") as a moan
  (slow, low, savoured) rather than an ordinary statement, and a single drawn-out syllable ("Mmmm…")
  likewise. Prose that merely contains "more" or "deeper" is untouched.
- **An ellipsis mid-sentence is a breath, not a sentence end or a drawl** — `splitLineSentences`
  (`prose.js`) no longer ends a sentence at a `...`/`..`/`…` run when the words after it continue
  the same stretch (a lowercase continuation, or any continuation while a dialogue/narration mark
  is open); an ellipsis before a closing mark (`«Yes...» she said`) or a capitalised new sentence
  in plain prose still ends it. `ttsText` (`perform.js`) also speaks an ellipsis as a comma rather
  than feeding `…` to the model — inside a clip, `…` makes the model lengthen the preceding vowel
  (a lone `yes…` clip came back as a drawn-out "eeerr-yes…", and the fragment it was split into
  additionally took the slow moan delivery and a ~340 ms beat, heard as "yes… —wait— oh god, yes");
  a sentence-final trailing-off is carried by the +220 ms beat instead. Because sentence indices
  after a mid-sentence ellipsis shift by one against the older segmentation, AI-director notes
  saved before this change can sit one sentence off downstream of such a point — re-direct that
  episode if the direction sounds shifted.
- **Silence trimming + partial loudness match** (`tts.js`) — `trimSilence()` (threshold 0.004 ≈
  −48 dBFS, 20 ms pad) removes Kokoro's own inconsistent leading/trailing silence so the only pauses
  heard are the directed ones; `levelPcm()` matches each clip only *part* of the way to a common RMS
  (`MATCH_CURVE` = 0.6 ≈ a gentle 2.5:1 compressor), so the performance keeps its own loud/soft
  shape instead of every clip arriving at one level.
- **Timeline** — `estDuration()` uses the measured Kokoro rate (`wps` = 3.55) so the
  progress bar and seeking track the audio; `updateFromClock()` interpolates `state.elapsed` across
  the segment it is inside rather than jumping a whole segment at a time, so the read-out moves
  smoothly and actually reaches the end of the scene.

Verify a change here by dumping `buildPerformance(...).segments` and checking there are no
sub-3-word clips (moans aside), no mid-clause `gapBefore` above ~100 ms, that the pitch varies
sentence to sentence, and that the speed/pitch deltas *within one sentence* stay small.

**Room tone** (`tts.js`). A voice recorded in a real room is never dry, and total dryness is a big
part of why synthesised speech sounds synthesised — every line hangs in a vacuum and the beats
between lines are digital silence, which no real recording has. `applyRoom()` is a short (0.5 s),
dark (`ROOM_DAMP` 0.32), close room: `ROOM_COMBS` (8 parallel combs) → `ROOM_ALLPASS` (4 allpass
diffuser), `wet = room × 0.6`, `fb = 0.32 + room × 0.14`. It is defined **once** and used two ways so
playback and export are the same sound: playback puts a `ConvolverNode` (with `normalize = false`,
fed the impulse response of `applyRoom`, i.e. `roomIr()`) between the mix and the limiter; the export
runs `applyRoom()` directly. `setRoom()` / `settings.tts.room` (default **0.35**, 0 = dry) is the
"Room — how close the storyteller sits" slider in the voice studio (`App.voiceSet('room', …)`).
Measured effect at 0.35: speech frames ±0.02 dB (no mud), the quiet-frame floor up ~10 dB, exactly-
zero samples 12.7% → 5.2%, peak unchanged (~0.72).



**The AI director pass.** `annotatePerformance()` (`generate.js`) sends sentence-numbered lines
through `buildPerformancePrompt()` (`prompt.js`) in chunks of 36 and returns validated notes;
`queuePerformance()` runs it **in the background during playback** so it never delays the voice, then
saves it onto the scene as `scene.perf = {hash, len, notes, at, v}`. `getPerformance()` only returns the
notes while the prose they were made from is still a **prefix** of the current scene text
(`textHash`), so editing/regenerating silently invalidates stale direction, while **↳ Continue**
keeps the direction for the part already read.

A chunk that comes back **short** is the other half of the wrong-voice problem: the backend stalls
mid-stream often, and a response that covers 21 of 36 lines still scores over half and is accepted —
leaving a run of lines with no direction at all, which is precisely where the guessing fallback
takes over and a wrong voice can take a line. So after each chunk `annotatePerformance` collects the
line indices that came back empty and asks **once more, for only those lines** (`buildPerformancePrompt`
takes a `nums` array so the re-ask keeps the original line numbers; `collect()` refuses any index that
is not in the batch). The gap call is skipped when the chunk was complete, so the common path costs
nothing.

The prompt also spells out the `« »` convention (only « » lines are spoken, everything else gets
`"speaker": ""`, and a first-person tag belongs to the viewpoint character) because the director's
own `speaker` value outranks everything else, so a wrong one is heard directly.

The prompt numbers lines **from one**, so the model's `"i"` is one greater than the sentence index;
`annotatePerformance` subtracts one before storing. Getting that wrong (as v1 did) shifts every
note onto the *next* sentence, which is heard as a character speaking with the previous speaker's
voice — `migratePerformances()` (`store.js`, called from `loadNovel`) slides v1 notes back into
place so old scenes are repaired instead of re-directed. Any other change to how notes are keyed
needs the same treatment plus a `PERF_VERSION` bump.

**The transport bar.** `#player` (in `index.html`, between `#main` and `#dock`) is rendered by
`renderPlayer()`/`updatePlayer()` from the subscribed TTS state: play/pause, prev/next sentence, a
now-line, a click-to-scrub track, elapsed/duration, a small engine/RTF/`directed` status, a 🎙 Voice
button and stop. It is hidden unless the studio is open on a scene with text and the storyteller is
enabled. `renderStage()` wraps every sentence in `span.tts-s[data-i]` when reading is on; a click on
any sentence seeks there (`App.ttsPlayFromSentence`), and `highlightSpeaking()` marks and keeps the
spoken sentence in view. **After any stage re-render `ui._hl` is nulled and re-found**, because the
old node is gone.

**Export.** `exportWav()` renders the whole scene through the memo into a 16-bit 24 kHz mono WAV and
downloads it. Pace/pause gaps are baked in, and the export matches live playback rather than the
plain voice: clips are joined with the same `FADE` crossfade, the playback pitch detune is applied by
hand with `resample()` (Catmull-Rom — a detune *is* a resample, so the saved audiobook keeps the low
register the moans are delivered in), and `applyRoom()` is run over the mixed signal so the room tone
is in the file. Anything new added to the playback graph must be mirrored here, or the download will
stop matching what was heard.

- Debugging gotcha: importing `src/tts.js` inside `page_eval` creates a **different module
  instance** than the one `ui.js` holds, so its state is empty. Drive it through `window.App.*`
  (`ttsSpeak`, `ttsStop`, `ttsStep`, `voicePreRender`, `voiceExport`, …) and read the DOM
  (`#plText`, `#plTime`, `.tts-s.speaking`) instead.
- The audio cannot be *heard* by the agent — verify structurally: engine RTF < 1, `#plTime`
  advancing, `.tts-s.speaking` stepping sentence by sentence, and a decoded non-silent WAV
  (`decodeAudioData` → peak/RMS). For timbre, band-power the decoded PCM: a healthy fp32 render
  keeps the 0–1 kHz band dominant (≈0.9 of the power) with only ~1% in 4–6 kHz; if the 4–6 kHz
  band balloons (≈0.18) the render came out of the fp16 path and is the "stringy" buzz, not a
  level problem. `TTS.getState().device/dtype` names the path that actually loaded.

## UI architecture

Shell: `#topbar` / `#main` (`#sidebar`, `#rzLeft`, `#stage`, `#rzRight`, `#panel`) / `#dock` /
`#statusbar`, plus `#drawerScrim`, `#modalRoot` and `#toast` outside `#app`, and `#seo-content` —
a static SEO/about section after `#app` (its content is plain HTML no code writes to; the page
scrolls to it below the 100dvh shell in Library mode, while `body.studio-open` — toggled by
`applyRails()` whenever a novel is open — hides it entirely and locks document scroll, so
writing-mode scrolling can never reach it — see the `#seo-content` block at the tail of
`styles.css`). Its **Explore Features** button (`#seoFeaturesBtn`, wired in `boot()`) opens
`App.openFeaturesPopup()` — the shared modal listing the studio's features, with the modal
header ✕, backdrop/Esc and a footer Close button — instead of navigating anywhere.

- **Rails.** `#sidebar` and `#panel` are collapsible (`App.toggleRail(which)`) and resizable by
  dragging `.resizer` (`#rzLeft`/`#rzRight`; arrow keys work too, double-click resets). Widths live
  in `ui.sidebarW`/`ui.panelW` → CSS vars `--sidebar-w`/`--panel-w`; collapsed state is the
  `hide-sidebar`/`hide-panel` classes on `#app`. The write-scene dock (`#dock`, the bottom "Next
  beat" panel) is likewise height-resizable by dragging `#rzDock` (the handle on its top edge;
  ↑/↓ keys, double-click resets to auto-height): `ui.dockH` (0 = auto, beat box auto-grows) →
  `--dock-h`, applied only >820px, with the beat box flex-filling a sized dock (`#app.dock-sized`;
  `grow()` stands down). The story page measure is `--reader-w: 1200px` — px, not rem: the platform
  root font-size is 10px, so rem widths render at ~⅝ of intent (the reader was 44rem = 440px).
  `.reader`/`.scene-tagrow`/`.scene-summary`/`.scene-footer`, the manuscript and scene editor
  sheets, the outline wrap, and the dock/player inners all share `--reader-w`, so the writing
  panels stay aligned with the prose; the focus-mode reader widens further to 1360px.
  `applyRails()` is the single place that decides
  between "collapsed rail" (>820px) and "off-canvas drawer" (≤820px, where the same topbar buttons
  call `App.toggleDrawer` instead).
- **Narrow desktop widths (821–1100px).** The rails are `flex: 0 1 auto` with `min-width`
  190px/230px and `max-width: var(--…-w)`, and `#stage` is `flex: 1 1 520px; min-width: 320px`.
  This is what keeps the reading column usable: with `flex: 0 0 auto` rails and a shrinkable stage,
  the stage collapsed to ~155px at 825px wide. Anything that removes `#stage`'s `min-width` or makes
  the rails non-shrinkable brings that bug back. The four `.tab`s use `flex: 1 1 0` + an ellipsized
  `.tab-label` (`.tabs` is `overflow: hidden`) so they can never push the page wider, and their icons
  are hidden in the 821–1010px band where there isn't room for icon + label.
- **Following the text while it is written.** `generateInto()` / `doRevise()` stream into `#sceneText`
  and keep the growing text in view — **but only while the reader is already at the bottom**
  (`stageAtBottom()`, `FOLLOW_SLACK` = 120px). The test is made *before* the new text is spliced in
  (appending moves the bottom, so measuring afterwards would read a scroll-up the writer never did).
  Scrolling up mid-write therefore just stays put, and scrolling back to the bottom resumes the
  follow — being dragged down every time you tried to re-read a sentence was the complaint. A full
  `renderAll()` rebuilds `.stage-scroll` and drops its scroll position, so the end of a write is
  bracketed by `stageSnap()` / `restoreStageScroll()` (bottom if it was following, exact `scrollTop`
  otherwise).
- **Form controls.** All themed fields are styled by one base rule in `styles.css` whose selector
  list **includes `input:not([type])`** — a bare `<input>` has no `type` attribute, so a bare
  `<input>` does *not* match `input[type="text"]` and silently falls back to browser-default (grey,
  square) styling. Same trap for `.num`: `input[type="number"]`'s `width: 100%` out-specifies
  `.num { width: 68px }`, hence the explicit `input.num` rule. `.btn` is `white-space: nowrap;
  flex: 0 0 auto` so labels never wrap inside a button (flex rows wrap instead). When adding markup,
  either give the input a `type` or rely on the `input:not([type])` rule, and re-check with a
  computed-style sweep for `border-top-left-radius === "0px"`.
- **Panel sections.** `section(key, title, body, {actions, icon})` renders an accordion
  `.panel-section`; the collapsed set is `ui.closed` (persisted as `settings.closedSections`,
  default `["memory-rebuild"]`). Existing keys: `dir-goal`, `dir-cast`, `dir-controls`, `dir-beats`,
  `dir-auto`, `cast-list`, `bible-view`, `mem-syn`, `mem-facts`, `mem-threads`, `mem-recaps`,
  `memory-rebuild`. `renderPanel()` preserves `.panel-scroll` scrollTop and is a full re-render —
  never hold references to panel DOM across renders.
- **Scene controls are per-scene.** `ui.director` is a scratch copy of the current scene's
  `scene.director` (location/time/mood/focus/pacing/heat/acts/avoid/notes) plus `scene.beat` and
  `scene.presentIds`. `loadDirector(sc)` loads it on scene switch, `syncDirector()` reads the dock +
  panel DOM back into it and persists, `persistDirector(withBeat)` writes it into the scene. Any
  action that changes the current scene **must** call `syncDirector()` before switching and
  `loadDirector()` after, or edits bleed between scenes. Panel fields are read back on the `#panel`
  `change` event (delegated in `boot()`). The dock beat is **kept after a successful write** (the
  used beat goes to `scene.draftBeat`/`ui.director.beat`) so it can be tweaked for Regenerate or
  reused for Continue, and `loadDirector` falls back to `scene.beat` for a written scene with no
  draft — reopening an episode shows the beat that wrote it (labelled as such in the dock). Clear
  empties it for a genuinely new next beat; typing a new beat on a written scene still stores a
  `draftBeat` that wins over that fallback.
- **Custom dropdowns.** `src/dropdown.js` `enhance(root)` wraps every `select:not([data-ddx])` in a
  `.dd` and hides the real `<select>` — so all existing `select.value` reads and `change`
  listeners keep working. Menus are appended to a `#ddLayer` portal with `position: fixed`, so they
  escape `.modal-body` scroll clipping and flip above the anchor when there's no room below.
  `openList({anchor, items, onPick, onToggle, search, ...})` is the generic widget. Menus never
  scroll the page on open (all focus is `preventScroll`, list reveal adjusts only `.dd-list`
  scrollTop); a scroll dismisses only when the anchor really moved in the viewport, and resize
  (rotation, URL bar, zoom, virtual keyboard) re-places the menu onto its anchor instead of
  closing it — mobile engines scroll/zoom/resize on search-box focus, which used to flash shut.
- **Tag pickers.** `tagPickerHtml({id, values, presets, placeholder, browseLabel})` renders chips +
  a free-text input + a "Browse…" multi-select, and syncs a hidden `<input id="…">` so all existing
  `$("id").value` reads still work. Used for the bible kinks/limits, the new-novel kinks, and the
  character persona kinks/limits.
- **Mobile.** ≤820px: rails become fixed off-canvas drawers over `#drawerScrim`, `.resizer`/`#rzDock` are
  hidden (the dock keeps its compact auto height there), `.tb-wide` tools collapse into the `⋯` menu (responsive ≤820, 1000, 1180 breakpoints;
  ≤560 makes modals full-screen and hides the brand text). The dock is compacted at ≤820px — its
  header row must stay on **one** line (`.dock-hint` and `.dock-note` are hidden, the label
  ellipsizes) and the three action buttons share a single nowrap row; the beat textarea auto-grows
  to a phone cap (`grow()` in `ui.js`, ~112px at 844px tall / ~64px under 700px) and scrolls inside
  itself, `#dock` is capped at `min(220px, 30dvh)`, and **▾ Hide** / **✎ Beat** (`App.toggleDock`)
  lets the story take the whole screen. The viewbar and `.scene-tools` both stay single scrollable
  rows so the story pane keeps the majority of the viewport. Short landscape phones
  (height ≤500px at width >820, `#app.phone-short` via `isNarrowLayout()` in ui.js) mirror the
  drawer layout — width alone looked desktop and squeezed the stage/clipped tools; the in-page
  library search is force-shown there since the topbar one hides. Smartphone audit fixes (end of
  styles.css): every text field is ≥16px under `(max-width:820px), (pointer:coarse)` so iOS/WebKit
  never auto-zooms on focus (the general case of the dropdown flash-shut — programmatic focus in
  ui.js all goes through `focusNoScroll()`); ≥36–44px touch targets (`.btn`/`.icon-btn`/tabs/
  chips/player steppers/gallery/book edges, 20px checkboxes); `touch-action: manipulation` on
  controls, `pan-y pinch-zoom` on the book spread so swipes aren't browser-cancelled; safe-area
  insets on topbar/statusbar (its ResizeObserver reserve grows automatically)/modal-foot/
  full-screen sheets/drawers; `dvh` fallbacks where only `vh` was declared (modal/gallery/menu
  bottoms clipped under mobile URL bars); overscroll containment on modal/dropdown/gallery/results
  panes + document-level `overscroll-behavior-y: none`; `revealFocused()` scrolls only a focused
  field's own container above the keyboard when the visual viewport shrinks; number fields carry
  `inputmode="numeric"`; book mode needs height ≥560px for a two-page spread.
- **Focus mode.** `App.toggleFocus()` sets `ui.focusMode` (persisted as `settings.readerFocus`) and
  `applyRails()` puts `focus-mode` on `#app`, which hides both rails and their resizers and widens
  the reading column (`.reader.focus` widens the measure further, to 1360px). The dock stays visible so you can
  keep writing. Topbar button (`⛶`) on wide screens, and a `Focus mode` item in the `⋯` menu on
  phones.
- **Backups.** `App.doExport('json')` writes the whole novel record; `App.restoreBackup(event)`
  (library header **and** the export modal) reads a `.json` back and always imports a single-novel
  backup as a **new** novel with a fresh id — it normalises every field through the `create*()`
  constructors so older or hand-edited backups still load, and never overwrites existing data.
  `App.exportFullBackup()` writes a `{v:2, app:"novel-studio"}` bundle containing every novel
  (with gallery pixels), profile details, activity log and settings; restoring a bundle preserves
  novel ids with newest-wins by `updatedAt` and restores profile/activity only after an explicit
  confirmation.

## Profile, favorites & settings

The topbar avatar slot (both library and studio) opens a profile dropdown with **View profile**,
**Favorites**, **Activity & stats**, **Settings**, and a disabled community-login item; a settings
gear sits beside it in library mode. `applyPageHash`/`syncPageHash` in `ui.js` provide hash routes
`#profile` (tabs `overview` / `lists` / `stats`, e.g. `#profile/stats`) and `#settings`;
`App.openPage()` clears hash routing on returning to the library or a novel.

The profile page shows a selectable banner (`astral` / `ember` / `midnight`), overlapping avatar
(local photo upload re-encoded to a 256px square JPEG), display name, `@local-writer` handle, bio,
Edit profile / Menu / Share actions, favorite (starred) novels with a search box, and a Stats tab
rendered by `user-activity.js`: 30-day bars with previous-period comparison, streaks, weekday and
grouped recent activity, a library donut and 12 achievements. `recordActivity` logs local events
(visits, novels opened/created/deleted, episodes written/revised, images, exports, backups,
bookmarks, profile edits) into `ens_userActivity.v1`, capped at 2500 entries. Profile name, bio,
banner, joined date, bookmarks (`ens_bookmarks.v1`) and avatar all live in `localStorage` on this
device only — nothing is uploaded or synced. **Reset profile & activity** in Settings clears just
those keys and leaves novels and settings untouched.

The Settings page groups switches and selects (focus mode, font size, theme, read-aloud speed and
voices), backup controls and the reset action. All controls use `App.settingsSet`/`App.settingsSelect`
and persist through `S.saveSettings`/`S.saveTts`; custom `<select>`s are wrapped by
`src/dropdown.js` (`.dd`), which the settings CSS sizes explicitly.
Settings is reached from the profile dropdown's ⚙ item, not a separate home topbar button.

## Working notes

- **Never create test/demo content in the user's live data.** Do not write scenes, beats, chapters,
  memories, ledger facts or relationships into a novel just to exercise the app. When testing the UI,
  stub `root.generateText` (and/or operate on a throwaway novel the user did not name) rather than
  filling their studio with generated prose; if you must persist anything, revert it before finishing.
  The user's studio is theirs to start from scratch.
- All characters are 18+; the UI states this and the prompts enforce it.
- Chapter labels: auto-created chapters are titled `Chapter N`, so `chapterCustomTitle(ch)` returns
  `""` for a title that merely repeats the chapter's number (`Chapter 2`, `Ch 2`, `Chapter Two`) and
  the sidebar row / `.scene-crumb` fall back to the `Ch N` / `Chapter N` badge only. Otherwise the
  crumb reads "Chapter 2 · Chapter 2 · Scene 2/2". Word counts are always `toLocaleString()`-ed.
- **Imagery — the built-in `text-to-image-plugin` only.** Portraits and episode illustrations are
  painted by `paintImage()` (`generate.js`), which passes the prompt plus the mode's style suffix,
  default negative prompt, guidance scale and one of the plugin's four resolutions. All of that
  per-mode tuning lives in `IMAGE_STYLES` (`presets.js`): `suffix` (quality/style tags + the
  "no text" guard, appended to every scene/explicit prompt), `dressedSuffix` (the same for a
  non-explicit portrait in an erotic novel), `negative`, `guidance` (8 general / 8 dark / 10
  erotic), `portrait` (512x768) and `scene` (768x512). Tweaking the look = editing that table.
  A saved/custom negative is **merged** with the mode default (`mergeNegatives` in `generate.js`,
  deduped) rather than replacing it, so an AI-written short list never loses the anatomy/count
  defect terms (extra people, merged bodies, deformed face…).
  **Seed lock:** a saved prompt may carry `seed` (null = random every paint — the default, so
  Repaint still varies). `paintImage` sends a locked seed embedded in the prompt string as
  `(seed:::N)` — the one form the plugin reliably honours (a plain `seed` option number is read
  as `.evaluateItem` and evaporates; verified live: same seed+prompt+size+guidance reproduces the
  same composition, minor pixel noise aside). The prompt studio's Seed box + 🎲 button set it;
  after a Test paint the note names the seed that random paint landed on (`getLastPaint().seed`,
  from `result.inputs.seed`) so it can be typed in and locked. Editing the prompt under a locked
  seed refines that exact composition instead of re-rolling a new person/scene.
  Prompts are made three ways, in precedence order:
  1. **Saved prompt** — `scene.illustrationPrompt` / `character.portraitPrompt`, stored as
     `{ text, negative, size, by, seed }` (`by: "ai" | "manual"`; normalised by `normalizeImagePrompt`).
     Used as-is by `generateSceneIllustration(scene, novel, override)` / `generatePortrait`.
  2. **AI-written** — `composeScenePrompt(scene, novel, {size})` reads the episode (plain text via
     `stripProse`; over 8k chars it keeps the opening AND the ending — `episodeExcerpt` — since the
     decisive moment is usually the climax, not the setup), the bible, the director's beat/location/
     mood/purpose, any World Bible entries the episode touches (`relevantWorldBlock`), and the cast
     sheet incl. current physical/emotional state, picks the single most decisive frozen frame and
     writes the prompt (`buildSceneImagePromptPrompt`): never names (people are described by visible
     appearance, adult age first; any name that slips through is scrubbed afterwards by
     `scrubImageNames`), a **count lock** ("exactly two people in frame, no one else") with a
     position/action/hands/gaze per person and contrast anchors for similar-looking people, composed
     for the target aspect (`imageAspectLine` — a landscape frame is never handed a tall full-body
     stack), era-true clothing/props, a silent 5-point self-check (count, sheet match, clothed/nude,
     no invented props, hands/gaze) before output, tag-ordered most-important-first, only what
     the text establishes, explicit literal wording for erotic scenes, non-erotic discipline for
     Dark novels, rating-limited for general. `composePortraitPrompt(character, novel, {explicit, size})`
     does the same from the character sheet (`buildPortraitImagePromptPrompt`). Both ask for JSON
     `{prompt, negative, focus?}` via `callJson`, clean the reply (`cleanAiPrompt`) and return
     `null` on failure — callers then fall back to:
  3. **Deterministic** — `buildSceneIllustrationPrompt` (beat with character names swapped for
     gender words, present cast looks + clothing, location/era; count + left/right position lock for
     two-person frames, per-person tag budgets so the total cap can't eat the beat on multi-person
     scenes) and `buildPortraitPrompt`
     (`lookTags`: "adult woman, 29 years old", build, hair/eyes/skin with nouns, face, marks
     (scars/tattoos) in both variants; explicit =
     nude + the anatomy sheet's own words). Bare colour fields become "green eyes" / "pale skin".
  **Illustrate flow** (`App.illustrateScene`): no saved prompt → `composeScenePrompt` (stored on the
  scene with `by: "ai"`) → paint 768x512 → `scene.illustration`. Repaint reuses the saved prompt
  without another AI call. **Prompt studio** (`App.openPromptStudio("scene"|"portrait", charId)` —
  the ✎ Prompt button in `.scene-tools`, under the illustration caption and beside ✨ AI portrait):
  edit the prompt / negative / size / seed (blank = random; 🎲 fills a random seed), ✦ Write with AI (`App.psWriteAI`), 🖼 Test paint
  (`G.testPaintPrompt`, scratch image never saved), Save & paint (`App.psApply` → stores then runs
  Illustrate / AI portrait) and ↺ Reset to auto (`App.psReset`). `psExplicit()` mirrors the
  character editor's "generate explicit / nude" checkbox. Images are stored in the novel record
  (data URLs); nothing leaves the device except the plugin calls. Portraits may still be uploaded
  by the user instead.
  **Repaint attempts (session only):** every successful paint pushes onto `ui.attempts["sc:<id>"]`
  or `ui.attempts["char:<id>"]` — the last 3 images (`ATTEMPT_MAX`, `pushAttempt`, in `ui.js`). The
  first paint of a session seeds the list with the image already saved, so the previous picture can
  be restored. `attemptsStrip()` renders clickable thumbnails (only when there are 2+) beside the
  episode illustration and under the portrait buttons; `App.pickAttempt(key, i)` makes one current
  (scenes save immediately; portraits become the pending portrait until Save). Never written to the
  novel record, gone on reload. Remove illustration / Remove portrait clears that list.
  **Failure handling (`generate.js` → `paintOnce` / `paintImage`):** errors carry `.paintKind` —
  `"network"` (plugin unreachable / timeout), `"refused"` (the image model declined the prompt) or
  `"error"` (anything else) — and the UI turns them into plain text via `paintFailNote()` (Illustrate,
  AI portrait, Test paint). A likely refusal gets ONE automatic retry with `softenPrompt()`: crude
  anatomy words swapped for clinical ones, "explicit"/"uncensored"/"nude" dropped from prompt and
  suffix, composition/negative/guidance/resolution unchanged; if nothing can be softened it doesn't
  retry. `getLastPaint()` = `{ prompt, softened, seed }` tells the UI a softened variant was painted (a
  toast, or a note in Test paint) and which seed a random paint used (so it can be locked in the
  studio). No retry loops.
- **Photo → appearance autofill.** Uploading a portrait in the character editor immediately runs
  `analyzeCharacterPhoto()` (`generate.js`) → `buildAppearanceFromPhotoPrompt()` (`prompt.js`), which
  sends the image to the vision-capable `generateText` as an instruction **array** (`[text, blob]` —
  one Blob max, and the plugin rejects anything it can't re-encode under 250KB, hence
  `photoBlobForVision()`: canvas → 768px → JPEG 0.86/0.72 before sending). The returned
  `{appearance, anatomy, notes}` JSON is merged into the *form fields* by
  `applyAppearanceFromPhoto(data, overwrite)` — the promise resolves with the fields filled but
  **nothing is saved until the user hits Save character**, and fields that already have text are kept
  unless the “replace what I've written” checkbox is ticked. The prompt tells the model to describe
  only what the photo shows (leaving hidden fields empty, never stating age/ethnicity) and to
  *suggest* voice/scent, which a still image cannot show. `window.__pendingPortrait` (data URL) /
  `window.__pendingPortraitBlob` (File) hold the pending image; the action is also exposed as the
  🔎 Fill appearance button for re-running on an existing/generated portrait.
- **Cast picture gallery.** Each character has a local album: metadata in `character.gallery[]`,
  pixels in the `ens_gallery` kv folder (`src/gallery.js`). Open it from the cast card (portrait,
  badge, or ▦) or the editor's `▦ Picture gallery (N)` button; add pics with the file picker,
  drag-and-drop onto the overlay, or Ctrl+V paste into it. Every pic is re-encoded by
  `processImage()` (WebP 0.82, JPEG fallback; full ≤1600px + a ≤320px thumb) and deduped by an
  FNV-1a `hash`, so re-adding the same file is a no-op ("already here"). ★ writes a pic into the
  portrait slot through `window.__pendingPortrait` (so it only commits on Save), and both uploads and
  AI portraits are auto-filed via `galCapture(..., "uploaded"|"generated")`. Deleting a character or
  novel `GAL.removeMany()`s that character's pics.
  - The overlay is its own `body`-level layer (`.gal-overlay`, z-index 200), **not** `#modalRoot`,
    precisely so it can open on top of the character editor and hand a pic back to the portrait slot.
    `modalKeys` returns early while `galState` is set, so Escape/←/→ belong to the gallery.
  - A brand-new character has no id yet, so `galCapture` queues into `window.__pendingGallery` and
    `App.saveCharacter` flushes it. `galPortraitSource(c)` only trusts `window.__pendingPortrait` when
    `window.__pendingPortraitChar === c.id` *and* `#portraitFrame` exists — otherwise a stale pending
    portrait from a different character leaks into the gallery's "add current portrait".
  - Thumbnails must **not** be `loading="lazy"`: the editor preview document is `hidden`, so lazy
    images never load. Counts shown outside the overlay (cast-card `.cc-count`, the ▦ titles, the
    editor button) are patched in place by `refreshGalCounts()`, called from `renderGallery()`.
  - JSON backup: `buildBackup(novel)` embeds each pic as base64 (`data`/`tdata`) behind the export
    modal's opt-in checkbox, and `GAL.restore()` re-keys the pixels on import — metas whose
    bytes are missing are dropped and reported. The plain md/txt/html exports never include pictures.
- Verify changes with `page_eval` (`root.kv.ens_novels.get(id)` for state) and `page_refresh` for
  console/`perchanceErrors`. Scene generation takes 1–5 minutes under a stalling backend — use a
  large `timeoutMs` and a stubbed `root.generateText` when testing UI plumbing rather than prose.
- Entry points in the app: `window.App.*` (see `ui.js`); state lives in the module closure with
  `S` (store) / `G` (generate) / `P` (prompt) / `X` (export). `ui` is on `window`; `S`, `G`, `P`, `X`
  are **not** — from `page_eval` read `ui.novel` directly rather than calling store helpers.
- **Hero shader:** `.hero-gl-canvas` is an oversized decorative WebGL canvas
  (`top:-26%; height:152%`) inside `.library-hero` (`isolation:isolate`). Keep it
  `pointer-events:none` (pointer tracking is on `window` in `seo-anim.js`) so it can't intercept
  taps on the hero buttons. On ≤820px `.library-collapsed` uses normal block flow (no
  auto-margin centring). The hero is compacted at every width (plus an extra
  `@media (min-width:641px) and (max-height:680px)` trim) so its CTA row appears in the first
  screen even when embedded in a short iframe.
- **Screenshot gotcha:** in the editor preview the document is often `hidden`, which freezes
  compositor-driven CSS transitions/animations (transform, opacity) at their start values — a
  captured drawer/modal can look unopened. Inject
  `*{transition:none!important;animation:none!important}` *before* toggling the class, then capture.
- `modern-screenshot`'s `domToPng` works for captures (`snapshot.js` hangs). `vision` is unreliable
  on this app's screenshots (it invents widgets and misreads scrolled sub-trees) — verify layout with
  DOM truth instead: `getBoundingClientRect`, `scrollWidth - clientWidth`, `getComputedStyle`.
- Scene generation takes 1–5 minutes under a stalling backend — use a large `timeoutMs` and poll;
  don't run it inline in a short eval.
