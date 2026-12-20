/* Runtime-generated Title Screen Scene — Sky, Weather, Snowflakes, Cottage Sketch Village & Seasonal Grass */

import { store } from "./store.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpColor(c1, c2, amt) {
  const f = Math.max(0, Math.min(1, amt));
  return [
    Math.round(lerp(c1[0], c2[0], f)),
    Math.round(lerp(c1[1], c2[1], f)),
    Math.round(lerp(c1[2], c2[2], f)),
  ];
}

function rgb(c, a = 1) {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

export class TitleScene {
  constructor() {
    this.canvas = document.getElementById("title-canvas");
    this.ctx = this.canvas?.getContext("2d");
    this.grassCanvas = document.getElementById("title-grass-canvas");
    this.grassCtx = this.grassCanvas?.getContext("2d");
    this.villageLayer = document.getElementById("title-village-layer");
    this.running = false;
    this.rafId = null;
    this.env = null;
    this.sketches = [];
    this.mouseX = 0;
    this.mouseY = 0;
    this.clouds = [];
    this.flakes = [];
    this.rain = [];
    this.stars = [];
    this.grassBlades = [];
    this.lastTime = 0;

    this.initParticles();
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("pointermove", (e) => {
      this.mouseX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      this.mouseY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      this.updateVillageParallax();
    });
  }

  initParticles() {
    this.clouds = Array.from({ length: 14 }, (_, i) => ({
      x: (i / 14) * 1.3 - 0.15,
      y: 0.06 + Math.random() * 0.44,
      w: 0.18 + Math.random() * 0.24,
      h: 0.06 + Math.random() * 0.08,
      speed: 0.004 + Math.random() * 0.009,
      alpha: 0.14 + Math.random() * 0.2,
    }));
    this.stars = Array.from({ length: 90 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.62,
      r: 0.6 + Math.random() * 1.5,
      phase: Math.random() * Math.PI * 2,
    }));
    this.flakes = Array.from({ length: 75 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.5 + Math.random() * 3.2,
      speedY: 0.025 + Math.random() * 0.048,
      drift: Math.random() * Math.PI * 2,
      alpha: 0.45 + Math.random() * 0.5,
    }));
    this.rain = Array.from({ length: 110 }, () => ({
      x: Math.random(),
      y: Math.random(),
      len: 12 + Math.random() * 18,
      speed: 0.58 + Math.random() * 0.35,
    }));
    this.grassBlades = Array.from({ length: 220 }, () => ({
      x: Math.random(),
      h: 0.24 + Math.random() * 0.42,
      lean: (Math.random() - 0.5) * 16,
      phase: Math.random() * Math.PI * 2,
      w: 1.5 + Math.random() * 2.2,
      tint: Math.random(),
    }));
  }

  setSketches(sketches) {
    this.sketches = sketches || [];
    this.buildVillage();
  }

  setEnvironment(env) {
    this.env = env;
    this.updateWeatherBadge();
    this.updateVillageLighting();
  }

  updateWeatherBadge() {
    const iconEl = document.getElementById("weather-icon");
    const textEl = document.getElementById("weather-text");
    if (!iconEl || !textEl || !this.env) return;
    const h = Math.floor(((this.env.hour % 24) + 24) % 24);
    const m = Math.floor((this.env.hour - Math.floor(this.env.hour)) * 60);
    const clock = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    const condLabel = t(`weather.${this.env.condition}`);
    const seasonLabel = t(`season.${this.env.season}`);
    const loc = this.env.mode === "manual" ? t("weather.preview") : t("weather.live");
    iconEl.innerHTML = icon(this.env.icon);
    textEl.textContent = `${loc} · ${clock} · ${this.env.tempC}°C · ${condLabel} · ${seasonLabel}`;
  }

  buildVillage() {
    if (!this.villageLayer || this.sketches.length === 0) return;
    this.villageLayer.innerHTML = "";

    // Prioritize collected pieces' sketches, fill remaining randomly
    const collected = this.sketches.filter((s) => store.isCollected(s.pieceId));
    const uncollected = this.sketches.filter((s) => !store.isCollected(s.pieceId));
    const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);
    const pool = [...shuffle(collected), ...shuffle(uncollected)];

    // Build 2 overlapping rows spanning full viewport width
    const backCount = 9;
    const frontCount = 7;

    const placeRow = (count, isBack) => {
      for (let i = 0; i < count; i++) {
        const sk = pool[(i + (isBack ? frontCount : 0)) % pool.length];
        const wrap = document.createElement("div");
        wrap.className = `title-sketch-cottage ${isBack ? "is-back" : "is-front"} ${store.isCollected(sk.pieceId) ? "is-collected" : ""}`;
        const slot = (i + 0.5) / count;
        const leftPct = (slot * 104 - 2) + (Math.random() - 0.5) * (isBack ? 3.5 : 2.5);
        const hVh = isBack ? (14 + Math.random() * 5.5) : (18 + Math.random() * 6.5);
        wrap.style.left = `${leftPct}%`;
        wrap.style.height = `clamp(${Math.round(hVh * 6.8)}px, ${hVh.toFixed(1)}vh, ${Math.round(hVh * 11)}px)`;
        wrap.style.bottom = isBack ? "18px" : "0px";
        wrap.style.zIndex = isBack ? "1" : "3";
        wrap.dataset.depth = isBack ? "0.4" : "1.0";
        const flip = Math.random() > 0.5 ? -1 : 1;
        wrap.dataset.flip = String(flip);
        wrap.style.transform = `translateX(-50%) scaleX(${flip})`;

        const img = document.createElement("img");
        img.src = `./${sk.path}`;
        img.alt = sk.name;
        img.draggable = false;
        img.style.height = "100%";
        img.style.width = "auto";
        img.style.display = "block";
        wrap.appendChild(img);

        // Warm window glow dots (visible mainly at dusk/night)
        for (let w = 0; w < 2; w++) {
          const glow = document.createElement("span");
          glow.className = "title-sketch-window-glow";
          glow.style.width = isBack ? "10px" : "14px";
          glow.style.height = isBack ? "10px" : "14px";
          glow.style.left = `${34 + w * 24 + (Math.random() - 0.5) * 8}%`;
          glow.style.top = `${52 + (Math.random() - 0.5) * 14}%`;
          glow.style.animationDelay = `${(Math.random() * 3).toFixed(2)}s`;
          wrap.appendChild(glow);
        }

        this.villageLayer.appendChild(wrap);
      }
    };

    placeRow(backCount, true);
    placeRow(frontCount, false);
    this.updateVillageLighting();
  }

  updateVillageLighting() {
    if (!this.villageLayer || !this.env) return;
    const nightAmt = this.env.nightFactor;
    const glowOp = Math.min(1, nightAmt * 1.15 + this.env.goldenFactor * 0.35);
    this.villageLayer.querySelectorAll(".title-sketch-window-glow").forEach((el) => {
      el.style.opacity = glowOp.toFixed(2);
    });
    const bright = lerp(1.0, 0.72, nightAmt);
    this.villageLayer.style.filter = nightAmt > 0.35
      ? `brightness(${bright.toFixed(2)}) sepia(${(nightAmt * 0.14).toFixed(2)})`
      : "none";
  }

  updateVillageParallax() {
    if (!this.villageLayer) return;
    this.villageLayer.querySelectorAll(".title-sketch-cottage").forEach((el) => {
      const depth = Number(el.dataset.depth || 1);
      const flip = Number(el.dataset.flip || 1);
      const tx = -this.mouseX * 14 * depth;
      el.style.transform = `translate(calc(-50% + ${tx.toFixed(1)}px), 0) scaleX(${flip})`;
    });
  }

  resize() {
    if (!this.canvas || !this.grassCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const gh = this.grassCanvas.clientHeight || 120;
    this.grassCanvas.width = Math.round(w * dpr);
    this.grassCanvas.height = Math.round(gh * dpr);
    this.grassCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  start() {
    this.resize();
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.render(now / 1000, dt);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  render(time, dt) {
    if (!this.ctx || !this.grassCtx || !this.env) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const { dayFactor, nightFactor, goldenFactor, cloudCover, condition, showSnowflakes, season } = this.env;

    // 1. Dynamic Sky Gradient (Mediterranean cerulean matching storyboard teal sky in daytime)
    let top = lerpColor([10, 20, 42], [22, 82, 112], dayFactor);
    let mid = lerpColor([22, 42, 74], [52, 128, 152], dayFactor);
    let bot = lerpColor([40, 62, 92], [116, 178, 184], dayFactor);

    if (goldenFactor > 0.05) {
      top = lerpColor(top, [58, 52, 88], goldenFactor * 0.55);
      mid = lerpColor(mid, [178, 108, 78], goldenFactor * 0.58);
      bot = lerpColor(bot, [238, 184, 116], goldenFactor * 0.72);
    }
    const overcast = Math.max(0, (cloudCover - 45) / 55);
    if (overcast > 0) {
      top = lerpColor(top, [54, 68, 78], overcast * 0.55);
      mid = lerpColor(mid, [84, 98, 108], overcast * 0.55);
      bot = lerpColor(bot, [120, 134, 140], overcast * 0.55);
    }

    const grad = this.ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, rgb(top));
    grad.addColorStop(0.55, rgb(mid));
    grad.addColorStop(1, rgb(bot));
    this.ctx.fillStyle = grad;
    this.ctx.fillRect(0, 0, w, h);

    // 2. Stars & Moon at Night
    if (nightFactor > 0.15) {
      for (const s of this.stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(time * 2.2 + s.phase);
        this.ctx.fillStyle = `rgba(255, 248, 224, ${(nightFactor * twinkle * 0.85).toFixed(3)})`;
        this.ctx.beginPath();
        this.ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        this.ctx.fill();
      }
      // Subtle crescent moon
      const mx = w * 0.82;
      const my = h * 0.18;
      this.ctx.save();
      this.ctx.globalAlpha = nightFactor * 0.88;
      this.ctx.fillStyle = "#f9efc8";
      this.ctx.shadowColor = "rgba(250, 236, 180, 0.55)";
      this.ctx.shadowBlur = 24;
      this.ctx.beginPath();
      this.ctx.arc(mx, my, 24, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.shadowBlur = 0;
      this.ctx.fillStyle = rgb(top);
      this.ctx.beginPath();
      this.ctx.arc(mx + 9, my - 5, 21, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    } else if (dayFactor > 0.25 && overcast < 0.7) {
      // Soft atmospheric sun glow
      const sunX = w * lerp(0.14, 0.86, Math.max(0, Math.min(1, (this.env.hour - 6.5) / 13)));
      const sunY = h * lerp(0.46, 0.16, dayFactor);
      const sg = this.ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
      sg.addColorStop(0, `rgba(255, 244, 198, ${(0.42 * (1 - overcast)).toFixed(3)})`);
      sg.addColorStop(0.4, `rgba(255, 224, 156, ${(0.14 * (1 - overcast)).toFixed(3)})`);
      sg.addColorStop(1, "rgba(255, 224, 156, 0)");
      this.ctx.fillStyle = sg;
      this.ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
    }

    // 3. Procedural Clouds driven by live cloudCover
    const cloudVis = Math.max(0.12, cloudCover / 100);
    const cloudCol = nightFactor > 0.45
      ? [72, 90, 112]
      : goldenFactor > 0.35
        ? [248, 214, 184]
        : overcast > 0.55
          ? [176, 188, 194]
          : [232, 242, 244];

    for (const c of this.clouds) {
      c.x += c.speed * dt * (1 + (this.env.windSpeed || 8) * 0.04);
      if (c.x > 1.25) c.x = -0.35;
      const cx = (c.x - this.mouseX * 0.015) * w;
      const cy = c.y * h;
      const cw = c.w * w;
      const ch = c.h * h;
      const cg = this.ctx.createRadialGradient(cx, cy, ch * 0.1, cx, cy, cw * 0.55);
      cg.addColorStop(0, rgb(cloudCol, c.alpha * cloudVis * 1.45));
      cg.addColorStop(0.55, rgb(cloudCol, c.alpha * cloudVis * 0.72));
      cg.addColorStop(1, rgb(cloudCol, 0));
      this.ctx.fillStyle = cg;
      this.ctx.save();
      this.ctx.translate(cx, cy);
      this.ctx.scale(1, ch / Math.max(1, cw * 0.55));
      this.ctx.beginPath();
      this.ctx.arc(0, 0, cw * 0.55, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    }

    // 4. Snowflakes (during Christmas season / winter or snow weather)
    if (showSnowflakes) {
      for (const f of this.flakes) {
        f.y += f.speedY * dt;
        f.x += Math.sin(time * 0.9 + f.drift) * 0.012 * dt;
        if (f.y > 1.04) { f.y = -0.02; f.x = Math.random(); }
        this.ctx.fillStyle = `rgba(255, 252, 244, ${(f.alpha * (condition === "snow" ? 0.95 : 0.72)).toFixed(3)})`;
        this.ctx.beginPath();
        this.ctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
        this.ctx.fill();
      }
    }

    // 5. Rain / Storm streaks
    if (condition === "rain" || condition === "storm") {
      this.ctx.strokeStyle = "rgba(218, 232, 242, 0.36)";
      this.ctx.lineWidth = 1.2;
      this.ctx.beginPath();
      for (const r of this.rain) {
        r.y += r.speed * dt;
        r.x -= 0.1 * dt;
        if (r.y > 1.05) { r.y = -0.05; r.x = Math.random() * 1.15; }
        const rx = r.x * w;
        const ry = r.y * h;
        this.ctx.moveTo(rx, ry);
        this.ctx.lineTo(rx - 4, ry + r.len);
      }
      this.ctx.stroke();
    }

    // 6. Seasonal Grass Hills & Wind-Animated Blades
    this.renderGrass(w, this.grassCanvas.clientHeight || 120, time, season, nightFactor);
  }

  renderGrass(w, gh, time, season, nightFactor) {
    const gctx = this.grassCtx;
    gctx.clearRect(0, 0, w, gh);

    // Palette matching storyboard: greener in spring/summer, golden in autumn/winter
    const palettes = {
      spring: { back: [104, 152, 92], front: [78, 128, 72], blade: [134, 186, 108] },
      summer: { back: [88, 140, 74], front: [62, 114, 58], blade: [122, 174, 90] },
      autumn: { back: [162, 146, 78], front: [132, 112, 54], blade: [204, 178, 92] },
      winter: { back: [152, 146, 98], front: [118, 112, 70], blade: [188, 178, 118] },
    };
    const pal = palettes[season] || palettes.spring;
    const darken = (c) => lerpColor(c, [24, 34, 32], nightFactor * 0.48);

    // Back rolling hill
    gctx.fillStyle = rgb(darken(pal.back));
    gctx.beginPath();
    gctx.moveTo(0, gh);
    for (let x = 0; x <= w; x += 24) {
      const y = gh * 0.36 + Math.sin(x * 0.0045 + 0.8) * 14 + Math.cos(x * 0.009) * 6;
      gctx.lineTo(x, y);
    }
    gctx.lineTo(w, gh);
    gctx.closePath();
    gctx.fill();

    // Front meadow band
    gctx.fillStyle = rgb(darken(pal.front));
    gctx.beginPath();
    gctx.moveTo(0, gh);
    for (let x = 0; x <= w; x += 20) {
      const y = gh * 0.56 + Math.sin(x * 0.0052 + 2.4) * 10;
      gctx.lineTo(x, y);
    }
    gctx.lineTo(w, gh);
    gctx.closePath();
    gctx.fill();

    // Cross-hatched grass blades swaying with the breeze
    gctx.lineCap = "round";
    for (const b of this.grassBlades) {
      const bx = b.x * w;
      const baseY = gh * 0.62 + Math.sin(bx * 0.0052 + 2.4) * 10 + (b.tint * gh * 0.35);
      const sway = Math.sin(time * 1.9 + b.phase) * 7 + b.lean * 0.4;
      const col = lerpColor(pal.blade, pal.front, b.tint * 0.45);
      gctx.strokeStyle = rgb(darken(col), 0.78);
      gctx.lineWidth = b.w;
      gctx.beginPath();
      gctx.moveTo(bx, Math.min(gh, baseY + 12));
      gctx.quadraticCurveTo(bx + sway * 0.4, baseY - b.h * gh * 0.35, bx + sway, baseY - b.h * gh * 0.72);
      gctx.stroke();
    }
  }
}
