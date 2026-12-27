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
import { getDirectory } from '../workspace/workspaceTree';
import { fuzzyMatch, substringMatch } from './fuzzyMatch';
import { extractSymbols } from './symbolExtractor';

export interface IndexedFileEntry {
  file: FileNodeData;
  directory: string;
  trimmedLines: string[];
  lowerTrimmedLines: string[];
}

export interface SearchIndex {
  files: IndexedFileEntry[];
  fileByPath: Map<string, IndexedFileEntry>;
  symbols: IndexedSymbol[];
}

export interface SearchQueryOptions {
  query: string;
  tab: SearchTab;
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
// Shorter queries are often initials, such as "mc" for MainContent.
const MIN_EXACT_FIRST_QUERY_LENGTH = 4;

export function buildSearchIndex(files: FileNodeData[]): SearchIndex {
  const sortedFiles = [...files].sort((left, right) => left.path.localeCompare(right.path));
  const indexedFiles: IndexedFileEntry[] = [];
  const fileByPath = new Map<string, IndexedFileEntry>();
  const symbols: IndexedSymbol[] = [];

  for (const file of sortedFiles) {
    const trimmedLines = file.content.split('\n').map((line) => line.trim());
    const entry: IndexedFileEntry = {
      file,
      directory: getDirectory(file.path),
      trimmedLines,
      lowerTrimmedLines: trimmedLines.map((line) => line.toLowerCase()),
    };
    indexedFiles.push(entry);
    fileByPath.set(file.path, entry);
    symbols.push(...extractSymbols(file));
  }

  return { files: indexedFiles, fileByPath, symbols };
}

function toRecentResult(recent: RecentJump, index: SearchIndex): SearchResult | null {
  const entry = index.fileByPath.get(recent.filePath);
  if (!entry) return null;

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
      preview: recent.preview ?? entry.trimmedLines[recent.line] ?? '',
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
      lineText: entry.trimmedLines[recent.line] ?? recent.label,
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
    score: 0,
    nameMatchIndices: [],
  };
}

function toFileResult(
  { file, directory }: IndexedFileEntry,
  score = 0,
  nameMatchIndices: number[] = [],
): FileSearchResult {
  return {
    kind: 'file',
    id: `file:${file.path}`,
    filePath: file.path,
    fileName: file.name,
    directory,
    score,
    nameMatchIndices,
  };
}

function toSymbolResult(
  symbol: IndexedSymbol,
  score = 0,
  matchIndices: number[] = [],
): SymbolSearchResult {
  return {
    kind: 'symbol',
    id: `symbol:${symbol.filePath}:${symbol.line}:${symbol.name}`,
    filePath: symbol.filePath,
    fileName: symbol.fileName,
    line: symbol.line,
    symbolName: symbol.name,
    symbolKind: symbol.kind,
    exported: symbol.exported,
    preview: symbol.preview,
    score,
    matchIndices,
  };
}

const SECTION_LABELS = { files: 'Files', symbols: 'Symbols', code: 'Code' } as const;

function buildSection(
  id: keyof typeof SECTION_LABELS,
  items: SearchResult[],
  total: number,
  isAllTab: boolean,
): SearchSection[] {
  if (items.length === 0) return [];
  return [
    {
      id,
      label: SECTION_LABELS[id],
      items,
      overflowCount: total - items.length,
      targetTab: isAllTab ? id : undefined,
    },
  ];
}

function buildEmptyQueryResponse(
  index: SearchIndex,
  { tab, recentJumps }: SearchQueryOptions,
): SearchResponse {
  const isAllTab = tab === 'all';
  const sections: SearchSection[] = [];
  const recentItems = recentJumps
    .map((item) => toRecentResult(item, index))
    .filter((item): item is SearchResult => item !== null)
    .slice(0, RECENT_LIMIT);

  if (isAllTab && recentItems.length > 0) {
    sections.push({ id: 'recent', label: 'Recent', items: recentItems, overflowCount: 0 });
  }
  if (isAllTab || tab === 'files') {
    const items = index.files
      .slice(0, isAllTab ? EMPTY_QUERY_FILES_LIMIT : TAB_LIMIT)
      .map((entry) => toFileResult(entry));
    sections.push(...buildSection('files', items, index.files.length, isAllTab));
  }
  if (tab === 'symbols') {
    const items = index.symbols.slice(0, TAB_LIMIT).map((symbol) => toSymbolResult(symbol));
    sections.push(...buildSection('symbols', items, index.symbols.length, isAllTab));
  }

  return {
    sections,
    flatItems: sections.flatMap((section) => section.items),
    counts: {
      all: index.files.length + recentItems.length,
      files: index.files.length,
      symbols: index.symbols.length,
      code: 0,
    },
    codeSearchSkippedShortQuery: false,
  };
}

