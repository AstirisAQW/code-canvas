import type { DependencyEdge, FileNodeData, NodeConnections } from '../types';

function resolvePath(currentPath: string, importPath: string): string {
  const currentParts = currentPath.split('/');
  currentParts.pop();

  for (const part of importPath.split('/')) {
    if (part === '.') continue;
    if (part === '..') currentParts.pop();
    else currentParts.push(part);
  }

  return currentParts.join('/');
}

function buildFilePathIndex(files: FileNodeData[]): Map<string, FileNodeData> {
  const index = new Map<string, FileNodeData>();

  for (const file of files) {
    index.set(file.path, file);

    const pathWithoutExtension = file.path.replace(/\.[^/.]+$/, '');
    if (!index.has(pathWithoutExtension)) {
      index.set(pathWithoutExtension, file);
    }
  }

  return index;
}

function findTargetFile(
  pathIndex: Map<string, FileNodeData>,
  resolvedPath: string,
): FileNodeData | undefined {
  return (
    pathIndex.get(resolvedPath) ??
    pathIndex.get(`${resolvedPath}.ts`) ??
    pathIndex.get(`${resolvedPath}.tsx`) ??
    pathIndex.get(`${resolvedPath}.js`) ??
    pathIndex.get(`${resolvedPath}.jsx`) ??
    pathIndex.get(`${resolvedPath}/index.ts`) ??
    pathIndex.get(`${resolvedPath}/index.tsx`) ??
    pathIndex.get(`${resolvedPath}/index.js`) ??
    pathIndex.get(`${resolvedPath}/index.jsx`)
  );
}

/**
 * Replaces JS/TS line and block comments with spaces while preserving newlines
 * so character offsets map back to exact zero-based line numbers.
 */
function stripCommentsPreservingLines(source: string): string {
  let result = '';
  let index = 0;

  while (index < source.length) {
    const ch = source[index];
    const next = source[index + 1];

    // Preserve string literals so `//` or `/*` inside strings stay intact.
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      result += ch;
      index += 1;
      while (index < source.length) {
        const cur = source[index];
        result += cur;
        index += 1;
        if (cur === '\\' && index < source.length) {
          result += source[index];
          index += 1;
          continue;
        }
        if (cur === quote) break;
      }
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

function findExportLineIndex(
  targetFile: FileNodeData,
  hasDefault: boolean,
  namedSymbols: string[],
): number {
  if (!hasDefault && namedSymbols.length === 0) return 0;

  const targetLines = targetFile.content.split('\n');
  for (let lineIndex = 0; lineIndex < targetLines.length; lineIndex++) {
    const line = targetLines[lineIndex];
    const isDefault = hasDefault && line.includes('export default');
    const hasNamedExport = namedSymbols.some(
      (symbol) =>
        line.includes(`export const ${symbol}`) ||
        line.includes(`export let ${symbol}`) ||
        line.includes(`export var ${symbol}`) ||
        line.includes(`export function ${symbol}`) ||
        line.includes(`export async function ${symbol}`) ||
        line.includes(`export class ${symbol}`) ||
        line.includes(`export abstract class ${symbol}`) ||
        line.includes(`export enum ${symbol}`) ||
        line.includes(`export { ${symbol}`) ||
        line.includes(`export type ${symbol}`) ||
        line.includes(`export interface ${symbol}`),
    );

    if (isDefault || hasNamedExport) {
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

function extractImportReferences(content: string): ParsedImportReference[] {
  const stripped = stripCommentsPreservingLines(content);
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

  // Multi-line or single-line `import ... from '...'` statements.
  const importFromRegex =
    /(?:^|[;\n])[ \t]*import\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  for (const match of stripped.matchAll(importFromRegex)) {
    const fullIndex = match.index ?? 0;
    const keywordOffset = stripped.indexOf('import', fullIndex);
    pushRef(keywordOffset, match[2], match[1]);
  }

  // Side-effect imports like `import './index.css';`.
  const sideEffectRegex = /(?:^|[;\n])[ \t]*import\s+['"]([^'"]+)['"]/g;
  for (const match of stripped.matchAll(sideEffectRegex)) {
    const fullIndex = match.index ?? 0;
    const keywordOffset = stripped.indexOf('import', fullIndex);
    pushRef(keywordOffset, match[1], '');
  }

  // Barrel re-exports like `export { Foo } from './Foo'` and `export * from './bar'`.
  const reExportRegex =
    /(?:^|[;\n])[ \t]*export\s+(?:type\s+)?(\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[\s\S]*?\})\s+from\s+['"]([^'"]+)['"]/g;
  for (const match of stripped.matchAll(reExportRegex)) {
    const fullIndex = match.index ?? 0;
    const keywordOffset = stripped.indexOf('export', fullIndex);
    pushRef(keywordOffset, match[2], match[1]);
  }

  references.sort((left, right) => left.lineIndex - right.lineIndex);
  return references;
}

/**
 * Scans every file's source for relative ES imports (single-line, multi-line,
 * side-effect) and barrel re-exports, resolves each against the workspace's
 * files, and produces framework-agnostic dependency edges plus per-file line
 * handle maps.
 */
export function parseDependencies(files: FileNodeData[]): {
  edges: DependencyEdge[];
  nodeConnections: Record<string, NodeConnections>;
} {
  const edges: DependencyEdge[] = [];
  const nodeConnections: Record<string, NodeConnections> = {};
  const pathIndex = buildFilePathIndex(files);

  for (const file of files) {
    nodeConnections[file.path] = { imports: [], exports: [] };
  }

  for (const file of files) {
    const references = extractImportReferences(file.content);

    for (const ref of references) {
      if (!ref.specifier.startsWith('.')) continue;

      const targetFile = findTargetFile(pathIndex, resolvePath(file.path, ref.specifier));
      if (!targetFile || targetFile.path === file.path) continue;

      const targetLineIndex = findExportLineIndex(targetFile, ref.hasDefault, ref.namedSymbols);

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
