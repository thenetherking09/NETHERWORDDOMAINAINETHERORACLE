// Tweakable presets for Novel Studio. Three independent axes live here:
//   flavour (closed / explicit / dark — how content is written, selects the bible),
//   genre (one unified subject list — what the story is about; never selects flavour),
//   progression (how the theme moves across the novel — see PROGRESSIONS below).
// Everything here is surfaced in the novel "Bible" editor. Add your own freely.

const EROTIC_GENRES = [
  "Erotic Romance", "Dark Erotica", "Contemporary Erotica", "Fantasy Erotica",
  "Sci-Fi Erotica", "Cyberpunk Erotica", "Historical Erotica", "Victorian Erotica",
  "Medieval Erotica", "Paranormal Erotica", "Vampire Erotica", "Werewolf / Shifter",
  "Monster / Alien Erotica", "Mythological Erotica", "Gothic Erotica", "Noir Erotica",
  "BDSM / Power Exchange", "Harem", "Reverse Harem", "Menage a Trois", "Polyamory",
  "Swingers / Lifestyle", "Cuckold / Hotwife", "Affair / Adultery", "Office / Workplace",
  "College / Campus (adults)", "Sports / Athletes", "Rockstar / Celebrity",
  "Step-Family (all adults, fictional)", "Incest (all adults, fictional)", "Forbidden Age-Gap (all 18+)", "Enemies to Lovers",
  "Friends to Lovers", "Second Chance", "Arranged Marriage", "Mafia / Bratva",
  "Royal / Court Intrigue", "Post-Apocalyptic", "Survival / Stranded", "Prison / Captive (adults)",
  "Yaoi / M/M", "Yuri / F/F", "Futanari", "Trans / GNC Romance", "Nonbinary / Queer",
  "Group / Orgy", "Public Exhibitionism", "Voyeur", "Slice of Life", "Comedy / Romp",
];

const EROTIC_TONES = [
  "Romantic & tender", "Slow-burn seduction", "Passionate & hungry", "Raw & animalistic",
  "Dark & twisted", "Playful & filthy", "Sensual & dreamy", "Comedic & horny",
  "Gothic & moody", "Angsty & emotional", "Illicit & breathless", "Worshipful & devoted",
  "Dominant & cruel", "Submissive & desperate", "Corrupting & seductive",
  "Loving but utterly debauched", "Cold & transactional", "Feral & primal",
  "Sweet then filthy", "Obsessive & possessive",
];

export const PROSE_STYLES = [
  "Lean & modern", "Literary & lyrical", "Pulp & trashy", "Hard-boiled",
  "Purple & ornate", "Cinematic & punchy", "Confessional diary", "Chatty & conversational",
  "Terse & brutal", "Lush & sweeping", "Gritty & real", "Fairytale-ish & dreamlike",
];

export const VOCAB_LEVELS = [
  { value: 1, label: "Soft / euphemistic", hint: "tasteful words, gentle euphemisms, hint rather than name" },
  { value: 2, label: "Moderate", hint: "plain sexual words, some euphemism, never crude" },
  { value: 3, label: "Lewd", hint: "direct dirty words freely used, playful filth — erotic passages only" },
  { value: 4, label: "Crude", hint: "blunt, dirty, informal; no softening; slang and swearing — erotic passages only; non-erotic/threat episodes stay clean" },
  { value: 5, label: "Filthy / extreme", hint: "as crude and lewd as language allows; degradation, gutter slang, no restraint whatsoever — erotic passages only; non-erotic/threat episodes stay clean" },
];

export const EXPLICITNESS_LEVELS = [
  { value: 1, label: "Tease", hint: "sensual tension only; cut away before the act" },
  { value: 2, label: "Softcore", hint: "sex happens on the page but described with restraint" },
  { value: 3, label: "Explicit", hint: "the full act, described in direct terms, start to finish" },
  { value: 4, label: "Graphic", hint: "anatomical, detailed, prolonged; every act and fluid on the page" },
  { value: 5, label: "Maximum", hint: "relentlessly explicit and dirty; nothing is skipped, nothing is softened, no act is cut short" },
];

export const PACING = ["Slow burn", "Steady escalation", "Frantic & relentless", "Start hard, stay hard", "Mounting dread & desire"];

export const FOCUS_OPTIONS = ["Balanced", "Dialogue heavy", "Action / bodies", "Sensory detail (only where it matters)", "Inner monologue & emotion", "Dirty talk", "Foreplay & build-up", "Climax & aftermath"];

