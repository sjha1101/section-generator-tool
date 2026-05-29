import fs from "fs";
import path from "path";
import * as cheerio from "cheerio";
import chalk from "chalk";
import inquirer from "inquirer";

import {
  toKebab,
  pad,
  loadHTML,
  getAllCSSFiles,
  getAllHTMLFiles,
  getAllJSFiles,
  scanSections,
  findSection,
  generateSection,
  detectSectionJS,
} from "./core.js";

const { prompt } = inquirer;

const C = {
  brand: chalk.hex("#6F4E37").bold,
  gold: chalk.hex("#C9A96E"),
  success: chalk.hex("#4CAF50").bold,
  error: chalk.hex("#EF5350").bold,
  warn: chalk.hex("#FFA726"),
  info: chalk.hex("#42A5F5"),
  dim: chalk.dim,
  bold: chalk.bold,
  cyan: chalk.cyan,
};

const LINE = C.gold("─".repeat(62));
const DLINE = C.gold("═".repeat(62));

function banner() {
  console.log("\n" + DLINE);
  console.log(
    C.brand("   ⚙  SECTION GENERATOR  ") +
      C.gold("— Smart CSS + JS Clone")
  );
  console.log(DLINE + "\n");
}

function stepHeader(n, title) {
  console.log("\n" + LINE);
  console.log(C.gold(`\n  ── STEP ${n} ──  `) + C.bold(title) + "\n");
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const flags = {};
  const positional = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      if (a.includes("=")) {
        const eq = a.indexOf("=");
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        const next = args[i + 1];
        if (next && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(a);
    }
  }

  return { cmd: positional.join(" ").trim(), flags };
}

// ─── STEP 1: PLACEMENT ───
async function askPlacement(sections) {
  stepHeader(1, "Where should the new section go?");
  console.log(C.gold("  1)") + " Before a section");
  console.log(C.gold("  2)") + " After a section");
  console.log(C.gold("  3)") + " Append at end of <main>");
  console.log();

  const { typeChoice } = await prompt([
    {
      type: "input",
      name: "typeChoice",
      message: "✔ Placement:",
      validate: (v) => [1, 2, 3].includes(Number(v)) || "Enter 1, 2 or 3",
    },
  ]);

  const choice = Number(typeChoice);
  if (choice === 3) return { type: "end" };

  console.log();
  sections.forEach((s, i) => {
    console.log(
      C.gold(`  ${i + 1})`) +
        ` <${s.tag}>` +
        (s.id ? ` #${s.id}` : "") +
        (s.cls ? C.dim(` .${s.cls.split(" ")[0]}`) : "")
    );
  });
  console.log();

  const { sectionChoice } = await prompt([
    {
      type: "input",
      name: "sectionChoice",
      message: choice === 1 ? "✔ Before which section?" : "✔ After which section?",
      validate: (v) => {
        const n = Number(v);
        return (!isNaN(n) && n >= 1 && n <= sections.length) || `Enter 1-${sections.length}`;
      },
    },
  ]);

  const selected = sections[Number(sectionChoice) - 1];
  return { type: choice === 1 ? "before" : "after", target: selected.label };
}

// ─── STEP 2: HTML OUTPUT ───
async function askHTMLOutput(file, newPrefix) {
  stepHeader(2, "HTML Output");
  const dir = path.dirname(file);
  const htmlFiles = getAllHTMLFiles(dir).map((f) => path.relative(dir, f));

  console.log(C.gold("  1)") + " Create standalone HTML (section only)");
  console.log(C.gold("  2)") + " Inject into existing HTML file");
  console.log();

  const { outputChoice } = await prompt([
    {
      type: "input",
      name: "outputChoice",
      message: "✔ HTML output:",
      validate: (v) => [1, 2].includes(Number(v)) || "Enter 1 or 2",
    },
  ]);

  if (Number(outputChoice) === 1) {
    const { filename } = await prompt([
      {
        type: "input",
        name: "filename",
        default: `${newPrefix}.html`,
        message: "✔ New HTML filename:",
      },
    ]);
    return { mode: "new", filePath: path.join(dir, filename.trim()) };
  }

  console.log();
  htmlFiles.forEach((f, i) => console.log(C.gold(`  ${i + 1})`) + ` ${f}`));
  console.log();

  const { fileChoice } = await prompt([
    {
      type: "input",
      name: "fileChoice",
      message: "✔ Select HTML file:",
      validate: (v) => {
        const n = Number(v);
        return (!isNaN(n) && n >= 1 && n <= htmlFiles.length) || `Enter 1-${htmlFiles.length}`;
      },
    },
  ]);

  return {
    mode: "inject",
    filePath: path.join(dir, htmlFiles[Number(fileChoice) - 1]),
  };
}

// ─── STEP 3: CSS CHANGES (only if user wants overrides) ───
async function askCSSChanges(classes) {
  stepHeader(3, "CSS Changes");
  console.log(
    C.dim("  Class names are preserved as-is in the clone.\n") +
    C.dim("  Only edit here if you want to OVERRIDE styles for this clone.\n")
  );

  if (!classes.length) {
    console.log(C.warn("  No classes found in section.\n"));
    return [];
  }

  console.log(C.dim(`  Found ${classes.length} classes in section\n`));

  const { wantCSS } = await prompt([
    {
      type: "confirm",
      name: "wantCSS",
      message: "Override any CSS for this clone?",
      default: false,
    },
  ]);

  if (!wantCSS) return [];

  const rules = [];

  for (const cls of classes) {
    const { edit } = await prompt([
      { type: "confirm", name: "edit", message: `Edit .${cls}?`, default: false },
    ]);
    if (!edit) continue;

    const props = [];
    console.log(C.dim("  Enter CSS properties one per line. Empty line to finish."));

    while (true) {
      const { prop } = await prompt([
        { type: "input", name: "prop", message: `  .${cls} ▸` },
      ]);
      if (!prop.trim()) break;
      props.push(prop.endsWith(";") ? prop : prop + ";");
    }

    if (!props.length) continue;
    rules.push({ cls, props });
  }

  return rules;
}

