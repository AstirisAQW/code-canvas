import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Folder,
  GitBranch,
  Loader2,
  X,
} from 'lucide-react';
import { useCloseOnEscape } from '../../application/useCloseOnEscape';
import { useSyntaxTheme } from '../../application/useSyntaxTheme';
import type { InspectGitHubOutcome } from '../../application/useWorkspace';
import { INVALID_FIELD_ERRORS } from '../../application/workspaceErrors';
import {
  LARGE_REPO_THRESHOLD,
  summarizeSubfolders,
} from '../../domain/github/githubTreeFilter';
import {
  findInvalidGitHubField,
  parseGitHubRepoInput,
  type GitHubRepoTarget,
} from '../../domain/github/githubUrl';
import type { WorkspaceError } from '../../domain/types';
import {
  isFolderListComplete,
  type GitHubRepoInspection,
} from '../../infrastructure/githubRepository';
import { cn } from '../theme/cn';
import { trapModalTabKey } from '../theme/modalFocus';

interface GitHubRepoModalProps {
  initialInspection: GitHubRepoInspection | null;
  onClose: () => void;
  onInspect: (target: GitHubRepoTarget) => Promise<InspectGitHubOutcome>;
  onInspectFolder: (
    inspection: GitHubRepoInspection,
    subpath: string,
  ) => Promise<InspectGitHubOutcome>;
  onLoadSelection: (
    inspection: GitHubRepoInspection,
    options: { subpath?: string; maxFiles?: number },
  ) => Promise<void>;
}

export function GitHubMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

