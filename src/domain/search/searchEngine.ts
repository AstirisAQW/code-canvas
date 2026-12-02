import type {
  CodeSearchResult,
  FileNodeData,
  FileSearchResult,
  IndexedSymbol,
  RecentJump,
  SearchResponse,
  SearchResult,
  SearchSection,
  SearchTab,
  SymbolSearchResult,
} from '../types';
import { fuzzyMatch, substringMatch } from './fuzzyMatch';
import { extractSymbols } from './symbolExtractor';

export interface IndexedFileEntry {
  file: FileNodeData;
  directory: string;
  lines: string[];
}

export interface SearchIndex {
  files: IndexedFileEntry[];
  fileByPath: Map<string, IndexedFileEntry>;
  symbols: IndexedSymbol[];
}

export interface SearchQueryOptions {
  query: string;
  tab: SearchTab;
  hiddenPaths: ReadonlySet<string>;
  recentJumps: readonly RecentJump[];
}

const ALL_LIMITS = {
  files: 8,
  symbols: 12,
  code: 20,
  codePerFile: 3,
} as const;

const TAB_LIMIT = 50;
const TAB_CODE_PER_FILE_LIMIT = 5;
const EMPTY_QUERY_FILES_LIMIT = 20;
const RECENT_LIMIT = 6;
export const MIN_CODE_QUERY_LENGTH = 2;

function getDirectory(filePath: string): string {
  const lastSlash = filePath.lastIndexOf('/');
  if (lastSlash <= 0) return '/';
  return filePath.slice(0, lastSlash);
}

/**
 * Precomputes the searchable index (normalized file metadata, split lines, and
 * extracted symbols) once per loaded workspace so keystroke queries stay fast.
 */
export function buildSearchIndex(files: FileNodeData[]): SearchIndex {
  const sortedFiles = [...files].sort((left, right) => left.path.localeCompare(right.path));
  const indexedFiles: IndexedFileEntry[] = [];
  const fileByPath = new Map<string, IndexedFileEntry>();
  const symbols: IndexedSymbol[] = [];

  for (const file of sortedFiles) {
    const entry: IndexedFileEntry = {
      file,
      directory: getDirectory(file.path),
      lines: file.content.split('\n'),
    };
    indexedFiles.push(entry);
    fileByPath.set(file.path, entry);
    symbols.push(...extractSymbols(file));
  }

  return { files: indexedFiles, fileByPath, symbols };
}

function toRecentResult(
  recent: RecentJump,
  index: SearchIndex,
  hiddenPaths: ReadonlySet<string>,
): SearchResult | null {
  const entry = index.fileByPath.get(recent.filePath);
  if (!entry) return null;

  const isHidden = hiddenPaths.has(recent.filePath);

  if (recent.kind === 'symbol' && recent.line !== undefined) {
    return {
      kind: 'symbol',
      id: `recent:${recent.key}`,
      filePath: recent.filePath,
      fileName: recent.fileName,
      line: recent.line,
      symbolName: recent.label,
      symbolKind: recent.symbolKind ?? 'function',
      exported: recent.exported ?? false,
      preview: recent.preview ?? entry.lines[recent.line]?.trim() ?? '',
      isHidden,
      isRecent: true,
      score: 0,
      matchIndices: [],
    };
  }

  if (recent.kind === 'code' && recent.line !== undefined) {
    return {
      kind: 'code',
      id: `recent:${recent.key}`,
      filePath: recent.filePath,
      fileName: recent.fileName,
      line: recent.line,
      lineText: entry.lines[recent.line]?.trim() ?? recent.label,
      isHidden,
      score: 0,
      matchIndices: [],
    };
  }

  return {
    kind: 'file',
    id: `recent:${recent.key}`,
    filePath: recent.filePath,
    fileName: recent.fileName,
    directory: entry.directory,
    isHidden,
    isRecent: true,
    score: 0,
    nameMatchIndices: [],
    pathMatchIndices: [],
  };
}

