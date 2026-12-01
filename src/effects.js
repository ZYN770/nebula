// Efectos de fondo animados en canvas: estrellas, nieve, lluvia, luciérnagas, aurora.

export const EFFECTS = [
  { id: "none", name: "Nada", icon: "○" },
  { id: "stars", name: "Noche", icon: "✦" },
  { id: "snow", name: "Nieve", icon: "❄" },
  { id: "rain", name: "Lluvia", icon: "☂" },
  { id: "fireflies", name: "Luciérnagas", icon: "✺" },
  { id: "aurora", name: "Aurora", icon: "≋" },
];

const rand = (a, b) => a + Math.random() * (b - a);

export class Effects {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.type = "none";
    this.intensity = 1;
    this.speed = 1;
    this.accent = "#8b7cff";
    this.parts = [];
    this.shooting = [];
    this.t = 0;
    this.last = performance.now();
    this.resize();
    addEventListener("resize", () => this.resize());
    document.addEventListener("visibilitychange", () => (this.last = performance.now()));
    requestAnimationFrame((n) => this.loop(n));
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.w = innerWidth;
    this.h = innerHeight;
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.reset();
  }

  set({ type, intensity, speed, accent }) {
    const changed = (type !== undefined && type !== this.type) || (intensity !== undefined && intensity !== this.intensity);
    if (type !== undefined) this.type = type;
    if (intensity !== undefined) this.intensity = intensity;
    if (speed !== undefined) this.speed = speed;
    if (accent !== undefined) this.accent = accent;
    if (changed) this.reset();
  }

  reset() {
    const area = (this.w * this.h) / (1280 * 800);
    const n = (base) => Math.round(base * area * this.intensity);
    this.parts = [];
    this.shooting = [];
    const make = {
      stars: () => ({ x: rand(0, this.w), y: rand(0, this.h), r: rand(0.3, 1.5), p: rand(0, 6.28), s: rand(0.5, 2) }),
      snow: () => ({ x: rand(0, this.w), y: rand(-this.h, this.h), r: rand(1, 3.6), vy: rand(20, 60), d: rand(0, 6.28), o: rand(0.4, 0.95) }),
      rain: () => ({ x: rand(0, this.w), y: rand(-this.h, this.h), l: rand(10, 24), vy: rand(500, 900), o: rand(0.15, 0.45) }),
      fireflies: () => ({ x: rand(0, this.w), y: rand(0, this.h), vx: rand(-15, 15), vy: rand(-15, 15), r: rand(1.2, 2.8), p: rand(0, 6.28) }),
    };
    const counts = { stars: 260, snow: 160, rain: 240, fireflies: 45 };
    if (make[this.type]) for (let i = 0; i < n(counts[this.type]); i++) this.parts.push(make[this.type]());
  }

  loop(now) {
    const dt = Math.min((now - this.last) / 1000, 0.05) * this.speed;
    this.last = now;
    this.t += dt;
    const { ctx } = this;
    ctx.clearRect(0, 0, this.w, this.h);
    if (!document.hidden && this[this.type]) this[this.type](dt);
    requestAnimationFrame((n) => this.loop(n));
  }

  stars(dt) {
    const { ctx } = this;
    for (const s of this.parts) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(this.t * s.s + s.p));
      ctx.globalAlpha = a;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, 6.28);
      ctx.fill();
    }
    // Estrellas fugaces de vez en cuando
    if (Math.random() < 0.004 * this.intensity * this.speed) {
      this.shooting.push({ x: rand(0, this.w), y: rand(0, this.h * 0.5), vx: rand(500, 900), vy: rand(150, 300), life: 1 });
    }
    for (const s of this.shooting) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 1.2;
      const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.12, s.y - s.vy * 0.12);
      g.addColorStop(0, `rgba(255,255,255,${Math.max(s.life, 0)})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = 1;
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.12, s.y - s.vy * 0.12);
      ctx.stroke();
    }
    this.shooting = this.shooting.filter((s) => s.life > 0);
    ctx.globalAlpha = 1;
  }

  snow(dt) {
    const { ctx } = this;
    ctx.fillStyle = "#fff";
    for (const f of this.parts) {
      f.d += dt;
      f.y += f.vy * dt;
      f.x += Math.sin(f.d) * 18 * dt;
      if (f.y > this.h + 5) { f.y = -5; f.x = rand(0, this.w); }
      ctx.globalAlpha = f.o;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 6.28);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  rain(dt) {
    const { ctx } = this;
    ctx.strokeStyle = "#cfe3ff";
    ctx.lineWidth = 1;
    for (const d of this.parts) {
      d.y += d.vy * dt;
      d.x -= d.vy * 0.12 * dt;
      if (d.y > this.h) { d.y = rand(-60, -10); d.x = rand(0, this.w + 100); }
      ctx.globalAlpha = d.o;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + d.l * 0.12, d.y - d.l);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  fireflies(dt) {
    const { ctx } = this;
    for (const f of this.parts) {
      f.vx += rand(-30, 30) * dt;
      f.vy += rand(-30, 30) * dt;
      f.vx = Math.max(-25, Math.min(25, f.vx));
      f.vy = Math.max(-25, Math.min(25, f.vy));
      f.x = (f.x + f.vx * dt + this.w) % this.w;
      f.y = (f.y + f.vy * dt + this.h) % this.h;
      const a = 0.3 + 0.7 * Math.abs(Math.sin(this.t * 1.3 + f.p));
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 6);
      g.addColorStop(0, `rgba(255,236,150,${a})`);
      g.addColorStop(1, "rgba(255,236,150,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 6, 0, 6.28);
      ctx.fill();
    }
  }

  aurora() {
    const { ctx } = this;
    const bands = [
      { c: this.accent, y: 0.28, a: 0.22, f: 0.9 },
      { c: "#3ff5c8", y: 0.38, a: 0.16, f: 1.3 },
      { c: "#5aa8ff", y: 0.22, a: 0.14, f: 0.7 },
    ];
    ctx.globalCompositeOperation = "lighter";
    for (const b of bands) {
      const amp = 40 * this.intensity;
      ctx.beginPath();
      ctx.moveTo(0, this.h);
      for (let x = 0; x <= this.w; x += 16) {
        const y = this.h * b.y + Math.sin(x * 0.004 * b.f + this.t * 0.5 * b.f) * amp + Math.sin(x * 0.011 + this.t * 0.3) * amp * 0.5;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(this.w, this.h);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, this.h * b.y - 80, 0, this.h * b.y + 260);
      g.addColorStop(0, hexA(b.c, 0));
      g.addColorStop(0.15, hexA(b.c, b.a));
      g.addColorStop(1, hexA(b.c, 0));
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
