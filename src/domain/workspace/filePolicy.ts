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

export function isAllowedFile(name: string): boolean {
  if (EXCLUDED_FILES.has(name)) return false;

  const dotIndex = name.lastIndexOf('.');
  if (dotIndex === -1) return false;
  const extension = name.slice(dotIndex).toLowerCase();
  return ALLOWED_EXTENSIONS.includes(extension as (typeof ALLOWED_EXTENSIONS)[number]);
}
