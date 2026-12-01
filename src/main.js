import { Effects, EFFECTS } from "./effects.js";
import { THEMES, GLASS_STYLES, themeById } from "./themes.js";
import { PERIODS, periodFor, describe, pickEffect, geocode, currentWeather } from "./weather.js";
import { findLyrics, lineAt } from "./lyrics.js";
import { PlayerEngine } from "./engine.js";
import { searchYouTube } from "./youtube.js";
import { WaveSeek, setWavePlayingSource, refreshWaveColors } from "./wave.js";
import { Equalizer, BANDS, BAND_LABELS, PRESETS } from "./eq.js";

// ---------- Tauri (con respaldo para probar en el navegador) ----------
const isTauri = "__TAURI_INTERNALS__" in window;
let tauri = null;
if (isTauri) {
  const [core, win, dialog, dpi] = await Promise.all([
    import("@tauri-apps/api/core"),
    import("@tauri-apps/api/window"),
    import("@tauri-apps/plugin-dialog"),
    import("@tauri-apps/api/dpi"),
  ]);
  tauri = { invoke: core.invoke, fileSrc: core.convertFileSrc, win: win.getCurrentWindow(), open: dialog.open, LogicalSize: dpi.LogicalSize };
}

/** GET JSON: en la app lo hace Rust (sin CORS); en el navegador, fetch. */
async function getJson(url) {
  if (tauri) return JSON.parse(await tauri.invoke("http_get", { url }));
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("nebula." + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem("nebula." + k, JSON.stringify(v)); } catch {} },
};

// ---------- Ajustes ----------
const DEFAULTS = {
  fx: "stars", fxIntensity: 1, fxSpeed: 1,
  bgOpacity: 0.55, panelOpacity: 0.06, blur: 24, radius: 16,
  accent: "#8b7cff", tint: "#0b0a1a", theme: "dark",
  wallpaper: "", wallOpacity: 0.6, wallBlur: 0, coverBg: false,
  jamendoId: "", compact: false, crossfade: true,
  glass: "normal", city: "", ytKey: "",
  lyricsStyle: "centered", lyBlur: 4, lyDim: 0.25, lyBg: "cover",
  eqOn: false, eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], eqPreset: "flat",
};
const ACCENTS = ["#8b7cff", "#ff6b9a", "#ff9f43", "#ffd166", "#3ff5c8", "#4cc9f0", "#5aa8ff", "#a0e75a", "#ffffff"];
let settings = { ...DEFAULTS, ...store.get("settings", {}) };

const fx = new Effects($("#fx"));
const root = document.documentElement;

function applySettings() {
  const s = settings;
  root.style.setProperty("--accent", s.accent);
  root.style.setProperty("--on-accent", isLight(s.accent) ? "#14121f" : "#ffffff");
  root.style.setProperty("--tint", s.tint);
  root.style.setProperty("--bg-opacity", s.bgOpacity);
  root.style.setProperty("--panel-opacity", s.panelOpacity);
  root.style.setProperty("--blur", s.blur + "px");
  root.style.setProperty("--radius", s.radius + "px");
  root.style.setProperty("--wall-opacity", s.wallOpacity);
  root.style.setProperty("--wall-blur", s.wallBlur + "px");
  root.dataset.theme = themeById(s.theme)?.mode || s.theme;
  root.dataset.glass = s.glass;
  root.dataset.lyrics = s.lyricsStyle;
  root.dataset.lyBg = s.lyBg;
  root.style.setProperty("--ly-blur", s.lyBlur + "px");
  root.style.setProperty("--ly-dim", s.lyDim);
  root.dataset.compact = s.compact;
  const auto = s.fx === "auto";
  fx.set({ type: auto ? autoState.fx : s.fx, intensity: +s.fxIntensity, speed: +s.fxSpeed, accent: s.accent });
  $("#bg-sky").classList.toggle("on", auto);
  $("#bg-sky").style.background = PERIODS[autoState.period].sky;
  $("#weather-box").classList.toggle("show", auto);
  updateWallpaper();
  $$(".fx-opt").forEach((b) => b.classList.toggle("active", b.dataset.fx === s.fx));
  $$(".swatch").forEach((b) => b.classList.toggle("active", b.dataset.c === s.accent));
  store.set("settings", s);
  refreshWaveColors();
}

// ---------- Modo "Clima y hora" ----------
const autoState = { fx: "stars", period: periodFor(), weather: null, error: "" };
let weatherTimer = 0;

function refreshAuto() {
  autoState.period = periodFor();
  const w = autoState.weather;
  autoState.fx = pickEffect(w ? describe(w.code).fx : null, autoState.period, w?.isDay);
  const st = $("#weather-status");
  const when = PERIODS[autoState.period].name;
  if (autoState.error) st.innerHTML = `⚠ ${escapeHtml(autoState.error)} · uso solo la hora (${when})`;
  else if (w) {
    const d = describe(w.code);
    st.innerHTML = `${d.icon} <b>${escapeHtml(w.place)}</b> · ${w.temp}° · ${d.label} · ${when}`;
  } else st.textContent = settings.city ? "Consultando el clima…" : `Sin ciudad: uso solo la hora (${when}).`;
  if (settings.fx === "auto") applySettings();
}

async function updateWeather() {
  clearTimeout(weatherTimer);
  autoState.error = "";
  const city = settings.city.trim();
  if (!city) { autoState.weather = null; refreshAuto(); return; }
  try {
    let geo = store.get("geo", null);
    if (!geo || geo.query !== city) {
      geo = { query: city, ...(await geocode(getJson, city)) };
      store.set("geo", geo);
    }
    autoState.weather = { ...(await currentWeather(getJson, geo)), place: geo.name };
  } catch (e) {
    autoState.weather = null;
    autoState.error = e.message?.startsWith("No encontré") ? e.message : "No pude consultar el clima";
  }
  refreshAuto();
  weatherTimer = setTimeout(updateWeather, 15 * 60 * 1000); // cada 15 minutos
}
setInterval(refreshAuto, 60 * 1000); // la hora del día se revisa cada minuto

