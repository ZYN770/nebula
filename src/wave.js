// Barra de progreso en forma de ola: la parte ya escuchada ondula (y se aplana en pausa),
// la que falta es una línea recta. Se dibuja en un canvas debajo del <input type="range">,
// que queda invisible pero sigue recibiendo los clics y el arrastre.

const waves = new Set();
let running = false;
let isPlaying = () => false;

export function setWavePlayingSource(fn) { isPlaying = fn; }

export class WaveSeek {
  constructor(input) {
    this.input = input;
    this.amp = 0;
    this.phase = 0;
    const wrap = document.createElement("div");
    wrap.className = "wave-wrap";
    input.parentNode.insertBefore(wrap, input);
    this.canvas = document.createElement("canvas");
    this.canvas.className = "wave-canvas";
    wrap.append(this.canvas, input);
    input.classList.add("wave-input");
    this.ctx = this.canvas.getContext("2d");
    this.refreshColors();
    new ResizeObserver(() => this.resize()).observe(wrap);
    this.wrap = wrap;
    waves.add(this);
    if (!running) { running = true; requestAnimationFrame(loop); }
  }

  refreshColors() {
    const cs = getComputedStyle(document.documentElement);
    this.color = cs.getPropertyValue("--accent").trim() || "#8b7cff";
    this.rest = cs.getPropertyValue("--line").trim() || "rgba(255,255,255,.12)";
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const r = this.wrap.getBoundingClientRect();
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.max(1, r.width * dpr);
    this.canvas.height = Math.max(1, r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(dt, playing) {
    if (!this.w || !this.wrap.offsetParent) return; // oculto
    this.amp += ((playing ? 1 : 0) - this.amp) * Math.min(dt * 6, 1);
    this.phase -= dt * 7 * this.amp;
    const { ctx, w, h } = this;
    const min = +this.input.min || 0, max = +this.input.max || 100;
    const frac = Math.max(0, Math.min(1, (this.input.value - min) / (max - min)));
    const mid = h / 2, pad = 3;
    const x = pad + (w - pad * 2) * frac;
    const A = Math.min(3.2, h / 5) * this.amp;
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    // Parte que falta: línea recta
    if (x + 6 < w - pad) {
      ctx.strokeStyle = this.rest;
      ctx.beginPath();
      ctx.moveTo(x + 6, mid);
      ctx.lineTo(w - pad, mid);
      ctx.stroke();
    }
    // Parte escuchada: ola
    if (x > pad) {
      ctx.strokeStyle = this.color;
      ctx.beginPath();
      for (let px = pad; px <= x; px += 1.5) {
        const y = mid + Math.sin(px / 22 * Math.PI * 2 + this.phase) * A;
        px === pad ? ctx.moveTo(px, y) : ctx.lineTo(px, y);
      }
      ctx.stroke();
    }
    // Indicador vertical
    ctx.fillStyle = this.color;
    const th = Math.min(h, 16);
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x - 2, mid - th / 2, 4, th, 2) : ctx.rect(x - 2, mid - th / 2, 4, th);
    ctx.fill();
  }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!document.hidden) {
    const playing = isPlaying();
    for (const wv of waves) wv.draw(dt, playing);
  }
  requestAnimationFrame(loop);
}

export const refreshWaveColors = () => waves.forEach((w) => w.refreshColors());
