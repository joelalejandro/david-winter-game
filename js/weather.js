/* Live Weather & Time for Canet d'en Berenguer (Open-Meteo, no API key required) */

const CANET_LAT = 39.6797;
const CANET_LON = -0.2044;
const CANET_TZ = "Europe/Madrid";

function getMadridDateParts() {
  try {
    const fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: CANET_TZ,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      hour12: false,
    });
    const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, Number(p.value)]));
    return {
      month: parts.month || new Date().getMonth() + 1,
      hour: (parts.hour === 24 ? 0 : parts.hour) + (parts.minute || 0) / 60,
      day: parts.day || new Date().getDate(),
    };
  } catch {
    const d = new Date();
    return { month: d.getMonth() + 1, hour: d.getHours() + d.getMinutes() / 60, day: d.getDate() };
  }
}

export function seasonFromMonth(month) {
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";
  return "winter";
}

function classifyWmoCode(code) {
  if (code === 0) return { condition: "clear", icon: "sun", cloudCover: 8 };
  if (code <= 2) return { condition: "partlyCloudy", icon: "sun-cloud", cloudCover: 42 };
  if (code === 3) return { condition: "cloudy", icon: "clouds", cloudCover: 82 };
  if (code === 45 || code === 48) return { condition: "fog", icon: "fog", cloudCover: 68 };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { condition: "rain", icon: "raining", cloudCover: 88 };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { condition: "snow", icon: "snowflake", cloudCover: 78 };
  if (code >= 95) return { condition: "storm", icon: "lightning-storm", cloudCover: 96 };
  return { condition: "partlyCloudy", icon: "sun-cloud", cloudCover: 35 };
}

function computeLightFactors(hour) {
  // Smooth astronomical curve suited for Mediterranean Spain (sunrise ~7:30, sunset ~19:30 avg)
  const dayFactor = Math.max(0, Math.min(1, Math.sin(((hour - 6.3) / 13.4) * Math.PI)));
  const nightFactor = Math.max(0, Math.min(1, 1 - dayFactor * 1.45));
  const dawnPeak = Math.exp(-Math.pow((hour - 7.1) / 1.15, 2));
  const duskPeak = Math.exp(-Math.pow((hour - 19.6) / 1.25, 2));
  const goldenFactor = Math.min(1, dawnPeak + duskPeak);
  return {
    dayFactor,
    nightFactor,
    goldenFactor,
    isNight: hour < 6.7 || hour > 20.1,
  };
}

export class WeatherService {
  constructor() {
    const { month, hour } = getMadridDateParts();
    this.liveData = {
      source: "fallback",
      tempC: 16,
      condition: "partlyCloudy",
      icon: "sun-cloud",
      cloudCover: 32,
      windSpeed: 10,
      hour,
      month,
      season: seasonFromMonth(month),
      isChristmasSeason: month === 12 || month === 1,
    };
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(env) {
    for (const fn of this.listeners) fn(env);
  }

  async fetchLive() {
    const { month, hour } = getMadridDateParts();
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${CANET_LAT}&longitude=${CANET_LON}&current=temperature_2m,cloud_cover,weather_code,wind_speed_10m,is_day&timezone=${encodeURIComponent(CANET_TZ)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const cur = json.current || {};
      const cls = classifyWmoCode(Number(cur.weather_code ?? 0));
      this.liveData = {
        source: "live",
        tempC: Math.round(Number(cur.temperature_2m ?? 16)),
        condition: cls.condition,
        icon: cls.icon,
        cloudCover: Number(cur.cloud_cover ?? cls.cloudCover),
        windSpeed: Number(cur.wind_speed_10m ?? 8),
        hour,
        month,
        season: seasonFromMonth(month),
        isChristmasSeason: month === 12 || month === 1,
      };
    } catch {
      this.liveData = {
        ...this.liveData,
        source: "fallback",
        hour,
        month,
        season: seasonFromMonth(month),
        isChristmasSeason: month === 12 || month === 1,
      };
    }
    return this.liveData;
  }

  getActiveEnvironment(settings) {
    const base = { ...this.liveData };
    if (settings.weatherMode === "manual") {
      const condMap = {
        clear: { icon: "sun", cloudCover: 8 },
        partlyCloudy: { icon: "sun-cloud", cloudCover: 42 },
        cloudy: { icon: "clouds", cloudCover: 82 },
        rain: { icon: "raining", cloudCover: 90 },
        snow: { icon: "snowflake", cloudCover: 78 },
        fog: { icon: "fog", cloudCover: 66 },
      };
      const cm = condMap[settings.manualCondition] || condMap.clear;
      base.mode = "manual";
      base.hour = Number(settings.manualHour ?? 13);
      base.season = settings.manualSeason || "spring";
      base.condition = settings.manualCondition || "clear";
      base.cloudCover = cm.cloudCover;
      base.icon = cm.icon;
      base.isChristmasSeason = base.season === "winter";
    } else {
      base.mode = "live";
      const { hour, month } = getMadridDateParts();
      base.hour = hour;
      base.month = month;
      base.season = seasonFromMonth(month);
      base.isChristmasSeason = month === 12 || month === 1;
    }

    const lights = computeLightFactors(base.hour);
    // Use moon icon at night if clear/partlyCloudy
    if (lights.isNight && (base.condition === "clear" || base.condition === "partlyCloudy")) {
      base.icon = base.condition === "clear" ? "moon" : "clouds";
    }
    base.showSnowflakes = base.condition === "snow" || base.isChristmasSeason;
    return { ...base, ...lights };
  }

  formatClock(hour) {
    const h = Math.floor(((hour % 24) + 24) % 24);
    const m = Math.floor((hour - Math.floor(hour)) * 60);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }
}

export const weather = new WeatherService();
