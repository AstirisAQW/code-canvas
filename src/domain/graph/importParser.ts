import type { DependencyEdge, FileNodeData, NodeConnections } from '../types';
import type { AliasResolver } from './pathAliases';

export function resolvePath(currentPath: string, importPath: string): string {
  const currentParts = currentPath.split('/');
  currentParts.pop();

  for (const part of importPath.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') currentParts.pop();
    else currentParts.push(part);
  }

  return currentParts.join('/');
}

const TS_ESM_JS_EXTENSION_PATTERN = /\.(?:js|jsx|mjs|cjs)$/i;
// Each search must stop at the next statement and read a run of spaces only once.
// Without these limits, a small hostile file can block the tab for minutes.
const IMPORT_FROM_PATTERN =
  /(?:^|[;\n])[ \t]*import\s+(?:type\s+)?([^\s;'"`](?:(?!\n[ \t]*import\s)[^;'"`])*?)(?<!\s)\s+from\s+['"]([^'"]+)['"]/g;
const SIDE_EFFECT_IMPORT_PATTERN = /(?:^|[;\n])[ \t]*import\s+['"]([^'"]+)['"]/g;
const DYNAMIC_IMPORT_PATTERN = /(?<![\w$.'"])import\s*\(\s*['"]([^'"]+)['"]\s*[,)]/g;
const BARREL_REEXPORT_PATTERN =
  /(?:^|[;\n])[ \t]*export\s+(?:type\s+)?(\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^{}]*\})\s+from\s+['"]([^'"]+)['"]/g;

const STAR_REEXPORT_PATTERN = /\bexport\s+(?:type\s+)?\*\s+from\s+['"]([^'"]+)['"]/g;
const DESTRUCTURED_EXPORT_PATTERN =
  /\bexport\s+(?:const|let|var)\s*([{[](?:(?!\bexport\s)[^;])*?[}\]])\s*(?::[^=;]{0,500})?=(?!=)/g;

const FILE_SUFFIXES = ['.ts', '.tsx', '.js', '.jsx'];
const RESOLVE_SUFFIXES = [
  '',
  ...FILE_SUFFIXES,
  '.json',
  ...FILE_SUFFIXES.map((suffix) => `/index${suffix}`),
  '.d.ts',
  '/index.d.ts',
];

function findBySuffix(
  pathIndex: Map<string, FileNodeData>,
  stem: string,
  suffixes: string[],
): FileNodeData | undefined {
  const match = suffixes.find((suffix) => pathIndex.has(stem + suffix));
  return match === undefined ? undefined : pathIndex.get(stem + match);
}

function findTargetFile(
  pathIndex: Map<string, FileNodeData>,
  resolvedPath: string,
): FileNodeData | undefined {
  const direct = findBySuffix(pathIndex, resolvedPath, RESOLVE_SUFFIXES);
  if (direct) return direct;

  if (TS_ESM_JS_EXTENSION_PATTERN.test(resolvedPath)) {
    const stem = resolvedPath.replace(TS_ESM_JS_EXTENSION_PATTERN, '');
    return findBySuffix(pathIndex, stem, [...FILE_SUFFIXES, '.d.ts']);
  }

  return undefined;
}

const MAX_REGEX_LITERAL_LENGTH = 2000;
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
  if (prev === '>' && source[cursor - 1] === '=') return true;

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
  const limit = Math.min(source.length, slashIndex + MAX_REGEX_LITERAL_LENGTH);
  let cursor = slashIndex + 1;
  let inCharClass = false;

  while (cursor < limit) {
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

function findInterpolationEnd(source: string, startIndex: number): number {
  let depth = 1;
  let index = startIndex;

  while (index < source.length) {
    const ch = source[index];
    if (ch === "'" || ch === '"') {
      index = consumeSingleLineQuote(source, index, ch).nextIndex;
      continue;
    }
    if (ch === '`') {
      index = blankTemplateLiteral(source, index).nextIndex;
      continue;
    }
    if (ch === '/' && canStartRegexLiteral(source, index)) {
      const regexEnd = findRegexLiteralEnd(source, index);
      if (regexEnd !== -1) index = regexEnd;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
    index += 1;
  }

  return index;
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
    if (cur === '$' && source[index] === '{') {
      const end = findInterpolationEnd(source, index + 1);
      chunk += source.slice(index - 1, end).replace(/[^\n]/g, ' ');
      index = end;
      continue;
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

/** Lists the names that a destructuring pattern such as `{ a, b: c = 1, ...rest }` creates. */
export function extractDestructuredNames(pattern: string): string[] {
  return pattern.replace(/=[^,}\]]*/g, '').match(/(?<![\w$])[A-Za-z_$][\w$]*(?![\w$]|\s*:)/g) ?? [];
}

function findDeclaredOffset(content: string, symbol: string): number {
  if (!content.includes(symbol)) return -1;
  const escaped = escapeRegex(symbol);
  const offsets = [
    `\\bexport\\s+(?:declare\\s+)?(?:(?:async\\s+)?function\\s*\\*\\s*|(?:(?:async\\s+)?function|(?:abstract\\s+)?class|const|let|var|(?:const\\s+)?enum|type|interface)\\s+)${escaped}(?![\\w$])`,
    `\\bexport\\s+(?:type\\s+)?\\{[^{}]*(?<![\\w$])${escaped}(?![\\w$])(?!\\s+as\\b)`,
    `\\bexport\\s+(?:type\\s+)?\\*\\s+as\\s+${escaped}(?![\\w$])`,
  ].map((pattern) => content.search(new RegExp(pattern)));
  for (const match of content.matchAll(DESTRUCTURED_EXPORT_PATTERN)) {
    if (extractDestructuredNames(match[1]).includes(symbol)) offsets.push(match.index);
  }
  const found = offsets.filter((offset) => offset !== -1);
  return found.length > 0 ? Math.min(...found) : -1;
}

/** Finds `b` in `export const a = 1, b = 2`. A default parameter looks the same, so try this last. */
function findLaterDeclaratorOffset(content: string, symbol: string): number {
  if (!content.includes(symbol)) return -1;
  return content.search(
    new RegExp(
      `\\bexport\\s+(?:const|let|var)\\s(?:(?!\\n[\\w$}]|\\bexport\\s)[^;])*?,\\s*${escapeRegex(symbol)}\\s*(?::[^;=]{0,500})?=(?![=>])`,
    ),
  );
}

type ImportResolver = (fromPath: string, specifier: string) => FileNodeData | undefined;

function createExportFinder(
  resolveImport: ImportResolver,
  contentByPath: Map<string, string>,
) {
  const cache = new Map<string, number>();

  // Returns the offset of the statement that exports the name, or -1.
  function findOffset(path: string, symbol: string): number {
    const key = `${path}\n${symbol}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    // Files can re-export each other in a circle. This stops the second visit.
    cache.set(key, -1);

    const content = contentByPath.get(path) ?? '';
    let offset = findDeclaredOffset(content, symbol);
    if (offset === -1 && symbol !== 'default') {
      for (const match of content.matchAll(STAR_REEXPORT_PATTERN)) {
        const target = resolveImport(path, match[1]);
        if (target && findOffset(target.path, symbol) !== -1) {
          offset = match.index;
          break;
        }
      }
    }
    if (offset === -1) offset = findLaterDeclaratorOffset(content, symbol);
    cache.set(key, offset);
    return offset;
  }

  return function findExportLineIndex(
    path: string,
    hasDefault: boolean,
    namedSymbols: string[],
  ): number {
    const content = contentByPath.get(path) ?? '';
    const offsets = namedSymbols.map((symbol) => findOffset(path, symbol));
    if (hasDefault) {
      offsets.push(content.search(/\bexport\s+default\b/), findOffset(path, 'default'));
    }
    const found = offsets.filter((offset) => offset !== -1);
    if (found.length === 0) return 0;
    return content.slice(0, Math.min(...found)).split('\n').length - 1;
  };
}

interface ParsedImportReference {
  lineIndex: number;
  specifier: string;
  hasDefault: boolean;
  namedSymbols: string[];
}

const DESTRUCTURED_AWAIT_PATTERN = /\{([^{}]*)\}\s*=\s*await\s+$/;
const THEN_MEMBER_PATTERN =
  /^\s*\.then\(\s*\(?\s*([A-Za-z_$][\w$]*)\s*\)?\s*=>\s*(?:\(\s*\{\s*default\s*:\s*)?\1\.([A-Za-z_$][\w$]*)/;
const DYNAMIC_IMPORT_CONTEXT_LENGTH = 500;

/** Finds the names that the code around `import('./x')` uses, written as an import clause. */
function getDynamicImportClause(stripped: string, start: number, end: number): string {
  const before = stripped.slice(Math.max(0, start - DYNAMIC_IMPORT_CONTEXT_LENGTH), start);
  const destructured = before.match(DESTRUCTURED_AWAIT_PATTERN)?.[1];
  if (destructured) {
    return `{${destructured.replace(/=[^,]*/g, '').replace(/\s*:\s*/g, ' as ')}}`;
  }
  const after = stripped.slice(end, end + DYNAMIC_IMPORT_CONTEXT_LENGTH);
  const member = after.match(THEN_MEMBER_PATTERN)?.[2];
  // `lazy(() => import('./Page'))` uses the default export.
  return member ? `{${member}}` : 'default';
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

  for (const match of stripped.matchAll(DYNAMIC_IMPORT_PATTERN)) {
    const end = match.index + match[0].length;
    pushRef(match.index, match[1], getDynamicImportClause(stripped, match.index, end));
  }

  for (const match of stripped.matchAll(BARREL_REEXPORT_PATTERN)) {
    const fullIndex = match.index ?? 0;
    const keywordOffset = stripped.indexOf('export', fullIndex);
    pushRef(keywordOffset, match[2], match[1]);
  }

  references.sort((left, right) => left.lineIndex - right.lineIndex);
  return references;
}

export function parseDependencies(
  files: FileNodeData[],
  resolveAlias: AliasResolver = () => [],
): {
  edges: DependencyEdge[];
  nodeConnections: Record<string, NodeConnections>;
} {
  const edges: DependencyEdge[] = [];
  const nodeConnections: Record<string, NodeConnections> = {};
  const pathIndex = new Map(files.map((file) => [file.path, file]));
  const strippedContentByPath = new Map<string, string>();

  for (const file of files) {
    nodeConnections[file.path] = { imports: [], exports: [] };
    strippedContentByPath.set(file.path, stripCommentsPreservingLines(file.content));
  }

  const resolveImport: ImportResolver = (fromPath, specifier) => {
    const candidates = specifier.startsWith('.')
      ? [resolvePath(fromPath, specifier)]
      : resolveAlias(fromPath, specifier);
    for (const candidate of candidates) {
      const target = findTargetFile(pathIndex, candidate);
      if (target) return target;
    }
    return undefined;
  };
  const findExportLineIndex = createExportFinder(resolveImport, strippedContentByPath);

  for (const file of files) {
    // Imports in a document are only examples.
    if (file.language === 'markdown') continue;
    const references = extractImportReferences(strippedContentByPath.get(file.path) ?? '');

    for (const ref of references) {
      const targetFile = resolveImport(file.path, ref.specifier);
      if (!targetFile || targetFile.path === file.path) continue;

      const targetLineIndex = findExportLineIndex(
        targetFile.path,
        ref.hasDefault,
        ref.namedSymbols,
      );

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
