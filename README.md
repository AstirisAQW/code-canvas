# Code Canvas

Code Canvas is a client-only web application that visualizes a local folder or public GitHub repository as an interactive dependency graph. Each node displays the full syntax-highlighted source code of one file, and each edge connects an import line to the matching export line in another file.

Local folders are read directly in the browser without uploading files to any server. Public GitHub repositories are fetched directly from GitHub's Trees API and `raw.githubusercontent.com` in the browser.

## Features

- **Local folders & public GitHub repositories:** Open a local folder (File System Access API with `<input webkitdirectory>` fallback) or paste any public GitHub URL (`owner/repo`, `/tree/<branch>/<subpath>`).
- **Large repo subfolder picker:** Repositories with over 150 supported source files open an interactive in-memory subfolder picker before downloading.
- **Shareable GitHub links:** Open `/?repo=owner/repo` (with optional `&branch=` and `&path=`) to auto-load a repository on page open.
- **Line-to-line dependency tracing:** Traces single-line, multi-line, side-effect, and barrel re-export ES imports across dependency layers.
- **Search palette (`Cmd/Ctrl+K`):** Fuzzy search across files, extracted symbols, and code lines with instant viewport jumps.
- **Interactive trace HUD & controls:** Click a card to focus its connected files, collapse or auto-arrange cards with Undo (`Cmd/Ctrl+Z`), and switch between dark and light themes.
- **Sample project:** Explore the built-in sample project without opening a folder.

## Requirements

- Node.js 20+ and npm.
- Any modern desktop or mobile browser (Chromium, Firefox, or Safari).

## Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd code-canvas
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Open the URL shown in the terminal.

## Usage

- Click **Open Local Folder** to map a project from disk.
- Click **Open GitHub Repo** and enter `owner/repo` or a GitHub URL (including `/tree/<branch>/<subpath>`).
- Share a loaded GitHub workspace by copying the `?repo=owner/repo` URL from your browser address bar.
- Press `Cmd/Ctrl+K` to search files, symbols, or code lines, `Cmd/Ctrl+B` to toggle the sidebar, `T` to open the trace drawer, and `?` for the legend and shortcut reference.
- Click **Explore Sample Project** on the empty canvas to try Code Canvas immediately.

### Supported file types

- **Extensions:** `.ts`, `.tsx`, `.js`, `.jsx`, `.css`, `.html`, `.json`, `.md`
- **Skipped directories:** `node_modules`, `.git`, `dist`, `build`, `.next`, `coverage`, `.cache`, `vendor`, `.turbo`
- **Skipped files:** Lockfiles and root project configs (`package.json`, `tsconfig.json`, `vite.config.ts`, `README.md`, etc.) and files over 512 KB.

## Available scripts

| Command           | Action                                                                |
| ----------------- | --------------------------------------------------------------------- |
| `npm run dev`     | Start the Vite development server.                                    |
| `npm test`        | Run Vitest unit tests.                                                |
| `npm run lint`    | Run ESLint across the codebase.                                       |
| `npm run build`   | Type-check with TypeScript and build the production bundle (`dist/`). |
| `npm run preview` | Preview the production build locally.                                 |

## Deploying on Vercel

Code Canvas builds to a pure static SPA (`dist/`) with no backend or custom routing config required (`/?repo=owner/repo` query parameters resolve directly to `index.html`):

- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`

## Technology

React 19, TypeScript, Vite, Tailwind CSS v4, `@xyflow/react`, and Vitest.

## License

This repository does not yet state a license. Contact the maintainer before reusing this code in another project.