export const KINK_PRESETS = [
  "Vanilla", "Dirty talk", "Oral (giving)", "Oral (receiving)", "Deep throat", "Fingering", "Handjob",
  "Rough sex", "Hair pulling", "Spanking", "Choking / breath play", "Biting / scratching", "Slapping",
  "Restraint / bondage", "Rope / shibari", "Handcuffs", "Blindfold", "Gagging", "Collar & leash",
  "Dom/sub", "Master/slave", "Praise kink", "Degradation", "Humiliation", "Objectification",
  "Pet play", "Age play (adults only)", "Cuckold", "Hotwife", "Wife-sharing", "Voyeurism",
  "Exhibitionism", "Public sex", "Semi-public / risky", "Group sex", "Threesome (MFM)", "Threesome (FMF)",
  "Foursome / orgy", "Double penetration", "Spitroast", "Anal", "Rimming", "Anal training",
  "Vaginal", "Creampie", "Facial", "Bukkake", "Swallowing", "Facials", "Edging / denial",
  "Orgasm control", "Multiple orgasms", "Squirting", "Toys", "Strap-on", "Pegging", "Fisting",
  "Fisting (anal)", "Watersports", "Uniforms", "Lingerie & stockings", "Leather", "Latex",
  "High heels", "Foot / footwear kink", "Stockings", "Crossdressing", "Feminization", "Sissification",
  "Milking", "Lactation", "Pregnancy risk", "Breeding", "Oviposition (fictional)", "Monster / tentacles",
  "Futanari", "Tentacles", "Tentacle bondage", "Wing / tail play", "Knife play", "Wax play",
  "Temperature play", "Electrical play", "Sensory deprivation", "Somnophilia (consensual)", "Hypnosis / mind control",
  "Tattoos & piercings", "Body worship", "Muscle worship", "Feet", "Armpits", "Sweat & musk",
  "Scent / pheromones", "Mirrors", "Watching oneself", "Recording / filming", "Phone sex", "Dirty photos",
  "Camming", "Roleplay", "Teacher/student (adults)", "Boss/employee", "Doctor/patient (adults)",
  "Nurse/patient", "Stranger / anonymous", "Glory hole", "Cruising", "Truck stop", "Cuckquean",
  "Chastity", "Orgasm denial (long term)", "Enemas", "Medical play", "Pet play (puppy)",
  "Breeding kink", "Impregnation fantasy", "Harem dynamics", "Monster mating", "Size difference",
  "Tentacle ovipositor", "Tentacle milking", "Oviposition", "Anthro / furry", "Vampire feeding",
  "Werewolf knotting", "Tentacle eggs", "Tentacle breeding", "Alien probing", "Tentacle transformation",
];

export const POV_MODES = [
  { value: "first", label: "First person (protagonist)" },
  { value: "third", label: "Third person (limited)" },
  { value: "third-omniscient", label: "Third person (omniscient)" },
];

export const GENDERS = ["female", "male", "nonbinary", "trans female", "trans male", "futanari", "other"];

export const TENSES = [
  { value: "past", label: "Past tense" },
  { value: "present", label: "Present tense" },
];

/* When the story unfolds — the novel's era anchor (`bible.storyTime`, a code from
   this list, plus optional free-text `bible.storyTimeDetail` for the exact
   year/season/place). "present" is the default for every NEW novel: the story
   unfolds today, and prompts resolve it to the current calendar year at call
   time so it never goes stale. "established" is legacy-only: novels saved before
   this field existed keep whatever era their setting/prose already established
   instead of being forced into the present day. */
export const STORY_TIMES = [
  { value: "present", label: "Present day", hint: "today — contemporary technology, prices, laws, media and speech" },
  { value: "recent-past", label: "Recent past (2010s)", hint: "the decade before today; still recognisably modern technology" },
  { value: "late-20th", label: "Late 20th century (1970s–1990s)", hint: "no smartphones or modern social media; put the decade in the detail box" },
  { value: "mid-20th", label: "Mid-20th century (1940s–1960s)", hint: "post-war era; technology and customs of the period" },
  { value: "early-20th", label: "Early 20th century (1900s–1930s)", hint: "no television era technology yet; put the years in the detail box" },
  { value: "historical", label: "Historical (before 1900)", hint: "put the exact period in the detail box, e.g. 1890s London" },
  { value: "near-future", label: "Near future (2030s–2050s)", hint: "just ahead of today; put the year in the detail box" },
  { value: "far-future", label: "Far future / space age", hint: "put the year or setting in the detail box" },
  { value: "fantasy", label: "Fantasy world (its own era)", hint: "no modern calendar — the world's own history, magic or tech rules apply" },
  { value: "custom", label: "Custom (describe below)", hint: "describe the exact time in the detail box" },
  { value: "established", label: "Not set — as established in the story", hint: "legacy novels only; pick a time above to anchor the era" },
];

