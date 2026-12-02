const DARK_FILE_TYPE_COLORS: Record<string, string> = {
  '.ts': 'text-blue-400',
  '.tsx': 'text-blue-400',
  '.js': 'text-yellow-400',
  '.jsx': 'text-yellow-400',
  '.css': 'text-sky-400',
  '.html': 'text-orange-400',
  '.json': 'text-green-400',
  '.md': 'text-purple-400',
};

const LIGHT_FILE_TYPE_COLORS: Record<string, string> = {
  '.ts': 'text-blue-700',
  '.tsx': 'text-blue-700',
  '.js': 'text-amber-700',
  '.jsx': 'text-amber-700',
  '.css': 'text-sky-700',
  '.html': 'text-orange-700',
  '.json': 'text-emerald-700',
  '.md': 'text-purple-700',
};

export function getFileColor(name: string, isLight = false): string {
  const lower = name.toLowerCase();
  const palette = isLight ? LIGHT_FILE_TYPE_COLORS : DARK_FILE_TYPE_COLORS;
  for (const [extension, colorClass] of Object.entries(palette)) {
    if (lower.endsWith(extension)) return colorClass;
  }
  return isLight ? 'text-neutral-600' : 'text-neutral-400';
}
