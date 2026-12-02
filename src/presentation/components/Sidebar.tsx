import { useMemo } from 'react';
import { FolderOpen, Search, X } from 'lucide-react';
import { useSyntaxTheme } from '../../application/useSyntaxTheme';
import type { FileNodeData, LoadingProgress, WorkspaceLoadSummary } from '../../domain/types';
import { buildWorkspaceTree } from '../../domain/workspace/workspaceTree';
import { cn } from '../theme/cn';
import { getLoadingLabel } from '../theme/loadingLabel';
import { formatShortcut } from '../theme/shortcuts';
import { SidebarHeader } from './SidebarHeader';
import { GitHubMark } from './GitHubRepoModal';
import { WorkspaceTree } from './workspace-tree/WorkspaceTree';

interface SidebarProps {
  workspaceId: number;
  directoryName: string | null;
  files: FileNodeData[];
  loading: boolean;
  loadingProgress: LoadingProgress | null;
  loadSummary: WorkspaceLoadSummary | null;
  isOpen: boolean;
  onCloseSidebar: () => void;
  onOpenFolder: () => void;
  onOpenGitHub: () => void;
  onCloseWorkspace: () => void;
  onOpenSearch: () => void;
  onFileSelect: (filePath: string) => void;
  hiddenPaths: Set<string>;
  onToggleFileHidden: (filePath: string) => void;
  onToggleFolderHidden: (folderPath: string) => void;
  onShowAllHidden: () => void;
  selectedFilePath: string | null;
}