// ---------- Desplegables con blur ----------
const CHEV = `<svg class="chev" viewBox="0 0 24 24"><path d="m7 9 5 5 5-5z"/></svg>`;
let openMenu = null;
function closeMenu() {
  if (!openMenu) return;
  openMenu.menu.remove();
  openMenu.btn.classList.remove("open");
  openMenu = null;
}
function makeDropdown(el, options, get, set) {
  const label = (o) => `<span class="dd-label">${o.color ? `<span class="dd-dot" style="background:${o.color}"></span>` : ""}${escapeHtml(o.name)}</span>`;
  const render = () => {
    const cur = options.find((o) => o.id === get()) || options[0];
    el.innerHTML = `<button class="dd-btn" type="button">${label(cur)}${CHEV}</button>`;
    const btn = el.firstChild;
    btn.onclick = (e) => {
      e.stopPropagation();
      const wasMine = openMenu?.btn === btn;
      closeMenu();
      if (wasMine) return;
      const menu = document.createElement("div");
      menu.className = "dd-menu";
      menu.innerHTML = options.map((o) => `<button class="dd-opt ${o.id === get() ? "sel" : ""}" data-id="${o.id}">${label(o)}</button>`).join("");
      document.body.appendChild(menu);
      const r = btn.getBoundingClientRect();
      const h = Math.min(menu.scrollHeight, 320);
      const below = innerHeight - r.bottom > h + 12;
      menu.style.left = Math.min(r.left, innerWidth - menu.offsetWidth - 10) + "px";
      menu.style.top = (below ? r.bottom + 6 : r.top - h - 6) + "px";
      menu.style.minWidth = r.width + "px";
      menu.onclick = (ev) => {
        const o = ev.target.closest(".dd-opt");
        if (!o) return;
        set(o.dataset.id);
        closeMenu();
        render();
      };
      btn.classList.add("open");
      openMenu = { menu, btn };
    };
  };
  render();
  return render;
}
document.addEventListener("click", (e) => openMenu && !openMenu.menu.contains(e.target) && closeMenu());
addEventListener("resize", closeMenu);

// ---------- Reflejo del vidrio líquido (sigue al mouse) ----------
document.addEventListener("mousemove", (e) => {
  if (settings.glass !== "liquid") return;
  for (const el of document.querySelectorAll(".glass")) {
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", e.clientX - r.left + "px");
    el.style.setProperty("--my", e.clientY - r.top + "px");
  }
}, { passive: true });

/** true si el color es claro (para poner texto oscuro encima). */
function isLight(hex) {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 165;
}

function updateWallpaper() {
  const cover = settings.coverBg && current()?.coverUrl;
  const src = cover || settings.wallpaper;
  $("#bg-wallpaper").style.backgroundImage = src ? `url("${src}")` : "none";
}

function setFill(el) {
  const min = +el.min || 0, max = +el.max || 100;
  el.style.setProperty("--fill", ((el.value - min) / (max - min)) * 100 + "%");
}

let cityTimer = 0;
function buildSettingsUI() {
  $("#fx-grid").innerHTML = EFFECTS.map((e) => `<button class="fx-opt" data-fx="${e.id}"><span>${e.icon}</span>${e.name}</button>`).join("");
  $("#fx-grid").onclick = (e) => {
    const b = e.target.closest(".fx-opt");
    if (b) { settings.fx = b.dataset.fx; applySettings(); if (settings.fx === "auto") refreshAuto(); }
  };
  makeDropdown($("#dd-theme"), THEMES.map((t) => ({ id: t.id, name: t.name, color: t.accent })), () => settings.theme, (id) => {
    const t = themeById(id);
    Object.assign(settings, { theme: id, tint: t.tint, accent: t.accent });
    $("#s-accent").value = t.accent;
    $("#s-tint").value = t.tint;
    applySettings();
  });
  makeDropdown($("#dd-glass"), GLASS_STYLES, () => settings.glass, (id) => { settings.glass = id; applySettings(); });
  makeDropdown($("#dd-lyrics"), [{ id: "centered", name: "Centrado" }, { id: "transparent", name: "Transparente" }, { id: "classic", name: "Clásico" }], () => settings.lyricsStyle, (id) => {
    settings.lyricsStyle = id;
    applySettings();
    placeYouTube();
  });
  makeDropdown($("#dd-lybg"), [
    { id: "cover", name: "Carátula de la canción" },
    { id: "wallpaper", name: "Mi fondo de pantalla" },
    { id: "desktop", name: "Escritorio (transparente)" },
  ], () => settings.lyBg, (id) => {
    settings.lyBg = id;
    if (id === "wallpaper" && !settings.wallpaper) toast("Elegí una imagen en Personalizar → Fondo de pantalla");
    applySettings();
    setLyArt(lyArtUrl);
  });
  $("#swatches").innerHTML = ACCENTS.map((c) => `<button class="swatch" data-c="${c}" style="background:${c}"></button>`).join("");
  $("#swatches").onclick = (e) => {
    const b = e.target.closest(".swatch");
    if (b) { settings.accent = b.dataset.c; $("#s-accent").value = b.dataset.c; applySettings(); }
  };
  for (const key of Object.keys(DEFAULTS)) {
    const el = $("#s-" + key);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = settings[key];
    else el.value = settings[key];
    if (el.type === "range") setFill(el);
    el.addEventListener("input", () => {
      settings[key] = el.type === "checkbox" ? el.checked : el.type === "range" ? +el.value : el.value.trim();
      if (el.type === "range") setFill(el);
      applySettings();
      if (key === "jamendoId") exploreLoaded = false;
      if (key === "city") { clearTimeout(cityTimer); cityTimer = setTimeout(updateWeather, 900); }
    });
  }
  $("#pick-wallpaper").onclick = async () => {
    if (tauri) {
      const file = await tauri.open({ filters: [{ name: "Imagen", extensions: ["jpg", "jpeg", "png", "webp", "gif", "avif"] }] });
      if (file) { settings.wallpaper = tauri.fileSrc(file); applySettings(); }
    } else {
      pickFiles("image/*", false, (files) => { settings.wallpaper = URL.createObjectURL(files[0]); applySettings(); });
    }
  };
  $("#clear-wallpaper").onclick = () => { settings.wallpaper = ""; applySettings(); };
  $("#reset-settings").onclick = () => {
    const id = settings.jamendoId;
    settings = { ...DEFAULTS, jamendoId: id };
    buildSettingsUI();
    applySettings();
    toast("Ajustes restablecidos");
  };
}

// ---------- Biblioteca y estado ----------
const coverCache = new Map();
let folders = store.get("folders", []);
let library = store.get("library", []).map(localTrack);
const liked = new Map(store.get("liked", []).map((t) => [t.id, t]));
let queue = [];
let qi = -1;
let shuffle = store.get("shuffle", false);
let repeat = store.get("repeat", "off"); // off | all | one

function localTrack(t) {
  return {
    id: t.path, path: t.path, title: t.title, artist: t.artist, album: t.album || "",
    duration: t.duration || 0, local: true,
    src: t.src || (tauri ? tauri.fileSrc(t.path) : ""),
    coverUrl: t.coverUrl || coverCache.get(t.path) || null,
  };
}

