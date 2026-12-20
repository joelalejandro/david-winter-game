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

class CottageQuestApp {
  constructor() {
    this.db = null;
    this.hotspots = null;
    this.collectionsById = new Map();
    this.piecesById = new Map();

    this.currentView = "title"; // "title" | "kingdom" | "district" | "folio"
    this.activeCollection = null;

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
    this.settingsModal = new SettingsModal({
      modalRoot: this.modalRoot,
      onLanguageChange: (lang) => this.changeLanguage(lang),
      onEnvironmentChange: () => this.syncEnvironment(),
      onRefreshWeather: async () => {
        await weather.fetchLive();
        this.syncEnvironment();
      },
      onBackupImported: () => {
        this.refreshHudAndPins();
        if (this.currentView === "folio") this.folioView.refresh();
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

      this.bindUI();
      store.subscribe(() => {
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
        if (this.rumorsEngine.cloudEl) this.rumorsEngine.closeCloud();
        else if (this.rumorsEngine.backdropEl) this.rumorsEngine.close();
        else if (this.pieceSheet.backdropEl) this.pieceSheet.close();
        else if (this.ledgerModal?.backdropEl) this.ledgerModal.close();
        else if (this.achievementsModal?.backdropEl) this.achievementsModal.close();
        else if (this.settingsModal?.backdropEl) this.settingsModal.close();
      }
    });

    document.getElementById("begin-btn")?.addEventListener("click", () => {
      audio.ensureContext();
      audio.playParchment();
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
    document.querySelectorAll('[data-action="toggle-district-drawer"]').forEach((b) => {
      b.addEventListener("click", () => this.toggleDrawer());
    });

    this.syncMuteButtons();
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
    this.refreshHudAndPins();
    if (this.currentView === "folio") this.folioView.refresh();
  }

  updateLocalizedText() {
    const lang = getLang();
    const collected = store.getCollectedCount();
    const total = this.db ? this.db.meta.pieceCount : 607;
    const rank = store.getRank(lang);

    const subEl = document.getElementById("title-subtitle");
    if (subEl) subEl.textContent = t("title.subtitle", { count: total });

    const hintEl = document.getElementById("title-progress-hint");
    if (hintEl) hintEl.textContent = t("title.progress", { collected, total, rank: rank.label });

    const hudLang = document.getElementById("hud-lang-btn");
    if (hudLang) hudLang.textContent = lang.toUpperCase();

    const rankEl = document.getElementById("hud-rank-label");
    if (rankEl) rankEl.textContent = rank.label;

    const drawerSearch = document.getElementById("drawer-search");
    if (drawerSearch) drawerSearch.placeholder = t("map.filterPlaceholder");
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

    this.mapOverlay.renderPins({
      mode: "kingdom",
      hotspots: this.hotspots.kingdom || [],
      lookupMap: this.collectionsById,
      onSelect: (col, hs) => this.enterDistrict(col, hs),
    });

    document.getElementById("hud-back-btn")?.classList.add("hidden");
    document.getElementById("hud-list-btn")?.classList.add("hidden");
    this.updateHudTitle();
    setTimeout(() => this.veilEl.classList.remove("is-active"), 180);
  }

  async enterDistrict(collection, hs = null) {
    if (!collection) return;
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

    this.mapOverlay.renderPins({
      mode: "district",
      hotspots: this.hotspots[collection.id] || [],
      lookupMap: this.piecesById,
      onSelect: (piece) => this.pieceSheet.open(piece),
    });

    document.getElementById("hud-back-btn")?.classList.remove("hidden");
    document.getElementById("hud-list-btn")?.classList.remove("hidden");
    this.updateHudTitle();
    this.renderDrawerList();
    setTimeout(() => this.veilEl.classList.remove("is-active"), 180);
  }

  async jumpToPiece(piece) {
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

  buildKingdomSmokeAnchors() {
    const kSpots = this.hotspots.kingdom || [];
    // Always show subtle life over central walled city + any district with collected pieces
    const anchors = [];
    for (const hs of kSpots) {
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
    const spots = this.hotspots[colId] || [];
    const collectedAnchors = spots.filter((hs) => store.isCollected(hs.id)).map((hs) => ({ x: hs.x, y: hs.y }));
    if (collectedAnchors.length > 0) return collectedAnchors;
    // Keep 3 gentle ambient chimneys alive so uncollected villages still feel alive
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
    const pieces = col.pieceIds
      .map((id) => this.piecesById.get(id))
      .filter((p) => p && (!q || p.name.toLowerCase().includes(q)));

    listEl.innerHTML = pieces
      .map((p) => {
        const isCol = store.isCollected(p.id);
        const clues = store.getClues(p.id).length;
        const img = p.photo
          ? `<img src="./${p.photo}" alt="${p.name}" loading="lazy" />`
          : `<div style="width:34px;height:34px;border-radius:4px;background:#2f5b78;color:#f6eed9;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${icon("house")}</div>`;
        return `
          <button type="button" class="drawer-item" data-drawer-piece="${p.id}">
            ${img}
            <div class="drawer-item-body">
              <div class="drawer-item-name">${p.name}</div>
              <div class="drawer-item-meta">${p.yearIntroducedRaw}${clues ? ` · ${icon("compass", "is-sm")} ${clues}` : ""}</div>
            </div>
            ${isCol ? `<span class="wax-seal" style="width:22px;height:22px;font-size:0.6rem;">${icon("check-mark", "is-sm")}</span>` : ""}
          </button>`;
      })
      .join("");

    listEl.querySelectorAll("[data-drawer-piece]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = this.piecesById.get(btn.dataset.drawerPiece);
        if (!p) return;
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
