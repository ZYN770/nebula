// Búsqueda en YouTube con la API oficial (YouTube Data API v3).
// Cada búsqueda gasta 100 unidades del cupo diario gratis (10.000 → unas 100 búsquedas por día),
// así que los resultados se guardan 24 horas para no gastar de más.

const CACHE_KEY = "nebula.ytcache";
const DAY = 24 * 60 * 60 * 1000;

const decode = (s) => {
  const t = document.createElement("textarea");
  t.innerHTML = s;
  return t.value;
};

/** "PT3M45S" → 225 */
function isoDuration(iso) {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || "");
  return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}

/** Intenta separar "Artista - Canción (Official Video)" en artista y título. */
export function splitTitle(rawTitle, channel) {
  const title = decode(rawTitle).replace(/\s*[([](official|video|audio|lyrics?|letra|visualizer|hd|4k|mv)[^)\]]*[)\]]/gi, "").trim();
  const cleanChannel = decode(channel || "").replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim();
  const m = title.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
  if (m) return { artist: m[1].trim(), title: m[2].trim() };
  return { artist: cleanChannel || "YouTube", title };
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; }
}
function writeCache(c) {
  try {
    const now = Date.now();
    for (const k of Object.keys(c)) if (now - c[k].at > DAY) delete c[k];
    localStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {}
}

export async function searchYouTube(getJson, key, query) {
  const cacheId = query.toLowerCase().trim();
  const cache = readCache();
  if (cache[cacheId] && Date.now() - cache[cacheId].at < DAY) return cache[cacheId].tracks;

  const base = "https://www.googleapis.com/youtube/v3/";
  const search = await getJson(base + "search?" + new URLSearchParams({
    part: "snippet", type: "video", videoEmbeddable: "true", videoCategoryId: "10",
    maxResults: "25", q: query, key,
  }));
  if (search.error) throw new Error(search.error.message || "Error de YouTube");
  const items = (search.items || []).filter((i) => i.id?.videoId);
  if (!items.length) return [];

  // Duraciones (1 unidad de cupo)
  const ids = items.map((i) => i.id.videoId).join(",");
  const details = await getJson(base + "videos?" + new URLSearchParams({ part: "contentDetails", id: ids, key })).catch(() => ({ items: [] }));
  const durations = Object.fromEntries((details.items || []).map((v) => [v.id, isoDuration(v.contentDetails?.duration)]));

  const tracks = items.map((i) => {
    const sn = i.snippet;
    const { artist, title } = splitTitle(sn.title, sn.channelTitle);
    const th = sn.thumbnails || {};
    return {
      id: "yt:" + i.id.videoId, yt: i.id.videoId, title, artist, album: "YouTube",
      duration: durations[i.id.videoId] || 0, local: false,
      coverUrl: (th.high || th.medium || th.default || {}).url || "",
    };
  });
  cache[cacheId] = { at: Date.now(), tracks };
  writeCache(cache);
  return tracks;
}
