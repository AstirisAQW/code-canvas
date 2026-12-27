# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Code Canvas shows a local folder or a public GitHub repository as a map. Each card is one file with its full code, and each line on the map joins an import to the matching export. It runs only in the browser; there is no server.

## Commands

```powershell
npm run dev
npm test                                                    # all tests
npx vitest run src/domain/graph/importParser.test.ts        # one test file
npm run lint
npx tsc -b --noEmit                                         # type check only
npm run build                                               # type check + dist/
```

## How it works

```text
folder / GitHub / sample -> FileNodeData[] -> parseDependencies -> computeDependencyLayers
                         -> buildFlowGraph -> React Flow nodes and edges -> GraphCanvas
```

- `src/domain/`: pure logic, such as import parsing, layers, search, GitHub URLs, and which files are allowed. No React, no browser, no imports from other layers.
- `src/infrastructure/`: reads folders and GitHub, and turns the domain graph into React Flow (`reactflow/graphAdapter.ts`).
- `src/application/`: React hooks. `useWorkspace.ts` owns nearly all app state; `App.tsx` passes it to the components.
- `src/presentation/`: components and theme.

**Loading:** every load goes through `createExclusiveLoadRunner` (`exclusiveLoad.ts`). A new load cancels the one before it. Pass its `signal` on and call `throwIfAborted` after each wait, or an old load can overwrite a newer one.

**Layout happens twice:** `buildFlowGraph` places cards by estimated height. When React Flow has measured them, `useAutoLayoutOnMeasure` places them again with real sizes. Collapsing or expanding sets `pendingLayoutUpdate`, and `useRelayoutOnMeasureChange` moves the other cards once the new height is known.

**GitHub:** repositories over `LARGE_REPO_THRESHOLD` files must be narrowed to a subfolder before download. The open repository is kept in the URL (`?repo=`, `&branch=`, `&path=`).

## Rules

- **Private by design:** local files never leave the browser. Do not add a server, uploads or analytics that send code.
- Keep `graphAdapter.ts` functions pure, and return the same array or node when nothing changed. Cards are memoized, so needless new objects make large maps slow.

## Reuse before you write

- Before you add a function, component or constant, look in `docs/code-map.md` and search the code. Use or extend what exists.
- Add new shared code, and any change to a main process, to the map in the same change. List only what other code should reuse.
- "Known copies" in the map lists code that exists twice. When you change one, change the others or merge them, and update the list.

## Easy to get wrong

- **Line numbers start at 0** everywhere in the code (edges, handles, symbols, search results, highlights). Add 1 only when showing them.
- `FILE_NODE_METRICS` in `nodeMetrics.ts` sets where connection points and highlights sit. If the card header, padding or line height changes, change it there too, or the lines miss their code.
- Edges attach to handles named `src-<line>` and `tgt-<line>`. `graphAdapter.ts` and `FileNodeConnectionHandles.tsx` must use the same names.
- `stripCommentsPreservingLines` must keep the number of lines the same, or every edge points at the wrong line.
- Relative imports and path aliases become edges, but only when the target file is loaded. Packages are skipped. Aliases come from `tsconfig*.json` and `jsconfig*.json`; the loaders return these as `aliasConfigs`, and most are not shown as cards.
- `EXCLUDED_FILES` in `filePolicy.ts` matches by name in every folder, so a nested `index.html` or `README.md` is hidden too.
- TypeScript allows only erasable syntax: no `enum` and no constructor parameter properties. Type imports need `import type`.
