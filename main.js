"use strict";

const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const fs   = require("fs");

const APP_ROOT = app.isPackaged
  ? path.dirname(app.getPath("exe"))
  : __dirname;

let lib = null;

// ─── CORE LOADER ─────────────────────────────────────────────────────────────

async function loadCore() {
  const appPath = app.getAppPath();

  const bundleCandidates = [
    path.join(appPath,                "core.bundle.cjs"),
    path.join(__dirname,              "core.bundle.cjs"),
    path.join(process.resourcesPath, "core.bundle.cjs"),
    path.join(APP_ROOT,              "core.bundle.cjs"),
  ];

  console.log("Searching for core.bundle.cjs in:");
  bundleCandidates.forEach(c =>
    console.log(" ", c, "→", fs.existsSync(c) ? "FOUND" : "missing")
  );

  for (const candidate of [...new Set(bundleCandidates)]) {
    if (fs.existsSync(candidate)) {
      try {
        lib = require(candidate);
        console.log("✅ core.bundle.cjs loaded from:", candidate);
        return;
      } catch (e) {
        console.warn("❌ Failed to load from", candidate, ":", e.message);
      }
    }
  }

  throw new Error(
    "core.bundle.cjs not found.\nSearched:\n" +
    [...new Set(bundleCandidates)].join("\n")
  );
}

let coreLoadError = null;