const plain = (t) => ({ id: t.id, path: t.path, yt: t.yt, title: t.title, artist: t.artist, album: t.album, duration: t.duration, local: t.local, src: t.local ? undefined : t.src, coverUrl: t.local ? undefined : t.coverUrl });
const saveLiked = () => store.set("liked", [...liked.values()].map(plain));

async function loadCover(t) {
  if (t.coverUrl || !t.local || !tauri) return t.coverUrl;
  if (coverCache.has(t.path)) return (t.coverUrl = coverCache.get(t.path));
  const url = await tauri.invoke("get_cover", { path: t.path }).catch(() => null);
  coverCache.set(t.path, url);
  return (t.coverUrl = url);
}

async function scanAll() {
  if (!tauri) return;
  $("#lib-info").textContent = "Buscando música…";
  const seen = new Set();
  const all = [];
  for (const f of folders) {
    try {
      for (const t of await tauri.invoke("scan_folder", { path: f })) {
        if (!seen.has(t.path)) { seen.add(t.path); all.push(t); }
      }
    } catch (e) { toast("No pude leer " + f); }
  }
  library = all.map(localTrack);
  store.set("library", all);
  renderLibrary();
}

async function addFolder() {
  if (tauri) {
    const dir = await tauri.open({ directory: true, multiple: false, title: "Elegí tu carpeta de música" });
    if (!dir || folders.includes(dir)) return;
    folders.push(dir);
    store.set("folders", folders);
    await scanAll();
    toast(`${library.length} canciones en tu biblioteca`);
  } else {
    pickFiles("audio/*", true, (files) => {
      const add = [...files].filter((f) => f.type.startsWith("audio/") || /\.(mp3|flac|ogg|opus|m4a|wav)$/i.test(f.name)).map((f) => ({
        id: "blob:" + f.webkitRelativePath + f.name, path: f.name, title: f.name.replace(/\.[^.]+$/, ""),
        artist: f.webkitRelativePath.split("/").slice(-2, -1)[0] || "Desconocido", album: "", duration: 0, local: true, src: URL.createObjectURL(f),
      }));
      library = library.concat(add);
      renderLibrary();
    });
  }
}

function pickFiles(accept, directory, cb) {
  const input = Object.assign(document.createElement("input"), { type: "file", accept, multiple: true });
  if (directory) input.webkitdirectory = true;
  input.onchange = () => input.files.length && cb(input.files);
  input.click();
}

// ---------- Jamendo ----------
const GENRES = [["", "Populares"], ["lofi", "Lo-fi"], ["chillout", "Chill"], ["ambient", "Ambient"], ["electronic", "Electrónica"], ["rock", "Rock"], ["jazz", "Jazz"], ["hiphop", "Hip-hop"], ["pop", "Pop"], ["acoustic", "Acústica"], ["classical", "Clásica"], ["latin", "Latina"]];
let exploreLoaded = false;
let exploreToken = 0;
let exploreTracks = [];
let genre = "";

async function jamendo(params) {
  if (!settings.jamendoId) throw new Error("no-id");
  const q = new URLSearchParams({ client_id: settings.jamendoId, format: "json", limit: "60", audioformat: "mp32", imagesize: "600", ...params });
  const data = await getJson("https://api.jamendo.com/v3.0/tracks/?" + q);
  if (data.headers?.status !== "success") throw new Error(data.headers?.error_message || "Error de Jamendo");
  return (data.results || []).filter((r) => r.audio).map((r) => ({
    id: "jam:" + r.id, title: r.name, artist: r.artist_name, album: r.album_name || "",
    duration: r.duration, src: r.audio, coverUrl: r.album_image || r.image, local: false,
  }));
}

async function loadExplore(search = "") {
  const msg = $("#explore-msg");
  if (!settings.jamendoId) {
    msg.innerHTML = "Para explorar música libre necesitás un <b>Client ID de Jamendo</b> (gratis).<br>Ponelo en <b>Personalizar → Jamendo</b>.";
    msg.classList.remove("hidden");
    $("#explore-list").innerHTML = "";
    return;
  }
  msg.classList.add("hidden");
  if (search && search.length < 2) {
    $("#explore-list").innerHTML = `<div class="empty">Escribí al menos 2 letras para buscar.</div>`;
    return;
  }
  $("#explore-list").innerHTML = `<div class="empty">Cargando…</div>`;
  const token = ++exploreToken;
  try {
    // Jamendo a veces devuelve vacío con ciertos parámetros (por ejemplo "order").
    // Se prueban varias formas y se recuerda cuál funcionó para ir directo la próxima vez.
    const kind = search ? "search" : genre ? "genre" : "popular";
    const attempts = {
      search: [{ search, boost: "popularity_month" }, { search }, { namesearch: search }],
      genre: [{ fuzzytags: genre, boost: "popularity_month" }, { fuzzytags: genre }, { tags: genre }, { search: genre }],
      popular: [{ order: "popularity_week_desc" }, { boost: "popularity_week" }, { featured: "1" }, {}],
    }[kind];
    const start = Math.min(store.get("jamendoWorks", {})[kind] ?? 0, attempts.length - 1);
    const order = [...attempts.slice(start), ...attempts.slice(0, start)];
    let tracks = [];
    let lastError = null;
    for (const params of order) {
      try {
        tracks = await jamendo(params);
      } catch (err) {
        if (err.message === "no-id") throw err;
        lastError = err; // una alternativa falló: se prueba la siguiente
        tracks = [];
      }
      if (token !== exploreToken) return;
      if (tracks.length) {
        store.set("jamendoWorks", { ...store.get("jamendoWorks", {}), [kind]: attempts.indexOf(params) });
        break;
      }
    }
    if (token !== exploreToken) return; // ya se pidió otra cosa
    if (!tracks.length && lastError) throw lastError;
    exploreTracks = tracks;
    exploreLoaded = true;
    renderList($("#explore-list"), exploreTracks, "No encontré nada con eso.");
  } catch (e) {
    if (token !== exploreToken) return;
    $("#explore-list").innerHTML = "";
    msg.innerHTML = e.message === "no-id" ? "Falta el Client ID." : "No pude conectar con Jamendo: " + escapeHtml(e.message);
    msg.classList.remove("hidden");
  }
}

