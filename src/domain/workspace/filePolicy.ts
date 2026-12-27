export const ALLOWED_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.css',
  '.html',
  '.json',
  '.md',
] as const;

const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'build', 'coverage', 'vendor']);

export const EXCLUDED_FILES = new Set([
  'eslint.config.js',
  'index.html',
  'package-lock.json',
  'package.json',
  'tsconfig.app.json',
  'tsconfig.json',
  'tsconfig.node.json',
  'vite.config.ts',
  'README.md',
]);

export const MAX_FILE_SIZE_BYTES = 512 * 1024;
export const READ_CONCURRENCY = 8;

const DENSE_CODE_MIN_LENGTH = 40_000;
const DENSE_CODE_MIN_AVERAGE_LINE_LENGTH = 200;

/** Minified files hold much code on few lines. Colouring one can freeze the tab for many seconds. */
export function isDenseCode(content: string): boolean {
  return (
    content.length >= DENSE_CODE_MIN_LENGTH &&
    content.length / content.split('\n').length >= DENSE_CODE_MIN_AVERAGE_LINE_LENGTH
  );
}

export function getLanguageForExtension(extension: string): string {
  const lower = extension.toLowerCase();
  if (lower === '.tsx') return 'tsx';
  if (lower === '.ts') return 'typescript';
  if (lower === '.jsx') return 'jsx';
  if (lower === '.css') return 'css';
  if (lower === '.html') return 'html';
  if (lower === '.json') return 'json';
  if (lower === '.md') return 'markdown';
  return 'javascript';
}

/** Folders such as .git, .github and .vscode hold tool settings, not project code. */
export function isSkippedFolder(name: string): boolean {
  return name.startsWith('.') || SKIPPED_FOLDERS.has(name);
}

/** Matches tsconfig.json, jsconfig.json and variants such as tsconfig.app.json. */
export function isAliasConfigFile(name: string): boolean {
  return /^[tj]sconfig(?:\.[\w.-]+)?\.json$/.test(name);
}

export function isAllowedFile(name: string): boolean {
  if (EXCLUDED_FILES.has(name)) return false;

  const dotIndex = name.lastIndexOf('.');
  if (dotIndex === -1) return false;
  const extension = name.slice(dotIndex).toLowerCase();
  return ALLOWED_EXTENSIONS.includes(extension as (typeof ALLOWED_EXTENSIONS)[number]);
}
