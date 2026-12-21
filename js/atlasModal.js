/* Cartographer's Atlas Modal — Adventure Level, XP, Keys, Frontier Unlocks & Log */

import { store } from "./store.js";
import { audio } from "./audio.js";
import { getLang, t } from "./i18n.js";
import { icon } from "./icons.js";
import { XP_REWARDS, formatRegionName, isQuadrantRegionId } from "./adventure.js";

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export class AtlasModal {
  constructor({ modalRoot, db, collectionsById, onUnlockRegion }) {
    this.modalRoot = modalRoot;
    this.db = db;
    this.collectionsById = collectionsById;
    this.onUnlockRegion = onUnlockRegion;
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

  formatLogEntry(entry, lang) {
    const name = entry.regionId ? escapeHtml(formatRegionName(entry.regionId, this.collectionsById, lang)) : "";
    if (entry.type === "start") return t("atlas.logStart", { name });
    if (entry.type === "unlock") return t("atlas.logUnlock", { name });
    if (entry.type === "levelUp") return t("atlas.logLevelUp", { level: entry.level });
    if (entry.type === "bonusKey") return t("atlas.logBonusKey");
    return "";
  }

  render() {
    if (!this.backdropEl) return;
    const lang = getLang();
    const sum = store.getAdventureSummary(lang);

    const frontierHtml = sum.eligible.length === 0
      ? `<div class="atlas-empty">${t("atlas.allCleared")}</div>`
      : sum.eligible
          .map((rid) => {
            const name = formatRegionName(rid, this.collectionsById, lang);
            const prog = store.getRegionProgress(rid);
            const isQuad = isQuadrantRegionId(rid);
            const col = !isQuad ? this.collectionsById.get(rid) : null;
            const isFolio = col && !col.hasMap;
            return `
              <div class="atlas-frontier-row">
                <div class="atlas-frontier-ico">${icon(isQuad ? "compass" : isFolio ? "tied-scroll" : "treasure-map")}</div>
                <div class="atlas-frontier-body">
                  <div class="atlas-frontier-name">${escapeHtml(name)}</div>
                  <div class="atlas-frontier-meta">${prog.total} ${t("atlas.piecesLabel")}${isFolio ? ` · ${t("atlas.folioTag")}` : ""}</div>
                </div>
                <button type="button" class="parchment-btn ${sum.unlockKeys > 0 ? "is-primary" : ""}" data-atlas-unlock="${escapeHtml(rid)}" ${sum.unlockKeys > 0 ? "" : "disabled"}>
                  ${icon("key", "is-sm")} ${sum.unlockKeys > 0 ? t("atlas.clearMistBtn") : t("atlas.needKeyBtn")}
                </button>
              </div>`;
          })
          .join("");

    const logHtml = sum.history.slice(0, 18).map((entry) => {
      const txt = this.formatLogEntry(entry, lang);
      const timeStr = entry.ts ? new Date(entry.ts).toLocaleDateString(lang === "es" ? "es-ES" : "en-GB", { day: "2-digit", month: "short" }) : "";
      const ico = entry.type === "levelUp" ? "crown" : entry.type === "bonusKey" ? "key" : "compass";
      return `
        <div class="atlas-log-row">
          <span class="atlas-log-ico">${icon(ico, "is-sm")}</span>
          <span class="atlas-log-text">${txt}</span>
          <span class="atlas-log-date">${escapeHtml(timeStr)}</span>
        </div>`;
    }).join("");

    this.backdropEl.innerHTML = `
      <div class="sheet-modal parchment-surface" role="dialog" aria-modal="true" aria-label="${t("atlas.title")}">
        <div class="sheet-modal-header">
          <h2>${icon("compass")} ${t("atlas.title")}</h2>
          <button type="button" class="close-x" id="atlas-close-btn" aria-label="Close">✕</button>
        </div>
        <div class="sheet-modal-body">
          <div class="rank-banner atlas-banner">
            <div style="flex:1; min-width:220px;">
              <div style="font-family:var(--font-heading); font-size:0.72rem; letter-spacing:0.1em; opacity:0.85; text-transform:uppercase;">
                ${t("atlas.statsLine", { level: sum.level, cleared: sum.clearedCount, total: sum.totalRegions })}
              </div>
              <div class="rank-name">${escapeHtml(sum.title)}</div>
              <div class="rank-progress-bar">
                <div class="rank-progress-fill" style="width:${sum.pct.toFixed(1)}%"></div>
              </div>
              <div style="font-size:0.85rem; margin-top:6px; opacity:0.9;">
                ${sum.isMax ? t("atlas.maxLevel") : t("atlas.xpLine", { xp: sum.xp, needed: sum.xpNeeded })}
              </div>
            </div>
            <div class="atlas-keys-seal ${sum.unlockKeys > 0 ? "has-keys" : ""}">
              <span class="atlas-keys-ico">${icon("key")}</span>
              <span class="atlas-keys-num">${sum.unlockKeys}</span>
              <span class="atlas-keys-lbl">${t("atlas.keysLabel")}</span>
            </div>
          </div>

          <section class="atlas-section">
            <h3>${t("atlas.frontierTitle")}</h3>
            <div class="settings-hint" style="margin-bottom:10px;">
              ${sum.clearedCount < 4 ? t("atlas.phaseMainHint") : t("atlas.phaseKingdomHint")}
            </div>
            <div class="atlas-frontier-list">${frontierHtml}</div>
          </section>

          <section class="atlas-section">
            <h3>${t("atlas.xpGuideTitle")}</h3>
            <div class="atlas-xp-grid">
              <div class="atlas-xp-chip"><span>${t("atlas.xpCollect")}</span><strong>+${XP_REWARDS.collect} XP</strong></div>
              <div class="atlas-xp-chip"><span>${t("atlas.xpRumor")}</span><strong>+${XP_REWARDS.rumor} XP</strong></div>
              <div class="atlas-xp-chip"><span>${t("atlas.xpClue")}</span><strong>+${XP_REWARDS.clue} XP</strong></div>
              <div class="atlas-xp-chip"><span>${t("atlas.xpAchievement")}</span><strong>+${XP_REWARDS.achievement} XP</strong></div>
              <div class="atlas-xp-chip"><span>${t("atlas.xpRegion")}</span><strong>+${XP_REWARDS.regionComplete} XP</strong></div>
            </div>
            <div class="settings-hint" style="margin-top:8px;">${t("atlas.antiDeadlockHint")}</div>
          </section>

          <section class="atlas-section">
            <h3>${t("atlas.logTitle")}</h3>
            <div class="atlas-log-list">${logHtml}</div>
          </section>
        </div>
      </div>
    `;

    this.backdropEl.querySelector("#atlas-close-btn")?.addEventListener("click", () => this.close());
    this.backdropEl.querySelectorAll("[data-atlas-unlock]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rid = btn.dataset.atlasUnlock;
        if (rid && store.state.adventure.unlockKeys > 0) {
          this.close();
          this.onUnlockRegion?.(rid);
        }
      });
    });
  }
}
