# ⚡ Section Generator v2.0

> Clone any HTML section with its CSS & JavaScript intact — automatically. No broken selectors. No duplicate IDs. No style bleeding.

---

## The Problem

Every frontend developer knows this pain:

- You find a perfect section in your old project
- You copy the HTML
- Then spend the next hour fixing:
  - ❌ Broken CSS class names
  - ❌ JS selectors pointing to wrong elements
  - ❌ Duplicate IDs causing conflicts
  - ❌ Styles bleeding into other sections

**Section Generator solves all of this in 5 steps.**

---

## Features

- ✅ Auto-scans your entire HTML project
- ✅ Clones any section with CSS & JS intact
- ✅ Remaps all JS selectors automatically
- ✅ Injects at exact position in your HTML
- ✅ Override CSS class-by-class for the clone
- ✅ Write custom JS or auto-generate from source logic
- ✅ No installation needed — just download and run

---

## Option 1 — Download & Run (No Setup)

Download the `.exe` and run it directly — no Node.js or npm required.

🔗 [Download Section Generator V2.0](https://surbhi080.gumroad.com/l/ftxmit)

---

## Option 2 — Run from Source

```bash
# Install dependencies
npm install

# Start the desktop app
npm start
```

The app will open as a desktop window powered by Electron.

---

## How It Works

```
1. SCAN     → Point the tool at your HTML file
2. SELECT   → Pick the section you want to clone
3. CSS      → Optionally override styles class-by-class
4. JS       → Auto-detect JS or write your own
5. GENERATE → Clean, conflict-free section injected at exact position
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Desktop App | Electron.js |
| Server | Node.js, Express.js |
| HTML Parsing | Cheerio.js |
| Bundler | esbuild |
| Frontend | HTML, CSS, JavaScript |

---

## License

MIT — free to use, modify, and share. See [LICENSE](./LICENSE) for details.

---

## Author

**Surbhi Jha** — Full Stack Developer & MCA Student

[LinkedIn](https://linkedin.com/in/surbhi-jha-65000a2a3) · [GitHub](https://github.com/sjha1101)
