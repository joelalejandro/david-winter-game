/* Persistent State Store (localStorage + Backup JSON + Ranks & Achievements) */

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
];

function defaultState() {
  const browserLang = (navigator.language || "en").toLowerCase().startsWith("es") ? "es" : "en";
  return {
    version: 1,
    collected: {}, // { [pieceId]: { date, pricePaid, condition, hasBox, hasCoa, mouldVariant, notes } }
    clues: {},     // { [pieceId]: [{ id, marketplace, url, title, price, note, verifiedAt }] }
    rumors: {},    // { [pieceId]: [{ id, marketplace, query, url, villagerId, snippet, createdAt, live }] }
    gossip: {},    // { [pieceId]: [{ ...rumor, dismissedAt }] }
    unlockedBadges: [],
    stats: {
      researchesCount: 0,
      nightExplored: false,
    },
    settings: {
      lang: browserLang,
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

function deepMerge(base, patch) {
  const out = structuredClone(base);
  if (!patch || typeof patch !== "object") return out;
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object") {
      out[k] = { ...out[k], ...v };
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

class GameStore {
  constructor() {
    this.state = defaultState();
    this.listeners = new Set();
    this.db = null;
    this.load();
  }

  attachDb(db) {
    this.db = db;
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.state = deepMerge(defaultState(), parsed);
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

  /* Collection helpers */
  isCollected(pieceId) {
    return Boolean(this.state.collected[pieceId]);
  }

  getCollectionRecord(pieceId) {
    return this.state.collected[pieceId] || null;
  }

  collectPiece(pieceId, record = {}) {
    const today = new Date().toISOString().slice(0, 10);
    const existing = this.state.collected[pieceId] || {};
    this.state.collected[pieceId] = {
      date: record.date ?? existing.date ?? today,
      pricePaid: record.pricePaid ?? existing.pricePaid ?? "",
      condition: record.condition ?? existing.condition ?? "excellent",
      mouldVariant: record.mouldVariant ?? existing.mouldVariant ?? "",
      hasBox: record.hasBox ?? existing.hasBox ?? false,
      hasCoa: record.hasCoa ?? existing.hasCoa ?? false,
      notes: record.notes ?? existing.notes ?? "",
    };
    this.emit("collect", pieceId);
    return this.checkAchievements();
  }

  uncollectPiece(pieceId) {
    delete this.state.collected[pieceId];
    this.emit("uncollect", pieceId);
  }

  /* Clues / Rumors / Gossip */
  getClues(pieceId) {
    return this.state.clues[pieceId] || [];
  }

  addClue(pieceId, clue) {
    const list = this.state.clues[pieceId] || (this.state.clues[pieceId] = []);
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
    return this.checkAchievements();
  }

  removeClue(pieceId, clueId) {
    const list = this.state.clues[pieceId] || [];
    this.state.clues[pieceId] = list.filter((c) => c.id !== clueId);
    this.emit("clue", pieceId);
  }

  getRumors(pieceId) {
    return this.state.rumors[pieceId] || [];
  }

  addRumors(pieceId, newRumors) {
    const list = this.state.rumors[pieceId] || (this.state.rumors[pieceId] = []);
    list.push(...newRumors);
    this.state.stats.researchesCount = (this.state.stats.researchesCount || 0) + 1;
    this.emit("rumors", pieceId);
    return this.checkAchievements();
  }

  getGossip(pieceId) {
    return this.state.gossip[pieceId] || [];
  }

  confirmRumorTrue(pieceId, rumorId, overrides = {}) {
    const list = this.state.rumors[pieceId] || [];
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
    const list = this.state.rumors[pieceId] || [];
    const idx = list.findIndex((r) => r.id === rumorId);
    if (idx === -1) return;
    const [rumor] = list.splice(idx, 1);
    const gossip = this.state.gossip[pieceId] || (this.state.gossip[pieceId] = []);
    gossip.unshift({ ...rumor, dismissedAt: new Date().toISOString().slice(0, 10) });
    this.emit("rumors", pieceId);
  }

  restoreGossipToRumor(pieceId, rumorId) {
    const gossip = this.state.gossip[pieceId] || [];
    const idx = gossip.findIndex((r) => r.id === rumorId);
    if (idx === -1) return;
    const [rumor] = gossip.splice(idx, 1);
    delete rumor.dismissedAt;
    const list = this.state.rumors[pieceId] || (this.state.rumors[pieceId] = []);
    list.unshift(rumor);
    this.emit("rumors", pieceId);
  }

  /* Settings */
  updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    this.emit("settings", patch);
  }

  markNightExplored() {
    if (!this.state.stats.nightExplored) {
      this.state.stats.nightExplored = true;
      return this.checkAchievements();
    }
    return [];
  }

  /* Stats & Progression */
  getCollectedCount() {
    return Object.keys(this.state.collected).length;
  }

  getTotalCluesCount() {
    return Object.values(this.state.clues).reduce((acc, arr) => acc + arr.length, 0);
  }

  getCollectionProgress(collection) {
    if (!collection) return { collected: 0, total: 0, complete: false };
    let collected = 0;
    for (const pid of collection.pieceIds) {
      if (this.state.collected[pid]) collected++;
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

  checkAchievements() {
    if (!this.db) return [];
    const piecesById = new Map(this.db.pieces.map((p) => [p.id, p]));
    const collectedIds = Object.keys(this.state.collected);
    const nCol = collectedIds.length;
    const nDist = this.getCompletedDistrictsCount();
    const nClues = this.getTotalCluesCount();
    let mice = 0, owls = 0, ltd = 0, restyled = 0;
    for (const id of collectedIds) {
      const p = piecesById.get(id);
      if (!p) continue;
      if (p.mouseOwl === "Mouse") mice++;
      if (p.mouseOwl === "Owl") owls++;
      if (p.isLimitedEdition) ltd++;
      if (p.isRestyled) restyled++;
    }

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
      first_rumor: (this.state.stats.researchesCount || 0) >= 1,
      first_clue: nClues >= 1,
      five_clues: nClues >= 5,
      night_explorer: Boolean(this.state.stats.nightExplored),
    };

    const newly = [];
    for (const a of ACHIEVEMENTS) {
      if (checks[a.id] && !this.state.unlockedBadges.includes(a.id)) {
        this.state.unlockedBadges.push(a.id);
        newly.push(a);
      }
    }
    if (newly.length > 0) this.save();
    return newly;
  }

  /* Export / Import / Reset */
  exportBackup() {
    return JSON.stringify(
      {
        app: "David Winter's Cottage Quest",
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
    this.state = deepMerge(defaultState(), payload);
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
