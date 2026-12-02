export interface FileNodeData {
  name: string;
  path: string;
  content: string;
  language: string;
}

export interface DependencyEdge {
  id: string;
  source: string;
  target: string;
  sourceLine: number;
  targetLine: number;
}

export interface NodeConnections {
  imports: number[];
  exports: number[];
}

export interface WorkspaceTreeNode {
  name: string;
  path: string;
  children: WorkspaceTreeNode[];
  isFile: boolean;
}

export type ThemeMode = 'dark' | 'light';

export type WorkspaceSource = 'local' | 'github' | 'sample';

export interface LoadingProgress {
  phase: 'reading' | 'parsing' | 'layout';
  current: number;
  total: number;
}

export interface WorkspaceLoadSummary {
  skippedLarge: number;
  skippedUnsupported: number;
  readErrors: number;
}

export interface WorkspaceError {
  title: string;
  message: string;
  recoveryHint?: string;
}

export type SymbolKind =
  | 'function'
  | 'component'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'const'
  | 'heading'
  | 'selector';

export interface IndexedSymbol {
  name: string;
  kind: SymbolKind;
  filePath: string;
  fileName: string;
  /** Zero-based line index inside the file. */
  line: number;
  exported: boolean;
  preview: string;
}

export type SearchTab = 'all' | 'files' | 'symbols' | 'code';

export interface FileSearchResult {
  kind: 'file';
  id: string;
  filePath: string;
  fileName: string;
  directory: string;
  isHidden: boolean;
  isRecent?: boolean;
  score: number;
  nameMatchIndices: number[];
  pathMatchIndices: number[];
}

export interface SymbolSearchResult {
  kind: 'symbol';
  id: string;
  filePath: string;
  fileName: string;
  /** Zero-based line index. */
  line: number;
  symbolName: string;
  symbolKind: SymbolKind;
  exported: boolean;
  preview: string;
  isHidden: boolean;
  isRecent?: boolean;
  score: number;
  matchIndices: number[];
}

export interface CodeSearchResult {
  kind: 'code';
  id: string;
  filePath: string;
  fileName: string;
  /** Zero-based line index. */
  line: number;
  lineText: string;
  isHidden: boolean;
  score: number;
  matchIndices: number[];
}

export type SearchResult = FileSearchResult | SymbolSearchResult | CodeSearchResult;

export interface SearchSection {
  id: 'recent' | 'files' | 'symbols' | 'code';
  label: string;
  items: SearchResult[];
  overflowCount: number;
  targetTab?: Exclude<SearchTab, 'all'>;
}

export interface SearchResponse {
  sections: SearchSection[];
  flatItems: SearchResult[];
  counts: {
    all: number;
    files: number;
    symbols: number;
    code: number;
  };
  codeSearchSkippedShortQuery: boolean;
}

export interface RecentJump {
  key: string;
  kind: 'file' | 'symbol' | 'code';
  filePath: string;
  fileName: string;
  line?: number;
  label: string;
  symbolKind?: SymbolKind;
  preview?: string;
  exported?: boolean;
}

export interface FocusRequest {
  path: string;
  /** Zero-based line index to scroll/zoom directly to, if jumping to a symbol or code match. */
  line?: number;
  nonce: number;
}
