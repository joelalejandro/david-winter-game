/* David Winter's Cottage Quest — Application Bootstrap & View Orchestrator */

import { store } from "./store.js";
import { weather } from "./weather.js";
import { audio } from "./audio.js";
import { applyStaticI18n, getLang, setLang, t } from "./i18n.js";
import { hydrateIcons, icon } from "./icons.js";
import { TitleScene } from "./titleScene.js";
import { MapEngine } from "./mapEngine.js";
import { MapOverlay } from "./mapOverlay.js";
import { FolioView } from "./folioView.js";
import { PieceSheet } from "./pieceSheet.js";
import { RumorsEngine } from "./rumorsEngine.js";
import { LedgerModal } from "./ledgerModal.js";
import { AchievementsModal } from "./achievementsModal.js";
import { SettingsModal } from "./settingsModal.js";
import { ModeModal } from "./modeModal.js";
import { AtlasModal } from "./atlasModal.js";
import {
  MAIN_COLLECTION_ID,
  QUADRANT_META,
  formatRegionName,
  getQuadrantLabel,
  isQuadrantRegionId,
  regionIdToQuadrant,
} from "./adventure.js";

class CottageQuestApp {
  constructor() {
    this.db = null;
    this.hotspots = null;
    this.collectionsById = new Map();
    this.piecesById = new Map();

    this.currentView = "title"; // "title" | "kingdom" | "district" | "folio"
    this.activeCollection = null;
    this.unlockConfirmEl = null;
    this.isRevealingFog = false;

    this.appEl = document.getElementById("app");
    this.titleScreen = document.getElementById("title-screen");
    this.mapScreen = document.getElementById("map-screen");
    this.folioScreen = document.getElementById("folio-screen");
    this.veilEl = document.getElementById("map-transition-veil");
    this.modalRoot = document.getElementById("modal-root");
    this.toastRoot = document.getElementById("toast-container");
    this.loadingEl = document.getElementById("loading-overlay");

    this.titleScene = new TitleScene();
    this.mapEngine = null;
    this.mapOverlay = new MapOverlay(
      document.getElementById("map-overlay"),
      document.getElementById("map-hover-card"),
      document.getElementById("compass-needle")
    );
    this.folioView = new FolioView(this.folioScreen, {
      onBack: () => this.openKingdom(),
      onSelectPiece: (piece) => this.pieceSheet.open(piece),
    });

    this.rumorsEngine = new RumorsEngine({
      modalRoot: this.modalRoot,
      onNotify: (msg) => this.showToast(msg),
      onAchievements: (list) => this.celebrateAchievements(list),
      onDataChanged: (pieceId) => {
        this.pieceSheet.refreshIfOpen(pieceId);
        this.refreshHudAndPins();
      },
    });

    this.pieceSheet = new PieceSheet({
      modalRoot: this.modalRoot,
      onResearch: (piece) => this.rumorsEngine.runResearch(piece),
      onOpenRumors: (piece) => this.rumorsEngine.open(piece),
      onNotify: (msg) => this.showToast(msg),
      onAchievements: (list) => this.celebrateAchievements(list),
    });

    this.ledgerModal = null;
    this.achievementsModal = null;
    this.modeModal = null;
    this.atlasModal = null;
    this.settingsModal = new SettingsModal({
      modalRoot: this.modalRoot,
      onLanguageChange: (lang) => this.changeLanguage(lang),
      onEnvironmentChange: () => this.syncEnvironment(),
      onRefreshWeather: async () => {
        await weather.fetchLive();
        this.syncEnvironment();
      },
      onBackupImported: () => {
        this.syncAfterModeOrReset();
      },
      onModeChange: (mode) => this.handleModeChange(mode),
      onAdventureReset: () => {
        this.showToast(t("settings.resetAdvDone"));
        this.syncAfterModeOrReset();
      },
      onNotify: (msg) => this.showToast(msg),
    });
  }

