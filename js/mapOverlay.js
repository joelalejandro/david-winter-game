/* Projected Interactive Hotspot Pins, Hover Cards, Adventure Frontiers & Reactive Compass Rose */

import { store } from "./store.js";
import { getLang, t } from "./i18n.js";
import { icon } from "./icons.js";
import { MAIN_COLLECTION_ID, QUADRANT_META, regionIdToQuadrant } from "./adventure.js";

export class MapOverlay {
  constructor(overlayEl, hoverCardEl, compassNeedleEl) {
    this.el = overlayEl;
    this.hoverCard = hoverCardEl;
    this.compassNeedle = compassNeedleEl;
    this.items = []; // { data, x, y, el, hit, isFrontier, regionId }
    this.onSelect = null;
    this.onUnlockFrontier = null;
    this.mode = "kingdom";
    this.collectionId = null;
    this.showLabels = false;
  }

  setShowLabels(show) {
    this.showLabels = Boolean(show);
    this.el.classList.toggle("is-zones-highlighted", this.showLabels);
  }

  renderPins({ mode, hotspots, lookupMap, onSelect, collectionId = null, onUnlockFrontier = null }) {
    this.mode = mode;
    this.collectionId = collectionId;
    this.onSelect = onSelect;
    this.onUnlockFrontier = onUnlockFrontier;
    this.el.innerHTML = "";
    this.items = [];
    this.hideHover();

    const adv = store.isAdventure();
    const eligibleSet = adv ? new Set(store.getEligibleUnlockRegions()) : new Set();

    for (const hs of hotspots || []) {
      const entity = lookupMap.get(hs.id);
      if (!entity) continue;

      if (adv && mode === "kingdom") {
        const unlocked = store.isDistrictUnlocked(hs.id);
        if (!unlocked) {
          if (!eligibleSet.has(hs.id)) continue; // Hidden under fog
          // Eligible frontier district
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "map-hotspot is-district is-frontier";
          btn.dataset.id = hs.id;
          btn.dataset.regionId = hs.id;
          btn.setAttribute("aria-label", `${entity.name} — ${t("adv.frontierLabel")}`);

          const hit = document.createElement("div");
          hit.className = "pin-hit-area";
          btn.appendChild(hit);

          btn.addEventListener("pointerenter", (e) => this.showFrontierHover(hs.id, entity, e));
          btn.addEventListener("pointermove", (e) => this.moveHover(e));
          btn.addEventListener("pointerleave", () => this.hideHover());
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (this.onUnlockFrontier) this.onUnlockFrontier(hs.id, hs);
          });

          this.el.appendChild(btn);
          this.items.push({ data: entity, x: hs.x, y: hs.y, el: btn, hit, isFrontier: true, regionId: hs.id });
          continue;
        }
      }

