/* Persistent State Store (localStorage + Dual Profiles Free/Adventure + Backup JSON + Ranks & Achievements) */

import {
  MAIN_COLLECTION_ID,
  QUADRANTS,
  QUADRANT_META,
  TOTAL_REGIONS,
  XP_REWARDS,
  buildKingdomAdjacency,
  buildQuadrantIndex,
  computeDistrictClearRadii,
  getAdventureTitle,
  isQuadrantRegionId,
  pickRandomQuadrant,
  quadrantRegionId,
  regionIdToQuadrant,
  xpForNextLevel,
} from "./adventure.js";

const STORAGE_KEY = "dw_cottage_quest_state_v1";

export const RANKS = [
  { min: 0, en: "Wayfarer", es: "Caminante" },
  { min: 1, en: "Apprentice Collector", es: "Aprendiz" },
  { min: 10, en: "Village Wanderer", es: "Viajero de Aldeas" },
  { min: 25, en: "Cottage Keeper", es: "Guardián de Casitas" },
  { min: 60, en: "Guild Chronicler", es: "Cronista del Gremio" },
  { min: 120, en: "Royal Cartographer", es: "Cartógrafo Real" },
  { min: 250, en: "Archivist of Britain", es: "Archivista de Britania" },
  { min: 450, en: "Grand Steward", es: "Gran Senescal" },
  { min: 607, en: "Master of the Kingdom", es: "Maestro del Reino" },
];

export const ACHIEVEMENTS = [
  { id: "first_piece", icon: "key", en: ["First Hearth", "Collect your very first David Winter piece."], es: ["Primer Hogar", "Colecciona tu primera pieza de David Winter."] },
  { id: "ten_pieces", icon: "house", en: ["Hamlet Builder", "Collect 10 pieces across the Kingdom."], es: ["Constructor de Aldea", "Colecciona 10 piezas en el Reino."] },
  { id: "fifty_pieces", icon: "village", en: ["Village Patron", "Collect 50 pieces."], es: ["Mecenas del Pueblo", "Colecciona 50 piezas."] },
  { id: "hundred_pieces", icon: "castle", en: ["Centurion of Cottages", "Collect 100 pieces."], es: ["Centurión de Casitas", "Colecciona 100 piezas."] },
  { id: "first_district", icon: "crown", en: ["Seal of the District", "Complete any full collection."], es: ["Sello del Distrito", "Completa cualquier colección entera."] },
  { id: "three_districts", icon: "treasure-map", en: ["Lord of Three Shires", "Complete 3 full collections."], es: ["Señor de Tres Comarcas", "Completa 3 colecciones enteras."] },
  { id: "mouse_hunter", icon: "mouse", en: ["Mouse Spotter", "Collect 5 pieces featuring David's hidden Mouse."], es: ["Buscador de Ratones", "Colecciona 5 piezas con el ratón oculto."] },
  { id: "owl_seeker", icon: "owl", en: ["Owl Seeker", "Collect a piece featuring the rare Owl mark."], es: ["Buscador de Búhos", "Colecciona una pieza con la rara marca del búho."] },
  { id: "ltd_edition", icon: "cut-diamond", en: ["Rare Treasure", "Collect a Limited Edition piece."], es: ["Tesoro Raro", "Colecciona una pieza de Edición Limitada."] },
  { id: "restyled_archivist", icon: "tied-scroll", en: ["Mould Archivist", "Collect a Restyled piece with mould variations."], es: ["Archivista de Moldes", "Colecciona una pieza Restyled con variaciones."] },
  { id: "first_rumor", icon: "conversation", en: ["Ears of the Village", "Ask villagers to research a piece."], es: ["Oídos del Pueblo", "Pide a los aldeanos que investiguen una pieza."] },
  { id: "first_clue", icon: "compass", en: ["Verified Trail", "Confirm your first true Clue in the Cloud of Thought."], es: ["Rastro Verificado", "Confirma tu primera Pista verdadera."] },
  { id: "five_clues", icon: "magnifying-glass", en: ["Master Sleuth", "Gather 5 verified Clues across the realm."], es: ["Detective del Reino", "Reúne 5 Pistas verificadas."] },
  { id: "night_explorer", icon: "lantern", en: ["Lantern Bearer", "Explore the Kingdom under night skies."], es: ["Portador de Farol", "Explora el Reino bajo el cielo nocturno."] },
  // Adventure-exclusive achievements
  { id: "adv_first_key", adventureOnly: true, icon: "key", en: ["First Mist Cleared", "Spend a Cartographer's Key to reveal your first new region."], es: ["Primera Bruma Disipada", "Usa una Llave de Cartógrafo para despejar tu primera nueva región."] },
  { id: "adv_main_cleared", adventureOnly: true, icon: "compass", en: ["Heart of the Realm", "Clear the mist from all four quarters of The Main Collection."], es: ["Corazón del Reino", "Despeja la niebla de los cuatro cuadrantes de The Main Collection."] },
  { id: "adv_ten_regions", adventureOnly: true, icon: "treasure-map", en: ["Seasoned Explorer", "Clear 10 regions in Adventure mode."], es: ["Explorador Veterano", "Despeja 10 regiones en modo Aventura."] },
  { id: "adv_full_kingdom", adventureOnly: true, icon: "crown", en: ["Cartographer Sovereign", "Reveal all 45 regions of the Kingdom in Adventure mode."], es: ["Soberano Cartógrafo", "Despeja las 45 regiones del Reino en modo Aventura."] },
];

