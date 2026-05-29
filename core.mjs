import fs from "fs";
import path from "path";
import * as cheerio from "cheerio";

export const IGNORE_DIRS = ["node_modules", ".git", "dist", "build", ".next", "coverage"];
export function toKebab(str) {
  return str
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-");
}

export function toSafeJSName(str) {
  return str.replace(/-/g, "_");
}

export function pad(n, len = 2) {
  return String(n).padStart(len, "0");
}

export function loadHTML(file) {
  if (!fs.existsSync(file)) throw new Error(`File not found: ${file}`);
  return fs.readFileSync(file, "utf-8");
}

function stripOldPrefix(name, oldSectionId) {
  if (!oldSectionId) return name;
  const base = oldSectionId
    .replace(/-section$/, "")
    .replace(/-copy(-\d+)?$/, "");
  const pattern = new RegExp(
    `^(${oldSectionId}|${base})(-section)?(-copy(-\\d+)?)?-`,
    "i"
  );
  return name.replace(pattern, "");
}


function getFiles(dir, extension, arr = []) {
  let files;
  try { files = fs.readdirSync(dir); } catch { return arr; }
  files.forEach((file) => {
    const fullPath = path.join(dir, file);
    try {
      if (fs.statSync(fullPath).isDirectory()) {
        if (IGNORE_DIRS.includes(file)) return;
        getFiles(fullPath, extension, arr);
        return;
      }
      if (file.endsWith(extension) && !file.endsWith(".min.js"))
        arr.push(fullPath);
    } catch { /* skip */ }
  });
  return arr;
}

export const getAllCSSFiles  = (dir) => getFiles(dir, ".css");
export const getAllHTMLFiles = (dir) => getFiles(dir, ".html");
export const getAllJSFiles   = (dir) => getFiles(dir, ".js");


const SECTION_BAD_KEYWORDS = [
  "overlay", "popup", "modal", "drawer", "cursor", "loader",
  "preloader", "floating", "sticky", "backdrop", "toast",
  "offcanvas", "bg-glow", "debug",
];
const VALID_SECTION_TAGS = new Set([
  "section", "header", "footer", "nav", "main", "article", "div",
]);

function isBadSection(id, cls) {
  const lookup = `${id} ${cls}`.toLowerCase();
  return SECTION_BAD_KEYWORDS.some((k) => lookup.includes(k));
}

function isCloneSection(id) {
  return id.includes("-copy-section") || id.endsWith("-copy");
}

export function scanSections($) {
  const sections = [];
  const seen     = new Set();

  const pushSection = (tag, id, cls) => {
    if (!VALID_SECTION_TAGS.has(tag)) return;
    if (isCloneSection(id)) return;
    if (isBadSection(id, cls)) return;

    const firstClass = cls.split(/\s+/)[0] || "";
    const key        = `${tag}-${id}-${firstClass}`;
    if (seen.has(key)) return;
    seen.add(key);

    const label =
      id        ? `#${id}`         :
      firstClass ? `.${firstClass}` :
      `${tag}-${sections.length + 1}`;

    sections.push({ index: sections.length + 1, tag, id, cls, label });
  };

  $("body").children().each((_, el) => {
    const $el = $(el);
    const tag = (el.tagName || "").toLowerCase();
    const id  = ($el.attr("id")    || "").trim();
    const cls = ($el.attr("class") || "").trim();

    if (tag === "main") {
      $el.children().each((_, child) => {
        const $child   = $(child);
        const childTag = (child.tagName || "").toLowerCase();
        const cId      = ($child.attr("id")    || "").trim();
        const cCls     = ($child.attr("class") || "").trim();
        pushSection(childTag, cId, cCls);
      });
      return;
    }
    pushSection(tag, id, cls);
  });

  return sections;
}

export function findSection($, clone) {
  const sections = scanSections($);

  if (!isNaN(Number(clone))) {
    const found = sections[Number(clone) - 1];
    if (!found) return $([]);
    if (found.id)  return $(`#${found.id}`).first();
    if (found.cls) return $(`.${found.cls.split(" ")[0]}`).first();
    return $([]);
  }

  if (clone.startsWith("#") || clone.startsWith(".")) return $(clone).first();
  const byId = $(`#${clone}`);
  if (byId.length) return byId.first();
  return $(`.${clone}`).first();
}

export function insertIntoDOM($, newEl, placement) {
  if (placement.type === "before" || placement.type === "after") {
    const target = findSection($, placement.target);
    if (target.length) {
      placement.type === "before"
        ? target.before(newEl)
        : target.after(newEl);
      return;
    }
  }
  const container = $("main").length ? $("main") : $("body");
  container.append(newEl);
}


export function collectSectionSeeds(sourceEl, $) {
  const idSeeds    = new Set();
  const classSeeds = new Set();

  const sectionId  = sourceEl.attr("id") || "";
  const sectionCls = (sourceEl.attr("class") || "").split(/\s+/).filter(Boolean);

  if (sectionId) idSeeds.add(sectionId);
  sectionCls.forEach((cls) => classSeeds.add(cls));
  sourceEl.find("[id]").each((_, el) => {
    const childId = $(el).attr("id");
    if (childId && childId.trim()) idSeeds.add(childId.trim());
  });

  const skipClasses = new Set([
    "active", "hidden", "open", "scrolled", "fade-in", "fade-section",
    "is-active", "is-open", "show", "hide", "visible", "invisible",
  ]);
  sourceEl.find("[class]").each((_, el) => {
    ($(el).attr("class") || "").split(/\s+/).forEach((cls) => {
      if (cls && cls.length > 2 && !skipClasses.has(cls)) {
        classSeeds.add(cls);
      }
    });
  });

  return { idSeeds: [...idSeeds], classSeeds: [...classSeeds] };
}

