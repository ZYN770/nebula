// Temas prediseñados. Cada uno define el modo (claro/oscuro), el tono del fondo y el color de acento.
export const THEMES = [
  { id: "dark", name: "Oscuro", mode: "dark", tint: "#0b0a1a", accent: "#8b7cff" },
  { id: "light", name: "Claro", mode: "light", tint: "#f4f2ff", accent: "#6c5ce7" },
  { id: "oled", name: "Medianoche", mode: "dark", tint: "#000000", accent: "#ffffff" },
  { id: "sunset", name: "Atardecer", mode: "dark", tint: "#2a0f1f", accent: "#ff8a5b" },
  { id: "ocean", name: "Océano", mode: "dark", tint: "#04172a", accent: "#4cc9f0" },
  { id: "forest", name: "Bosque", mode: "dark", tint: "#0c1a12", accent: "#7bd88f" },
  { id: "neon", name: "Neón", mode: "dark", tint: "#0a0014", accent: "#ff2bd6" },
  { id: "coffee", name: "Café", mode: "dark", tint: "#1e1611", accent: "#d4a373" },
  { id: "wine", name: "Vino", mode: "dark", tint: "#1a0710", accent: "#e5484d" },
  { id: "mint", name: "Menta", mode: "dark", tint: "#071a19", accent: "#3ff5c8" },
  { id: "sakura", name: "Sakura", mode: "light", tint: "#fff0f5", accent: "#ff6b9a" },
  { id: "arctic", name: "Ártico", mode: "light", tint: "#eaf6ff", accent: "#3a86ff" },
  { id: "sand", name: "Arena", mode: "light", tint: "#f7efe3", accent: "#c97b2b" },
];

export const GLASS_STYLES = [
  { id: "normal", name: "Vidrio" },
  { id: "liquid", name: "Vidrio líquido" },
  { id: "frost", name: "Escarchado" },
  { id: "solid", name: "Sólido" },
];

export const themeById = (id) => THEMES.find((t) => t.id === id);
