// Modo "Clima y hora": elige el efecto de fondo según el clima real y el color del cielo según la hora.
// Usa Open-Meteo (gratis, sin clave).

export const PERIODS = {
  dawn: { name: "amanecer", sky: "linear-gradient(to top, rgba(255,140,90,.55), rgba(190,90,160,.35) 45%, rgba(40,30,90,.25))" },
  day: { name: "día", sky: "linear-gradient(to top, rgba(140,200,255,.35), rgba(70,140,230,.35) 60%, rgba(40,90,200,.35))" },
  dusk: { name: "atardecer", sky: "linear-gradient(to top, rgba(255,120,60,.55), rgba(200,70,120,.4) 40%, rgba(60,30,110,.35))" },
  night: { name: "noche", sky: "linear-gradient(to top, rgba(30,30,80,.45), rgba(10,10,40,.45) 60%, rgba(0,0,10,.5))" },
};

export function periodFor(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 5 && h < 7) return "dawn";
  if (h >= 7 && h < 17) return "day";
  if (h >= 17 && h < 19) return "dusk";
  return "night";
}

// Códigos WMO de Open-Meteo → efecto y descripción
export function describe(code) {
  if (code == null) return { fx: null, label: "", icon: "" };
  if (code <= 1) return { fx: "clear", label: "Despejado", icon: "☀" };
  if (code <= 3) return { fx: "clouds", label: "Nublado", icon: "☁" };
  if (code === 45 || code === 48) return { fx: "clouds", label: "Niebla", icon: "🌫" };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { fx: "rain", label: "Lluvia", icon: "🌧" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { fx: "snow", label: "Nieve", icon: "❄" };
  if (code >= 95) return { fx: "storm", label: "Tormenta", icon: "⛈" };
  return { fx: "clouds", label: "Variable", icon: "⛅" };
}

/** Decide el efecto final juntando clima y hora. */
export function pickEffect(weatherFx, period, isDay) {
  const night = isDay === undefined ? period === "night" : !isDay;
  if (!weatherFx || weatherFx === "clear") return night ? "stars" : period === "day" ? "sun" : "aurora";
  return weatherFx;
}

export async function geocode(getJson, city) {
  const q = new URLSearchParams({ name: city, count: "1", language: "es", format: "json" });
  const data = await getJson("https://geocoding-api.open-meteo.com/v1/search?" + q);
  const r = data.results?.[0];
  if (!r) throw new Error("No encontré la ciudad");
  return { lat: r.latitude, lon: r.longitude, name: r.name };
}

export async function currentWeather(getJson, { lat, lon }) {
  const q = new URLSearchParams({ latitude: lat, longitude: lon, current: "weather_code,is_day,temperature_2m", timezone: "auto" });
  const data = await getJson("https://api.open-meteo.com/v1/forecast?" + q);
  return { code: data.current.weather_code, isDay: !!data.current.is_day, temp: Math.round(data.current.temperature_2m) };
}
