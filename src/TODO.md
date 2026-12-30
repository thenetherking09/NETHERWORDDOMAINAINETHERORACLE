# TODO / possible next steps

Ordered roughly by value. Nothing here is required for the app to work.

## Reliability

- **Watch the scene quality over many runs.** The backend stalls on long outputs (see README); the
  retry engine copes, but if a movement's prose reads like it restarts mid-thought, tune
  `acceptWords`/`minWords` in `attemptSegment`, or lower `MAX_MOVEMENTS` and raise
  `wordsToWrite/450`.
- Movement seams can still show a small tonal jump. An optional "smooth the join" pass (one short
  call per seam, only when the seam looks abrupt) is the obvious next step.
- `reviseScene` can still lose ~20% of length when every section call stalls. A "finish this section"
  follow-up call (using the truncated text as `sceneSoFar`) would recover it.

## Features

- Search across novels/scenes; a scene-level "reader mode" export/share card.
- Per-character voice injection into dialogue (currently `persona.speech`/`sampleLines` only inform the
  character bible).
- Timeline/continuity view of the ledger (facts + threads) per chapter rather than a flat list.
- Batch chapter illustration pass; a gallery tab for saved illustrations.
- Character-arc summaries (per character, from their memories) alongside the novel synopsis.
- Optional `$meta.dynamic` metadata so shared links can carry the novel title/premise.
- Audiobook export (`TTS.exportWav`) bakes in the pace/pause direction but not the per-emotion pitch
  detune that live playback applies — an offline pitch-shift would make the WAV match what is heard.
  A "render the whole chapter/novel to one file" pass would also be welcome.

## Polish

- A keyboard-shortcut sheet (`Ctrl+Enter` writes a scene; add Continue/Regenerate/jump-to-scene).
- Undo/redo for destructive actions (scene delete currently has only a confirm).
- Onboarding: a first-run empty state explaining the beat → scene → memory loop.