function buildEmptyQueryResponse(
  index: SearchIndex,
  options: SearchQueryOptions,
): SearchResponse {
  const { tab, hiddenPaths, recentJumps } = options;
  const sections: SearchSection[] = [];

  if (tab === 'all') {
    const recentItems = recentJumps
      .map((item) => toRecentResult(item, index, hiddenPaths))
      .filter((item): item is SearchResult => item !== null)
      .slice(0, RECENT_LIMIT);

    if (recentItems.length > 0) {
      sections.push({
        id: 'recent',
        label: 'Recent',
        items: recentItems,
        overflowCount: 0,
      });
    }

    const fileItems: FileSearchResult[] = index.files
      .slice(0, EMPTY_QUERY_FILES_LIMIT)
      .map((entry) => ({
        kind: 'file',
        id: `file:${entry.file.path}`,
        filePath: entry.file.path,
        fileName: entry.file.name,
        directory: entry.directory,
        isHidden: hiddenPaths.has(entry.file.path),
        score: 0,
        nameMatchIndices: [],
        pathMatchIndices: [],
      }));

    if (fileItems.length > 0) {
      sections.push({
        id: 'files',
        label: 'Files',
        items: fileItems,
        overflowCount: Math.max(0, index.files.length - fileItems.length),
        targetTab: 'files',
      });
    }
  } else if (tab === 'files') {
    const fileItems: FileSearchResult[] = index.files.slice(0, TAB_LIMIT).map((entry) => ({
      kind: 'file',
      id: `file:${entry.file.path}`,
      filePath: entry.file.path,
      fileName: entry.file.name,
      directory: entry.directory,
      isHidden: hiddenPaths.has(entry.file.path),
      score: 0,
      nameMatchIndices: [],
      pathMatchIndices: [],
    }));
    if (fileItems.length > 0) {
      sections.push({
        id: 'files',
        label: 'Files',
        items: fileItems,
        overflowCount: Math.max(0, index.files.length - fileItems.length),
      });
    }
  } else if (tab === 'symbols') {
    const symbolItems: SymbolSearchResult[] = index.symbols.slice(0, TAB_LIMIT).map((symbol) => ({
      kind: 'symbol',
      id: `symbol:${symbol.filePath}:${symbol.line}:${symbol.name}`,
      filePath: symbol.filePath,
      fileName: symbol.fileName,
      line: symbol.line,
      symbolName: symbol.name,
      symbolKind: symbol.kind,
      exported: symbol.exported,
      preview: symbol.preview,
      isHidden: hiddenPaths.has(symbol.filePath),
      score: 0,
      matchIndices: [],
    }));
    if (symbolItems.length > 0) {
      sections.push({
        id: 'symbols',
        label: 'Symbols',
        items: symbolItems,
        overflowCount: Math.max(0, index.symbols.length - symbolItems.length),
      });
    }
  }

  const validRecentCount = recentJumps.filter((item) => index.fileByPath.has(item.filePath)).length;

  return {
    sections,
    flatItems: sections.flatMap((section) => section.items),
    counts: {
      all: index.files.length + Math.min(validRecentCount, RECENT_LIMIT),
      files: index.files.length,
      symbols: index.symbols.length,
      code: 0,
    },
    codeSearchSkippedShortQuery: false,
  };
}

function searchFiles(
  index: SearchIndex,
  query: string,
  hiddenPaths: ReadonlySet<string>,
): FileSearchResult[] {
  const matches: FileSearchResult[] = [];

  for (const entry of index.files) {
    const nameMatch = fuzzyMatch(query, entry.file.name);
    const pathMatch = fuzzyMatch(query, entry.file.path);
    if (!nameMatch && !pathMatch) continue;

    // Prioritize matches in the filename itself over deeper directory matches.
    const nameScore = nameMatch ? nameMatch.score + 120 : -Infinity;
    const pathScore = pathMatch ? pathMatch.score : -Infinity;
    const score = Math.max(nameScore, pathScore);

    matches.push({
      kind: 'file',
      id: `file:${entry.file.path}`,
      filePath: entry.file.path,
      fileName: entry.file.name,
      directory: entry.directory,
      isHidden: hiddenPaths.has(entry.file.path),
      score,
      nameMatchIndices: nameMatch?.indices ?? [],
      pathMatchIndices: pathMatch?.indices ?? [],
    });
  }

  matches.sort((left, right) => right.score - left.score || left.filePath.localeCompare(right.filePath));
  return matches;
}

function searchSymbols(
  index: SearchIndex,
  query: string,
  hiddenPaths: ReadonlySet<string>,
): SymbolSearchResult[] {
  const matches: SymbolSearchResult[] = [];

  for (const symbol of index.symbols) {
    const nameMatch = fuzzyMatch(query, symbol.name);
    if (!nameMatch) continue;

    matches.push({
      kind: 'symbol',
      id: `symbol:${symbol.filePath}:${symbol.line}:${symbol.name}`,
      filePath: symbol.filePath,
      fileName: symbol.fileName,
      line: symbol.line,
      symbolName: symbol.name,
      symbolKind: symbol.kind,
      exported: symbol.exported,
      preview: symbol.preview,
      isHidden: hiddenPaths.has(symbol.filePath),
      score: nameMatch.score + (symbol.exported ? 15 : 0),
      matchIndices: nameMatch.indices,
    });
  }

  matches.sort(
    (left, right) =>
      right.score - left.score ||
      left.filePath.localeCompare(right.filePath) ||
      left.line - right.line,
  );
  return matches;
}

