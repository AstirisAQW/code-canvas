import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchPalette } from './application/useSearchPalette';
import { useSyntaxTheme } from './application/useSyntaxTheme';
import { useWorkspace } from './application/useWorkspace';
import { parseGitHubQueryParams } from './domain/github/githubUrl';
import type { GitHubRepoInspection } from './infrastructure/githubRepository';
import { GitHubRepoModal } from './presentation/components/GitHubRepoModal';
import { Sidebar } from './presentation/components/Sidebar';
import { SyntaxThemeProvider } from './presentation/components/SyntaxThemeProvider';
import { GraphCanvas } from './presentation/components/graph-canvas/GraphCanvas';
import { SearchPalette } from './presentation/components/search-palette/SearchPalette';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

function CodeCanvasApp() {
  const { themeName } = useSyntaxTheme();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isLegendOpen, setIsLegendOpen] = useState(false);
  const [isTraceDrawerOpen, setIsTraceDrawerOpen] = useState(false);
  const [isGitHubModalOpen, setIsGitHubModalOpen] = useState(false);
  const [githubModalNonce, setGithubModalNonce] = useState(0);
  const [pendingGitHubInspection, setPendingGitHubInspection] =
    useState<GitHubRepoInspection | null>(null);
  const [jumpAnnouncement, setJumpAnnouncement] = useState('');
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const didCheckQueryRef = useRef(false);

  const workspace = useWorkspace();

  const handleAfterJump = useCallback((announcement: string) => {
    setJumpAnnouncement(announcement);
    window.requestAnimationFrame(() => {
      canvasRef.current?.focus();
    });
  }, []);

  const searchPalette = useSearchPalette({
    files: workspace.files,
    workspaceId: workspace.workspaceId,
    hiddenPaths: workspace.hiddenPaths,
    onJumpToLocation: workspace.jumpToLocation,
    onAfterJump: handleAfterJump,
  });

  const syncSidebarForLoad = useCallback((fileCount: number) => {
    if (fileCount === 0) {
      setIsSidebarOpen(false);
    } else if (window.innerWidth >= 768) {
      setIsSidebarOpen(true);
    }
  }, []);

  const handleOpenFolder = useCallback(async () => {
    const outcome = await workspace.openFolder();
    if (outcome.status === 'fallback') {
      fallbackInputRef.current?.click();
    } else if (outcome.status === 'opened') {
      syncSidebarForLoad(outcome.fileCount);
    }
  }, [syncSidebarForLoad, workspace]);

  const handleLoadSample = useCallback(async () => {
    const count = await workspace.loadSampleData();
    syncSidebarForLoad(count);
  }, [syncSidebarForLoad, workspace]);

  const openGitHubModal = useCallback((inspection: GitHubRepoInspection | null = null) => {
    setPendingGitHubInspection(inspection);
    setGithubModalNonce((current) => current + 1);
    setIsGitHubModalOpen(true);
  }, []);

  const dismissGitHubModal = useCallback(() => {
    workspace.cancelLoading();
    setIsGitHubModalOpen(false);
    setPendingGitHubInspection(null);
  }, [workspace]);

  const handleLoadGitHubSelection = useCallback(
    async (
      inspection: GitHubRepoInspection,
      options: { subpath?: string; maxFiles?: number },
    ) => {
      setIsGitHubModalOpen(false);
      setPendingGitHubInspection(null);
      const outcome = await workspace.downloadGitHubRepo(inspection, options);
      if (outcome.status === 'opened') {
        syncSidebarForLoad(outcome.fileCount);
      }
    },
    [syncSidebarForLoad, workspace],
  );

  // Auto-load a public GitHub repository when opened via shareable `?repo=owner/repo` URL.
  useEffect(() => {
    if (didCheckQueryRef.current) return;
    didCheckQueryRef.current = true;

    const initialTarget = parseGitHubQueryParams(window.location.search);
    if (!initialTarget) return;

    void (async () => {
      const outcome = await workspace.inspectGitHubRepo(initialTarget, {
        showGlobalError: true,
      });
      if (outcome.status === 'needs_narrowing') {
        openGitHubModal(outcome.inspection);
      } else if (outcome.status === 'ready') {
        const result = await workspace.downloadGitHubRepo(outcome.inspection, {
          subpath: outcome.inspection.initialSubpath,
        });
        if (result.status === 'opened') {
          syncSidebarForLoad(result.fileCount);
        }
      }
    })();
  }, [openGitHubModal, syncSidebarForLoad, workspace]);

  const handleCloseWorkspace = useCallback(() => {
    setIsTraceDrawerOpen(false);
    workspace.closeWorkspace(syncSidebarForLoad);
    setIsSidebarOpen(false);
  }, [syncSidebarForLoad, workspace]);

  const handleSidebarFileSelect = useCallback(
    (filePath: string) => {
      workspace.jumpToLocation(filePath);
      if (window.innerWidth < 768) {
        setIsSidebarOpen(false);
      }
    },
    [workspace],
  );

  const handleClearSelection = useCallback(() => {
    setIsTraceDrawerOpen(false);
    workspace.clearSelection();
  }, [workspace]);

  const effectiveTraceDrawerOpen = isTraceDrawerOpen && workspace.selectedFilePath !== null;

  // Single coordinated global keyboard handler so Escape closes strictly one
  // layer at a time (Legend -> mobile Sidebar -> Trace drawer -> locked focus).
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isGitHubModalOpen) return;

      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'b' &&
        workspace.directoryName !== null
      ) {
        event.preventDefault();
        setIsSidebarOpen((open) => !open);
        return;
      }

      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'z' &&
        workspace.undoBanner &&
        !searchPalette.isOpen &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        workspace.undoBanner.onUndo();
        return;
      }

      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key === 'ArrowLeft' &&
        workspace.canJumpBack &&
        !searchPalette.isOpen &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        workspace.jumpBack();
        return;
      }

      if (
        event.key.toLowerCase() === 't' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        workspace.selectedFilePath &&
        !searchPalette.isOpen &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        setIsTraceDrawerOpen((open) => !open);
        return;
      }

      if (
        event.key === '?' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !searchPalette.isOpen &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        setIsLegendOpen((open) => !open);
        return;
      }

      if (event.key === 'Escape' && !searchPalette.isOpen) {
        if (isLegendOpen) {
          event.preventDefault();
          setIsLegendOpen(false);
        } else if (isSidebarOpen && window.innerWidth < 768) {
          event.preventDefault();
          setIsSidebarOpen(false);
        } else if (effectiveTraceDrawerOpen) {
          event.preventDefault();
          setIsTraceDrawerOpen(false);
        } else if (workspace.selectedFilePath) {
          event.preventDefault();
          handleClearSelection();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    effectiveTraceDrawerOpen,
    handleClearSelection,
    isGitHubModalOpen,
    isLegendOpen,
    isSidebarOpen,
    searchPalette.isOpen,
    workspace,
  ]);

  return (
    <div data-theme={themeName} className="flex h-screen w-full overflow-hidden font-sans">
      <span className="sr-only" aria-live="polite">
        {jumpAnnouncement}
      </span>

      <input
        ref={fallbackInputRef}
        type="file"
        multiple
        // Non-standard directory picker attribute supported by Firefox, Safari, and Chromium.
        {...({ webkitdirectory: '' } as Record<string, string>)}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={async (event) => {
          const loadedCount = await workspace.openFolderFromFileList(event.target.files);
          event.target.value = '';
          if (loadedCount !== null) {
            syncSidebarForLoad(loadedCount);
          }
        }}
      />

      <Sidebar
        directoryName={workspace.directoryName}
        files={workspace.files}
        loading={workspace.loading}
        loadingProgress={workspace.loadingProgress}
        loadSummary={workspace.loadSummary}
        isOpen={isSidebarOpen}
        onCloseSidebar={() => setIsSidebarOpen(false)}
        onOpenFolder={() => {
          void handleOpenFolder();
        }}
        onOpenGitHub={() => openGitHubModal()}
        onCloseWorkspace={handleCloseWorkspace}
        onOpenSearch={searchPalette.open}
        onFileSelect={handleSidebarFileSelect}
        hiddenPaths={workspace.hiddenPaths}
        onToggleFileHidden={workspace.toggleFileHidden}
        onToggleFolderHidden={workspace.toggleFolderHidden}
        onShowAllHidden={workspace.showAllHidden}
        selectedFilePath={workspace.selectedFilePath}
      />

      <GraphCanvas
        key={workspace.workspaceId}
        canvasRef={canvasRef}
        nodes={workspace.nodes}
        edges={workspace.edges}
        onNodesChange={workspace.onNodesChange}
        onEdgesChange={workspace.onEdgesChange}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen((value) => !value)}
        isLegendOpen={isLegendOpen}
        onToggleLegend={() => setIsLegendOpen((value) => !value)}
        onCloseLegend={() => setIsLegendOpen(false)}
        isTraceDrawerOpen={effectiveTraceDrawerOpen}
        onToggleTraceDrawer={() => setIsTraceDrawerOpen((value) => !value)}
        loading={workspace.loading}
        loadingSource={workspace.loadingSource}
        loadingProgress={workspace.loadingProgress}
        error={workspace.error}
        onDismissError={workspace.dismissError}
        undoBanner={workspace.undoBanner}
        onDismissUndo={workspace.clearUndoBanner}
        onPauseUndoTimer={workspace.pauseUndoTimer}
        onResumeUndoTimer={workspace.resumeUndoTimer}
        autoCollapsedNotice={workspace.autoCollapsedNotice}
        onDismissAutoCollapsed={workspace.dismissAutoCollapsedNotice}
        noEdgesNotice={workspace.noEdgesNotice}
        onDismissNoEdgesNotice={workspace.dismissNoEdgesNotice}
        directoryName={workspace.directoryName}
        fileCount={workspace.files.length}
        hiddenCount={workspace.hiddenPaths.size}
        loadSummary={workspace.loadSummary}
        onOpenFolder={() => {
          void handleOpenFolder();
        }}
        onOpenGitHub={() => openGitHubModal()}
        onLoadSample={() => {
          void handleLoadSample();
        }}
        onCancelLoading={workspace.cancelLoading}
        onShowAllHidden={workspace.showAllHidden}
        onJumpToLocation={workspace.jumpToLocation}
        canJumpBack={workspace.canJumpBack}
        lastJumpBackName={workspace.lastJumpBackName}
        onJumpBack={workspace.jumpBack}
        onClearSelection={handleClearSelection}
        focusRequest={workspace.focusRequest}
        onFocusComplete={workspace.clearFocusRequest}
        selectedFilePath={workspace.selectedFilePath}
        onSelectionChange={workspace.handleGraphSelectionChange}
        relayoutNonce={workspace.relayoutNonce}
        pendingLayoutUpdate={workspace.pendingLayoutUpdate}
        onRelayout={workspace.relayoutNodes}
        onRelayoutSilently={workspace.relayoutSilently}
        onShiftColumnForNode={workspace.shiftColumnForNode}
        onClearPendingLayoutUpdate={workspace.clearPendingLayoutUpdate}
        areAllCollapsed={workspace.areAllCollapsed}
        onToggleCollapseAll={workspace.toggleCollapseAll}
        canSearch={searchPalette.canSearch}
        onOpenSearch={searchPalette.open}
      />

      <SearchPalette controller={searchPalette} />

      {isGitHubModalOpen && (
        <GitHubRepoModal
          key={githubModalNonce}
          initialInspection={pendingGitHubInspection}
          onClose={dismissGitHubModal}
          onInspect={workspace.inspectGitHubRepo}
          onLoadSelection={handleLoadGitHubSelection}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <SyntaxThemeProvider>
      <CodeCanvasApp />
    </SyntaxThemeProvider>
  );
}