export function GitHubRepoModal({
  initialInspection,
  onClose,
  onInspect,
  onInspectFolder,
  onLoadSelection,
}: GitHubRepoModalProps) {
  const { themeName } = useSyntaxTheme();
  const isLight = themeName === 'light';
  const dialogRef = useRef<HTMLDivElement>(null);
  const repoInputRef = useRef<HTMLInputElement>(null);

  const [repoInput, setRepoInput] = useState(() =>
    initialInspection ? `${initialInspection.owner}/${initialInspection.repo}` : '',
  );
  const [branchInput, setBranchInput] = useState(() => initialInspection?.branch ?? '');
  const [subpathInput, setSubpathInput] = useState(() => initialInspection?.initialSubpath ?? '');
  const [inspecting, setInspecting] = useState(false);
  const [inlineError, setInlineError] = useState<WorkspaceError | null>(null);
  const [inspection, setInspection] = useState<GitHubRepoInspection | null>(initialInspection);
  const [currentSubpath, setCurrentSubpath] = useState<string>(
    () => initialInspection?.initialSubpath ?? '',
  );

  useEffect(() => {
    if (!inspection) {
      repoInputRef.current?.focus();
    } else {
      dialogRef.current?.focus();
    }
  }, [inspection]);

  useCloseOnEscape(onClose);

  const folderSummary = useMemo(() => {
    if (!inspection) return null;
    return summarizeSubfolders(inspection.tree, currentSubpath || undefined);
  }, [currentSubpath, inspection]);

  const isListComplete = !inspection || isFolderListComplete(inspection, currentSubpath);

  const breadcrumbSegments = useMemo(
    () => (currentSubpath ? currentSubpath.split('/').filter(Boolean) : []),
    [currentSubpath],
  );

  const handleRepoInputChange = (nextValue: string) => {
    setRepoInput(nextValue);
    if (inlineError) setInlineError(null);

    if (/github\.com\//i.test(nextValue)) {
      const parsed = parseGitHubRepoInput(nextValue);
      if (parsed) {
        setBranchInput(parsed.branch ?? '');
        setSubpathInput(parsed.subpath ?? '');
      }
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const invalidField = findInvalidGitHubField(repoInput, branchInput, subpathInput);
    const target = parseGitHubRepoInput(repoInput, {
      branch: branchInput,
      subpath: subpathInput,
    });

    if (invalidField || !target) {
      setInlineError(INVALID_FIELD_ERRORS[invalidField ?? 'repo']);
      return;
    }

    setInlineError(null);
    setInspecting(true);
    const outcome = await onInspect(target);
    setInspecting(false);

    if (outcome.status === 'cancelled') {
      return;
    }

    if (outcome.status === 'error') {
      setInlineError(outcome.error);
      return;
    }

    if (outcome.status === 'needs_narrowing') {
      setInspection(outcome.inspection);
      setCurrentSubpath(outcome.inspection.initialSubpath ?? '');
      return;
    }

    await onLoadSelection(outcome.inspection, {
      subpath: outcome.inspection.initialSubpath,
    });
  };

  const handleOpenFolder = async (subpath: string, loadWhenSmall = false) => {
    if (!inspection) return;
    let current = inspection;
    setInlineError(null);

    if (!isFolderListComplete(current, subpath)) {
      setInspecting(true);
      const outcome = await onInspectFolder(current, subpath);
      setInspecting(false);
      if (outcome.status === 'cancelled') return;
      if (outcome.status === 'error') {
        setInlineError(outcome.error);
        return;
      }
      current = outcome.inspection;
      setInspection(current);
    }

    const { totalFiles } = summarizeSubfolders(current.tree, subpath);
    if (
      loadWhenSmall &&
      totalFiles > 0 &&
      totalFiles <= LARGE_REPO_THRESHOLD &&
      isFolderListComplete(current, subpath)
    ) {
      await onLoadSelection(current, { subpath });
    } else {
      setCurrentSubpath(subpath);
    }
  };

  const handleLoadCurrentScope = async (maxFiles?: number) => {
    if (!inspection) return;
    await onLoadSelection(inspection, {
      subpath: currentSubpath || undefined,
      maxFiles,
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    trapModalTabKey(event, dialogRef.current);
  };

  const inputClass = cn(
    'w-full rounded-md border px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
    isLight
      ? 'border-neutral-300 bg-white text-neutral-900 placeholder:text-neutral-500'
      : 'border-neutral-700 bg-neutral-900 text-neutral-100 placeholder:text-neutral-400',
  );

  const labelClass = cn(
    'mb-1.5 block text-xs font-medium',
    isLight ? 'text-neutral-700' : 'text-neutral-300',
  );

  const secondaryButtonClass = cn(
    'rounded-md border px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
    isLight
      ? 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
      : 'border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800',
  );

  const errorBox = inlineError && (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs',
        isLight
          ? 'border-red-200 bg-red-50 text-red-900'
          : 'border-red-900/70 bg-[#1f1212] text-red-100',
      )}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{inlineError.title}</p>
        <p className="mt-0.5 leading-relaxed opacity-90">{inlineError.message}</p>
        {inlineError.recoveryHint && (
          <p className="mt-1 opacity-80">{inlineError.recoveryHint}</p>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[10vh] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="github-repo-modal-title"
        className={cn(
          'flex w-full max-w-lg flex-col overflow-hidden rounded-xl border shadow-2xl focus:outline-none',
          isLight
            ? 'border-neutral-200 bg-white text-neutral-900'
            : 'border-neutral-800 bg-[#141414] text-neutral-100',
        )}
      >
        <div
          className={cn(
            'flex items-center justify-between gap-3 border-b px-5 py-3.5',
            isLight ? 'border-neutral-200' : 'border-neutral-800',
          )}
        >
          <div className="flex items-center gap-2.5">
            <GitHubMark className="h-4 w-4 shrink-0" />
            <h2 id="github-repo-modal-title" className="text-sm font-semibold">
              {inspection ? 'Choose a Folder to Map' : 'Open GitHub Repository'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub repository dialog"
            className={cn(
              'rounded p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
              isLight
                ? 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                : 'text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100',
            )}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!inspection ? (
          <form onSubmit={(event) => void handleSubmit(event)} className="p-5">
            <div className="space-y-4">
              <div>
                <label htmlFor="github-repo-input" className={labelClass}>
                  Repository URL or <span className="font-mono">owner/repo</span>
                </label>
                <input
                  id="github-repo-input"
                  ref={repoInputRef}
                  type="text"
                  value={repoInput}
                  onChange={(event) => handleRepoInputChange(event.target.value)}
                  placeholder="pmndrs/zustand or https://github.com/owner/repo"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={inspecting}
                  className={cn(inputClass, 'font-mono')}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="github-branch-input" className={labelClass}>
                    Branch <span className="font-normal opacity-75">(optional)</span>
                  </label>
                  <div className="relative">
                    <GitBranch
                      aria-hidden="true"
                      className={cn(
                        'pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2',
                        isLight ? 'text-neutral-500' : 'text-neutral-400',
                      )}
                    />
                    <input
                      id="github-branch-input"
                      type="text"
                      value={branchInput}
                      onChange={(event) => setBranchInput(event.target.value)}
                      placeholder="default branch"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={inspecting}
                      className={cn(inputClass, 'pl-8 font-mono')}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="github-subpath-input" className={labelClass}>
                    Subfolder <span className="font-normal opacity-75">(optional)</span>
                  </label>
                  <input
                    id="github-subpath-input"
                    type="text"
                    value={subpathInput}
                    onChange={(event) => setSubpathInput(event.target.value)}
                    placeholder="e.g. src or packages/core"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={inspecting}
                    className={cn(inputClass, 'font-mono')}
                  />
                </div>
              </div>

              {errorBox}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className={cn('text-xs', isLight ? 'text-neutral-600' : 'text-neutral-400')}>
                Public repositories only · fetched directly in your browser
              </p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={onClose} className={secondaryButtonClass}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inspecting || repoInput.trim().length === 0}
                  className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
                >
                  {inspecting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  <span>{inspecting ? 'Inspecting...' : 'Load Repository'}</span>
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="flex flex-col p-5">
            <div
              className={cn(
                'mb-3 rounded-lg border px-3.5 py-2.5 text-xs',
                isLight
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-100',
              )}
            >
              <p className="font-semibold tabular-nums">
                {folderSummary?.totalFiles ?? 0}
                {isListComplete ? '' : '+'} supported files in{' '}
                <span className="font-mono">
                  {inspection.owner}/{inspection.repo}
                </span>{' '}
                <span className="font-mono opacity-80">({inspection.branch})</span>
              </p>
              <p className="mt-0.5 leading-relaxed opacity-90">
                {inspecting
                  ? 'Reading this folder from GitHub...'
                  : !isListComplete
                  ? 'GitHub did not list every file here. Choose a subfolder for a complete map.'
                  : `Repositories over ${LARGE_REPO_THRESHOLD} files load faster when scoped to a subfolder.`}
              </p>
            </div>

            <div
              className={cn(
                'mb-2 flex flex-wrap items-center gap-1 text-xs font-mono',
                isLight ? 'text-neutral-700' : 'text-neutral-300',
              )}
            >
              <button
                type="button"
                disabled={inspecting}
                onClick={() => void handleOpenFolder('')}
                className={cn(
                  'rounded px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                  currentSubpath === ''
                    ? 'font-semibold'
                    : isLight
                      ? 'text-blue-700 hover:bg-blue-50'
                      : 'text-blue-400 hover:bg-blue-500/15',
                )}
              >
                root
              </button>
              {breadcrumbSegments.map((segment, index) => {
                const pathUpToHere = breadcrumbSegments.slice(0, index + 1).join('/');
                const isLast = index === breadcrumbSegments.length - 1;
                return (
                  <span key={pathUpToHere} className="inline-flex items-center gap-1">
                    <ChevronRight className="h-3 w-3 opacity-60" aria-hidden="true" />
                    <button
                      type="button"
                      disabled={inspecting}
                      onClick={() => void handleOpenFolder(pathUpToHere)}
                      className={cn(
                        'rounded px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                        isLast
                          ? 'font-semibold'
                          : isLight
                            ? 'text-blue-700 hover:bg-blue-50'
                            : 'text-blue-400 hover:bg-blue-500/15',
                      )}
                    >
                      {segment}
                    </button>
                  </span>
                );
              })}
            </div>

            <div
              className={cn(
                'custom-scrollbar max-h-[min(280px,42vh)] overflow-y-auto rounded-lg border p-1.5',
                isLight ? 'border-neutral-200 bg-neutral-50/70' : 'border-neutral-800 bg-[#101010]',
              )}
            >
              {folderSummary && folderSummary.folders.length > 0 ? (
                <ul role="list" className="space-y-0.5">
                  {folderSummary.folders.map((folder) => {
                    const isCountKnown = isFolderListComplete(inspection, folder.subpath);
                    const canLoadDirectly =
                      isCountKnown && folder.fileCount <= LARGE_REPO_THRESHOLD;
                    return (
                      <li key={folder.subpath}>
                        <button
                          type="button"
                          disabled={inspecting}
                          onClick={() => void handleOpenFolder(folder.subpath, true)}
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                            isLight ? 'hover:bg-white' : 'hover:bg-white/5',
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Folder
                              className={cn(
                                'h-4 w-4 shrink-0',
                                isLight ? 'text-amber-600' : 'text-amber-400',
                              )}
                              aria-hidden="true"
                            />
                            <span className="truncate font-mono font-medium">{folder.name}/</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2 tabular-nums">
                            <span className={isLight ? 'text-neutral-600' : 'text-neutral-400'}>
                              {isCountKnown || folder.fileCount > 0
                                ? `${folder.fileCount}${isCountKnown ? '' : '+'} ${folder.fileCount === 1 ? 'file' : 'files'}`
                                : 'Not counted'}
                            </span>
                            <span
                              className={cn(
                                'rounded px-1.5 py-0.5 text-[11px] font-medium',
                                canLoadDirectly
                                  ? isLight
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-blue-500/20 text-blue-300'
                                  : isLight
                                    ? 'bg-neutral-200 text-neutral-700'
                                    : 'bg-neutral-800 text-neutral-300',
                              )}
                            >
                              {canLoadDirectly ? 'Load' : 'Open →'}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p
                  className={cn(
                    'px-3 py-6 text-center text-xs',
                    isLight ? 'text-neutral-600' : 'text-neutral-400',
                  )}
                >
                  No nested subfolders here ({folderSummary?.rootFileCount ?? 0} files directly in
                  this folder).
                </p>
              )}
            </div>

            {errorBox && <div className="mt-3">{errorBox}</div>}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={inspecting}
                onClick={() => {
                  setInspection(null);
                  setCurrentSubpath('');
                  setBranchInput('');
                  setSubpathInput('');
                  setInlineError(null);
                }}
                className={cn(secondaryButtonClass, 'inline-flex items-center gap-1.5')}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Change repo
              </button>

              {folderSummary && folderSummary.totalFiles <= LARGE_REPO_THRESHOLD ? (
                <button
                  type="button"
                  disabled={inspecting || folderSummary.totalFiles === 0}
                  onClick={() => void handleLoadCurrentScope()}
                  className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
                >
                  Load {folderSummary.totalFiles}{' '}
                  {folderSummary.totalFiles === 1 ? 'file' : 'files'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={inspecting}
                  onClick={() => void handleLoadCurrentScope(LARGE_REPO_THRESHOLD)}
                  className={secondaryButtonClass}
                >
                  Load first {LARGE_REPO_THRESHOLD} files
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