// ─── STEP 4: CSS OUTPUT (only when there are overrides) ───
async function askCSSOutput(file, newPrefix) {
  stepHeader(4, "CSS Output");
  const dir = path.dirname(file);

  const { cssFileName } = await prompt([
    {
      type: "input",
      name: "cssFileName",
      default: `${newPrefix}.css`,
      message: "✔ CSS filename:",
    },
  ]);

  return { mode: "new", filePath: path.join(dir, cssFileName) };
}

// ─── STEP 5: JS (auto-detect, always new file if JS found) ───
async function askJSOutput(file, newPrefix, hasJS) {
  stepHeader(5, "JavaScript");

  if (!hasJS) {
    console.log(C.dim("  No JS detected for this section. Skipping.\n"));
    return null;
  }

  console.log(
    C.info("  JS detected for this section.\n") +
    C.dim("  A new JS file will be created with the same logic,\n") +
    C.dim("  with section ID references updated to the new ID.\n")
  );

  const { jsFileName } = await prompt([
    {
      type: "input",
      name: "jsFileName",
      default: `${newPrefix}.js`,
      message: "✔ JS output filename:",
    },
  ]);

  return { mode: "new", filePath: path.join(path.dirname(file), jsFileName) };
}

// ─── MAIN: ADD SECTION ───
async function addSection(flags) {
  banner();

  const { file, clone, name } = flags;
  if (!file || !clone || !name) {
    console.log(C.error("\nMissing --file --clone --name\n"));
    process.exit(1);
  }

  const html = loadHTML(file);
  const $ = cheerio.load(html);
  const sourceEl = findSection($, clone);

  if (!sourceEl.length) {
    console.log(C.error(`Section "${clone}" not found`));
    process.exit(1);
  }

  const newPrefix = toKebab(name);

  // Collect unique classes for CSS step
  const classSet = new Set();
  sourceEl.find("*").each((_, el) => {
    const cls = $(el).attr("class");
    if (cls) cls.split(/\s+/).forEach((c) => classSet.add(c));
  });

  // Detect if section has any related JS
  const detectedJS = detectSectionJS(file, clone);
  const hasJS = detectedJS.length > 0;

  if (hasJS) {
    console.log(C.success(`\n✓ JS detected in ${detectedJS.length} file(s):`));
    detectedJS.forEach((item) => {
      console.log(C.gold(`  • ${path.basename(item.file)}`) + C.dim(` (matches: ${item.matches.join(", ")})`));
    });
  } else {
    console.log(C.warn("\n  No JS detected for this section."));
  }

  console.log();

  const sections = scanSections($);
  const placement = await askPlacement(sections);
  const outHTML = await askHTMLOutput(file, newPrefix);
  const customRules = await askCSSChanges([...classSet].filter(Boolean));

  let outCSS = null;
  if (customRules.length) {
    outCSS = await askCSSOutput(file, newPrefix);
  }

  const outJS = await askJSOutput(file, newPrefix, hasJS);

  const result = generateSection({
    file,
    clone,
    name,
    placement,
    outHTML,
    outCSS,
    outJS,
    customRules,
    jsRenames: [],
  });

  console.log("\n" + DLINE);
  console.log(C.success("  ✅ SECTION CLONED\n"));
  console.log(C.bold("  HTML → ") + C.gold(result.outHTML));
  if (result.outCSS) console.log(C.bold("  CSS  → ") + C.gold(result.outCSS));
  if (result.outJS) console.log(C.bold("  JS   → ") + C.gold(result.outJS));
  console.log(C.bold("  ID   → ") + C.info(`#${result.newId}`));
  console.log("\n" + DLINE + "\n");
}

function listSections(file) {
  banner();
  const html = loadHTML(file);
  const $ = cheerio.load(html);
  const sections = scanSections($);

  sections.forEach((s) => {
    console.log(
      C.gold(` ${pad(s.index)}.`) +
        ` <${s.tag}>` +
        (s.id ? ` #${s.id}` : "") +
        (s.cls ? C.dim(` .${s.cls.split(" ").join(" .")}`) : "")
    );
  });
  console.log();
}

function showHelp() {
  banner();
  console.log(C.bold("Commands\n"));
  console.log(C.gold("list") + C.dim("             List all sections in HTML file"));
  console.log(C.gold("add section") + C.dim("      Clone a section interactively"));
  console.log();
  console.log("Examples:");
  console.log("  node cli.js list --file index.html");
  console.log();
  console.log('  node cli.js add section --file index.html --clone hero-section --name "New Hero"');
  console.log();
}

const { cmd, flags } = parseArgs(process.argv);

if (cmd.includes("list")) {
  listSections(flags.file || "index.html");
} else if (cmd.includes("add section") || cmd.includes("add")) {
  addSection(flags).catch((err) => {
    console.error(C.error("\n✗ Error: ") + err.message);
  });
} else {
  showHelp();
}