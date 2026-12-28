import * as pdfjsLib from "/static/pdfjs/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/static/pdfjs/pdf.worker.min.mjs";

const ZOOM_MIN = 0.4;
const ZOOM_MAX = 3.0;
const ZOOM_STEP = 0.15;
const VIEWER_PADDING_X = 48;

const elements = {
  docTitle: document.getElementById("doc-title"),
  emptyDocName: document.getElementById("empty-doc-name"),
  statusBadge: document.getElementById("status-badge"),
  statusText: document.getElementById("status-text"),
  pageIndicator: document.getElementById("page-indicator"),
  toolbar: document.querySelector('[role="toolbar"]'),
  zoomOut: document.getElementById("zoom-out"),
  zoomReset: document.getElementById("zoom-reset"),
  zoomIn: document.getElementById("zoom-in"),
  fitWidth: document.getElementById("fit-width"),
  recompileBtn: document.getElementById("recompile-btn"),
  exportLink: document.getElementById("export-link"),
  viewer: document.getElementById("viewer"),
  emptyState: document.getElementById("empty-state"),
  pages: document.getElementById("pages"),
  errorBanner: document.getElementById("error-banner"),
  errorSummary: document.getElementById("error-summary"),
  errorToggle: document.getElementById("error-toggle"),
  errorCopy: document.getElementById("error-copy"),
  errorDismiss: document.getElementById("error-dismiss"),
  errorBody: document.getElementById("error-body"),
  errorLog: document.getElementById("error-log").querySelector("code"),
  announcer: document.getElementById("live-announcer"),
};

const state = {
  pdfDoc: null,
  scale: 1.0,
  fitWidth: true,
  renderToken: 0,
  lastLog: "",
  errorExpanded: true,
  hasPdf: false,
  resizeTimer: null,
  scrollRaf: null,
  currentBaseWidth: 595.28, // A4 pt fallback until first page loads
};

function announce(message) {
  elements.announcer.textContent = "";
  requestAnimationFrame(() => {
    elements.announcer.textContent = message;
  });
}

function setBadge(status, label) {
  elements.statusBadge.dataset.state = status;
  elements.statusText.textContent = label;
}

function formatDuration(durationMs) {
  if (typeof durationMs !== "number" || durationMs <= 0) return "";
  return durationMs >= 1000 ? `${(durationMs / 1000).toFixed(1)}s` : `${durationMs}ms`;
}

function setExportEnabled(enabled) {
  state.hasPdf = enabled;
  elements.exportLink.setAttribute("aria-disabled", enabled ? "false" : "true");
  if (enabled) {
    elements.exportLink.href = "/export";
  }
}

function updateZoomReadout() {
  elements.zoomReset.textContent = `${Math.round(state.scale * 100)}%`;
  elements.fitWidth.setAttribute("aria-pressed", state.fitWidth ? "true" : "false");
}

function computeFitWidthScale(pageWidthPt) {
  const available = Math.max(240, elements.viewer.clientWidth - VIEWER_PADDING_X);
  const raw = available / pageWidthPt;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, raw));
}

function summarizeError(log) {
  const lines = log
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const match = lines.find(
    (line) =>
      line.startsWith("!") ||
      /:\d+:\s/.test(line) ||
      /Error:/i.test(line) ||
      /not found on PATH/i.test(line)
  );
  return match || lines[0] || "Compilation failed";
}

function showErrorBanner(log) {
  state.lastLog = log || "Compilation failed with no log output.";
  elements.errorSummary.textContent = summarizeError(state.lastLog);
  elements.errorLog.textContent = state.lastLog;
  elements.errorBanner.hidden = false;
  setErrorExpanded(true);
}

function hideErrorBanner() {
  elements.errorBanner.hidden = true;
}

function setErrorExpanded(expanded) {
  state.errorExpanded = expanded;
  elements.errorBody.hidden = !expanded;
  elements.errorToggle.setAttribute("aria-expanded", expanded ? "true" : "false");
  elements.errorToggle.textContent = expanded ? "Collapse" : "Expand";
}

function updatePageIndicator() {
  if (!state.pdfDoc) {
    elements.pageIndicator.textContent = "";
    return;
  }
  const frames = elements.pages.querySelectorAll(".page-frame");
  if (!frames.length) return;

  const viewerMid = elements.viewer.scrollTop + elements.viewer.clientHeight * 0.35;
  let current = 1;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].offsetTop <= viewerMid) {
      current = i + 1;
    } else {
      break;
    }
  }
  elements.pageIndicator.textContent = `Page ${current} / ${state.pdfDoc.numPages}`;
}

