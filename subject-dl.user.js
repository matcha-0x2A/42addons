// ==UserScript==
// @name         42 Subject - View & Download (PDF)
// @namespace    https://intra.42.tech/
// @version      0.1.1
// @description  Ajoute les boutons Voir et Telecharger le sujet PDF sur les pages projet de intra.42.tech (meme verrouille)
// @match        https://intra.42.tech/*
// @downloadURL  https://raw.githubusercontent.com/matcha-0x2A/42addons/main/subject-dl.user.js
// @updateURL    https://raw.githubusercontent.com/matcha-0x2A/42addons/main/subject-dl.user.js
// @grant        none
// ==/UserScript==

(function () {
  "use strict";

  const GROXY_ADV = "https://groxy.prod.42.tech/adventure";
  const STORAGE_LANG = "subject_dl_lang";
  const WRAPPER_ID = "subject-dl-inline-bar";
  const STYLE_ID = "subject-dl-styles";

  let currentLang = localStorage.getItem(STORAGE_LANG) || "en";
  let lastProjectId = null;
  let injectTimer = null;

  function extractProjectId() {
    const { pathname, search } = window.location;
    const params = new URLSearchParams(search);
    const fromQuery = params.get("project") || params.get("projectId");
    if (fromQuery) return decodeURIComponent(fromQuery);

    const patterns = [
      /\/projects?\/([^/?#]+)/i,
    ];
    for (const re of patterns) {
      const m = pathname.match(re);
      if (m && m[1] && m[1] !== "new" && m[1] !== "search") {
        return decodeURIComponent(m[1]);
      }
    }
    return null;
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${WRAPPER_ID} {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        margin: 12px 0;
        padding: 10px 12px;
        background: #0f172a;
        border: 1px solid #334155;
        border-radius: 10px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        z-index: 9999;
      }
      #${WRAPPER_ID} .sdl-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 7px 13px;
        border: none;
        border-radius: 7px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        color: #0f172a;
        transition: opacity 0.15s ease, transform 0.1s ease;
      }
      #${WRAPPER_ID} .sdl-btn:hover:not(:disabled) {
        opacity: 0.9;
        transform: translateY(-1px);
      }
      #${WRAPPER_ID} .sdl-btn:disabled {
        opacity: 0.65;
        cursor: wait;
      }
      #${WRAPPER_ID} .sdl-view {
        background: #38bdf8;
      }
      #${WRAPPER_ID} .sdl-dl {
        background: #00babc;
      }
      #${WRAPPER_ID} .sdl-err {
        background: #ef4444 !important;
        color: #fff !important;
      }
      #${WRAPPER_ID} .sdl-lang {
        background: #1e293b;
        color: #e2e8f0;
        border: 1px solid #475569;
        border-radius: 7px;
        padding: 6px 8px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
    `;
    document.head.appendChild(style);
  }

  function findPdfUrl(obj, depth = 0) {
    if (!obj || depth > 5) return null;
    if (typeof obj === "string") {
      if (/^https?:\/\/.+\.pdf(\?.*)?$/i.test(obj) || obj.startsWith("https://") && obj.includes("subject")) {
        return obj;
      }
      return null;
    }
    if (Array.isArray(obj)) {
      for (const item of obj) {
        const hit = findPdfUrl(item, depth + 1);
        if (hit) return hit;
      }
      return null;
    }
    if (typeof obj === "object") {
      for (const key of ["url", "pdf_url", "pdfUrl", "signed_url", "signedUrl", "file", "href"]) {
        if (typeof obj[key] === "string" && obj[key].startsWith("http")) {
          return obj[key];
        }
      }
      for (const val of Object.values(obj)) {
        const hit = findPdfUrl(val, depth + 1);
        if (hit) return hit;
      }
    }
    return null;
  }

  async function resolveProjectMeta(projectId) {
    const res = await fetch(`${GROXY_ADV}/projects/${encodeURIComponent(projectId)}`, {
      credentials: "include",
    });
    if (!res.ok) {
      return { name: projectId, version: 1 };
    }
    const data = await res.json();
    const name = data.name || data.title || data.slug || projectId;
    let version = data.latest_version || data.current_version || data.version;
    if (!version && Array.isArray(data.versions) && data.versions.length > 0) {
      const last = data.versions[data.versions.length - 1];
      version = typeof last === "object" ? (last.version || last.number || last.id || 1) : last;
    }
    return { name, version: version || 1 };
  }

  async function fetchSubjectPayload(projectId, version, lang) {
    const langs = lang === "fr" ? ["fr", "en"] : ["en", "fr"];
    let lastStatus = 0;

    for (const l of langs) {
      const url = `${GROXY_ADV}/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(version)}/subject/${encodeURIComponent(l)}`;
      const res = await fetch(url, { credentials: "include" });
      lastStatus = res.status;
      if (!res.ok) continue;

      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("application/pdf") || ct.includes("octet-stream")) {
        const blob = await res.blob();
        return { kind: "pdf-blob", blob, url };
      }
      if (ct.includes("application/json")) {
        const json = await res.json();
        const pdfUrl = findPdfUrl(json);
        if (pdfUrl) return { kind: "pdf-url", url: pdfUrl };
        const md = json.content || json.markdown || (json.data && json.data.content);
        if (md) return { kind: "markdown", text: md, title: json.title || json.name };
        return { kind: "json", data: json, url };
      }

      const text = await res.text();
      if (text.startsWith("%PDF")) {
        return { kind: "pdf-blob", blob: new Blob([text], { type: "application/pdf" }), url };
      }
      return { kind: "markdown", text, title: projectId };
    }

    if (lastStatus === 403) {
      throw new Error("LOCKED_403");
    }
    throw new Error(`HTTP ${lastStatus || 404}`);
  }

  function triggerDownload(blob, filename) {
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  }

  function openMarkdownTab(title, content) {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
      <style>body{font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:40px auto;padding:0 24px;line-height:1.6;color:#0f172a;background:#f8fafc;}
      pre{background:#1e293b;color:#f8fafc;padding:16px;border-radius:8px;overflow-x:auto;}
      h1{border-bottom:2px solid #00babc;padding-bottom:8px;}</style></head>
      <body><h1>${title}</h1><pre style="white-space:pre-wrap;background:transparent;color:inherit;padding:0;">${content.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]))}</pre></body></html>`;
    const blobUrl = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    window.open(blobUrl, "_blank");
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  }

  async function handleAction(mode, projectId, btn) {
    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.classList.remove("sdl-err");
    btn.innerHTML = mode === "view" ? "<span>⏳</span><span>Ouverture...</span>" : "<span>⏳</span><span>Telechargement...</span>";

    try {
      const meta = await resolveProjectMeta(projectId);
      const safeName = (meta.name || projectId).replace(/[^a-zA-Z0-9_-]+/g, "_").toLowerCase();
      const payload = await fetchSubjectPayload(projectId, meta.version, currentLang);

      if (mode === "view") {
        if (payload.kind === "pdf-url") {
          window.open(payload.url, "_blank");
        } else if (payload.kind === "pdf-blob") {
          const blobUrl = URL.createObjectURL(payload.blob);
          window.open(blobUrl, "_blank");
          setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
        } else if (payload.kind === "markdown") {
          openMarkdownTab(payload.title || meta.name, payload.text);
        } else {
          window.open(payload.url, "_blank");
        }
      } else {
        if (payload.kind === "pdf-blob") {
          triggerDownload(payload.blob, `${safeName}.pdf`);
        } else if (payload.kind === "pdf-url") {
          const r = await fetch(payload.url);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          triggerDownload(await r.blob(), `${safeName}.pdf`);
        } else if (payload.kind === "markdown") {
          triggerDownload(new Blob([payload.text], { type: "text/markdown;charset=utf-8" }), `${safeName}.md`);
        } else {
          triggerDownload(new Blob([JSON.stringify(payload.data, null, 2)], { type: "application/json" }), `${safeName}.json`);
        }
      }

      btn.innerHTML = origHtml;
      btn.disabled = false;
    } catch (err) {
      console.warn("[42 Subject DL]", err);
      btn.classList.add("sdl-err");
      if (err.message === "LOCKED_403") {
        btn.innerHTML = "<span>🔒</span><span>Projet verrouille (403)</span>";
      } else {
        btn.innerHTML = `<span>❌</span><span>Erreur (${err.message})</span>`;
      }
      setTimeout(() => {
        btn.classList.remove("sdl-err");
        btn.innerHTML = origHtml;
        btn.disabled = false;
      }, 2500);
    }
  }

  function findMountTarget() {
    return (
      document.querySelector('[data-testid*="subject"], [class*="subject" i], iframe[src*="pdf"], embed[type*="pdf"]') ||
      document.querySelector('main h1, main header, main section, main')
    );
  }

  function ensureBar() {
    const projectId = extractProjectId();
    const existing = document.getElementById(WRAPPER_ID);

    if (!projectId) {
      if (existing) existing.remove();
      lastProjectId = null;
      return;
    }

    if (existing && existing.dataset.projectId === projectId && existing.isConnected) {
      return;
    }

    if (existing) existing.remove();
    const target = findMountTarget();
    if (!target || !target.parentNode) return;

    injectStyles();
    lastProjectId = projectId;

    const bar = document.createElement("div");
    bar.id = WRAPPER_ID;
    bar.dataset.projectId = projectId;
    bar.innerHTML = `
      <button type="button" class="sdl-btn sdl-view" title="Ouvrir le sujet dans un nouvel onglet">
        <span>👁️</span><span>Voir le sujet (PDF)</span>
      </button>
      <button type="button" class="sdl-btn sdl-dl" title="Telecharger le sujet PDF">
        <span>📥</span><span>Telecharger le PDF</span>
      </button>
      <select class="sdl-lang" title="Langue du sujet">
        <option value="en"${currentLang === "en" ? " selected" : ""}>EN</option>
        <option value="fr"${currentLang === "fr" ? " selected" : ""}>FR</option>
      </select>
    `;

    const viewBtn = bar.querySelector(".sdl-view");
    const dlBtn = bar.querySelector(".sdl-dl");
    const langSel = bar.querySelector(".sdl-lang");

    viewBtn.addEventListener("click", () => handleAction("view", projectId, viewBtn));
    dlBtn.addEventListener("click", () => handleAction("dl", projectId, dlBtn));
    langSel.addEventListener("change", () => {
      currentLang = langSel.value;
      localStorage.setItem(STORAGE_LANG, currentLang);
    });

    if (target.tagName === "MAIN") {
      target.prepend(bar);
    } else if (target.nextSibling) {
      target.parentNode.insertBefore(bar, target.nextSibling);
    } else {
      target.parentNode.appendChild(bar);
    }
  }

  function scheduleCheck() {
    clearTimeout(injectTimer);
    injectTimer = setTimeout(ensureBar, 200);
  }

  const origPush = history.pushState;
  history.pushState = function () {
    const r = origPush.apply(this, arguments);
    scheduleCheck();
    return r;
  };
  const origReplace = history.replaceState;
  history.replaceState = function () {
    const r = origReplace.apply(this, arguments);
    scheduleCheck();
    return r;
  };
  window.addEventListener("popstate", scheduleCheck);

  const observer = new MutationObserver(scheduleCheck);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  scheduleCheck();
})();
