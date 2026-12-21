/* Settings Modal: Language EN/ES, Live vs Manual Weather Preview, Optional Search API, Backup JSON */

import { store } from "./store.js";
import { weather } from "./weather.js";
import { audio } from "./audio.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";

export class SettingsModal {
  constructor({ modalRoot, onLanguageChange, onEnvironmentChange, onRefreshWeather, onBackupImported, onModeChange, onAdventureReset, onNotify }) {
    this.modalRoot = modalRoot;
    this.onLanguageChange = onLanguageChange;
    this.onEnvironmentChange = onEnvironmentChange;
    this.onRefreshWeather = onRefreshWeather;
    this.onBackupImported = onBackupImported;
    this.onModeChange = onModeChange;
    this.onAdventureReset = onAdventureReset;
    this.onNotify = onNotify;
    this.backdropEl = null;
  }

  open() {
    audio.playParchment();
    if (!this.backdropEl) {
      this.backdropEl = document.createElement("div");
      this.backdropEl.className = "modal-backdrop";
      this.backdropEl.addEventListener("click", (e) => {
        if (e.target === this.backdropEl) this.close();
      });
      this.modalRoot.appendChild(this.backdropEl);
    }
    this.render();
  }

  close() {
    if (this.backdropEl) {
      this.backdropEl.remove();
      this.backdropEl = null;
    }
  }