app.whenReady().then(async () => {
  try {
    await loadCore();
  } catch (e) {
    coreLoadError = e.message;
    console.error("Core load failed:", e.message);
  }
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// ─── WINDOW ───────────────────────────────────────────────────────────────────

function createWindow() {
  const appPath     = app.getAppPath();
  const preloadPath = path.join(__dirname, "preload.js");

  console.log("Preload path:", preloadPath);
  console.log("Exists:", fs.existsSync(preloadPath));

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  win.loadFile(path.join(appPath, "index.html"));
}

// ─── GUARD HELPER ─────────────────────────────────────────────────────────────

function requireLib(ipcName) {
  if (!lib) {
    throw new Error(
      coreLoadError
        ? `Core failed to load: ${coreLoadError}`
        : `core.bundle.cjs not found — rebuild the app with: npm run build`
    );
  }
}

// ─── SCAN FILTER ──────────────────────────────────────────────────────────────

const SCAN_BAD_KEYWORDS = [
  "overlay", "popup", "modal", "drawer", "cursor",
  "loader", "preloader", "floating", "sticky",
  "backdrop", "toast", "offcanvas", "copy-section",
];

// ─── IPC: SCAN ────────────────────────────────────────────────────────────────

ipcMain.handle("api-scan", async (_, { file }) => {
  requireLib("api-scan");

  if (!fs.existsSync(file)) {
    const dir       = path.dirname(file);
    const base      = path.basename(file);
    const dirExists = fs.existsSync(dir);
    let suggestion  = "";

    if (dirExists) {
      try {
        const siblings = fs.readdirSync(dir).filter(f => f.endsWith(".html"));
        const close    = siblings.find(f =>
          f.toLowerCase().includes(base.toLowerCase().replace(".html", "").slice(0, 4))
        );
        if (close)                suggestion = ` Did you mean "${close}"?`;
        else if (siblings.length) suggestion = ` HTML files in that folder: ${siblings.join(", ")}`;
      } catch { /* skip */ }
    }

    throw new Error(
      `File not found: "${base}"${suggestion}\n` +
      (dirExists
        ? "Folder exists but file is missing."
        : `Folder also doesn't exist: "${dir}"`)
    );
  }

  if (!file.toLowerCase().endsWith(".html")) {
    throw new Error(`Expected an .html file, got: "${path.basename(file)}"`);
  }

  const result = lib.scanProject(file);

  result.sections = result.sections.filter(s => {
    const lookup = `${s.tag} ${s.id} ${s.cls}`.toLowerCase();
    if (SCAN_BAD_KEYWORDS.some(k => lookup.includes(k))) return false;
    if (s.id && s.id.includes("-copy-section")) return false;
    if (s.id && s.id.endsWith("-copy")) return false;
    return true;
  });

  result.jsFiles = (result.jsFiles || []).filter(f => !f.endsWith(".min.js"));

  return result;
});

// ─── IPC: CLASSES ─────────────────────────────────────────────────────────────

ipcMain.handle("api-classes", async (_, { file, section }) => {
  requireLib("api-classes");
  return lib.getClassesForSection(file, section);
});

// ─── IPC: JS CHECK ────────────────────────────────────────────────────────────

ipcMain.handle("api-js-check", async (_, { file, section }) => {
  requireLib("api-js-check");
  return lib.getJSTokensForSection(file, section);
});

// ─── IPC: GENERATE ────────────────────────────────────────────────────────────

ipcMain.handle("api-generate", async (_, payload) => {
  requireLib("api-generate");

  const {
    file,
    clone,
    name,
    placement,
    outHTML,
    outCSS,
    outJS,
    customRules = [],
    jsMode,
    jsCustomCode,
  } = payload;

  // ── Step 1: Recover full selector + childSelector from source CSS ───────────
  //
  // The UI only sends { cls, resolvedSelector?, props } per override.
  // It never sends `selector` or `childSelector` because those come from
  // core's cssRules, which the UI doesn't store.
  //
  // Without this step, buildCSSSelector() always falls to the bare `.cls`
  // fallback, silently dropping child combinators like " p" or " h2":
  //
  //   Expected:  #new-section .lodge-desc-wrap p { color: red; }
  //   Actual:    #new-section .lodge-desc-wrap   { color: red; }
  //
  // Fix: call getClassesForSection on the source file here in main.js,
  // then merge the recovered selector data into each incoming customRule.

  let cssRuleLookup = {}; // cls → { selector, childSelector }

  if (Array.isArray(customRules) && customRules.length && lib) {
    try {
      // Resolve the section descriptor from the clone string (e.g. "#lodgesSection")
      const cloneStr   = clone.startsWith("#") ? clone.slice(1) : clone;
      const scanResult = lib.scanProject(file);
      const matchedSection = (scanResult.sections || []).find(s =>
        s.id === cloneStr ||
        s.label === clone ||
        s.label === `#${cloneStr}`
      );

      if (matchedSection) {
        const classData = lib.getClassesForSection(file, matchedSection);

        for (const rule of (classData.cssRules || [])) {
          if (!rule.cls) continue;
          const existing = cssRuleLookup[rule.cls];

          // When one class appears in multiple rules (e.g. ".wrap" and ".wrap p"),
          // prefer the most specific one — the one with the longest childSelector.
          const newLen = (rule.childSelector || "").length;
          const oldLen = existing ? (existing.childSelector || "").length : -1;

          if (!existing || newLen > oldLen) {
            cssRuleLookup[rule.cls] = {
              selector:      rule.selector      || null,
              childSelector: rule.childSelector || "",
            };
          }
        }
      }
    } catch (e) {
      // Non-fatal: if this fails we fall back to bare .cls output (old behaviour).
      console.warn("api-generate: cssRule enrichment failed:", e.message);
    }
  }

  // ── Step 2: Normalise customRules, merging recovered selector data ───────────
  const rules = (customRules || []).map(r => {
    const recovered = cssRuleLookup[r.cls] || {};

    // Props: the UI sends a raw CSS string ("color:red;\nfont-size:14px;").
    // core.mjs expects an array of "declaration;" strings for r.props.join(" ").
    const propsArray = Array.isArray(r.props)
      ? r.props
      : String(r.props || "")
          .split(/[;\n]/)
          .map(p => p.trim())
          .filter(Boolean)
          .map(p => p.endsWith(";") ? p : p + ";");

    return {
      cls:              r.cls,
      // recovered.selector has the full original selector, e.g. ".lodge-desc-wrap p"
      // This is what buildCSSSelector() checks first — so child combinators survive.
      selector:         recovered.selector      || r.selector      || null,
      childSelector:    recovered.childSelector || r.childSelector || "",
      fullSelector:     r.fullSelector          || null,
      resolvedSelector: r.resolvedSelector      || null,
      props:            propsArray,
    };
  });

  // ── JS output resolution ─────────────────────────────────────────────────────

  let outJSForLib = null;
  let finalJsPath = null;

  if (!jsMode || jsMode === "none" || !outJS || !outJS.filePath) {
    // No JS output
  } else if (jsMode === "custom" && jsCustomCode && jsCustomCode.trim()) {
    // Write custom JS directly to disk; lib doesn't touch it
    const jsDest = outJS.filePath;
    fs.mkdirSync(path.dirname(jsDest), { recursive: true });

    if (!fs.existsSync(jsDest)) {
      fs.writeFileSync(jsDest, `/** Custom JS — ${name} **/\n${jsCustomCode}`, "utf-8");
    } else {
      fs.appendFileSync(jsDest, `\n\n/** ${name} **/\n${jsCustomCode}`, "utf-8");
    }

    finalJsPath = jsDest;

  } else if (jsMode === "same") {
    // Let lib extract + rewrite JS from the source section
    outJSForLib = outJS;
  }

  // ── Run the core generator ───────────────────────────────────────────────────

  const result = lib.generateSection({
    file,
    clone,
    name,
    placement: placement || { type: "end", target: "" },
    outHTML,
    outCSS:      (rules.length && outCSS) ? outCSS : null,
    outJS:       outJSForLib,
    customRules: rules,
  });

  // Patch <script> tag for custom JS mode
  if (finalJsPath && outHTML && outHTML.filePath && jsMode === "custom") {
    lib.patchScriptTagIntoHTML(outHTML.filePath, finalJsPath);
  }

  // Capture JS path for "same" mode
  if (jsMode === "same" && result.outJS) {
    finalJsPath = result.outJS;
  }

  return {
    ok:      result.ok,
    newId:   result.newId,
    outHTML: result.outHTML  || null,
    outCSS:  result.outCSS   || null,
    outJS:   finalJsPath     || null,
  };
});
