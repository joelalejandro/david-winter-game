/* Mode Selection Modal — Adventure (Fog-of-War Progression) vs Free (Open Atlas) */

import { store } from "./store.js";
import { audio } from "./audio.js";
import { getLang, t } from "./i18n.js";
import { icon } from "./icons.js";

export class ModeModal {
  constructor({ modalRoot, onChoose }) {
    this.modalRoot = modalRoot;
    this.onChoose = onChoose;
    this.backdropEl = null;
  }

  open() {
    audio.playParchment();
    if (!this.backdropEl) {
      this.backdropEl = document.createElement("div");
      this.backdropEl.className = "modal-backdrop";
      this.backdropEl.addEventListener("click", (e) => {
        if (e.target === this.backdropEl && store.getGameMode()) this.close();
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
    const lang = getLang();
    const freeCount = store.getFreeCollectedCount();
    const advInit = store.state.adventure.initialized;
    const advSum = store.getAdventureSummary(lang);

    this.backdropEl.innerHTML = `
      <div class="sheet-modal parchment-surface mode-modal" role="dialog" aria-modal="true" aria-label="${t("mode.title")}">
        <div class="sheet-modal-header">
          <h2>${icon("compass")} ${t("mode.title")}</h2>
          ${store.getGameMode() ? `<button type="button" class="close-x" id="mode-close-btn" aria-label="Close">✕</button>` : ""}
        </div>
        <div class="sheet-modal-body">
          <p class="mode-intro">${t("mode.subtitle")}</p>
          <div class="mode-cards-grid">
            <button type="button" class="mode-card is-adventure" data-pick-mode="adventure">
              <div class="mode-card-ico">${icon("key", "is-xl")}</div>
              <div class="mode-card-title">${t("mode.adventureTitle")}</div>
              <div class="mode-card-tag">${t("mode.adventureTag")}</div>
              <p class="mode-card-desc">${t("mode.adventureDesc")}</p>
              <ul class="mode-card-list">
                <li>${t("mode.advBullet1")}</li>
                <li>${t("mode.advBullet2")}</li>
                <li>${t("mode.advBullet3")}</li>
              </ul>
              ${
                advInit
                  ? `<div class="mode-card-status">${t("mode.advSaved", { level: advSum.level, cleared: advSum.clearedCount, total: advSum.totalRegions })}</div>`
                  : `<div class="mode-card-status is-fresh">${t("mode.advFresh")}</div>`
              }
              <span class="parchment-btn is-primary mode-card-cta">${t("mode.chooseAdventure")}</span>
            </button>

            <button type="button" class="mode-card is-free" data-pick-mode="free">
              <div class="mode-card-ico">${icon("treasure-map", "is-xl")}</div>
              <div class="mode-card-title">${t("mode.freeTitle")}</div>
              <div class="mode-card-tag">${t("mode.freeTag")}</div>
              <p class="mode-card-desc">${t("mode.freeDesc")}</p>
              <ul class="mode-card-list">
                <li>${t("mode.freeBullet1")}</li>
                <li>${t("mode.freeBullet2")}</li>
                <li>${t("mode.freeBullet3")}</li>
              </ul>
              ${
                freeCount > 0
                  ? `<div class="mode-card-status">${t("mode.freeSaved", { count: freeCount })}</div>`
                  : `<div class="mode-card-status is-fresh">${t("mode.freeFresh")}</div>`
              }
              <span class="parchment-btn mode-card-cta">${t("mode.chooseFree")}</span>
            </button>
          </div>
          <div class="mode-footnote">${t("mode.footnote")}</div>
        </div>
      </div>
    `;

    this.backdropEl.querySelector("#mode-close-btn")?.addEventListener("click", () => this.close());
    this.backdropEl.querySelectorAll("[data-pick-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.pickMode;
        audio.playStamp();
        this.close();
        this.onChoose?.(mode);
      });
    });
  }
}
