# Specification — user's requirements

Reconstructed from the original brief and the follow-up decisions made while building. This is the
source of truth for what the app must do; update it whenever the user adds or changes a requirement.

## Core

- An **erotic novel writing studio** that writes **highly explicit, unfiltered pornographic prose**.
  No euphemism, no fade-to-black, no tasteful sanitising — anatomical and direct, informal register.
- The AI writes **a complete episode per generation**, not a fragment.
- The user **directs each episode with a raw "beat"** of roughly 50–100 words describing what
  physically and emotionally happens (who does what to whom, how it escalates, how it ends).
- **Intent gate**: every movement is classified **erotic** (present willing sex — full crude vocabulary and explicitness), **non-erotic** (no sex staged — the raw beat written in extended form, nothing invented), or **threat/mentioned-only** (blackmail, coercion, taunts, stolen videos — serious threat writing: the victim is never aroused/enjoying, described acts are not replayed erotically, crude words only in the threatener's dialogue, non-sexual climax). Heat/vocabulary settings are a ceiling for erotic movements, never a quota for the whole book. When in doubt: non-erotic/threat.
- **Natural narrative style**: plain, reader-oriented prose in every passage (erotic, non-erotic and threat alike) — no excessive sensory cataloguing, no overexplained emotions (dialogue/actions/decisions carry them), sparing metaphor/personification, ordinary actions and endings kept ordinary (no manufactured "resonant" closing images), and word counts reached by expanding dialogue/actions/reactions/decisions, never by descriptive padding. This never reduces explicitness where sex is staged and willing: acts are staged in sequence with plain anatomical words, just written plainly. Already-written episodes are left untouched; regenerate/revise to apply the style to them.
- **Episode length: 500–1500 words** each.
- **Chapters contain 5–20+ episodes.** **Max 10–17 chapters** per novel. (Bible defaults: 8 episodes per
  chapter, 17 chapters max, 500/1500 word episode bounds — all user-editable.)
- The user **defines the novel**: theme/premise, genre, tone, prose style, vocabulary level,
  explicitness level, pacing, focus/kinks, POV, tense, plus a novel "bible".
- **When the story unfolds (era anchor)**: every novel has a "When the story unfolds" Bible
  setting (`storyTime` + optional exact-time detail). **New novels default to present day** —
  the story unfolds now, in the reader's present (today's technology, prices, laws, media and
  speech; the current calendar year is resolved when prompts are built) — and the author can
  pick any other era instead (recent past, 20th century, historical, near/far future, a
  fantasy world's own era, or a custom time described in the detail box). The era line is
  carried by every writing/planning/extraction prompt, the character sheets, scene
  illustrations and the export headers, with a no-era-drift rule. Novels saved before this
  field existed are **not** forced to the present day: they keep the era their setting/prose
  already established ("established") until the author anchors one in the Bible editor.
- **Three independent axes (flavour / genre / progression)**: every novel carries a
  **writing flavour** (`bible.flavour`: **Closed-door** / **18+ Explicit** / **18+ Dark**),
  a **genre subject** (what the story is about) and a **story progression** (`bible.progression`:
  how the theme moves — none, corruption, survival, romance, mystery, revenge, redemption, …,
  reusing the arc-brainstormer shapes). The **flavour alone** decides how content is written and
  selects the prompt bible: Closed-door is the general non-erotic bible (rating All ages/Teen/
  Adult non-erotic, violence/language levels, sexual content never staged; no erotic settings,
  anatomy fields or intent gate); Explicit is the erotic bible with the intent gate (heat/
  vocabulary levels, kink presets, anatomy-aware continuity); Dark is the trauma-realist bible
  (rating fixed at Adult, violence/language levels, willing sex never staged, sexual violence
  written as crime/trauma — never erotic, never victim arousal). Genre never selects flavour:
  there is **one unified subject list** for every flavour (general subjects, erotic-romance
  subjects, and the dark adult subjects — sexual assault & survival, revenge-for-someone,
  sex-crime, sexual coercion/blackmail & mind-break, captivity, stalking/obsession,
  cult/institutional abuse, sex trafficking, exploitation, gangrape/predatory violence, war),
  each with a flavour-neutral subject note (what the subject tracks). So the same blackmail
  subject can be written Closed-door (thriller), Explicit + Corruption progression (threat →
  conditioning → voluntarily-seeking erotic stages, intent gate per movement), or Dark +
  Survival progression (trauma fiction): the flavour is the staging ceiling, the progression
  the trajectory inside it. Tones follow the flavour (closed list vs the merged adult list).
  Premise/theme/tropes/world-rules fields exist in every flavour. At creation the user picks
  General or 18+ (two-card gate), then the flavour (Closed is fixed for General; Explicit/Dark
  for 18+) and progression in step 2. Everything is **switchable in the Bible editor** (with a
  warning; chapters/episodes/cast kept; switching to an 18+ flavour raises every character to
  18+; the Dark flavour on save fixes the Adult rating and floors violence — never the genre;
  reopen the Bible to see that flavour's fields). The stored `mode` is derived from the flavour
  (closed→general, explicit/dark→erotic). Novels saved before the flavour field existed infer
  it once on load from their old mode/genre (general→Closed, dark-block genre→Dark, else
  Explicit), preserving their previous behaviour exactly, including novels from the short-lived
  separate "dark" mode. Each flavour group has its own accent colour (violet/gold for closed, violet-rose
  for the 18+ flavours). Every 18+ character is an adult.
- **Content opt-in (default experience)**: 18+ features are **off by default** so the
  public page needs no content warning. Until the user explicitly opts in on this device
  (`settings.adultFeatures`, `adultEnabled()` in `ui.js`), the default experience shows no
  erotic surfaces: neutral library subtitle, only the General create card, no 18+ filter
  chip, existing 18+ novels hidden from the library, no 18+ flavour option in the new-novel
  wizard or in a closed novel's Bible flavour select, and boot does not auto-open an 18+
  last novel. The library shows an "18+ features are off" banner whose button
  (`App.enableAdultFeatures`) opts in and persists the choice; opting in from elsewhere
  (wizard link, `openNewNovel('erotic')` guard modal, switching a novel to an 18+ flavour in the
  Bible) also turns it on. General (closed-door) novels are unaffected and fully usable without opt-in.
  `$meta` description/tags stay neutral (no nsfw/adult/erotica) for the same reason.
- **Continuity check**: one click audits the current episode against the Bible, cast states and
  story memory and reports contradictions with the smallest fix — report only, never a rewrite.
- **Outline + chapter planner**: an outline view of the whole novel (chapters, goals, episode
  purpose/present/word-count/status chips, episode reorder) and a planner that turns a chapter
  goal into editable episode beats (title, purpose, present cast, location, mood) appended to the
  chapter — beats only, prose still written episode by episode.
- **Arc brainstormer** (all novel types): the writer's multi-chapter thinking tool — pick an arc
  shape (corruption/mind-break, redemption, slow-burn romance, mystery, survival, power ascent,
  revenge, tragedy, identity, family fracture & repair, or a custom arc described in your own
  words), the focal character, the driving force, the starting stage, and chapter/episode
  counts, plus optional flavour and end state. The result — per-chapter stage, character turn,
  goal and editable beats with staging-intent hints — is reviewed before being appended as new
  chapters (existing chapters never touched).
- **World Bible**: structured locations, factions/peoples, items, world rules and glossary
  entries per novel, carried into every prompt as canon, editable by hand or suggested by the
  AI from what the story has already established (never invented). Generalized common-sense
  era/setting facts (e.g. mundane future technology) are pinned here as permanent canon so
  beats need not restate them in every scene; ledger facts alone are prompt-sliced.
- **Manuscript view**: read this chapter or the whole novel as one continuous document.
- **Book mode**: read the whole novel as a paginated book (a clean first page showing only the
  book title, genre and total chapters inside the frame design; chapter openings, episode
  headings, measured page-by-page flow, two-page spread on wide screens) in a full-screen overlay
  that dims the studio tools; leave only via the **Leave Book Mode** button or Esc. Page turns
  play the page-flip sound (`src/audio/page-flip.wav`) with a flipping-leaf animation of the
  same duration, started together so sound and page land in sync (spine pivot in phone mode
  too — never a centre card-flip — and the destination page never shows through early).
  Touch-swipe turning never triggers while text is being selected. Reading
  position is remembered per novel.
- **Public library (mixed catalogue; UI currently hidden behind `SHOW_PUBLIC_LIBRARY = false` in `src/ui.js`)**: the owner/generator editors can post any novel's prose
  (only the prose — no cast, notes or pictures) to a shared catalogue with general novels and an
  18+ shelf together, with All/General/18+ filters. Every visitor can browse and read general
  novels with no adult gate (including as a book). 18+ titles stay hidden/locked until the
  reader opts into 18+ features on the device and confirms they are 18+ for the session (adult
  opt-in + per-session confirm; a web page cannot verify age). Only proved generator editors can
  publish, update or unpublish listings; all other visitors are readers. The owner can update or
  unpublish a listing at any time.
- **Episode purpose** per episode (advance plot / character / action / revelation / …) shapes the
  episode in both modes; novels have an optional target word length shown as library progress.
- **POV: first person from a chosen protagonist (male or female), or third-person narrator.**
- **Erotic & Dark novels: all characters are adults (18+)** — hard rule, enforced in the UI and
  prompts (Dark fixes its rating at Adult as well). General novels: character ages follow the
  rating (all-ages/teen books may have young characters, kept age-appropriate).

## Characters

- **Persistent characters** with their own will: personality, desires, values, history/backstory,
  speech, kinks, limits, secrets.
- Each character has an editable **persona**, **appearance** (height, build, hair, eyes, skin,
  features, voice, scent, style) and **anatomy** (chest, genitals, ass, build, marks), plus a live
  **state** (location, clothing, physical, emotional).
- Characters build up **memories** as the novel progresses, and hold **relationships** with each other
  (type, attraction, tension, notes, evolving sexual history).
- **Character portraits**: generate with the image model *or* upload your own; both stored with the
  character.
- **Personal local picture gallery per character** ("where I can keep their pics"): a private album of
  pictures for each cast member — add by file picker, drag-and-drop, or paste; give each a caption;
  set any pic as the character's portrait with one click; download or reorder them; delete with
  confirm. Stored **only in this browser** (never uploaded), and optionally included in the JSON
  backup.

## Persistence & output

- **Local-only persistence** with a **manual export** escape hatch (Markdown, text, HTML, JSON backup). Personal novels are never uploaded to cloud storage automatically.
- Export formats: **Markdown, plain text, HTML, JSON** (JSON is the full backup, importable).

## Storyteller voice (read-aloud / audiobook)

- The episode is read **aloud on the device** (Kokoro-82M via `tts.js`); nothing is uploaded to be spoken.
- **One voice reads the whole episode — narration, action and every character's dialogue alike.** The
  reader picks a voice and it stays that voice line to line; a character's gender must never change
  the voice mid-episode. (An optional "Who speaks" setting also offers two voices, one for the women
  and one for the men, and a voice per character — but the default, and the requirement, is one.)
- The voice leans on the charged words, follows the sentence being spoken in the reader, and an episode
  can be rendered to a WAV audiobook.

## Director features (requested/agreed during the build)

- A **director dock**: raw beat, "Surprise me" beat suggestions, present-cast toggles, per-episode
  overrides (location, time, mood, emphasis, pacing, heat override, must-include/avoid/extra notes).
- **Episode entries in the chapter sidebar** show exactly: editable episode title (beat snippet until a
  title exists; ✎ pencil or the header title field; AI never overwrites a hand-set title) — plus an
  **“Opening Episode” tag** beside the title of each chapter's first episode (a derived tag, never part of
  the title text; it moves with the position on reorder/delete, and also appears in the episode header,
  Outline, Manuscript and the MD/TXT/HTML exports) — then
  `n words · remembered ✓`, then 3–5 atmosphere keywords describing the episode's mood. Title and
  atmosphere are AI-generated from the finished prose during memory extraction; pre-existing episodes
  are backfilled read-only (prose never regenerated) automatically on open (≤12 missing) or via the
  sidebar "✨ Titles & atmosphere" button.
- **Continue** an existing episode, **Regenerate** (keeping prior versions in an episode history), and
  **Revise** with a free-text instruction.
- **Find & replace** (`Ctrl/⌘+Alt+F`, scene tools / editor / ⋯ menu): live match counts and
  per-episode preview snippets across this episode, this chapter or the whole novel, click a result
  to jump in with the match selected, Replace first / Replace all (confirmed) with optional match-case
  and whole-word-only; every changed episode keeps a History version and loses its memory note.
- **Auto-write** several episodes in a row unattended.
- **Chapter recaps** and a running **novel synopsis**, plus a **memory/ledger** panel (facts and open
  threads) maintained automatically after each episode.
- **Collapsible chapters**: a ▾/▸ toggle on every chapter header (left sidebar tree, Outline cards,
  and Manuscript whole-novel scope) hides/shows that chapter's episodes — also its goal and ＋ episode
  button — while the header (title, episode/word counts) stays visible. State is per-session UI only
  (never stored in the novel record) and selecting a chapter/episode reopens its chapter.
- Episode **illustrations** on demand.
- Library of novels, dark/paper themes, adjustable reading font size.
- Responsive: usable on a phone (drawer layout) as well as desktop.

## Explicit non-goals / constraints

- No publishing or renaming of the generator by the assistant.
- No plaintext secrets anywhere in the generator source.
- Do not soften or refuse the adult content; follow the brief as written.
