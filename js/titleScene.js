/* Title Screen — 3D Kingdom Map Flyover Video Backdrop & Atmospheric Veil */

import { t } from "./i18n.js";
import { icon } from "./icons.js";

export class TitleScene {
  constructor() {
    this.video = document.getElementById("title-bg-video");
    this.veil = document.getElementById("title-atmo-veil");
    this.env = null;
    this.active = false;
    this._unlockBound = false;
    this._onUnlock = () => this._tryPlay();

    if (this.video) {
      this.video.muted = true;
      this.video.defaultMuted = true;
      this.video.playsInline = true;
      this.video.loop = true;
    }
  }

  _tryPlay() {
    if (!this.video || !this.active) return;
    const p = this.video.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        if (!this._unlockBound) {
          this._unlockBound = true;
          window.addEventListener("pointerdown", this._onUnlock, { once: true });
          window.addEventListener("keydown", this._onUnlock, { once: true });
        }
      });
    }
  }

  setEnvironment(env) {
    this.env = env;
    this.updateWeatherBadge();
    if (!env || !env.titleVeil) return;
    if (this.veil) {
      this.veil.style.background = env.titleVeil.background;
    }
    if (this.video) {
      this.video.style.filter = env.titleVeil.videoFilter;
    }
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

  start() {
    this.active = true;
    this._tryPlay();
  }

  stop() {
    this.active = false;
    if (this.video && !this.video.paused) {
      this.video.pause();
    }
  }
}