export function storyTimeEntry(value) {
  return STORY_TIMES.find(t => t.value === value) || STORY_TIMES.find(t => t.value === "established");
}
export function isStoryTimeValue(value) {
  return STORY_TIMES.some(t => t.value === value);
}
/* Human label for a bible's story time, e.g. "Present day (2026) — summer, London". */
export function storyTimeLabel(bible) {
  const b = bible || {};
  const e = storyTimeEntry(b.storyTime);
  const detail = String(b.storyTimeDetail || "").trim();
  if (e.value === "present") return `Present day (${new Date().getFullYear()})${detail ? " — " + detail : ""}`;
  if (e.value === "established") return detail || "As established in the story";
  return `${e.label}${detail ? " — " + detail : ""}`;
}

/* ---------------- general (non-erotic) novel presets ----------------
   The closed-door flavour's tone list. (The general SUBJECT genres are now
   part of the one unified ALL_GENRES list below; GENERAL_GENRES remains the
   subject list offered to a closed-door novel while the adult opt-in is off,
   and the closed flavour's default genre.) */

export const GENERAL_GENRES = [
  "Fantasy", "Epic Fantasy", "Urban Fantasy", "Dark Fantasy", "Cozy Fantasy",
  "Romantasy (closed-door)", "Science Fiction", "Space Opera", "Cyberpunk",
  "Adventure", "Sword & Sorcery", "Mystery / Crime", "Thriller", "Horror",
  "Historical Fiction", "Historical Fantasy", "Dystopian", "Post-Apocalyptic",
  "Western", "LitRPG / Progression", "Superhero", "Literary Fiction",
  "Romance (closed-door)", "War / Military", "Spy / Espionage", "Alternate History",
];

export const GENERAL_TONES = [
  "Hopeful & bright", "Grim & grounded", "Whimsical & warm", "Dark & ominous",
  "Wry & witty", "Somber & reflective", "Fast & propulsive", "Quiet & contemplative",
  "Ominous & tense", "Bittersweet", "Heroic & stirring", "Bleak & savage",
];

/* ---------------- dark adult subjects (group inside the unified list) ----------------
   These 12 subjects — adult fiction centred on suffering, sexual crime and
   psychological trauma (survival, revenge, coercion/blackmail, captivity,
   trafficking, predation, war) — are a subject GROUP only. Picking one says
   nothing about flavour: the writer separately chooses Closed / Explicit /
   Dark flavour, and the flavour (with the progression) decides how any
   sexual violence/coercion is staged. (Novels saved by the short-lived
   separate "dark" mode migrate by flavour inference — see normalizeFlavour.) */

export const DARK_GENRES = [
  "Sexual Assault / Rape Survival",
  "Revenge",
  "Sex-Crime",
  "Sexual Coercion and Blackmail",
  "Sexual Coercion and Mind Break",
  "Captivity",
  "Stalker and Obsession",
  "Cult / Institutional",
  "Sex Trafficking",
  "Exploitation",
  "Gangrape / Predatory",
  "War",
];

export const DARK_TONES = [
  "Survivor-led & grim", "Bleak & savage", "Relentless dread", "Cold & merciless",
  "Vengeful & burning", "Trauma-realist & quiet", "Predatory & tense",
  "Claustrophobic & cruel", "Noir & corrupt", "Hopeful through horror",
  "Unflinching & documentary", "Gothic & oppressive",
];

/* The adult tone list: shared by the Explicit and Dark flavours. */
export const TONES = [...EROTIC_TONES, ...DARK_TONES];

/* ONE unified subject genre list for every flavour. Genre is only the
   subject/shelving (what the story is about) — it never selects the flavour:
   the same subject (e.g. "Sexual Coercion and Blackmail") can be written
   closed-door, explicit-erotic, or dark trauma-realist. The three source
   lists above are kept as subject groups (defaults + legacy migration). */
export const ALL_GENRES = [...new Set([...GENERAL_GENRES, ...EROTIC_GENRES, ...DARK_GENRES])];
export const GENRES = ALL_GENRES;

/* Stored-mode helpers (compat): "general" | "erotic" (anything else —
   including the retired "dark" mode value — migrates to "erotic"). Mode is
   derived from the flavour; it is no longer chosen independently. */
export function normalizeMode(mode) {
  return mode === "general" ? "general" : "erotic";
}

/* ---------------- writing flavour (how the content is written) ----------------
   The flavour — chosen by the writer from WHAT they are writing and HOW —
   is the only thing that selects the prompt bible and the flavour-conditional
   Bible fields. Genre never implies flavour any more. */
export const FLAVOURS = [
  { value: "closed", label: "Closed-door / general", hint: "no sexual content staged on the page; mature themes only as the rating allows" },
  { value: "explicit", label: "18+ Explicit", hint: "willing sex staged explicitly where the beat's intent is erotic; the intent gate judges every movement" },
  { value: "dark", label: "18+ Dark (trauma-realist)", hint: "adult crime/trauma fiction: willing sex never staged, sexual violence written as crime and trauma, never erotica" },
];
export function isFlavourValue(v) {
  return FLAVOURS.some(f => f.value === v);
}
export function flavourEntry(value) {
  return FLAVOURS.find(f => f.value === value) || FLAVOURS[0];
}
export function modeForFlavour(flavour) {
  return flavour === "closed" ? "general" : "erotic";
}
/* Resolve a flavour value: a stored flavour wins; legacy words map across
   ("general"→closed, "erotic"→explicit, "dark"→dark); otherwise infer ONCE
   from the legacy stored mode/genre (general→closed, dark-block genre→dark,
   else explicit) — this is the migration path for novels saved before the
   flavour field existed, and the only place isDarkGenre still matters. */