export function collectSectionCSSRules(htmlFile, sourceEl, $) {
  const html    = fs.readFileSync(htmlFile, "utf-8");
  const $source = cheerio.load(html);

  const sectionClasses = new Set();
  sourceEl.find("[class]").addBack("[class]").each((_, el) => {
    ($(el).attr("class") || "").split(/\s+/).forEach((c) => {
      if (c && c.length > 1) sectionClasses.add(c);
    });
  });

  if (!sectionClasses.size) return [];

  const htmlDir     = path.dirname(path.resolve(htmlFile));
  const linkedCss   = [];

  $source("link[rel='stylesheet']").each((_, el) => {
    const href = $source(el).attr("href");
    if (!href || href.startsWith("http") || href.startsWith("//")) return;
    const abs = path.resolve(htmlDir, href);
    if (fs.existsSync(abs)) linkedCss.push(abs);
  });

  getAllCSSFiles(htmlDir).forEach((f) => {
    if (!linkedCss.includes(f)) linkedCss.push(f);
  });

  const rules = [];
  const seen  = new Set();

  for (const cssFile of linkedCss) {
    let css;
    try { css = fs.readFileSync(cssFile, "utf-8"); } catch { continue; }

    css = css.replace(/\/\*[\s\S]*?\*\//g, "");

    const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = ruleRe.exec(css)) !== null) {
      const rawSelector = m[1].trim();
      const rawProps    = m[2].trim();
      if (!rawSelector || !rawProps) continue;

      const selectors = rawSelector.split(",").map((s) => s.trim()).filter(Boolean);

      for (const sel of selectors) {
        for (const cls of sectionClasses) {
          const clsEsc = cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          if (new RegExp(`(?:^|[\\s>+~,])?\\.${clsEsc}(?:[\\s>+~:.[#,{]|$)`).test(sel)) {
            const key = `${sel}|${rawProps.slice(0, 40)}`;
            if (!seen.has(key)) {
              seen.add(key);
              // FIX 1: store props as an array of individual declarations so
              // that r.props.join(" ") works correctly in generateSection.
              // Split on ";" and keep only non-empty trimmed declarations.
              const propsArray = rawProps
                .split(";")
                .map((p) => p.trim())
                .filter(Boolean)
                .map((p) => p + ";");

              // Extract the portion of the selector that comes AFTER the matched
              // class name, e.g. for ".lodges-title-wrap h2" matched by cls
              // "lodges-title-wrap", childSelector is " h2".
              // This survives the UI round-trip so buildCSSSelector can emit
              // "#new-section .lodges-title-wrap h2" instead of dropping " h2".
              const clsPattern = new RegExp(`\\.${clsEsc}((?:[\\s>+~:.[#]|$)[^,]*)?`);
              const clsMatch   = sel.match(clsPattern);
              const childSelector = clsMatch && clsMatch[1] ? clsMatch[1].trim() : "";

              rules.push({
                selector:      sel,
                childSelector, // e.g. "h2", "> span", ":hover" — whatever follows the class
                props:         propsArray,
                cls,
                file:          cssFile,
              });
            }
            break;
          }
        }
      }
    }
  }

  return rules;
}


function buildStrictSeedRegex(idSeeds, classSeeds) {
  const escIds     = idSeeds.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const escClasses = classSeeds.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts      = [];

  if (escIds.length) {
    parts.push(
      `getElementById\\(\\s*['"\`](?:#)?(${escIds.join("|")})['"\`]`,
      `querySelector(?:All)?\\(\\s*['"\`][^'"\`]*#(${escIds.join("|")})[^'"\`]*['"\`]`,
      `new\\s+Swiper\\(\\s*['"\`]#?(${escIds.join("|")})['"\`]`,
      `['"\`][^'"\`]*(${escIds.join("|")})[^'"\`]*['"\`]`
    );
  }
  if (escClasses.length) {
    parts.push(
      `querySelector(?:All)?\\(\\s*['"\`][^'"\`]*\\.(${escClasses.join("|")})[^'"\`]*['"\`]`,
      `new\\s+Swiper\\(\\s*['"\`]\\.(${escClasses.join("|")})['"\`]`,
      `classList\\.(?:add|remove|toggle|contains|replace)\\(\\s*['"\`](${escClasses.join("|")})['"\`]`,
      `['"\`][^'"\`]*(${escClasses.join("|")})[^'"\`]*['"\`]`
    );
  }

  if (!parts.length) return null;
  return new RegExp(`(?:${parts.join("|")})`, "i");
}

// ─── FIX 1: Strip entire auto-generated blocks, not just header comments ─────
// This prevents re-extraction of already-generated functions on subsequent runs.
function stripAutoGeneratedBlocks(code) {
  // Remove the file header
  let result = code.replace(/^\/\*\*\s*Auto-Generated Section JS\s*\*\*\/\s*\n?/gm, "");

  // Remove each /** SectionName — id **/ block plus its trailing initXxx("..."); call.
  // Strategy: find the marker comment, then consume the function declaration that follows it,
  // plus the top-level init call at the end.
  result = result.replace(
    /\/\*\*[^*]*Auto-Generated[^*]*\*\*\/[\s\S]*?(?=\/\*\*|$)/g,
    ""
  );

  // More targeted: remove any function whose name starts with "init" and ends with "Logic"
  // that was generated (parametric — takes sectionId argument), along with its call site.
  // We match: function initXxxLogic(sectionId) { ... } followed by initXxxLogic("...");
  // Use a brace-balanced approach via line scanning below.
  return result;
}

// ─── FIX 2: Balanced brace extractor — strips generated init functions from a JS file ──
function removeGeneratedInitFunctions(code) {
  const lines  = code.split("\n");
  const result = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Detect a generated parametric function: function initXxxxxLogic(sectionId) {
    const fnMatch = line.match(/^function\s+(init[A-Za-z0-9_]+Logic)\s*\(\s*sectionId\s*\)\s*\{/);
    if (fnMatch) {
      const fnName = fnMatch[1];
      // Skip the entire function body (brace-balanced)
      let depth = 0;
      let j = i;
      for (; j < lines.length; j++) {
        for (const ch of lines[j]) {
          if (ch === "{") depth++;
          else if (ch === "}") depth--;
        }
        if (depth <= 0 && j > i) break;
      }
      // Skip the function + any immediately following call site: initXxxLogic("...");
      let k = j + 1;
      while (k < lines.length && lines[k].trim() === "") k++;
      if (k < lines.length && lines[k].trim().startsWith(`${fnName}(`)) k++;
      i = k;
      continue;
    }

    // Skip stand-alone call sites: initXxxxxLogic("...section...");
    const callMatch = line.match(/^(init[A-Za-z0-9_]+Logic)\s*\([^)]+\)\s*;?\s*$/);
    if (callMatch) {
      i++;
      continue;
    }

    result.push(line);
    i++;
  }

  return result.join("\n");
}

