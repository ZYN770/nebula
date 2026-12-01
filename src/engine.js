// Motor de reproducción: usa <audio> para archivos y Jamendo, y el reproductor oficial
// de YouTube (IFrame API) para videos de YouTube. Expone la misma interfaz que <audio>
// (play, pause, paused, currentTime, duration, volume y eventos), así el resto de la app
// no necesita saber cuál está sonando.

const EVENTS = ["play", "pause", "ended", "error", "loadedmetadata", "timeupdate"];

let ytApiPromise = null;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => { ytApiPromise = null; reject(new Error("No pude cargar YouTube")); };
    document.head.appendChild(s);
  });
  return ytApiPromise;
}

/** Reproductor oficial de YouTube con interfaz parecida a <audio>. */
class YouTubeAudio extends EventTarget {
  constructor(mount) {
    super();
    this.mount = mount;
    this.player = null;
    this.ready = null;
    this.state = -1;
    this._volume = 1;
    this._metaSent = false;
    this.timer = 0;
  }

  async load(videoId) {
    this._metaSent = false;
    const YT = await loadYouTubeApi();
    if (!this.player) {
      this.ready = new Promise((resolve) => {
        this.player = new YT.Player(this.mount, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: { autoplay: 1, controls: 1, playsinline: 1, rel: 0, iv_load_policy: 3, origin: location.origin },
          events: {
            onReady: () => { this.player.setVolume(this._volume * 100); resolve(); },
            onStateChange: (e) => this.onState(e.data),
            onError: (e) => this.dispatchEvent(Object.assign(new Event("error"), { code: e.data })),
          },
        });
      });
      await this.ready;
    } else {
      await this.ready;
      this.player.loadVideoById(videoId);
    }
  }

  onState(s) {
    this.state = s;
    clearInterval(this.timer);
    if (s === 1) {
      if (!this._metaSent && this.duration) { this._metaSent = true; this.dispatchEvent(new Event("loadedmetadata")); }
      this.dispatchEvent(new Event("play"));
      this.timer = setInterval(() => this.dispatchEvent(new Event("timeupdate")), 250);
    } else if (s === 2) this.dispatchEvent(new Event("pause"));
    else if (s === 0) this.dispatchEvent(new Event("ended"));
  }

  async play() { await this.ready; this.player?.playVideo(); }
  pause() { this.player?.pauseVideo(); }
  stop() { clearInterval(this.timer); this.player?.stopVideo?.(); this.state = -1; }
  get paused() { return this.state !== 1 && this.state !== 3; }
  get currentTime() { return this.player?.getCurrentTime?.() || 0; }
  set currentTime(t) { this.player?.seekTo?.(Math.max(0, t), true); }
  get duration() { return this.player?.getDuration?.() || 0; }
  get volume() { return this._volume; }
  set volume(v) { this._volume = Math.max(0, Math.min(1, v)); this.player?.setVolume?.(this._volume * 100); }
}

export class PlayerEngine extends EventTarget {
  constructor({ ytMount, onModeChange }) {
    super();
    this.html = new Audio(); // Jamendo y otras fuentes remotas
    this.html.preload = "auto";
    this.local = new Audio(); // música local: es la única que pasa por el ecualizador
    this.local.preload = "auto";
    // Pedir el audio en modo CORS desde el principio: así el ecualizador se puede conectar
    // en cualquier momento sin recargar la canción (el protocolo asset de Tauri lo permite).
    this.local.crossOrigin = "anonymous";
    this.yt = new YouTubeAudio(ytMount);
    this.active = this.html;
    this.onModeChange = onModeChange;
    for (const engine of [this.html, this.local, this.yt]) {
      for (const type of EVENTS) {
        engine.addEventListener(type, () => {
          if (engine === this.active) this.dispatchEvent(new Event(type));
        });
      }
    }
  }

  get isYouTube() { return this.active === this.yt; }
  get isLocal() { return this.active === this.local; }

  /** Conecta el ecualizador al reproductor de música local (la primera vez recarga la canción). */
  enableEq(eq) {
    if (eq.ctx) { eq.resume(); return true; }
    const el = this.local;
    if (el.crossOrigin !== "anonymous" && el.currentSrc) {
      // (respaldo) si se cargó sin CORS, recargar en el mismo punto
      el.crossOrigin = "anonymous";
      const t = el.currentTime, wasPlaying = !el.paused;
      const src = el.currentSrc;
      el.src = src;
      el.addEventListener("loadedmetadata", () => { el.currentTime = t; if (wasPlaying) el.play(); }, { once: true });
    }
    const ok = eq.attach(el);
    eq.resume();
    return ok;
  }

  /** Carga una canción: si tiene `yt` usa YouTube, si no <audio>. */
  async load(track) {
    const wantYt = !!track.yt;
    const next = wantYt ? this.yt : track.local ? this.local : this.html;
    if (next !== this.active) {
      // Parar el que estaba sonando
      if (this.active === this.yt) this.yt.stop();
      else { this.active.pause(); this.active.removeAttribute("src"); this.active.load(); }
      next.volume = this.active.volume;
      this.active = next;
    }
    this.onModeChange?.(wantYt);
    if (wantYt) await this.yt.load(track.yt);
    else next.src = track.src;
  }

  play() { return this.active.play(); }
  pause() { return this.active.pause(); }
  get paused() { return this.active.paused; }
  get currentTime() { return this.active.currentTime; }
  set currentTime(t) { this.active.currentTime = t; }
  get duration() { return this.active.duration; }
  get volume() { return this.active.volume; }
  set volume(v) { this.html.volume = v; this.local.volume = v; this.yt.volume = v; }
}