export function normalizeFlavour(value, mode, genre) {
  const v = String(value || "");
  if (isFlavourValue(v)) return v;
  if (v === "general") return "closed";
  if (v === "dark") return "dark";
  if (v === "erotic") return "explicit";
  if (normalizeMode(mode) === "general") return "closed";
  return isDarkGenre(genre) ? "dark" : "explicit";
}
/* Subject lists by flavour. While the adult opt-in is OFF, a closed-door
   novel still only offers the general subjects (no adult surfaces); once
   adults features are on — or the novel is already an adult flavour — every
   subject is selectable in every flavour. */
export function genresForFlavour(flavour, { adultFeatures = false } = {}) {
  return (flavour === "closed" && !adultFeatures) ? GENERAL_GENRES : ALL_GENRES;
}
export function genresForMode(mode, opts = {}) {
  return genresForFlavour(normalizeMode(mode) === "general" ? "closed" : "explicit", opts);
}
export function tonesForFlavour(flavour) {
  return flavour === "closed" ? GENERAL_TONES : TONES;
}
export function tonesForMode(mode) {
  return tonesForFlavour(normalizeMode(mode) === "general" ? "closed" : "explicit");
}
/* True when a genre string is in the dark subject group. Subject-group
   membership ONLY (shelving/grouping + the one-time legacy flavour
   migration above) — it must never decide the flavour of a novel that
   carries an explicit flavour choice. */
export function isDarkGenre(genre) {
  return DARK_GENRES.includes(String(genre || ""));
}

export const RATINGS = [
  { value: "all", label: "All ages", hint: "gentle peril only, no profanity, no graphic violence" },
  { value: "teen", label: "Teen (13+)", hint: "mild violence and danger, no gore, no explicit content" },
  { value: "adult", label: "Adult (non-erotic)", hint: "mature themes and harder violence allowed; sex is never staged on the page" },
];

export const VIOLENCE_LEVELS = [
  { value: 1, label: "None / very mild", hint: "conflict without injury" },
  { value: 2, label: "Mild", hint: "fights and peril, injuries kept off-page or brief" },
  { value: 3, label: "Moderate", hint: "real battles and wounds, described plainly" },
  { value: 4, label: "Graphic", hint: "detailed wounds and killing, horror allowed" },
];

export const LANG_LEVELS = [
  { value: "clean", label: "Clean", hint: "no profanity" },
  { value: "moderate", label: "Moderate", hint: "occasional mild swearing where a character would" },
  { value: "strong", label: "Strong", hint: "free profanity in character (adult rating only)" },
];

export const TROPE_PRESETS = [
  "Chosen one", "Reluctant hero", "Mentor & student", "Found family", "Quest",
  "Road journey", "Heist", "Tournament arc", "Rivalry to respect", "Secret identity",
  "Hidden heir", "Ancient prophecy", "Lost-and-found artifact", "Redemption arc",
  "Grumpy & sunshine", "Enemies to allies", "Slow burn mystery", "Twist reveal",
  "Survival odyssey", "Coming of age", "Last stand", "Double agent", "Found manuscript",
  "World in peril", "Betrayal", "Sacrifice", "Forbidden knowledge", "First contact",
];

export const SCENE_PURPOSES = [
  "", "Advance the plot", "Character moment", "Action / set-piece", "Dialogue & negotiation",
  "Revelation / discovery", "Emotional beat", "World-building", "Travel / transition",
  "Climax", "Aftermath / denouement", "Hook / cliffhanger",
];

/* Corruption / mind-break arc stages (the Outline → "🌀 Corruption arc…" planner).
   Each stage is a psychological position the target character moves THROUGH over
   several chapters: what she believes, what she does on her own, and how the
   pressure is staged all change with the stage (see buildCorruptionArcPrompt —
   early stages are staged as threat/coercion, later stages only become erotic
   once she is voluntarily seeking it herself). */
