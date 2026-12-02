import { Eye, FolderOpen, Loader2, Play } from 'lucide-react';
import { useSyntaxTheme } from '../../application/useSyntaxTheme';
import type { LoadingProgress, WorkspaceLoadSummary, WorkspaceSource } from '../../domain/types';
import { ALLOWED_EXTENSIONS } from '../../domain/workspace/filePolicy';
import { cn } from '../theme/cn';
import { getLoadingLabel } from '../theme/loadingLabel';
import { GitHubMark } from './GitHubRepoModal';

interface EmptyStateProps {
  loading: boolean;
  loadingSource: WorkspaceSource | null;
  loadingProgress: LoadingProgress | null;
  directoryName: string | null;
  fileCount: number;
  hiddenCount: number;
  loadSummary: WorkspaceLoadSummary | null;
  onOpenFolder: () => void;
  onOpenGitHub: () => void;
  onLoadSample: () => void;
  onCancelLoading: () => void;
  onShowAllHidden: () => void;
}

function CodeGraphMotif({ isLight }: { isLight: boolean }) {
  return (
    <svg
      width="220"
      height="68"
      viewBox="0 0 220 68"
      fill="none"
      aria-hidden="true"
      className="mx-auto mb-6"
    >
      <rect
        x="2"
        y="8"
        width="82"
        height="52"
        rx="8"
        fill={isLight ? '#FFFFFF' : '#141414'}
        stroke={isLight ? '#D4D4D8' : '#2E2E2E'}
      />
      <rect x="12" y="18" width="34" height="4" rx="2" fill={isLight ? '#3F3F46' : '#E5E5E5'} />
      <rect x="12" y="29" width="54" height="3.5" rx="1.75" fill="#3B82F6" fillOpacity="0.85" />
      <rect x="12" y="39" width="44" height="3.5" rx="1.75" fill={isLight ? '#D4D4D8' : '#3A3A3A'} />
      <rect x="12" y="48" width="32" height="3.5" rx="1.75" fill={isLight ? '#E4E4E7' : '#2A2A2A'} />

      <rect
        x="136"
        y="8"
        width="82"
        height="52"
        rx="8"
        fill={isLight ? '#FFFFFF' : '#141414'}
        stroke={isLight ? '#D4D4D8' : '#2E2E2E'}
      />
      <rect x="146" y="18" width="38" height="4" rx="2" fill={isLight ? '#3F3F46' : '#E5E5E5'} />
      <rect x="146" y="29" width="42" height="3.5" rx="1.75" fill={isLight ? '#D4D4D8' : '#3A3A3A'} />
      <rect x="146" y="39" width="52" height="3.5" rx="1.75" fill="#22C55E" fillOpacity="0.85" />
      <rect x="146" y="48" width="36" height="3.5" rx="1.75" fill={isLight ? '#E4E4E7' : '#2A2A2A'} />

      <path
        d="M84 31C106 31 114 41 136 41"
        stroke="#3B82F6"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle cx="84" cy="31" r="3.5" fill="#3B82F6" />
      <circle cx="136" cy="41" r="3.5" fill="#22C55E" />
    </svg>
  );
}

