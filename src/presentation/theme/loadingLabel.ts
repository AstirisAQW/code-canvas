import type { LoadingProgress } from '../../domain/types';

export function getLoadingLabel(progress: LoadingProgress | null, loading: boolean): string {
  if (!loading) return 'Open Folder';
  if (!progress) return 'Analyzing...';

  if (progress.phase === 'reading') {
    if (progress.total === 0) return 'Scanning files...';
    return `Reading ${progress.current}/${progress.total} files...`;
  }
  if (progress.phase === 'parsing') return 'Parsing imports...';
  return 'Building graph...';
}