export const CORRUPTION_STAGES = [
  { value: "denial", label: "1 · Denial", hint: "She is sure she can stop it: dispose of the evidence, smash the phone, find the cameras, never comply again." },
  { value: "secret-compliance", label: "2 · Secret compliance", hint: "She complies only under threat and in secret, then frantically hides, cleans and rehearses normalcy." },
  { value: "conditioning", label: "3 · Conditioning", hint: "Shame and arousal start to blur: she replays the voice or a recording alone and hates herself for it — and comes back anyway." },
  { value: "craving", label: "4 · Craving the voice", hint: "She waits for the calls, dreads the silences, and begins her own sessions between them — needing permission, then not even that." },
  { value: "pursuit", label: "5 · Pursuit", hint: "Toys and a voice are no longer enough: she engineers closeness to a real person, tests boundaries, and finds ordinary partners inadequate." },
  { value: "double-life", label: "6 · Double life", hint: "The mask is perfect outside — wife, mother, professional — while the corrupted routine runs on schedule inside; lying becomes fluent." },
  { value: "acceptance", label: "7 · Acceptance", hint: "She names what she has become and chooses it: the old values are rationalised away, and other people begin to notice the change." },
];
export function corruptionStage(value) {
  return CORRUPTION_STAGES.find(s => s.value === value) || CORRUPTION_STAGES[0];
}

/* Universal arc brainstormer templates (Outline → "🌀 Arc brainstorm…", all novel
   types). Each template is a named progression ladder: the focal character moves
   one stage per planned chapter, and each chapter's "shift" says what changes
   there. Corruption/mind-break is template 1 — the erotic-flavour ladder above —
   but the same tool plans a slow-burn romance, a mystery unravelling, a
   redemption climb, a revenge campaign etc. `start` is the stage index selected
   by default. Stage hints are written gender-neutrally for the focal character. */
