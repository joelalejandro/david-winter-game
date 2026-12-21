/* Adventure Mode Rules, Adjacency Graphs, Quadrants & XP Curve */

export const MAIN_COLLECTION_ID = "the-main-collection";
export const QUADRANTS = ["TL", "TR", "BL", "BR"];
export const TOTAL_REGIONS = 45; // 4 Main Collection quadrants + 41 other districts

export const QUADRANT_META = {
  TL: {
    id: "TL",
    regionId: "quad:TL",
    center: { x: 0.25, y: 0.25 },
    bounds: { x0: 0, y0: 0, x1: 0.5, y1: 0.5 },
    neighbors: ["TR", "BL"],
    en: "North-West Quarter",
    es: "Cuadrante Noroeste",
  },
  TR: {
    id: "TR",
    regionId: "quad:TR",
    center: { x: 0.75, y: 0.25 },
    bounds: { x0: 0.5, y0: 0, x1: 1, y1: 0.5 },
    neighbors: ["TL", "BR"],
    en: "North-East Quarter",
    es: "Cuadrante Noreste",
  },
  BL: {
    id: "BL",
    regionId: "quad:BL",
    center: { x: 0.25, y: 0.75 },
    bounds: { x0: 0, y0: 0.5, x1: 0.5, y1: 1 },
    neighbors: ["TL", "BR"],
    en: "South-West Quarter",
    es: "Cuadrante Suroeste",
  },
  BR: {
    id: "BR",
    regionId: "quad:BR",
    center: { x: 0.75, y: 0.75 },
    bounds: { x0: 0.5, y0: 0.5, x1: 1, y1: 1 },
    neighbors: ["TR", "BL"],
    en: "South-East Quarter",
    es: "Cuadrante Sureste",
  },
};

export const XP_REWARDS = {
  collect: 10,
  rumor: 15,
  clue: 25,
  achievement: 50,
  regionComplete: 100,
};

export const ADVENTURE_TITLES = [
  { minLevel: 1, en: "Apprentice Cartographer", es: "Aprendiz de Cartógrafo" },
  { minLevel: 4, en: "Mist Walker", es: "Caminante de la Bruma" },
  { minLevel: 8, en: "Parish Surveyor", es: "Agrimensor Parroquial" },
  { minLevel: 14, en: "Shire Pathfinder", es: "Explorador de Comarcas" },
  { minLevel: 21, en: "Keeper of Seals", es: "Guardián de Sellos" },
  { minLevel: 29, en: "Master Illuminator", es: "Maestro Iluminador" },
  { minLevel: 37, en: "High Atlas Chronicler", es: "Cronista del Gran Atlas" },
  { minLevel: 45, en: "Royal Cartographer", es: "Cartógrafo Real" },
];

export function xpForNextLevel(level) {
  return 150 + Math.max(0, (Number(level) || 1) - 1) * 10;
}

export function getAdventureTitle(level, lang = "en") {
  let cur = ADVENTURE_TITLES[0];
  for (const tier of ADVENTURE_TITLES) {
    if (level >= tier.minLevel) cur = tier;
  }
  return cur[lang] || cur.en;
}

export function quadrantRegionId(q) {
  return `quad:${q}`;
}

export function isQuadrantRegionId(regionId) {
  return typeof regionId === "string" && regionId.startsWith("quad:");
}

export function regionIdToQuadrant(regionId) {
  if (!isQuadrantRegionId(regionId)) return null;
  const q = regionId.slice(5);
  return QUADRANT_META[q] ? q : null;
}

export function getQuadrantLabel(q, lang = "en") {
  const m = QUADRANT_META[q];
  if (!m) return String(q || "");
  return m[lang] || m.en;
}

export function pickRandomQuadrant() {
  return QUADRANTS[Math.floor(Math.random() * QUADRANTS.length)];
}

export function getPieceQuadrant(hotspots, pieceId) {
  const list = hotspots?.[MAIN_COLLECTION_ID] || [];
  const hs = list.find((s) => s.id === pieceId);
  if (!hs) return null;
  return (hs.y < 0.5 ? "T" : "B") + (hs.x < 0.5 ? "L" : "R");
}

export function buildQuadrantIndex(hotspots) {
  const pieceToQuad = new Map();
  const quadToPieceIds = { TL: [], TR: [], BL: [], BR: [] };
  const list = hotspots?.[MAIN_COLLECTION_ID] || [];
  for (const hs of list) {
    const q = (hs.y < 0.5 ? "T" : "B") + (hs.x < 0.5 ? "L" : "R");
    pieceToQuad.set(hs.id, q);
    quadToPieceIds[q].push(hs.id);
  }
  return { pieceToQuad, quadToPieceIds };
}

export function buildKingdomAdjacency(kingdomHotspots, mapWidth = 2816, mapHeight = 1536, k = 4) {
  const list = kingdomHotspots || [];
  const aspect = (mapWidth || 2816) / Math.max(1, mapHeight || 1536);
  const adj = new Map();
  for (const a of list) adj.set(a.id, new Set());

  for (const a of list) {
    const dists = [];
    for (const b of list) {
      if (a.id === b.id) continue;
      const dx = (a.x - b.x) * aspect;
      const dy = a.y - b.y;
      dists.push({ id: b.id, d: Math.hypot(dx, dy) });
    }
    dists.sort((u, v) => u.d - v.d);
    for (let i = 0; i < Math.min(k, dists.length); i++) {
      const bid = dists[i].id;
      adj.get(a.id).add(bid);
      adj.get(bid).add(a.id);
    }
  }
  return adj;
}

export function computeDistrictClearRadii(kingdomHotspots, mapWidth = 2816, mapHeight = 1536) {
  const list = kingdomHotspots || [];
  const aspect = (mapWidth || 2816) / Math.max(1, mapHeight || 1536);
  const radii = new Map();
  for (const a of list) {
    if (a.id === MAIN_COLLECTION_ID) {
      radii.set(a.id, 0.086);
      continue;
    }
    let minD = Infinity;
    for (const b of list) {
      if (a.id === b.id) continue;
      const dx = (a.x - b.x) * aspect;
      const dy = a.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d < minD) minD = d;
    }
    const normNearest = Number.isFinite(minD) ? minD / Math.max(1, aspect * 0.65) : 0.088;
    const r = Math.max(0.062, Math.min(0.115, normNearest * 0.56));
    radii.set(a.id, r);
  }
  return radii;
}

export function formatRegionName(regionId, collectionsById, lang = "en") {
  const q = regionIdToQuadrant(regionId);
  if (q) {
    const qLabel = getQuadrantLabel(q, lang);
    return `The Main Collection · ${qLabel}`;
  }
  const col = collectionsById?.get(regionId);
  return col ? col.name : regionId;
}