function buildGenres() {
  $("#genres").innerHTML = GENRES.map(([g, n]) => `<button class="chip ${g === genre ? "active" : ""}" data-g="${g}">${n}</button>`).join("");
  $("#genres").onclick = (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    genre = b.dataset.g;
    $("#search").value = "";
    buildGenres();
    loadExplore();
  };
}

// ---------- YouTube ----------
/** Acomoda el video sobre su lugar en el diseño: la carátula de las letras o el hueco de la barra lateral. */
function placeYouTube() {
  const box = $("#yt-box");
  if (box.classList.contains("hidden")) return;
  requestAnimationFrame(() => {
    const slot = miniOpen ? $("#mini-art") : lyricsOpen ? $("#ly-cover") : $("#yt-slot");
    const r = slot.getBoundingClientRect();
    if (r.width >= 200 && r.height >= 200) {
      box.classList.add("docked");
      Object.assign(box.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    } else {
      // No hay lugar de 200×200 (ventana angosta): queda flotando en la esquina
      box.classList.remove("docked");
      Object.assign(box.style, { left: "", top: "", width: "", height: "" });
    }
  });
}
addEventListener("resize", placeYouTube);
new ResizeObserver(placeYouTube).observe($("#yt-slot"));
new ResizeObserver(placeYouTube).observe($("#ly-cover"));

const YT_CHIPS = ["Éxitos 2026", "Reggaetón", "Pop latino", "Lo-fi", "Rock en español", "Salsa", "Electrónica", "Vallenato", "Rap"];
let ytTracks = store.get("ytLast", []);
let ytToken = 0;

async function loadYouTube(query) {
  const msg = $("#yt-msg");
  if (!settings.ytKey) {
    msg.innerHTML = "Para buscar en YouTube necesitás una <b>clave de API de Google</b> (gratis).<br>Ponela en <b>Personalizar → YouTube</b>.";
    msg.classList.remove("hidden");
    $("#yt-list").innerHTML = "";
    return;
  }
  msg.classList.add("hidden");
  if (!query || query.trim().length < 2) return;
  const token = ++ytToken;
  $("#yt-list").innerHTML = `<div class="empty">Buscando en YouTube…</div>`;
  try {
    const tracks = await searchYouTube(getJson, settings.ytKey, query.trim());
    if (token !== ytToken) return;
    ytTracks = tracks;
    store.set("ytLast", tracks);
    renderList($("#yt-list"), ytTracks, "No encontré nada con eso.");
  } catch (e) {
    if (token !== ytToken) return;
    $("#yt-list").innerHTML = "";
    const text = String(e.message || e);
    msg.innerHTML = /quota|rateLimit/i.test(text)
      ? "Se acabó el cupo de búsquedas de YouTube por hoy. Mañana se renueva (las búsquedas ya hechas siguen guardadas)."
      : /API key|API_KEY|keyInvalid|badRequest|403|400/i.test(text) ? "La clave de API de YouTube no funciona. Revisala en <b>Personalizar → YouTube</b>." : "No pude buscar en YouTube: " + escapeHtml(text);
    msg.classList.remove("hidden");
  }
}

function buildYtChips() {
  $("#yt-chips").innerHTML = YT_CHIPS.map((q) => `<button class="chip" data-q="${q}">${q}</button>`).join("");
  $("#yt-chips").onclick = (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    $$("#yt-chips .chip").forEach((c) => c.classList.toggle("active", c === b));
    $("#search").value = b.dataset.q;
    loadYouTube(b.dataset.q);
  };
}

// ---------- Renderizado de listas ----------
const fmt = (s) => (!s || !isFinite(s) ? "0:00" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);
const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const HEART = `<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.5-9.3C1 8 3.4 4.5 7 4.5c2 0 3.6 1.1 5 2.8 1.4-1.7 3-2.8 5-2.8 3.6 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21Z"/></svg>`;
const EQ = `<span class="eq"><i></i><i></i><i></i></span>`;

const coverObserver = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    coverObserver.unobserve(en.target);
    const t = en.target._track;
    loadCover(t).then((url) => url && (en.target.style.backgroundImage = `url("${url}")`));
  }
}, { rootMargin: "200px" });

function filterTracks(tracks) {
  const q = $("#search").value.trim().toLowerCase();
  if (!q || activeView === "explore" || activeView === "youtube") return tracks;
  return tracks.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
}

function renderList(container, tracks, emptyHtml) {
  const list = filterTracks(tracks);
  container.innerHTML = "";
  container._tracks = list;
  if (!list.length) { container.innerHTML = `<div class="empty">${emptyHtml}</div>`; return; }
  const cur = current();
  const frag = document.createDocumentFragment();
  list.forEach((t, i) => {
    const row = document.createElement("div");
    const isCur = cur && cur.id === t.id;
    row.className = "row-track" + (isCur ? " playing" + (audio.paused ? " paused" : "") : "");
    row.dataset.i = i;
    row.innerHTML = `
      <div class="num">${isCur ? EQ : i + 1}</div>
      <div class="art"></div>
      <div class="t-main"><div class="t-title">${escapeHtml(t.title)}</div><div class="t-sub">${escapeHtml(t.artist)}</div></div>
      <div class="t-album">${escapeHtml(t.album)}</div>
      <button class="heart ${liked.has(t.id) ? "on" : ""}" title="Favorita">${HEART}</button>
      <div class="dur">${fmt(t.duration)}</div>`;
    const art = row.querySelector(".art");
    art._track = t;
    if (t.coverUrl) art.style.backgroundImage = `url("${t.coverUrl}")`;
    else if (t.local) coverObserver.observe(art);
    frag.appendChild(row);
  });
  container.appendChild(frag);
}

function onListClick(e) {
  const container = e.currentTarget;
  const row = e.target.closest(".row-track");
  if (!row) return;
  const t = container._tracks[+row.dataset.i];
  if (e.target.closest(".heart")) { toggleLike(t); return; }
  if (e.type === "dblclick" || matchMedia("(pointer: coarse)").matches) {
    if (container.id === "queue-list") { qi = queue.indexOf(t); playCurrent(); }
    else playList(container._tracks, +row.dataset.i);
  }
}

function renderLibrary() {
  const total = library.reduce((a, t) => a + (t.duration || 0), 0);
  $("#lib-info").textContent = library.length ? `${library.length} canciones · ${Math.round(total / 60)} min` : tauri ? "Agregá una carpeta con tu música." : "Modo navegador: agregá una carpeta para probar.";
  $("#folders").innerHTML = folders.map((f, i) => `<span class="chip">📁 ${escapeHtml(f.split(/[\\/]/).pop() || f)}<button class="x" data-rm="${i}" title="Quitar">✕</button></span>`).join("");
  renderList($("#lib-list"), library, "Tu biblioteca está vacía.<br>Tocá <b>+ Agregar carpeta</b> y elegí donde tenés tus canciones.");
}

