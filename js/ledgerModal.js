/* Global Collector's Ledger — Search & Filter all 607 Pieces and Fly Directly to Any District */

import { store } from "./store.js";
import { audio } from "./audio.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export class LedgerModal {
  constructor({ modalRoot, db, onJumpToPiece }) {
    this.modalRoot = modalRoot;
    this.db = db;
    this.onJumpToPiece = onJumpToPiece;
    this.backdropEl = null;
    this.filters = { q: "", col: "", state: "", trait: "" };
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

  getFiltered() {
    const q = this.filters.q.trim().toLowerCase();
    const adv = store.isAdventure();
    return this.db.pieces.filter((p) => {
      const unlocked = !adv || store.isPieceUnlocked(p);
      if (this.filters.col && p.collectionId !== this.filters.col) return false;
      if (this.filters.state === "collected" && (!unlocked || !store.isCollected(p.id))) return false;
      if (this.filters.state === "uncollected" && unlocked && store.isCollected(p.id)) return false;
      if (this.filters.state === "clues" && (!unlocked || store.getClues(p.id).length === 0)) return false;
      if (this.filters.state === "rumors" && (!unlocked || store.getRumors(p.id).length === 0)) return false;
      if (this.filters.trait === "ltd" && (!unlocked || !p.isLimitedEdition)) return false;
      if (this.filters.trait === "restyled" && (!unlocked || !p.isRestyled)) return false;
      if (this.filters.trait === "mouse" && (!unlocked || p.mouseOwl !== "Mouse")) return false;
      if (this.filters.trait === "owl" && (!unlocked || p.mouseOwl !== "Owl")) return false;
      if (q) {
        if (!unlocked) {
          // Never leak hidden piece names/years/comments when searching under fog
          if (!p.collectionName.toLowerCase().includes(q)) return false;
        } else {
          const hay = `${p.name} ${p.collectionName} ${p.yearIntroducedRaw} ${p.manufacturer} ${p.comments || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
      }
      return true;
    });
  }

  render() {
    if (!this.backdropEl) return;
    const filtered = this.getFiltered();
    const shown = filtered.slice(0, 120);

    this.backdropEl.innerHTML = `
      <div class="sheet-modal parchment-surface" role="dialog" aria-modal="true" aria-label="${t("ledger.title")}">
        <div class="sheet-modal-header">
          <h2>${icon("book-cover")} ${t("ledger.title")}</h2>
          <button type="button" class="close-x" id="led-close-btn" aria-label="Close">✕</button>
        </div>
        <div class="sheet-modal-body">
          <div class="ledger-filters">
            <input type="text" id="led-q" value="${escapeHtml(this.filters.q)}" placeholder="${t("ledger.search")}" />
            <select id="led-col">
              <option value="">${t("ledger.allCollections")}</option>
              ${this.db.collections
                .map((c) => `<option value="${escapeHtml(c.id)}" ${this.filters.col === c.id ? "selected" : ""}>${escapeHtml(c.shortName)} (${c.pieceCount})</option>`)
                .join("")}
            </select>
            <select id="led-state">
              <option value="">${t("ledger.allStates")}</option>
              <option value="collected" ${this.filters.state === "collected" ? "selected" : ""}>${t("ledger.stateCollected")}</option>
              <option value="uncollected" ${this.filters.state === "uncollected" ? "selected" : ""}>${t("ledger.stateUncollected")}</option>
              <option value="clues" ${this.filters.state === "clues" ? "selected" : ""}>${t("ledger.stateClues")}</option>
              <option value="rumors" ${this.filters.state === "rumors" ? "selected" : ""}>${t("ledger.stateRumors")}</option>
            </select>
            <select id="led-trait">
              <option value="">${t("ledger.allTraits")}</option>
              <option value="ltd" ${this.filters.trait === "ltd" ? "selected" : ""}>${t("ledger.traitLtd")}</option>
              <option value="restyled" ${this.filters.trait === "restyled" ? "selected" : ""}>${t("ledger.traitRestyled")}</option>
              <option value="mouse" ${this.filters.trait === "mouse" ? "selected" : ""}>${t("ledger.traitMouse")}</option>
              <option value="owl" ${this.filters.trait === "owl" ? "selected" : ""}>${t("ledger.traitOwl")}</option>
            </select>
          </div>
          <div class="ledger-summary" id="led-summary">${t("ledger.showing", { shown: shown.length, total: filtered.length })}</div>
          <div class="ledger-list" id="led-list">
            ${this.renderRows(shown)}
          </div>
        </div>
      </div>
    `;

    this.backdropEl.querySelector("#led-close-btn")?.addEventListener("click", () => this.close());
    const qInput = this.backdropEl.querySelector("#led-q");
    const updateList = () => {
      const flt = this.getFiltered();
      const s = flt.slice(0, 120);
      this.backdropEl.querySelector("#led-summary").textContent = t("ledger.showing", { shown: s.length, total: flt.length });
      const listEl = this.backdropEl.querySelector("#led-list");
      listEl.innerHTML = this.renderRows(s);
      this.bindRowClicks(listEl);
    };

    qInput?.addEventListener("input", () => {
      this.filters.q = qInput.value;
      updateList();
    });
    this.backdropEl.querySelector("#led-col")?.addEventListener("change", (e) => {
      this.filters.col = e.target.value;
      updateList();
    });
    this.backdropEl.querySelector("#led-state")?.addEventListener("change", (e) => {
      this.filters.state = e.target.value;
      updateList();
    });
    this.backdropEl.querySelector("#led-trait")?.addEventListener("change", (e) => {
      this.filters.trait = e.target.value;
      updateList();
    });
    this.bindRowClicks(this.backdropEl.querySelector("#led-list"));
    qInput?.focus();
  }

  renderRows(rows) {
    if (rows.length === 0) {
      return `<p style="grid-column:1/-1; text-align:center; font-style:italic; color:var(--ink-muted); padding:24px;">${t("ledger.empty")}</p>`;
    }
    const adv = store.isAdventure();
    return rows
      .map((p) => {
        if (adv && !store.isPieceUnlocked(p)) {
          return `
            <div class="ledger-row is-locked" aria-disabled="true">
              <div class="ledger-thumb is-fog-thumb">${icon("fog")}</div>
              <div style="flex:1; min-width:0;">
                <div class="drawer-item-name">???</div>
                <div class="drawer-item-meta">${escapeHtml(p.collectionName)} · ${t("adv.shrouded")}</div>
              </div>
            </div>`;
        }
        const col = store.isCollected(p.id);
        const clues = store.getClues(p.id).length;
        const isMem = store.isMemoryFromFree(p.id);
        const thumb = p.photo
          ? `<img class="ledger-thumb" src="./${escapeHtml(p.photo)}" alt="${escapeHtml(p.name)}" loading="lazy" />`
          : `<div class="ledger-thumb" style="display:flex;align-items:center;justify-content:center;color:#f6eed9;">${icon("house")}</div>`;
        return `
          <button type="button" class="ledger-row" data-jump-piece="${escapeHtml(p.id)}">
            ${thumb}
            <div style="flex:1; min-width:0;">
              <div class="drawer-item-name">${escapeHtml(p.name)}</div>
              <div class="drawer-item-meta">${escapeHtml(p.collectionName)} · ${escapeHtml(p.yearIntroducedRaw)}</div>
              <div style="font-size:0.72rem; margin-top:2px;">
                ${col ? `<span style="color:var(--seal-base); font-weight:700;">${icon("check-mark", "is-sm")} ${t("map.collectedTag")}</span>` : ""}
                ${clues ? `<span style="color:var(--status-clue); font-weight:700; margin-left:6px;">${icon("compass", "is-sm")} ${clues}</span>` : ""}
                ${isMem ? `<span style="color:var(--gold-shadow); font-weight:700; margin-left:${col || clues ? "6px" : "0"};">${icon("tied-scroll", "is-sm")} ${t("adv.memoryBadge")}</span>` : ""}
              </div>
            </div>
          </button>`;
      })
      .join("");
  }

  bindRowClicks(container) {
    container?.querySelectorAll("[data-jump-piece]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const piece = this.db.pieces.find((p) => p.id === btn.dataset.jumpPiece);
        if (piece && store.isPieceUnlocked(piece)) {
          audio.playClick();
          this.close();
          this.onJumpToPiece?.(piece);
        }
      });
    });
  }
}