function extractAllSectionBlocks(code, idSeeds, classSeeds = []) {
  if (!idSeeds.length && !classSeeds.length) return [];

  const seedRegex = buildStrictSeedRegex(idSeeds, classSeeds);
  if (!seedRegex || !seedRegex.test(code)) return [];

  // ─── FIX 3: Strip auto-generated blocks BEFORE extraction ────────────────
  // This is the core fix: the working copy must not contain previously generated
  // parametric functions, or they get re-extracted and re-wrapped forever.
  const workingCode = removeGeneratedInitFunctions(
    code
      .replace(/^\/\*\*\s*Auto-Generated[^\n]*\*\*\/\s*\n?/gm, "")
      .replace(/^\/\*\*\s*Auto-Generated[^\n]*\n?/gm, "")
  );

  if (!buildStrictSeedRegex(idSeeds, classSeeds).test(workingCode)) return [];

  const lines       = workingCode.split("\n");
  const collected   = [];
  const usedLines   = new Set();

  let depth      = 0;
  let blockStart = 0;
  let inString   = false;
  let stringChar = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (inString) {
        if (ch === stringChar && line[j - 1] !== "\\") inString = false;
      } else {
        if (ch === '"' || ch === "'" || ch === "`") {
          inString = true; stringChar = ch;
        } else if (ch === "{") depth++;
        else if (ch === "}") depth--;
      }
    }

    if (depth <= 0) {
      depth = 0;
      const chunk = lines.slice(blockStart, i + 1).join("\n").trim();
      if (chunk && seedRegex.test(chunk)) {
        collected.push({ start: blockStart, end: i, text: chunk });
        for (let k = blockStart; k <= i; k++) usedLines.add(k);
      }
      blockStart = i + 1;
    }
  }

  const bareLines = [];
  let bareStart   = null;

  const flushBare = (endIdx) => {
    if (bareLines.length && seedRegex.test(bareLines.join("\n"))) {
      collected.push({
        start: bareStart,
        end:   endIdx,
        text:  bareLines.join("\n").trim(),
      });
    }
    bareLines.length = 0;
    bareStart = null;
  };

  for (let i = 0; i < lines.length; i++) {
    if (usedLines.has(i)) { flushBare(i - 1); continue; }
    const trimmed = lines[i].trim();
    if (
      !trimmed ||
      trimmed.startsWith("//") ||
      trimmed.startsWith("/*") ||
      trimmed.startsWith("*")
    ) {
      flushBare(i - 1);
      continue;
    }
    if (bareStart === null) bareStart = i;
    bareLines.push(lines[i]);
  }
  flushBare(lines.length - 1);

  collected.sort((a, b) => a.start - b.start);
  const deduped = [];
  let lastEnd   = -1;
  for (const block of collected) {
    if (block.start > lastEnd) {
      deduped.push(block.text);
      lastEnd = block.end;
    }
  }

  return deduped;
}

function safeReplaceOutsideStrings(code, regex, replacement) {
  const stringRanges = [];
  let inStr    = false;
  let strChar  = "";
  let strStart = 0;
  let tmplDepth = 0;

  for (let i = 0; i < code.length; i++) {
    const ch   = code[i];
    const prev = i > 0 ? code[i - 1] : "";

    if (inStr) {
      if (strChar === "`") {
        if (ch === "$" && code[i + 1] === "{") {
          tmplDepth++;
          i++;
        } else if (tmplDepth > 0 && ch === "}") {
          tmplDepth--;
        } else if (tmplDepth === 0 && ch === "`" && prev !== "\\") {
          stringRanges.push([strStart, i]);
          inStr = false;
        }
      } else {
        if (ch === strChar && prev !== "\\") {
          stringRanges.push([strStart, i]);
          inStr = false;
        }
      }
    } else {
      if (ch === '"' || ch === "'" || ch === "`") {
        inStr    = true;
        strChar  = ch;
        strStart = i;
        tmplDepth = 0;
      }
    }
  }

  let result = "";
  let lastIndex = 0;
  regex.lastIndex = 0;

  let match;
  while ((match = regex.exec(code)) !== null) {
    const matchStart = match.index;
    const matchEnd   = match.index + match[0].length - 1;

    const insideString = stringRanges.some(
      ([s, e]) => matchStart > s && matchEnd < e
    );

    const alreadyRewritten = match[0].includes("_prefix");

    if (insideString || alreadyRewritten) {
      result += code.slice(lastIndex, regex.lastIndex);
      lastIndex = regex.lastIndex;
      continue;
    }

    result    += code.slice(lastIndex, matchStart) + replacement;
    lastIndex  = regex.lastIndex;
  }

  result += code.slice(lastIndex);
  return result;
}