const renderLiked = () => renderList($("#liked-list"), [...liked.values()], "Todavía no tenés favoritas. Tocá ♥ en cualquier canción.");
const renderQueue = () => renderList($("#queue-list"), queue, "La cola está vacía.");

function renderActive() {
  ({ library: renderLibrary, liked: renderLiked, queue: renderQueue, explore: () => exploreLoaded && renderList($("#explore-list"), exploreTracks, "Nada por acá."),
    youtube: () => (settings.ytKey ? renderList($("#yt-list"), ytTracks, "Buscá algo arriba o tocá un género.") : loadYouTube()) })[activeView]?.();
}

// ---------- Navegación ----------
let activeView = "library";
function showView(v) {
  activeView = v;
  $$(".nav").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  $$(".view").forEach((s) => s.classList.toggle("active", s.id === "view-" + v));
  $("#search").placeholder = v === "explore" ? "Buscar en Jamendo…" : v === "youtube" ? "Buscar en YouTube y apretar Enter…" : "Buscar canciones, artistas, álbumes…";
  if (v === "explore" && !exploreLoaded) loadExplore();
  renderActive();
}

// ---------- Reproductor ----------
const audio = new PlayerEngine({
  ytMount: $("#yt-mount"),
  onModeChange: (isYt) => {
    $("#yt-box").classList.toggle("hidden", !isYt);
    document.body.classList.toggle("yt-on", isYt);
    placeYouTube();
  },
});
audio.volume = store.get("volume", 0.8);
const current = () => queue[qi];

function playList(tracks, index) {
  queue = [...tracks];
  qi = index;
  if (shuffle) {
    const first = queue.splice(qi, 1)[0];
    queue.sort(() => Math.random() - 0.5);
    queue.unshift(first);
    qi = 0;
  }
  playCurrent();
}

async function playCurrent() {
  const t = current();
  if (!t) return;
  try {
    await audio.load(t);
    audio.volume = store.get("volume", 0.8);
    await audio.play();
  } catch (e) { toast(t.yt ? "No pude cargar YouTube" : "No se pudo reproducir: " + t.title); }
  updateNowPlaying();
  loadCover(t).then(() => { updateNowPlaying(); updateWallpaper(); });
}

function updateNowPlaying() {
  const t = current();
  $("#np-title").textContent = t ? t.title : "Nada sonando";
  $("#np-artist").textContent = t ? t.artist : "Elegí una canción";
  $("#np-cover").style.backgroundImage = t?.coverUrl ? `url("${t.coverUrl}")` : "none";
  $("#np-like").classList.toggle("on", !!t && liked.has(t.id));
  document.title = t ? `${t.title} · ${t.artist}` : "Nebula";
  if (lyricsOpen) loadLyricsFor(t);
  if (miniOpen) updateMini();
  if ("mediaSession" in navigator && t) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album, artwork: t.coverUrl ? [{ src: t.coverUrl }] : [] });
  }
  renderActive();
}

function next(auto = false) {
  if (!queue.length) return;
  if (auto && repeat === "one") { audio.currentTime = 0; audio.play(); return; }
  if (qi < queue.length - 1) qi++;
  else if (repeat === "all" || !auto) qi = 0;
  else { audio.pause(); return; }
  playCurrent();
}
function prev() {
  if (audio.currentTime > 3 || qi <= 0) { audio.currentTime = 0; return; }
  qi--;
  playCurrent();
}

function fadeTo(target, ms = 220) {
  return new Promise((res) => {
    if (!settings.crossfade) { audio.volume = target; return res(); }
    const start = audio.volume, t0 = performance.now();
    const step = (now) => {
      const k = Math.min((now - t0) / ms, 1);
      audio.volume = start + (target - start) * k;
      k < 1 ? requestAnimationFrame(step) : res();
    };
    requestAnimationFrame(step);
  });
}

async function togglePlay() {
  if (!current()) {
    const list = activeView === "liked" ? [...liked.values()] : activeView === "explore" ? exploreTracks : activeView === "youtube" ? ytTracks : library;
    if (list.length) playList(filterTracks(list), 0);
    return;
  }
  const vol = store.get("volume", 0.8);
  if (audio.paused) { audio.volume = 0; await audio.play(); fadeTo(vol); }
  else { await fadeTo(0); audio.pause(); audio.volume = vol; }
}

function toggleLike(t) {
  if (!t) return;
  if (liked.has(t.id)) liked.delete(t.id);
  else liked.set(t.id, t);
  saveLiked();
  updateNowPlaying();
}

function updateModes() {
  $("#btn-shuffle").classList.toggle("on", shuffle);
  $("#btn-repeat").classList.toggle("on", repeat !== "off");
  $("#repeat-one").classList.toggle("show", repeat === "one");
  store.set("shuffle", shuffle);
  store.set("repeat", repeat);
}

const PLAY = `<path d="M8 5v14l11-7z"/>`;
const PAUSE = `<path d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z"/>`;
audio.addEventListener("play", () => { document.body.classList.add("is-playing"); $("#play-icon").innerHTML = PAUSE; $("#ly-play-icon").innerHTML = PAUSE; $("#mini-play-icon").innerHTML = PAUSE; if (audio.isLocal && eq.enabled) audio.enableEq(eq); $$(".row-track.playing").forEach((r) => r.classList.remove("paused")); });
audio.addEventListener("pause", () => { document.body.classList.remove("is-playing"); $("#play-icon").innerHTML = PLAY; $("#ly-play-icon").innerHTML = PLAY; $("#mini-play-icon").innerHTML = PLAY; $$(".row-track.playing").forEach((r) => r.classList.add("paused")); });
audio.addEventListener("ended", () => next(true));
let errorSkips = 0;
audio.addEventListener("error", () => {
  const t = current();
  if (!t) return;
  toast(t.yt ? `YouTube no deja reproducir "${t.title}" acá, paso a la siguiente` : "Error al cargar: " + t.title);
  // Videos que no se pueden incrustar: saltar a la siguiente (con límite para no entrar en bucle)
  if (t.yt && errorSkips++ < 5 && qi < queue.length - 1) setTimeout(() => next(), 1200);
});
audio.addEventListener("play", () => (errorSkips = 0));
audio.addEventListener("loadedmetadata", () => {
  $("#t-dur").textContent = fmt(audio.duration);
  if (current() && !current().duration) current().duration = audio.duration;
});
let seeking = false;
audio.addEventListener("timeupdate", () => {
  if (seeking || !audio.duration) return;
  $("#seek").value = (audio.currentTime / audio.duration) * 1000;
  setFill($("#seek"));
  $("#t-cur").textContent = fmt(audio.currentTime);
});

