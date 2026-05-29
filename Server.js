import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import * as cheerio from "cheerio";
import fs from "fs";

import {
  scanProject,
  findSection,
  loadHTML,
  generateSection,
  getAllJSFiles, getAllCSSFiles,
  extractJSTokens,
  collectSectionSeeds,
  toKebab,
} from "./core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(__dirname));

function resolveSelector(body) {
  const { section, clone } = body;
  return (section && (section.id || section.label)) || clone || "";
}

app.post("/api/scan", (req, res) => {
  try {
    const { file } = req.body;
    if (!file) return res.status(400).json({ error: "file is required" });
    const result = scanProject(file);
    const html = loadHTML(file);
    result.jsFiles = getSourceScriptFiles(file, html);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/classes", (req, res) => {
  try {
    const { file } = req.body;
    const cloneSelector = resolveSelector(req.body);
    const html = loadHTML(file);
    const $ = cheerio.load(html);
    const sourceEl = findSection($, cloneSelector);
    if (!sourceEl.length) return res.status(404).json({ error: "Section not found", classes: [] });

    const TEXT_TAGS = ["span", "p", "h1", "h2", "h3", "h4", "h5", "h6", "a", "li", "label", "button", "strong", "em"];
    const LAYOUT_TAGS = ["div", "section", "article", "header", "footer", "nav", "ul", "ol", "figure"];

    const SKIP_CLASSES = new Set(["hidden", "active", "open", "scrolled", "swiper-wrapper", "swiper-slide"]);

    const classMap = new Map();

    const processEl = (el) => {
      const tag = el.tagName?.toLowerCase();
      if (!tag) return;
      const classes = ($(el).attr("class") || "").split(/\s+/).filter(Boolean);

      classes.forEach((cls) => {
        if (SKIP_CLASSES.has(cls) || classMap.has(cls)) return;

        const isText = TEXT_TAGS.includes(tag);

        let resolvedTag = tag;
        let resolvedCls = cls;
        let childHint = null;

        if (!isText) {
          const childPriority = ["h1","h2","h3","h4","h5","h6","p","span","a","li"];
          for (const ct of childPriority) {
            const child = $(el).find(ct).first();
            if (child.length) {
              const cc = (child.attr("class") || "").split(/\s+/).filter(Boolean)[0];
              childHint = cc ? `.${cc}` : ct;
              resolvedTag = ct;
              if (cc) resolvedCls = cc;
              break;
            }
          }
        }

        classMap.set(cls, {
          cls,
          tag,
          type: isText ? "visual" : childHint ? "wrapper" : "layout",
          resolvedSelector: childHint
            ? (resolvedCls !== cls ? `.${resolvedCls}` : `.${cls} ${resolvedTag}`)
            : `.${cls}`,
          childHint,
          hasStyles: false,
        });
      });
    };

    processEl(sourceEl[0]);
    sourceEl.find("*").each((_, el) => processEl(el));

    const dir = path.dirname(file);
    const cssFiles = getAllCSSFiles(dir);
    const allCSS = cssFiles.map(f => {
      try { return fs.readFileSync(f, "utf-8"); } catch { return ""; }
    }).join("\n");

    classMap.forEach((entry) => {
      entry.hasStyles = new RegExp(`\\.${entry.cls}[\\s{,:]`).test(allCSS);
    });

    res.json({
      classes: [...classMap.values()],
      visual: [...classMap.values()].filter(e => e.type === "visual" && e.hasStyles),
      wrappers: [...classMap.values()].filter(e => e.type === "wrapper" && e.hasStyles),
      layout: [...classMap.values()].filter(e => e.type === "layout"),
    });
  } catch (err) {
    res.status(500).json({ error: err.message, classes: [] });
  }
});

function getSourceScriptFiles(htmlFile, html) {
  const $ = cheerio.load(html);
  const dir = path.dirname(htmlFile);
  const resolved = [];
  $("body script[src], head script[src]").each((_, el) => {
    const src = $(el).attr("src");
    if (!src) return;
    if (src.startsWith("http://") || src.startsWith("https://") || src.startsWith("//")) return;
    const abs = path.resolve(dir, src);
    if (fs.existsSync(abs)) resolved.push(abs);
  });
  return resolved;
}
app.post("/api/js-check", (req, res) => {
  try {
    const { file } = req.body;
    const cloneSelector = resolveSelector(req.body);

    if (!file || !cloneSelector)
      return res.status(400).json({ hasJS: false, error: "file and section required" });

    const html = loadHTML(file);
    const $ = cheerio.load(html);
    const sourceEl = findSection($, cloneSelector);
    if (!sourceEl.length) return res.json({ hasJS: false });

    const seeds = collectSectionSeeds(sourceEl, $);
    if (!seeds.length) return res.json({ hasJS: false, seeds: [] });

    const escapedSeeds = seeds.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const seedRegex = new RegExp(escapedSeeds.join("|"), "i");

    const jsFiles = getSourceScriptFiles(file, html);

    // ── Build strict allowlist: only IDs and classes that exist in THIS section ──
    const sectionId = sourceEl.attr("id") || "";

    // All element IDs inside the section
    const sectionIds = new Set();
    if (sectionId) sectionIds.add(sectionId);
    sourceEl.find("[id]").each((_, el) => {
      const id = $(el).attr("id");
      if (id) sectionIds.add(id);
    });

    // All classes used inside the section
    const sectionClasses = new Set();
    const collectClasses = (el) => {
      const cls = $(el).attr("class");
      if (cls) cls.split(/\s+/).filter(Boolean).forEach(c => sectionClasses.add(c));
    };
    collectClasses(sourceEl[0]);
    sourceEl.find("*").each((_, el) => collectClasses(el));

    let hasJS = false;
    const matchedFiles = [];
    const allTokens = [];

    jsFiles.forEach((jsFile) => {
      try {
        const code = fs.readFileSync(jsFile, "utf-8");
        if (!seedRegex.test(code)) return;

        hasJS = true;
        const rel = path.relative(path.dirname(file), jsFile);
        matchedFiles.push(rel);

        // Pass both the strict allowlists to the token extractor
        const fileTokens = extractJSTokens(
          code,
          sectionId,
          [...sectionIds].filter(id => id !== sectionId), // child IDs
          rel,
          sectionClasses  // ← NEW: class allowlist
        );
        fileTokens.forEach((t) => {
          if (!allTokens.find((x) => x.original === t.original && x.kind === t.kind)) {
            allTokens.push(t);
          }
        });
      } catch (_) {}
    });

    res.json({ hasJS, matchedFiles, tokens: allTokens, seeds });
  } catch (err) {
    res.status(500).json({ hasJS: false, error: err.message });
  }
});
app.post("/api/generate", (req, res) => {
  try {
    const {
      file, clone, name, placement,
      outHTML, outCSS, outJS,
      customRules, jsRenames, jsMode, jsCustomCode,
    } = req.body;

    const baseDir = path.dirname(file);
    const hasCSSOverrides = customRules && customRules.length > 0;
    const isCustomJS = jsMode === "custom";

    const resolveFilePath = (p) => {
      if (!p) return null;
      return path.isAbsolute(p) ? p : path.join(baseDir, path.basename(p));
    };

    const result = generateSection({
      file, clone, name, placement,
      outHTML: { ...outHTML, filePath: resolveFilePath(outHTML.filePath) },
      outCSS: hasCSSOverrides && outCSS
        ? { ...outCSS, filePath: resolveFilePath(outCSS.filePath) }
        : null,
     outJS: (!isCustomJS && outJS?.filePath)
        ? { mode: "new", filePath: resolveFilePath(outJS.filePath) }
        : null,
      customRules: customRules || [],
      jsRenames: jsRenames || [],
    });
   if (isCustomJS && jsCustomCode?.trim() && outJS?.filePath) {
      const jsPath = resolveFilePath(outJS.filePath);
      fs.mkdirSync(path.dirname(jsPath), { recursive: true });
      if (!fs.existsSync(jsPath)) {
        fs.writeFileSync(jsPath, "/** Custom Section JS **/\n", "utf-8");
      }
      fs.appendFileSync(jsPath, `\n/** ${name} **/\n${jsCustomCode}\n`, "utf-8");
      // Expose the JS path in result so the client terminal/summary shows it
      result.outJS = jsPath;
    }

    res.json({ ok: true, ...result });
  } catch (err) {
    console.error("Generate Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n⚙  Section Generator → http://localhost:${PORT}\n`);
});