function defaultProfile() {
  return {
    collected: {}, // { [pieceId]: { date, pricePaid, condition, hasBox, hasCoa, mouldVariant, notes } }
    clues: {},     // { [pieceId]: [{ id, marketplace, url, title, price, note, verifiedAt }] }
    rumors: {},    // { [pieceId]: [{ id, marketplace, query, url, villagerId, snippet, createdAt, live }] }
    gossip: {},    // { [pieceId]: [{ ...rumor, dismissedAt }] }
    unlockedBadges: [],
    stats: {
      researchesCount: 0,
      nightExplored: false,
    },
  };
}

function defaultAdventureMeta() {
  return {
    initialized: false,
    level: 1,
    xp: 0,
    unlockKeys: 0,
    startQuadrant: null,
    unlockedRegions: [],
    xpAwarded: {},
    antiDeadlockCount: 0,
    history: [], // [{ ts, type, regionId, level, keys, xp }]
  };
}

function defaultState() {
  const browserLang = (navigator.language || "en").toLowerCase().startsWith("es") ? "es" : "en";
  return {
    version: 2,
    profiles: {
      free: defaultProfile(),
      adventure: defaultProfile(),
    },
    adventure: defaultAdventureMeta(),
    settings: {
      lang: browserLang,
      gameMode: null, // null | "adventure" | "free"
      muted: false,
      musicMuted: false,
      showLabels: false,
      weatherMode: "live", // "live" | "manual"
      manualHour: 13,
      manualSeason: "spring",
      manualCondition: "clear",
      searchProvider: "none", // "none" | "serper" | "google_cse"
      searchApiKey: "",
      searchCx: "",
    },
  };
}

function mergeProfile(base, raw) {
  const out = structuredClone(base);
  if (!raw || typeof raw !== "object") return out;
  if (raw.collected && typeof raw.collected === "object") out.collected = structuredClone(raw.collected);
  if (raw.clues && typeof raw.clues === "object") out.clues = structuredClone(raw.clues);
  if (raw.rumors && typeof raw.rumors === "object") out.rumors = structuredClone(raw.rumors);
  if (raw.gossip && typeof raw.gossip === "object") out.gossip = structuredClone(raw.gossip);
  if (Array.isArray(raw.unlockedBadges)) out.unlockedBadges = [...new Set(raw.unlockedBadges)];
  if (raw.stats && typeof raw.stats === "object") {
    out.stats = { ...out.stats, ...raw.stats };
  }
  return out;
}

