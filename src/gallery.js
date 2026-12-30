// Cast picture galleries: local-only image storage (IndexedDB via kv-plugin) + downscaling.
//
// Pixels live in the `ens_gallery` folder, keyed by an image id:
//   id -> { full: Blob, thumb: Blob, w, h }
// The *metadata* (id, caption, source, createdAt, w, h, bytes, hash, mime) lives on the
// character as `character.gallery[]`, so the novel record stays small and fast to save
// while the (potentially large) image bytes never get re-cloned on every novel write.
// Full-size is capped at 1600px and the thumbnail at 320px, both re-encoded to WebP
// (JPEG fallback) — a 12MP phone photo lands around 250KB.
import { uid, rasterDataUrl } from "./store.js";

const FOLDER = "ens_gallery";
export const FULL_MAX = 1600;
export const THUMB_MAX = 320;
export const MAX_FILE = 40 * 1024 * 1024;
export const ACCEPT = "image/*";

function folder() { return root.kv[FOLDER]; }

export function isImage(file) {
  const t = (file && file.type) || "";
  return /^image\//i.test(t) && !/svg/i.test(t);
}

export function fmtBytes(b) {
  const n = Number(b) || 0;
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
  return (n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0) + " MB";
}

export function extFor(mime) {
  const m = String(mime || "").toLowerCase();
  if (m.includes("webp")) return ".webp";
  if (m.includes("png")) return ".png";
  if (m.includes("jpeg") || m.includes("jpg")) return ".jpg";
  return ".img";
}

function encodeToBlob(cv, type, quality) {
  return new Promise((resolve) => {
    try { cv.toBlob((b) => resolve(b), type, quality); } catch (e) { resolve(null); }
  });
}

async function encode(cv) {
  let b = await encodeToBlob(cv, "image/webp", 0.82);
  if (!b || b.type !== "image/webp") b = await encodeToBlob(cv, "image/jpeg", 0.86);
  if (!b) throw new Error("could not encode that image");
  return b;
}

function fit(w, h, max) {
  const s = Math.min(1, max / Math.max(w || 1, h || 1));
  return [Math.max(1, Math.round((w || 1) * s)), Math.max(1, Math.round((h || 1) * s))];
}

async function decode(blob) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(blob); } catch (e) {}
  }
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error("that image could not be decoded"));
      img.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

function draw(src, w, h) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, w, h);
  return cv;
}

async function hashOf(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let h = 0x811c9dc5;
  const step = 1;
  for (let i = 0; i < buf.length; i += step) h = Math.imul(h ^ buf[i], 0x01000193) >>> 0;
  return (h >>> 0).toString(16) + "-" + buf.length.toString(36);
}

export async function processImage(blob) {
  const src = await decode(blob);
  const w0 = src.width || src.naturalWidth || 0;
  const h0 = src.height || src.naturalHeight || 0;
  if (!w0 || !h0) throw new Error("that image has no size");
  const [fw, fh] = fit(w0, h0, FULL_MAX);
  const full = await encode(draw(src, fw, fh));
  const [tw, th] = fit(w0, h0, THUMB_MAX);
  const thumb = await encode(draw(src, tw, th));
  if (src.close) src.close();
  return { full, thumb, w: fw, h: fh, bytes: full.size, hash: await hashOf(full) };
}

export async function add(blob, { source = "uploaded", caption = "" } = {}) {
  if (!isImage(blob) || blob.size > MAX_FILE) throw new Error("Unsupported or oversized image.");
  const p = await processImage(blob);
  const id = uid("img");
  await folder().set(id, { full: p.full, thumb: p.thumb, w: p.w, h: p.h });
  return {
    id, caption: String(caption || ""), source, createdAt: Date.now(),
    w: p.w, h: p.h, bytes: p.bytes, mime: p.full.type || "", hash: p.hash,
  };
}

export async function get(id) {
  if (!id) return null;
  try { return (await folder().get(id)) || null; } catch (e) { return null; }
}

export async function remove(id) {
  if (!id) return;
  try { await folder().delete(id); } catch (e) { console.warn("gallery remove failed", e); }
}

export async function removeMany(ids) {
  const list = (ids || []).filter(Boolean);
  if (!list.length) return;
  try { await folder().deleteMany(list); } catch (e) { console.warn("gallery removeMany failed", e); }
}

export function stats(novel) {
  let count = 0, bytes = 0;
  for (const c of (novel && novel.characters) || []) {
    for (const g of c.gallery || []) { count++; bytes += g.bytes || 0; }
  }
  return { count, bytes };
}

export function imageIds(novel) {
  const ids = [];
  for (const c of (novel && novel.characters) || []) {
    for (const g of c.gallery || []) ids.push(g.id);
  }
  return ids;
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error("could not read the image"));
    r.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl) {
  if (!rasterDataUrl(dataUrl)) throw new Error("Invalid image data");
  const [head, body] = dataUrl.split(",");
  const mime = (head.match(/^data:([^;]+)/) || [])[1] || "image/png";
  if (/;base64$/i.test(head)) {
    const bin = atob(body);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// The .json backup embeds the actual pixels (as data URLs) so a backup really is a backup.
export async function buildBackup(novel) {
  const characters = [];
  for (const c of novel.characters || []) {
    const gallery = [];
    for (const g of c.gallery || []) {
      const rec = await get(g.id);
      if (!rec || !rec.full) continue;
      const entry = Object.assign({}, g);
      entry.data = await blobToDataUrl(rec.full);
      if (rec.thumb) entry.tdata = await blobToDataUrl(rec.thumb);
      gallery.push(entry);
    }
    characters.push(Object.assign({}, c, { gallery }));
  }
  return Object.assign({}, novel, { characters });
}

// Writes the embedded pixels back into the gallery folder. Returns the meta list on the
// characters (with the base64 stripped) so the novel record stays small.
export async function restore(novel) {
  let restored = 0, dropped = 0;
  for (const c of novel.characters || []) {
    const kept = [];
    for (const g of c.gallery || []) {
      if (!g || !g.data) { dropped++; continue; }
      let full;
      try { full = dataUrlToBlob(g.data); } catch (e) { dropped++; continue; }
      if (!full || !full.size) { dropped++; continue; }
      let thumb = null;
      if (g.tdata) { try { thumb = dataUrlToBlob(g.tdata); } catch (e) { thumb = null; } }
      const newId = uid();
      try {
        await folder().set(newId, { full, thumb: thumb || full, w: g.w || 0, h: g.h || 0 });
      } catch (e) {
        console.warn("gallery restore failed", e);
        dropped++;
        continue;
      }
      const meta = Object.assign({}, g, { id: newId });
      delete meta.data;
      delete meta.tdata;
      meta.bytes = full.size;
      if (full.type) meta.mime = full.type;
      kept.push(meta);
      restored++;
    }
    c.gallery = kept;
  }
  return { restored, dropped };
}
