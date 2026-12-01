// Ecualizador de 10 bandas con Web Audio. Solo se conecta a un <audio> cuando se activa por
// primera vez (y solo para música local), así nunca afecta a lo que no puede ecualizarse.

export const BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const BAND_LABELS = ["32", "64", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];

export const PRESETS = [
  { id: "flat", name: "Plano", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: "bass", name: "Bajos", gains: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0] },
  { id: "treble", name: "Agudos", gains: [0, 0, 0, 0, 0, 1, 2, 4, 5, 6] },
  { id: "vocal", name: "Voz", gains: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1] },
  { id: "pop", name: "Pop", gains: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2] },
  { id: "rock", name: "Rock", gains: [5, 4, 2, -1, -2, -1, 2, 3, 4, 5] },
  { id: "jazz", name: "Jazz", gains: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3] },
  { id: "classical", name: "Clásica", gains: [4, 3, 2, 1, -1, -1, 0, 2, 3, 4] },
  { id: "electronic", name: "Electrónica", gains: [5, 4, 1, 0, -2, 1, 0, 1, 4, 5] },
  { id: "reggaeton", name: "Reggaetón", gains: [6, 5, 3, 0, -1, 0, 1, 2, 2, 1] },
];

export class Equalizer {
  constructor(gains, enabled) {
    this.gains = gains?.length === BANDS.length ? [...gains] : BANDS.map(() => 0);
    this.enabled = !!enabled;
    this.ctx = null;
    this.filters = [];
    this.element = null;
  }

  /** Conecta el ecualizador a un <audio> (una sola vez). */
  attach(el) {
    if (this.ctx) return true;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      const src = this.ctx.createMediaElementSource(el);
      this.filters = BANDS.map((f, i) => {
        const b = this.ctx.createBiquadFilter();
        b.type = i === 0 ? "lowshelf" : i === BANDS.length - 1 ? "highshelf" : "peaking";
        b.frequency.value = f;
        b.Q.value = 1.1;
        return b;
      });
      let node = src;
      for (const f of this.filters) { node.connect(f); node = f; }
      node.connect(this.ctx.destination);
      this.element = el;
      this.apply();
      return true;
    } catch (e) {
      console.warn("Ecualizador no disponible", e);
      this.ctx = null;
      return false;
    }
  }

  resume() { if (this.ctx?.state === "suspended") this.ctx.resume(); }

  apply() {
    this.filters.forEach((f, i) => {
      const target = this.enabled ? this.gains[i] : 0;
      f.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
    });
  }

  setGain(i, db) { this.gains[i] = db; if (this.ctx) this.apply(); }
  setAll(gains) { this.gains = [...gains]; if (this.ctx) this.apply(); }
  setEnabled(on) { this.enabled = on; if (this.ctx) this.apply(); }
}