function mergeAdventureMeta(base, raw) {
  const out = structuredClone(base);
  if (!raw || typeof raw !== "object") return out;
  out.initialized = Boolean(raw.initialized);
  out.level = Math.max(1, Number(raw.level) || 1);
  out.xp = Math.max(0, Number(raw.xp) || 0);
  out.unlockKeys = Math.max(0, Number(raw.unlockKeys) || 0);
  out.startQuadrant = QUADRANTS.includes(raw.startQuadrant) ? raw.startQuadrant : null;
  out.unlockedRegions = Array.isArray(raw.unlockedRegions) ? [...new Set(raw.unlockedRegions)] : [];
  out.xpAwarded = raw.xpAwarded && typeof raw.xpAwarded === "object" ? { ...raw.xpAwarded } : {};
  out.antiDeadlockCount = Math.max(0, Number(raw.antiDeadlockCount) || 0);
  out.history = Array.isArray(raw.history) ? raw.history.slice(0, 60) : [];
  return out;
}

function migrateState(parsed) {
  const base = defaultState();
  if (!parsed || typeof parsed !== "object") return base;

  // Legacy v1 state: copy progress into profiles.free and leave gameMode = null
  if (!parsed.profiles) {
    base.profiles.free = mergeProfile(defaultProfile(), {
      collected: parsed.collected,
      clues: parsed.clues,
      rumors: parsed.rumors,
      gossip: parsed.gossip,
      unlockedBadges: parsed.unlockedBadges,
      stats: parsed.stats,
    });
    if (parsed.settings && typeof parsed.settings === "object") {
      base.settings = { ...base.settings, ...parsed.settings };
      if (!["adventure", "free"].includes(base.settings.gameMode)) {
        base.settings.gameMode = null;
      }
    }
    return base;
  }

  // v2 state
  base.profiles.free = mergeProfile(defaultProfile(), parsed.profiles.free);
  base.profiles.adventure = mergeProfile(defaultProfile(), parsed.profiles.adventure);
  base.adventure = mergeAdventureMeta(defaultAdventureMeta(), parsed.adventure);
  if (parsed.settings && typeof parsed.settings === "object") {
    base.settings = { ...base.settings, ...parsed.settings };
    if (!["adventure", "free"].includes(base.settings.gameMode)) {
      base.settings.gameMode = null;
    }
  }
  return base;
}

class GameStore {
  constructor() {
    this.state = defaultState();
    this.listeners = new Set();
    this.db = null;
    this.hotspots = null;
    this.piecesById = new Map();
    this.collectionsById = new Map();
    this.quadIndex = { pieceToQuad: new Map(), quadToPieceIds: { TL: [], TR: [], BL: [], BR: [] } };
    this.kingdomAdj = new Map();
    this.districtRadii = new Map();
    this.load();
  }

  attachDb(db) {
    this.db = db;
    this.piecesById = new Map((db?.pieces || []).map((p) => [p.id, p]));
    this.collectionsById = new Map((db?.collections || []).map((c) => [c.id, c]));
  }

