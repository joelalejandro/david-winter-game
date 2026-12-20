/* Research Generator, Villager Rumors Stage, "Cloud of Thought" & Gossip Archive — Storyboard Panel 5 */

import { store } from "./store.js";
import { audio } from "./audio.js";
import { getLang, t } from "./i18n.js";
import { pickVillager, renderVillagerSvg } from "./villagers.js";
import { icon } from "./icons.js";

const MARKETPLACES = [
  { id: "etsy", name: "Etsy", buildUrl: (q) => `https://www.etsy.com/search?q=${encodeURIComponent(q)}` },
  { id: "ebay", name: "eBay", buildUrl: (q) => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}` },
  { id: "amazon", name: "Amazon", buildUrl: (q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}` },
  { id: "rubylane", name: "Ruby Lane", buildUrl: (q) => `https://www.rubylane.com/search?q=${encodeURIComponent(q)}` },
  { id: "worthpoint", name: "WorthPoint", buildUrl: (q) => `https://www.worthpoint.com/inventory/search?query=${encodeURIComponent(q)}` },
  { id: "todocoleccion", name: "Todocolección", buildUrl: (q) => `https://www.todocoleccion.net/buscador?bu=${encodeURIComponent(q)}` },
  { id: "google", name: "Google Shopping", buildUrl: (q) => `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(q)}` },
];

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildSearchQuery(piece) {
  const cleanName = piece.name.replace(/\([^)]*\)/g, "").trim();
  return cleanName.toLowerCase().includes("cottage")
    ? `David Winter ${cleanName}`
    : `David Winter ${cleanName} cottage`;
}

function domainLabel(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "");
    const found = MARKETPLACES.find((m) => h.includes(m.id.replace("todocoleccion", "todocoleccion")));
    return found ? found.name : h;
  } catch {
    return "Web";
  }
}

export class RumorsEngine {
  constructor({ modalRoot, onNotify, onAchievements, onDataChanged }) {
    this.modalRoot = modalRoot;
    this.onNotify = onNotify;
    this.onAchievements = onAchievements;
    this.onDataChanged = onDataChanged;
    this.piece = null;
    this.backdropEl = null;
    this.cloudEl = null;
    this.tab = "pending"; // "pending" | "gossip"
    this.selectedIdx = 0;
  }