async function renderAllPages(pdfDoc, preserveScroll = true) {
  const token = ++state.renderToken;
  const savedTop = elements.viewer.scrollTop;
  const savedLeft = elements.viewer.scrollLeft;

  const firstPage = await pdfDoc.getPage(1);
  if (token !== state.renderToken) return;

  const baseViewport = firstPage.getViewport({ scale: 1 });
  state.currentBaseWidth = baseViewport.width;
  if (state.fitWidth) {
    state.scale = computeFitWidthScale(baseViewport.width);
  }
  updateZoomReadout();

  const dpr = Math.min((window.devicePixelRatio || 1) * 1.3, 4);
  const existingFrames = Array.from(elements.pages.querySelectorAll(".page-frame"));

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    if (token !== state.renderToken) return;

    const page = pageNum === 1 ? firstPage : await pdfDoc.getPage(pageNum);
    if (token !== state.renderToken) return;

    const viewport = page.getViewport({ scale: state.scale });
    const renderViewport = page.getViewport({ scale: state.scale * dpr });

    // Render onto an offscreen canvas so visible pages never flash white.
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    canvas.setAttribute("aria-label", `Page ${pageNum}`);
    canvas.setAttribute("role", "img");

    const context = canvas.getContext("2d", { alpha: false });
    await page.render({ canvasContext: context, viewport: renderViewport }).promise;
    if (token !== state.renderToken) return;

    let frame = existingFrames[pageNum - 1];
    if (!frame) {
      frame = document.createElement("div");
      frame.className = "page-frame";
      frame.dataset.page = String(pageNum);
      elements.pages.appendChild(frame);
    }
    frame.style.width = `${Math.floor(viewport.width)}px`;
    frame.style.height = `${Math.floor(viewport.height)}px`;
    frame.replaceChildren(canvas);
  }

  // Remove trailing frames if page count decreased.
  for (let i = pdfDoc.numPages; i < existingFrames.length; i++) {
    existingFrames[i].remove();
  }

  elements.emptyState.hidden = true;
  if (preserveScroll) {
    elements.viewer.scrollTop = savedTop;
    elements.viewer.scrollLeft = savedLeft;
  }
  updatePageIndicator();
}

async function loadPdf(timestamp) {
  const url = `/pdf?t=${encodeURIComponent(timestamp || Date.now())}`;
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    if (response.status === 404) {
      return false;
    }
    throw new Error(`Failed to fetch PDF (HTTP ${response.status})`);
  }

  const buffer = await response.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const nextDoc = await loadingTask.promise;

  const previousDoc = state.pdfDoc;
  state.pdfDoc = nextDoc;
  setExportEnabled(true);

  await renderAllPages(nextDoc, previousDoc !== null);

  if (previousDoc && previousDoc !== nextDoc) {
    previousDoc.destroy().catch(() => {});
  }
  return true;
}

function applyZoom(nextScale, isFitWidth = false) {
  const prevScrollTop = elements.viewer.scrollTop;
  const prevScrollHeight = Math.max(1, elements.viewer.scrollHeight);
  const ratio = prevScrollTop / prevScrollHeight;

  state.fitWidth = isFitWidth;
  state.scale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, nextScale));
  updateZoomReadout();

  if (!state.pdfDoc) return;
  renderAllPages(state.pdfDoc, false).then(() => {
    elements.viewer.scrollTop = ratio * elements.viewer.scrollHeight;
    updatePageIndicator();
  });
}

function wireToolbarEvents() {
  elements.zoomOut.addEventListener("click", () => {
    applyZoom(state.scale - ZOOM_STEP, false);
    announce(`Zoom ${Math.round(state.scale * 100)}%`);
  });

  elements.zoomIn.addEventListener("click", () => {
    applyZoom(state.scale + ZOOM_STEP, false);
    announce(`Zoom ${Math.round(state.scale * 100)}%`);
  });

  elements.zoomReset.addEventListener("click", () => {
    applyZoom(1.0, false);
    announce("Zoom reset to 100%");
  });

  elements.fitWidth.addEventListener("click", () => {
    const nextFit = !state.fitWidth;
    const nextScale = nextFit ? computeFitWidthScale(state.currentBaseWidth) : state.scale;
    applyZoom(nextScale, nextFit);
    announce(nextFit ? "Fit width enabled" : "Fit width disabled");
  });

  elements.recompileBtn.addEventListener("click", async () => {
    setBadge("compiling", "Compiling");
    try {
      await fetch("/compile", { method: "POST" });
    } catch {
      setBadge("error", "Server offline");
      announce("Could not reach compiler server");
    }
  });

  elements.exportLink.addEventListener("click", (event) => {
    if (elements.exportLink.getAttribute("aria-disabled") === "true") {
      event.preventDefault();
      announce("No compiled PDF available to export yet");
      return;
    }
    announce("Exporting PDF");
  });

  elements.errorToggle.addEventListener("click", () => {
    setErrorExpanded(!state.errorExpanded);
  });

  elements.errorDismiss.addEventListener("click", () => {
    hideErrorBanner();
  });

  elements.errorCopy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(state.lastLog);
      announce("Error log copied");
    } catch {
      announce("Copy failed");
    }
  });
}

