import type { DependencyEdge, FileNodeData, NodeConnections } from '../types';

function resolvePath(currentPath: string, importPath: string): string {
  const currentParts = currentPath.split('/');
  currentParts.pop();

  for (const part of importPath.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') currentParts.pop();
    else currentParts.push(part);
  }

  return currentParts.join('/');
}

function buildFilePathIndex(files: FileNodeData[]): Map<string, FileNodeData> {
  const index = new Map<string, FileNodeData>();

  for (const file of files) {
    index.set(file.path, file);
  }

  return index;
}

const TS_ESM_JS_EXTENSION_PATTERN = /\.(?:js|jsx|mjs|cjs)$/i;
const IMPORT_FROM_PATTERN =
  /(?:^|[;\n])[ \t]*import\s+(?:type\s+)?([^;'"`]+?)\s+from\s+['"]([^'"]+)['"]/g;
const SIDE_EFFECT_IMPORT_PATTERN = /(?:^|[;\n])[ \t]*import\s+['"]([^'"]+)['"]/g;
const BARREL_REEXPORT_PATTERN =
  /(?:^|[;\n])[ \t]*export\s+(?:type\s+)?(\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/g;

function findTargetFile(
  pathIndex: Map<string, FileNodeData>,
  resolvedPath: string,
): FileNodeData | undefined {
  const direct =
    pathIndex.get(resolvedPath) ??
    pathIndex.get(`${resolvedPath}.ts`) ??
    pathIndex.get(`${resolvedPath}.tsx`) ??
    pathIndex.get(`${resolvedPath}.js`) ??
    pathIndex.get(`${resolvedPath}.jsx`) ??
    pathIndex.get(`${resolvedPath}.json`) ??
    pathIndex.get(`${resolvedPath}/index.ts`) ??
    pathIndex.get(`${resolvedPath}/index.tsx`) ??
    pathIndex.get(`${resolvedPath}/index.js`) ??
    pathIndex.get(`${resolvedPath}/index.jsx`);
  if (direct) return direct;

  if (TS_ESM_JS_EXTENSION_PATTERN.test(resolvedPath)) {
    const stem = resolvedPath.replace(TS_ESM_JS_EXTENSION_PATTERN, '');
    return (
      pathIndex.get(`${stem}.ts`) ??
      pathIndex.get(`${stem}.tsx`) ??
      pathIndex.get(`${stem}.js`) ??
      pathIndex.get(`${stem}.jsx`)
    );
  }

  return undefined;
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'case',
  'throw',
  'in',
  'of',
  'typeof',
  'void',
  'delete',
  'yield',
  'await',
  'new',
  'else',
  'do',
]);

function canStartRegexLiteral(source: string, slashIndex: number): boolean {
  let cursor = slashIndex - 1;
  while (cursor >= 0 && (source[cursor] === ' ' || source[cursor] === '\t' || source[cursor] === '\r')) {
    cursor -= 1;
  }
  if (cursor < 0 || source[cursor] === '\n') return true;

  const prev = source[cursor];
  if ('([,{;=!:?&|+-*%^~'.includes(prev)) return true;

  if (/[A-Za-z0-9_$]/.test(prev)) {
    let start = cursor;
    while (start > 0 && /[A-Za-z0-9_$]/.test(source[start - 1])) {
      start -= 1;
    }
    return REGEX_PRECEDING_KEYWORDS.has(source.slice(start, cursor + 1));
  }

  return false;
}

function findRegexLiteralEnd(source: string, slashIndex: number): number {
  let cursor = slashIndex + 1;
  let inCharClass = false;

  while (cursor < source.length) {
    const ch = source[cursor];
    if (ch === '\n') return -1;
    if (ch === '\\') {
      cursor += 2;
      continue;
    }
    if (ch === '[') {
      inCharClass = true;
      cursor += 1;
      continue;
    }
    if (ch === ']' && inCharClass) {
      inCharClass = false;
      cursor += 1;
      continue;
    }
    if (ch === '/' && !inCharClass) {
      return cursor;
    }
    cursor += 1;
  }

  return -1;
}

function consumeSingleLineQuote(
  source: string,
  startIndex: number,
  quote: string,
): { chunk: string; nextIndex: number } {
  let chunk = quote;
  let index = startIndex + 1;

  while (index < source.length) {
    const cur = source[index];
    if (cur === '\n') break;
    chunk += cur;
    index += 1;
    if (cur === '\\' && index < source.length) {
      chunk += source[index];
      index += 1;
      continue;
    }
    if (cur === quote) break;
  }

  return { chunk, nextIndex: index };
}

function blankTemplateLiteral(
  source: string,
  startIndex: number,
): { chunk: string; nextIndex: number } {
  let chunk = '`';
  let index = startIndex + 1;

  while (index < source.length) {
    const cur = source[index];
    index += 1;
    if (cur === '\\' && index < source.length) {
      const escaped = source[index];
      chunk += escaped === '\n' ? '\n' : '  ';
      index += 1;
      continue;
    }
    if (cur === '`') {
      chunk += '`';
      break;
    }
    chunk += cur === '\n' ? '\n' : ' ';
  }

  return { chunk, nextIndex: index };
}

export function stripCommentsPreservingLines(source: string): string {
  let result = '';
  let index = 0;

  while (index < source.length) {
    const ch = source[index];
    const next = source[index + 1];

    if (ch === "'" || ch === '"') {
      const quoted = consumeSingleLineQuote(source, index, ch);
      result += quoted.chunk;
      index = quoted.nextIndex;
      continue;
    }

    if (ch === '`') {
      const template = blankTemplateLiteral(source, index);
      result += template.chunk;
      index = template.nextIndex;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') {
        result += ' ';
        index += 1;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      result += '  ';
      index += 2;
      while (index < source.length) {
        if (source[index] === '*' && source[index + 1] === '/') {
          result += '  ';
          index += 2;
          break;
        }
        result += source[index] === '\n' ? '\n' : ' ';
        index += 1;
      }
      continue;
    }

    if (ch === '/' && canStartRegexLiteral(source, index)) {
      const regexEnd = findRegexLiteralEnd(source, index);
      if (regexEnd !== -1) {
        result += source.slice(index, regexEnd + 1);
        index = regexEnd + 1;
        continue;
      }
    }

    result += ch;
    index += 1;
  }

  return result;
}

function buildLineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') {
      starts.push(i + 1);
    }
  }
  return starts;
}

