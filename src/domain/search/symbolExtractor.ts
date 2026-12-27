import { extractDestructuredNames, stripCommentsPreservingLines } from '../graph/importParser';
import type { FileNodeData, IndexedSymbol, SymbolKind } from '../types';

const JS_TS_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const JSX_EXTENSIONS = new Set(['.tsx', '.jsx']);

function getExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf('.');
  return dotIndex === -1 ? '' : fileName.slice(dotIndex).toLowerCase();
}

function isPascalCase(name: string): boolean {
  return /^[A-Z][A-Za-z0-9_$]*$/.test(name);
}

function isFunctionLikeInitializer(rhs: string): boolean {
  const trimmed = rhs.trim();
  return (
    /^async\s*\(/.test(trimmed) ||
    /^\([^)]*\)\s*(?::[^=]+)?=>/.test(trimmed) ||
    /^[A-Za-z_$][\w$]*\s*=>/.test(trimmed) ||
    /^async\s+[A-Za-z_$][\w$]*\s*=>/.test(trimmed) ||
    /^(?:async\s+)?function\b/.test(trimmed) ||
    /^(?:React\.)?(?:memo|forwardRef)\s*(?:<[^>]*>)?\s*\(/.test(trimmed)
  );
}

function extractJsTsSymbols(file: FileNodeData, isJsx: boolean): IndexedSymbol[] {
  const symbols: IndexedSymbol[] = [];
  const rawLines = file.content.split('\n');
  const cleanedLines = stripCommentsPreservingLines(file.content).split('\n');

  for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex++) {
    const rawLine = rawLines[lineIndex];
    const cleaned = cleanedLines[lineIndex] ?? '';

    const isTopLevelDeclaration = Boolean(cleaned) && !/^\s/.test(cleaned);
    if (!isTopLevelDeclaration) continue;
    const trimmed = cleaned.trim();
    if (!trimmed) continue;

    const preview = rawLine.trim();
    const pushSymbol = (name: string, kind: SymbolKind, exported: boolean) => {
      symbols.push({
        name,
        kind,
        filePath: file.path,
        fileName: file.name,
        line: lineIndex,
        exported,
        preview,
      });
    };

    const fnMatch = trimmed.match(
      /^(export\s+)?(default\s+)?(async\s+)?function(?:\s*\*\s*|\s+)([A-Za-z_$][\w$]*)/,
    );
    if (fnMatch) {
      const exported = Boolean(fnMatch[1]);
      const name = fnMatch[4];
      const kind: SymbolKind = isJsx && isPascalCase(name) ? 'component' : 'function';
      pushSymbol(name, kind, exported);
      continue;
    }

    const classMatch = trimmed.match(
      /^(export\s+)?(default\s+)?(abstract\s+)?class\s+([A-Za-z_$][\w$]*)/,
    );
    if (classMatch) {
      pushSymbol(classMatch[4], 'class', Boolean(classMatch[1]));
      continue;
    }

    const interfaceMatch = trimmed.match(/^(export\s+)?interface\s+([A-Za-z_$][\w$]*)/);
    if (interfaceMatch) {
      pushSymbol(interfaceMatch[2], 'interface', Boolean(interfaceMatch[1]));
      continue;
    }

    const typeMatch = trimmed.match(/^(export\s+)?type\s+([A-Za-z_$][\w$]*)\s*[<=]/);
    if (typeMatch) {
      pushSymbol(typeMatch[2], 'type', Boolean(typeMatch[1]));
      continue;
    }

    const enumMatch = trimmed.match(/^(export\s+)?(const\s+)?enum\s+([A-Za-z_$][\w$]*)/);
    if (enumMatch) {
      pushSymbol(enumMatch[3], 'enum', Boolean(enumMatch[1]));
      continue;
    }

    if (/^export\s+(?:const|let|var)\s*[{[]/.test(trimmed)) {
      // The names can continue on the next lines.
      const statement = cleanedLines.slice(lineIndex, lineIndex + 100).join('\n');
      const pattern = statement.match(/^[^{[]*([{[][^;]*?[}\]])\s*(?::[^=;]*)?=(?!=)/)?.[1] ?? '';
      for (const name of extractDestructuredNames(pattern)) pushSymbol(name, 'const', true);
      continue;
    }

    const varMatch = trimmed.match(
      /^(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)(?:\s*:(?:=>|[^=])+|\s*)=(?!>)\s*(.*)$/,
    );
    if (varMatch) {
      const exported = Boolean(varMatch[1]);
      const name = varMatch[2];
      const rhs = varMatch[3] ?? '';
      // `const fn = (` with the parameters on the next lines.
      const opensMultilineArrow =
        rhs === '(' &&
        /^\).*=>/.test(cleanedLines.slice(lineIndex + 1).find((line) => /^\S/.test(line)) ?? '');
      const fnLike = opensMultilineArrow || isFunctionLikeInitializer(rhs);

      if (fnLike) {
        const kind: SymbolKind = isJsx && isPascalCase(name) ? 'component' : 'function';
        pushSymbol(name, kind, exported);
      } else if (exported) {
        pushSymbol(name, 'const', true);
      }
    }
  }

  return symbols;
}

function extractMarkdownSymbols(file: FileNodeData): IndexedSymbol[] {
  const symbols: IndexedSymbol[] = [];
  const lines = file.content.split('\n');
  let inFence = false;
  let fenceMarker = '';

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const rawLine = lines[lineIndex];
    const trimmed = rawLine.trim();

    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceMarker = fenceMatch[1][0];
      } else if (trimmed.startsWith(fenceMarker.repeat(3))) {
        inFence = false;
        fenceMarker = '';
      }
      continue;
    }

    if (inFence) continue;

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      symbols.push({
        // Closing marks as in `## Title ##` are not part of the name.
        name: headingMatch[2].replace(/(?<!\s)\s+#+$/, ''),
        kind: 'heading',
        filePath: file.path,
        fileName: file.name,
        line: lineIndex,
        exported: false,
        preview: trimmed,
      });
    }
  }

  return symbols;
}

