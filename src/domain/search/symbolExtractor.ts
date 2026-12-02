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

function stripBlockCommentsForTracking(line: string, inBlockComment: boolean): {
  cleaned: string;
  inBlockComment: boolean;
} {
  let result = '';
  let index = 0;
  let inside = inBlockComment;

  while (index < line.length) {
    if (inside) {
      const endIndex = line.indexOf('*/', index);
      if (endIndex === -1) {
        return { cleaned: result, inBlockComment: true };
      }
      inside = false;
      index = endIndex + 2;
    } else {
      const lineCommentIndex = line.indexOf('//', index);
      const blockStartIndex = line.indexOf('/*', index);

      if (lineCommentIndex !== -1 && (blockStartIndex === -1 || lineCommentIndex < blockStartIndex)) {
        result += line.slice(index, lineCommentIndex);
        return { cleaned: result, inBlockComment: false };
      }

      if (blockStartIndex !== -1) {
        result += line.slice(index, blockStartIndex);
        inside = true;
        index = blockStartIndex + 2;
      } else {
        result += line.slice(index);
        return { cleaned: result, inBlockComment: false };
      }
    }
  }

  return { cleaned: result, inBlockComment: inside };
}

function extractJsTsSymbols(file: FileNodeData, isJsx: boolean): IndexedSymbol[] {
  const symbols: IndexedSymbol[] = [];
  const lines = file.content.split('\n');
  let inBlockComment = false;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const rawLine = lines[lineIndex];
    const { cleaned, inBlockComment: nextBlockComment } = stripBlockCommentsForTracking(
      rawLine,
      inBlockComment,
    );
    inBlockComment = nextBlockComment;

    // Top-level declarations start at column 0 (no leading indentation).
    if (!cleaned || /^\s/.test(cleaned)) continue;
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
      /^(export\s+)?(default\s+)?(async\s+)?function\s*\*?\s+([A-Za-z_$][\w$]*)/,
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

    const typeMatch = trimmed.match(/^(export\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*=/);
    if (typeMatch) {
      pushSymbol(typeMatch[2], 'type', Boolean(typeMatch[1]));
      continue;
    }

    const enumMatch = trimmed.match(/^(export\s+)?(const\s+)?enum\s+([A-Za-z_$][\w$]*)/);
    if (enumMatch) {
      pushSymbol(enumMatch[3], 'enum', Boolean(enumMatch[1]));
      continue;
    }

    const varMatch = trimmed.match(
      /^(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)(?:\s*:\s*[^=]+)?\s*=\s*(.*)$/,
    );
    if (varMatch) {
      const exported = Boolean(varMatch[1]);
      const name = varMatch[2];
      const rhs = varMatch[3] ?? '';
      const fnLike = isFunctionLikeInitializer(rhs);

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

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      symbols.push({
        name: headingMatch[2].trim(),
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

/**
 * Extracts navigable top-level symbols from a workspace file without requiring
 * an external AST parser: JS/TS declarations & React components, Markdown
 * headings, and top-level CSS selectors.
 */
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