  attachHotspots(hotspots, db = this.db) {
    this.hotspots = hotspots;
    if (db && db !== this.db) this.attachDb(db);
    this.quadIndex = buildQuadrantIndex(hotspots);
    const mw = this.db?.kingdom?.mapWidth || 2816;
    const mh = this.db?.kingdom?.mapHeight || 1536;
    this.kingdomAdj = buildKingdomAdjacency(hotspots?.kingdom || [], mw, mh, 4);
    this.districtRadii = computeDistrictClearRadii(hotspots?.kingdom || [], mw, mh);
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        this.state = migrateState(JSON.parse(raw));
      }
    } catch {
      this.state = defaultState();
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.warn("Could not save to localStorage:", err);
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(eventType = "update", payload = null) {
    this.save();
    for (const fn of this.listeners) fn(eventType, payload, this.state);
  }

  /* Game Mode & Profile Accessors */
  getGameMode() {
    return this.state.settings.gameMode === "adventure" || this.state.settings.gameMode === "free"
      ? this.state.settings.gameMode
      : null;
  }

  isAdventure() {
    return this.state.settings.gameMode === "adventure";
  }

  activeProfile() {
    return this.isAdventure() ? this.state.profiles.adventure : this.state.profiles.free;
  }

  setGameMode(mode) {
    const next = mode === "adventure" ? "adventure" : "free";
    this.state.settings.gameMode = next;
    if (next === "adventure") {
      this.ensureAdventureInitialized();
    }
    this.emit("mode", next);
  }

  ensureAdventureInitialized() {
    const adv = this.state.adventure;
    if (adv.initialized && adv.unlockedRegions.length > 0) return adv.startQuadrant;
    const q = pickRandomQuadrant();
    adv.initialized = true;
    adv.level = 1;
    adv.xp = 0;
    adv.unlockKeys = 0;
    adv.startQuadrant = q;
    adv.unlockedRegions = [quadrantRegionId(q)];
    adv.xpAwarded = {};
    adv.antiDeadlockCount = 0;
    adv.history = [
      {
        ts: new Date().toISOString(),
        type: "start",
        regionId: quadrantRegionId(q),
      },
    ];
    this.save();
    return q;
  }

  resetAdventure() {
    this.state.profiles.adventure = defaultProfile();
    this.state.adventure = defaultAdventureMeta();
    const q = this.ensureAdventureInitialized();
    this.emit("adventureReset", q);
    return q;
  }

  /* Free-mode Memory indicator */
  isMemoryFromFree(pieceId) {
    return this.isAdventure() && !this.isCollected(pieceId) && Boolean(this.state.profiles.free.collected[pieceId]);
  }

  getFreeCollectedCount() {
    return Object.keys(this.state.profiles.free.collected).length;
  }

  /* Region & Fog Queries */
  isQuadrantUnlocked(q) {
    if (!this.isAdventure()) return true;
    return this.state.adventure.unlockedRegions.includes(quadrantRegionId(q));
  }

  getUnlockedQuadrants() {
    if (!this.isAdventure()) return [...QUADRANTS];
    return QUADRANTS.filter((q) => this.state.adventure.unlockedRegions.includes(quadrantRegionId(q)));
  }

  isMainCollectionFullyCleared() {
    if (!this.isAdventure()) return true;
    return QUADRANTS.every((q) => this.state.adventure.unlockedRegions.includes(quadrantRegionId(q)));
  }

  isDistrictUnlocked(colId) {
    if (!this.isAdventure()) return true;
    if (colId === MAIN_COLLECTION_ID) return true;
    return this.state.adventure.unlockedRegions.includes(colId);
  }

  getPieceQuadrant(pieceId) {
    return this.quadIndex.pieceToQuad.get(pieceId) || "TL";
  }

  isPieceUnlocked(piece) {
    if (!this.isAdventure()) return true;
    if (!piece) return false;
    if (piece.collectionId === MAIN_COLLECTION_ID) {
      const q = this.getPieceQuadrant(piece.id);
      return this.isQuadrantUnlocked(q);
    }
    return this.isDistrictUnlocked(piece.collectionId);
  }

  getDistrictClearRadius(colId) {
    return this.districtRadii.get(colId) || 0.095;
  }

  getEligibleUnlockRegions() {
    if (!this.isAdventure()) return [];
    const unlocked = new Set(this.state.adventure.unlockedRegions);

    // Phase 1: clear the remaining 3 quadrants of The Main Collection by orthogonal adjacency
    if (!this.isMainCollectionFullyCleared()) {
      const eligible = new Set();
      for (const q of QUADRANTS) {
        if (!unlocked.has(quadrantRegionId(q))) continue;
        for (const nq of QUADRANT_META[q].neighbors) {
          const rid = quadrantRegionId(nq);
          if (!unlocked.has(rid)) eligible.add(rid);
        }
      }
      return [...eligible];
    }

    // Phase 2: unlock adjacent Kingdom districts via symmetric K=4 nearest-neighbor graph
    const unlockedDistricts = new Set([MAIN_COLLECTION_ID]);
    for (const r of unlocked) {
      if (!isQuadrantRegionId(r)) unlockedDistricts.add(r);
    }
    const eligible = new Set();
    for (const colId of unlockedDistricts) {
      const neighbors = this.kingdomAdj.get(colId);
      if (!neighbors) continue;
      for (const nid of neighbors) {
        if (!unlockedDistricts.has(nid)) eligible.add(nid);
      }
    }
    return [...eligible].sort();
  }

  getRegionPieceIds(regionId) {
    const q = regionIdToQuadrant(regionId);
    if (q) return this.quadIndex.quadToPieceIds[q] || [];
    const col = this.collectionsById.get(regionId);
    return col ? col.pieceIds : [];
  }

  getRegionProgress(regionId) {
    const ids = this.getRegionPieceIds(regionId);
    const prof = this.activeProfile();
    let collected = 0;
    for (const id of ids) {
      if (prof.collected[id]) collected++;
    }
    return {
      collected,
      total: ids.length,
      complete: ids.length > 0 && collected === ids.length,
    };
  }

  /* Adventure XP, Levels, Anti-Deadlock & Region Unlock */
  pushAdventureLog(entry) {
    const adv = this.state.adventure;
    adv.history.unshift({ ts: new Date().toISOString(), ...entry });
    if (adv.history.length > 60) adv.history.length = 60;
  }

  awardAdventureXp(sourceKey, amount, reason = "xp", emitEvent = true) {
    if (!this.isAdventure() || amount <= 0) {
      return { xpGained: 0, levelsGained: 0, keysGained: 0 };
    }
    const adv = this.state.adventure;
    if (adv.xpAwarded[sourceKey]) {
      return { xpGained: 0, levelsGained: 0, keysGained: 0 };
    }
    adv.xpAwarded[sourceKey] = true;
    adv.xp += amount;

    let levelsGained = 0;
    let keysGained = 0;
    while (adv.xp >= xpForNextLevel(adv.level) && adv.level < TOTAL_REGIONS) {
      adv.xp -= xpForNextLevel(adv.level);
      adv.level += 1;
      adv.unlockKeys += 1;
      levelsGained += 1;
      keysGained += 1;
      this.pushAdventureLog({ type: "levelUp", level: adv.level, keys: adv.unlockKeys });
    }

    const res = { xpGained: amount, levelsGained, newLevel: adv.level, keysGained, reason };
    if (emitEvent) {
      this.emit("xp", res);
    } else {
      this.save();
    }
    return res;
  }

  checkRegionCompletions(pieceId) {
    if (!this.isAdventure()) return;
    const piece = this.piecesById.get(pieceId);
    if (!piece) return;

    if (piece.collectionId === MAIN_COLLECTION_ID) {
      const q = this.getPieceQuadrant(pieceId);
      const rid = quadrantRegionId(q);
      if (this.isQuadrantUnlocked(q) && this.getRegionProgress(rid).complete) {
        this.awardAdventureXp(`region:${rid}`, XP_REWARDS.regionComplete, "regionComplete");
      }
    } else if (this.isDistrictUnlocked(piece.collectionId)) {
      if (this.getRegionProgress(piece.collectionId).complete) {
        this.awardAdventureXp(`region:${piece.collectionId}`, XP_REWARDS.regionComplete, "regionComplete");
      }
    }
  }

  checkAntiDeadlockKey() {
    if (!this.isAdventure()) return false;
    const adv = this.state.adventure;
    if (adv.unlockKeys > 0) return false;
    if (adv.unlockedRegions.length >= TOTAL_REGIONS) return false;
    if (adv.antiDeadlockCount >= adv.unlockedRegions.length) return false;

    const prof = this.activeProfile();
    let totalPieces = 0;
    let collectedPieces = 0;
    for (const rid of adv.unlockedRegions) {
      const ids = this.getRegionPieceIds(rid);
      totalPieces += ids.length;
      for (const id of ids) {
        if (prof.collected[id]) collectedPieces++;
      }
    }
    if (totalPieces > 0 && collectedPieces === totalPieces) {
      adv.antiDeadlockCount = adv.unlockedRegions.length;
      adv.unlockKeys += 1;
      this.pushAdventureLog({ type: "bonusKey", keys: adv.unlockKeys });
      this.emit("bonusKey", { keys: adv.unlockKeys });
      return true;
    }
    return false;
  }

  unlockRegion(regionId) {
    if (!this.isAdventure()) return { ok: false, reason: "not_adventure" };
    const adv = this.state.adventure;
    if (adv.unlockKeys <= 0) return { ok: false, reason: "no_keys" };
    const eligible = this.getEligibleUnlockRegions();
    if (!eligible.includes(regionId)) return { ok: false, reason: "not_eligible" };

    adv.unlockKeys -= 1;
    adv.unlockedRegions.push(regionId);
    this.pushAdventureLog({ type: "unlock", regionId });

    const newly = this.checkAchievements();
    this.emit("regionUnlocked", regionId);
    return { ok: true, newlyAchievements: newly };
  }

  getAdventureSummary(lang = this.state.settings.lang) {
    const adv = this.state.adventure;
    const needed = xpForNextLevel(adv.level);
    const isMax = adv.level >= TOTAL_REGIONS;
    const pct = isMax ? 100 : Math.min(100, (adv.xp / Math.max(1, needed)) * 100);
    return {
      initialized: adv.initialized,
      level: adv.level,
      isMax,
      title: getAdventureTitle(adv.level, lang),
      xp: adv.xp,
      xpNeeded: needed,
      pct,
      unlockKeys: adv.unlockKeys,
      clearedCount: adv.unlockedRegions.length,
      totalRegions: TOTAL_REGIONS,
      startQuadrant: adv.startQuadrant,
      unlockedRegions: [...adv.unlockedRegions],
      history: [...adv.history],
      eligible: this.getEligibleUnlockRegions(),
    };
  }

  /* Collection helpers */
  isCollected(pieceId) {
    return Boolean(this.activeProfile().collected[pieceId]);
  }

  getCollectionRecord(pieceId) {
    return this.activeProfile().collected[pieceId] || null;
  }

  collectPiece(pieceId, record = {}) {
    const prof = this.activeProfile();
    const today = new Date().toISOString().slice(0, 10);
    const existing = prof.collected[pieceId] || {};
    prof.collected[pieceId] = {
      date: record.date ?? existing.date ?? today,
      pricePaid: record.pricePaid ?? existing.pricePaid ?? "",
      condition: record.condition ?? existing.condition ?? "excellent",
      mouldVariant: record.mouldVariant ?? existing.mouldVariant ?? "",
      hasBox: record.hasBox ?? existing.hasBox ?? false,
      hasCoa: record.hasCoa ?? existing.hasCoa ?? false,
      notes: record.notes ?? existing.notes ?? "",
    };
    this.emit("collect", pieceId);
    if (this.isAdventure()) {
      this.awardAdventureXp(`collect:${pieceId}`, XP_REWARDS.collect, "collect");
      this.checkRegionCompletions(pieceId);
    }
    const newly = this.checkAchievements();
    if (this.isAdventure()) {
      this.checkAntiDeadlockKey();
    }
    return newly;
  }

  uncollectPiece(pieceId) {
    delete this.activeProfile().collected[pieceId];
    this.emit("uncollect", pieceId);
  }

  /* Clues / Rumors / Gossip */
  getClues(pieceId) {
    return this.activeProfile().clues[pieceId] || [];
  }

  addClue(pieceId, clue) {
    const prof = this.activeProfile();
    const list = prof.clues[pieceId] || (prof.clues[pieceId] = []);
    const item = {
      id: clue.id || `clue_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      marketplace: clue.marketplace || "Marketplace",
      url: clue.url || "",
      title: clue.title || "",
      price: clue.price || "",
      note: clue.note || "",
      verifiedAt: clue.verifiedAt || new Date().toISOString().slice(0, 10),
    };
    list.unshift(item);
    this.emit("clue", pieceId);
    if (this.isAdventure()) {
      this.awardAdventureXp(`clue:${pieceId}`, XP_REWARDS.clue, "clue");
    }
    return this.checkAchievements();
  }

  removeClue(pieceId, clueId) {
    const prof = this.activeProfile();
    const list = prof.clues[pieceId] || [];
    prof.clues[pieceId] = list.filter((c) => c.id !== clueId);
    this.emit("clue", pieceId);
  }

  getRumors(pieceId) {
    return this.activeProfile().rumors[pieceId] || [];
  }

  addRumors(pieceId, newRumors) {
    const prof = this.activeProfile();
    const list = prof.rumors[pieceId] || (prof.rumors[pieceId] = []);
    list.push(...newRumors);
    prof.stats.researchesCount = (prof.stats.researchesCount || 0) + 1;
    this.emit("rumors", pieceId);
    if (this.isAdventure()) {
      this.awardAdventureXp(`rumor:${pieceId}`, XP_REWARDS.rumor, "rumor");
    }
    return this.checkAchievements();
  }

  getGossip(pieceId) {
    return this.activeProfile().gossip[pieceId] || [];
  }

  confirmRumorTrue(pieceId, rumorId, overrides = {}) {
    const list = this.activeProfile().rumors[pieceId] || [];
    const idx = list.findIndex((r) => r.id === rumorId);
    if (idx === -1) return [];
    const [rumor] = list.splice(idx, 1);
    return this.addClue(pieceId, {
      marketplace: rumor.marketplace,
      url: overrides.url?.trim() || rumor.url,
      title: rumor.title || `${rumor.marketplace} listing`,
      price: overrides.price?.trim() || "",
      note: overrides.note?.trim() || rumor.snippet || "",
    });
  }

  dismissRumorToGossip(pieceId, rumorId) {
    const prof = this.activeProfile();
    const list = prof.rumors[pieceId] || [];
    const idx = list.findIndex((r) => r.id === rumorId);
    if (idx === -1) return;
    const [rumor] = list.splice(idx, 1);
    const gossip = prof.gossip[pieceId] || (prof.gossip[pieceId] = []);
    gossip.unshift({ ...rumor, dismissedAt: new Date().toISOString().slice(0, 10) });
    this.emit("rumors", pieceId);
  }

  restoreGossipToRumor(pieceId, rumorId) {
    const prof = this.activeProfile();
    const gossip = prof.gossip[pieceId] || [];
    const idx = gossip.findIndex((r) => r.id === rumorId);
    if (idx === -1) return;
    const [rumor] = gossip.splice(idx, 1);
    delete rumor.dismissedAt;
    const list = prof.rumors[pieceId] || (prof.rumors[pieceId] = []);
    list.unshift(rumor);
    this.emit("rumors", pieceId);
  }

  /* Settings */
  updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    this.emit("settings", patch);
  }

  markNightExplored() {
    const prof = this.activeProfile();
    if (!prof.stats.nightExplored) {
      prof.stats.nightExplored = true;
      return this.checkAchievements();
    }
    return [];
  }

  /* Stats & Progression */
  getCollectedCount() {
    return Object.keys(this.activeProfile().collected).length;
  }

  getTotalCluesCount() {
    return Object.values(this.activeProfile().clues).reduce((acc, arr) => acc + arr.length, 0);
  }

  getCollectionProgress(collection) {
    if (!collection) return { collected: 0, total: 0, complete: false };
    const colMap = this.activeProfile().collected;
    let collected = 0;
    for (const pid of collection.pieceIds) {
      if (colMap[pid]) collected++;
    }
    return { collected, total: collection.pieceCount, complete: collection.pieceCount > 0 && collected === collection.pieceCount };
  }

  getCompletedDistrictsCount() {
    if (!this.db) return 0;
    return this.db.collections.filter((c) => this.getCollectionProgress(c).complete).length;
  }

  getRank(lang = this.state.settings.lang) {
    const count = this.getCollectedCount();
    let cur = RANKS[0];
    let next = null;
    for (let i = 0; i < RANKS.length; i++) {
      if (count >= RANKS[i].min) {
        cur = RANKS[i];
        next = RANKS[i + 1] || null;
      }
    }
    const pct = next ? Math.min(100, ((count - cur.min) / (next.min - cur.min)) * 100) : 100;
    return {
      label: cur[lang] || cur.en,
      nextLabel: next ? (next[lang] || next.en) : null,
      remaining: next ? next.min - count : 0,
      pct,
    };
  }

  getVisibleAchievements() {
    return this.isAdventure()
      ? ACHIEVEMENTS
      : ACHIEVEMENTS.filter((a) => !a.adventureOnly);
  }

  checkAchievements() {
    if (!this.db) return [];
    const prof = this.activeProfile();
    const collectedIds = Object.keys(prof.collected);
    const nCol = collectedIds.length;
    const nDist = this.getCompletedDistrictsCount();
    const nClues = this.getTotalCluesCount();
    let mice = 0, owls = 0, ltd = 0, restyled = 0;
    for (const id of collectedIds) {
      const p = this.piecesById.get(id);
      if (!p) continue;
      if (p.mouseOwl === "Mouse") mice++;
      if (p.mouseOwl === "Owl") owls++;
      if (p.isLimitedEdition) ltd++;
      if (p.isRestyled) restyled++;
    }

    const advCount = this.state.adventure.unlockedRegions.length;
    const checks = {
      first_piece: nCol >= 1,
      ten_pieces: nCol >= 10,
      fifty_pieces: nCol >= 50,
      hundred_pieces: nCol >= 100,
      first_district: nDist >= 1,
      three_districts: nDist >= 3,
      mouse_hunter: mice >= 5,
      owl_seeker: owls >= 1,
      ltd_edition: ltd >= 1,
      restyled_archivist: restyled >= 1,
      first_rumor: (prof.stats.researchesCount || 0) >= 1,
      first_clue: nClues >= 1,
      five_clues: nClues >= 5,
      night_explorer: Boolean(prof.stats.nightExplored),
      adv_first_key: this.isAdventure() && advCount >= 2,
      adv_main_cleared: this.isAdventure() && this.isMainCollectionFullyCleared(),
      adv_ten_regions: this.isAdventure() && advCount >= 10,
      adv_full_kingdom: this.isAdventure() && advCount >= TOTAL_REGIONS,
    };

    const newly = [];
    const pool = this.getVisibleAchievements();
    for (const a of pool) {
      if (checks[a.id] && !prof.unlockedBadges.includes(a.id)) {
        prof.unlockedBadges.push(a.id);
        newly.push(a);
      }
    }
    if (newly.length > 0) {
      this.save();
      if (this.isAdventure()) {
        for (const a of newly) {
          this.awardAdventureXp(`ach:${a.id}`, XP_REWARDS.achievement, "achievement");
        }
      }
    }
    return newly;
  }

  /* Export / Import / Reset */
  exportBackup() {
    return JSON.stringify(
      {
        app: "David Winter's Cottage Quest",
        version: 2,
        exportedAt: new Date().toISOString(),
        data: this.state,
      },
      null,
      2
    );
  }

  importBackup(rawJson) {
    const parsed = JSON.parse(rawJson);
    const payload = parsed.data || parsed;
    if (!payload || typeof payload !== "object") throw new Error("Invalid format");
    this.state = migrateState(payload);
    this.emit("import", null);
    return this.getCollectedCount();
  }

  resetAll() {
    const lang = this.state.settings.lang;
    this.state = defaultState();
    this.state.settings.lang = lang;
    this.emit("reset", null);
  }
}

export const store = new GameStore();
