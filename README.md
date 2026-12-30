# Code Canvas

Code Canvas shows a local folder or a public GitHub repository as a map in your browser. Each card is one file with its full code. Each line joins an import to the matching export.

There is no server. The files in a local folder never leave your browser.

![Code Canvas with App.tsx selected and lines joining it to the files it imports](docs/images/preview.png)

## Quick start

You need [Node.js](https://nodejs.org) 22.13 or newer (version 22), or 24 or newer.

```bash
git clone https://github.com/AstirisAQW/code-canvas.git
cd code-canvas
npm install
npm run dev
```

Open the address shown in the terminal, then choose one:

- **Open Local Folder** maps a project on your computer.
- **Open GitHub Repo** takes `owner/repo` or a GitHub link. Links to a branch, folder, file or commit also work. A file link opens the folder that holds the file.
- **Explore Sample Project** opens a small built-in example.

## Run with Docker

You need [Docker](https://www.docker.com/products/docker-desktop/). You do not need Node.js. Run these commands from the main folder of the repository:

```bash
docker build -t code-canvas .
docker run -d --name code-canvas -p 8080:80 code-canvas
```

Open `http://localhost:8080`.

- **Stop:** `docker stop code-canvas`
- **Start again:** `docker start code-canvas`
- **After a code change:** run `docker rm -f code-canvas`, then build and run again.

## Features

- **Follow imports line by line.** Select a card to highlight the files it uses and the files that use it.
- **Focus view.** Press `F` to see only the selected file and its direct connections. Files that use it are on the left, files it uses are on the right.

  ![Focus view with only App.tsx and the files directly connected to it](docs/images/focus-view.png)

- **Search.** Find files, symbols and lines of code, and jump to them.

  <img src="docs/images/search.png" alt="Search results for useAuth, grouped into files, symbols and code" width="600">

- **Arrange the map.** Drag, collapse, expand or auto-arrange cards. Undo is available for a few seconds after you arrange, collapse or expand all cards, or close a project.
- **Save as PNG.** Export the whole map or only the focus view. Very large maps are scaled down to fit browser limits.
- **Share a GitHub map.** Copy the address from your browser: `/?repo=owner/repo`, with optional `&branch=` and `&path=`.
- **Dark and light themes.**

## Shortcuts

| Key          | Action                                                             |
| ------------ | ------------------------------------------------------------------ |
| `Ctrl/Cmd+K` | Search                                                             |
| `Ctrl/Cmd+B` | Show or hide the sidebar                                           |
| `F`          | Focus on the selected file                                         |
| `T`          | List the connections of the selected file                          |
| `Alt+←`      | Go back to the previous file                                       |
| `Ctrl/Cmd+Z` | Undo, while the undo message is shown                              |
| `?`          | Show the legend and shortcuts                                      |
| `Esc`        | Close the open panel, leave the focus view, or clear the selection |

## What is traced

- `import` and `export ... from`, on one or more lines
- Imports without names, such as `import './setup'`
- On-demand imports with a fixed path, such as `import('./page')`, also with `.then((m) => m.Page)` or `const { Page } = await`
- Path aliases from `paths` and `baseUrl` in `tsconfig*.json` and `jsconfig*.json`, including relative `extends`. If no config explains `@/`, the app tries the opened folder and its `src` folder.

Not traced: installed packages, `require()`, CSS `@import`, paths built from variables, and aliases set only in `vite.config.ts`.

## Files and limits

- **Shown:** `.ts`, `.tsx`, `.js`, `.jsx`, `.css`, `.html`, `.json` and `.md` files up to 512 KB.
- **Skipped folders:** `node_modules`, `dist`, `build`, `coverage`, `vendor`, and every folder whose name starts with a dot, such as `.git` and `.github`. You can still open such a folder directly.
- **Skipped files, in every folder:** `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`, `eslint.config.js`, `index.html` and `README.md`.
- **Large projects:** Cards open collapsed when there are more than 25 files or 15,000 lines. A single file over 500 lines also opens collapsed. So does a minified file (over 40,000 characters on very long lines), and its code is shown without colours. **Expand all** is off above 15,000 lines.
- **Large GitHub repositories:** Above 150 files, you choose a folder first, or load the first 150 files. If GitHub cannot list every file of a very large folder, the sidebar warns that files can be missing.
- **GitHub access:** Only public repositories work. GitHub allows 60 requests an hour without an account. Opening a repository usually takes one or two.

## Privacy

- Local files are read in the browser and are not uploaded.
- GitHub repositories are downloaded from GitHub straight to your browser.
- The page loads its fonts from Google Fonts. Your code is not sent there.

## Development

| Command           | Action                                          |
| ----------------- | ----------------------------------------------- |
| `npm run dev`     | Start the development server                    |
| `npm test`        | Run the tests                                   |
| `npm run lint`    | Check the code style                            |
| `npm run build`   | Check the types and build the site into `dist/` |
| `npm run preview` | Open the built site locally                     |

GitHub Actions runs lint, tests and build on every push and pull request. Before you add code, look in [docs/code-map.md](docs/code-map.md) for code that you can reuse.

The app is built with React, TypeScript, Vite, Tailwind CSS and [React Flow](https://reactflow.dev).

## Deployment

The build is a static site, so any static host works. On Vercel, use the **Vite** preset, `npm run build` as the build command and `dist` as the output folder.
