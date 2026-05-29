# Section Generator v3.2

Clone, rename and inject CSS-matched HTML sections — via **CLI** or **GUI**.

---

## Install

```
npm install
```

---

## GUI (recommended)

```
node server.js
```

Open **http://localhost:3000** in your browser.

The GUI will:

1. Scan your project from the path you enter
2. Let you pick a section to clone
3. Ask where to place it
4. Ask where to save the HTML/CSS output
5. Let you add CSS overrides class-by-class
6. Hit **Generate** — files are written on the server, no copy-paste needed

---

## CLI

### List sections

```
node cli.js list --file index.html
```

---

### Add section — Interactive mode

Prompts you through placement and output step by step:

```
node cli.js add section --file index.html --clone heroSection --name "New Hero"
```

---

### Add section — Non-interactive mode (all on ONE line)

Works on **Windows CMD, PowerShell, bash, zsh** — no backslash continuation needed:

```
node cli.js add section --file index.html --clone lodges-section --name "Lodges Copy" --placement before --target gallery-section --html-out lodges-copy.html --html-mode new --css-out lodges-copy.css --css-mode new
```

#### All flags

| Flag          | Values                     | Notes                                   |
| ------------- | -------------------------- | --------------------------------------- |
| `--file`      | path                       | Source HTML file (required)             |
| `--clone`     | id or class                | Section to clone (required)             |
| `--name`      | string                     | New section name (required)             |
| `--placement` | `before` / `after` / `end` | Triggers non-interactive mode           |
| `--target`    | section label              | Required when placement is before/after |
| `--html-out`  | filename or abs path       | HTML output file                        |
| `--html-mode` | `new` / `inject`           | Create or inject into existing          |
| `--css-out`   | filename or abs path       | CSS output file                         |
| `--css-mode`  | `new` / `append`           | Create or append to existing            |

> **Windows tip:** never use `\` line continuation in CMD.  
> Put all flags on **one line** and it works perfectly.

---

## Architecture

```
core.js    — shared engine (scan, clone, CSS, write)
cli.js     — terminal interface (interactive + non-interactive)
server.js  — Express API server for the GUI
index.html — GUI wizard (calls /api/scan, /api/classes, /api/generate)
```

### API endpoints (server.js)

| Method | Path            | Body              | Returns                                  |
| ------ | --------------- | ----------------- | ---------------------------------------- |
| POST   | `/api/scan`     | `{ file }`        | `{ sections, cssFiles, htmlFiles, dir }` |
| POST   | `/api/classes`  | `{ file, clone }` | `{ classes, oldPrefix }`                 |
| POST   | `/api/generate` | full opts object  | `{ ok, result }`                         |