function searchCode(
  index: SearchIndex,
  query: string,
  hiddenPaths: ReadonlySet<string>,
  perFileLimit: number,
): { items: CodeSearchResult[]; totalMatches: number } {
  const collected: CodeSearchResult[] = [];
  let totalMatches = 0;

  for (const entry of index.files) {
    let fileHits = 0;

    for (let lineIndex = 0; lineIndex < entry.lines.length; lineIndex++) {
      const rawLine = entry.lines[lineIndex];
      const trimmedLine = rawLine.trim();
      if (!trimmedLine) continue;

      const match = substringMatch(query, trimmedLine);
      if (!match) continue;

      totalMatches += 1;
      if (fileHits >= perFileLimit) continue;

      fileHits += 1;
      collected.push({
        kind: 'code',
        id: `code:${entry.file.path}:${lineIndex}`,
        filePath: entry.file.path,
        fileName: entry.file.name,
        line: lineIndex,
        lineText: trimmedLine,
        isHidden: hiddenPaths.has(entry.file.path),
        score: match.score,
        matchIndices: match.indices,
      });
    }
  }

  collected.sort(
    (left, right) =>
      right.score - left.score ||
      left.filePath.localeCompare(right.filePath) ||
      left.line - right.line,
  );

  return { items: collected, totalMatches };
}

/**
 * Runs a unified workspace search across files, extracted symbols, and code
 * lines, enforcing section caps and per-file deduplication while reporting
 * accurate counts and overflow hints for switching to focused tabs.
 */
export function executeSearch(index: SearchIndex, options: SearchQueryOptions): SearchResponse {
  const trimmed = options.query.trim();
  if (!trimmed) {
    return buildEmptyQueryResponse(index, options);
  }

  const fileMatches = searchFiles(index, trimmed, options.hiddenPaths);
  const symbolMatches = searchSymbols(index, trimmed, options.hiddenPaths);

  const runCodeSearch = trimmed.length >= MIN_CODE_QUERY_LENGTH;
  const codePerFileLimit =
    options.tab === 'code' ? TAB_CODE_PER_FILE_LIMIT : ALL_LIMITS.codePerFile;
  const codeMatches = runCodeSearch
    ? searchCode(index, trimmed, options.hiddenPaths, codePerFileLimit)
    : { items: [], totalMatches: 0 };

  const sections: SearchSection[] = [];

  if (options.tab === 'all') {
    if (fileMatches.length > 0) {
      const shown = fileMatches.slice(0, ALL_LIMITS.files);
      sections.push({
        id: 'files',
        label: 'Files',
        items: shown,
        overflowCount: Math.max(0, fileMatches.length - shown.length),
        targetTab: 'files',
      });
    }

    if (symbolMatches.length > 0) {
      const shown = symbolMatches.slice(0, ALL_LIMITS.symbols);
      sections.push({
        id: 'symbols',
        label: 'Symbols',
        items: shown,
        overflowCount: Math.max(0, symbolMatches.length - shown.length),
        targetTab: 'symbols',
      });
    }

    if (codeMatches.items.length > 0) {
      const shown = codeMatches.items.slice(0, ALL_LIMITS.code);
      sections.push({
        id: 'code',
        label: 'Code',
        items: shown,
        overflowCount: Math.max(0, codeMatches.totalMatches - shown.length),
        targetTab: 'code',
      });
    }
  } else if (options.tab === 'files' && fileMatches.length > 0) {
    const shown = fileMatches.slice(0, TAB_LIMIT);
    sections.push({
      id: 'files',
      label: 'Files',
      items: shown,
      overflowCount: Math.max(0, fileMatches.length - shown.length),
    });
  } else if (options.tab === 'symbols' && symbolMatches.length > 0) {
    const shown = symbolMatches.slice(0, TAB_LIMIT);
    sections.push({
      id: 'symbols',
      label: 'Symbols',
      items: shown,
      overflowCount: Math.max(0, symbolMatches.length - shown.length),
    });
  } else if (options.tab === 'code' && codeMatches.items.length > 0) {
    const shown = codeMatches.items.slice(0, TAB_LIMIT);
    sections.push({
      id: 'code',
      label: 'Code',
      items: shown,
      overflowCount: Math.max(0, codeMatches.totalMatches - shown.length),
    });
  }

  return {
    sections,
    flatItems: sections.flatMap((section) => section.items),
    counts: {
      all: fileMatches.length + symbolMatches.length + codeMatches.totalMatches,
      files: fileMatches.length,
      symbols: symbolMatches.length,
      code: codeMatches.totalMatches,
    },
    codeSearchSkippedShortQuery: !runCodeSearch,
  };
}