function stripCssComments(line: string, inComment: boolean): { cleaned: string; inComment: boolean } {
  let result = '';
  let index = 0;
  let inside = inComment;

  while (index < line.length) {
    if (inside) {
      const endIndex = line.indexOf('*/', index);
      if (endIndex === -1) {
        return { cleaned: result, inComment: true };
      }
      inside = false;
      index = endIndex + 2;
    } else {
      const startIndex = line.indexOf('/*', index);
      if (startIndex === -1) {
        result += line.slice(index);
        return { cleaned: result, inComment: false };
      }
      result += line.slice(index, startIndex);
      inside = true;
      index = startIndex + 2;
    }
  }

  return { cleaned: result, inComment: inside };
}

function extractCssSymbols(file: FileNodeData): IndexedSymbol[] {
  const symbols: IndexedSymbol[] = [];
  const lines = file.content.split('\n');
  let inComment = false;
  let braceDepth = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const rawLine = lines[lineIndex];
    const { cleaned, inComment: nextComment } = stripCssComments(rawLine, inComment);
    inComment = nextComment;

    const trimmed = cleaned.trim();
    if (braceDepth === 0 && trimmed) {
      const keyframesMatch = trimmed.match(/^@keyframes\s+([A-Za-z_-][\w-]*)/);
      if (keyframesMatch) {
        symbols.push({
          name: `@keyframes ${keyframesMatch[1]}`,
          kind: 'selector',
          filePath: file.path,
          fileName: file.name,
          line: lineIndex,
          exported: false,
          preview: rawLine.trim(),
        });
      } else if (!trimmed.startsWith('@') && trimmed.includes('{')) {
        const selectorPart = trimmed.slice(0, trimmed.indexOf('{')).trim();
        if (selectorPart) {
          symbols.push({
            name: selectorPart,
            kind: 'selector',
            filePath: file.path,
            fileName: file.name,
            line: lineIndex,
            exported: false,
            preview: rawLine.trim(),
          });
        }
      }
    }

    for (const ch of cleaned) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    }
  }

  return symbols;
}

export function extractSymbols(file: FileNodeData): IndexedSymbol[] {
  const extension = getExtension(file.name);

  if (JS_TS_EXTENSIONS.has(extension)) {
    return extractJsTsSymbols(file, JSX_EXTENSIONS.has(extension));
  }
  if (extension === '.md') {
    return extractMarkdownSymbols(file);
  }
  if (extension === '.css') {
    return extractCssSymbols(file);
  }

  return [];
}
