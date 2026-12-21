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

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerp3(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function rgbToHexInt(rgb) {
  const r = Math.round(clamp(rgb[0]) * 255);
  const g = Math.round(clamp(rgb[1]) * 255);
  const b = Math.round(clamp(rgb[2]) * 255);
  return (r << 16) | (g << 8) | b;
}

function getSeasonSolarBounds(season) {
  if (season === "summer") return { sunrise: 5.75, sunset: 21.3 };
  if (season === "winter") return { sunrise: 8.2, sunset: 17.8 };
  return { sunrise: 7.2, sunset: 19.7 };
}

export function computeAstronomicalState(hour, season = "spring") {
  const h = ((hour % 24) + 24) % 24;
  const { sunrise, sunset } = getSeasonSolarBounds(season);
  const dayLen = Math.max(6, sunset - sunrise);
  const solarFrac = (h - sunrise) / dayLen; // 0=sunrise, 0.5=noon, 1=sunset

  const rawDay = Math.sin(clamp(solarFrac, 0, 1) * Math.PI);
  const dayFactor = solarFrac > 0 && solarFrac < 1 ? clamp(Math.pow(rawDay, 0.72), 0, 1) : 0;

  // Dawn & dusk smooth Gaussian bands centered on sunrise/sunset
  const dawnFactor = Math.exp(-Math.pow((h - (sunrise + 0.15)) / 1.05, 2));
  const duskFactor = Math.exp(-Math.pow((h - (sunset - 0.15)) / 1.15, 2));
  const goldenFactor = clamp(dawnFactor + duskFactor, 0, 1);

  // Blue-hour twilight just before sunrise & just after sunset
  const twiDawn = Math.exp(-Math.pow((h - (sunrise - 0.55)) / 0.85, 2));
  const twiDusk = Math.exp(-Math.pow((h - (sunset + 0.75)) / 0.95, 2));
  const twilightFactor = clamp(twiDawn + twiDusk, 0, 1);

  // Smooth night depth (0 in full day, 1 deep midnight)
  const beforeRise = clamp((sunrise + 0.35 - h) / 1.5, 0, 1);
  const afterSet = clamp((h - (sunset - 0.35)) / 1.6, 0, 1);
  const nightFactor = clamp(Math.max(beforeRise, afterSet) * (1 - dayFactor * 0.55), 0, 1);
  const isNight = h < sunrise - 0.15 || h > sunset + 0.35;

  // 3D sun direction across the map plane (X=east+, Y=south-, Z=up+)
  const sunArc = clamp(solarFrac, -0.15, 1.15);
  const sunAzimuth = (1 - sunArc) * Math.PI; // PI=East (+X), 0=West (-X)
  const sunElev = Math.max(0.08, Math.sin(clamp(sunArc, 0, 1) * Math.PI) * 0.82);
  const sunDir = normalize3([
    -Math.cos(sunAzimuth) * 0.85, // starts +X (east), sweeps to -X (west)
    -0.28 - (1 - dayFactor) * 0.14,
    0.22 + sunElev,
  ]);

  // Elevated silvery moonlight raking softly from the upper-northeast
  const moonAngle = ((h + 2) / 24) * Math.PI * 2;
  const moonDir = normalize3([
    Math.sin(moonAngle) * 0.55 + 0.25,
    0.34,
    0.66,
  ]);

  let phase = "day";
  if (nightFactor > 0.78) phase = "night";
  else if (twilightFactor > 0.42 && h >= sunset) phase = "twilight";
  else if (duskFactor > 0.45) phase = "dusk";
  else if (dawnFactor > 0.45) phase = "dawn";
  else if (goldenFactor > 0.38) phase = "golden";
  else if (h < sunrise + 2.5) phase = "morning";

  return {
    dayFactor,
    nightFactor,
    dawnFactor,
    duskFactor,
    goldenFactor,
    twilightFactor,
    isNight,
    phase,
    sunrise,
    sunset,
    sunDir,
    moonDir,
  };
}

const REF_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
const SYNODIC_MONTH_DAYS = 29.53058867;

export function computeMoonPhase(date = new Date()) {
  const daysSince = (date.getTime() - REF_NEW_MOON_MS) / 86_400_000;
  const cycle = (((daysSince % SYNODIC_MONTH_DAYS) + SYNODIC_MONTH_DAYS) % SYNODIC_MONTH_DAYS) / SYNODIC_MONTH_DAYS;
  const illumination = 0.5 * (1 - Math.cos(cycle * Math.PI * 2));
  const intensity = 0.75 + 0.25 * illumination;

  let phaseKey = "new";
  if (cycle < 0.0625 || cycle >= 0.9375) phaseKey = "new";
  else if (cycle < 0.1875) phaseKey = "waxingCrescent";
  else if (cycle < 0.3125) phaseKey = "firstQuarter";
  else if (cycle < 0.4375) phaseKey = "waxingGibbous";
  else if (cycle < 0.5625) phaseKey = "full";
  else if (cycle < 0.6875) phaseKey = "waningGibbous";
  else if (cycle < 0.8125) phaseKey = "lastQuarter";
  else phaseKey = "waningCrescent";

  return {
    cycle,
    illumination,
    illuminationPct: Math.round(illumination * 100),
    intensity,
    phaseKey,
  };
}

export function buildMapShaderProfile(env) {
  const {
    dayFactor = 1,
    nightFactor = 0,
    goldenFactor = 0,
    twilightFactor = 0,
    cloudCover = 25,
    condition = "clear",
    season = "spring",
    isChristmasSeason = false,
  } = env;

  const cloud = clamp((cloudCover || 0) / 100, 0, 1);
  const isRain = condition === "rain" || condition === "storm";
  const isStorm = condition === "storm";
  const isFog = condition === "fog";
  const isSnow = condition === "snow";
  const isWinter = season === "winter" || isChristmasSeason;

  // Sun, moon, and ambient colors graded so day, golden hour, twilight, and night are clearly distinct
  let sunColor = lerp3([1.02, 0.98, 0.90], [1.18, 0.68, 0.30], goldenFactor * 0.92);
  if (isRain || isStorm) sunColor = lerp3(sunColor, [0.72, 0.79, 0.86], isStorm ? 0.68 : 0.46);
  if (isSnow) sunColor = lerp3(sunColor, [0.88, 0.94, 1.0], 0.35);

  const moonColor = [0.58, 0.76, 1.0];

  let ambientColor = lerp3([0.56, 0.57, 0.58], [0.16, 0.22, 0.38], nightFactor);
  ambientColor = lerp3(ambientColor, [0.48, 0.35, 0.40], goldenFactor * (1 - nightFactor * 0.5) * 0.55);
  ambientColor = lerp3(ambientColor, [0.22, 0.28, 0.48], twilightFactor * 0.60);
  if (cloud > 0.45) {
    ambientColor = lerp3(ambientColor, [0.36, 0.42, 0.48], (cloud - 0.45) * 0.52 * (1 - nightFactor * 0.55));
  }
  if (isRain || isStorm) {
    ambientColor = lerp3(ambientColor, [0.36, 0.42, 0.48], isStorm ? 0.48 : 0.32);
  }
  if (isWinter) {
    ambientColor = lerp3(ambientColor, [ambientColor[0] * 0.95, ambientColor[1] * 1.0, ambientColor[2] * 1.08], 0.35);
  }

  // Water tint & specular highlights (calm muted silver-blue at night)
  const waterTint = lerp3([0.74, 0.90, 0.98], [0.16, 0.25, 0.44], nightFactor);
  let waterSpecColor = lerp3([1.0, 0.97, 0.86], [0.42, 0.56, 0.78], nightFactor);
  waterSpecColor = lerp3(waterSpecColor, [1.0, 0.72, 0.34], goldenFactor * 0.85);

  // Warm lantern glow across villages at dusk/twilight/night
  const lanternBase = clamp((nightFactor * 1.15 + goldenFactor * 0.58 + twilightFactor * 0.75), 0, 1.45);
  const lanternStrength = clamp(lanternBase * (isWinter ? 1.2 : 1.0), 0, 1.45);
  const lanternColor = isWinter ? [1.0, 0.76, 0.32] : [1.0, 0.71, 0.30];

  // Atmospheric mist/fog
  let fogColor = lerp3([0.85, 0.82, 0.75], [0.13, 0.18, 0.31], nightFactor);
  fogColor = lerp3(fogColor, [0.88, 0.64, 0.46], goldenFactor * 0.62);
  if (isFog) fogColor = lerp3(fogColor, [0.78, 0.81, 0.83], (1 - nightFactor * 0.65) * 0.6);
  const fogDensity = clamp(
    0.06
      + (isFog ? 0.52 : 0)
      + (isRain ? 0.18 : 0)
      + (isStorm ? 0.24 : 0)
      + (isSnow ? 0.14 : 0)
      + (env.dawnFactor || 0) * 0.12
      + cloud * 0.08,
    0,
    0.72
  );

  // Edge vignette
  let vignetteColor = lerp3([0.28, 0.20, 0.12], [0.04, 0.07, 0.15], nightFactor);
  vignetteColor = lerp3(vignetteColor, [0.22, 0.11, 0.08], goldenFactor * 0.45);
  const vignetteStrength = clamp(0.20 + nightFactor * 0.34 + (isStorm ? 0.16 : 0), 0.18, 0.62);

  const cloudShadowStrength = clamp((0.06 + cloud * 0.18) * (1 - nightFactor * 0.65), 0, 0.26);
  const starReflectStrength = clamp(nightFactor * (1 - cloud * 0.85) * (isRain ? 0 : 1), 0, 1);
  const rainWetness = isStorm ? 0.92 : isRain ? 0.68 : 0;
  const stormFactor = isStorm ? 1.0 : 0.0;

  // Hybrid projected moonlight strength (real lunar phase 0.75-1.0 floor + gentle weather attenuation)
  const moonIntensity = env.moonPhase?.intensity ?? 0.9;
  const moonNightAmt = clamp(nightFactor + twilightFactor * 0.48, 0, 1);
  const weatherAtten = isStorm ? 0.74 : isRain ? 0.78 : isFog ? 0.84 : lerp(1.0, 0.82, cloud);
  const rawMoonBeam = clamp(moonNightAmt * moonIntensity * weatherAtten, 0, 1.0);
  const moonBeamStrength = rawMoonBeam < 0.002 ? 0 : rawMoonBeam;
  const moonCloudMod = clamp(0.06 + cloud * 0.14 + (isStorm ? 0.06 : 0), 0.06, 0.24);

  const sceneBgHex = rgbToHexInt(lerp3([0.11, 0.08, 0.06], [0.05, 0.07, 0.12], nightFactor));

  return {
    sunDir: env.sunDir || [0.3, -0.3, 0.9],
    moonDir: env.moonDir || [0.4, 0.3, 0.85],
    sunColor,
    moonColor,
    ambientColor,
    dayFactor,
    nightFactor,
    goldenFactor,
    twilightFactor,
    waterTint,
    waterSpecColor,
    lanternColor,
    lanternStrength,
    fogColor,
    fogDensity,
    vignetteColor,
    vignetteStrength,
    cloudShadowStrength,
    starReflectStrength,
    rainWetness,
    stormFactor,
    moonBeamStrength,
    moonCloudMod,
    sceneBgHex,
  };
}

export function getTitleVeilStyle(env) {
  const n = env.nightFactor || 0;
  const g = env.goldenFactor || 0;
  const tw = env.twilightFactor || 0;
  const isStorm = env.condition === "storm";
  const isRain = env.condition === "rain" || isStorm;
  const isSnow = env.condition === "snow";

  // Keep title gold-leaf text readable while letting the 3D flyover video shine through
  const brightness = isStorm ? 0.72 : isRain ? 0.84 : lerp(1.02, 0.68, n);
  const saturate = isStorm ? 0.76 : isRain ? 0.86 : isSnow ? 0.92 : lerp(1.05, 0.82, n) + g * 0.14;
  const contrast = lerp(1.03, 1.12, n) + (isStorm ? 0.08 : 0);
  const sepia = g * 0.14;
  const videoFilter = `brightness(${brightness.toFixed(2)}) saturate(${saturate.toFixed(2)}) contrast(${contrast.toFixed(2)}) sepia(${sepia.toFixed(2)})`;

  let tintR = lerp(16, 10, n) + g * 34;
  let tintG = lerp(14, 18, n) + g * 12;
  let tintB = lerp(12, 42, n) + tw * 16;
  const tintA = clamp(0.24 + n * 0.28 + (isStorm ? 0.16 : isRain ? 0.08 : 0), 0.22, 0.56);

  const background =
    `radial-gradient(ellipse 72% 48% at 50% 24%, rgba(${Math.round(tintR)}, ${Math.round(tintG)}, ${Math.round(tintB)}, ${(tintA * 0.85).toFixed(2)}) 0%, rgba(${Math.round(tintR)}, ${Math.round(tintG)}, ${Math.round(tintB)}, ${(tintA * 0.22).toFixed(2)}) 58%, rgba(10, 12, 18, ${(tintA + 0.12).toFixed(2)}) 100%), ` +
    `linear-gradient(180deg, rgba(${Math.round(tintR)}, ${Math.round(tintG)}, ${Math.round(tintB)}, ${(tintA + 0.04).toFixed(2)}) 0%, rgba(${Math.round(tintR)}, ${Math.round(tintG)}, ${Math.round(tintB)}, ${(tintA * 0.45).toFixed(2)}) 56%, rgba(8, 10, 16, ${(tintA + 0.14).toFixed(2)}) 100%)`;

  return { background, videoFilter };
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
        storm: { icon: "lightning-storm", cloudCover: 96 },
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

    const lights = computeAstronomicalState(base.hour, base.season);
    if (lights.isNight && (base.condition === "clear" || base.condition === "partlyCloudy")) {
      base.icon = base.condition === "clear" ? "moon" : "clouds";
    }
    base.showSnowflakes = base.condition === "snow" || base.isChristmasSeason;

    const env = { ...base, ...lights, moonPhase: computeMoonPhase() };
    env.mapShader = buildMapShaderProfile(env);
    env.titleVeil = getTitleVeilStyle(env);
    return env;
  }

  formatClock(hour) {
    const h = Math.floor(((hour % 24) + 24) % 24);
    const m = Math.floor((hour - Math.floor(hour)) * 60);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }
}

export const weather = new WeatherService();