function wireKeyboardShortcuts() {
  document.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key === "=" || event.key === "+") {
      event.preventDefault();
      applyZoom(state.scale + ZOOM_STEP, false);
    } else if (event.key === "-") {
      event.preventDefault();
      applyZoom(state.scale - ZOOM_STEP, false);
    } else if (event.key === "0") {
      event.preventDefault();
      applyZoom(1.0, false);
    }
  });
}

function installFocusgroupFallback() {
  if ("focusGroup" in HTMLElement.prototype) return;
  const bar = elements.toolbar;
  if (!bar) return;

  const items = Array.from(bar.querySelectorAll("button, a[href]"));
  if (!items.length) return;

  items.forEach((item, index) => {
    item.tabIndex = index === 0 ? 0 : -1;
  });

  bar.addEventListener("focusin", ({ target }) => {
    if (items.includes(target)) {
      items.forEach((item) => {
        item.tabIndex = item === target ? 0 : -1;
      });
    }
  });

  bar.addEventListener("keydown", (event) => {
    const currentIndex = items.indexOf(document.activeElement);
    if (currentIndex === -1) return;

    const rtl = getComputedStyle(bar).direction === "rtl";
    let nextIndex = -1;

    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + (rtl ? -1 : 1) + items.length) % items.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex + (rtl ? 1 : -1) + items.length) % items.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    }

    if (nextIndex !== -1) {
      event.preventDefault();
      items[nextIndex].focus();
    }
  });
}

function wireEventSource() {
  const source = new EventSource("/events");

  source.addEventListener("message", async (event) => {
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }

    if (payload.status === "compiling") {
      setBadge("compiling", "Compiling");
      return;
    }

    if (payload.status === "ok") {
      const duration = formatDuration(payload.duration_ms);
      setBadge("ok", duration ? `Up to date (${duration})` : "Up to date");
      hideErrorBanner();
      try {
        await loadPdf(payload.timestamp);
        announce(duration ? `Compiled in ${duration}` : "Document updated");
      } catch (err) {
        setBadge("error", "Preview error");
        showErrorBanner(String(err));
      }
      return;
    }

    if (payload.status === "error") {
      setBadge("error", "Error");
      showErrorBanner(payload.log || "Compilation failed.");
      announce("Compilation failed. Open the error banner for details.");
      if (!state.hasPdf) {
        loadPdf(payload.timestamp).catch(() => {});
      }
    }
  });

  source.addEventListener("error", () => {
    setBadge("reconnecting", "Reconnecting");
  });
}

async function init() {
  wireToolbarEvents();
  wireKeyboardShortcuts();
  installFocusgroupFallback();

  elements.viewer.addEventListener("scroll", () => {
    if (state.scrollRaf) return;
    state.scrollRaf = requestAnimationFrame(() => {
      state.scrollRaf = null;
      updatePageIndicator();
    });
  }, { passive: true });

  const resizeObserver = new ResizeObserver(() => {
    if (!state.fitWidth || !state.pdfDoc) return;
    clearTimeout(state.resizeTimer);
    state.resizeTimer = setTimeout(() => {
      const nextScale = computeFitWidthScale(state.currentBaseWidth);
      if (Math.abs(nextScale - state.scale) > 0.01) {
        state.scale = nextScale;
        renderAllPages(state.pdfDoc, true);
      }
    }, 100);
  });
  resizeObserver.observe(elements.viewer);

  try {
    const res = await fetch("/status", { cache: "no-store" });
    if (res.ok) {
      const info = await res.json();
      if (info.main_tex) {
        elements.docTitle.textContent = info.main_tex;
        elements.emptyDocName.textContent = `docs/${info.main_tex}`;
        document.title = `${info.main_tex} — LaTeX Live Preview`;
      }
      if (info.export_name) {
        elements.exportLink.setAttribute("download", info.export_name);
      }
      if (info.has_pdf) {
        await loadPdf(info.timestamp);
      }
    }
  } catch {
    // SSE will synchronize once reachable.
  }

  wireEventSource();
}

init();