// ---------- Eventos ----------
function bind() {
  $$(".nav").forEach((b) => (b.onclick = () => showView(b.dataset.view)));
  ["#lib-list", "#explore-list", "#yt-list", "#liked-list", "#queue-list"].forEach((s) => {
    $(s).addEventListener("click", onListClick);
    $(s).addEventListener("dblclick", onListClick);
  });
  $("#add-folder").onclick = addFolder;
  $("#folders").onclick = (e) => {
    const b = e.target.closest("[data-rm]");
    if (!b) return;
    folders.splice(+b.dataset.rm, 1);
    store.set("folders", folders);
    scanAll();
  };
  $("#play-all").onclick = () => library.length && playList(filterTracks(library), 0);
  $("#play-liked").onclick = () => liked.size && playList([...liked.values()], 0);
  $("#clear-queue").onclick = () => { queue = current() ? [current()] : []; qi = queue.length ? 0 : -1; renderQueue(); };

  $("#btn-play").onclick = togglePlay;
  $("#btn-next").onclick = () => next();
  $("#btn-prev").onclick = prev;
  $("#btn-shuffle").onclick = () => { shuffle = !shuffle; updateModes(); };
  $("#btn-repeat").onclick = () => { repeat = { off: "all", all: "one", one: "off" }[repeat]; updateModes(); };
  $("#btn-queue").onclick = () => showView("queue");
  $("#np-like").onclick = () => toggleLike(current());

  const seek = $("#seek");
  setFill(seek);
  seek.addEventListener("input", () => { seeking = true; setFill(seek); $("#t-cur").textContent = fmt((seek.value / 1000) * audio.duration); });
  seek.addEventListener("change", () => { if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration; seeking = false; });

  const vol = $("#volume");
  vol.value = audio.volume;
  setFill(vol);
  vol.addEventListener("input", () => { audio.volume = +vol.value; store.set("volume", +vol.value); setFill(vol); });
  let lastVol = audio.volume || 0.8;
  $("#btn-mute").onclick = () => {
    if (audio.volume > 0) { lastVol = audio.volume; audio.volume = 0; } else audio.volume = lastVol;
    vol.value = audio.volume; store.set("volume", audio.volume); setFill(vol);
  };

  let searchTimer;
  $("#search").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && activeView === "youtube") loadYouTube($("#search").value);
  });
  $("#search").addEventListener("input", () => {
    clearTimeout(searchTimer);
    if (activeView === "youtube") return; // en YouTube se busca con Enter para cuidar el cupo
    searchTimer = setTimeout(() => (activeView === "explore" ? loadExplore($("#search").value.trim()) : renderActive()), activeView === "explore" ? 450 : 80);
  });

  if (tauri) {
    $$("[data-win]").forEach((b) => (b.onclick = () => ({ minimize: () => tauri.win.minimize(), maximize: () => tauri.win.toggleMaximize(), close: () => tauri.win.close() })[b.dataset.win]()));
  } else {
    $(".win-controls").classList.add("hidden");
  }

  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input[type=text], input[type=search]")) { if (e.key === "Escape") e.target.blur(); return; }
    if (e.code === "Space") { e.preventDefault(); togglePlay(); }
    else if (e.key === "Escape" && miniOpen) toggleMini(false);
    else if (e.key.toLowerCase() === "m" && !e.ctrlKey) toggleMini();
    else if (e.key === "Escape" && lyricsOpen) closeLyrics();
    else if (e.key.toLowerCase() === "l" && !e.ctrlKey) (lyricsOpen ? closeLyrics() : openLyrics());
    else if (e.key.toLowerCase() === "f" && !e.ctrlKey && lyricsOpen) toggleFullscreen();
    else if (e.ctrlKey && e.key === "ArrowRight") next();
    else if (e.ctrlKey && e.key === "ArrowLeft") prev();
    else if (e.key === "ArrowRight") audio.currentTime += 5;
    else if (e.key === "ArrowLeft") audio.currentTime -= 5;
    else if (e.ctrlKey && e.key.toLowerCase() === "f") { e.preventDefault(); $("#search").focus(); }
  });

  if ("mediaSession" in navigator) {
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", togglePlay);
    ms.setActionHandler("pause", togglePlay);
    ms.setActionHandler("nexttrack", () => next());
    ms.setActionHandler("previoustrack", prev);
  }
}

// ---------- Letras en pantalla completa ----------
let lyricsOpen = false;
let lyrics = null; // { synced, lines, source }
let lyActive = -2;
let lyRaf = 0;

async function setFullscreen(on) {
  if (tauri) await tauri.win.setFullscreen(on).catch(() => {});
  else if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (!on && document.fullscreenElement) document.exitFullscreen?.();
}
async function toggleFullscreen() {
  const now = tauri ? await tauri.win.isFullscreen().catch(() => false) : !!document.fullscreenElement;
  setFullscreen(!now);
}

function openLyrics() {
  lyricsOpen = true;
  document.body.classList.add("lyrics-open");
  $("#lyrics-view").classList.remove("hidden");
  placeYouTube();
  setTimeout(placeYouTube, 400); // después de la animación y la pantalla completa
  setFullscreen(true);
  loadLyricsFor(current());
  cancelAnimationFrame(lyRaf);
  lyRaf = requestAnimationFrame(lyricsLoop);
}
function closeLyrics() {
  lyricsOpen = false;
  document.body.classList.remove("lyrics-open");
  $("#lyrics-view").classList.add("hidden");
  placeYouTube();
  setTimeout(placeYouTube, 400);
  setFullscreen(false);
  cancelAnimationFrame(lyRaf);
}

/** Pone la carátula en las letras y elige qué va de fondo según el ajuste "Fondo". */
let lyArtUrl = null;
function setLyArt(url) {
  lyArtUrl = url;
  $("#ly-cover").style.backgroundImage = url ? `url("${url}")` : "none";
  const bg = settings.lyBg === "wallpaper" && settings.wallpaper ? settings.wallpaper : url;
  $("#ly-bg").style.backgroundImage = bg ? `url("${bg}")` : "none";
}

