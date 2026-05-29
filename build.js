/**
 * build.js  —  run with:  node build.js
 *
 * Bundles core.mjs + all its npm dependencies (cheerio, etc.) into a single
 * CommonJS file: core.bundle.cjs
 *
 * This means the distributed .exe only needs to carry:
 *   main.js  preload.js  index.html  style.css  core.bundle.cjs
 * No node_modules directory required.
 */

const esbuild = require("esbuild");
const path    = require("path");
const fs      = require("fs");

async function build() {
  console.log("⚙  Bundling core.mjs …");

  await esbuild.build({
    entryPoints: [path.join(__dirname, "core.mjs")],
    bundle:      true,
    platform:    "node",
    target:      "node18",
    format:      "cjs",
    outfile:     path.join(__dirname, "core.bundle.cjs"),
    external:    [
      "electron", "fs", "path", "os", "crypto", "stream",
      "buffer", "util", "events", "url", "http", "https",
      "zlib", "assert", "child_process",
    ],
    logLevel:    "info",
    minify:      false,
    sourcemap:   false,
  });

  const size = fs.statSync(path.join(__dirname, "core.bundle.cjs")).size;
  console.log(`✅  core.bundle.cjs written  (${(size / 1024).toFixed(1)} KB)`);
}

build().catch((e) => {
  console.error("❌  Build failed:", e.message);
  process.exit(1);
});