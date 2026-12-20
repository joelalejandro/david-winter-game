/* Unmapped District "Cartographer's Folio" — Makes all 32 unmapped collections playable from day 1 */

import { store } from "./store.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export class FolioView {
  constructor(el, { onBack, onSelectPiece }) {
    this.el = el;
    this.onBack = onBack;
    this.onSelectPiece = onSelectPiece;
    this.collection = null;
    this.pieces = [];
    this.filterText = "";
  }

  render(collection, pieces) {
    this.collection = collection;
    this.pieces = pieces;
    const prog = store.getCollectionProgress(collection);
    const q = this.filterText.trim().toLowerCase();
    const filtered = q
      ? pieces.filter((p) => `${p.name} ${p.yearIntroducedRaw} ${p.manufacturer}`.toLowerCase().includes(q))
      : pieces;

    this.el.innerHTML = `
      <div class="folio-screen-inner">
        <div class="folio-container">
          <div class="folio-header">
            <div>
              <div class="piece-sheet-collection">${t("folio.eyebrow")} · ${escapeHtml(collection.releaseSpan)}</div>
              <h1 class="folio-title">${escapeHtml(collection.name)}</h1>
              <div class="hud-map-sub" style="margin-top:4px;">
                ${t("map.collectedCount", { collected: prog.collected, total: prog.total })}
                ${collection.manufacturers ? ` · ${escapeHtml(collection.manufacturers)}` : ""}
              </div>
            </div>
            <button type="button" class="hud-btn" id="folio-back-btn">${icon("return-arrow")} ${t("folio.back")}</button>
          </div>

          <div class="folio-banner-note">
            <span>${icon("tied-scroll", "is-lg")}</span>
            <span>${t("folio.note", { name: escapeHtml(collection.name) })}</span>
          </div>

          <div style="margin-top:16px; max-width:340px;">
            <input type="text" id="folio-search" value="${escapeHtml(this.filterText)}" placeholder="${t("map.filterPlaceholder")}"
              style="width:100%; padding:8px 12px; border-radius:6px; border:1.5px solid var(--parchment-shadow); background:rgba(255,252,244,0.92); font-family:var(--font-body); font-size:0.96rem;" />
          </div>

          <div class="folio-grid">
            ${filtered
              .map((p) => {
                const collected = store.isCollected(p.id);
                const clues = store.getClues(p.id).length;
                return `
                  <button type="button" class="folio-card" data-folio-piece="${escapeHtml(p.id)}">
                    <div class="folio-card-img-wrap">
                      ${
                        p.photo
                          ? `<img src="./${escapeHtml(p.photo)}" alt="${escapeHtml(p.name)}" loading="lazy" />`
                          : `<span>${icon("house", "is-xl")}</span>`
                      }
                      ${collected ? `<span class="wax-seal folio-card-seal">DW</span>` : ""}
                    </div>
                    <div class="folio-card-name">${escapeHtml(p.name)}</div>
                    <div class="folio-card-meta">
                      ${escapeHtml(p.yearIntroducedRaw)}${p.originalIssuePrice ? ` · ${escapeHtml(p.originalIssuePrice)}` : ""}
                      ${clues ? ` · ${icon("compass", "is-sm")} ${clues}` : ""}
                    </div>
                  </button>`;
              })
              .join("")}
          </div>
        </div>
      </div>
    `;

    this.el.querySelector("#folio-back-btn")?.addEventListener("click", () => this.onBack?.());
    const search = this.el.querySelector("#folio-search");
    if (search) {
      search.addEventListener("input", () => {
        this.filterText = search.value;
        const pos = search.selectionStart;
        this.render(this.collection, this.pieces);
        const s2 = this.el.querySelector("#folio-search");
        s2?.focus();
        s2?.setSelectionRange(pos, pos);
      });
    }
    this.el.querySelectorAll("[data-folio-piece]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const piece = this.pieces.find((p) => p.id === btn.dataset.folioPiece);
        if (piece) this.onSelectPiece?.(piece);
      });
    });
  }

  refresh() {
    if (this.collection) this.render(this.collection, this.pieces);
  }
}