  async runResearch(piece) {
    this.piece = piece;
    this.tab = "pending";
    audio.playParchment();

    const query = buildSearchQuery(piece);
    const existingKeys = new Set([
      ...store.getRumors(piece.id).map((r) => `${r.marketplace}|${r.url}`),
      ...store.getClues(piece.id).map((c) => `${c.marketplace}|${c.url}`),
      ...store.getGossip(piece.id).map((g) => `${g.marketplace}|${g.url}`),
    ]);

    const { searchProvider, searchApiKey, searchCx } = store.state.settings;
    let added = [];

    // Optional Live Search API integration (Serper.dev or Google CSE)
    if (searchProvider !== "none" && searchApiKey.trim()) {
      try {
        this.onNotify?.(t("rumors.searchingLive"));
        const liveResults = await this.fetchLiveResults(query, searchProvider, searchApiKey.trim(), searchCx.trim());
        for (const res of liveResults) {
          const market = domainLabel(res.url);
          const key = `${market}|${res.url}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          added.push({
            id: `rum_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            marketplace: market,
            query,
            url: res.url,
            title: res.title,
            snippet: res.snippet,
            villagerId: pickVillager(`${piece.id}_${market}`).id,
            createdAt: new Date().toISOString().slice(0, 10),
            live: true,
          });
        }
      } catch (err) {
        console.warn("Live search API fallback:", err);
      }
    }

    // Curated marketplace rumors (always zero-friction even without API keys!)
    if (added.length === 0) {
      const candidates = MARKETPLACES.filter((m) => !existingKeys.has(`${m.name}|${m.buildUrl(query)}`));
      const batch = candidates.slice(0, 4);
      added = batch.map((m, i) => ({
        id: `rum_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        marketplace: m.name,
        query,
        url: m.buildUrl(query),
        title: `${piece.name} on ${m.name}`,
        snippet: "",
        villagerId: pickVillager(`${piece.id}_${m.id}_${i}`).id,
        createdAt: new Date().toISOString().slice(0, 10),
        live: false,
      }));
    }

    if (added.length > 0) {
      const newly = store.addRumors(piece.id, added);
      this.onNotify?.(t("rumors.addedCount", { count: added.length }));
      if (newly.length) this.onAchievements?.(newly);
      this.onDataChanged?.(piece.id);
    } else {
      this.onNotify?.(t("rumors.noNew"));
    }

    this.selectedIdx = 0;
    this.open(piece);
  }

  async fetchLiveResults(query, provider, apiKey, cx) {
    if (provider === "serper") {
      const res = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
        body: JSON.stringify({ q: `${query} buy OR for sale`, num: 6 }),
      });
      if (!res.ok) throw new Error(`Serper ${res.status}`);
      const json = await res.json();
      return (json.organic || []).map((o) => ({ url: o.link, title: o.title, snippet: o.snippet || "" }));
    }
    if (provider === "google_cse" && cx) {
      const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(apiKey)}&cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(query)}&num=6`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Google CSE ${res.status}`);
      const json = await res.json();
      return (json.items || []).map((o) => ({ url: o.link, title: o.title, snippet: o.snippet || "" }));
    }
    return [];
  }

  open(piece) {
    this.piece = piece;
    this.render();
  }

  close() {
    this.closeCloud();
    if (this.backdropEl) {
      this.backdropEl.remove();
      this.backdropEl = null;
    }
    this.piece = null;
  }

  closeCloud() {
    if (this.cloudEl) {
      this.cloudEl.remove();
      this.cloudEl = null;
    }
  }

  render() {
    const p = this.piece;
    if (!p) return;
    const rumors = store.getRumors(p.id);
    const gossip = store.getGossip(p.id);
    if (this.selectedIdx >= rumors.length) this.selectedIdx = Math.max(0, rumors.length - 1);

    if (!this.backdropEl) {
      this.backdropEl = document.createElement("div");
      this.backdropEl.className = "modal-backdrop";
      this.backdropEl.addEventListener("click", (e) => {
        if (e.target === this.backdropEl) this.close();
      });
      this.modalRoot.appendChild(this.backdropEl);
    }

    const lang = getLang();
    let bodyHtml = "";

    if (this.tab === "pending") {
      if (rumors.length === 0) {
        bodyHtml = `
          <div style="text-align:center; padding:26px 16px;">
            <p style="font-family:var(--font-calligraphy); font-size:1.15rem; color:var(--ink-secondary);">${t("rumors.empty")}</p>
            <button type="button" class="verify-big-btn" style="max-width:280px;" id="rum-research-more">${t("piece.btnResearch")}</button>
          </div>`;
      } else {
        const cur = rumors[this.selectedIdx];
        const vInfo = pickVillager(cur.villagerId || cur.marketplace);
        const speech = t("rumors.speech", {
          piece: `<strong>${escapeHtml(p.name)}</strong>`,
          marketplace: `<span class="speech-kingdom">${escapeHtml(cur.marketplace)}</span>`,
        });

        bodyHtml = `
          <div class="villager-stage">
            <div class="villager-portrait-wrap">
              ${renderVillagerSvg(vInfo.id)}
              <div class="villager-name">${escapeHtml(lang === "es" ? vInfo.nameEs : vInfo.name)}</div>
            </div>
            <div class="villager-bubble-col">
              <div class="speech-bubble">
                “${speech}”
                ${cur.snippet ? `<div class="speech-snippet">“${escapeHtml(cur.snippet)}”</div>` : ""}
              </div>
              <div class="rumor-decision-grid">
                <button type="button" class="verify-big-btn" id="rum-verify-btn">${t("rumors.verify")}</button>
                <div class="decision-pair">
                  <button type="button" class="decision-btn is-true" id="rum-true-btn">${t("rumors.thisIsTrue")}</button>
                  <button type="button" class="decision-btn is-false" id="rum-false-btn">${t("rumors.notThere")}</button>
                </div>
              </div>
            </div>
          </div>

          <div class="rumor-queue-list">
            ${rumors
              .map(
                (r, idx) => `
              <div class="rumor-mini-row ${idx === this.selectedIdx ? "is-selected" : ""}">
                <div>
                  <strong>${escapeHtml(r.marketplace)}</strong>
                  <span style="color:var(--ink-muted); font-size:0.84rem; margin-left:6px;">${escapeHtml(r.createdAt || "")}</span>
                </div>
                <button type="button" class="parchment-btn" data-pick-rumor="${idx}">
                  ${idx === this.selectedIdx ? "●" : t("rumors.verify")}
                </button>
              </div>`
              )
              .join("")}
          </div>

          <div class="inline-btn-row" style="justify-content:flex-end;">
            <button type="button" class="parchment-btn" id="rum-research-more">+ ${t("rumors.researchAgain")}</button>
          </div>
        `;
      }
    } else {
      bodyHtml = gossip.length
        ? gossip
            .map(
              (g) => `
            <div class="rumor-mini-row" style="margin-bottom:6px;">
              <div>
                <strong>${escapeHtml(g.marketplace)}</strong>
                <div style="font-size:0.82rem; color:var(--ink-muted);">${escapeHtml(g.dismissedAt || "")} · ${escapeHtml(g.query || "")}</div>
              </div>
              <button type="button" class="parchment-btn" data-restore-gossip="${escapeHtml(g.id)}">${t("rumors.restore")}</button>
            </div>`
            )
            .join("")
        : `<p style="font-style:italic; color:var(--ink-muted); text-align:center; padding:22px;">${t("rumors.gossipEmpty")}</p>`;
    }

    this.backdropEl.innerHTML = `
      <div class="rumors-modal" role="dialog" aria-modal="true" aria-label="Village Rumors for ${escapeHtml(p.name)}">
        <button type="button" class="close-x piece-sheet-close" id="rum-close-btn" aria-label="Close">✕</button>
        <div class="rumors-tabs">
          <button type="button" class="rumor-tab ${this.tab === "pending" ? "is-active" : ""}" data-tab="pending">
            ${t("rumors.tabPending", { count: rumors.length })}
          </button>
          <button type="button" class="rumor-tab ${this.tab === "gossip" ? "is-active" : ""}" data-tab="gossip">
            ${t("rumors.tabGossip", { count: gossip.length })}
          </button>
        </div>
        ${bodyHtml}
      </div>
    `;

    this.bindHandlers(p, rumors);
  }

  bindHandlers(p, rumors) {
    this.backdropEl.querySelector("#rum-close-btn")?.addEventListener("click", () => this.close());
    this.backdropEl.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.tab = btn.dataset.tab;
        audio.playClick();
        this.render();
      });
    });

    this.backdropEl.querySelector("#rum-research-more")?.addEventListener("click", () => this.runResearch(p));

    this.backdropEl.querySelectorAll("[data-pick-rumor]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.selectedIdx = Number(btn.dataset.pickRumor);
        audio.playClick();
        this.render();
      });
    });

    this.backdropEl.querySelectorAll("[data-restore-gossip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        store.restoreGossipToRumor(p.id, btn.dataset.restoreGossip);
        this.tab = "pending";
        this.selectedIdx = 0;
        audio.playClick();
        this.onDataChanged?.(p.id);
        this.render();
      });
    });

    const cur = rumors[this.selectedIdx];
    if (!cur) return;

    this.backdropEl.querySelector("#rum-verify-btn")?.addEventListener("click", () => {
      audio.playParchment();
      this.openCloudOfThought(p, cur);
    });

    this.backdropEl.querySelector("#rum-true-btn")?.addEventListener("click", () => {
      const newly = store.confirmRumorTrue(p.id, cur.id);
      audio.playStamp();
      this.onNotify?.(t("rumors.movedClue", { name: p.name }));
      if (newly.length) this.onAchievements?.(newly);
      this.onDataChanged?.(p.id);
      this.render();
    });

    this.backdropEl.querySelector("#rum-false-btn")?.addEventListener("click", () => {
      store.dismissRumorToGossip(p.id, cur.id);
      audio.playClick();
      this.onNotify?.(t("rumors.movedGossip"));
      this.onDataChanged?.(p.id);
      this.render();
    });
  }

  openCloudOfThought(piece, rumor) {
    this.closeCloud();
    const dims = [piece.height, piece.width, piece.depth].filter(Boolean).join(" × ");
    const mousePart = piece.mouseOwl && piece.mouseOwl !== "None"
      ? t("cloud.mouseHint", { mo: piece.mouseOwl, loc: piece.mouseOwlLocation || "—" })
      : "";
    const authHint = t("cloud.authHint", {
      manufacturer: piece.manufacturer || "—",
      year: piece.yearIntroducedRaw || "—",
      dims: dims || "—",
      mouse: mousePart,
    });

    this.cloudEl = document.createElement("div");
    this.cloudEl.className = "modal-backdrop is-cloud-layer";
    this.cloudEl.addEventListener("click", (e) => {
      if (e.target === this.cloudEl) this.closeCloud();
    });

    this.cloudEl.innerHTML = `
      <div class="cloud-thought-card" role="dialog" aria-modal="true" aria-label="${t("cloud.title")}">
        <div class="cloud-title-row">
          <h3 class="cloud-title">${icon("thought-bubble")} ${t("cloud.title")}</h3>
          <button type="button" class="close-x" id="cloud-close-btn" aria-label="Close">✕</button>
        </div>
        <div style="font-family:var(--font-calligraphy); font-size:1.05rem; color:var(--ink-secondary);">
          ${t("cloud.subtitle", { marketplace: `<span class="speech-kingdom">${escapeHtml(rumor.marketplace)}</span>`, piece: `<strong>${escapeHtml(piece.name)}</strong>` })}
        </div>

        <div class="cloud-portal-box">
          <div class="piece-prose-label">${t("cloud.queryLabel")}</div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <div class="cloud-query-chip" style="flex:1;">${escapeHtml(rumor.query)}</div>
            <button type="button" class="parchment-btn" id="cloud-copy-btn">${t("cloud.copyBtn")}</button>
          </div>
          <div class="cloud-checklist">${icon("magnifying-glass", "is-sm")} ${escapeHtml(authHint)}</div>
          <div style="font-size:0.8rem; color:var(--ink-muted); font-style:italic;">${t("cloud.iframeNote")}</div>
          <button type="button" class="verify-big-btn" id="cloud-open-win-btn">
            ${icon("world")} ${t("cloud.openPortal", { marketplace: escapeHtml(rumor.marketplace) })}
          </button>
        </div>

        <div class="cloud-inputs">
          <div class="form-field">
            <label for="cloud-url">${t("cloud.urlLabel")}</label>
            <input id="cloud-url" type="url" value="${rumor.live ? escapeHtml(rumor.url) : ""}" placeholder="https://…" />
          </div>
          <div class="form-field">
            <label for="cloud-price">${t("cloud.priceLabel")}</label>
            <input id="cloud-price" type="text" placeholder="e.g. £42" />
          </div>
        </div>
        <div class="form-field" style="margin-top:8px;">
          <label for="cloud-note">${t("cloud.noteLabel")}</label>
          <input id="cloud-note" type="text" placeholder="Mint with box, seller notes…" />
        </div>

        <div class="decision-pair" style="margin-top:14px;">
          <button type="button" class="decision-btn is-true" id="cloud-true-btn">${icon("check-mark", "is-sm")} ${t("rumors.thisIsTrue")}</button>
          <button type="button" class="decision-btn is-false" id="cloud-false-btn">${icon("cancel", "is-sm")} ${t("rumors.notThere")}</button>
        </div>
      </div>
    `;

    this.modalRoot.appendChild(this.cloudEl);

    this.cloudEl.querySelector("#cloud-close-btn")?.addEventListener("click", () => this.closeCloud());
    this.cloudEl.querySelector("#cloud-copy-btn")?.addEventListener("click", () => {
      navigator.clipboard?.writeText(rumor.query).catch(() => {});
      this.onNotify?.(t("cloud.copied"));
    });
    this.cloudEl.querySelector("#cloud-open-win-btn")?.addEventListener("click", () => {
      const ww = Math.min(1000, Math.round(window.screen.availWidth * 0.56));
      const wh = Math.min(760, Math.round(window.screen.availHeight * 0.8));
      const left = Math.max(0, window.screen.availWidth - ww - 20);
      window.open(rumor.url, "dw_marketplace_portal", `width=${ww},height=${wh},left=${left},top=60,noopener,noreferrer`);
    });
    this.cloudEl.querySelector("#cloud-true-btn")?.addEventListener("click", () => {
      const overrides = {
        url: this.cloudEl.querySelector("#cloud-url")?.value || "",
        price: this.cloudEl.querySelector("#cloud-price")?.value || "",
        note: this.cloudEl.querySelector("#cloud-note")?.value || "",
      };
      const newly = store.confirmRumorTrue(piece.id, rumor.id, overrides);
      audio.playStamp();
      this.onNotify?.(t("rumors.movedClue", { name: piece.name }));
      if (newly.length) this.onAchievements?.(newly);
      this.onDataChanged?.(piece.id);
      this.closeCloud();
      this.render();
    });
    this.cloudEl.querySelector("#cloud-false-btn")?.addEventListener("click", () => {
      store.dismissRumorToGossip(piece.id, rumor.id);
      audio.playClick();
      this.onNotify?.(t("rumors.movedGossip"));
      this.onDataChanged?.(piece.id);
      this.closeCloud();
      this.render();
    });
  }
}
