/* Three.js 2.5D Living Cartography Engine
 * - Displaced relief mesh from *-fx.png (R=height, G=water, B=warm village lights)
 * - Astronomical day/dawn/golden/twilight/night GLSL shader with:
 *   - Relief normal mapping & 4-step directional sun cast shadows
 *   - Silvery moonlight relief & midnight indigo grading (labels stay legible)
 *   - Animated living water ripples, raindrop rings, sun/moon speculars & starlight shimmer
 *   - 5-tap warm flickering village lantern halos at dusk & night
 *   - Drifting cloud shadows, animated valley mist/fog, rain wetness & storm sheet-lightning
 * - 3D particle systems: chimney smoke, snow/petals/leaves/fireflies, falling rain streaks & gliding birds
 * - Smooth pan/zoom/tilt-parallax + full-bleed cover clamping
 */

import * as THREE from "../vendor/three.module.min.js";
import { buildMapShaderProfile } from "./weather.js";

const VERTEX_SHADER = `
  uniform sampler2D uFx;
  uniform float uRelief;
  uniform vec2 uMapSize;
  varying vec2 vUv;
  varying vec2 vWorldPosXY;
  varying float vHeight;

  void main() {
    vWorldPosXY = position.xy;
    vUv = position.xy / uMapSize + 0.5;
    vec2 fxUv = clamp(vUv, 0.002, 0.998);
    vec4 fx = texture2D(uFx, fxUv);
    vHeight = fx.r;

    // Smoothly taper relief down to 0 along the outer 2.5% of the map so it meets the flat parchment frame flush
    float inX = smoothstep(0.0, 0.025, vUv.x) * smoothstep(1.0, 0.975, vUv.x);
    float inY = smoothstep(0.0, 0.025, vUv.y) * smoothstep(1.0, 0.975, vUv.y);
    float reliefMask = inX * inY;

    vec3 displaced = position;
    displaced.z += (fx.r - 0.35) * uRelief * reliefMask;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;

  uniform sampler2D uMap;
  uniform sampler2D uFx;
  uniform vec2 uTexelSize;
  uniform vec2 uMapSize;
  uniform float uRelief;
  uniform float uTime;

  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uSunColor;
  uniform vec3 uMoonColor;
  uniform vec3 uAmbientColor;

  uniform float uDayFactor;
  uniform float uNightFactor;
  uniform float uGoldenFactor;
  uniform float uTwilightFactor;

  uniform vec3 uWaterTint;
  uniform vec3 uWaterSpecColor;
  uniform vec3 uLanternColor;
  uniform float uLanternStrength;

  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uVignetteColor;
  uniform float uVignetteStrength;

  uniform float uCloudShadow;
  uniform float uStarReflect;
  uniform float uRainWetness;
  uniform float uStormFactor;

  uniform sampler2D uFogMask;
  uniform float uFogOfWar;
  uniform float uRevealActive;
  uniform vec2 uRevealOrigin;
  uniform float uRevealProgress;
  uniform float uRevealRadius;

  uniform float uMoonBeamStrength;
  uniform float uMoonCloudMod;
  uniform vec2 uMoonBeamCenter;
  uniform float uMoonBeamRadius;
  uniform vec2 uCursorWorldPos;
  uniform float uCursorBeamRadius;
  uniform float uCursorBeamActive;

  varying vec2 vUv;
  varying vec2 vWorldPosXY;
  varying float vHeight;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  vec3 sampleReliefNormal(vec2 uv) {
    vec2 e = uTexelSize * 1.6;
    float hL = texture2D(uFx, clamp(uv - vec2(e.x, 0.0), 0.001, 0.999)).r;
    float hR = texture2D(uFx, clamp(uv + vec2(e.x, 0.0), 0.001, 0.999)).r;
    float hD = texture2D(uFx, clamp(uv - vec2(0.0, e.y), 0.001, 0.999)).r;
    float hU = texture2D(uFx, clamp(uv + vec2(0.0, e.y), 0.001, 0.999)).r;
    float s = uRelief * 3.8;
    return normalize(vec3((hL - hR) * s, (hD - hU) * s, 1.0));
  }

  float calcCastShadow(vec2 uv, float h0, vec3 sunDir) {
    vec2 dir2 = sunDir.xy;
    float len2 = length(dir2);
    if (len2 < 0.001) return 1.0;
    vec2 stepUv = (dir2 / len2) * 0.011;
    float risePerStep = max(0.08, sunDir.z) * 0.065;
    float occ = 0.0;
    for (int i = 1; i <= 4; i++) {
      float fi = float(i);
      vec2 suv = clamp(uv + stepUv * fi, 0.001, 0.999);
      float sh = texture2D(uFx, suv).r;
      float rayH = h0 + risePerStep * fi;
      if (sh > rayH) {
        occ = max(occ, clamp((sh - rayH) * 2.6, 0.0, 1.0) * (1.0 - fi * 0.2));
      }
    }
    return 1.0 - occ * 0.34;
  }

  void main() {
    vec2 outWorld = max(vec2(0.0), abs(vWorldPosXY) - uMapSize * 0.5);
    float dOut = max(outWorld.x, outWorld.y);

    vec3 col;
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 Ls = normalize(uSunDir);
    vec3 Lm = normalize(uMoonDir);
    float cloudNoise = fbm(vUv * vec2(4.2, 3.1) + vec2(uTime * 0.022, uTime * 0.009));
    float cloudShadAmt = smoothstep(0.45, 0.80, cloudNoise) * uCloudShadow;

    // Hybrid nocturnal moonlight projection: broad camera-centered sweep + subtle cursor halo
    float broadPool = 0.0;
    float cursorHalo = 0.0;
    float moonPool = 0.0;
    if (uMoonBeamStrength > 0.005) {
      vec2 moonAxis = normalize(uMoonDir.xy + vec2(0.001, 0.0));
      vec2 moonPerp = vec2(-moonAxis.y, moonAxis.x);
      vec2 dBroad = vWorldPosXY - uMoonBeamCenter;
      vec2 dBroadElong = vec2(dot(dBroad, moonAxis) * 0.78, dot(dBroad, moonPerp) * 1.05);
      broadPool = pow(smoothstep(max(0.01, uMoonBeamRadius), 0.0, length(dBroadElong)), 1.25);
      float moonCloud = 1.0 - smoothstep(0.42, 0.84, cloudNoise) * uMoonCloudMod;
      broadPool *= moonCloud;

      float dCur = length(vWorldPosXY - uCursorWorldPos);
      cursorHalo = pow(smoothstep(max(0.01, uCursorBeamRadius), 0.0, dCur), 1.35) * uCursorBeamActive;
      moonPool = clamp(broadPool * 0.72 + cursorHalo * 0.66, 0.0, 1.0) * uMoonBeamStrength;
    }

    if (dOut > 0.0) {
      // Extended antique parchment atlas margin with subtle paper grain & leather folio edge
      float grain = fbm(vWorldPosXY * 1.45);
      float grainFine = noise(vWorldPosXY * 9.5);
      vec3 paperBase = vec3(0.83, 0.76, 0.62) * (0.90 + 0.14 * grain + 0.04 * grainFine);
      vec3 folioOuter = vec3(0.32, 0.24, 0.17) * (0.86 + 0.22 * grain);
      float leatherBlend = smoothstep(0.45, 1.65, dOut);
      vec3 frameAlbedo = mix(paperBase, folioOuter, leatherBlend * 0.72);

      // Subtle soft drop-shadow framing the illustrated map edge
      float shadowEdge = exp(-dOut * 14.0) * 0.26;
      frameAlbedo *= (1.0 - shadowEdge);

      // Crisp double-ruled cartographic border: inner sepia, antique gold band, outer sepia rule
      float innerRule = 1.0 - smoothstep(0.024, 0.036, dOut);
      float goldBand = smoothstep(0.038, 0.048, dOut) * (1.0 - smoothstep(0.076, 0.088, dOut));
      float outerRule = smoothstep(0.088, 0.096, dOut) * (1.0 - smoothstep(0.114, 0.124, dOut));
      vec3 sepiaInk = vec3(0.24, 0.17, 0.11);
      vec3 antiqueGold = vec3(0.76, 0.60, 0.28) * (0.92 + 0.12 * grain);
      frameAlbedo = mix(frameAlbedo, sepiaInk, innerRule * 0.92);
      frameAlbedo = mix(frameAlbedo, antiqueGold, goldBand * 0.95);
      frameAlbedo = mix(frameAlbedo, sepiaInk, outerRule * 0.85);

      // Apply matching astronomical day/golden/twilight/night grading
      float fLuma = dot(frameAlbedo, vec3(0.299, 0.587, 0.114));
      vec3 gradedFrame = mix(frameAlbedo, vec3(fLuma) * vec3(0.74, 0.87, 1.16), uNightFactor * 0.48);
      vec3 sunFlat = uSunColor * (0.36 + 0.64 * max(0.0, Ls.z)) * uDayFactor * 0.64 * (1.0 - cloudShadAmt);
      vec3 moonFlat = uMoonColor * (0.18 + 0.56 * max(0.0, Lm.z)) * uNightFactor * 0.52;
      col = gradedFrame * (uAmbientColor + sunFlat + moonFlat);
      col = mix(col, col * vec3(1.18, 0.88, 0.60), uGoldenFactor * (1.0 - uNightFactor * 0.5) * 0.52);
      col = mix(col, col * vec3(0.74, 0.84, 1.12), uTwilightFactor * 0.38);
      if (uRainWetness > 0.02) {
        col *= (1.0 - uRainWetness * 0.16);
      }
    } else {
      vec2 mapUv = clamp(vUv, 0.001, 0.999);
      vec4 fx = texture2D(uFx, mapUv);
      float water = fx.g;
      float glowMask = fx.b;

      // Animated living water ripple distortion (+ concentric raindrop rings when raining)
      vec2 sampleUv = mapUv;
      float ripple = 0.0;
      float rainRing = 0.0;
      if (water > 0.05) {
        float w1 = sin(mapUv.y * 124.0 + uTime * 2.1 + sin(mapUv.x * 58.0 + uTime * 1.4)) * 0.5 + 0.5;
        float w2 = sin(mapUv.x * 98.0 - uTime * 1.7 + cos(mapUv.y * 74.0 + uTime * 1.1)) * 0.5 + 0.5;
        ripple = (w1 * 0.58 + w2 * 0.42);
        vec2 offset = vec2(
          sin(mapUv.y * 88.0 + uTime * 1.9),
          cos(mapUv.x * 80.0 - uTime * 1.5)
        ) * (0.0013 + uRainWetness * 0.0007) * water;
        sampleUv = clamp(mapUv + offset, 0.001, 0.999);

        if (uRainWetness > 0.08) {
          vec2 cell = floor(mapUv * 54.0);
          vec2 fc = fract(mapUv * 54.0) - 0.5;
          float tPhase = fract(uTime * 0.95 + hash(cell));
          float ringDist = abs(length(fc) - tPhase * 0.48);
          rainRing = smoothstep(0.08, 0.0, ringDist) * (1.0 - tPhase) * uRainWetness;
        }
      }

      vec3 albedo = texture2D(uMap, sampleUv).rgb;
      vec3 N = sampleReliefNormal(mapUv);

      // Directional Sunlight + 4-step east-to-west cast relief shadows (0 at midnight)
      float ndlSun = max(0.0, dot(N, Ls));
      float castShad = uDayFactor > 0.04 ? calcCastShadow(mapUv, vHeight, Ls) : 1.0;
      vec3 sunContrib = uSunColor * (0.36 + 0.64 * ndlSun * castShad) * uDayFactor * 0.64 * (1.0 - cloudShadAmt);

      // Directional Silvery Moonlight relief at night
      float ndlMoon = max(0.0, dot(N, Lm));
      vec3 moonContrib = uMoonColor * (0.18 + 0.56 * ndlMoon) * uNightFactor * 0.52
        + uMoonColor * smoothstep(0.52, 0.95, vHeight) * uNightFactor * 0.16;

      // Subtle nocturnal Purkinje (scotopic) cool shift while preserving readable parchment text
      float luma = dot(albedo, vec3(0.299, 0.587, 0.114));
      vec3 gradedAlbedo = mix(albedo, vec3(luma) * vec3(0.74, 0.87, 1.16), uNightFactor * 0.48);
      if (moonPool > 0.005) {
        gradedAlbedo = mix(gradedAlbedo, albedo, moonPool * 0.44 * (1.0 - water * 0.65));
      }

      vec3 projectedMoon = vec3(0.0);
      if (moonPool > 0.005) {
        float moonCast = mix(1.0, calcCastShadow(mapUv, vHeight, Lm), 0.45);
        vec3 moonBeamCol = vec3(0.82, 0.90, 1.0);
        float landWeight = mix(1.0, 0.32, water);
        projectedMoon = moonBeamCol * (0.48 + 0.52 * ndlMoon * moonCast) * moonPool * 0.54 * landWeight;
      }

      vec3 lighting = uAmbientColor + sunContrib + moonContrib + projectedMoon;
      col = gradedAlbedo * lighting;
      if (moonPool > 0.005) {
        col += vec3(0.80, 0.88, 1.0) * smoothstep(0.46, 0.92, vHeight) * moonPool * 0.07 * (1.0 - water);
      }

      // Rich golden-hour warmth & twilight blue-hour kiss
      col = mix(col, col * vec3(1.18, 0.88, 0.60), uGoldenFactor * (1.0 - uNightFactor * 0.5) * 0.52);
      col = mix(col, col * vec3(0.74, 0.84, 1.12), uTwilightFactor * 0.38);

      // Rain wetness subtle darkening + glossy micro-sheen
      if (uRainWetness > 0.02) {
        float wetSheen = pow(max(0.0, dot(N, normalize(Ls + V))), 18.0) * (1.0 - water);
        col *= (1.0 - uRainWetness * 0.16);
        col += vec3(0.75, 0.84, 0.96) * wetSheen * uRainWetness * 0.24;
      }

      // Living Water: calm moonlit tint, muted night specular & delicate pinpoint star reflections
      if (water > 0.06) {
        float sparkle = smoothstep(0.80, 0.99, ripple) * water;
        float specGain = mix(0.24, 0.055, uNightFactor) + uGoldenFactor * (1.0 - uNightFactor * 0.7) * 0.20;
        col = mix(col, col * mix(vec3(1.0), uWaterTint, 0.52), water * (0.34 + uNightFactor * 0.34));
        col += uWaterSpecColor * sparkle * specGain;
        if (moonPool > 0.005) {
          col += vec3(0.74, 0.84, 0.98) * sparkle * water * moonPool * 0.045;
        }
        col += vec3(0.76, 0.85, 0.95) * rainRing * water * mix(0.32, 0.16, uNightFactor);

        if (uStarReflect > 0.04) {
          vec2 starGrid = mapUv * vec2(150.0, 112.0);
          vec2 sc = floor(starGrid);
          vec2 sf = fract(starGrid) - 0.5;
          float st = hash(sc);
          if (st > 0.985) {
            float dotMask = smoothstep(0.24, 0.02, length(sf));
            float tw = 0.35 + 0.65 * sin(uTime * 3.8 + st * 240.0 + ripple * 4.0);
            col += vec3(0.76, 0.86, 1.0) * water * uStarReflect * dotMask * tw * 0.28;
          }
        }
      }

      // Soft 5-tap Warm Village Lantern Halos at Dusk / Twilight / Night
      if (uLanternStrength > 0.02) {
        vec2 go = uTexelSize * 2.4;
        float gC = smoothstep(0.34, 0.78, glowMask);
        float gHalo = gC * 0.42;
        gHalo += smoothstep(0.34, 0.78, texture2D(uFx, clamp(mapUv + vec2(go.x, 0.0), 0.001, 0.999)).b) * 0.145;
        gHalo += smoothstep(0.34, 0.78, texture2D(uFx, clamp(mapUv - vec2(go.x, 0.0), 0.001, 0.999)).b) * 0.145;
        gHalo += smoothstep(0.34, 0.78, texture2D(uFx, clamp(mapUv + vec2(0.0, go.y), 0.001, 0.999)).b) * 0.145;
        gHalo += smoothstep(0.34, 0.78, texture2D(uFx, clamp(mapUv - vec2(0.0, go.y), 0.001, 0.999)).b) * 0.145;
        if (gHalo > 0.02) {
          float flicker = 0.84 + 0.16 * sin(uTime * 4.6 + mapUv.x * 135.0 + mapUv.y * 92.0);
          vec3 outerGlow = vec3(1.0, 0.58, 0.18) * gHalo * 0.78;
          vec3 coreGlow = vec3(1.0, 0.86, 0.48) * gC * 0.58;
          col += (outerGlow + coreGlow) * uLanternStrength * flicker;
        }
      }
    }

    // Animated drifting valley mist / fog wisps (strongest on Fog, Rain, Storm & Dawn)
    if (uFogDensity > 0.03) {
      float mistN = fbm(vUv * vec2(3.4, 2.6) + vec2(uTime * 0.018, -uTime * 0.006));
      float valleyBias = mix(0.55, 1.0, smoothstep(0.75, 0.15, vHeight));
      float edgeBias = smoothstep(0.35, 1.15, length((clamp(vUv, 0.0, 1.0) - 0.5) * 1.45));
      float mistAmt = smoothstep(0.30, 0.88, mistN) * uFogDensity * (0.34 * valleyBias + 0.28 * edgeBias);
      col = mix(col, uFogColor, clamp(mistAmt, 0.0, 0.52));
    }

    // Occasional subtle storm sheet-lightning pulse
    if (uStormFactor > 0.05) {
      float tCycle = mod(uTime, 11.0);
      float flash1 = exp(-pow((tCycle - 2.4) / 0.12, 2.0));
      float flash2 = exp(-pow((tCycle - 2.75) / 0.16, 2.0)) * 0.65;
      float flash = (flash1 + flash2) * uStormFactor;
      col += vec3(0.72, 0.82, 1.0) * flash * 0.28;
    }

    // Adventure Mode: volumetric drifting Fog-of-War + radial reveal wave
    if (dOut <= 0.0 && uFogOfWar > 0.01) {
      vec2 fUv = clamp(vUv, 0.001, 0.999);
      float mask = texture2D(uFogMask, fUv).r;
      float rimGlow = 0.0;

      if (uRevealActive > 0.5) {
        float aspect = uMapSize.x / max(0.001, uMapSize.y);
        vec2 dv = fUv - uRevealOrigin;
        dv.x *= aspect;
        float dist = length(dv);
        float noiseRim = (fbm(fUv * 11.0 + vec2(uTime * 0.35, -uTime * 0.22)) - 0.5) * 0.048;
        float curR = uRevealProgress * uRevealRadius + noiseRim;
        float clearWave = 1.0 - smoothstep(curR - 0.065, curR + 0.018, dist);
        mask *= (1.0 - clearWave);
        float ringDist = abs(dist - curR);
        float fadeOut = 1.0 - smoothstep(0.72, 1.0, uRevealProgress);
        rimGlow = smoothstep(0.055, 0.0, ringDist) * fadeOut;
      }

      if (mask > 0.01) {
        float swirl1 = fbm(fUv * vec2(5.5, 4.2) + vec2(uTime * 0.016, -uTime * 0.009));
        float swirl2 = fbm(fUv * vec2(9.2, 7.0) + vec2(-uTime * 0.012, uTime * 0.014));
        float swirl = swirl1 * 0.62 + swirl2 * 0.38;

        // Slightly soften & desaturate underlying terrain silhouette beneath the mist
        float fl = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 dimMap = mix(col, vec3(fl), 0.62 * mask);

        vec3 dayMist = vec3(0.76, 0.72, 0.64) * (0.88 + 0.22 * swirl);
        vec3 nightMist = vec3(0.13, 0.17, 0.25) * (0.86 + 0.28 * swirl);
        vec3 mistCol = mix(dayMist, nightMist, uNightFactor);
        mistCol = mix(mistCol, mistCol * vec3(1.16, 0.90, 0.66), uGoldenFactor * (1.0 - uNightFactor * 0.5) * 0.42);
        mistCol = mix(mistCol, mistCol * vec3(0.78, 0.86, 1.12), uTwilightFactor * 0.35);
        if (moonPool > 0.005) {
          mistCol += vec3(0.07, 0.10, 0.15) * moonPool * 0.48;
        }

        float fogAlpha = clamp(mask * mix(0.74, 0.90, swirl), 0.0, 0.91) * uFogOfWar;
        col = mix(dimMap, mistCol, fogAlpha);
      }

      if (rimGlow > 0.01) {
        col += vec3(0.95, 0.80, 0.44) * rimGlow * 0.46;
      }
    }

    // Atmospheric vignette matching time of day (gently lifted under cursor moon halo at night)
    vec2 edge = abs(clamp(vUv, 0.0, 1.0) - 0.5) * 2.0;
    float vig = smoothstep(0.84, 1.42, length(edge * vec2(0.86, 1.0)));
    vig *= (1.0 - cursorHalo * uMoonBeamStrength * 0.42);
    col = mix(col, col * (1.0 - uVignetteStrength * 0.55) + uVignetteColor * (uVignetteStrength * 0.25), vig);

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

function lerpNum(a, b, k) {
  return a + (b - a) * k;
}

function lerpVec3Uniform(u, targetArr, k) {
  u.value.x = lerpNum(u.value.x, targetArr[0], k);
  u.value.y = lerpNum(u.value.y, targetArr[1], k);
  u.value.z = lerpNum(u.value.z, targetArr[2], k);
}

function lerpColorUniform(u, targetArr, k) {
  u.value.r = lerpNum(u.value.r, targetArr[0], k);
  u.value.g = lerpNum(u.value.g, targetArr[1], k);
  u.value.b = lerpNum(u.value.b, targetArr[2], k);
}

export class MapEngine {
  constructor(container) {
    this.container = container;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.mapMesh = null;
    this.material = null;
    this.particleGroup = new THREE.Group();
    this.smokeSystem = null;
    this.weatherSystem = null;
    this.rainSystem = null;
    this.rainMeta = [];
    this.fireflySystem = null;
    this.fireflyMeta = [];
    this.birdGroup = new THREE.Group();
    this.textureLoader = new THREE.TextureLoader();

    this.mapWidthWorld = 13.33;
    this.mapHeightWorld = 10;
    this.borderWorld = 2.6;
    this.currentBiome = "kingdom";

    // Camera navigation state
    this.targetX = 0;
    this.targetY = 0;
    this.targetZoom = 1.0;
    this.curX = 0;
    this.curY = 0;
    this.curZoom = 1.0;
    this.mouseTiltX = 0;
    this.mouseTiltY = 0;
    this.baseCameraZ = 9.0;

    this.isDragging = false;
    this.dragMoved = false;
    this.lastPx = 0;
    this.lastPy = 0;
    this.pinchDist = 0;

    this.onFrameCallback = null;
    this.onDragCallback = null;
    this.rafId = null;
    this.running = false;
    this.clock = new THREE.Clock();
    this.env = {
      dayFactor: 1,
      nightFactor: 0,
      goldenFactor: 0,
      twilightFactor: 0,
      cloudCover: 25,
      condition: "clear",
      season: "spring",
      showSnowflakes: false,
    };
    this.targetShaderProfile = buildMapShaderProfile(this.env);
    this.currentBgColor = new THREE.Color(this.targetShaderProfile.sceneBgHex);
    this.targetBgColor = new THREE.Color(this.targetShaderProfile.sceneBgHex);

    this.smokePoints = [];

    // Reusable 256x256 Fog-of-War mask (white = fogged, black = clear)
    this.fogSize = 256;
    this.fogCanvas = document.createElement("canvas");
    this.fogCanvas.width = this.fogSize;
    this.fogCanvas.height = this.fogSize;
    this.fogCtx = this.fogCanvas.getContext("2d");
    this.fogCtx.fillStyle = "#000";
    this.fogCtx.fillRect(0, 0, this.fogSize, this.fogSize);
    this.fogTexture = new THREE.CanvasTexture(this.fogCanvas);
    this.fogTexture.minFilter = THREE.LinearFilter;
    this.fogTexture.magFilter = THREE.LinearFilter;
    this.fogTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.fogTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.fogTexture.needsUpdate = true;
    this.fogActive = false;
    this.fogRevealAnim = null;

    // Hybrid moonlight cursor tracking
    this.pointerNdcX = 0;
    this.pointerNdcY = 0;
    this.pointerActive = false;
    this.cursorWorldX = 0;
    this.cursorWorldY = 0;
    this.cursorBeamActiveCur = 0;
    this._unprojVec = new THREE.Vector3();
    this._unprojDir = new THREE.Vector3();

    this.init();
  }

  init() {
    this.scene = new THREE.Scene();
    this.scene.background = this.currentBgColor.clone();

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / Math.max(1, h), 0.1, 100);
    this.camera.position.set(0, 0, this.baseCameraZ);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.container.innerHTML = "";
    this.container.appendChild(this.renderer.domElement);

    this.scene.add(this.particleGroup);
    this.scene.add(this.birdGroup);

    this.bindEvents();
  }

  bindEvents() {
    const el = this.renderer.domElement;

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      this.isDragging = true;
      this.dragMoved = false;
      this.lastPx = e.clientX;
      this.lastPy = e.clientY;
      this.container.classList.add("is-dragging");
      el.setPointerCapture?.(e.pointerId);
    });

    el.addEventListener("pointermove", (e) => {
      const rect = this.container.getBoundingClientRect();
      this.mouseTiltX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      this.mouseTiltY = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;

      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPx;
      const dy = e.clientY - this.lastPy;
      if (Math.abs(dx) + Math.abs(dy) > 2) this.dragMoved = true;
      this.lastPx = e.clientX;
      this.lastPy = e.clientY;

      const worldPerPx = this.getWorldUnitsPerPixel();
      this.targetX -= dx * worldPerPx;
      this.targetY += dy * worldPerPx;
      this.clampTarget();
    });

    const endDrag = () => {
      this.isDragging = false;
      this.container.classList.remove("is-dragging");
    };
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
    el.addEventListener("pointerleave", endDrag);

    // Track pointer across #map-screen (including over interactive hotspot pins) for moonlight halo
    const mapScreenEl = this.container.parentElement || window;
    mapScreenEl.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const rect = this.container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.pointerNdcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      this.pointerActive = true;
    });
    if (mapScreenEl !== window) {
      mapScreenEl.addEventListener("pointerleave", () => {
        this.pointerActive = false;
      });
    }

    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.88 : 1.13;
        this.zoomBy(factor);
      },
      { passive: false }
    );

    el.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        this.pinchDist = Math.hypot(dx, dy);
      }
    }, { passive: true });
    el.addEventListener("touchmove", (e) => {
      if (e.touches.length === 2 && this.pinchDist > 0) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const nd = Math.hypot(dx, dy);
        this.zoomBy(nd / this.pinchDist);
        this.pinchDist = nd;
      }
    }, { passive: true });

    window.addEventListener("resize", () => this.resize());
  }

  getWorldUnitsPerPixel() {
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const visibleHeight = 2 * Math.tan(vFov / 2) * (this.baseCameraZ / this.curZoom);
    return visibleHeight / h;
  }

  computeFitZoom() {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const viewAspect = w / h;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const maxCamZForH = (this.mapHeightWorld * 0.5) / tanHalfFov;
    const maxCamZForW = ((this.mapWidthWorld * 0.5) / viewAspect) / tanHalfFov;
    const maxCamZ = Math.max(0.5, Math.min(maxCamZForH, maxCamZForW));
    return this.baseCameraZ / maxCamZ;
  }

  clampTarget() {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const viewAspect = w / h;
    const minZ = this.computeFitZoom();
    if (this.targetZoom < minZ) this.targetZoom = minZ;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const zCam = this.baseCameraZ / this.targetZoom;
    const visH = 2 * tanHalfFov * zCam;
    const visW = visH * viewAspect;
    const worldPerPx = visH / h;

    // Allow panning beyond the map artwork by HUD-safe margins so edge regions clear
    // the floating top HUD bar & bottom controls, while staying safely inside the parchment frame.
    const maxBorderPad = Math.max(0, this.borderWorld - 0.4);
    const padTop = Math.min(92 * worldPerPx, maxBorderPad);
    const padBottom = Math.min(84 * worldPerPx, maxBorderPad);
    const padSide = Math.min(42 * worldPerPx, maxBorderPad);

    const maxX = Math.max(0, (this.mapWidthWorld - visW) * 0.5 + padSide);
    const maxYTop = Math.max(0, (this.mapHeightWorld - visH) * 0.5 + padTop);
    const maxYBottom = Math.max(0, (this.mapHeightWorld - visH) * 0.5 + padBottom);
    this.targetX = Math.max(-maxX, Math.min(maxX, this.targetX));
    this.targetY = Math.max(-maxYBottom, Math.min(maxYTop, this.targetY));
  }

  zoomBy(factor) {
    const minZ = this.computeFitZoom();
    const maxZ = Math.max(minZ * 3.4, 3.4);
    this.targetZoom = Math.max(minZ, Math.min(maxZ, this.targetZoom * factor));
    this.clampTarget();
  }

  recenter() {
    this.targetX = 0;
    this.targetY = 0;
    this.targetZoom = this.computeFitZoom();
    this.clampTarget();
  }

  focusNormalized(nx, ny, zoomBoost = 1.9) {
    const wx = (nx - 0.5) * this.mapWidthWorld;
    const wy = (0.5 - ny) * this.mapHeightWorld;
    this.targetX = wx;
    this.targetY = wy;
    this.targetZoom = Math.max(this.computeFitZoom() * zoomBoost, this.targetZoom);
    this.clampTarget();
  }

  async loadMap({ mapImage, fxImage, mapWidth, mapHeight, biome, smokeAnchors = [] }) {
    this.currentBiome = biome || "kingdom";
    const aspect = (mapWidth || 4) / Math.max(1, mapHeight || 3);
    this.mapHeightWorld = 10;
    this.mapWidthWorld = 10 * aspect;

    const loadTex = (url) =>
      new Promise((resolve, reject) => {
        this.textureLoader.load(`./${url}`, resolve, undefined, reject);
      });

    const [mapTex, fxTex] = await Promise.all([loadTex(mapImage), loadTex(fxImage)]);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.minFilter = THREE.LinearMipmapLinearFilter;
    mapTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    fxTex.minFilter = THREE.LinearFilter;
    fxTex.magFilter = THREE.LinearFilter;

    if (this.mapMesh) {
      this.scene.remove(this.mapMesh);
      this.mapMesh.geometry.dispose();
      this.mapMesh.material.dispose();
    }

    const p = this.targetShaderProfile || buildMapShaderProfile(this.env);
    const fxW = fxTex.image?.width || 512;
    const fxH = fxTex.image?.height || 384;
    // Static window/lamp glow only on winter Christmas maps where real light sources are drawn
    const lanternMult = biome === "winter" ? 1.15 : 0.0;

    const totalW = this.mapWidthWorld + this.borderWorld * 2;
    const totalH = this.mapHeightWorld + this.borderWorld * 2;
    const geo = new THREE.PlaneGeometry(totalW, totalH, 160, 128);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: mapTex },
        uFx: { value: fxTex },
        uTexelSize: { value: new THREE.Vector2(1 / fxW, 1 / fxH) },
        uMapSize: { value: new THREE.Vector2(this.mapWidthWorld, this.mapHeightWorld) },
        uRelief: { value: biome === "kingdom" ? 0.55 : 0.44 },
        uTime: { value: 0 },

        uSunDir: { value: new THREE.Vector3(...p.sunDir) },
        uMoonDir: { value: new THREE.Vector3(...p.moonDir) },
        uSunColor: { value: new THREE.Color(...p.sunColor) },
        uMoonColor: { value: new THREE.Color(...p.moonColor) },
        uAmbientColor: { value: new THREE.Color(...p.ambientColor) },

        uDayFactor: { value: p.dayFactor },
        uNightFactor: { value: p.nightFactor },
        uGoldenFactor: { value: p.goldenFactor },
        uTwilightFactor: { value: p.twilightFactor },

        uWaterTint: { value: new THREE.Color(...p.waterTint) },
        uWaterSpecColor: { value: new THREE.Color(...p.waterSpecColor) },
        uLanternColor: { value: new THREE.Color(...p.lanternColor) },
        uLanternStrength: { value: Math.min(1.35, p.lanternStrength * lanternMult) },

        uFogColor: { value: new THREE.Color(...p.fogColor) },
        uFogDensity: { value: p.fogDensity },
        uVignetteColor: { value: new THREE.Color(...p.vignetteColor) },
        uVignetteStrength: { value: p.vignetteStrength },

        uCloudShadow: { value: p.cloudShadowStrength },
        uStarReflect: { value: p.starReflectStrength },
        uRainWetness: { value: p.rainWetness },
        uStormFactor: { value: p.stormFactor },

        uFogMask: { value: this.fogTexture },
        uFogOfWar: { value: this.fogActive ? 1.0 : 0.0 },
        uRevealActive: { value: 0.0 },
        uRevealOrigin: { value: new THREE.Vector2(0.5, 0.5) },
        uRevealProgress: { value: 0.0 },
        uRevealRadius: { value: 0.25 },

        uMoonBeamStrength: { value: p.moonBeamStrength ?? 0 },
        uMoonCloudMod: { value: p.moonCloudMod ?? 0.08 },
        uMoonBeamCenter: { value: new THREE.Vector2(0, 0) },
        uMoonBeamRadius: { value: 5.5 },
        uCursorWorldPos: { value: new THREE.Vector2(0, 0) },
        uCursorBeamRadius: { value: 2.4 },
        uCursorBeamActive: { value: 0.0 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
    });

    this.mapMesh = new THREE.Mesh(geo, this.material);
    this.scene.add(this.mapMesh);

    this.rebuildParticles(smokeAnchors);
    this.rebuildBirds();

    this.fogRevealAnim = null;
    this.targetX = 0;
    this.targetY = 0;
    this.targetZoom = this.computeFitZoom();
    this.curX = this.targetX;
    this.curY = this.targetY;
    this.curZoom = this.targetZoom;
    this.clampTarget();
  }

  setFogOfWar(config) {
    const S = this.fogSize;
    const ctx = this.fogCtx;
    if (!config || !config.active) {
      this.fogActive = false;
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, S, S);
      this.fogTexture.needsUpdate = true;
      if (this.material?.uniforms?.uFogOfWar) {
        this.material.uniforms.uFogOfWar.value = 0.0;
      }
      return;
    }

    const aspect = (this.mapWidthWorld || 16) / Math.max(0.01, this.mapHeightWorld || 9);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, S, S);

    if (config.mode === "kingdom") {
      // Soft radial clearings matching Kingdom aspect ratio so circles stay circular on screen
      const circles = config.clearCircles || [];
      for (const c of circles) {
        const cx = c.x * S;
        const cy = c.y * S;
        const ry = (c.r || 0.09) * S;
        const rx = ry / Math.max(0.6, aspect * 0.72);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(rx, ry);
        const grad = ctx.createRadialGradient(0, 0, 0.36, 0, 0, 1.0);
        grad.addColorStop(0, "rgba(0,0,0,1)");
        grad.addColorStop(0.58, "rgba(0,0,0,0.88)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (config.mode === "main-quadrants") {
      // Organic misty feather around unlocked quadrants (TL/TR/BL/BR)
      const unlocked = config.unlockedQuadrants || [];
      const pad = 6;
      const half = S * 0.5;
      ctx.save();
      ctx.filter = "blur(12px)";
      ctx.fillStyle = "#000";
      for (const q of unlocked) {
        const x0 = q.endsWith("L") ? -pad : half + 2;
        const y0 = q.startsWith("T") ? -pad : half + 2;
        const w = q.endsWith("L") ? half + pad - 2 : half + pad;
        const h = q.startsWith("T") ? half + pad - 2 : half + pad;
        ctx.fillRect(x0, y0, w, h);
      }
      ctx.restore();
    }

    this.fogTexture.needsUpdate = true;
    this.fogActive = true;
    if (this.material?.uniforms?.uFogOfWar) {
      this.material.uniforms.uFogOfWar.value = 1.0;
    }
  }

  triggerFogReveal(nx, ny, radius = 0.34, onComplete = null) {
    if (!this.material?.uniforms) {
      onComplete?.();
      return;
    }
    const u = this.material.uniforms;
    u.uRevealOrigin.value.set(nx, 1.0 - ny);
    u.uRevealRadius.value = radius;
    u.uRevealProgress.value = 0.0;
    u.uRevealActive.value = 1.0;
    this.fogRevealAnim = {
      elapsed: 0,
      duration: 1.5,
      onComplete,
    };
  }

  updateSmokeAnchors(anchors) {
    this.rebuildSmoke(anchors);
  }

  rebuildParticles(smokeAnchors) {
    while (this.particleGroup.children.length) {
      const ch = this.particleGroup.children[0];
      this.particleGroup.remove(ch);
      ch.geometry?.dispose();
      ch.material?.dispose();
    }
    this.smokeSystem = null;
    this.weatherSystem = null;
    this.rainSystem = null;
    this.fireflySystem = null;
    this.fireflyMeta = [];
    this.rebuildSmoke(smokeAnchors);
    this.rebuildWeatherParticles();
    this.rebuildFireflies();
  }

  rebuildFireflies() {
    if (this.fireflySystem) {
      this.particleGroup.remove(this.fireflySystem);
      this.fireflySystem.geometry.dispose();
      this.fireflySystem.material.dispose();
      this.fireflySystem = null;
      this.fireflyMeta = [];
    }
    // Winter Christmas maps already have genuinely painted lit windows & streetlamps + snowflakes
    if (this.currentBiome === "winter") return;

    const count = this.currentBiome === "kingdom" ? 115 : 70;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    this.fireflyMeta = [];

    const hw = this.mapWidthWorld * 0.49;
    const hh = this.mapHeightWorld * 0.49;
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * hw * 2;
      const y = (Math.random() - 0.5) * hh * 2;
      const z = 0.22 + Math.random() * 0.73;
      const phase = Math.random() * Math.PI * 2;
      const speed = 0.9 + Math.random() * 1.2;
      const size = 0.7 + Math.random() * 0.75;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      phases[i] = phase;
      speeds[i] = speed;
      sizes[i] = size;
      this.fireflyMeta.push({
        x, y, z,
        baseZ: z,
        phase,
        vx: (Math.random() - 0.5) * 0.16,
        vy: (Math.random() - 0.5) * 0.14,
        wanderAmp: 0.12 + Math.random() * 0.22,
        wanderFreq: 0.45 + Math.random() * 0.55,
        hw, hh,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geo.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aSize;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vGlow;
        void main() {
          vGlow = pow(0.5 + 0.5 * sin(uTime * aSpeed + aPhase), 2.4);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float distScale = 160.0 / max(1.5, -mv.z);
          gl_PointSize = clamp(aSize * distScale * uPixelRatio * 0.72, 2.5, 22.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uOpacity;
        varying float vGlow;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float halo = smoothstep(0.5, 0.04, d);
          halo = halo * halo;
          float core = smoothstep(0.18, 0.0, d);
          vec3 col = vec3(1.0, 0.62, 0.16) * halo * 0.85 + vec3(1.0, 0.94, 0.62) * core * 1.1;
          float alpha = (halo * 0.62 + core * 0.55) * vGlow * uOpacity;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.fireflySystem = new THREE.Points(geo, mat);
    this.fireflySystem.renderOrder = 4;
    this.particleGroup.add(this.fireflySystem);
  }

  rebuildSmoke(anchors) {
    if (this.smokeSystem) {
      this.particleGroup.remove(this.smokeSystem);
      this.smokeSystem.geometry.dispose();
      this.smokeSystem.material.dispose();
      this.smokeSystem = null;
    }
    const list = (anchors || []).slice(0, 28);
    if (list.length === 0) {
      this.smokePoints = [];
      return;
    }

    this.smokePoints = [];
    for (const a of list) {
      const wx = (a.x - 0.5) * this.mapWidthWorld;
      const wy = (0.5 - a.y) * this.mapHeightWorld + 0.16;
      for (let i = 0; i < 6; i++) {
        this.smokePoints.push({
          ox: wx,
          oy: wy,
          life: Math.random() * 4.5,
          maxLife: 3.4 + Math.random() * 1.8,
          drift: (Math.random() - 0.35) * 0.14,
        });
      }
    }
    const pos = new Float32Array(this.smokePoints.length * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf4eee2,
      size: 0.24,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      map: this.createSoftDotTexture(),
    });
    this.smokeSystem = new THREE.Points(geo, mat);
    this.smokeSystem.position.z = 0.26;
    this.particleGroup.add(this.smokeSystem);
  }

  rebuildWeatherParticles() {
    if (this.weatherSystem) {
      this.particleGroup.remove(this.weatherSystem);
      this.weatherSystem.geometry.dispose();
      this.weatherSystem.material.dispose();
      this.weatherSystem = null;
    }
    if (this.rainSystem) {
      this.particleGroup.remove(this.rainSystem);
      this.rainSystem.geometry.dispose();
      this.rainSystem.material.dispose();
      this.rainSystem = null;
      this.rainMeta = [];
    }

    const isRain = this.env.condition === "rain" || this.env.condition === "storm";
    const isStorm = this.env.condition === "storm";
    const isSnow = !isRain && (this.currentBiome === "winter" || this.env.showSnowflakes);
    const isNight = this.env.nightFactor > 0.42;
    const isForest = this.currentBiome === "forest" || this.currentBiome === "castle";
    const isSpringMeadow = this.currentBiome === "meadow" && !isSnow;

    if (isRain) {
      const rCount = isStorm ? 260 : 185;
      const rPos = new Float32Array(rCount * 6);
      this.rainMeta = [];
      const hw = this.mapWidthWorld * 0.56;
      const hh = this.mapHeightWorld * 0.56;
      for (let i = 0; i < rCount; i++) {
        const x = (Math.random() - 0.5) * hw * 2;
        const y = (Math.random() - 0.5) * hh * 2;
        const z = 0.5 + Math.random() * 1.4;
        const len = isStorm ? 0.52 : 0.38;
        const speed = (isStorm ? 7.8 : 5.4) + Math.random() * 2.2;
        this.rainMeta.push({ x, y, z, len, speed, hw, hh });
        rPos[i * 6] = x;
        rPos[i * 6 + 1] = y;
        rPos[i * 6 + 2] = z;
        rPos[i * 6 + 3] = x - len * 0.24;
        rPos[i * 6 + 4] = y - len;
        rPos[i * 6 + 5] = z;
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute("position", new THREE.BufferAttribute(rPos, 3));
      const rMat = new THREE.LineBasicMaterial({
        color: isNight ? 0x9ab8df : 0xdbe9f6,
        transparent: true,
        opacity: isStorm ? 0.48 : 0.38,
        depthWrite: false,
      });
      this.rainSystem = new THREE.LineSegments(rGeo, rMat);
      this.particleGroup.add(this.rainSystem);
      return;
    }

    let count = 140;
    let color = 0xfff8e6;
    let size = 0.13;
    let opacity = 0.65;

    if (isSnow) {
      count = 240;
      color = 0xffffff;
      size = 0.16;
      opacity = 0.85;
    } else if (isForest) {
      count = 75;
      color = 0xd98a3c;
      size = 0.15;
      opacity = 0.72;
    } else if (isSpringMeadow) {
      count = 85;
      color = 0xf8d8de;
      size = 0.12;
      opacity = 0.68;
    } else {
      count = 65;
      color = 0xfbf2d6;
      size = 0.09;
      opacity = 0.42;
    }

    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * this.mapWidthWorld * 1.1;
      pos[i * 3 + 1] = (Math.random() - 0.5) * this.mapHeightWorld * 1.1;
      pos[i * 3 + 2] = 0.35 + Math.random() * 1.4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity,
      depthWrite: false,
      map: this.createSoftDotTexture(),
    });
    this.weatherSystem = new THREE.Points(geo, mat);
    this.weatherSystem.userData = { isSnow, isNight, isForest, count };
    this.particleGroup.add(this.weatherSystem);
  }

  rebuildBirds() {
    while (this.birdGroup.children.length) {
      this.birdGroup.remove(this.birdGroup.children[0]);
    }
    const birdMat = new THREE.LineBasicMaterial({ color: 0x3b2c20, transparent: true, opacity: 0.52 });
    const count = this.currentBiome === "kingdom" ? 6 : 3;
    for (let i = 0; i < count; i++) {
      const pts = [
        new THREE.Vector3(-0.14, 0.05, 0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.14, 0.05, 0),
      ];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), birdMat);
      line.position.set(
        (Math.random() - 0.5) * this.mapWidthWorld,
        (Math.random() - 0.35) * this.mapHeightWorld,
        0.95 + Math.random() * 0.6
      );
      line.userData = {
        speed: 0.42 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2,
      };
      this.birdGroup.add(line);
    }
  }

  createSoftDotTexture() {
    if (this._dotTex) return this._dotTex;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    this._dotTex = new THREE.CanvasTexture(c);
    return this._dotTex;
  }

  setEnvironment(env) {
    const prevNight = this.env.nightFactor > 0.42;
    const prevSnow = this.env.showSnowflakes;
    const prevCond = this.env.condition;
    this.env = env;
    this.targetShaderProfile = env.mapShader || buildMapShaderProfile(env);
    this.targetBgColor.setHex(this.targetShaderProfile.sceneBgHex);

    const nextNight = env.nightFactor > 0.42;
    if (prevNight !== nextNight || prevSnow !== env.showSnowflakes || prevCond !== env.condition) {
      this.rebuildWeatherParticles();
    }
    this.birdGroup.visible = env.nightFactor < 0.55 && env.condition !== "storm" && env.condition !== "rain";
  }

  projectNormalizedToScreen(nx, ny) {
    if (!this.camera || !this.container) return { x: -9999, y: -9999, visible: false };
    const wx = (nx - 0.5) * this.mapWidthWorld;
    const wy = (0.5 - ny) * this.mapHeightWorld;
    const v = new THREE.Vector3(wx, wy, 0.14);
    v.project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z < 1 && v.x >= -1.18 && v.x <= 1.18 && v.y >= -1.18 && v.y <= 1.18,
    };
  }

  getZoomRatio() {
    return this.curZoom / Math.max(0.1, this.computeFitZoom());
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    const minZ = this.computeFitZoom();
    if (this.targetZoom < minZ) this.targetZoom = minZ;
    if (this.curZoom < minZ) this.curZoom = minZ;
    this.clampTarget();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    const tick = () => {
      if (!this.running) return;
      const dt = Math.min(0.05, this.clock.getDelta());
      const elapsed = this.clock.elapsedTime;
      this.update(elapsed, dt);
      this.renderer.render(this.scene, this.camera);
      if (this.onFrameCallback) this.onFrameCallback(this.mouseTiltX, this.mouseTiltY);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  unprojectPointerToMapPlane() {
    if (!this.camera) return null;
    this._unprojVec.set(this.pointerNdcX, this.pointerNdcY, 0.5).unproject(this.camera);
    this._unprojDir.copy(this._unprojVec).sub(this.camera.position);
    if (Math.abs(this._unprojDir.z) < 1e-5) return null;
    const t = -this.camera.position.z / this._unprojDir.z;
    if (t <= 0) return null;
    const wx = this.camera.position.x + this._unprojDir.x * t;
    const wy = this.camera.position.y + this._unprojDir.y * t;
    const hw = this.mapWidthWorld * 0.52;
    const hh = this.mapHeightWorld * 0.52;
    return {
      x: Math.max(-hw, Math.min(hw, wx)),
      y: Math.max(-hh, Math.min(hh, wy)),
    };
  }

  update(elapsed, dt) {
    // Smoothly blend astronomical shader uniforms toward the active weather profile
    const sk = Math.min(1, dt * 5.2);
    if (this.material && this.targetShaderProfile) {
      const u = this.material.uniforms;
      const p = this.targetShaderProfile;
      const lanternMult = this.currentBiome === "winter" ? 1.15 : 0.0;

      u.uTime.value = elapsed;
      lerpVec3Uniform(u.uSunDir, p.sunDir, sk);
      lerpVec3Uniform(u.uMoonDir, p.moonDir, sk);
      lerpColorUniform(u.uSunColor, p.sunColor, sk);
      lerpColorUniform(u.uMoonColor, p.moonColor, sk);
      lerpColorUniform(u.uAmbientColor, p.ambientColor, sk);

      u.uDayFactor.value = lerpNum(u.uDayFactor.value, p.dayFactor, sk);
      u.uNightFactor.value = lerpNum(u.uNightFactor.value, p.nightFactor, sk);
      u.uGoldenFactor.value = lerpNum(u.uGoldenFactor.value, p.goldenFactor, sk);
      u.uTwilightFactor.value = lerpNum(u.uTwilightFactor.value, p.twilightFactor, sk);

      lerpColorUniform(u.uWaterTint, p.waterTint, sk);
      lerpColorUniform(u.uWaterSpecColor, p.waterSpecColor, sk);
      lerpColorUniform(u.uLanternColor, p.lanternColor, sk);
      u.uLanternStrength.value = lerpNum(
        u.uLanternStrength.value,
        Math.min(1.35, p.lanternStrength * lanternMult),
        sk
      );

      lerpColorUniform(u.uFogColor, p.fogColor, sk);
      u.uFogDensity.value = lerpNum(u.uFogDensity.value, p.fogDensity, sk);
      lerpColorUniform(u.uVignetteColor, p.vignetteColor, sk);
      u.uVignetteStrength.value = lerpNum(u.uVignetteStrength.value, p.vignetteStrength, sk);

      u.uCloudShadow.value = lerpNum(u.uCloudShadow.value, p.cloudShadowStrength, sk);
      u.uStarReflect.value = lerpNum(u.uStarReflect.value, p.starReflectStrength, sk);
      u.uRainWetness.value = lerpNum(u.uRainWetness.value, p.rainWetness, sk);
      u.uStormFactor.value = lerpNum(u.uStormFactor.value, p.stormFactor, sk);
      u.uMoonBeamStrength.value = lerpNum(u.uMoonBeamStrength.value, p.moonBeamStrength ?? 0, sk);
      u.uMoonCloudMod.value = lerpNum(u.uMoonCloudMod.value, p.moonCloudMod ?? 0.08, sk);

      if (this.fogRevealAnim) {
        this.fogRevealAnim.elapsed += dt;
        const rawT = Math.min(1, this.fogRevealAnim.elapsed / this.fogRevealAnim.duration);
        const eased = 1 - Math.pow(1 - rawT, 3);
        u.uRevealProgress.value = eased;
        if (rawT >= 1) {
          const done = this.fogRevealAnim.onComplete;
          this.fogRevealAnim = null;
          u.uRevealActive.value = 0.0;
          u.uRevealProgress.value = 0.0;
          if (done) done();
        }
      }
    }

    if (this.scene && this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(this.targetBgColor, sk);
    }

    // Smooth camera pan/zoom damping
    const k = Math.min(1, dt * 8.5);
    const minZ = this.computeFitZoom();
    this.curX += (this.targetX - this.curX) * k;
    this.curY += (this.targetY - this.curY) * k;
    this.curZoom = Math.max(minZ, this.curZoom + (this.targetZoom - this.curZoom) * k);

    // Subtle living 2.5D tilt parallax — damped when zoomed out so edges never peek in
    const zoomMargin = Math.min(1, Math.max(0, (this.curZoom / Math.max(0.1, minZ) - 1) * 1.6));
    const tiltAmt = (this.isDragging ? 0.04 : 0.16) * (0.28 + 0.72 * zoomMargin);
    const camX = this.curX + this.mouseTiltX * tiltAmt;
    const camY = this.curY - this.mouseTiltY * tiltAmt * 0.7;
    this.camera.position.set(camX, camY, this.baseCameraZ / Math.max(0.45, this.curZoom));
    this.camera.lookAt(this.curX, this.curY, 0);

    // Update hybrid projected moonlight positions from active camera framing & cursor ray-plane intersection
    if (this.material?.uniforms?.uMoonBeamCenter) {
      const u = this.material.uniforms;
      const visH = 2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      const mdx = u.uMoonDir.value.x;
      const mdy = u.uMoonDir.value.y;
      u.uMoonBeamCenter.value.set(this.curX + mdx * visH * 0.10, this.curY + mdy * visH * 0.10);
      u.uMoonBeamRadius.value = visH * 0.62;

      const ck = Math.min(1, dt * 11.0);
      if (this.pointerActive) {
        this.camera.updateMatrixWorld();
        const pt = this.unprojectPointerToMapPlane();
        if (pt) {
          this.cursorWorldX += (pt.x - this.cursorWorldX) * ck;
          this.cursorWorldY += (pt.y - this.cursorWorldY) * ck;
        }
        this.cursorBeamActiveCur = lerpNum(this.cursorBeamActiveCur, 1.0, Math.min(1, dt * 7.5));
      } else {
        this.cursorBeamActiveCur = lerpNum(this.cursorBeamActiveCur, 0.0, Math.min(1, dt * 5.0));
      }
      u.uCursorWorldPos.value.set(this.cursorWorldX, this.cursorWorldY);
      u.uCursorBeamRadius.value = visH * 0.26;
      u.uCursorBeamActive.value = this.cursorBeamActiveCur;
    }

    // Animate chimney smoke plumes
    if (this.smokeSystem && this.smokePoints.length > 0) {
      const attr = this.smokeSystem.geometry.getAttribute("position");
      for (let i = 0; i < this.smokePoints.length; i++) {
        const sp = this.smokePoints[i];
        sp.life += dt;
        if (sp.life > sp.maxLife) sp.life = 0;
        const p = sp.life / sp.maxLife;
        attr.setXYZ(
          i,
          sp.ox + p * sp.drift * 4.5 + Math.sin(elapsed * 1.4 + i) * 0.06 * p,
          sp.oy + p * 0.85,
          0.12 + p * 0.45
        );
      }
      attr.needsUpdate = true;
    }

    // Animate diagonal falling rain streaks
    if (this.rainSystem && this.rainMeta.length > 0) {
      const attr = this.rainSystem.geometry.getAttribute("position");
      for (let i = 0; i < this.rainMeta.length; i++) {
        const m = this.rainMeta[i];
        m.y -= m.speed * dt;
        m.x -= m.speed * 0.24 * dt;
        if (m.y < -m.hh) {
          m.y = m.hh;
          m.x = (Math.random() - 0.5) * m.hw * 2;
        }
        if (m.x < -m.hw) m.x = m.hw;
        attr.setXYZ(i * 2, m.x, m.y, m.z);
        attr.setXYZ(i * 2 + 1, m.x - m.len * 0.24, m.y - m.len, m.z);
      }
      attr.needsUpdate = true;
    }

    // Animate pulsing, wandering 3D fireflies (active at dusk/night, suppressed during rain/storm)
    if (this.fireflySystem && this.fireflyMeta.length > 0) {
      const fu = this.fireflySystem.material.uniforms;
      const n = this.env.nightFactor || 0;
      const g = this.env.goldenFactor || 0;
      const rainDamp = this.env.condition === "rain" || this.env.condition === "storm" ? 0.12 : 1.0;
      const targetOp = Math.max(0, Math.min(1, (n - 0.18) * 1.45 + g * 0.28)) * rainDamp;
      fu.uTime.value = elapsed;
      fu.uOpacity.value = lerpNum(fu.uOpacity.value, targetOp, sk);
      this.fireflySystem.visible = fu.uOpacity.value > 0.01;
      if (this.fireflySystem.visible) {
        const attr = this.fireflySystem.geometry.getAttribute("position");
        for (let i = 0; i < this.fireflyMeta.length; i++) {
          const m = this.fireflyMeta[i];
          m.x += (m.vx + Math.sin(elapsed * m.wanderFreq + m.phase) * m.wanderAmp) * dt;
          m.y += (m.vy + Math.cos(elapsed * m.wanderFreq * 0.85 + m.phase * 1.3) * m.wanderAmp) * dt;
          if (m.x > m.hw) m.x = -m.hw;
          if (m.x < -m.hw) m.x = m.hw;
          if (m.y > m.hh) m.y = -m.hh;
          if (m.y < -m.hh) m.y = m.hh;
          const z = m.baseZ + Math.sin(elapsed * 0.9 + m.phase) * 0.08;
          attr.setXYZ(i, m.x, m.y, z);
        }
        attr.needsUpdate = true;
      }
    }

    // Animate weather/biome particles
    if (this.weatherSystem) {
      const { isSnow, isNight, isForest, count } = this.weatherSystem.userData;
      const attr = this.weatherSystem.geometry.getAttribute("position");
      const hw = this.mapWidthWorld * 0.56;
      const hh = this.mapHeightWorld * 0.56;
      for (let i = 0; i < count; i++) {
        let x = attr.getX(i);
        let y = attr.getY(i);
        if (isSnow) {
          y -= 0.48 * dt;
          x += Math.sin(elapsed + i) * 0.14 * dt;
        } else if (isNight) {
          x += Math.sin(elapsed * 0.8 + i * 1.7) * 0.18 * dt;
          y += Math.cos(elapsed * 0.7 + i * 2.1) * 0.14 * dt;
        } else if (isForest) {
          y -= 0.24 * dt;
          x += Math.sin(elapsed * 1.1 + i) * 0.22 * dt;
        } else {
          x += 0.12 * dt;
          y += Math.sin(elapsed * 0.9 + i) * 0.1 * dt;
        }
        if (y < -hh) y = hh;
        if (y > hh) y = -hh;
        if (x < -hw) x = hw;
        if (x > hw) x = -hw;
        attr.setXYZ(i, x, y, attr.getZ(i));
      }
      attr.needsUpdate = true;
    }

    // Animate gliding birds
    if (this.birdGroup.visible) {
      for (const b of this.birdGroup.children) {
        b.position.x += b.userData.speed * dt;
        b.position.y += Math.sin(elapsed * 1.3 + b.userData.phase) * 0.08 * dt;
        const flap = Math.sin(elapsed * 6.5 + b.userData.phase) * 0.04;
        const pos = b.geometry.getAttribute("position");
        pos.setY(0, 0.04 + flap);
        pos.setY(2, 0.04 + flap);
        pos.needsUpdate = true;
        if (b.position.x > this.mapWidthWorld * 0.6) {
          b.position.x = -this.mapWidthWorld * 0.6;
          b.position.y = (Math.random() - 0.35) * this.mapHeightWorld * 0.8;
        }
      }
    }
  }
}