  render() {
    if (!this.backdropEl) return;
    const s = store.state.settings;
    const moonPhase = weather.getActiveEnvironment(s).moonPhase;

    this.backdropEl.innerHTML = `
      <div class="sheet-modal is-narrow parchment-surface" role="dialog" aria-modal="true" aria-label="${t("settings.title")}">
        <div class="sheet-modal-header">
          <h2>${icon("cog")} ${t("settings.title")}</h2>
          <button type="button" class="close-x" id="set-close-btn" aria-label="Close">✕</button>
        </div>
        <div class="sheet-modal-body">
          <!-- Language -->
          <div class="settings-group">
            <h3>${t("settings.language")}</h3>
            <div class="inline-btn-row" style="margin-top:0;">
              <button type="button" class="parchment-btn ${s.lang === "en" ? "is-primary" : ""}" id="set-lang-en">English</button>
              <button type="button" class="parchment-btn ${s.lang === "es" ? "is-primary" : ""}" id="set-lang-es">Español</button>
            </div>
            <div class="settings-hint">${t("settings.langHint")}</div>
          </div>

          <!-- Game Mode -->
          <div class="settings-group">
            <h3>${t("settings.gameModeSection")}</h3>
            <div class="inline-btn-row" style="margin-top:0; flex-wrap:wrap;">
              <button type="button" class="parchment-btn ${s.gameMode === "adventure" ? "is-primary" : ""}" id="set-gmode-adventure">${icon("key", "is-sm")} ${t("mode.adventureTitle")}</button>
              <button type="button" class="parchment-btn ${s.gameMode === "free" ? "is-primary" : ""}" id="set-gmode-free">${icon("treasure-map", "is-sm")} ${t("mode.freeTitle")}</button>
            </div>
            <div class="settings-hint">${t("settings.gameModeHint")}</div>
          </div>

          <!-- Sky, Time & Weather -->
          <div class="settings-group">
            <h3>${t("settings.weatherSection")}</h3>
            <div class="inline-btn-row" style="margin-top:0; margin-bottom:10px;">
              <button type="button" class="parchment-btn ${s.weatherMode === "live" ? "is-primary" : ""}" id="set-mode-live">${t("settings.modeLive")}</button>
              <button type="button" class="parchment-btn ${s.weatherMode === "manual" ? "is-primary" : ""}" id="set-mode-manual">${t("settings.modeManual")}</button>
              <button type="button" class="parchment-btn" id="set-refresh-live">${icon("refresh", "is-sm")} ${t("settings.refreshLive")}</button>
            </div>
            <div class="settings-grid-2" id="set-manual-controls" style="opacity:${s.weatherMode === "manual" ? "1" : "0.52"};">
              <div class="form-field">
                <label for="set-hour">${t("settings.hour")}: <span id="set-hour-val">${String(s.manualHour).padStart(2, "0")}:00</span></label>
                <input id="set-hour" type="range" min="0" max="23" step="1" value="${s.manualHour}" />
                <div class="inline-btn-row" style="margin-top:6px; gap:4px; flex-wrap:wrap;">
                  <button type="button" class="parchment-btn ${Number(s.manualHour) === 7 ? "is-primary" : ""}" data-hour-preset="7" style="padding:3px 8px; font-size:0.74rem;">${t("settings.presetDawn")}</button>
                  <button type="button" class="parchment-btn ${Number(s.manualHour) === 13 ? "is-primary" : ""}" data-hour-preset="13" style="padding:3px 8px; font-size:0.74rem;">${t("settings.presetNoon")}</button>
                  <button type="button" class="parchment-btn ${Number(s.manualHour) === 19 ? "is-primary" : ""}" data-hour-preset="19" style="padding:3px 8px; font-size:0.74rem;">${t("settings.presetDusk")}</button>
                  <button type="button" class="parchment-btn ${Number(s.manualHour) === 22 ? "is-primary" : ""}" data-hour-preset="22" style="padding:3px 8px; font-size:0.74rem;">${t("settings.presetNight")}</button>
                </div>
              </div>
              <div class="form-field">
                <label for="set-season">${t("settings.season")}</label>
                <select id="set-season">
                  <option value="spring" ${s.manualSeason === "spring" ? "selected" : ""}>${t("season.spring")}</option>
                  <option value="summer" ${s.manualSeason === "summer" ? "selected" : ""}>${t("season.summer")}</option>
                  <option value="autumn" ${s.manualSeason === "autumn" ? "selected" : ""}>${t("season.autumn")}</option>
                  <option value="winter" ${s.manualSeason === "winter" ? "selected" : ""}>${t("season.winter")}</option>
                </select>
              </div>
              <div class="form-field">
                <label for="set-cond">${t("settings.condition")}</label>
                <select id="set-cond">
                  <option value="clear" ${s.manualCondition === "clear" ? "selected" : ""}>${t("weather.clear")}</option>
                  <option value="partlyCloudy" ${s.manualCondition === "partlyCloudy" ? "selected" : ""}>${t("weather.partlyCloudy")}</option>
                  <option value="cloudy" ${s.manualCondition === "cloudy" ? "selected" : ""}>${t("weather.cloudy")}</option>
                  <option value="fog" ${s.manualCondition === "fog" ? "selected" : ""}>${t("weather.fog")}</option>
                  <option value="rain" ${s.manualCondition === "rain" ? "selected" : ""}>${t("weather.rain")}</option>
                  <option value="snow" ${s.manualCondition === "snow" ? "selected" : ""}>${t("weather.snow")}</option>
                  <option value="storm" ${s.manualCondition === "storm" ? "selected" : ""}>${t("weather.storm")}</option>
                </select>
              </div>
            </div>
            ${
              moonPhase
                ? `<div class="settings-lunar-info" id="set-lunar-info">${icon("moon", "is-sm")} <span>${t("settings.lunarPhase")}: <strong>${t(`moon.${moonPhase.phaseKey}`)}</strong> (${moonPhase.illuminationPct}%)</span></div>`
                : ""
            }
          </div>

          <!-- Optional Search API -->
          <div class="settings-group">
            <h3>${t("settings.apiSection")}</h3>
            <div class="settings-hint" style="margin-bottom:8px;">${t("settings.apiHint")}</div>
            <div class="settings-grid-2">
              <div class="form-field">
                <label for="set-provider">${t("settings.apiProvider")}</label>
                <select id="set-provider">
                  <option value="none" ${s.searchProvider === "none" ? "selected" : ""}>${t("settings.apiNone")}</option>
                  <option value="serper" ${s.searchProvider === "serper" ? "selected" : ""}>Serper.dev</option>
                  <option value="google_cse" ${s.searchProvider === "google_cse" ? "selected" : ""}>Google CSE</option>
                </select>
              </div>
              <div class="form-field">
                <label for="set-apikey">${t("settings.apiKey")}</label>
                <input id="set-apikey" type="password" value="${s.searchApiKey || ""}" placeholder="Optional…" autocomplete="off" />
              </div>
            </div>
            <div class="form-field" style="margin-top:8px;">
              <label for="set-cx">${t("settings.apiCx")}</label>
              <input id="set-cx" type="text" value="${s.searchCx || ""}" placeholder="Optional (Google CSE only)…" />
            </div>
          </div>

          <!-- Backup JSON -->
          <div class="settings-group">
            <h3>${t("settings.backupSection")}</h3>
            <div class="inline-btn-row" style="margin-top:0;">
              <button type="button" class="parchment-btn is-positive" id="set-export-btn">${icon("download", "is-sm")} ${t("settings.exportJson")}</button>
              <label class="parchment-btn" style="cursor:pointer;">
                ${icon("upload", "is-sm")} ${t("settings.importJson")}
                <input id="set-import-file" type="file" accept="application/json" style="display:none;" />
              </label>
              ${store.state.adventure.initialized ? `<button type="button" class="parchment-btn is-danger" id="set-reset-adv-btn">${t("settings.resetAdvBtn")}</button>` : ""}
              <button type="button" class="parchment-btn is-danger" id="set-reset-btn">${t("settings.resetProgress")}</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindHandlers();
  }

  bindHandlers() {
    this.backdropEl.querySelector("#set-close-btn")?.addEventListener("click", () => this.close());

    this.backdropEl.querySelector("#set-lang-en")?.addEventListener("click", () => {
      this.onLanguageChange?.("en");
      this.render();
    });
    this.backdropEl.querySelector("#set-lang-es")?.addEventListener("click", () => {
      this.onLanguageChange?.("es");
      this.render();
    });

    this.backdropEl.querySelector("#set-gmode-adventure")?.addEventListener("click", () => {
      if (store.getGameMode() === "adventure") return;
      audio.playParchment();
      this.onModeChange?.("adventure");
      this.render();
    });
    this.backdropEl.querySelector("#set-gmode-free")?.addEventListener("click", () => {
      if (store.getGameMode() === "free") return;
      audio.playParchment();
      this.onModeChange?.("free");
      this.render();
    });

    this.backdropEl.querySelector("#set-mode-live")?.addEventListener("click", () => {
      store.updateSettings({ weatherMode: "live" });
      this.onEnvironmentChange?.();
      this.render();
    });
    this.backdropEl.querySelector("#set-mode-manual")?.addEventListener("click", () => {
      store.updateSettings({ weatherMode: "manual" });
      this.onEnvironmentChange?.();
      this.render();
    });
    this.backdropEl.querySelector("#set-refresh-live")?.addEventListener("click", async () => {
      await this.onRefreshWeather?.();
      this.onNotify?.(t("weather.live"));
      this.render();
    });

    const hourInput = this.backdropEl.querySelector("#set-hour");
    hourInput?.addEventListener("input", () => {
      const h = Number(hourInput.value);
      this.backdropEl.querySelector("#set-hour-val").textContent = `${String(h).padStart(2, "0")}:00`;
      store.updateSettings({ weatherMode: "manual", manualHour: h });
      this.onEnvironmentChange?.();
    });
    this.backdropEl.querySelectorAll("[data-hour-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const h = Number(btn.dataset.hourPreset);
        store.updateSettings({ weatherMode: "manual", manualHour: h });
        this.onEnvironmentChange?.();
        audio.playClick();
        this.render();
      });
    });
    this.backdropEl.querySelector("#set-season")?.addEventListener("change", (e) => {
      store.updateSettings({ weatherMode: "manual", manualSeason: e.target.value });
      this.onEnvironmentChange?.();
      this.render();
    });
    this.backdropEl.querySelector("#set-cond")?.addEventListener("change", (e) => {
      store.updateSettings({ weatherMode: "manual", manualCondition: e.target.value });
      this.onEnvironmentChange?.();
      this.render();
    });

    // Optional API settings
    this.backdropEl.querySelector("#set-provider")?.addEventListener("change", (e) => {
      store.updateSettings({ searchProvider: e.target.value });
    });
    this.backdropEl.querySelector("#set-apikey")?.addEventListener("change", (e) => {
      store.updateSettings({ searchApiKey: e.target.value.trim() });
    });
    this.backdropEl.querySelector("#set-cx")?.addEventListener("change", (e) => {
      store.updateSettings({ searchCx: e.target.value.trim() });
    });

    // Export / Import / Reset
    this.backdropEl.querySelector("#set-export-btn")?.addEventListener("click", () => {
      const blob = new Blob([store.exportBackup()], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `david-winter-cottage-quest-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      audio.playClick();
    });

    this.backdropEl.querySelector("#set-import-file")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const count = store.importBackup(String(reader.result));
          audio.playAchievement();
          this.onNotify?.(t("settings.imported", { collected: count }));
          this.onBackupImported?.();
          this.render();
        } catch {
          this.onNotify?.(t("settings.importErr"));
        }
      };
      reader.readAsText(file);
    });

    this.backdropEl.querySelector("#set-reset-adv-btn")?.addEventListener("click", () => {
      if (window.confirm(t("settings.resetAdvConfirm"))) {
        store.resetAdventure();
        audio.playParchment();
        this.onAdventureReset?.();
        this.render();
      }
    });

    this.backdropEl.querySelector("#set-reset-btn")?.addEventListener("click", () => {
      if (window.confirm(t("settings.resetConfirm"))) {
        store.resetAll();
        audio.playClick();
        this.onBackupImported?.();
        this.render();
      }
    });
  }
}
