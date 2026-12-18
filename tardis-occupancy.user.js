// ==UserScript==
// @name         42 Tardis - Occupation des postes
// @namespace    https://intra.42.tech/
// @version      0.1.0
// @description  Affiche l'occupation des clusters (libres / occupes / %) et le plan SVG des postes via Tardis
// @match        https://intra.42.tech/*
// @downloadURL  https://raw.githubusercontent.com/matcha-0x2A/42addons/main/tardis-occupancy.user.js
// @updateURL    https://raw.githubusercontent.com/matcha-0x2A/42addons/main/tardis-occupancy.user.js
// @grant        none
// ==/UserScript==

(function () {
  "use strict";

  const GROXY = "https://groxy.prod.42.tech/tardis";
  const STORAGE_CAMPUS = "tardis_occ_campus";
  const STORAGE_OPEN = "tardis_occ_open";
  const REFRESH_MS = 60_000;

  let campus = localStorage.getItem(STORAGE_CAMPUS) || "marseille";
  let isOpen = localStorage.getItem(STORAGE_OPEN) === "1";
  let selectedCluster = null;
  let isExpanded = false;
  let highlightedHost = null;
  let cachedLayouts = null;
  let lastPresence = null;
  let lastUpdated = null;
  let liveSource = null;
  let liveStatus = "";
  const liveSeatsByCluster = {};

  async function apiGet(path) {
    const res = await fetch(`${GROXY}${path}`, { credentials: "include" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} sur ${path}`);
    }
    return res.json();
  }

  function colorForRatio(ratio) {
    if (ratio < 0.6) return "#22c55e";
    if (ratio < 0.85) return "#f59e0b";
    return "#ef4444";
  }

  function injectStyles() {
    if (document.getElementById("tardis-occ-styles")) return;
    const style = document.createElement("style");
    style.id = "tardis-occ-styles";
    style.textContent = `
      #tardis-occ-root {
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 99999;
        font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
        color: #e5e7eb;
      }
      #tardis-occ-pill {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        background: #111827;
        color: #f9fafb;
        border: 1px solid #374151;
        border-radius: 999px;
        padding: 8px 14px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
      }
      #tardis-occ-pill:hover {
        border-color: #6b7280;
      }
      #tardis-occ-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: #6b7280;
      }
      #tardis-occ-panel {
        width: 460px;
        max-width: calc(100vw - 32px);
        max-height: 82vh;
        overflow-y: auto;
        background: #111827;
        border: 1px solid #374151;
        border-radius: 12px;
        padding: 14px;
        margin-bottom: 10px;
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
        display: none;
      }
      #tardis-occ-panel.expanded {
        width: min(820px, 92vw);
        max-height: 88vh;
      }
      #tardis-occ-panel.open {
        display: block;
      }
      .tardis-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
      }
      .tardis-title {
        font-size: 14px;
        font-weight: 700;
        color: #f9fafb;
      }
      .tardis-controls {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .tardis-btn {
        background: #1f2937;
        color: #e5e7eb;
        border: 1px solid #374151;
        border-radius: 6px;
        padding: 4px 8px;
        font-size: 12px;
        cursor: pointer;
      }
      .tardis-btn:hover {
        background: #374151;
      }
      .tardis-input {
        background: #1f2937;
        color: #f9fafb;
        border: 1px solid #374151;
        border-radius: 6px;
        padding: 5px 8px;
        font-size: 12px;
        outline: none;
      }
      .tardis-input:focus {
        border-color: #60a5fa;
      }
      .tardis-card {
        background: #1f2937;
        border: 1px solid #374151;
        border-radius: 8px;
        padding: 10px;
        margin-bottom: 8px;
        cursor: pointer;
        transition: border-color 0.15s;
      }
      .tardis-card:hover, .tardis-card.active {
        border-color: #60a5fa;
      }
      .tardis-card-top {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        margin-bottom: 6px;
        font-size: 13px;
      }
      .tardis-bar-bg {
        width: 100%;
        height: 7px;
        background: #374151;
        border-radius: 999px;
        overflow: hidden;
      }
      .tardis-bar-fill {
        height: 100%;
        border-radius: 999px;
        transition: width 0.25s ease;
      }
      .tardis-sub {
        display: flex;
        justify-content: space-between;
        font-size: 11px;
        color: #9ca3af;
        margin-top: 5px;
      }
      .tardis-search {
        display: flex;
        gap: 6px;
        margin-top: 10px;
      }
      .tardis-search input {
        flex: 1;
      }
      #tardis-occ-search-res {
        font-size: 12px;
        color: #d1d5db;
        margin-top: 6px;
        min-height: 16px;
      }
      #tardis-occ-map {
        margin-top: 10px;
        background: #0b1220;
        border: 1px solid #374151;
        border-radius: 8px;
        padding: 10px;
        max-height: 46vh;
        overflow-y: auto;
      }
      #tardis-occ-panel.expanded #tardis-occ-map {
        max-height: 58vh;
      }
      .tardis-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
        gap: 6px 14px;
      }
      .tardis-row {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 3px 0;
      }
      .tardis-row-lbl {
        width: 32px;
        font-size: 12px;
        font-weight: 700;
        color: #9ca3af;
        text-align: right;
        flex-shrink: 0;
      }
      .tardis-seats {
        display: flex;
        gap: 5px;
        flex-wrap: wrap;
      }
      .tardis-seat {
        min-width: 32px;
        height: 28px;
        padding: 0 5px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 600;
        background: rgba(59, 130, 246, 0.22);
        border: 1px solid rgba(147, 197, 253, 0.55);
        color: #dbeafe;
        user-select: none;
      }
      .tardis-seat.free {
        background: rgba(34, 197, 94, 0.2);
        border-color: rgba(74, 222, 128, 0.65);
        color: #dcfce7;
      }
      .tardis-seat.occupied {
        background: rgba(239, 68, 68, 0.25);
        border-color: rgba(248, 113, 113, 0.7);
        color: #fee2e2;
      }
      .tardis-seat.highlight {
        background: #f59e0b;
        border-color: #fde68a;
        color: #111827;
        font-weight: 800;
      }
      .tardis-legend {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        font-size: 11px;
        color: #9ca3af;
        margin-bottom: 8px;
      }
      .tardis-legend-dot {
        display: inline-block;
        width: 9px;
        height: 9px;
        border-radius: 3px;
        margin-right: 4px;
        vertical-align: middle;
      }
      .tardis-meta {
        margin-top: 8px;
        font-size: 11px;
        color: #9ca3af;
        display: flex;
        justify-content: space-between;
      }
    `;
    document.head.appendChild(style);
  }

  function parseHost(host) {
    const m = /^c(\d+)r(\d+)s(\d+)$/i.exec(host || "");
    if (!m) return null;
    return {
      cluster: Number(m[1]),
      row: Number(m[2]),
      seat: Number(m[3]),
    };
  }

  function closeLiveStream() {
    if (liveSource) {
      liveSource.close();
      liveSource = null;
    }
    liveStatus = "";
  }

  function openLiveStream(clusterId) {
    closeLiveStream();
    if (!clusterId || !isOpen) return;
    liveStatus = "Connexion au flux live...";
    const url = `${GROXY}/campuses/${encodeURIComponent(campus)}/live?cluster=${encodeURIComponent(clusterId)}`;
    const es = new EventSource(url, { withCredentials: true });
    liveSource = es;

    es.onopen = () => {
      liveStatus = "Flux live actif";
      render();
    };

    es.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === "snapshot" && msg.seats) {
          liveSeatsByCluster[clusterId] = msg.seats;
          liveStatus = "Flux live actif";
          render();
        } else if (msg.host || msg.seat) {
          const host = msg.host || msg.seat;
          if (!liveSeatsByCluster[clusterId]) liveSeatsByCluster[clusterId] = {};
          if (msg.state === "on") {
            liveSeatsByCluster[clusterId][host] = msg;
          } else {
            delete liveSeatsByCluster[clusterId][host];
          }
          render();
        }
      } catch (_) {
        // ignore non-JSON keepalive messages
      }
    };

    es.onerror = () => {
      if (liveSource === es) {
        liveStatus = "Flux live indisponible";
        render();
      }
    };
  }

  function buildClusterGrid(clusterId, layout) {
    if (!layout || !Array.isArray(layout.seats) || layout.seats.length === 0) {
      return `<div style="font-size:12px;color:#9ca3af;">Aucun plan disponible pour ${clusterId}.</div>`;
    }

    const liveSeats = liveSeatsByCluster[clusterId] || null;
    const rowsMap = new Map();
    for (const s of layout.seats) {
      const parsed = parseHost(s.host);
      const rowKey = parsed ? parsed.row : 0;
      const seatNum = parsed ? parsed.seat : 0;
      if (!rowsMap.has(rowKey)) rowsMap.set(rowKey, []);
      rowsMap.get(rowKey).push({
        host: s.host || s.id,
        seatLabel: parsed ? `s${parsed.seat}` : (s.host || s.id),
        seatNum,
      });
    }

    const rowKeys = Array.from(rowsMap.keys()).sort((a, b) => a - b);
    const rowsHtml = rowKeys
      .map((rk) => {
        const seats = rowsMap.get(rk).sort((a, b) => a.seatNum - b.seatNum);
        const seatsHtml = seats
          .map((s) => {
            const liveInfo = liveSeats ? liveSeats[s.host] : null;
            const isOccupied = Boolean(liveInfo && liveInfo.state === "on");
            const username = liveInfo?.user?.username || liveInfo?.user?.id || "";
            const isHighlighted =
              highlightedHost && s.host.toLowerCase() === highlightedHost.toLowerCase();

            let stateCls = "";
            if (isHighlighted) {
              stateCls = " highlight";
            } else if (liveSeats) {
              stateCls = isOccupied ? " occupied" : " free";
            }

            const tooltip = username ? `${s.host} - ${username}` : s.host;
            return `<span class="tardis-seat${stateCls}" title="${tooltip}">${s.seatLabel}</span>`;
          })
          .join("");
        const rowLbl = rk > 0 ? `r${rk}` : "?";
        return `
          <div class="tardis-row">
            <span class="tardis-row-lbl">${rowLbl}</span>
            <div class="tardis-seats">${seatsHtml}</div>
          </div>
        `;
      })
      .join("");

    const statusBadge = liveStatus ? ` - ${liveStatus}` : "";
    const legendHtml = liveSeats
      ? `
        <div class="tardis-legend">
          <span><i class="tardis-legend-dot" style="background:#22c55e;"></i>Libre</span>
          <span><i class="tardis-legend-dot" style="background:#ef4444;"></i>Occupe</span>
          <span><i class="tardis-legend-dot" style="background:#f59e0b;"></i>Recherche</span>
        </div>
      `
      : "";

    return `
      <div style="font-size:12px;color:#9ca3af;margin-bottom:6px;">
        Plan ${clusterId.toUpperCase()} (${layout.seats.length} postes${statusBadge})
      </div>
      ${legendHtml}
      <div class="tardis-grid">${rowsHtml}</div>
    `;
  }

  function render() {
    const pillText = document.getElementById("tardis-occ-pill-text");
    const pillDot = document.getElementById("tardis-occ-dot");
    const listEl = document.getElementById("tardis-occ-list");
    const mapEl = document.getElementById("tardis-occ-map");
    const metaEl = document.getElementById("tardis-occ-meta");

    if (!lastPresence || !cachedLayouts) return;

    const countsById = new Map();
    if (Array.isArray(lastPresence.clusters)) {
      for (const c of lastPresence.clusters) {
        countsById.set(c.id, Number(c.occupied) || 0);
      }
    }

    const clusterIds = Array.from(
      new Set([...Object.keys(cachedLayouts), ...countsById.keys()])
    ).sort();

    let totalSeats = 0;
    let totalOccupied = 0;

    const cardsHtml = clusterIds
      .map((cid) => {
        const total = cachedLayouts[cid]?.seats?.length || 0;
        const occupied = countsById.get(cid) || 0;
        const free = Math.max(0, total - occupied);
        const ratio = total > 0 ? occupied / total : 0;
        const pct = Math.round(ratio * 100);
        const color = colorForRatio(ratio);

        totalSeats += total;
        totalOccupied += occupied;

        const activeCls = selectedCluster === cid ? " active" : "";
        return `
          <div class="tardis-card${activeCls}" data-cluster="${cid}">
            <div class="tardis-card-top">
              <strong>${cid.toUpperCase()}</strong>
              <span><strong>${free}</strong> / ${total} libres</span>
            </div>
            <div class="tardis-bar-bg">
              <div class="tardis-bar-fill" style="width:${pct}%;background:${color};"></div>
            </div>
            <div class="tardis-sub">
              <span>${occupied} occupes</span>
              <span>${pct}% rempli</span>
            </div>
          </div>
        `;
      })
      .join("");

    const totalFree = Math.max(0, totalSeats - totalOccupied);
    const totalRatio = totalSeats > 0 ? totalOccupied / totalSeats : 0;
    const totalPct = Math.round(totalRatio * 100);
    const totalColor = colorForRatio(totalRatio);

    pillText.textContent =
      totalSeats > 0
        ? `Postes : ${totalFree}/${totalSeats} libres (${totalPct}%)`
        : "Postes : aucune donnee";
    pillDot.style.background = totalColor;

    listEl.innerHTML =
      cardsHtml || `<div style="font-size:12px;color:#9ca3af;">Aucun cluster trouve pour "${campus}".</div>`;

    listEl.querySelectorAll(".tardis-card").forEach((card) => {
      card.addEventListener("click", () => {
        const cid = card.getAttribute("data-cluster");
        selectedCluster = selectedCluster === cid ? null : cid;
        if (selectedCluster) {
          openLiveStream(selectedCluster);
        } else {
          closeLiveStream();
        }
        render();
      });
    });

    if (selectedCluster && cachedLayouts[selectedCluster]) {
      mapEl.style.display = "block";
      mapEl.innerHTML = buildClusterGrid(selectedCluster, cachedLayouts[selectedCluster]);
    } else {
      mapEl.style.display = "none";
      mapEl.innerHTML = "";
    }

    const timeStr = lastUpdated
      ? lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      : "-";
    metaEl.innerHTML = `<span>Campus: ${campus}</span><span>MAJ: ${timeStr}</span>`;
  }

  async function refresh(forceLayouts = false) {
    const pillText = document.getElementById("tardis-occ-pill-text");
    try {
      const [presence, layouts] = await Promise.all([
        apiGet(`/campuses/${encodeURIComponent(campus)}/presence`),
        forceLayouts || !cachedLayouts
          ? apiGet(`/campuses/${encodeURIComponent(campus)}/layouts`)
          : Promise.resolve(cachedLayouts),
      ]);
      lastPresence = presence;
      cachedLayouts = layouts;
      lastUpdated = new Date();
      render();
    } catch (err) {
      if (pillText) pillText.textContent = `Tardis erreur (${err.message})`;
    }
  }

  async function searchLogin() {
    const input = document.getElementById("tardis-occ-login");
    const resEl = document.getElementById("tardis-occ-search-res");
    const login = (input.value || "").trim().toLowerCase();
    if (!login) {
      resEl.textContent = "";
      return;
    }
    resEl.textContent = "Recherche...";
    try {
      const data = await apiGet(`/campuses/${encodeURIComponent(campus)}/presence/${encodeURIComponent(login)}`);
      if (!data) {
        highlightedHost = null;
        resEl.textContent = `${login} : hors ligne / non detecte`;
      } else {
        const label = data.host || data.seat || data.clusterId || JSON.stringify(data);
        highlightedHost = data.host || null;
        const parsed = parseHost(highlightedHost);
        if (parsed && cachedLayouts?.[`c${parsed.cluster}`]) {
          selectedCluster = `c${parsed.cluster}`;
          openLiveStream(selectedCluster);
        }
        resEl.textContent = `${login} -> ${label}`;
      }
      render();
    } catch (err) {
      resEl.textContent = `Erreur : ${err.message}`;
    }
  }

  function mount() {
    if (document.getElementById("tardis-occ-root")) return;
    injectStyles();

    const root = document.createElement("div");
    root.id = "tardis-occ-root";
    root.innerHTML = `
      <div id="tardis-occ-panel" class="${isOpen ? "open" : ""}">
        <div class="tardis-hdr">
          <span class="tardis-title">Occupation des postes</span>
          <div class="tardis-controls">
            <input id="tardis-occ-campus" class="tardis-input" style="width:86px;" value="${campus}" title="ID du campus" />
            <button id="tardis-occ-expand" class="tardis-btn" title="Agrandir / Reduire">[]</button>
            <button id="tardis-occ-refresh" class="tardis-btn" title="Rafraichir">MAJ</button>
            <button id="tardis-occ-close" class="tardis-btn" title="Fermer">x</button>
          </div>
        </div>
        <div id="tardis-occ-list">Chargement...</div>
        <div id="tardis-occ-map" style="display:none;"></div>
        <div class="tardis-search">
          <input id="tardis-occ-login" class="tardis-input" placeholder="Chercher un login..." />
          <button id="tardis-occ-find" class="tardis-btn">OK</button>
        </div>
        <div id="tardis-occ-search-res"></div>
        <div id="tardis-occ-meta" class="tardis-meta"></div>
      </div>
      <div style="text-align:right;">
        <button id="tardis-occ-pill" type="button">
          <span id="tardis-occ-dot"></span>
          <span id="tardis-occ-pill-text">Postes : chargement...</span>
        </button>
      </div>
    `;
    document.body.appendChild(root);

    const panel = document.getElementById("tardis-occ-panel");
    const toggle = (open) => {
      isOpen = open;
      localStorage.setItem(STORAGE_OPEN, isOpen ? "1" : "0");
      panel.classList.toggle("open", isOpen);
      if (isOpen && selectedCluster) {
        openLiveStream(selectedCluster);
      } else if (!isOpen) {
        closeLiveStream();
      }
    };

    document.getElementById("tardis-occ-pill").addEventListener("click", () => toggle(!isOpen));
    document.getElementById("tardis-occ-close").addEventListener("click", () => toggle(false));
    document.getElementById("tardis-occ-expand").addEventListener("click", () => {
      isExpanded = !isExpanded;
      panel.classList.toggle("expanded", isExpanded);
    });
    document.getElementById("tardis-occ-refresh").addEventListener("click", () => refresh(true));

    document.getElementById("tardis-occ-campus").addEventListener("change", (e) => {
      const val = (e.target.value || "").trim().toLowerCase();
      if (!val) return;
      campus = val;
      selectedCluster = null;
      cachedLayouts = null;
      closeLiveStream();
      localStorage.setItem(STORAGE_CAMPUS, campus);
      refresh(true);
    });

    document.getElementById("tardis-occ-find").addEventListener("click", searchLogin);
    document.getElementById("tardis-occ-login").addEventListener("keydown", (e) => {
      if (e.key === "Enter") searchLogin();
    });

    refresh(true);
    setInterval(() => {
      if (document.visibilityState === "visible") {
        refresh(false);
      }
    }, REFRESH_MS);
  }

  mount();
})();
