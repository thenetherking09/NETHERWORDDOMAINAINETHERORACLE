# NetherOracle — Creative Studio Product Blueprint

## Product promise
A full creative-writing room: take a spark, discover the story inside it, build a world and cast, plan episodes or chapters, draft scenes, revise prose, and protect continuity. The AI is a collaborator, not the owner of the story. It must never silently make suggestions canon or resurrect retired material.

## Creative modes
- **Idea Lab:** turn a sentence, image, mood, question, trope, or fragment into several distinct story directions; expand any direction into premise, hook, themes, stakes, conflicts, and a beginning/middle/end.
- **Story Architect:** build logline, synopsis, genre blend, audience, tone, narrative promise, structure, acts, season/series arc, chapter map, and ending options.
- **Novel Bible:** persistent world rules, history, geography, factions, cultures, technology/magic systems, terminology, themes, style guide, content boundaries, canon and retired concepts.
- **Character Forge:** full character profiles (age, pronouns, role, POV, appearance, voice, temperament, wound, desire, need, fear, lie, secret, skills, limits, relationships, motivation, arc), plus cast dynamics and character sheets.
- **Director:** chapter goal; who is in this episode; POV; episode controls; beat ideas; pacing, tension, emotional turn, continuity notes; auto-write. Supports one character or ensemble casts.
- **Scene Studio:** scene goal, POV, location, time, participants, conflict, emotional shift, beats, dialogue intent, sensory palette, target length, draft, alternate takes.
- **Drafting Room:** generate outline, scene, chapter, episode, dialogue, descriptions, transitions, summaries, hooks, and multiple variations. Controls include length, prose density, POV, tense, pacing, tone, explicitness/content boundaries, dialogue ratio, narration/dialogue balance, and creativity.
- **Revision Room:** developmental edit, line edit, prose polish, pacing, dialogue pass, consistency check, expand, condense, rewrite selected passage, alternate POV, preserve voice. Every meaningful change can be versioned and restored.
- **What-if Lab:** explore alternate decisions, endings, character outcomes, timeline branches, and discarded possibilities without altering canon.
- **Timeline & Relationships:** chronological events, cause/effect, ages and elapsed time, relationship graph, secrets known by whom, unresolved threads.
- **Continuity Desk:** flag contradictions, missing setup/payoff, character knowledge violations, timeline conflicts, dangling threads, and drift from the style guide. Show evidence and let the writer decide.
- **Creative Chat:** freeform brainstorming with access to the selected project's approved context and explicit context controls.

## Generation contract
Every generation request is assembled from: selected project + task mode + user brief + relevant bible sections + relevant characters + chapter/scene context + style controls + output contract. The UI must show which canon/context is being used. Suggestions remain proposals until the writer accepts them. Do not infer missing facts as canon. Do not include retired content unless the user explicitly asks to inspect the archive.

## Writer controls
- Story format: novel, series, screenplay, episodic, short story, worldbuilding.
- POV: first person, close third, omniscient, rotating/multiple, custom.
- Tense: past, present, custom.
- Voice and style: restrained, lyrical, cinematic, intimate, dark, humorous, custom.
- Pacing: slow-burn, balanced, fast, custom.
- Detail: concise, balanced, immersive, highly detailed.
- Dialogue: sparse, balanced, dialogue-heavy.
- Creativity: grounded, adventurous, highly imaginative, surreal.
- Length: scene/word target and chapter target.
- Content boundaries: user-defined; never assume or silently change.
- Output: outline, beats, prose, alternatives, critique, questions-first.

## Build sequence
1. **Data foundation:** projects, bible, characters, chapters, scenes, relationships, timeline, revisions with owner-scoped RLS.
2. **Studio shell:** project dashboard, project home, navigation for bible, cast, director, chapters, timeline, revision history.
3. **Structured editors:** full create/edit/archive flows with autosave and revision snapshots.
4. **Director and generation:** structured prompt composer, task modes, output controls, streaming generation and save-to-scene/chapter.
5. **Canon retrieval:** select and rank project context, citations to canon records, conflict detection, explicit accept/reject.
6. **Revision recovery:** compare versions, restore, branch what-if drafts.
7. **Media studio:** provider adapters for images/video, prompt boards, asset references; original files remain in GitHub where practical.
8. **Security and release:** quotas, rate limits, abuse controls, audit, tests, main-site integration; self-hosted inference last.

## Non-goals for now
- No self-hosted inference until the final phase.
- No automatic canon mutation.
- No dependency on Supabase Storage for original media when repository storage is practical.
- Do not resurrect retired castle logic or any retired lore.