function getLineIndexAtOffset(lineStarts: number[], offset: number): number {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lineStarts[mid] <= offset) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return Math.max(0, high);
}

function extractClauseBindings(clause: string): {
  hasDefault: boolean;
  namedSymbols: string[];
} {
  let hasDefault = false;
  const namedSymbols: string[] = [];
  const namedMatch = clause.match(/\{([\s\S]*?)\}/);
  if (namedMatch?.[1]) {
    for (const part of namedMatch[1].split(',')) {
      const cleaned = part
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)[0]
        ?.trim();
      if (!cleaned) continue;
      if (cleaned === 'default') {
        hasDefault = true;
      } else {
        namedSymbols.push(cleaned);
      }
    }
  }

  const withoutBraces = clause.replace(/\{[\s\S]*?\}/, '').replace(/,/g, ' ').trim();
  if (withoutBraces && !withoutBraces.startsWith('*')) {
    const defaultIdent = withoutBraces.replace(/^type\s+/, '').trim().split(/\s+/)[0];
    if (defaultIdent && /^[A-Za-z_$][\w$]*$/.test(defaultIdent)) {
      hasDefault = true;
    }
  }

  return { hasDefault, namedSymbols };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileSymbolExportMatchers(symbols: string[]): RegExp[] {
  const matchers: RegExp[] = [];
  for (const symbol of symbols) {
    const escaped = escapeRegex(symbol);
    matchers.push(
      new RegExp(
        `\\bexport\\s+(?:(?:async\\s+)?function\\s*\\*?|(?:abstract\\s+)?class|const|let|var|(?:const\\s+)?enum|type|interface)\\s+${escaped}(?![\\w$])`,
      ),
      new RegExp(`\\bexport\\s+(?:type\\s+)?\\{[^}]*(?<![\\w$])${escaped}(?![\\w$])`),
    );
  }
  return matchers;
}

const DEFAULT_EXPORT_PATTERN = /\bexport\s+default\b/;