export function EmptyState({
  loading,
  loadingSource,
  loadingProgress,
  directoryName,
  fileCount,
  hiddenCount,
  loadSummary,
  onOpenFolder,
  onOpenGitHub,
  onLoadSample,
  onCancelLoading,
  onShowAllHidden,
}: EmptyStateProps) {
  const { themeName, graphColors } = useSyntaxTheme();
  const isLight = themeName === 'light';

  if (loading) {
    const canCancel = loadingProgress?.phase === 'reading';
    const progressPercent =
      loadingProgress?.phase === 'reading' && loadingProgress.total > 0
        ? Math.min(100, Math.round((loadingProgress.current / loadingProgress.total) * 100))
        : null;

    return (
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6"
      >
        <div
          className="pointer-events-auto w-full max-w-sm rounded-xl border px-5 py-4 shadow-xl"
          style={{
            backgroundColor: graphColors.emptyCardBg,
            borderColor: graphColors.emptyCardBorder,
          }}
        >
          <div className="flex items-center gap-3.5">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-blue-500" aria-hidden="true" />
            <div className="min-w-0 flex-1 text-left">
              <p
                className="text-sm font-medium tabular-nums"
                style={{ color: graphColors.emptyHeadingText }}
              >
                {getLoadingLabel(loadingProgress, true)}
              </p>
              <p className="text-xs" style={{ color: graphColors.emptyBodyText }}>
                {loadingSource === 'github'
                  ? 'Fetching public files directly from GitHub.'
                  : 'Files stay local in your browser.'}
              </p>
            </div>
            {canCancel && (
              <button
                type="button"
                onClick={onCancelLoading}
                className={cn(
                  'shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                  isLight
                    ? 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100'
                    : 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800',
                )}
              >
                Cancel
              </button>
            )}
          </div>
          {progressPercent !== null && (
            <div
              className={cn(
                'mt-3 h-1.5 w-full overflow-hidden rounded-full',
                isLight ? 'bg-neutral-200' : 'bg-neutral-800',
              )}
            >
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-150"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (directoryName && fileCount === 0) {
    const skippedPolicyCount =
      (loadSummary?.skippedUnsupported ?? 0) + (loadSummary?.skippedLarge ?? 0);
    const readErrorCount = loadSummary?.readErrors ?? 0;
    const allFailedToRead = readErrorCount > 0 && skippedPolicyCount === 0;

    return (
      <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
        <div
          className="pointer-events-auto max-w-md rounded-xl border p-6 text-center shadow-xl"
          style={{
            backgroundColor: graphColors.emptyCardBg,
            borderColor: graphColors.emptyCardBorder,
          }}
        >
          <h1 className="mb-2 text-lg font-semibold" style={{ color: graphColors.emptyHeadingText }}>
            {allFailedToRead
              ? `Could not read files in "${directoryName}"`
              : `No supported source files in "${directoryName}"`}
          </h1>
          <p className="mb-4 text-sm leading-relaxed" style={{ color: graphColors.emptyBodyText }}>
            {allFailedToRead
              ? `Failed to read ${readErrorCount} ${readErrorCount === 1 ? 'file' : 'files'}. Check folder permissions or your connection and try again.`
              : `${skippedPolicyCount > 0 ? `Skipped ${skippedPolicyCount} config, unsupported, or >512 KB files. ` : ''}${readErrorCount > 0 ? `${readErrorCount} ${readErrorCount === 1 ? 'file' : 'files'} could not be read. ` : ''}Code Canvas reads ${ALLOWED_EXTENSIONS.join(', ')} source files (excluding lockfiles and root configs).`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenFolder}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
              Open Another Folder
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className={cn(
                'inline-flex items-center justify-center gap-2 rounded-md border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                isLight
                  ? 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
                  : 'border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800',
              )}
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Load Sample Project
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (directoryName && fileCount > 0 && hiddenCount >= fileCount) {
    return (
      <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
        <div
          className="pointer-events-auto max-w-sm rounded-xl border p-6 text-center shadow-xl"
          style={{
            backgroundColor: graphColors.emptyCardBg,
            borderColor: graphColors.emptyCardBorder,
          }}
        >
          <h2 className="mb-2 text-base font-semibold" style={{ color: graphColors.emptyHeadingText }}>
            All {fileCount} files are hidden
          </h2>
          <p className="mb-5 text-sm leading-relaxed" style={{ color: graphColors.emptyBodyText }}>
            Restore hidden files to resume tracing dependencies in &ldquo;{directoryName}&rdquo;.
          </p>
          <button
            type="button"
            onClick={onShowAllHidden}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            Show All Files
          </button>
        </div>
      </div>
    );
  }

  if (directoryName) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
      <div className="pointer-events-auto max-w-md text-center">
        <CodeGraphMotif isLight={isLight} />
        <h1
          className="mb-2 text-balance text-2xl font-semibold tracking-tight"
          style={{ color: graphColors.emptyHeadingText }}
        >
          Map a codebase on the canvas
        </h1>
        <p
          className="mx-auto mb-7 max-w-sm text-pretty text-sm leading-relaxed"
          style={{ color: graphColors.emptyBodyText }}
        >
          Open a local folder or public GitHub repository to trace import and export links line by
          line.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenFolder}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <FolderOpen className="h-4 w-4" aria-hidden="true" />
            Open Local Folder
          </button>
          <button
            type="button"
            onClick={onOpenGitHub}
            className={cn(
              'inline-flex items-center justify-center gap-2 rounded-md border px-5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
              isLight
                ? 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
                : 'border-neutral-700 bg-neutral-900 text-neutral-100 hover:bg-neutral-800',
            )}
          >
            <GitHubMark className="h-4 w-4" />
            Open GitHub Repo
          </button>
        </div>
        <div className="mt-4">
          <button
            type="button"
            onClick={onLoadSample}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
              isLight
                ? 'text-blue-700 hover:bg-blue-50'
                : 'text-blue-400 hover:bg-blue-500/15',
            )}
          >
            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
            Explore Sample Project
          </button>
        </div>
        <p
          className="mt-4 text-balance font-mono text-xs"
          style={{ color: graphColors.emptyMutedText }}
        >
          Runs in your browser · TS, JS, CSS, HTML, JSON, MD
        </p>
      </div>
    </div>
  );
}