export function Sidebar({
  workspaceId,
  directoryName,
  files,
  loading,
  loadingProgress,
  loadSummary,
  isOpen,
  onCloseSidebar,
  onOpenFolder,
  onOpenGitHub,
  onCloseWorkspace,
  onOpenSearch,
  onFileSelect,
  hiddenPaths,
  onToggleFileHidden,
  onToggleFolderHidden,
  onShowAllHidden,
  selectedFilePath,
}: SidebarProps) {
  const { themeName } = useSyntaxTheme();
  const isLight = themeName === 'light';
  const workspaceTree = useMemo(() => buildWorkspaceTree(files), [files]);

  const skippedDetails = useMemo(() => {
    if (!loadSummary) return null;
    const parts: string[] = [];
    if (loadSummary.skippedLarge > 0) {
      parts.push(`${loadSummary.skippedLarge} over 512 KB`);
    }
    if (loadSummary.skippedUnsupported > 0) {
      parts.push(`${loadSummary.skippedUnsupported} config/other`);
    }
    if (loadSummary.readErrors > 0) {
      parts.push(`${loadSummary.readErrors} unreadable`);
    }
    return parts.length > 0 ? `Skipped ${parts.join(' · ')}` : null;
  }, [loadSummary]);

  return (
    <>
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseSidebar}
          className="fixed inset-0 z-20 bg-black/50 backdrop-blur-[1px] md:hidden"
        />
      )}

      <aside
        aria-label="Workspace sidebar"
        aria-hidden={!isOpen}
        inert={!isOpen || undefined}
        className={cn(
          'relative z-30 flex shrink-0 flex-col border-r transition-all duration-300 max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:shadow-2xl',
          isLight ? 'border-neutral-200 bg-white' : 'border-neutral-800 bg-[#111111]',
          isOpen ? 'w-80 opacity-100' : 'w-0 overflow-hidden opacity-0 border-r-0',
        )}
      >
        <div className="flex h-full w-80 flex-col p-5">
          <SidebarHeader onCloseSidebar={onCloseSidebar} />

          {!directoryName ? (
            <div className="space-y-2.5">
              <p
                className={cn(
                  'mb-4 text-pretty text-sm leading-relaxed',
                  isLight ? 'text-neutral-600' : 'text-neutral-300',
                )}
              >
                Open a local folder or public GitHub repository to explore files and line-level
                imports.
              </p>
              <button
                type="button"
                onClick={onOpenFolder}
                disabled={loading}
                className={cn(
                  'flex w-full items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50',
                  isLight
                    ? 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
                    : 'border-neutral-700 bg-neutral-900 text-neutral-100 hover:bg-neutral-800',
                )}
              >
                <FolderOpen className="h-4 w-4" aria-hidden="true" />
                <span>{getLoadingLabel(loadingProgress, loading)}</span>
              </button>
              <button
                type="button"
                onClick={onOpenGitHub}
                disabled={loading}
                className={cn(
                  'flex w-full items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50',
                  isLight
                    ? 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
                    : 'border-neutral-700 bg-neutral-900 text-neutral-100 hover:bg-neutral-800',
                )}
              >
                <GitHubMark className="h-4 w-4" />
                <span>Open GitHub Repo</span>
              </button>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div
                className={cn(
                  'mb-3 rounded-lg border p-2.5',
                  isLight
                    ? 'border-neutral-200 bg-neutral-50'
                    : 'border-neutral-800 bg-neutral-900/80',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'truncate text-sm font-semibold',
                      isLight ? 'text-neutral-900' : 'text-neutral-100',
                    )}
                    title={directoryName}
                  >
                    {directoryName}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={onOpenFolder}
                      disabled={loading}
                      title="Open another local folder"
                      aria-label="Open another local folder"
                      className={cn(
                        'rounded p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50',
                        isLight
                          ? 'text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900'
                          : 'text-neutral-300 hover:bg-neutral-800 hover:text-white',
                      )}
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={onOpenGitHub}
                      disabled={loading}
                      title="Open a GitHub repository"
                      aria-label="Open a GitHub repository"
                      className={cn(
                        'rounded p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50',
                        isLight
                          ? 'text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900'
                          : 'text-neutral-300 hover:bg-neutral-800 hover:text-white',
                      )}
                    >
                      <GitHubMark className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onCloseWorkspace}
                      disabled={loading}
                      title="Close workspace"
                      aria-label="Close workspace"
                      className={cn(
                        'rounded p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50',
                        isLight
                          ? 'text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900'
                          : 'text-neutral-300 hover:bg-neutral-800 hover:text-white',
                      )}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5 tabular-nums">
                  <span
                    className={cn(
                      'rounded px-2 py-0.5 text-xs',
                      isLight
                        ? 'bg-neutral-200/70 text-neutral-700'
                        : 'bg-neutral-800 text-neutral-300',
                    )}
                  >
                    {files.length} {files.length === 1 ? 'file' : 'files'}
                  </span>
                  {hiddenPaths.size > 0 && (
                    <button
                      type="button"
                      onClick={onShowAllHidden}
                      title="Show all hidden files in the graph"
                      className={cn(
                        'rounded px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                        isLight
                          ? 'bg-blue-100 text-blue-800 hover:bg-blue-200'
                          : 'bg-blue-500/20 text-blue-300 hover:bg-blue-500/30',
                      )}
                    >
                      Show {hiddenPaths.size} hidden
                    </button>
                  )}
                </div>

                {skippedDetails && (
                  <p
                    className={cn(
                      'mt-2 text-xs',
                      isLight ? 'text-neutral-600' : 'text-neutral-400',
                    )}
                  >
                    {skippedDetails}
                  </p>
                )}
              </div>

              {files.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  className={cn(
                    'mb-3 flex w-full shrink-0 items-center gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                    isLight
                      ? 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-neutral-300 hover:text-neutral-900'
                      : 'border-neutral-800 bg-neutral-900/70 text-neutral-300 hover:border-neutral-700 hover:text-white',
                  )}
                >
                  <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="flex-1 truncate">Search files, symbols, code...</span>
                  <kbd
                    className={cn(
                      'rounded border px-1.5 py-0.5 font-mono text-[11px]',
                      isLight
                        ? 'border-neutral-300 bg-white text-neutral-700'
                        : 'border-neutral-700 bg-neutral-800 text-neutral-300',
                    )}
                  >
                    {formatShortcut('K')}
                  </kbd>
                </button>
              )}

              <div className="min-h-0 flex-1">
                <WorkspaceTree
                  key={workspaceId}
                  tree={workspaceTree}
                  isLight={isLight}
                  onFileSelect={onFileSelect}
                  hiddenPaths={hiddenPaths}
                  onToggleFileHidden={onToggleFileHidden}
                  onToggleFolderHidden={onToggleFolderHidden}
                  selectedFilePath={selectedFilePath}
                />
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