function findExportLineIndex(
  targetLines: string[],
  hasDefault: boolean,
  namedSymbols: string[],
): number {
  if (!hasDefault && namedSymbols.length === 0) return 0;

  const symbolMatchers = compileSymbolExportMatchers(namedSymbols);
  for (let lineIndex = 0; lineIndex < targetLines.length; lineIndex++) {
    const line = targetLines[lineIndex];
    if (!line.includes('export')) continue;

    if (hasDefault && DEFAULT_EXPORT_PATTERN.test(line)) {
      return lineIndex;
    }
    if (symbolMatchers.some((pattern) => pattern.test(line))) {
      return lineIndex;
    }
  }

  return 0;
}

interface ParsedImportReference {
  lineIndex: number;
  specifier: string;
  hasDefault: boolean;
  namedSymbols: string[];
}

function extractImportReferences(stripped: string): ParsedImportReference[] {
  const lineStarts = buildLineStarts(stripped);
  const references: ParsedImportReference[] = [];
  const seen = new Set<string>();

  const pushRef = (offset: number, specifier: string, clause: string) => {
    const lineIndex = getLineIndexAtOffset(lineStarts, offset);
    const key = `${lineIndex}:${specifier}`;
    if (seen.has(key)) return;
    seen.add(key);
    const { hasDefault, namedSymbols } = clause
      ? extractClauseBindings(clause)
      : { hasDefault: false, namedSymbols: [] };
    references.push({
      lineIndex,
      specifier,
      hasDefault,
      namedSymbols,
    });
  };

  for (const match of stripped.matchAll(IMPORT_FROM_PATTERN)) {
    const fullIndex = match.index ?? 0;
    const keywordOffset = stripped.indexOf('import', fullIndex);
    pushRef(keywordOffset, match[2], match[1]);
  }

  for (const match of stripped.matchAll(SIDE_EFFECT_IMPORT_PATTERN)) {
    const fullIndex = match.index ?? 0;
    const keywordOffset = stripped.indexOf('import', fullIndex);
    pushRef(keywordOffset, match[1], '');
  }

  for (const match of stripped.matchAll(BARREL_REEXPORT_PATTERN)) {
    const fullIndex = match.index ?? 0;
    const keywordOffset = stripped.indexOf('export', fullIndex);
    pushRef(keywordOffset, match[2], match[1]);
  }

  references.sort((left, right) => left.lineIndex - right.lineIndex);
  return references;
}

export function parseDependencies(files: FileNodeData[]): {
  edges: DependencyEdge[];
  nodeConnections: Record<string, NodeConnections>;
} {
  const edges: DependencyEdge[] = [];
  const nodeConnections: Record<string, NodeConnections> = {};
  const pathIndex = buildFilePathIndex(files);
  const strippedContentByPath = new Map<string, string>();
  const strippedLinesByPath = new Map<string, string[]>();

  for (const file of files) {
    nodeConnections[file.path] = { imports: [], exports: [] };
    const stripped = stripCommentsPreservingLines(file.content);
    strippedContentByPath.set(file.path, stripped);
    strippedLinesByPath.set(file.path, stripped.split('\n'));
  }

  for (const file of files) {
    const references = extractImportReferences(strippedContentByPath.get(file.path) ?? '');

    for (const ref of references) {
      if (!ref.specifier.startsWith('.')) continue;

      const targetFile = findTargetFile(pathIndex, resolvePath(file.path, ref.specifier));
      if (!targetFile || targetFile.path === file.path) continue;

      const targetLines = strippedLinesByPath.get(targetFile.path) ?? [];
      const targetLineIndex = findExportLineIndex(targetLines, ref.hasDefault, ref.namedSymbols);

      if (!nodeConnections[file.path].imports.includes(ref.lineIndex)) {
        nodeConnections[file.path].imports.push(ref.lineIndex);
      }
      if (!nodeConnections[targetFile.path].exports.includes(targetLineIndex)) {
        nodeConnections[targetFile.path].exports.push(targetLineIndex);
      }

      edges.push({
        id: `e-${file.path}-${ref.lineIndex}-${targetFile.path}-${targetLineIndex}`,
        source: file.path,
        target: targetFile.path,
        sourceLine: ref.lineIndex,
        targetLine: targetLineIndex,
      });
    }
  }

  return { edges, nodeConnections };
}