  async init() {
    try {
      setLang(store.state.settings.lang);
      audio.onMusicStateChange = () => this.syncMuteButtons();
      audio.setMuted(store.state.settings.muted);
      audio.setMusicMuted(store.state.settings.musicMuted);
      applyStaticI18n();
      hydrateIcons();

      const [dbRes, hsRes] = await Promise.all([
        fetch("./data/dwkb.json"),
        fetch("./data/hotspots.json"),
      ]);
      this.db = await dbRes.json();
      this.hotspots = await hsRes.json();

      store.attachDb(this.db);
      store.attachHotspots(this.hotspots, this.db);
      for (const c of this.db.collections) this.collectionsById.set(c.id, c);
      for (const p of this.db.pieces) this.piecesById.set(p.id, p);

      this.ledgerModal = new LedgerModal({
        modalRoot: this.modalRoot,
        db: this.db,
        onJumpToPiece: (piece) => this.jumpToPiece(piece),
      });
      this.achievementsModal = new AchievementsModal({
        modalRoot: this.modalRoot,
        db: this.db,
      });
      this.modeModal = new ModeModal({
        modalRoot: this.modalRoot,
        onChoose: (mode) => this.chooseInitialMode(mode),
      });
      this.atlasModal = new AtlasModal({
        modalRoot: this.modalRoot,
        db: this.db,
        collectionsById: this.collectionsById,
        onUnlockRegion: (regionId) => this.performRegionUnlock(regionId),
      });

      this.bindUI();
      store.subscribe((eventType, payload) => {
        if (eventType === "xp" && payload?.xpGained) {
          this.showToast(t("adv.xpToast", { xp: payload.xpGained }), false, "compass");
          if (payload.levelsGained > 0) {
            audio.playLevelUp();
            this.showToast(
              t("adv.levelUpToast", { level: payload.newLevel, keys: payload.keysGained }),
              true,
              "key"
            );
          }
        } else if (eventType === "bonusKey") {
          audio.playLevelUp();
          this.showToast(t("adv.bonusKeyToast"), true, "key");
        }
        this.refreshHudAndPins();
        if (this.currentView === "folio") this.folioView.refresh();
      });

      // Set up Title Screen with initial weather immediately, then refresh live weather
      this.syncEnvironment();
      this.updateLocalizedText();
      this.titleScene.start();
      audio.startMusicIfAllowed();

      // Hide loading overlay swiftly so player sees the living sky & village right away
      this.loadingEl.classList.add("is-hidden");

      // Fetch real weather for Canet d'en Berenguer asynchronously
      weather.fetchLive().then(() => {
        this.syncEnvironment();
      });
      // Update clock/environment every 60s
      setInterval(() => this.syncEnvironment(), 60_000);
    } catch (err) {
      console.error("Failed to initialize game:", err);
      const sub = document.getElementById("loading-status");
      if (sub) sub.textContent = `Error loading atlas: ${err.message}`;
    }
  }

  ensureMapEngine() {
    if (this.mapEngine) return this.mapEngine;
    const container = document.getElementById("map-webgl-container");
    this.mapEngine = new MapEngine(container);
    this.mapEngine.onFrameCallback = (tx, ty) => {
      this.mapOverlay.syncPositions(this.mapEngine, tx, ty);
    };
    this.mapEngine.setEnvironment(weather.getActiveEnvironment(store.state.settings));
    this.mapOverlay.setShowLabels(store.state.settings.showLabels);
    return this.mapEngine;
  }

