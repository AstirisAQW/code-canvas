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

const WEBKIT_DIRECTORY_ATTRS = { webkitdirectory: '' } as Record<string, string>;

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

  const workspace = useWorkspace();
  const {
    directoryName,
    selectedFilePath,
    undoBanner,
    canJumpBack,
    openFolder,
    loadSampleData,
    cancelLoading,
    inspectGitHubRepo,
    downloadGitHubRepo,
    closeWorkspace,
    jumpToLocation,
    jumpBack,
    clearSelection,
    focusView,
    enterFocusView,
    exitFocusView,
  } = workspace;

  const handleAfterJump = useCallback((announcement: string) => {
    setJumpAnnouncement(announcement);
    window.requestAnimationFrame(() => {
      canvasRef.current?.focus();
    });
  }, []);

  const searchPalette = useSearchPalette({
    files: workspace.files,
    workspaceId: workspace.workspaceId,
    shortcutDisabled: isGitHubModalOpen,
    onJumpToLocation: jumpToLocation,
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
    const outcome = await openFolder();
    if (outcome.status === 'fallback') {
      fallbackInputRef.current?.click();
    } else if (outcome.status === 'opened') {
      syncSidebarForLoad(outcome.fileCount);
    }
  }, [openFolder, syncSidebarForLoad]);

  const handleLoadSample = useCallback(async () => {
    const count = await loadSampleData();
    syncSidebarForLoad(count);
  }, [loadSampleData, syncSidebarForLoad]);

  const openGitHubModal = useCallback(
    (inspection: GitHubRepoInspection | null = null) => {
      if (inspection === null) {
        cancelLoading();
      }
      setPendingGitHubInspection(inspection);
      setGithubModalNonce((current) => current + 1);
      setIsGitHubModalOpen(true);
    },
    [cancelLoading],
  );

  const dismissGitHubModal = useCallback(() => {
    cancelLoading();
    setIsGitHubModalOpen(false);
    setPendingGitHubInspection(null);
  }, [cancelLoading]);

  const handleLoadGitHubSelection = useCallback(
    async (
      inspection: GitHubRepoInspection,
      options: { subpath?: string; maxFiles?: number },
    ) => {
      setIsGitHubModalOpen(false);
      setPendingGitHubInspection(null);
      const outcome = await downloadGitHubRepo(inspection, options);
      if (outcome.status === 'opened') {
        syncSidebarForLoad(outcome.fileCount);
      }
    },
    [downloadGitHubRepo, syncSidebarForLoad],
  );

  useEffect(() => {
    const initialTarget = parseGitHubQueryParams(window.location.search);
    if (!initialTarget) return;

    const controller = new AbortController();
    void (async () => {
      const outcome = await inspectGitHubRepo(initialTarget, {
        showGlobalError: true,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      if (outcome.status === 'needs_narrowing') {
        openGitHubModal(outcome.inspection);
      } else if (outcome.status === 'ready') {
        const result = await downloadGitHubRepo(outcome.inspection, {
          subpath: outcome.inspection.initialSubpath,
          signal: controller.signal,
        });
        if (!controller.signal.aborted && result.status === 'opened') {
          syncSidebarForLoad(result.fileCount);
        }
      }
    })();

    return () => controller.abort();
  }, [downloadGitHubRepo, inspectGitHubRepo, openGitHubModal, syncSidebarForLoad]);

  const handleCloseWorkspace = useCallback(() => {
    setIsTraceDrawerOpen(false);
    closeWorkspace(syncSidebarForLoad);
    setIsSidebarOpen(false);
  }, [closeWorkspace, syncSidebarForLoad]);

  const handleSidebarFileSelect = useCallback(
    (filePath: string) => {
      jumpToLocation(filePath);
      if (window.innerWidth < 768) {
        setIsSidebarOpen(false);
      }
    },
    [jumpToLocation],
  );

  const handleClearSelection = useCallback(() => {
    setIsTraceDrawerOpen(false);
    clearSelection();
  }, [clearSelection]);

  const effectiveTraceDrawerOpen = isTraceDrawerOpen && selectedFilePath !== null;

  const closeTopmostOverlay = useCallback((): boolean => {
    if (isLegendOpen) {
      setIsLegendOpen(false);
      return true;
    }
    if (isSidebarOpen && window.innerWidth < 768) {
      setIsSidebarOpen(false);
      return true;
    }
    if (effectiveTraceDrawerOpen) {
      setIsTraceDrawerOpen(false);
      return true;
    }
    if (focusView) {
      exitFocusView();
      return true;
    }
    if (selectedFilePath) {
      handleClearSelection();
      return true;
    }
    return false;
  }, [
    effectiveTraceDrawerOpen,
    exitFocusView,
    focusView,
    handleClearSelection,
    isLegendOpen,
    isSidebarOpen,
    selectedFilePath,
  ]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isGitHubModalOpen) return;

      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'b' &&
        directoryName !== null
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
        undoBanner &&
        !searchPalette.isOpen &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        undoBanner.onUndo();
        return;
      }

      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key === 'ArrowLeft' &&
        canJumpBack &&
        !searchPalette.isOpen &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        jumpBack();
        return;
      }

      if (
        event.key.toLowerCase() === 't' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        selectedFilePath &&
        !searchPalette.isOpen &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        setIsTraceDrawerOpen((open) => !open);
        return;
      }

      if (
        event.key.toLowerCase() === 'f' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        selectedFilePath &&
        !searchPalette.isOpen &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        enterFocusView(selectedFilePath);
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

      if (event.key === 'Escape' && !searchPalette.isOpen && closeTopmostOverlay()) {
        event.preventDefault();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    canJumpBack,
    closeTopmostOverlay,
    directoryName,
    enterFocusView,
    isGitHubModalOpen,
    jumpBack,
    searchPalette.isOpen,
    selectedFilePath,
    undoBanner,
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
        {...WEBKIT_DIRECTORY_ATTRS}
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
        workspaceId={workspace.workspaceId}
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
        onError={workspace.reportError}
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
        loadSummary={workspace.loadSummary}
        onOpenFolder={() => {
          void handleOpenFolder();
        }}
        onOpenGitHub={() => openGitHubModal()}
        onLoadSample={() => {
          void handleLoadSample();
        }}
        onCancelLoading={workspace.cancelLoading}
        onJumpToLocation={workspace.jumpToLocation}
        canJumpBack={workspace.canJumpBack}
        lastJumpBackName={workspace.lastJumpBackName}
        onJumpBack={workspace.jumpBack}
        onClearSelection={handleClearSelection}
        focusRequest={workspace.focusRequest}
        onFocusComplete={workspace.clearFocusRequest}
        focusView={focusView}
        onEnterFocusView={enterFocusView}
        onExitFocusView={exitFocusView}
        selectedFilePath={workspace.selectedFilePath}
        onSelectionChange={workspace.handleGraphSelectionChange}
        relayoutNonce={workspace.relayoutNonce}
        skipAutoLayout={workspace.skipAutoLayout}
        pendingLayoutUpdate={workspace.pendingLayoutUpdate}
        onRelayout={workspace.relayoutNodes}
        onRelayoutSilently={workspace.relayoutSilently}
        onShiftColumnForNode={workspace.shiftColumnForNode}
        onClearPendingLayoutUpdate={workspace.clearPendingLayoutUpdate}
        areAllCollapsed={workspace.areAllCollapsed}
        canExpandAll={workspace.canExpandAll}
        onToggleCollapseAll={workspace.toggleCollapseAll}
        onExpandAll={workspace.expandAllNodes}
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
          onInspectFolder={workspace.inspectGitHubRepoFolder}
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
