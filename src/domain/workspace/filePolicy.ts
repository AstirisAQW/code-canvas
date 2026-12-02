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

export const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
  '.cache',
  'vendor',
  '.turbo',
]);

// Exact filenames that are project machinery rather than source code. These
// would otherwise pass the ALLOWED_EXTENSIONS check (e.g. package.json is
// .json, vite.config.ts is .ts) and clutter the graph, so they're excluded
// by name regardless of extension.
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

export function getLanguageForExtension(extension: string): string {
  if (extension === '.ts' || extension === '.tsx') return 'typescript';
  if (extension === '.css') return 'css';
  if (extension === '.html') return 'html';
  if (extension === '.json') return 'json';
  if (extension === '.md') return 'markdown';
  return 'javascript';
}

export function isAllowedFile(name: string): boolean {
  if (EXCLUDED_FILES.has(name)) return false;

  const dotIndex = name.lastIndexOf('.');
  if (dotIndex === -1) return false;
  const extension = name.slice(dotIndex);
  return ALLOWED_EXTENSIONS.includes(extension as (typeof ALLOWED_EXTENSIONS)[number]);
}
