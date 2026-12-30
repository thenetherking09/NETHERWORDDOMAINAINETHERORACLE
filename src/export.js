// Export / import the novel.
import { wordCount, novelWordCount, OPENING_SCENE_LABEL } from "./store.js";
import { escapeHtml, renderProse, stripProse } from "./prose.js";
import { storyTimeLabel } from "./presets.js";

export { escapeHtml };

// Creator credit carried into MD/TXT/HTML exports. Keep in sync with main.pjs $meta and ui.js CREDIT.
const CREDIT = "Thea Nightshade";

// Story text carries the on-page format marks («speech», ‹narration›, **emphasis**) — see
// src/prose.js. Markdown and plain text have no way to show the dialogue/narration styles, so
// those exports strip the marks and put speech back into quotation marks; the HTML export keeps
// the same styling the reader shows.
function flat(text) { return stripProse(text, { dialogueQuotes: true }); }

export function novelToMarkdown(novel) {
  const L = [];
  L.push(`# ${novel.title || "Untitled"}`);
  L.push("");
  L.push(`*${novel.bible.genre}${novel.bible.subgenre ? " / " + novel.bible.subgenre : ""} — ${novel.bible.tone}*`);
  L.push("");
  L.push(`*Set in ${storyTimeLabel(novel.bible)}${novel.bible.setting ? " — " + novel.bible.setting : ""}*`);
  L.push("");
  L.push(`*Written with Novel Studio — made by ${CREDIT}*`);
  if (novel.synopsis) { L.push(""); L.push(`> ${novel.synopsis.replace(/\n/g, "\n> ")}`); }
  L.push("");
  for (const ch of novel.chapters) {
    L.push(`## Chapter ${ch.number}${ch.title ? `: ${ch.title}` : ""}`);
    L.push("");
    ch.scenes.forEach((sc, i) => {
      if (ch.scenes.length > 1 || i === 0) { L.push(`### Episode ${i + 1}${i === 0 ? ` · ${OPENING_SCENE_LABEL}` : ""}${sc.title ? `: ${sc.title}` : ""}`); L.push(""); }
      L.push(sc.text ? flat(sc.text) : `_[unwritten — beat: ${sc.beat}]_`);
      L.push("");
    });
  }
  return L.join("\n");
}

export function novelToText(novel) {
  const L = [];
  L.push((novel.title || "Untitled").toUpperCase());
  L.push("");
  L.push(`Written with Novel Studio — made by ${CREDIT}`);
  L.push(`Set in ${storyTimeLabel(novel.bible)}${novel.bible.setting ? " — " + novel.bible.setting : ""}`);
  L.push("");
  for (const ch of novel.chapters) {
    L.push(`CHAPTER ${ch.number}${ch.title ? ": " + ch.title.toUpperCase() : ""}`);
    L.push("");
    L.push(ch.scenes.map((s, i) => {
      const body = s.text ? flat(s.text) : `[unwritten — beat: ${s.beat}]`;
      return i === 0 ? `${OPENING_SCENE_LABEL}\n${body}` : body;
    }).join("\n\n"));
    L.push("");
  }
  return L.join("\n");
}

export function novelToHtml(novel) {
  const body = novel.chapters.map(ch => `
    <section class="chapter">
      <h2>Chapter ${ch.number}${ch.title ? `: ${escapeHtml(ch.title)}` : ""}</h2>
      ${ch.scenes.map((s, i) => `<article class="scene">${(s.title || i === 0) ? `<h3>${i === 0 ? `<span class="opening-tag">${OPENING_SCENE_LABEL}</span>` : ""}${s.title ? escapeHtml(s.title) : ""}</h3>` : ""}${renderProse(s.text || "[unwritten — " + s.beat + "]")}</article>`).join("\n")}
    </section>`).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(novel.title)}</title>
<style>
  :root { color-scheme: dark; }
  body { max-width: 42rem; margin: 0 auto; padding: 3rem 1.25rem 8rem; background:#15131a; color:#e9e3ee;
         font: 19px/1.75 Georgia, "Times New Roman", serif; }
  h1 { font-size: 2.4rem; text-align:center; letter-spacing:.02em; margin-bottom:.2em; }
  .meta { text-align:center; color:#a596b3; font-style:italic; margin-bottom:3rem; }
  .synopsis { border-left:2px solid #6d4d8c; padding-left:1rem; color:#c3b6cf; font-size:.92em; margin-bottom:3rem; }
  h2 { text-align:center; margin:4.5rem 0 2.5rem; font-size:1.1rem; letter-spacing:.22em; text-transform:uppercase; color:#c9a7ee; }
  .scene + .scene { margin-top:2.2rem; }
  .scene h3 { font-size:1.05rem; letter-spacing:.04em; margin:0 0 .6rem; }
  .opening-tag { display:inline-block; font-size:.6em; letter-spacing:.14em; text-transform:uppercase; vertical-align:middle; margin-right:.6em; padding:.28em .7em; border:1px solid currentColor; border-radius:20px; color:#c9a7ee; }
  p { margin: 0 0 1.15em; text-align: justify; hyphens: auto; }
  .credit { margin-top:4rem; text-align:center; color:#a596b3; font-size:.8em; font-style:italic; }
  .px-narration { color:#a596b3; }
  .px-dialogue { font-weight:700; font-style:italic; }
  .px-emph { font-weight:700; }
  @media print { body { background:#fff; color:#111; } .px-narration { color:#5c5366; } }
</style></head>
<body>
  <h1>${escapeHtml(novel.title)}</h1>
  <div class="meta">${escapeHtml(novel.bible.genre)}${novel.bible.subgenre ? " / " + escapeHtml(novel.bible.subgenre) : ""} — ${escapeHtml(novel.bible.tone)}<br>Set in ${escapeHtml(storyTimeLabel(novel.bible))}${novel.bible.setting ? " — " + escapeHtml(novel.bible.setting) : ""}</div>
  ${novel.synopsis ? `<div class="synopsis">${escapeHtml(novel.synopsis)}</div>` : ""}
  ${body}
  <div class="credit">Written with Novel Studio — made by ${CREDIT}</div>
</body></html>`;
}

export function novelToJson(novel) { return JSON.stringify(novel, null, 2); }

export function slugify(s) {
  return (String(s || "novel").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "novel").slice(0, 60);
}

export function download(filename, text, mime = "text/plain") {
  const blob = new Blob([text], { type: mime + ";charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportNovel(novel, format) {
  const base = slugify(novel.title);
  if (format === "md") download(`${base}.md`, novelToMarkdown(novel), "text/markdown");
  else if (format === "txt") download(`${base}.txt`, novelToText(novel), "text/plain");
  else if (format === "html") download(`${base}.html`, novelToHtml(novel), "text/html");
  else if (format === "json") download(`${base}.json`, novelToJson(novel), "application/json");
  else if (format === "paste") return novelToMarkdown(novel);
  return null;
}

export function novelStats(novel) {
  const words = novelWordCount(novel);
  const scenes = novel.chapters.reduce((a, c) => a + c.scenes.length, 0);
  const written = novel.chapters.reduce((a, c) => a + c.scenes.filter(s => s.text).length, 0);
  return { words, scenes, written, chapters: novel.chapters.length };
}
