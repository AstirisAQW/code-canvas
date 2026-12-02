# Code Canvas (code-map)

Code Canvas is a web application. It shows the structure of a local codebase as an interactive node graph. The user opens a folder from the browser. The tool reads each file, finds the import statements, and draws a graph. Each node shows the full source code of one file. Each edge connects an import line in one file to the matching export line in another file.

Code Canvas reads files with the browser File System Access API. The tool does not send files to a server.

## Features

- The tool reads a local folder and keeps all files in the browser.
- Each node shows the full source code of one file, at any zoom level.
- The tool draws an edge from each import line to its matching export line.
- The tool arranges nodes by dependency layer. Imports flow in one direction across the graph.
- The interface has a dark theme and a light theme. The graph has a separate theme setting.
- The user can hide selected files from the graph.
- The tool includes a sample project. The user can load this project without opening a folder.

## Requirements

- Node.js and npm.
- A Chromium-based browser, for example Google Chrome or Microsoft Edge. Code Canvas needs the File System Access API. Firefox and Safari do not support this API at this time.

## Installation

1. Clone the repository.
   ```bash
   git clone <repository-url>
   cd code-map
   ```
2. Install the dependencies.
   ```bash
   npm install
   ```
3. Start the development server.
   ```bash
   npm run dev
   ```
4. Open the URL that the terminal shows in the browser.

## Usage

1. Open Code Canvas in the browser.
2. Click **Open Folder** in the sidebar.
3. Select a project folder in the dialog box.
4. Wait for the tool to read the files and build the graph.
5. Pan and zoom the graph to read the code inside each node.
6. Click a file in the sidebar tree to focus its node in the graph.
7. Click the hide icon next to a file to remove it from the graph.
8. Click the layout icon in the top-left toolbar to re-arrange the nodes.

To try Code Canvas without a project, click **Load Sample Project** on the empty canvas.

### Supported file types

The tool reads files with these extensions: `.ts`, `.tsx`, `.js`, `.jsx`, `.css`, `.html`, `.json`, `.md`.

The tool skips these directories: `node_modules`, `.git`, `dist`, `build`, `.next`, `coverage`, `.cache`, `vendor`, `.turbo`.

The tool skips project configuration files, for example `package.json` and `tsconfig.json`, even when their extension is allowed.

The tool skips a file that is larger than 512 KB.

## Available scripts

| Command | Action |
|---|---|
| `npm run dev` | Start the development server. |
| `npm run build` | Check the TypeScript types and build the production bundle. |
| `npm run lint` | Run ESLint on the codebase. |
| `npm run preview` | Preview the production build locally. |

## Technology

Code Canvas uses React, TypeScript, Vite, Tailwind CSS, and the `@xyflow/react` graph library.

```bash
npm run lint
npm run build
```

## Ideas

- Add a search function for files and symbols.
- Add support for more languages and file extensions.

## License

This repository does not yet state a license. Contact the maintainer before you reuse this code in another project.