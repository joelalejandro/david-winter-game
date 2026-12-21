/* Collector Ranks & Achievements Modal */

import { store } from "./store.js";
import { audio } from "./audio.js";
import { getLang, t } from "./i18n.js";
import { icon } from "./icons.js";

export class AchievementsModal {
  constructor({ modalRoot, db }) {
    this.modalRoot = modalRoot;
    this.db = db;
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
    const lang = getLang();
    const rank = store.getRank(lang);
    const collected = store.getCollectedCount();
    const total = this.db.meta.pieceCount;
    const distDone = store.getCompletedDistrictsCount();
    const clues = store.getTotalCluesCount();
    const visibleList = store.getVisibleAchievements();
    const visibleIds = new Set(visibleList.map((a) => a.id));
    const unlocked = new Set(store.activeProfile().unlockedBadges.filter((id) => visibleIds.has(id)));
    const advSum = store.isAdventure() ? store.getAdventureSummary(lang) : null;

    this.backdropEl.innerHTML = `
      <div class="sheet-modal parchment-surface" role="dialog" aria-modal="true" aria-label="${t("ach.title")}">
        <div class="sheet-modal-header">
          <h2>${icon("crown")} ${t("ach.title")}</h2>
          <button type="button" class="close-x" id="ach-close-btn" aria-label="Close">✕</button>
        </div>
        <div class="sheet-modal-body">
          <div class="rank-banner">
            <div style="flex:1; min-width:220px;">
              <div style="font-family:var(--font-heading); font-size:0.72rem; letter-spacing:0.1em; opacity:0.8; text-transform:uppercase;">
                ${t("ach.statsLine", { collected, total, districts: distDone, allDistricts: this.db.meta.collectionCount, clues })}
              </div>
              <div class="rank-name">${rank.label}</div>
              <div class="rank-progress-bar">
                <div class="rank-progress-fill" style="width:${rank.pct.toFixed(1)}%"></div>
              </div>
              <div style="font-size:0.85rem; margin-top:6px; opacity:0.9;">
                ${rank.nextLabel ? t("ach.nextRank", { remaining: rank.remaining, next: rank.nextLabel }) : t("ach.maxRank")}
              </div>
              ${
                advSum
                  ? `<div class="ach-adv-pill">${icon("compass", "is-sm")} ${t("ach.advLevelLine", { level: advSum.level, title: advSum.title, cleared: advSum.clearedCount, total: advSum.totalRegions })}</div>`
                  : ""
              }
            </div>
            <div class="wax-seal" style="width:54px; height:54px; font-size:1.1rem;">${unlocked.size}/${visibleList.length}</div>
          </div>

          <div class="achievements-grid">
            ${visibleList.map((a) => {
              const isOn = unlocked.has(a.id);
              const [title, desc] = a[lang] || a.en;
              return `
                <div class="badge-card ${isOn ? "is-unlocked" : ""} ${a.adventureOnly ? "is-adventure-badge" : ""}">
                  <div class="badge-ico">${icon(a.icon, "is-lg")}</div>
                  <div>
                    <div class="badge-title">${title}</div>
                    <div class="badge-desc">${desc}</div>
                    ${isOn ? `<div style="margin-top:4px; font-family:var(--font-heading); font-size:0.65rem; font-weight:700; color:var(--seal-base); text-transform:uppercase;">${icon("check-mark", "is-sm")} ${t("ach.unlocked")}</div>` : ""}
                  </div>
                </div>`;
            }).join("")}
          </div>
        </div>
      </div>
    `;

    this.backdropEl.querySelector("#ach-close-btn")?.addEventListener("click", () => this.close());
  }
}