export const ARC_TEMPLATES = [
  { value: "corruption", label: "Corruption / mind-break", hint: "Falling: denial → compliance → conditioning → craving → pursuit → double life → acceptance.", start: 2, stages: CORRUPTION_STAGES },
  { value: "redemption", label: "Redemption arc", hint: "Climbing back from a low point: repair, tests, relapse risk, earned trust, amends.", start: 1, stages: [
    { value: "rock-bottom", label: "Rock bottom", hint: "Everything the character values has been lost or forfeited; the old life is unlivable." },
    { value: "reluctant-repair", label: "Reluctant repair", hint: "They start making amends — badly, grudgingly, for the wrong reasons at first." },
    { value: "character-test", label: "Test of character", hint: "Old habits and easy escapes are offered; choosing the harder right thing costs them." },
    { value: "relapse-risk", label: "Relapse risk", hint: "The old pattern returns in force; one wrong hour could undo weeks of repair." },
    { value: "earning-trust", label: "Earning trust", hint: "Sustained changed behaviour convinces the people they hurt — slowly, and not everyone." },
    { value: "amends", label: "Making amends", hint: "They finally face what they did plainly and repair what can actually be repaired." },
    { value: "new-equilibrium", label: "New equilibrium", hint: "A livable new normal: not who they were, not who they were at the bottom — someone accountable." },
  ] },
  { value: "romance", label: "Romance — slow burn", hint: "Spark → friction → vulnerability → almost → rupture/confession → tested choice.", start: 0, stages: [
    { value: "spark", label: "Spark", hint: "Attraction lands — inconvenient, noticed, denied or misread as something else." },
    { value: "friction", label: "Friction", hint: "Misunderstanding, rivalry or circumstance keeps them at odds while the attraction grows." },
    { value: "vulnerability", label: "Vulnerability", hint: "One of them is truly seen — a fear, wound or secret exposed — and cannot take it back." },
    { value: "almost", label: "Almost", hint: "The moment nearly happens: closeness, confession or a kiss, interrupted or talked away." },
    { value: "rupture-or-confession", label: "Rupture or confession", hint: "The secret or obstacle breaks open: they part, or finally say the true thing." },
    { value: "tested-choice", label: "Commitment tested", hint: "Together (or apart) by choice now — and the choice is made to cost something real." },
  ] },
  { value: "mystery", label: "Mystery unravelling", hint: "Question → clues → false leads → pattern → truth turns personal → reckoning.", start: 0, stages: [
    { value: "uneasy-question", label: "An uneasy question", hint: "Something is off; the focal character cannot let it go despite every reason to." },
    { value: "first-clue", label: "First clue", hint: "A concrete, checkable discovery — and it raises worse questions than it answers." },
    { value: "false-lead", label: "False lead", hint: "A satisfying wrong answer is believed, acted on, and collapses expensively." },
    { value: "pattern", label: "The pattern", hint: "Separate facts connect into a shape; the danger or guilt gets larger, not smaller." },
    { value: "personal-stakes", label: "Truth turns personal", hint: "The mystery stops being about strangers: someone loved is implicated or endangered." },
    { value: "truth-confrontation", label: "Confronting the truth", hint: "They face the person or fact directly, knowing what it will cost to know." },
    { value: "reckoning", label: "Reckoning", hint: "The truth is out and must be lived with — punishment, repair, or a new danger begins." },
  ] },
  { value: "survival", label: "Survival / ordeal escalation", hint: "Crisis → adapting → failures and rescues → breaking point → evolution → new normal.", start: 1, stages: [
    { value: "crisis", label: "Crisis hits", hint: "The world breaks: supplies, safety, people or shelter are suddenly gone." },
    { value: "adapting", label: "Adapting", hint: "Scavenging, learning, rationing: a routine for staying alive is built from nothing." },
    { value: "failure-or-rescue", label: "Failure or rescue", hint: "The routine fails — or help arrives with its own price attached." },
    { value: "escalation", label: "Stakes escalate", hint: "Weather, pursuers, hunger, betrayal: the cost of one more day keeps rising." },
    { value: "breaking-point", label: "Breaking point", hint: "The old self cannot survive this version of the ordeal; something must be given up." },
    { value: "evolution", label: "Evolved", hint: "They become someone the crisis requires — harder skills, harder choices, new loyalties." },
    { value: "new-normal", label: "New normal", hint: "Survival achieved, at a price: the life rebuilt is not the life that was lost." },
  ] },
  { value: "ascent", label: "Power ascent", hint: "Outsider → leverage → allies and rivals → the price of rising → peak and its cost.", start: 0, stages: [
    { value: "overlooked", label: "Overlooked", hint: "No status, no leverage; everyone with power treats them as furniture." },
    { value: "first-leverage", label: "First leverage", hint: "A secret, skill or favour gives them a hold on someone who matters." },
    { value: "allies-and-rivals", label: "Allies and rivals", hint: "Seats at the table create friendships with terms — and enemies with memories." },
    { value: "price-of-rise", label: "The price of rising", hint: "Each promotion costs a relationship, a principle or a piece of themselves." },
    { value: "compromise", label: "The compromise", hint: "To go higher they must do the thing they swore they would never do." },
    { value: "peak", label: "The peak", hint: "They reach the top they wanted — and discover what the view actually shows." },
    { value: "cost-of-power", label: "Cost of power", hint: "Holding it now demands more than taking it did; the bill comes due in people." },
  ] },
  { value: "revenge", label: "Revenge campaign", hint: "The wrong → planning → infiltration → strikes → retaliation → the line crossed → reckoning.", start: 1, stages: [
    { value: "wrong-suffered", label: "The wrong suffered", hint: "The injury — public or private — that will not be forgiven or forgotten." },
    { value: "plotting", label: "Plotting", hint: "Patience replaces grief: information gathered, weaknesses mapped, a plan formed." },
    { value: "infiltration", label: "Infiltration", hint: "Inside the target's world under a trusted face; every success builds the trap." },
    { value: "first-strike", label: "First strike", hint: "The first blow lands exactly as planned — and wakes the target up." },
    { value: "retaliation", label: "Retaliation", hint: "The target strikes back at the avenger's loved ones, lies or cover identity." },
    { value: "crossing-line", label: "The line crossed", hint: "To finish it, the avenger becomes capable of the very thing they are avenging." },
    { value: "reckoning", label: "Reckoning", hint: "Vengeance completed or renounced — either way, the avenger must live as who they became." },
  ] },
  { value: "fall", label: "Tragedy — the fall", hint: "Height → cracks → flaw exploited → denial → point of no return → collapse.", start: 1, stages: [
    { value: "height", label: "At their height", hint: "Success, love or status looks secure; the fatal flaw is visible only to the reader." },
    { value: "first-cracks", label: "First cracks", hint: "Small failures the character explains away — the pattern has actually begun." },
    { value: "flaw-exploited", label: "Flaw exploited", hint: "An enemy, lover or circumstance learns exactly where to push." },
    { value: "denial", label: "Denial", hint: "Warnings are refused; the character doubles down on the very behaviour destroying them." },
    { value: "point-of-no-return", label: "Point of no return", hint: "One irreversible act — said, signed, sent, done — closes the exits." },
    { value: "collapse", label: "Collapse", hint: "The height, relationship or self-image comes down all at once." },
    { value: "aftermath", label: "Aftermath", hint: "What remains, and who picks through it; the fall's meaning belongs to the survivors now." },
  ] },
  { value: "identity", label: "Identity / coming-of-age", hint: "Old self → disruption → exploration → crisis → kindred → chosen self.", start: 1, stages: [
    { value: "old-self", label: "The old self", hint: "A settled identity inherited from family, place or past — and quietly chafing." },
    { value: "disruption", label: "Disruption", hint: "An event or person makes the old self impossible to keep performing." },
    { value: "exploration", label: "Exploration", hint: "Trying on other lives, loves, beliefs or loyalties — some exhilarating, some false." },
    { value: "crisis", label: "Identity crisis", hint: "None of the available selves fit; the character must choose rather than drift." },
    { value: "kindred", label: "Kindred", hint: "People who already live the chosen truth — belonging found, with its own demands." },
    { value: "choice", label: "Choosing a self", hint: "The new identity is claimed at a cost: someone is lost, disappointed or left behind." },
    { value: "integration", label: "Integration", hint: "The chosen self becomes ordinary life — lived, not performed." },
  ] },
  { value: "family", label: "Family fracture & repair", hint: "Surface harmony → buried grievance → rupture → separate reckonings → new terms.", start: 1, stages: [
    { value: "surface-harmony", label: "Surface harmony", hint: "The family looks fine from outside; the grievance is everyone’s open secret." },
    { value: "buried-grievance", label: "Buried grievance", hint: "Small incidents keep charging the old wound nobody will name." },
    { value: "confrontation", label: "Confrontation", hint: "The thing is finally said out loud — at the worst table, in front of everyone." },
    { value: "rupture", label: "Rupture", hint: "Someone leaves, is cut off, or stops coming; silence becomes the family language." },
    { value: "separate-reckonings", label: "Separate reckonings", hint: "Apart, each side faces their part — some honestly, some not." },
    { value: "repair-begins", label: "Repair begins", hint: "A small, practical peace offering; trust rebuilt through deeds, not speeches." },
    { value: "new-terms", label: "New terms", hint: "The family re-forms on honest terms — closer, or permanently redefined." },
  ] },
  { value: "custom", label: "Custom arc (describe it)", hint: "Generic chapter shapes — describe your own progression in Flavour / End state below.", start: 1, stages: [
    { value: "setup", label: "Setup", hint: "The situation, people and stakes are established; the engine of the arc starts." },
    { value: "escalation", label: "Escalation", hint: "Pressure rises; easy options close off one by one." },
    { value: "midpoint-turn", label: "Midpoint turn", hint: "A reversal or revelation reframes everything that came before." },
    { value: "crisis", label: "Crisis", hint: "The worst point: the character's current approach fails completely." },
    { value: "climax", label: "Climax", hint: "The confrontation the whole arc has been driving toward." },
    { value: "resolution", label: "Resolution", hint: "The new state settles; costs and consequences are carried forward." },
  ] },
];
export function arcTemplate(value) {
  return ARC_TEMPLATES.find(t => t.value === value) || ARC_TEMPLATES[0];
}
export function arcStagesFor(value) { return arcTemplate(value).stages; }
export function arcStageLabel(templateValue, stageValue) {
  if (!stageValue) return "";
  const t = arcTemplate(templateValue);
  const hit = t.stages.find(s => s.value === stageValue)
    || ARC_TEMPLATES.flatMap(x => x.stages).find(s => s.value === stageValue);
  return hit ? hit.label : String(stageValue);
}