      if (adv && mode === "district" && !store.isPieceUnlocked(entity)) {
        continue; // Piece sits under fogged quadrant
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `map-hotspot ${mode === "kingdom" ? "is-district" : "is-piece"}`;
      btn.dataset.id = hs.id;
      btn.setAttribute("aria-label", entity.name || hs.label);

      const hit = document.createElement("div");
      hit.className = "pin-hit-area";
      btn.appendChild(hit);

      btn.addEventListener("pointerenter", (e) => this.showHover(entity, e));
      btn.addEventListener("pointermove", (e) => this.moveHover(e));
      btn.addEventListener("pointerleave", () => this.hideHover());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (this.onSelect) this.onSelect(entity, hs);
      });

      this.el.appendChild(btn);
      this.items.push({ data: entity, x: hs.x, y: hs.y, el: btn, hit, isFrontier: false, regionId: null });
    }

    // In Adventure mode inside The Main Collection, render clickable frontier plaques on eligible locked quadrants
    if (adv && mode === "district" && collectionId === MAIN_COLLECTION_ID) {
      const lang = getLang();
      for (const rid of eligibleSet) {
        const q = regionIdToQuadrant(rid);
        if (!q) continue;
        const meta = QUADRANT_META[q];
        const qName = meta[lang] || meta.en;
        const prog = store.getRegionProgress(rid);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "map-hotspot is-quadrant-frontier is-frontier";
        btn.dataset.regionId = rid;
        btn.setAttribute("aria-label", `${qName} — ${t("adv.frontierLabel")}`);

        const hit = document.createElement("div");
        hit.className = "quadrant-frontier-plaque";
        hit.innerHTML = `
          <span class="qf-key">${icon("key", "is-sm")}</span>
          <span class="qf-text">
            <strong>${qName}</strong>
            <small>${prog.total} ${t("atlas.piecesLabel")}</small>
          </span>`;
        btn.appendChild(hit);

        btn.addEventListener("pointerenter", (e) => this.showFrontierHover(rid, null, e));
        btn.addEventListener("pointermove", (e) => this.moveHover(e));
        btn.addEventListener("pointerleave", () => this.hideHover());
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (this.onUnlockFrontier) this.onUnlockFrontier(rid, meta.center);
        });

        this.el.appendChild(btn);
        this.items.push({
          data: { id: rid, name: qName },
          x: meta.center.x,
          y: meta.center.y,
          el: btn,
          hit,
          isFrontier: true,
          regionId: rid,
        });
      }
    }

    this.refreshStatuses();
  }

  refreshStatuses() {
    const keys = store.isAdventure() ? store.state.adventure.unlockKeys : 0;
    for (const item of this.items) {
      const { el, data, hit, isFrontier } = item;

      if (isFrontier) {
        el.classList.toggle("has-keys", keys > 0);
        if (el.classList.contains("is-district")) {
          el.querySelectorAll(".pin-badge").forEach((b) => b.remove());
          const b = document.createElement("span");
          b.className = `pin-badge is-frontier-key ${keys > 0 ? "has-keys" : ""}`;
          b.innerHTML = icon("key", "is-sm");
          hit.appendChild(b);
        }
        continue;
      }

      el.querySelectorAll(".pin-badge").forEach((b) => b.remove());
      el.classList.remove("has-map", "is-folio", "is-collected", "is-complete");

      if (this.mode === "kingdom") {
        const prog = store.getCollectionProgress(data);
        el.classList.add(data.hasMap ? "has-map" : "is-folio");
        if (prog.complete) el.classList.add("is-complete");
        if (prog.collected > 0) {
          const badge = document.createElement("span");
          badge.className = `pin-badge ${prog.complete ? "is-complete" : "is-progress"}`;
          badge.innerHTML = prog.complete ? icon("crown", "is-sm") : `${prog.collected}/${prog.total}`;
          hit.appendChild(badge);
        }
      } else {
        const collected = store.isCollected(data.id);
        const clues = store.getClues(data.id).length;
        if (collected) {
          el.classList.add("is-collected");
          const b = document.createElement("span");
          b.className = "pin-badge is-collected";
          b.innerHTML = icon("check-mark", "is-sm");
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
    const zoomRatio = mapEngine.getZoomRatio();
    const zoomedIn = zoomRatio > 1.35;
    this.el.classList.toggle("is-zoomed-in", zoomedIn);
    const scale = Math.max(0.88, Math.min(1.65, zoomRatio));
    this.el.style.setProperty("--pin-scale", scale.toFixed(3));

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

  showFrontierHover(regionId, entity, e) {
    if (!this.hoverCard) return;
    const lang = getLang();
    const keys = store.state.adventure.unlockKeys;
    const q = regionIdToQuadrant(regionId);
    const title = q ? (QUADRANT_META[q][lang] || QUADRANT_META[q].en) : (entity?.name || regionId);
    const prog = store.getRegionProgress(regionId);
    const hint = keys > 0 ? t("adv.hoverUnlockReady") : t("adv.hoverUnlockNeedKey");
    this.hoverCard.innerHTML = `
      <div class="hover-thumb-placeholder" style="background:#4a3517; color:#f6e09e;">${icon("key", "is-lg")}</div>
      <div class="hover-info">
        <div class="hover-title">${title}</div>
        <div class="hover-meta">${prog.total} ${t("atlas.piecesLabel")}${entity && !entity.hasMap ? ` · ${t("atlas.folioTag")}` : ""}</div>
        <div class="hover-meta" style="color:${keys > 0 ? "var(--gold-shadow)" : "var(--ink-muted)"}; font-weight:700;">${hint}</div>
      </div>
    `;
    this.hoverCard.classList.remove("hidden");
    this.moveHover(e);
  }

  showHover(entity, e) {
    if (!this.hoverCard) return;
    if (this.mode === "kingdom") {
      const prog = store.getCollectionProgress(entity);
      const completeHtml = prog.complete
        ? `<div class="hover-meta" style="color:var(--gold-shadow); font-weight:700;">${icon("crown", "is-sm")} ${t("map.complete")}</div>`
        : "";
      this.hoverCard.innerHTML = `
        <div class="hover-thumb-placeholder">${icon(entity.hasMap ? "treasure-map" : "tied-scroll", "is-lg")}</div>
        <div class="hover-info">
          <div class="hover-title">${entity.name}</div>
          <div class="hover-meta">${prog.collected} / ${prog.total}${entity.yearIntroduced ? ` · ${entity.yearIntroduced}` : ""}</div>
          ${completeHtml}
        </div>
      `;
    } else {
      const collected = store.isCollected(entity.id);
      const clues = store.getClues(entity.id).length;
      const isMem = store.isMemoryFromFree(entity.id);
      const thumb = entity.photo
        ? `<img class="hover-thumb" src="./${entity.photo}" alt="${entity.name}" />`
        : `<div class="hover-thumb-placeholder">${icon("house", "is-lg")}</div>`;
      const meta = [entity.yearIntroducedRaw, entity.originalIssuePrice].filter(Boolean).join(" · ");
      const statusHtml = collected
        ? `<div class="hover-meta" style="color:var(--seal-base); font-weight:700;">${icon("check-mark", "is-sm")} ${t("map.collectedTag")}</div>`
        : clues > 0
          ? `<div class="hover-meta" style="color:var(--status-clue); font-weight:700;">${icon("compass", "is-sm")} ${clues} ${t("map.cluesBadge")}</div>`
          : isMem
            ? `<div class="hover-meta" style="color:var(--gold-shadow); font-weight:700;">${icon("tied-scroll", "is-sm")} ${t("adv.memoryBadge")}</div>`
            : "";
      this.hoverCard.innerHTML = `
        ${thumb}
        <div class="hover-info">
          <div class="hover-title">${entity.name}</div>
          <div class="hover-meta">${meta}</div>
          ${statusHtml}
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
    this.hoverCard.style.top = `${Math.max(72, y)}px`;
  }

  hideHover() {
    if (this.hoverCard) this.hoverCard.classList.add("hidden");
  }
}