function rewriteBlockParametric(blocks, sectionId, fnName) {
  const validBlocks = blocks.filter((block) => {
    let d = 0, inStr = false, strCh = "";
    for (const ch of block) {
      if (inStr) { if (ch === strCh) inStr = false; }
      else if (ch === '"' || ch === "'" || ch === "`") { inStr = true; strCh = ch; }
      else if (ch === "{") d++;
      else if (ch === "}") d--;
    }
    return d === 0;
  });

  if (!validBlocks.length) return null;

  const strippedBlocks = validBlocks.map((block) => {
    let r = block.trim();
    r = r
      .replace(/^\s*\(\s*\(\s*\)\s*=>\s*\{/, "")
      .replace(/\}\s*\)\s*\(\s*\)\s*;?\s*$/, "")
      .trim();
    r = r
      .replace(/^\s*\(\s*function\s*\(\s*\)\s*\{/, "")
      .replace(/\}\s*\)\s*\(\s*\)\s*;?\s*$/, "")
      .trim();
    return r;
  });

  let r = strippedBlocks.join("\n\n");

  // ── Rewrite getElementById calls ────────────────────────────────────────────
  r = r.replace(
    /getElementById\(\s*(['"`])([^'"`\s,)]+)\1\s*\)/g,
    (match, _q, idValue) => {
      if (idValue.includes("_prefix")) return match;
      return `getElementById(\`\${_prefix}${stripOldPrefix(idValue, sectionId)}\`)`;
    }
  );

  // ── Rewrite querySelector/All with #id ─────────────────────────────────────
  r = r.replace(
    /querySelector(All)?\(\s*(['"`])#([^'"`\s,)]+)\2\s*\)/g,
    (match, all, _q, idValue) => {
      if (idValue.includes("_prefix")) return match;
      return `querySelector${all || ""}(\`#\${_prefix}${stripOldPrefix(idValue, sectionId)}\`)`;
    }
  );

  // ── Rewrite querySelector/All with .class (section-specific only) ──────────
  r = r.replace(
    /querySelector(All)?\(\s*(['"`])\.([^'"`\s,)]+)\2\s*\)/g,
    (match, all, _q, clsValue) => {
      if (clsValue.includes("_prefix")) return match;
      const stripped    = stripOldPrefix(clsValue, sectionId);
      const sectionBase = (sectionId || "").replace(/-section$/, "");
      if (stripped === clsValue && !clsValue.startsWith(sectionBase || "NOMATCH"))
        return match;
      return `querySelector${all || ""}(\`.\${_prefix}${stripped}\`)`;
    }
  );

  // ── Rewrite new Swiper("#id") ───────────────────────────────────────────────
  r = r.replace(
    /new Swiper\(\s*(['"`])#([^'"`]+)\1/g,
    (_m, _q, idValue) =>
      `new Swiper(\`#\${_prefix}${stripOldPrefix(idValue, sectionId)}\``
  );

  // ── Rewrite new Swiper(".class") ───────────────────────────────────────────
  r = r.replace(
    /new Swiper\(\s*(['"`])\.([^'"`]+)\1/g,
    (_m, _q, clsValue) =>
      `new Swiper(\`.\${_prefix}${stripOldPrefix(clsValue, sectionId)}\``
  );

  // ── Collect top-level function & variable names to suffix ───────────────────
  // ─── FIX 4: Use a SHORT stable suffix derived only from the section prefix ──
  // Previously suffix was `_${fnName}` which caused the track variable to become
  // track_initlodges_section_copyLogic_initlodges_section_copyLogic on the 2nd run.
  // Now we derive the suffix from the section ID (stable, short), not the fnName.
  const sectionBase = toSafeJSName(
    (sectionId || "section").replace(/-section$/, "").replace(/-copy(-\d+)?$/, "")
  );
  const suffix = `_${sectionBase}`;

  const snapshot    = r;
  const localNames  = [];

  for (const m of snapshot.matchAll(
    /^(?:async\s+)?function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(/gm
  )) localNames.push(m[1]);

  for (const m of snapshot.matchAll(
    /^(?:let|const|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*[;=]/gm
  )) localNames.push(m[1]);

  // ─── FIX 5: Skip renaming names that already have the suffix ─────────────
  // Without this check, second run appends the suffix again: track_lodges_lodges
  const uniqueNames = [...new Set(localNames)].filter(
    (name) => !name.endsWith(suffix)
  );

  for (const name of uniqueNames) {
    const wordRe = new RegExp(`\\b${name}\\b`, "g");
    r = safeReplaceOutsideStrings(r, wordRe, `${name}${suffix}`);
  }

  // ── Wrap in named function ──────────────────────────────────────────────────
  const prefixLine =
    `  const _prefix = sectionId.replace(/-section$/, "") + "-";`;
  return `function ${fnName}(sectionId) {\n${prefixLine}\n${r}\n}`;
}


// ─── PATH HELPERS ────────────────────────────────────────────────────────────

function relPath(fromDir, toFile) {
  return path
    .relative(path.resolve(fromDir), path.resolve(toFile))
    .replace(/\\/g, "/");
}

function isScriptAlreadyLinked($doc, htmlFilePath, absJsFile) {
  const htmlDir = path.dirname(path.resolve(htmlFilePath));
  let found = false;
  $doc("script[src]").each((_, el) => {
    const src = $doc(el).attr("src");
    if (!src || src.startsWith("http") || src.startsWith("//")) return;
    try {
      if (path.resolve(htmlDir, src) === path.resolve(absJsFile)) {
        found = true;
      }
    } catch { /* skip malformed */ }
  });
  return found;
}

function isCssAlreadyLinked($doc, htmlFilePath, absCssFile) {
  const htmlDir = path.dirname(path.resolve(htmlFilePath));
  let found = false;
  $doc("link[rel='stylesheet']").each((_, el) => {
    const href = $doc(el).attr("href");
    if (!href || href.startsWith("http") || href.startsWith("//")) return;
    try {
      if (path.resolve(htmlDir, href) === path.resolve(absCssFile)) {
        found = true;
      }
    } catch { /* skip malformed */ }
  });
  return found;
}

// Returns all non-minified JS files in the project directory.
// The output file is intentionally INCLUDED — extractAndWriteJS handles it
// specially (read-strip-rewrite) so source blocks are still found when
// outJS === the project main JS file (inject-into-existing case).
function getAllProjectJSFiles(htmlFile) {
  const sourceDir = path.dirname(path.resolve(htmlFile));
  return getFiles(sourceDir, '.js').filter(
    (f) => !f.endsWith('.min.js')
  );
}

function collectHeadAssets(html) {
  const $ = cheerio.load(html);
  const assets = [];

  $(
    "head link[rel='stylesheet'], head link[rel='preconnect'], head link[rel='preload'], head link[rel='icon']"
  ).each((_, el) => {
    assets.push($.html(el).trim());
  });

  $("head script[src]").each((_, el) => {
    const src = $(el).attr("src") || "";
    if (src.startsWith("http") || src.startsWith("//")) {
      assets.push($.html(el).trim());
    }
  });

  $("head style").each((_, el) => {
    assets.push($.html(el).trim());
  });

  return assets;
}

// ─── Remove a specific named generated block from a JS string ─────────────
// Strips the /** marker comment **/, the named function, and its call site.
function removeNamedGeneratedBlock(code, fnName) {
  const lines  = code.split("\n");
  const result = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Strip the section marker comment: /** SectionName — id **/
    if (/^\/\*\*\s+.+\s+—\s+.+\s+\*\*\/$/.test(line.trim())) {
      i++;
      continue;
    }

    // Strip the exact named parametric function + its call site
    const fnMatch = line.match(
      new RegExp(`^function\\s+${fnName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\(\\s*sectionId\\s*\\)\\s*\\{`)
    );
    if (fnMatch) {
      // Skip brace-balanced function body
      let depth = 0;
      let j = i;
      for (; j < lines.length; j++) {
        for (const ch of lines[j]) {
          if (ch === "{") depth++;
          else if (ch === "}") depth--;
        }
        if (depth <= 0 && j > i) break;
      }
      // Skip trailing call site: fnName("...");
      let k = j + 1;
      while (k < lines.length && lines[k].trim() === "") k++;
      if (k < lines.length && lines[k].trim().startsWith(`${fnName}(`)) k++;
      i = k;
      continue;
    }

    result.push(line);
    i++;
  }

  return result.join("\n");
}

function extractAndWriteJS(
  allProjectJs,
  absOutJS,
  idSeeds,
  classSeeds,
  oldId,
  newPrefix,
  newId,
  sectionName
) {
  // ─── Function name is unique per cloned section ID ───────────────────────
  // Using newId (e.g. "my-lodges-copy-section") makes it unique even when
  // two clones of the same section are injected into the same output file.
  // toSafeJSName converts hyphens to underscores for a valid JS identifier.
  const fnName = `init${toSafeJSName(newId)}Logic`;

  // ─── Step 1: Collect source blocks ───────────────────────────────────────
  // Source files = everything EXCEPT the output file (read it separately below
  // so we can strip its existing generated block before re-appending).
  const otherFiles = allProjectJs.filter(
    (f) => path.resolve(f) !== absOutJS
  );

  let extractedBlocks = [];
  const processedFiles = new Set();

  otherFiles.forEach((jsFile) => {
    const absJs = path.resolve(jsFile);
    if (processedFiles.has(absJs)) return;
    try {
      const code   = fs.readFileSync(jsFile, "utf-8");
      const blocks = extractAllSectionBlocks(code, idSeeds, classSeeds);
      if (blocks.length) {
        processedFiles.add(absJs);
        extractedBlocks = extractedBlocks.concat(blocks);
      }
    } catch (e) {
      console.error(`Error processing JS file ${jsFile}:`, e);
    }
  });

  // ─── Step 2: Also try extracting from the output file itself ─────────────
  // This handles the case where outJS === the project's main JS file.
  // We read it, strip previously generated blocks for this section, then
  // extract the original source blocks (the IIFE / inline code) from what's left.
  let cleanedOutJS = null; // will hold the version to write back

  if (fs.existsSync(absOutJS)) {
    try {
      const outCode = fs.readFileSync(absOutJS, "utf-8");

      // Strip any previously generated block for this exact fn name
      cleanedOutJS = removeNamedGeneratedBlock(outCode, fnName);

      // Also strip ALL generated parametric functions (removes re-extract risk)
      const strippedForExtract = removeGeneratedInitFunctions(cleanedOutJS);

      if (!processedFiles.has(absOutJS)) {
        const blocks = extractAllSectionBlocks(strippedForExtract, idSeeds, classSeeds);
        if (blocks.length) {
          extractedBlocks = extractedBlocks.concat(blocks);
        }
      }
    } catch (e) {
      console.error(`Error reading output JS file:`, e);
    }
  }

  if (!extractedBlocks.length) return null;

  // ─── Step 3: Rewrite blocks into a parametric function ───────────────────
  const parametricFn = rewriteBlockParametric(extractedBlocks, oldId, fnName);
  if (!parametricFn) return null;

  const newBlock = `\n/** ${sectionName} — ${newId} **/\n\n${parametricFn}\n\n${fnName}("${newId}");\n`;

  // ─── Step 4: Write output ─────────────────────────────────────────────────
  fs.mkdirSync(path.dirname(absOutJS), { recursive: true });

  if (cleanedOutJS !== null) {
    // Rewrite the output file with old block removed, new block appended
    fs.writeFileSync(absOutJS, cleanedOutJS.trimEnd() + "\n" + newBlock, "utf-8");
  } else {
    // Output file didn't exist yet — create it fresh
    fs.writeFileSync(absOutJS, `/** Auto-Generated Section JS **/\n` + newBlock, "utf-8");
  }

  return absOutJS;
}

// ─── SCAN PROJECT ────────────────────────────────────────────────────────────

export function scanProject(htmlFilePath) {
  if (!fs.existsSync(htmlFilePath))
    throw new Error(`File not found: ${htmlFilePath}`);
  const dir  = path.dirname(htmlFilePath);
  const html = fs.readFileSync(htmlFilePath, "utf-8");
  const $    = cheerio.load(html);
  return {
    sections:  scanSections($),
    cssFiles:  getAllCSSFiles(dir),
    htmlFiles: getAllHTMLFiles(dir),
    jsFiles:   getAllJSFiles(dir),
    dir,
  };
}

// ─── DETECT SECTION JS ───────────────────────────────────────────────────────

export function detectSectionJS(htmlFile, cloneSelector) {
  const html     = loadHTML(htmlFile);
  const $        = cheerio.load(html);
  const sourceEl = findSection($, cloneSelector);
  if (!sourceEl.length) return [];

  const { idSeeds, classSeeds } = collectSectionSeeds(sourceEl, $);
  const meaningfulIds     = idSeeds.filter((s) => s && s.length > 2);
  const meaningfulClasses = classSeeds.filter((s) => s && s.length > 2);
  if (!meaningfulIds.length && !meaningfulClasses.length) return [];

  const allJsFiles = getAllProjectJSFiles(htmlFile);
  const results    = [];

  allJsFiles.forEach((jsFile) => {
    try {
      const code         = fs.readFileSync(jsFile, "utf-8");
      const matchedSeeds = new Set();

      const seedRegex = buildStrictSeedRegex(meaningfulIds, meaningfulClasses);
      if (!seedRegex || !seedRegex.test(code)) return;

      for (const seed of [...meaningfulIds, ...meaningfulClasses]) {
        const esc = seed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp(`['"\`][^'"\`]*${esc}[^'"\`]*['"\`]`, "i").test(code))
          matchedSeeds.add(seed);
      }

      if (matchedSeeds.size > 0) {
        results.push({
          file:       jsFile,
          matches:    [...matchedSeeds],
          idSeeds:    meaningfulIds,
          classSeeds: meaningfulClasses,
        });
      }
    } catch { /* skip unreadable files */ }
  });

  return results;
}

// ─── CSS SELECTOR HELPER ─────────────────────────────────────────────────────
// Builds the correctly-scoped output CSS selector for a custom rule.
// Priority ensures child combinators (e.g. "h2" in ".lodges-title-wrap h2")
// are NEVER lost even after the rule travels through the Electron IPC round-trip
// where only r.cls survives.
function buildCSSSelector(newId, r) {
  // 1. r.selector  — full raw selector from the source stylesheet,
  //    e.g. ".lodges-title-wrap h2". Present when the rule has not been
  //    through the UI layer (direct core-to-core call).
  //
  // 2. r.cls + r.childSelector — the two parts stored by collectSectionCSSRules
  //    that survive the IPC round-trip individually:
  //    cls="lodges-title-wrap", childSelector="h2"
  //    → reconstructs ".lodges-title-wrap h2" faithfully.
  //
  // 3. r.fullSelector / r.resolvedSelector — optional UI-supplied overrides.
  //
  // 4. Bare ".cls" fallback.
  let inner;
  if (r.selector) {
    inner = r.selector;
  } else if (r.cls && r.childSelector) {
    // Use a space separator unless childSelector starts with a pseudo (: or ::)
    // to avoid ".btn-plan :hover" — it should be ".btn-plan:hover".
    const sep = r.childSelector.match(/^::?/) ? "" : " ";
    inner = `.${r.cls}${sep}${r.childSelector}`.trim();
  } else {
    inner = r.fullSelector || r.resolvedSelector || `.${r.cls}`;
  }
  return `#${newId} ${inner}`;
}

// ─── GENERATE SECTION ────────────────────────────────────────────────────────

export function generateSection(opts) {
  const {
    file,
    clone,
    name,
    placement,
    outHTML,
    outCSS    = null,
    outJS     = null,
    customRules = [],
  } = opts;

  const html     = loadHTML(file);
  const $        = cheerio.load(html, { decodeEntities: false });
  const sourceEl = findSection($, clone);
  if (!sourceEl.length) throw new Error(`Section "${clone}" not found`);

  const oldId     = sourceEl.attr("id") || "";
  const oldBase   = oldId ? oldId.replace(/-section$/, "") : "";
  const newPrefix = toKebab(name);
  const newId     = `${newPrefix}-section`;

  const clonedEl = sourceEl.clone();

  const processAttrs = (el) => {
    const globals   = ["hidden", "active", "open", "scrolled", "open-menu"];
    const classList = $(el).attr("class");

    if (classList) {
      const newClasses = classList.split(/\s+/).map((cls) => {
        if (globals.includes(cls)) return cls;
        if (oldId   && cls.startsWith(oldId   + "-"))
          return `${newPrefix}-${stripOldPrefix(cls, oldId)}`;
        if (oldBase && cls.startsWith(oldBase + "-"))
          return `${newPrefix}-${stripOldPrefix(cls, oldId)}`;
        return cls;
      });
      $(el).attr("class", newClasses.join(" "));
    }

    const id = $(el).attr("id");
    if (id) {
      $(el).attr(
        "id",
        id === oldId
          ? newId
          : `${newPrefix}-${stripOldPrefix(id, oldId)}`
      );
    }
  };

  processAttrs(clonedEl);
  clonedEl.find("*").each((_, el) => processAttrs(el));
  const newSectionHTML = $.html(clonedEl);

  const { idSeeds, classSeeds } = collectSectionSeeds(sourceEl, $);

  // Pass outJS path so it is excluded from source scanning
  const allProjectJs = getAllProjectJSFiles(file);

  // =========================================================================
  // NEW FILE MODE
  // =========================================================================
  if (outHTML.mode === "new") {
    const headAssets  = collectHeadAssets(html);
    const newHtmlDir  = path.dirname(path.resolve(outHTML.filePath));

    let resolvedJsPath = null;
    if (outJS?.filePath) {
      const absOutJS = path.resolve(outJS.filePath);
      resolvedJsPath = extractAndWriteJS(
        allProjectJs,
        absOutJS,
        idSeeds,
        classSeeds,
        oldId,
        newPrefix,
        newId,
        name
      );
    }

    let resolvedCssPath = null;
    if (outCSS?.filePath && customRules.length) {
      resolvedCssPath = path.resolve(outCSS.filePath);
      // FIX 2 applied: use buildCSSSelector so the full original selector
      // (including child combinators like ".exp-card-desc-wrap p") is
      // preserved and correctly scoped under the new section id.
      let newCssContent = `\n/* === Overrides for #${newId} === */\n`;
      customRules.forEach((r) => {
        // FIX 1 applied: r.props is now always an array of "declaration;"
        // strings, so .join(" ") produces valid CSS like "color: red; font-size: 14px;"
        newCssContent += `${buildCSSSelector(newId, r)} { ${r.props.join(" ")} }\n`;
      });
      fs.mkdirSync(path.dirname(resolvedCssPath), { recursive: true });
      if (!fs.existsSync(resolvedCssPath)) {
        fs.writeFileSync(
          resolvedCssPath,
          `/* Auto-Generated Section Overrides */\n`,
          "utf-8"
        );
      }
      fs.appendFileSync(resolvedCssPath, newCssContent, "utf-8");
    }

    const htmlDir = path.dirname(path.resolve(file));
    const existingCssLinks = [];
    const $source = cheerio.load(html);

    $source("link[rel='stylesheet']").each((_, el) => {
      const href = $source(el).attr("href");
      if (!href) return;
      if (href.startsWith("http") || href.startsWith("//")) {
        existingCssLinks.push(`  <link rel="stylesheet" href="${href}" />`);
        return;
      }
      const absPath = path.resolve(htmlDir, href);
      if (fs.existsSync(absPath)) {
        const rel = relPath(newHtmlDir, absPath);
        existingCssLinks.push(`  <link rel="stylesheet" href="${rel}" />`);
      }
    });

    const overrideCssLink = resolvedCssPath
      ? `  <link rel="stylesheet" href="${relPath(newHtmlDir, resolvedCssPath)}" />`
      : "";

    const newJsLink = resolvedJsPath
      ? `  <script src="${relPath(newHtmlDir, resolvedJsPath)}"></script>`
      : "";

    const shell = [
      `<!DOCTYPE html>`,
      `<html lang="en">`,
      `<head>`,
      `  <meta charset="UTF-8" />`,
      `  <title>${name}</title>`,
      ...headAssets,
      ...existingCssLinks,
      overrideCssLink,
      `</head>`,
      `<body>`,
      newSectionHTML,
      newJsLink,
      `</body>`,
      `</html>`,
    ]
      .filter(Boolean)
      .join("\n");

    fs.mkdirSync(path.dirname(outHTML.filePath), { recursive: true });
    fs.writeFileSync(outHTML.filePath, shell, "utf-8");

    return {
      ok:      true,
      newId,
      outHTML: outHTML.filePath,
      outCSS:  resolvedCssPath  || null,
      outJS:   resolvedJsPath   || null,
    };

  // =========================================================================
  // INJECT INTO EXISTING FILE MODE
  // =========================================================================
  } else {
    const targetHTML = loadHTML(outHTML.filePath);
    const $target    = cheerio.load(targetHTML, { decodeEntities: false });

    insertIntoDOM($target, newSectionHTML, placement);

    let resolvedJsPath = null;
    if (outJS?.filePath) {
      const absOutJS = path.resolve(outJS.filePath);
      resolvedJsPath = extractAndWriteJS(
        allProjectJs,
        absOutJS,
        idSeeds,
        classSeeds,
        oldId,
        newPrefix,
        newId,
        name
      );
    }

    if (outCSS?.filePath && customRules.length) {
      if (!isCssAlreadyLinked($target, outHTML.filePath, outCSS.filePath)) {
        const rel = relPath(
          path.dirname(outHTML.filePath),
          outCSS.filePath
        );
        $target("head").append(
          `\n  <link rel="stylesheet" href="${rel}" />`
        );
      }
    }

    if (resolvedJsPath) {
      if (!isScriptAlreadyLinked($target, outHTML.filePath, resolvedJsPath)) {
        const rel = relPath(
          path.dirname(outHTML.filePath),
          resolvedJsPath
        );
        $target("body").append(
          `\n  <script src="${rel}"></script>`
        );
      }
    }

    fs.writeFileSync(outHTML.filePath, $target.html(), "utf-8");

    let resolvedCssPath = null;
    if (outCSS?.filePath && customRules.length) {
      resolvedCssPath = outCSS.filePath;
      // FIX 2 applied: same buildCSSSelector helper used here for consistency.
      // FIX 1 applied: r.props is an array so .join(" ") is always valid.
      let newCssContent = `\n/* === Overrides for #${newId} === */\n`;
      customRules.forEach((r) => {
        newCssContent += `${buildCSSSelector(newId, r)} { ${r.props.join(" ")} }\n`;
      });

      fs.mkdirSync(path.dirname(resolvedCssPath), { recursive: true });
      if (!fs.existsSync(resolvedCssPath)) {
        fs.writeFileSync(
          resolvedCssPath,
          `/* Auto-Generated Section Overrides */\n`,
          "utf-8"
        );
      }
      fs.appendFileSync(resolvedCssPath, newCssContent, "utf-8");
    }

    return {
      ok:      true,
      newId,
      outHTML: outHTML.filePath,
      outCSS:  resolvedCssPath  || null,
      outJS:   resolvedJsPath   || null,
    };
  }
}

export function extractJSTokens(
  jsCode,
  sectionId      = "",
  sectionChildIds = [],
  file           = "",
  sectionClasses = new Set()
) {
  const tokens = [];
  const seen   = new Set();

  const allowedIds =
    new Set([sectionId, ...sectionChildIds].filter(Boolean));
  const allowedClasses =
    sectionClasses instanceof Set ? sectionClasses : new Set(sectionClasses);

  const add = (kind, value, desc) => {
    if (!value || !value.trim() || seen.has(`${kind}:${value}`)) return;
    seen.add(`${kind}:${value}`);
    tokens.push({
      id:       `${kind}_${value}`.replace(/[^a-z0-9]/gi, "_"),
      kind,
      original: value,
      desc,
      hint:     file,
    });
  };

  if (!allowedIds.size) return tokens;

  for (const m of jsCode.matchAll(
    /querySelector(?:All)?\(\s*['"`]([^'"`]+)['"`]\s*\)/g
  )) {
    const sel = m[1];
    if (sel.startsWith("#")) {
      const id = sel.slice(1);
      if (allowedIds.has(id)) add("selector", sel, "DOM selector");
    } else if (sel.startsWith(".")) {
      const cls = sel.slice(1).split(/[\s.,:#[]/)[0];
      if (allowedClasses.has(cls)) add("selector", sel, "DOM selector");
    }
  }

  for (const m of jsCode.matchAll(
    /getElementById\(\s*['"`]([^'"`]+)['"`]\s*\)/g
  )) {
    const id = m[1];
    if (allowedIds.has(id)) add("selector", "#" + id, "Element ID");
  }

  for (const id of allowedIds) {
    if (!id || id.length < 3) continue;
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re  = new RegExp(`['"\`]([^'"\`]*${esc}[^'"\`]*)['"\`]`, "g");
    for (const m of jsCode.matchAll(re)) {
      add("string", m[1], "ID reference in JS");
    }
  }

  const GLOBAL_CLASSES = new Set([
    "hidden", "active", "open", "scrolled", "is-active",
    "is-blurred", "has-active", "fade-in", "clone", "open-menu",
  ]);

  for (const m of jsCode.matchAll(
    /classList\.(?:add|remove|toggle|contains|replace)\(\s*['"`]([^'"`]+)['"`]\s*\)/g
  )) {
    const cls = m[1];
    if (!GLOBAL_CLASSES.has(cls) && allowedClasses.has(cls))
      add("string", cls, "CSS class toggle");
  }

  return tokens;
}

export function getClassesForSection(file, section) {
  const html  = fs.readFileSync(file, "utf-8");
  const clone = section.id ? `#${section.id}` : section.label;
  const $     = cheerio.load(html);
  const sourceEl = findSection($, clone);

  if (!sourceEl.length) {
    return { classes: [], visual: [], wrappers: [], layout: [], cssRules: [] };
  }

  const all = new Set();
  sourceEl.find("[class]").each((_, el) => {
    ($(el).attr("class") || "").split(/\s+/).filter(Boolean).forEach(c => all.add(c));
  });
  const allArr = [...all];

  const visualKw  = /color|text|font|bg|background|heading|title|subtitle|caption|icon|btn|button|badge|tag|label/i;
  const wrapperKw = /wrap|container|inner|outer|box|card|panel|section|block/i;

  const visual = [], wrappers = [], layout = [];
  for (const cls of allArr) {
    const entry = { cls, resolvedSelector: `.${cls}` };
    if      (visualKw.test(cls))  visual.push(entry);
    else if (wrapperKw.test(cls)) wrappers.push(entry);
    else                          layout.push(entry);
  }

  let cssRules = [];
  try {
    cssRules = collectSectionCSSRules(file, sourceEl, $);
  } catch (e) {
    console.warn("getClassesForSection: collectSectionCSSRules failed:", e.message);
  }

  const rulesByClass = {};
  for (const rule of cssRules) {
    if (!rulesByClass[rule.cls]) rulesByClass[rule.cls] = [];
    rulesByClass[rule.cls].push(rule.selector);
  }

  const annotate = (entries) =>
    entries.map((e) => ({
      ...e,
      fullSelectors: rulesByClass[e.cls] || [`.${e.cls}`],
    }));

  return {
    classes:  allArr.map(c => ({ cls: c, fullSelectors: rulesByClass[c] || [`.${c}`] })),
    visual:   annotate(visual),
    wrappers: annotate(wrappers),
    layout:   annotate(layout),
    cssRules,
  };
}

export function getJSTokensForSection(file, section) {
  const clone   = section.id ? `#${section.id}` : section.label;
  const results = detectSectionJS(file, clone);

  if (!results.length) return { hasJS: false, tokens: [], files: [] };

  const html     = fs.readFileSync(file, "utf-8");
  const $        = cheerio.load(html);
  const sourceEl = findSection($, clone);
  const { idSeeds, classSeeds } = collectSectionSeeds(sourceEl, $);
  const idSeedSet    = new Set(idSeeds);
  const classSeedSet = new Set(classSeeds);

  const tokens = [];
  const seen   = new Set();

  results.forEach(({ file: jsFile, matches }) => {
    const jsCode = fs.readFileSync(jsFile, "utf-8");

    matches.forEach(seed => {
      if (seen.has(seed)) return;
      seen.add(seed);

      const kind = idSeedSet.has(seed)    ? "id"
                 : classSeedSet.has(seed) ? "class"
                 : "selector";

      const esc   = seed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const usage = jsCode.match(new RegExp(`[^\n]*${esc}[^\n]*`));
      const desc  = usage
        ? usage[0].trim().slice(0, 80)
        : `Referenced in ${path.basename(jsFile)}`;

      tokens.push({
        id:       `t_${seed.replace(/[^a-z0-9]/gi, "_")}`,
        original: seed,
        kind,
        desc,
        hint:     path.basename(jsFile),
      });
    });
  });

  return {
    hasJS:  true,
    tokens,
    files:  results.map(r => r.file),
    idSeeds,
    classSeeds,
  };
}

export function patchScriptTagIntoHTML(htmlFilePath, absJsFilePath) {
  try {
    const htmlContent = fs.readFileSync(htmlFilePath, "utf-8");
    const $doc        = cheerio.load(htmlContent, { decodeEntities: false });

    const htmlDir = path.dirname(path.resolve(htmlFilePath));
    const relJs   = path.relative(htmlDir, path.resolve(absJsFilePath)).replace(/\\/g, "/");

    let alreadyLinked = false;
    $doc("script[src]").each((_, el) => {
      const src = $doc(el).attr("src");
      if (src && src.replace(/\\/g, "/") === relJs) alreadyLinked = true;
    });

    if (!alreadyLinked) {
      $doc("body").append(`\n  <script src="${relJs}"></script>`);
      fs.writeFileSync(htmlFilePath, $doc.html(), "utf-8");
    }
    return true;
  } catch (e) {
    console.error("patchScriptTagIntoHTML failed:", e.message);
    return false;
  }
}