function searchFiles(index: SearchIndex, query: string): FileSearchResult[] {
  const matches: FileSearchResult[] = [];

  for (const entry of index.files) {
    const nameMatch = fuzzyMatch(query, entry.file.name);
    const pathMatch = fuzzyMatch(query, entry.file.path);
    if (!nameMatch && !pathMatch) continue;

    const FILENAME_MATCH_PRIORITY_BONUS = 120;
    const nameScore = nameMatch ? nameMatch.score + FILENAME_MATCH_PRIORITY_BONUS : -Infinity;
    const pathScore = pathMatch ? pathMatch.score : -Infinity;
    const score = Math.max(nameScore, pathScore);

    matches.push(toFileResult(entry, score, nameMatch?.indices));
  }

  matches.sort((left, right) => right.score - left.score || left.filePath.localeCompare(right.filePath));
  return matches;
}

function searchSymbols(index: SearchIndex, query: string): SymbolSearchResult[] {
  const matches: SymbolSearchResult[] = [];

  for (const symbol of index.symbols) {
    const nameMatch = fuzzyMatch(query, symbol.name);
    if (!nameMatch) continue;

    matches.push(
      toSymbolResult(symbol, nameMatch.score + (symbol.exported ? 15 : 0), nameMatch.indices),
    );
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
  perFileLimit: number,
): { items: CodeSearchResult[]; totalMatches: number } {
  const collected: CodeSearchResult[] = [];
  const lowerQuery = query.toLowerCase();
  let totalMatches = 0;

  for (const entry of index.files) {
    let fileHits = 0;

    for (let lineIndex = 0; lineIndex < entry.trimmedLines.length; lineIndex++) {
      const trimmedLine = entry.trimmedLines[lineIndex];
      if (!trimmedLine) continue;

      const match = substringMatch(
        query,
        trimmedLine,
        lowerQuery,
        entry.lowerTrimmedLines[lineIndex],
      );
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

/** Tells if the best result of a section holds the query as one piece, not as loose letters. */
function startsWithExactMatch({ items: [best] }: SearchSection, lowerQuery: string): boolean {
  if (best.kind === 'code') return true;
  const text = best.kind === 'file' ? best.filePath : best.symbolName;
  return text.toLowerCase().includes(lowerQuery);
}

export function executeSearch(index: SearchIndex, options: SearchQueryOptions): SearchResponse {
  const trimmed = options.query.trim();
  if (!trimmed) {
    return buildEmptyQueryResponse(index, options);
  }

  const fileMatches = searchFiles(index, trimmed);
  const symbolMatches = searchSymbols(index, trimmed);

  const runCodeSearch = trimmed.length >= MIN_CODE_QUERY_LENGTH;
  const codePerFileLimit =
    options.tab === 'code' ? TAB_CODE_PER_FILE_LIMIT : ALL_LIMITS.codePerFile;
  const codeMatches = runCodeSearch
    ? searchCode(index, trimmed, codePerFileLimit)
    : { items: [], totalMatches: 0 };

  const isAllTab = options.tab === 'all';
  const sections: SearchSection[] = [];

  if (isAllTab || options.tab === 'files') {
    const items = fileMatches.slice(0, isAllTab ? ALL_LIMITS.files : TAB_LIMIT);
    sections.push(...buildSection('files', items, fileMatches.length, isAllTab));
  }
  if (isAllTab || options.tab === 'symbols') {
    const items = symbolMatches.slice(0, isAllTab ? ALL_LIMITS.symbols : TAB_LIMIT);
    sections.push(...buildSection('symbols', items, symbolMatches.length, isAllTab));
  }
  if (isAllTab || options.tab === 'code') {
    const items = codeMatches.items.slice(0, isAllTab ? ALL_LIMITS.code : TAB_LIMIT);
    sections.push(...buildSection('code', items, codeMatches.totalMatches, isAllTab));
  }
  if (trimmed.length >= MIN_EXACT_FIRST_QUERY_LENGTH) {
    const lowerQuery = trimmed.toLowerCase();
    sections.sort(
      (left, right) =>
        Number(startsWithExactMatch(right, lowerQuery)) -
        Number(startsWithExactMatch(left, lowerQuery)),
    );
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