/** Carátula en la mejor calidad disponible (YouTube: 1280×720 si existe). */
const hiResCache = new Map();
function hiResCover(t) {
  if (!t?.yt) return Promise.resolve(t?.coverUrl || null);
  if (hiResCache.has(t.yt)) return Promise.resolve(hiResCache.get(t.yt));
  return new Promise((resolve) => {
    const url = `https://i.ytimg.com/vi/${t.yt}/maxresdefault.jpg`;
    const img = new Image();
    // Si no existe, YouTube devuelve una imagen gris de 120×90
    img.onload = () => { const ok = img.naturalWidth > 200 ? url : t.coverUrl; hiResCache.set(t.yt, ok); resolve(ok); };
    img.onerror = () => { hiResCache.set(t.yt, t.coverUrl); resolve(t.coverUrl); };
    img.src = url;
  });
}

async function loadLyricsFor(t) {
  $("#ly-title").textContent = t ? t.title : "Nada sonando";
  $("#ly-artist").textContent = t ? t.artist : "Poné una canción para ver la letra";
  setLyArt(t?.coverUrl || null);
  if (t?.yt) hiResCover(t).then((u) => u && current()?.id === t.id && setLyArt(u));
  $("#ly-source").textContent = t ? `${t.title} · ${t.artist}` : "";
  $("#ly-source").title = "";
  lyrics = null;
  lyActive = -2;
  const box = $("#ly-lines");
  const scroll = $("#ly-scroll");
  scroll.classList.remove("plain");
  box.style.transform = "";
  if (!t) { box.innerHTML = `<div class="ly-msg">♪</div>`; return; }
  box.innerHTML = `<div class="ly-msg">Buscando la letra…</div>`;
  const id = t.id;
  const found = await findLyrics(t, {
    getJson,
    readLocal: tauri ? (path) => tauri.invoke("read_lyrics", { path }) : null,
  }).catch(() => null);
  if (current()?.id !== id) return; // cambió de canción mientras buscaba
  if (!t.coverUrl) loadCover(t).then((u) => u && current()?.id === id && setLyArt(u));
  if (!found || !found.lines.length) {
    const tip = t.local ? `<br><span style="font-size:15px">Tip: poné un archivo <b>.lrc</b> con el mismo nombre al lado de la canción.</span>` : "";
    box.innerHTML = `<div class="ly-msg">No encontré la letra de esta canción.${tip}</div>`;
    return;
  }
  lyrics = found;
  $("#ly-source").title = (found.synced ? "Letra sincronizada · " : "Letra · ") + found.source;
  scroll.classList.toggle("plain", !found.synced);
  box.classList.toggle("ly-plain", !found.synced);
  box.innerHTML = found.lines.map((l, i) => `<div class="ly-line ${l.text ? "" : "empty"}" data-i="${i}">${escapeHtml(l.text) || ""}</div>`).join("");
}

function lyricsLoop() {
  if (!lyricsOpen) return;
  const d = audio.duration || 0;
  if (!lySeeking && d) {
    $("#ly-seek").value = (audio.currentTime / d) * 1000;
    setFill($("#ly-seek"));
    $("#ly-cur").textContent = fmt(audio.currentTime);
    $("#ly-dur").textContent = fmt(d);
  }
  if (lyrics?.synced) {
    const i = lineAt(lyrics.lines, audio.currentTime);
    if (i !== lyActive) {
      lyActive = i;
      const els = $("#ly-lines").children;
      for (let k = 0; k < els.length; k++) {
        els[k].classList.toggle("active", k === i);
        els[k].classList.toggle("past", k < i);
      }
      const target = els[Math.max(i, 0)];
      if (target) {
        const h = $("#ly-scroll").clientHeight;
        $("#ly-lines").style.transform = `translateY(${h * 0.38 - target.offsetTop - target.offsetHeight / 2}px)`;
      }
    }
  }
  lyRaf = requestAnimationFrame(lyricsLoop);
}
let lySeeking = false;

function bindLyrics() {

  $("#btn-lyrics").onclick = openLyrics;
  $("#ly-close").onclick = closeLyrics;
  $("#ly-fs").onclick = toggleFullscreen;
  $("#ly-play").onclick = togglePlay;
  $("#ly-next").onclick = () => next();
  $("#ly-prev").onclick = prev;
  $("#ly-lines").onclick = (e) => {
    const line = e.target.closest(".ly-line");
    if (!line || !lyrics?.synced) return;
    audio.currentTime = lyrics.lines[+line.dataset.i].t;
    lyActive = -2;
  };
  const seek = $("#ly-seek");
  seek.addEventListener("input", () => { lySeeking = true; setFill(seek); });
  seek.addEventListener("change", () => { if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration; lySeeking = false; lyActive = -2; });
  addEventListener("resize", () => (lyActive = -2));
}

// ---------- Mini reproductor + ecualizador ----------
const eq = new Equalizer(settings.eqGains, settings.eqOn);
let miniOpen = false;
let miniTab = "eq";
let miniRaf = 0;
let miniLyrics = null;
let savedSize = null;
let pinned = false;

async function toggleMini(force) {
  const open = force ?? !miniOpen;
  if (open === miniOpen) return;
  miniOpen = open;
  if (open && lyricsOpen) closeLyrics();
  document.body.classList.toggle("mini-open", open);
  $("#mini-view").classList.toggle("hidden", !open);
  if (open) { updateMini(); cancelAnimationFrame(miniRaf); miniRaf = requestAnimationFrame(miniLoop); }
  else cancelAnimationFrame(miniRaf);
  placeYouTube();
  setTimeout(placeYouTube, 400);
  if (!tauri) return;
  // Achicar la ventana (si el gestor de ventanas lo permite) y volver al tamaño anterior al salir
  try {
    const w = tauri.win;
    if (open) {
      if (await w.isMaximized()) await w.unmaximize();
      const scale = await w.scaleFactor();
      const size = await w.innerSize();
      savedSize = { width: size.width / scale, height: size.height / scale };
      await w.setMinSize(new tauri.LogicalSize(360, 420));
      await w.setSize(new tauri.LogicalSize(440, 700));
    } else {
      if (pinned) { pinned = false; $("#mini-pin").classList.remove("on"); await w.setAlwaysOnTop(false); }
      if (savedSize) await w.setSize(new tauri.LogicalSize(savedSize.width, savedSize.height));
      await w.setMinSize(new tauri.LogicalSize(760, 520));
    }
  } catch (e) { console.warn(e); }
  setTimeout(placeYouTube, 300);
}

