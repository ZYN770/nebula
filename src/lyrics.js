// Letras: archivo .lrc local / incrustada, o LRCLIB (gratis, sin clave).

/** Convierte texto LRC en [{t: segundos, text}]. Si no tiene tiempos devuelve {plain}. */
export function parseLrc(text) {
  const lines = [];
  let offset = 0;
  for (const raw of text.split(/\r?\n/)) {
    const off = raw.match(/^\[offset:\s*([+-]?\d+)\]/i);
    if (off) { offset = +off[1] / 1000; continue; }
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
    if (!stamps.length) continue;
    const lyric = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of stamps) lines.push({ t: +m[1] * 60 + parseFloat(m[2].replace(":", ".")), text: lyric });
  }
  if (!lines.length) {
    const plain = text.split(/\r?\n/).map((l) => l.trim()).filter((l, i, a) => l || (i > 0 && a[i - 1]));
    return { synced: false, lines: plain.map((text) => ({ t: null, text })) };
  }
  lines.sort((a, b) => a.t - b.t);
  lines.forEach((l) => (l.t = Math.max(0, l.t - offset)));
  return { synced: true, lines };
}

const cache = new Map();

export async function findLyrics(track, { getJson, readLocal }) {
  if (cache.has(track.id)) return cache.get(track.id);
  let result = null;

  if (track.local && readLocal) {
    const text = await readLocal(track.path).catch(() => null);
    if (text) result = { ...parseLrc(text), source: "Archivo local" };
  }

  if (!result) {
    const clean = (s) => (s || "").replace(/\s*[([].*?(official|video|audio|lyrics?|remaster|hd|4k).*?[)\]]/gi, "").trim();
    const title = clean(track.title);
    const artist = track.artist && track.artist !== "Desconocido" ? track.artist : "";
    let rec = null;
    if (artist) {
      const q = new URLSearchParams({ artist_name: artist, track_name: title });
      if (track.album) q.set("album_name", track.album);
      if (track.duration) q.set("duration", Math.round(track.duration));
      rec = await getJson("https://lrclib.net/api/get?" + q).catch(() => null);
    }
    if (!rec || (!rec.syncedLyrics && !rec.plainLyrics)) {
      const list = await getJson("https://lrclib.net/api/search?" + new URLSearchParams({ q: `${artist} ${title}`.trim() })).catch(() => []);
      rec = (Array.isArray(list) ? list : []).find((r) => r.syncedLyrics) || list?.[0] || null;
    }
    if (rec?.instrumental) result = { synced: false, lines: [{ t: null, text: "♪ Instrumental ♪" }], source: "LRCLIB" };
    else if (rec?.syncedLyrics || rec?.plainLyrics) result = { ...parseLrc(rec.syncedLyrics || rec.plainLyrics), source: "LRCLIB" };
  }

  cache.set(track.id, result);
  return result;
}

/** Índice de la línea que está sonando (búsqueda binaria). */
export function lineAt(lines, time) {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= time + 0.15) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}