  bindUI() {
    // Global Escape closes top-most modal/cloud
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (this.unlockConfirmEl) this.closeUnlockConfirm();
        else if (this.rumorsEngine.cloudEl) this.rumorsEngine.closeCloud();
        else if (this.rumorsEngine.backdropEl) this.rumorsEngine.close();
        else if (this.pieceSheet.backdropEl) this.pieceSheet.close();
        else if (this.atlasModal?.backdropEl) this.atlasModal.close();
        else if (this.ledgerModal?.backdropEl) this.ledgerModal.close();
        else if (this.achievementsModal?.backdropEl) this.achievementsModal.close();
        else if (this.settingsModal?.backdropEl) this.settingsModal.close();
        else if (this.modeModal?.backdropEl && store.getGameMode()) this.modeModal.close();
      }
    });

    document.getElementById("begin-btn")?.addEventListener("click", () => {
      audio.ensureContext();
      audio.playParchment();
      if (!store.getGameMode()) {
        this.modeModal?.open();
        return;
      }
      this.openKingdom();
    });

    document.getElementById("hud-home-btn")?.addEventListener("click", () => {
      audio.playClick();
      this.openTitle();
    });

    document.getElementById("hud-back-btn")?.addEventListener("click", () => {
      audio.playParchment();
      this.openKingdom();
    });

    document.getElementById("map-zoom-in")?.addEventListener("click", () => this.mapEngine?.zoomBy(1.28));
    document.getElementById("map-zoom-out")?.addEventListener("click", () => this.mapEngine?.zoomBy(0.78));
    document.getElementById("map-recenter")?.addEventListener("click", () => this.mapEngine?.recenter());
    document.getElementById("compass-widget")?.addEventListener("click", () => {
      audio.playClick();
      this.mapEngine?.recenter();
    });
    document.getElementById("map-toggle-labels")?.addEventListener("click", () => {
      const next = !store.state.settings.showLabels;
      store.updateSettings({ showLabels: next });
      this.mapOverlay.setShowLabels(next);
      audio.playClick();
    });

    document.getElementById("drawer-close-btn")?.addEventListener("click", () => this.toggleDrawer(false));
    document.getElementById("drawer-search")?.addEventListener("input", () => this.renderDrawerList());

    document.querySelectorAll('[data-action="toggle-lang"]').forEach((b) => {
      b.addEventListener("click", () => {
        audio.playClick();
        this.changeLanguage(getLang() === "en" ? "es" : "en");
      });
    });
    document.querySelectorAll('[data-action="toggle-music"]').forEach((b) => {
      b.addEventListener("click", () => {
        if (!store.state.settings.musicMuted && !audio.isMusicPlaying()) {
          audio.startMusicIfAllowed();
          this.syncMuteButtons();
          return;
        }
        const musicMuted = !store.state.settings.musicMuted;
        store.updateSettings({ musicMuted });
        audio.setMusicMuted(musicMuted);
        this.syncMuteButtons();
      });
    });
    document.querySelectorAll('[data-action="toggle-mute"]').forEach((b) => {
      b.addEventListener("click", () => {
        const muted = !store.state.settings.muted;
        store.updateSettings({ muted });
        audio.setMuted(muted);
        this.syncMuteButtons();
      });
    });
    document.querySelectorAll('[data-action="open-settings"]').forEach((b) => {
      b.addEventListener("click", () => this.settingsModal.open());
    });
    document.querySelectorAll('[data-action="open-ledger"]').forEach((b) => {
      b.addEventListener("click", () => this.ledgerModal?.open());
    });
    document.querySelectorAll('[data-action="open-achievements"]').forEach((b) => {
      b.addEventListener("click", () => this.achievementsModal?.open());
    });
    document.querySelectorAll('[data-action="open-atlas"]').forEach((b) => {
      b.addEventListener("click", () => {
        if (store.isAdventure()) this.atlasModal?.open();
      });
    });
    document.querySelectorAll('[data-action="toggle-district-drawer"]').forEach((b) => {
      b.addEventListener("click", () => this.toggleDrawer());
    });

    this.syncMuteButtons();
  }

  chooseInitialMode(mode) {
    store.setGameMode(mode);
    if (mode === "adventure") {
      const q = store.state.adventure.startQuadrant;
      const qName = getQuadrantLabel(q, getLang());
      this.showToast(t("mode.advStartToast", { quarter: qName }), true, "compass");
    }
    this.updateLocalizedText();
    this.openKingdom();
  }

  handleModeChange(mode) {
    store.setGameMode(mode);
    if (mode === "adventure") {
      const q = store.state.adventure.startQuadrant;
      const qName = getQuadrantLabel(q, getLang());
      this.showToast(t("mode.switchedAdvToast", { quarter: qName }), false, "key");
    } else {
      this.showToast(t("mode.switchedFreeToast"), false, "treasure-map");
    }
    this.syncAfterModeOrReset();
  }

  syncAfterModeOrReset() {
    this.updateLocalizedText();
    if (this.currentView === "title") {
      return;
    }
    if (this.currentView === "folio" && this.activeCollection) {
      if (store.isAdventure() && !store.isDistrictUnlocked(this.activeCollection.id)) {
        this.openKingdom();
        return;
      }
      this.folioView.refresh();
      this.refreshHudAndPins();
      return;
    }
    if (this.currentView === "district" && this.activeCollection) {
      if (store.isAdventure() && !store.isDistrictUnlocked(this.activeCollection.id)) {
        this.openKingdom();
        return;
      }
      this.applyActiveFogAndPins();
      return;
    }
    if (this.currentView === "kingdom") {
      this.applyActiveFogAndPins();
    }
  }

  buildFogConfig() {
    if (!store.isAdventure()) {
      return { active: false };
    }
    if (this.currentView === "kingdom") {
      const clearCircles = [];
      for (const hs of this.hotspots?.kingdom || []) {
        if (store.isDistrictUnlocked(hs.id)) {
          clearCircles.push({
            x: hs.x,
            y: hs.y,
            r: store.getDistrictClearRadius(hs.id),
          });
        }
      }
      return { active: true, mode: "kingdom", clearCircles };
    }
    if (this.currentView === "district" && this.activeCollection?.id === MAIN_COLLECTION_ID) {
      return {
        active: true,
        mode: "main-quadrants",
        unlockedQuadrants: store.getUnlockedQuadrants(),
      };
    }
    return { active: false };
  }

  applyActiveFogAndPins() {
    const engine = this.mapEngine;
    if (!engine) return;
    engine.setFogOfWar(this.buildFogConfig());

    if (this.currentView === "kingdom") {
      this.mapOverlay.renderPins({
        mode: "kingdom",
        hotspots: this.hotspots.kingdom || [],
        lookupMap: this.collectionsById,
        onSelect: (col, hs) => this.enterDistrict(col, hs),
        onUnlockFrontier: (rid, pos) => this.openUnlockConfirm(rid, pos),
      });
    } else if (this.currentView === "district" && this.activeCollection) {
      this.mapOverlay.renderPins({
        mode: "district",
        collectionId: this.activeCollection.id,
        hotspots: this.hotspots[this.activeCollection.id] || [],
        lookupMap: this.piecesById,
        onSelect: (piece) => this.pieceSheet.open(piece),
        onUnlockFrontier: (rid, pos) => this.openUnlockConfirm(rid, pos),
      });
      this.renderDrawerList();
    }
    this.refreshHudAndPins();
  }

  syncMuteButtons() {
    const svg = store.state.settings.muted ? icon("sound-off") : icon("sound-on");
    const tBtn = document.getElementById("title-mute-btn");
    const hBtn = document.getElementById("hud-mute-btn");
    if (tBtn) tBtn.innerHTML = svg;
    if (hBtn) hBtn.innerHTML = svg;

    const musicOff = Boolean(store.state.settings.musicMuted);
    const waiting = !musicOff && audio.autoplayBlocked;
    const hint = waiting ? t("nav.clickToPlayMusic") : t("nav.toggleMusic");
    for (const id of ["title-music-btn", "hud-music-btn"]) {
      const btn = document.getElementById(id);
      if (!btn) continue;
      btn.classList.toggle("is-audio-off", musicOff);
      btn.classList.toggle("is-autoplay-waiting", waiting);
      btn.title = hint;
      btn.setAttribute("aria-pressed", String(!musicOff && !waiting));
    }
  }

  changeLanguage(lang) {
    setLang(lang);
    store.updateSettings({ lang });
    applyStaticI18n();
    this.updateLocalizedText();
    this.syncEnvironment();
    if (this.currentView === "kingdom" || this.currentView === "district") {
      this.applyActiveFogAndPins();
    } else {
      this.refreshHudAndPins();
    }
    if (this.currentView === "folio") this.folioView.refresh();
  }

  updateLocalizedText() {
    const lang = getLang();
    const collected = store.getCollectedCount();
    const total = this.db ? this.db.meta.pieceCount : 607;
    const rank = store.getRank(lang);
    const mode = store.getGameMode();

    const subEl = document.getElementById("title-subtitle");
    if (subEl) subEl.textContent = t("title.subtitle", { count: total });

    const beginModeEl = document.getElementById("begin-btn-mode");
    if (beginModeEl) {
      if (mode) {
        beginModeEl.textContent = mode === "adventure" ? t("mode.adventureTitle") : t("mode.freeTitle");
        beginModeEl.classList.remove("hidden");
      } else {
        beginModeEl.classList.add("hidden");
      }
    }

    const hintEl = document.getElementById("title-progress-hint");
    if (hintEl) {
      if (mode === "adventure") {
        const sum = store.getAdventureSummary(lang);
        hintEl.textContent = t("title.progressAdventure", {
          level: sum.level,
          cleared: sum.clearedCount,
          totalRegions: sum.totalRegions,
          collected,
          total,
        });
      } else {
        hintEl.textContent = t("title.progress", { collected, total, rank: rank.label });
      }
    }

    const hudLang = document.getElementById("hud-lang-btn");
    if (hudLang) hudLang.textContent = lang.toUpperCase();

    const rankEl = document.getElementById("hud-rank-label");
    if (rankEl) rankEl.textContent = rank.label;

    const drawerSearch = document.getElementById("drawer-search");
    if (drawerSearch) drawerSearch.placeholder = t("map.filterPlaceholder");

    this.updateAdventureHud();
  }

  updateAdventureHud() {
    const pill = document.getElementById("hud-adventure-btn");
    if (!pill) return;
    if (!store.isAdventure()) {
      pill.classList.add("hidden");
      return;
    }
    const sum = store.getAdventureSummary(getLang());
    pill.classList.remove("hidden");
    pill.classList.toggle("has-keys", sum.unlockKeys > 0);
    const lvEl = document.getElementById("hud-adv-level");
    const xpFill = document.getElementById("hud-adv-xpfill");
    const keysNum = document.getElementById("hud-adv-keys-num");
    if (lvEl) lvEl.textContent = t("adv.hudLevel", { level: sum.level });
    if (xpFill) xpFill.style.width = `${sum.pct.toFixed(1)}%`;
    if (keysNum) keysNum.textContent = String(sum.unlockKeys);
    pill.title = `${sum.title} · ${sum.clearedCount}/${sum.totalRegions}`;
  }

  syncEnvironment() {
    const env = weather.getActiveEnvironment(store.state.settings);
    this.titleScene.setEnvironment(env);
    this.mapEngine?.setEnvironment(env);
    audio.updateAmbience(env.condition, env.isNight);

    const hIcon = document.getElementById("hud-weather-icon");
    const hLbl = document.getElementById("hud-weather-label");
    if (hIcon) hIcon.innerHTML = icon(env.icon);
    if (hLbl) hLbl.textContent = `${weather.formatClock(env.hour)} · ${env.tempC}°C`;

    if (env.isNight && (this.currentView === "kingdom" || this.currentView === "district")) {
      const newly = store.markNightExplored();
      if (newly.length) this.celebrateAchievements(newly);
    }
  }

  setScreen(viewName) {
    this.currentView = viewName;
    this.appEl.dataset.view = viewName;
    this.titleScreen.classList.toggle("is-active", viewName === "title");
    this.mapScreen.classList.toggle("is-active", viewName === "kingdom" || viewName === "district");
    this.folioScreen.classList.toggle("is-active", viewName === "folio");

    if (viewName === "title") {
      this.mapEngine?.stop();
      this.titleScene.start();
    } else if (viewName === "folio") {
      this.titleScene.stop();
      this.mapEngine?.stop();
    } else {
      this.titleScene.stop();
      this.ensureMapEngine().start();
    }
  }

  openTitle() {
    this.toggleDrawer(false);
    this.updateLocalizedText();
    this.setScreen("title");
  }

  async openKingdom() {
    this.activeCollection = null;
    this.toggleDrawer(false);
    this.setScreen("kingdom");

    this.veilEl.classList.add("is-active");
    const engine = this.ensureMapEngine();
    const k = this.db.kingdom;
    const smokeAnchors = this.buildKingdomSmokeAnchors();

    await engine.loadMap({
      mapImage: k.mapImage,
      fxImage: k.fxImage,
      mapWidth: k.mapWidth,
      mapHeight: k.mapHeight,
      biome: "kingdom",
      smokeAnchors,
    });
    engine.resize();
    engine.recenter();
    engine.setFogOfWar(this.buildFogConfig());

    this.mapOverlay.renderPins({
      mode: "kingdom",
      hotspots: this.hotspots.kingdom || [],
      lookupMap: this.collectionsById,
      onSelect: (col, hs) => this.enterDistrict(col, hs),
      onUnlockFrontier: (rid, pos) => this.openUnlockConfirm(rid, pos),
    });

    document.getElementById("hud-back-btn")?.classList.add("hidden");
    document.getElementById("hud-list-btn")?.classList.add("hidden");
    this.updateHudTitle();
    this.updateAdventureHud();
    setTimeout(() => this.veilEl.classList.remove("is-active"), 180);
  }

  async enterDistrict(collection, hs = null) {
    if (!collection) return;

    if (store.isAdventure() && !store.isDistrictUnlocked(collection.id)) {
      const eligible = store.getEligibleUnlockRegions();
      if (eligible.includes(collection.id)) {
        this.openUnlockConfirm(collection.id, hs);
      } else {
        this.showToast(t("adv.regionLockedToast"), false, "fog");
      }
      return;
    }

    audio.playParchment();

    // Smooth cinematic zoom-dive toward clicked district when leaving Kingdom Map
    if (this.currentView === "kingdom" && hs && this.mapEngine) {
      this.mapEngine.focusNormalized(hs.x, hs.y, 2.25);
      this.veilEl.classList.add("is-active");
      await new Promise((r) => setTimeout(r, 340));
    }

    this.activeCollection = collection;

    if (!collection.hasMap) {
      this.veilEl.classList.remove("is-active");
      const pieces = collection.pieceIds.map((id) => this.piecesById.get(id)).filter(Boolean);
      this.folioView.render(collection, pieces);
      this.setScreen("folio");
      return;
    }

    this.setScreen("district");
    this.veilEl.classList.add("is-active");
    const engine = this.ensureMapEngine();
    const smokeAnchors = this.buildDistrictSmokeAnchors(collection.id);

    await engine.loadMap({
      mapImage: collection.mapImage,
      fxImage: collection.fxImage,
      mapWidth: collection.mapWidth,
      mapHeight: collection.mapHeight,
      biome: collection.biome,
      smokeAnchors,
    });
    engine.resize();
    engine.recenter();
    engine.setFogOfWar(this.buildFogConfig());

    this.mapOverlay.renderPins({
      mode: "district",
      collectionId: collection.id,
      hotspots: this.hotspots[collection.id] || [],
      lookupMap: this.piecesById,
      onSelect: (piece) => this.pieceSheet.open(piece),
      onUnlockFrontier: (rid, pos) => this.openUnlockConfirm(rid, pos),
    });

    document.getElementById("hud-back-btn")?.classList.remove("hidden");
    document.getElementById("hud-list-btn")?.classList.remove("hidden");
    this.updateHudTitle();
    this.updateAdventureHud();
    this.renderDrawerList();
    setTimeout(() => this.veilEl.classList.remove("is-active"), 180);
  }

  async jumpToPiece(piece) {
    if (!store.isPieceUnlocked(piece)) {
      this.showToast(t("adv.regionLockedToast"), false, "fog");
      return;
    }
    const col = this.collectionsById.get(piece.collectionId);
    if (!col) return;
    await this.enterDistrict(col);
    if (col.hasMap) {
      const hs = (this.hotspots[col.id] || []).find((h) => h.id === piece.id);
      if (hs && this.mapEngine) {
        this.mapEngine.focusNormalized(hs.x, hs.y, 1.85);
      }
    }
    this.pieceSheet.open(piece);
  }

  openUnlockConfirm(regionId) {
    this.closeUnlockConfirm();
    const lang = getLang();
    const keys = store.state.adventure.unlockKeys;
    const name = formatRegionName(regionId, this.collectionsById, lang);
    const prog = store.getRegionProgress(regionId);
    const isQuad = isQuadrantRegionId(regionId);
    const col = !isQuad ? this.collectionsById.get(regionId) : null;
    const isFolio = col && !col.hasMap;

    const el = document.createElement("div");
    el.className = "modal-backdrop";
    el.addEventListener("click", (e) => {
      if (e.target === el) this.closeUnlockConfirm();
    });
    el.innerHTML = `
      <div class="sheet-modal is-narrow parchment-surface unlock-confirm-modal" role="dialog" aria-modal="true" aria-label="${t("adv.unlockTitle")}">
        <div class="sheet-modal-header">
          <h2>${icon("key")} ${t("adv.unlockTitle")}</h2>
          <button type="button" class="close-x" id="uc-close-btn" aria-label="Close">✕</button>
        </div>
        <div class="sheet-modal-body" style="text-align:center;">
          <div class="unlock-region-name">${name}</div>
          <div class="settings-hint" style="margin-bottom:14px;">
            ${prog.total} ${t("atlas.piecesLabel")}${isFolio ? ` · ${t("atlas.folioTag")}` : ""}
          </div>
          <p class="unlock-confirm-desc">
            ${keys > 0 ? t("adv.unlockReadyDesc", { keys }) : t("adv.unlockNeedKeyDesc")}
          </p>
          <div class="inline-btn-row" style="justify-content:center; margin-top:16px;">
            ${
              keys > 0
                ? `<button type="button" class="parchment-btn is-primary" id="uc-confirm-btn">${icon("key", "is-sm")} ${t("atlas.clearMistBtn")}</button>`
                : `<button type="button" class="parchment-btn is-primary" id="uc-atlas-btn">${icon("compass", "is-sm")} ${t("adv.openAtlasBtn")}</button>`
            }
            <button type="button" class="parchment-btn" id="uc-cancel-btn">${t("adv.cancelBtn")}</button>
          </div>
        </div>
      </div>
    `;
    this.modalRoot.appendChild(el);
    this.unlockConfirmEl = el;
    audio.playParchment();

    el.querySelector("#uc-close-btn")?.addEventListener("click", () => this.closeUnlockConfirm());
    el.querySelector("#uc-cancel-btn")?.addEventListener("click", () => this.closeUnlockConfirm());
    el.querySelector("#uc-atlas-btn")?.addEventListener("click", () => {
      this.closeUnlockConfirm();
      this.atlasModal?.open();
    });
    el.querySelector("#uc-confirm-btn")?.addEventListener("click", () => {
      this.closeUnlockConfirm();
      this.performRegionUnlock(regionId);
    });
  }

  closeUnlockConfirm() {
    if (this.unlockConfirmEl) {
      this.unlockConfirmEl.remove();
      this.unlockConfirmEl = null;
    }
  }

  async performRegionUnlock(regionId) {
    if (this.isRevealingFog) return;
    const isQuad = isQuadrantRegionId(regionId);

    // Ensure the player is viewing the right map so they witness the parting mist animation
    if (isQuad && (this.currentView !== "district" || this.activeCollection?.id !== MAIN_COLLECTION_ID)) {
      const mainCol = this.collectionsById.get(MAIN_COLLECTION_ID);
      if (mainCol) await this.enterDistrict(mainCol);
    } else if (!isQuad && this.currentView !== "kingdom") {
      await this.openKingdom();
    }

    const res = store.unlockRegion(regionId);
    if (!res.ok) {
      if (res.reason === "no_keys") this.showToast(t("adv.unlockNeedKeyDesc"), false, "key");
      return;
    }

    const lang = getLang();
    const rName = formatRegionName(regionId, this.collectionsById, lang);
    let cx = 0.5;
    let cy = 0.5;
    let radius = 0.24;
    let zoomBoost = 1.35;

    if (isQuad) {
      const q = regionIdToQuadrant(regionId);
      const center = QUADRANT_META[q].center;
      cx = center.x;
      cy = center.y;
      radius = 0.72;
      zoomBoost = 1.0;
    } else {
      const hs = (this.hotspots?.kingdom || []).find((h) => h.id === regionId);
      if (hs) {
        cx = hs.x;
        cy = hs.y;
      }
      radius = store.getDistrictClearRadius(regionId) * 2.1;
      zoomBoost = 1.32;
    }

    audio.playFogReveal();
    this.showToast(t("adv.unlockedToast", { name: rName }), true, "compass");
    if (res.newlyAchievements?.length) this.celebrateAchievements(res.newlyAchievements);

    if (this.mapEngine) {
      this.isRevealingFog = true;
      this.mapEngine.focusNormalized(cx, cy, zoomBoost);
      this.mapEngine.triggerFogReveal(cx, cy, radius, () => {
        this.isRevealingFog = false;
        this.applyActiveFogAndPins();
        if (isQuad && store.isMainCollectionFullyCleared()) {
          this.showToast(t("adv.mainClearedToast"), true, "treasure-map");
        }
      });
    } else {
      this.applyActiveFogAndPins();
    }
  }

  buildKingdomSmokeAnchors() {
    const kSpots = this.hotspots.kingdom || [];
    const anchors = [];
    for (const hs of kSpots) {
      if (store.isAdventure() && !store.isDistrictUnlocked(hs.id)) continue;
      const col = this.collectionsById.get(hs.id);
      if (!col) continue;
      const prog = store.getCollectionProgress(col);
      if (prog.collected > 0 || ["the-main-collection", "the-christmas-collection", "the-collectors-guild-collection"].includes(col.id)) {
        anchors.push({ x: hs.x, y: hs.y });
      }
    }
    return anchors;
  }

  buildDistrictSmokeAnchors(colId) {
    const spots = (this.hotspots[colId] || []).filter((hs) => {
      if (!store.isAdventure()) return true;
      const p = this.piecesById.get(hs.id);
      return !p || store.isPieceUnlocked(p);
    });
    const collectedAnchors = spots.filter((hs) => store.isCollected(hs.id)).map((hs) => ({ x: hs.x, y: hs.y }));
    if (collectedAnchors.length > 0) return collectedAnchors;
    return spots.slice(0, 3).map((hs) => ({ x: hs.x, y: hs.y }));
  }

  updateHudTitle() {
    const titleEl = document.getElementById("hud-map-title");
    const subEl = document.getElementById("hud-map-sub");
    if (!titleEl || !subEl) return;
    if (this.currentView === "district" && this.activeCollection) {
      const prog = store.getCollectionProgress(this.activeCollection);
      titleEl.textContent = this.activeCollection.name;
      subEl.textContent = t("map.collectedCount", { collected: prog.collected, total: prog.total });
    } else {
      titleEl.textContent = this.db.kingdom.name;
      subEl.textContent = t("map.collectedCount", { collected: store.getCollectedCount(), total: this.db.meta.pieceCount });
    }
  }

  refreshHudAndPins() {
    this.updateLocalizedText();
    this.updateHudTitle();
    this.mapOverlay.refreshStatuses();
    if (this.currentView === "district" && this.activeCollection && this.mapEngine) {
      this.mapEngine.updateSmokeAnchors(this.buildDistrictSmokeAnchors(this.activeCollection.id));
      this.renderDrawerList();
    } else if (this.currentView === "kingdom" && this.mapEngine) {
      this.mapEngine.updateSmokeAnchors(this.buildKingdomSmokeAnchors());
    }
  }

  toggleDrawer(forceState) {
    const drawer = document.getElementById("district-drawer");
    if (!drawer) return;
    const open = forceState !== undefined ? forceState : drawer.classList.contains("hidden");
    drawer.classList.toggle("hidden", !open);
    if (open) this.renderDrawerList();
  }

  renderDrawerList() {
    const col = this.activeCollection;
    const listEl = document.getElementById("drawer-list");
    const titleEl = document.getElementById("drawer-title");
    if (!col || !listEl) return;
    if (titleEl) titleEl.textContent = `${col.shortName} (${col.pieceCount})`;

    const q = (document.getElementById("drawer-search")?.value || "").trim().toLowerCase();
    const adv = store.isAdventure();
    const pieces = col.pieceIds
      .map((id) => this.piecesById.get(id))
      .filter((p) => {
        if (!p) return false;
        if (!q) return true;
        if (adv && !store.isPieceUnlocked(p)) return false;
        return p.name.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (!adv) return 0;
        const ua = store.isPieceUnlocked(a) ? 0 : 1;
        const ub = store.isPieceUnlocked(b) ? 0 : 1;
        return ua - ub;
      });

    listEl.innerHTML = pieces
      .map((p) => {
        if (adv && !store.isPieceUnlocked(p)) {
          const qId = store.getPieceQuadrant(p.id);
          const qLabel = getQuadrantLabel(qId, getLang());
          return `
            <div class="drawer-item is-locked" aria-disabled="true">
              <div class="drawer-fog-thumb">${icon("fog")}</div>
              <div class="drawer-item-body">
                <div class="drawer-item-name">???</div>
                <div class="drawer-item-meta">${qLabel} · ${t("adv.shrouded")}</div>
              </div>
            </div>`;
        }
        const isCol = store.isCollected(p.id);
        const clues = store.getClues(p.id).length;
        const isMem = store.isMemoryFromFree(p.id);
        const img = p.photo
          ? `<img src="./${p.photo}" alt="${p.name}" loading="lazy" />`
          : `<div style="width:34px;height:34px;border-radius:4px;background:#2f5b78;color:#f6eed9;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${icon("house")}</div>`;
        return `
          <button type="button" class="drawer-item" data-drawer-piece="${p.id}">
            ${img}
            <div class="drawer-item-body">
              <div class="drawer-item-name">${p.name}</div>
              <div class="drawer-item-meta">
                ${p.yearIntroducedRaw}${clues ? ` · ${icon("compass", "is-sm")} ${clues}` : ""}${isMem ? ` · <span style="color:var(--gold-shadow);">${t("adv.memoryBadge")}</span>` : ""}
              </div>
            </div>
            ${isCol ? `<span class="wax-seal" style="width:22px;height:22px;font-size:0.6rem;">${icon("check-mark", "is-sm")}</span>` : ""}
          </button>`;
      })
      .join("");

    listEl.querySelectorAll("[data-drawer-piece]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = this.piecesById.get(btn.dataset.drawerPiece);
        if (!p || !store.isPieceUnlocked(p)) return;
        const hs = (this.hotspots[col.id] || []).find((h) => h.id === p.id);
        if (hs && this.mapEngine) this.mapEngine.focusNormalized(hs.x, hs.y, 1.8);
        this.pieceSheet.open(p);
      });
    });
  }

  celebrateAchievements(list) {
    const lang = getLang();
    audio.playAchievement();
    for (const a of list) {
      const [name] = a[lang] || a.en;
      this.showToast(t("ach.unlockedToast", { name }), true, a.icon);
    }
  }

  showToast(message, isAchievement = false, iconName = null) {
    const item = document.createElement("div");
    item.className = `toast-item ${isAchievement ? "is-achievement" : ""}`;
    if (iconName) {
      const icoSpan = document.createElement("span");
      icoSpan.className = "gi-slot";
      icoSpan.innerHTML = icon(iconName);
      item.appendChild(icoSpan);
    }
    const textSpan = document.createElement("span");
    textSpan.textContent = message;
    item.appendChild(textSpan);
    this.toastRoot.appendChild(item);
    setTimeout(() => {
      item.classList.add("is-leaving");
      setTimeout(() => item.remove(), 320);
    }, isAchievement ? 4200 : 2800);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const app = new CottageQuestApp();
  window.__DW_QUEST__ = app;
  app.init();
});
