# Code map

Look here before you write a new function. This lists only shared code and the main processes, not every function. Paths are relative to `src/`.

## Main processes

| Process | Path through the code |
|---|---|
| Open a local folder | `useWorkspace` -> `readDirectory` or `readFileList` (`infrastructure/fileSystem.ts`) |
| Open a GitHub repository | `parseGitHubRepoInput` -> `inspectGitHubRepository` -> `downloadGitHubFiles` (both use `filterGitHubTree`). If GitHub cuts off the list, `inspectGitHubFolder` reads one folder again |
| Draw the map | `createAliasResolver` -> `parseDependencies` -> `computeDependencyLayers` -> `buildFlowGraph` -> `GraphCanvas` |
| Search | `useSearchPalette` -> `buildSearchIndex` (uses `extractSymbols`) -> `executeSearch` (uses `fuzzyMatch`) |
| Focus view | `enterFocusView` in `useWorkspace` -> `buildFocusView` -> `GraphCanvasInner` (the full map does not change) |
| Save the map as a picture | `exportMapPng` (`infrastructure/exportPng.ts`) |

## Reuse: logic

| I need to... | Use | File |
|---|---|---|
| Decide if a file may be shown | `isAllowedFile`, `isSkippedFolder`, `MAX_FILE_SIZE_BYTES` | `domain/workspace/filePolicy.ts` |
| Know if a file is minified and too slow to colour | `isDenseCode` | `domain/workspace/filePolicy.ts` |
| Replace all project state at once (open, close, undo) | `applyWorkspace` | `application/useWorkspace.ts` |
| Move other cards after a card changes height | `addHeightChange`, `removeHeightChange` | `application/useRelayoutOnMeasureChange.ts` |
| Get the language of a file | `getLanguageForExtension` | `domain/workspace/filePolicy.ts` |
| Know if a file defines import aliases | `isAliasConfigFile` | `domain/workspace/filePolicy.ts` |
| Find what an import like `@/x` means | `createAliasResolver` | `domain/graph/pathAliases.ts` |
| Join a relative path to a file's path | `resolvePath` | `domain/graph/importParser.ts` |
| Build the folder tree | `buildWorkspaceTree`, `isParentOf` | `domain/workspace/workspaceTree.ts` |
| Get the folder part of a path | `getDirectory` | `domain/workspace/workspaceTree.ts` |
| Remove comments but keep the lines | `stripCommentsPreservingLines` | `domain/graph/importParser.ts` |
| List the names in `{ a, b: c }` | `extractDestructuredNames` | `domain/graph/importParser.ts` |
| Match text while searching | `fuzzyMatch`, `substringMatch` | `domain/search/fuzzyMatch.ts` |
| Clean a GitHub branch or folder path | `normalizeGitHubBranch`, `normalizeGitHubSubpath` | `domain/github/githubUrl.ts` |
| Find the wrong field in the GitHub form | `findInvalidGitHubField` | `domain/github/githubUrl.ts` |
| Know if GitHub listed all files of a folder | `isFolderListComplete` | `infrastructure/githubRepository.ts` |
| Put a path in a web address | `encodePathSegments` | `domain/github/githubUrl.ts` |
| Read or write the `?repo=` address | `parseGitHubQueryParams`, `buildGitHubQueryString`, `syncUrlWithGitHubTarget` | `domain/github/githubUrl.ts`, `application/workspaceErrors.ts` |
| Let a new load cancel the old one | `createExclusiveLoadRunner` | `application/exclusiveLoad.ts` |
| Stop when a load is cancelled | `throwIfAborted` | `infrastructure/concurrency.ts` |
| Check if an error means "cancelled" | `isAbortError` | `infrastructure/concurrency.ts` |
| Let the browser draw before going on | `nextFrame` | `infrastructure/concurrency.ts` |
| Do many downloads or reads, a few at a time | `runWithConcurrency` | `infrastructure/concurrency.ts` |
| Turn an error into a message | `formatWorkspaceError`, `formatGitHubError`, `getSharedLinkError`, `INVALID_FIELD_ERRORS` | `application/workspaceErrors.ts` |
| Find where a code line sits on a card | `getLineCenterOffsetY` | `infrastructure/reactflow/nodeMetrics.ts` |
| Check if all cards may be expanded at once | `canExpandAllNodes`, `EXPAND_ALL_LINE_LIMIT` | `infrastructure/reactflow/graphAdapter.ts` |
| Move, dim, collapse or restyle cards and lines | the functions in `graphAdapter.ts` | `infrastructure/reactflow/graphAdapter.ts` |
| Show one file and its connections | `buildFocusView`, `isInFocusView` | `infrastructure/reactflow/graphAdapter.ts` |

## Reuse: screens

| I need to... | Use | File |
|---|---|---|
| Join class names | `cn` | `presentation/theme/cn.ts` |
| Color a file by its type | `getFileColor` | `presentation/theme/fileTypeColors.ts` |
| Get map colors for dark and light | `GRAPH_THEME_COLORS` | `presentation/theme/graphTheme.ts` |
| Know the theme | `useSyntaxTheme` | `application/useSyntaxTheme.ts` |
| Show a shortcut (Ctrl or Cmd) | `formatShortcut` | `presentation/theme/shortcuts.ts` |
| Show loading progress | `getLoadingLabel` | `presentation/theme/loadingLabel.ts` |
| Keep Tab inside a pop-up | `trapModalTabKey` | `presentation/theme/modalFocus.ts` |
| Close on a click outside | `useCloseOnOutsideClick` | `application/useCloseOnOutsideClick.ts` |
| Close on Escape | `useCloseOnEscape` | `application/useCloseOnEscape.ts` |
| Respect "reduce motion" | `useReducedMotion` | `application/useReducedMotion.ts` |
| Move the view to a card or line | `useFocusNode` | `application/useFocusNode.ts` |
| Show a notice above the map | `NoticeBox` | `presentation/components/graph-canvas/GraphCanvasInner.tsx` |

## Known copies

None known now. If you find one that you cannot merge, list it here.