function updateMini() {
  const t = current();
  $("#mini-title").textContent = t ? t.title : "Nada sonando";
  $("#mini-artist").textContent = t ? t.artist : "Elegí una canción";
  const setArt = (u) => {
    $("#mini-art").style.backgroundImage = u ? `url("${u}")` : "none";
    const bg = settings.lyBg === "wallpaper" && settings.wallpaper ? settings.wallpaper : u;
    $("#mini-bg").style.backgroundImage = bg ? `url("${bg}")` : "none";
  };
  setArt(t?.coverUrl);
  if (t) {
    if (t.yt) hiResCover(t).then((u) => current()?.id === t.id && setArt(u));
    else if (!t.coverUrl) loadCover(t).then((u) => u && current()?.id === t.id && setArt(u));
  }
  updateEqState();
  miniLyrics = null;
  if (t && miniTab === "lyrics") loadMiniLyrics(t);
}

function updateEqState() {
  const t = current();
  const canEq = !t || (t.local && !t.yt);
  $("#mini-eq").classList.toggle("disabled", !canEq);
  $("#eq-note").textContent = canEq ? (eq.enabled ? "" : "Activalo para escuchar los cambios") : "El ecualizador funciona con tu música local (YouTube y Jamendo no lo permiten).";
}

async function loadMiniLyrics(t) {
  const box = $("#mini-ly");
  box.innerHTML = `<div class="msg">Buscando la letra…</div>`;
  const found = await findLyrics(t, { getJson, readLocal: tauri ? (path) => tauri.invoke("read_lyrics", { path }) : null }).catch(() => null);
  if (current()?.id !== t.id) return;
  miniLyrics = found;
  if (!found?.lines.length) box.innerHTML = `<div class="msg">No encontré la letra de esta canción.</div>`;
  else if (!found.synced) box.innerHTML = found.lines.slice(0, 8).map((l) => `<div>${escapeHtml(l.text)}</div>`).join("");
  else miniLyrics.last = -2;
}

function miniLoop() {
  if (!miniOpen) return;
  const d = audio.duration || 0;
  if (!miniSeeking && d) {
    $("#mini-seek").value = (audio.currentTime / d) * 1000;
    $("#mini-cur").textContent = fmt(audio.currentTime);
    $("#mini-dur").textContent = fmt(d);
  }
  if (miniTab === "lyrics" && miniLyrics?.synced) {
    const i = lineAt(miniLyrics.lines, audio.currentTime);
    if (i !== miniLyrics.last) {
      miniLyrics.last = i;
      const rows = [];
      for (let k = i - 2; k <= i + 2; k++) {
        const l = miniLyrics.lines[k];
        rows.push(`<div class="${k === i ? "active" : ""}">${l ? escapeHtml(l.text) || "♪" : "&nbsp;"}</div>`);
      }
      $("#mini-ly").innerHTML = rows.join("");
    }
  }
  miniRaf = requestAnimationFrame(miniLoop);
}
let miniSeeking = false;

function renderEq() {
  $("#eq-bands").innerHTML = BANDS.map((f, i) => `
    <div class="eq-band">
      <span class="eq-db" id="eq-db-${i}">${fmtDb(eq.gains[i])}</span>
      <div class="eq-slot"><input type="range" min="-12" max="12" step="1" value="${eq.gains[i]}" data-band="${i}" /></div>
      <span>${BAND_LABELS[i]}</span>
    </div>`).join("");
  $$("#eq-bands input").forEach(setFill);
  $("#eq-presets").innerHTML = PRESETS.map((p) => `<button class="eq-preset ${p.id === settings.eqPreset ? "active" : ""}" data-p="${p.id}">${p.name}</button>`).join("");
  $("#eq-on").checked = eq.enabled;
}
const fmtDb = (v) => (v > 0 ? "+" : "") + v;

function setEqEnabled(on) {
  eq.setEnabled(on);
  settings.eqOn = on;
  store.set("settings", settings);
  if (on && audio.isLocal) audio.enableEq(eq);
  updateEqState();
}

function bindMini() {
  $("#btn-mini").onclick = () => toggleMini();
  $("#player .now").addEventListener("dblclick", (e) => { if (!e.target.closest("button")) toggleMini(); });
  $("#mini-close").onclick = () => toggleMini(false);
  $("#mini-play").onclick = togglePlay;
  $("#mini-next").onclick = () => next();
  $("#mini-prev").onclick = prev;
  $("#mini-pin").onclick = async () => {
    pinned = !pinned;
    $("#mini-pin").classList.toggle("on", pinned);
    if (tauri) await tauri.win.setAlwaysOnTop(pinned).catch(() => {});
  };
  const seek = $("#mini-seek");
  seek.addEventListener("input", () => (miniSeeking = true));
  seek.addEventListener("change", () => { if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration; miniSeeking = false; });
  $$(".mini-tab").forEach((b) => (b.onclick = () => {
    miniTab = b.dataset.tab;
    $$(".mini-tab").forEach((x) => x.classList.toggle("active", x === b));
    $("#mini-eq").classList.toggle("hidden", miniTab !== "eq");
    $("#mini-lyrics").classList.toggle("hidden", miniTab !== "lyrics");
    if (miniTab === "lyrics" && current()) loadMiniLyrics(current());
  }));
  $("#eq-on").onchange = (e) => setEqEnabled(e.target.checked);
  $("#eq-bands").addEventListener("input", (e) => {
    const i = +e.target.dataset.band;
    if (Number.isNaN(i)) return;
    const v = +e.target.value;
    eq.setGain(i, v);
    setFill(e.target);
    $("#eq-db-" + i).textContent = fmtDb(v);
    settings.eqGains = [...eq.gains];
    settings.eqPreset = "custom";
    $$(".eq-preset").forEach((b) => b.classList.remove("active"));
    if (!eq.enabled) { setEqEnabled(true); $("#eq-on").checked = true; }
    store.set("settings", settings);
  });
  $("#eq-presets").onclick = (e) => {
    const b = e.target.closest(".eq-preset");
    if (!b) return;
    const p = PRESETS.find((x) => x.id === b.dataset.p);
    eq.setAll(p.gains);
    settings.eqGains = [...p.gains];
    settings.eqPreset = p.id;
    if (!eq.enabled && p.id !== "flat") setEqEnabled(true);
    renderEq();
    store.set("settings", settings);
  };
  renderEq();
}

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

// ---------- Inicio ----------
buildSettingsUI();
buildGenres();
buildYtChips();
applySettings();
bind();
bindLyrics();
bindMini();
setWavePlayingSource(() => !audio.paused);
["#seek", "#ly-seek", "#mini-seek"].forEach((s) => new WaveSeek($(s)));
updateWeather();
updateModes();
renderLibrary();
if (tauri && folders.length) scanAll(); // refresca la biblioteca en segundo plano