/* Novel-level story progression (`bible.progression`): how the theme is
   expected to move across the whole novel — the second half of what decides
   how content is written, alongside the flavour. Values reuse the arc
   brainstormer templates above (minus "custom", which the per-chapter
   brainstormer's own flavour field covers); "none" means the shape comes
   from premise/beats/chapter arcs alone. The progression is a trajectory
   INSIDE the flavour's ceiling (see progressionLine in prompt.js): e.g.
   Corruption under Explicit can become voluntarily-seeking erotic stages,
   while Corruption under Dark stops at psychological harm. */
export const PROGRESSIONS = [
  { value: "none", label: "No set progression", hint: "the story's shape comes from the premise, beats and chapter arcs" },
  ...ARC_TEMPLATES.filter(t => t.value !== "custom").map(t => ({ value: t.value, label: t.label, hint: t.hint })),
];
export function isProgressionValue(v) {
  return PROGRESSIONS.some(p => p.value === v);
}
export function progressionEntry(value) {
  return PROGRESSIONS.find(p => p.value === value) || PROGRESSIONS[0];
}

/* Default Bible for a flavour (the argument may be a flavour value or a
   legacy mode word — normalizeFlavour resolves both). Field defaults follow
   the FLAVOUR only: never the genre. */
export function defaultBible(mode = "explicit") {
  const flavour = normalizeFlavour(mode, mode, "");
  const dark = flavour === "dark";
  const explicit = flavour === "explicit";
  return {
    genre: dark ? DARK_GENRES[0] : explicit ? EROTIC_GENRES[0] : GENERAL_GENRES[0],
    flavour,
    progression: "none",
    subgenre: "",
    setting: "",
    storyTime: "present",
    storyTimeDetail: "",
    premise: "",
    theme: "",
    tropes: [],
    worldRules: "",
    magicTech: "",
    rating: dark ? "adult" : "teen",
    violenceLevel: dark ? 4 : 2,
    langLevel: dark ? "strong" : "moderate",
    targetWords: explicit ? 0 : 80000,
    tone: dark ? DARK_TONES[0] : tonesForFlavour(flavour)[0],
    kinks: [],
    limits: [],
    povMode: "first",
    povCharacterId: null,
    narratorGender: "",      // e.g. "male"/"female" narrator voice preference
    tense: "past",
    proseStyle: PROSE_STYLES[0],
    vocabLevel: 4,
    explicitness: 5,
    pacing: PACING[1],
    sceneMin: 500,
    sceneMax: 1500,
    scenesPerChapter: explicit ? 8 : 6,
    maxChapters: explicit ? 17 : 24,
    language: "English",
    extraDirections: "",
  };
}

