/* Parchment Piece Detail Sheet — Storyboard Panel 4 */

import { store } from "./store.js";
import { audio } from "./audio.js";
import { t } from "./i18n.js";

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export class PieceSheet {
  constructor({ modalRoot, onResearch, onOpenRumors, onNotify, onAchievements }) {
    this.modalRoot = modalRoot;
    this.onResearch = onResearch;
    this.onOpenRumors = onOpenRumors;
    this.onNotify = onNotify;
    this.onAchievements = onAchievements;
    this.activePiece = null;
    this.backdropEl = null;
    this.subPanel = null; // null | "collect" | "clues"
    this.activeGalleryIdx = 0;
  }

  open(piece, initialSubPanel = null) {
    this.activePiece = piece;
    this.subPanel = initialSubPanel;
    this.activeGalleryIdx = 0;
    audio.playParchment();
    this.render();
  }

  close() {
    if (this.backdropEl) {
      this.backdropEl.remove();
      this.backdropEl = null;
    }
    this.activePiece = null;
    this.subPanel = null;
  }

  refreshIfOpen(pieceId) {
    if (this.activePiece && this.activePiece.id === pieceId && this.backdropEl) {
      this.render();
    }
  }

  getGalleryItems(piece) {
    const items = [];
    if (piece.photo) items.push({ label: "Main Photo", photo: piece.photo });
    for (const g of piece.gallery || []) {
      items.push({ label: g.label, photo: g.photo });
    }
    return items;
  }

  render() {
    const p = this.activePiece;
    if (!p) return;

    const isCollected = store.isCollected(p.id);
    const rec = store.getCollectionRecord(p.id);
    const clues = store.getClues(p.id);
    const rumors = store.getRumors(p.id);
    const gallery = this.getGalleryItems(p);
    const curImg = gallery[this.activeGalleryIdx] || gallery[0] || null;

    const fields = [
      [t("piece.yearIntroduced"), p.yearIntroducedRaw],
      [t("piece.restyled"), p.restyled],
      [t("piece.retired"), p.retired],
      [t("piece.limitedEdition"), p.limitedEdition],
      [t("piece.manufacturer"), p.manufacturer],
      [t("piece.mouldVariations"), p.mouldVariations],
      [t("piece.originalPrice"), p.originalIssuePrice],
      [t("piece.height"), p.height],
      [t("piece.width"), p.width],
      [t("piece.depth"), p.depth],
      [t("piece.weight"), p.weight],
      [t("piece.mouseOwl"), p.mouseOwl],
      [t("piece.mouseOwlLocation"), p.mouseOwlLocation],
      [t("piece.type"), p.type !== "Cottage" ? p.type : ""],
    ].filter(([, v]) => v && String(v).trim() !== "");

    if (!this.backdropEl) {
      this.backdropEl = document.createElement("div");
      this.backdropEl.className = "modal-backdrop";
      this.backdropEl.addEventListener("click", (e) => {
        if (e.target === this.backdropEl) this.close();
      });
      this.modalRoot.appendChild(this.backdropEl);
    }

    const tags = [
      isCollected ? `<span class="piece-tag is-collected">✓ ${t("map.collectedTag")}</span>` : "",
      p.isLimitedEdition ? `<span class="piece-tag is-ltd">${t("piece.limitedEdition")}</span>` : "",
      p.isRestyled ? `<span class="piece-tag is-restyled">${t("piece.restyled")}</span>` : "",
      p.isRetired ? `<span class="piece-tag is-retired">${t("piece.retired")}</span>` : "",
    ].join("");

    const galleryHtml = gallery.length > 1
      ? `<div class="piece-gallery-strip">
          ${gallery
            .map(
              (g, idx) => `
            <button type="button" class="gallery-thumb-btn ${idx === this.activeGalleryIdx ? "is-active" : ""}" data-gal-idx="${idx}" title="${escapeHtml(g.label)}">
              <img src="./${escapeHtml(g.photo)}" alt="${escapeHtml(g.label)}" />
            </button>`
            )
            .join("")}
        </div>
        <div class="gallery-caption">${escapeHtml(curImg?.label || "")}</div>`
      : "";

    const collectPanelHtml = this.subPanel === "collect" ? this.renderCollectPanel(p, rec, isCollected) : "";
    const cluesPanelHtml = this.subPanel === "clues" ? this.renderCluesPanel(p, clues) : "";

    this.backdropEl.innerHTML = `
      <article class="piece-sheet parchment-surface" role="dialog" aria-modal="true" aria-label="${escapeHtml(p.name)}">
        <button type="button" class="close-x piece-sheet-close" id="ps-close-btn" aria-label="Close">✕</button>

        <header class="piece-sheet-header">
          <div class="piece-sheet-collection">${escapeHtml(p.collectionName)}</div>
          <div class="piece-sheet-title-row">
            <h2 class="piece-sheet-title">${escapeHtml(p.name)}</h2>
            ${tags}
          </div>
        </header>

        <div class="piece-sheet-grid">
          <div class="piece-photo-col">
            <div class="piece-photo-frame">
              ${
                curImg
                  ? `<img src="./${escapeHtml(curImg.photo)}" alt="${escapeHtml(p.name)}" />`
                  : `<div class="piece-photo-empty"><span>🏠</span>${t("piece.noPhoto")}</div>`
              }
              ${isCollected ? `<div class="wax-seal piece-seal-stamp">DW</div>` : ""}
            </div>
            ${galleryHtml}
          </div>

          <div class="piece-details-col">
            <table class="piece-fields-table">
              <tbody>
                ${fields
                  .map(
                    ([label, val]) => `
                  <tr>
                    <th>${escapeHtml(label)}</th>
                    <td>${escapeHtml(val)}</td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table>

            ${
              p.description
                ? `<div class="piece-prose-block"><div class="piece-prose-label">Description</div>${escapeHtml(p.description)}</div>`
                : ""
            }
            ${
              p.comments
                ? `<div class="piece-prose-block"><div class="piece-prose-label">${t("piece.comments")}</div>${escapeHtml(p.comments)}</div>`
                : ""
            }
            ${
              p.restylingDetails
                ? `<div class="piece-prose-block"><div class="piece-prose-label">${t("piece.restylingDetails")}</div>${escapeHtml(p.restylingDetails)}</div>`
                : ""
            }
            ${
              p.dataNotes
                ? `<div class="piece-prose-block"><div class="piece-prose-label">${t("piece.dataNotes")}</div>${escapeHtml(p.dataNotes)}</div>`
                : ""
            }
            ${
              p.sourceUrl
                ? `<a class="piece-source-link" href="${escapeHtml(p.sourceUrl)}" target="_blank" rel="noopener noreferrer">📜 ${t("piece.sourceLink")} ↗</a>`
                : ""
            }
          </div>

          <div class="piece-actions-col">
            <button type="button" class="action-plaque-btn" id="ps-btn-research">
              <span>${t("piece.btnResearch")}</span>
              <span class="action-plaque-sub">${t("piece.btnResearchSub")}</span>
            </button>
            <button type="button" class="action-plaque-btn is-collect ${isCollected ? "is-collected-state" : ""}" id="ps-btn-collect">
              <span>${isCollected ? "✓ " + t("piece.btnCollected") : t("piece.btnCollect")}</span>
              <span class="action-plaque-sub">${isCollected ? t("piece.btnCollectedSub") : t("piece.btnCollectSub")}</span>
            </button>
            <button type="button" class="action-plaque-btn" id="ps-btn-clues">
              <span>${t("piece.btnClues")}</span>
              <span class="action-plaque-sub">${t("piece.btnCluesSub", { count: clues.length })}</span>
            </button>
            <button type="button" class="action-plaque-btn" id="ps-btn-rumors">
              <span>${t("piece.btnRumors")}</span>
              <span class="action-plaque-sub">${t("piece.btnRumorsSub", { count: rumors.length })}</span>
            </button>
          </div>
        </div>

        ${collectPanelHtml}
        ${cluesPanelHtml}
      </article>
    `;

    this.bindHandlers(p, isCollected);
  }

  renderCollectPanel(p, rec, isCollected) {
    const today = new Date().toISOString().slice(0, 10);
    const val = rec || {
      date: today,
      pricePaid: "",
      condition: "excellent",
      mouldVariant: "",
      hasBox: false,
      hasCoa: false,
      notes: "",
    };
    return `
      <section class="collector-details-box" id="ps-collect-panel">
        <div class="piece-prose-label">${t("collect.title")}</div>
        <div class="collector-details-grid">
          <div class="form-field">
            <label for="rec-date">${t("collect.date")}</label>
            <input id="rec-date" type="date" value="${escapeHtml(val.date)}" />
          </div>
          <div class="form-field">
            <label for="rec-price">${t("collect.pricePaid")}</label>
            <input id="rec-price" type="text" placeholder="e.g. £45" value="${escapeHtml(val.pricePaid)}" />
          </div>
          <div class="form-field">
            <label for="rec-cond">${t("collect.condition")}</label>
            <select id="rec-cond">
              <option value="mint" ${val.condition === "mint" ? "selected" : ""}>${t("collect.condMint")}</option>
              <option value="excellent" ${val.condition === "excellent" ? "selected" : ""}>${t("collect.condExcellent")}</option>
              <option value="good" ${val.condition === "good" ? "selected" : ""}>${t("collect.condGood")}</option>
              <option value="fair" ${val.condition === "fair" ? "selected" : ""}>${t("collect.condFair")}</option>
            </select>
          </div>
          ${
            p.isRestyled
              ? `<div class="form-field">
                  <label for="rec-mould">${t("collect.mould")}</label>
                  <input id="rec-mould" type="text" placeholder="Mould 1, 2…" value="${escapeHtml(val.mouldVariant)}" />
                </div>`
              : ""
          }
        </div>
        <div class="form-check-row">
          <label class="form-check"><input id="rec-box" type="checkbox" ${val.hasBox ? "checked" : ""} /> ${t("collect.hasBox")}</label>
          <label class="form-check"><input id="rec-coa" type="checkbox" ${val.hasCoa ? "checked" : ""} /> ${t("collect.hasCoa")}</label>
        </div>
        <div class="form-field" style="margin-top: 10px;">
          <label for="rec-notes">${t("collect.notes")}</label>
          <textarea id="rec-notes" rows="2" placeholder="…">${escapeHtml(val.notes)}</textarea>
        </div>
        <div class="inline-btn-row">
          <button type="button" class="parchment-btn is-primary" id="rec-save-btn">${t("collect.save")}</button>
          ${isCollected ? `<button type="button" class="parchment-btn is-danger" id="rec-remove-btn">${t("collect.uncollect")}</button>` : ""}
        </div>
      </section>
    `;
  }

  renderCluesPanel(p, clues) {
    const listHtml = clues.length
      ? clues
          .map(
            (c) => `
          <div class="clue-card">
            <div>
              <div class="clue-card-title">${escapeHtml(c.marketplace)} ${c.price ? `· ${escapeHtml(c.price)}` : ""}</div>
              <div class="clue-card-meta">
                ${escapeHtml(c.verifiedAt || "")} ${c.note ? `· ${escapeHtml(c.note)}` : ""}
              </div>
              ${
                c.url
                  ? `<div style="margin-top:4px;"><a href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">${t("clues.open")} ↗</a></div>`
                  : ""
              }
            </div>
            <button type="button" class="parchment-btn" data-del-clue="${escapeHtml(c.id)}">${t("clues.delete")}</button>
          </div>`
          )
          .join("")
      : `<p style="font-style:italic; color:var(--ink-muted); margin:8px 0;">${t("clues.empty")}</p>`;

    return `
      <section class="clues-section" id="ps-clues-panel">
        <div class="piece-prose-label">${t("clues.title")}</div>
        ${listHtml}
        <div style="margin-top:14px; padding-top:10px; border-top:1px dashed rgba(140,109,62,0.35);">
          <div class="piece-prose-label">${t("clues.addManual")}</div>
          <div class="collector-details-grid">
            <div class="form-field"><input id="clue-market" type="text" placeholder="${t("clues.marketPlaceholder")}" /></div>
            <div class="form-field"><input id="clue-url" type="url" placeholder="${t("clues.urlPlaceholder")}" /></div>
            <div class="form-field"><input id="clue-price" type="text" placeholder="${t("clues.pricePlaceholder")}" /></div>
            <div class="form-field"><input id="clue-note" type="text" placeholder="${t("clues.notePlaceholder")}" /></div>
          </div>
          <div class="inline-btn-row">
            <button type="button" class="parchment-btn is-positive" id="clue-save-btn">${t("clues.save")}</button>
          </div>
        </div>
      </section>
    `;
  }

  bindHandlers(p, isCollected) {
    this.backdropEl.querySelector("#ps-close-btn")?.addEventListener("click", () => this.close());

    this.backdropEl.querySelectorAll("[data-gal-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.activeGalleryIdx = Number(btn.dataset.galIdx);
        this.render();
      });
    });

    this.backdropEl.querySelector("#ps-btn-research")?.addEventListener("click", () => {
      if (this.onResearch) this.onResearch(p);
    });

    this.backdropEl.querySelector("#ps-btn-collect")?.addEventListener("click", () => {
      if (!isCollected) {
        // Seal immediately with wax stamp SFX & open optional details box
        const newly = store.collectPiece(p.id);
        audio.playStamp();
        if (this.onNotify) this.onNotify(t("collect.savedToast", { name: p.name }));
        if (this.onAchievements && newly.length) this.onAchievements(newly);
        this.subPanel = "collect";
        this.render();
      } else {
        this.subPanel = this.subPanel === "collect" ? null : "collect";
        audio.playClick();
        this.render();
      }
    });

    this.backdropEl.querySelector("#ps-btn-clues")?.addEventListener("click", () => {
      this.subPanel = this.subPanel === "clues" ? null : "clues";
      audio.playClick();
      this.render();
    });

    this.backdropEl.querySelector("#ps-btn-rumors")?.addEventListener("click", () => {
      if (this.onOpenRumors) this.onOpenRumors(p);
    });

    // Save collector record
    this.backdropEl.querySelector("#rec-save-btn")?.addEventListener("click", () => {
      const record = {
        date: this.backdropEl.querySelector("#rec-date")?.value || "",
        pricePaid: this.backdropEl.querySelector("#rec-price")?.value || "",
        condition: this.backdropEl.querySelector("#rec-cond")?.value || "excellent",
        mouldVariant: this.backdropEl.querySelector("#rec-mould")?.value || "",
        hasBox: Boolean(this.backdropEl.querySelector("#rec-box")?.checked),
        hasCoa: Boolean(this.backdropEl.querySelector("#rec-coa")?.checked),
        notes: this.backdropEl.querySelector("#rec-notes")?.value || "",
      };
      const newly = store.collectPiece(p.id, record);
      audio.playStamp();
      if (this.onNotify) this.onNotify(t("collect.savedToast", { name: p.name }));
      if (this.onAchievements && newly.length) this.onAchievements(newly);
      this.render();
    });

    this.backdropEl.querySelector("#rec-remove-btn")?.addEventListener("click", () => {
      store.uncollectPiece(p.id);
      audio.playClick();
      if (this.onNotify) this.onNotify(t("collect.removedToast", { name: p.name }));
      this.subPanel = null;
      this.render();
    });

    // Manual clue add/remove
    this.backdropEl.querySelector("#clue-save-btn")?.addEventListener("click", () => {
      const marketplace = this.backdropEl.querySelector("#clue-market")?.value.trim() || "Marketplace";
      const url = this.backdropEl.querySelector("#clue-url")?.value.trim();
      const price = this.backdropEl.querySelector("#clue-price")?.value.trim();
      const note = this.backdropEl.querySelector("#clue-note")?.value.trim();
      if (!url && !note) return;
      const newly = store.addClue(p.id, { marketplace, url, price, note });
      audio.playStamp();
      if (this.onAchievements && newly.length) this.onAchievements(newly);
      this.render();
    });

    this.backdropEl.querySelectorAll("[data-del-clue]").forEach((btn) => {
      btn.addEventListener("click", () => {
        store.removeClue(p.id, btn.dataset.delClue);
        audio.playClick();
        this.render();
      });
    });
  }
}
