/* Projected Interactive Hotspot Pins, Hover Cards & Reactive Compass Rose */

import { store } from "./store.js";
import { t } from "./i18n.js";

export class MapOverlay {
  constructor(overlayEl, hoverCardEl, compassNeedleEl) {
    this.el = overlayEl;
    this.hoverCard = hoverCardEl;
    this.compassNeedle = compassNeedleEl;
    this.items = []; // { data, x, y, el, type: "district"|"piece" }
    this.onSelect = null;
    this.mode = "kingdom";
    this.showLabels = false;
  }

  setShowLabels(show) {
    this.showLabels = Boolean(show);
    this.el.classList.toggle("is-labels-dim", !this.showLabels);
    if (this.showLabels) {
      this.el.querySelectorAll(".map-pin-label").forEach((lbl) => {
        lbl.style.opacity = "1";
      });
    } else {
      this.el.querySelectorAll(".map-pin-label").forEach((lbl) => {
        lbl.style.opacity = "";
      });
    }
  }

  renderPins({ mode, hotspots, lookupMap, onSelect }) {
    this.mode = mode;
    this.onSelect = onSelect;
    this.el.innerHTML = "";
    this.items = [];
    this.hideHover();

    for (const hs of hotspots || []) {
      const entity = lookupMap.get(hs.id);
      if (!entity) continue;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `map-hotspot ${mode === "kingdom" ? "is-district" : "is-piece"}`;
      btn.dataset.id = hs.id;
      btn.setAttribute("aria-label", entity.name || hs.label);

      const hit = document.createElement("div");
      hit.className = "pin-hit-area";
      const dot = document.createElement("span");
      dot.className = "pin-dot";
      hit.appendChild(dot);

      const label = document.createElement("span");
      label.className = "map-pin-label";
      label.textContent = mode === "kingdom" ? entity.shortName : entity.name;
      if (this.showLabels) label.style.opacity = "1";
      hit.appendChild(label);

      btn.appendChild(hit);

      btn.addEventListener("pointerenter", (e) => this.showHover(entity, e));
      btn.addEventListener("pointermove", (e) => this.moveHover(e));
      btn.addEventListener("pointerleave", () => this.hideHover());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (this.onSelect) this.onSelect(entity, hs);
      });

      this.el.appendChild(btn);
      this.items.push({ data: entity, x: hs.x, y: hs.y, el: btn, dot, hit });
    }

    this.refreshStatuses();
  }

  refreshStatuses() {
    for (const item of this.items) {
      const { el, data, hit } = item;
      el.querySelectorAll(".pin-badge").forEach((b) => b.remove());
      el.classList.remove("has-map", "is-folio", "is-collected", "is-complete");

      if (this.mode === "kingdom") {
        const prog = store.getCollectionProgress(data);
        el.classList.add(data.hasMap ? "has-map" : "is-folio");
        if (prog.complete) el.classList.add("is-complete");
        if (prog.collected > 0) {
          const badge = document.createElement("span");
          badge.className = `pin-badge ${prog.complete ? "is-complete" : "is-progress"}`;
          badge.textContent = prog.complete ? "♛" : `${prog.collected}/${prog.total}`;
          hit.appendChild(badge);
        }
      } else {
        const collected = store.isCollected(data.id);
        const clues = store.getClues(data.id).length;
        if (collected) {
          el.classList.add("is-collected");
          const b = document.createElement("span");
          b.className = "pin-badge is-collected";
          b.textContent = "✓";
          hit.appendChild(b);
        }
        if (clues > 0 && !collected) {
          const b = document.createElement("span");
          b.className = "pin-badge is-clue";
          b.textContent = "!";
          hit.appendChild(b);
        }
      }
    }
  }

  syncPositions(mapEngine, mouseTiltX = 0, mouseTiltY = 0) {
    const zoomedIn = mapEngine.getZoomRatio() > 1.35;
    this.el.classList.toggle("is-zoomed-in", zoomedIn);

    for (const item of this.items) {
      const pt = mapEngine.projectNormalizedToScreen(item.x, item.y);
      if (!pt.visible) {
        item.el.style.display = "none";
      } else {
        item.el.style.display = "flex";
        item.el.style.left = `${pt.x.toFixed(1)}px`;
        item.el.style.top = `${pt.y.toFixed(1)}px`;
      }
    }

    // Gentle living compass needle sway toward cursor
    if (this.compassNeedle) {
      const angle = mouseTiltX * 14 + mouseTiltY * 4;
      this.compassNeedle.setAttribute("transform", `translate(50 50) rotate(${angle.toFixed(1)})`);
    }
  }

  showHover(entity, e) {
    if (!this.hoverCard) return;
    if (this.mode === "kingdom") {
      const prog = store.getCollectionProgress(entity);
      const tagClass = entity.hasMap ? "is-mapped" : "is-folio";
      const tagText = entity.hasMap ? t("map.mappedTag") : t("map.folioTag");
      this.hoverCard.innerHTML = `
        <div class="hover-thumb-placeholder">${entity.hasMap ? "🗺" : "📜"}</div>
        <div class="hover-info">
          <div class="hover-title">${entity.name}</div>
          <div class="hover-meta">${prog.collected} / ${prog.total} · ${entity.yearIntroduced || ""}</div>
          <span class="hover-tag ${tagClass}">${prog.complete ? t("map.complete") : tagText}</span>
        </div>
      `;
    } else {
      const collected = store.isCollected(entity.id);
      const clues = store.getClues(entity.id).length;
      const thumb = entity.photo
        ? `<img class="hover-thumb" src="./${entity.photo}" alt="${entity.name}" />`
        : `<div class="hover-thumb-placeholder">🏠</div>`;
      const meta = [entity.yearIntroducedRaw, entity.originalIssuePrice].filter(Boolean).join(" · ");
      const tag = collected
        ? `<span class="hover-tag is-collected">✓ ${t("map.collectedTag")}</span>`
        : clues > 0
          ? `<span class="hover-tag is-mapped">${clues} ${t("map.cluesBadge")}</span>`
          : `<span class="hover-tag is-folio">${t("map.clickExplore")}</span>`;
      this.hoverCard.innerHTML = `
        ${thumb}
        <div class="hover-info">
          <div class="hover-title">${entity.name}</div>
          <div class="hover-meta">${meta}</div>
          ${tag}
        </div>
      `;
    }
    this.hoverCard.classList.remove("hidden");
    this.moveHover(e);
  }

  moveHover(e) {
    if (!this.hoverCard || this.hoverCard.classList.contains("hidden")) return;
    const pad = 16;
    const cw = 252;
    const ch = 92;
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    if (x + cw > window.innerWidth - 10) x = e.clientX - cw - pad;
    if (y + ch > window.innerHeight - 10) y = e.clientY - ch - pad;
    this.hoverCard.style.left = `${Math.max(8, x)}px`;
    this.hoverCard.style.top = `${Math.max(8, y)}px`;
  }

  hideHover() {
    if (this.hoverCard) this.hoverCard.classList.add("hidden");
  }
}