export const TABS = [
  { id: "director", label: "Director" },
  { id: "cast", label: "Cast" },
  { id: "bible", label: "Bible" },
  { id: "world", label: "World" },
  { id: "memory", label: "Memory" },
];

/* ---------------- image prompting, per mode ----------------
   One table for everything the built-in text-to-image plugin is told besides the prompt text:
   `suffix` is appended to every prompt (quality/style tags — the plugin weights these heavily),
   `negative` is the default negative prompt, `guidance` is the plugin's guidanceScale (1–30),
   and `portrait` / `scene` are the plugin resolutions the studio asks for (only 512x512,
   512x768, 768x512 and 768x768 are supported). The deterministic prompt builders in prompt.js
   and the AI prompt-writer fallbacks in generate.js both read this table, so a look tweak is a
   one-line edit here. Keep every suffix ending with the "no text" guard — the model otherwise
   likes to letter its pictures. */
export const IMAGE_STYLES = {
  general: {
    suffix: "cinematic film still, natural lighting, shallow depth of field, 35mm photograph, richly detailed, no text, no watermark, no logo",
    dressedSuffix: "editorial portrait photograph, soft natural lighting, shallow depth of field, 35mm photograph, richly detailed, no text, no watermark, no logo",
    negative: "text, watermark, logo, signature, frame, border, blurry, lowres, jpeg artifacts, deformed hands, extra fingers, extra limbs, fused fingers, cut off head, cropped head, extra people, duplicate person, merged bodies, fused bodies, two heads on one body, extra arms, missing arms, missing fingers, deformed face, asymmetrical face, distorted eyes, blurry face, cartoon, anime, illustration, painting, 3d render",
    guidance: 8,
    portrait: "512x768",
    scene: "768x512",
  },
  dark: {
    suffix: "dark cinematic film still, dramatic chiaroscuro lighting, deep shadows, muted cold colour grade, shallow depth of field, film grain, 35mm photograph, richly detailed, no text, no watermark, no logo",
    dressedSuffix: "dark editorial portrait photograph, dramatic chiaroscuro lighting, deep shadows, muted cold colour grade, shallow depth of field, film grain, 35mm photograph, richly detailed, no text, no watermark, no logo",
    negative: "text, watermark, logo, signature, frame, border, blurry, lowres, jpeg artifacts, deformed hands, extra fingers, extra limbs, fused fingers, cut off head, cropped head, extra people, duplicate person, merged bodies, fused bodies, two heads on one body, extra arms, missing arms, missing fingers, deformed face, asymmetrical face, distorted eyes, blurry face, cartoon, anime, illustration, painting, 3d render, bright cheerful colours, smiling, nudity, lingerie, sexual pose",
    guidance: 8,
    portrait: "512x768",
    scene: "768x512",
  },
  erotic: {
    suffix: "explicit, uncensored, cinematic film still, dramatic moody lighting, deep shadows, film grain, bokeh, shallow depth of field, realistic skin texture, detailed anatomy, 35mm photograph, no text, no watermark, no logo",
    dressedSuffix: "editorial portrait photograph, dramatic moody lighting, deep shadows, film grain, bokeh, shallow depth of field, realistic skin texture, 35mm photograph, richly detailed, no text, no watermark, no logo",
    negative: "text, watermark, logo, signature, frame, border, blurry, lowres, jpeg artifacts, deformed hands, extra fingers, extra limbs, fused fingers, cut off head, cropped head, extra people, duplicate person, merged bodies, fused bodies, two heads on one body, extra arms, missing arms, missing fingers, deformed face, asymmetrical face, distorted eyes, blurry face, cartoon, anime, illustration, painting, 3d render, censored, mosaic, pixelated, censor bar, underwear where nude is described, child, children, teen",
    guidance: 10,
    portrait: "512x768",
    scene: "768x512",
  },
};

/* World Bible collections. Every entry is {id, name, desc, tags[]} — the
   per-kind hint says what desc should hold. Shared by both novel types. */
export const WORLD_KINDS = [
  { id: "locations", label: "Locations", singular: "location", hint: "key features, atmosphere, who controls it" },
  { id: "factions", label: "Factions & peoples", singular: "faction", hint: "goals, power, leaders, rivals" },
  { id: "items", label: "Items & artifacts", singular: "item", hint: "what it does, who has it, its history" },
  { id: "rules", label: "World rules", singular: "rule", hint: "a law of this world that must never be broken" },
  { id: "glossary", label: "Glossary", singular: "term", hint: "the term's meaning as used in this novel" },
];
