import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEdgesState, useNodesState } from '@xyflow/react';
import { LARGE_REPO_THRESHOLD } from '../domain/github/githubTreeFilter';
import type { GitHubRepoTarget } from '../domain/github/githubUrl';
import type {
  AliasConfigs,
  FileNodeData,
  FocusRequest,
  FocusView,
  LoadingProgress,
  WorkspaceError,
  WorkspaceLoadSummary,
  WorkspaceSource,
} from '../domain/types';
import { isAbortError, nextFrame, throwIfAborted } from '../infrastructure/concurrency';
import { readDirectory, readFileList } from '../infrastructure/fileSystem';
import {
  downloadGitHubFiles,
  inspectGitHubFolder,
  inspectGitHubRepository,
  isFolderListComplete,
  type GitHubRepoInspection,
} from '../infrastructure/githubRepository';
import {
  applyNavigationTarget,
  buildFlowGraph,
  canExpandAllNodes,
  isInFocusView,
  relayoutByMeasuredSize,
  setAllNodesCollapsed,
  shiftColumnNodesBelow,
  type DependencyFlowEdge,
  type FileFlowNode,
} from '../infrastructure/reactflow/graphAdapter';
import { FILE_NODE_METRICS } from '../infrastructure/reactflow/nodeMetrics';
import { sampleFiles } from '../infrastructure/sampleWorkspace';
import { createExclusiveLoadRunner } from './exclusiveLoad';
import {
  addHeightChange,
  removeHeightChange,
  type PendingLayoutUpdate,
} from './useRelayoutOnMeasureChange';
import { useUndoBanner } from './useUndoBanner';
import {
  formatGitHubError,
  formatWorkspaceError,
  getSharedLinkError,
  syncUrlWithGitHubTarget,
} from './workspaceErrors';

export type { UndoBanner } from './useUndoBanner';

const LINE_HIGHLIGHT_DURATION_MS = 2800;
const MAX_JUMP_HISTORY = 25;

interface JumpHistoryEntry {
  path: string;
  name: string;
}

interface WorkspaceState {
  files: FileNodeData[];
  directoryName: string | null;
  activeGitHubTarget: GitHubRepoTarget | null;
  loadSummary: WorkspaceLoadSummary | null;
  selectedFilePath: string | null;
  autoCollapsedNotice: boolean;
  noEdgesNotice: boolean;
  nodes: FileFlowNode[];
  edges: DependencyFlowEdge[];
}

const EMPTY_WORKSPACE: WorkspaceState = {
  files: [],
  directoryName: null,
  activeGitHubTarget: null,
  loadSummary: null,
  selectedFilePath: null,
  autoCollapsedNotice: false,
  noEdgesNotice: false,
  nodes: [],
  edges: [],
};

export type InspectGitHubOutcome =
  | { status: 'ready'; inspection: GitHubRepoInspection }
  | { status: 'needs_narrowing'; inspection: GitHubRepoInspection }
  | { status: 'error'; error: WorkspaceError }
  | { status: 'cancelled' };

export function useWorkspace() {
  const [nodes, setNodes, onNodesChange] = useNodesState<FileFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<DependencyFlowEdge>([]);
  const [files, setFiles] = useState<FileNodeData[]>([]);
  const [directoryName, setDirectoryName] = useState<string | null>(null);
  const [loadingSource, setLoadingSource] = useState<WorkspaceSource | null>(null);
  const [activeGitHubTarget, setActiveGitHubTarget] = useState<GitHubRepoTarget | null>(null);
  const [workspaceId, setWorkspaceId] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState<LoadingProgress | null>(null);
  const [error, setError] = useState<WorkspaceError | null>(() =>
    getSharedLinkError(window.location.search),
  );
  const [loadSummary, setLoadSummary] = useState<WorkspaceLoadSummary | null>(null);
  const [focusView, setFocusView] = useState<FocusView | null>(null);
  const [autoCollapsedNotice, setAutoCollapsedNotice] = useState(false);
  const [noEdgesNotice, setNoEdgesNotice] = useState(false);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [relayoutNonce, setRelayoutNonce] = useState(0);
  const [skipAutoLayout, setSkipAutoLayout] = useState(false);
  const [pendingLayoutUpdate, setPendingLayoutUpdate] = useState<PendingLayoutUpdate>(null);
  const [jumpHistory, setJumpHistory] = useState<JumpHistoryEntry[]>([]);

  const {
    undoBanner,
    showUndoBanner,
    clearUndoBanner,
    pauseUndoTimer,
    resumeUndoTimer,
  } = useUndoBanner();

  const focusNonceRef = useRef(0);
  const highlightedPathRef = useRef<string | null>(null);
  const highlightTimeoutRef = useRef<number | null>(null);
  const selectedPathRef = useRef<string | null>(null);
  const nodesRef = useRef<FileFlowNode[]>(nodes);

  const loadRunnerRef = useRef<ReturnType<typeof createExclusiveLoadRunner> | null>(null);
  if (loadRunnerRef.current === null) {
    loadRunnerRef.current = createExclusiveLoadRunner({
      onLoadingStart: () => {
        clearUndoBanner();
        setLoading(true);
      },
      onLoadingEnd: () => {
        setLoading(false);
        setLoadingSource(null);
        setLoadingProgress(null);
      },
    });
  }

  useEffect(() => {
    selectedPathRef.current = selectedFilePath;
  }, [selectedFilePath]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  const supportsDirectoryPicker =
    typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  const clearLineHighlight = useCallback(() => {
    if (highlightTimeoutRef.current !== null) {
      window.clearTimeout(highlightTimeoutRef.current);
      highlightTimeoutRef.current = null;
    }
    if (highlightedPathRef.current === null) return;
    highlightedPathRef.current = null;
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.data.highlightedLine !== null
          ? { ...node, data: { ...node.data, highlightedLine: null } }
          : node,
      ),
    );
  }, [setNodes]);

  useEffect(() => {
    const runner = loadRunnerRef.current;
    return () => {
      runner?.cancel();
      if (highlightTimeoutRef.current !== null) {
        window.clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, []);

  const toggleFileCollapsed = useCallback(
    (filePath: string) => {
      const target = nodesRef.current.find((node) => node.id === filePath);
      const previousHeight =
        target?.measured?.height ??
        (target?.data.collapsed ? FILE_NODE_METRICS.headerHeight : 300);

      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          node.id === filePath
            ? { ...node, data: { ...node.data, collapsed: !node.data.collapsed } }
            : node,
        ),
      );

      setPendingLayoutUpdate((current) => addHeightChange(current, filePath, previousHeight));
    },
    [setNodes],
  );

  const clearPendingLayoutUpdate = useCallback(() => {
    setPendingLayoutUpdate(null);
  }, []);

  const shiftColumnForNode = useCallback(
    (nodeId: string, heightDelta: number) => {
      setNodes((currentNodes) => shiftColumnNodesBelow(currentNodes, nodeId, heightDelta));
      setPendingLayoutUpdate((current) => removeHeightChange(current, nodeId));
    },
    [setNodes],
  );

  /** Replaces the whole workspace. Opening, closing and restoring a project all use this. */
  const applyWorkspace = useCallback(
    (next: WorkspaceState, keepPositions = false) => {
      setFiles(next.files);
      setDirectoryName(next.directoryName);
      setActiveGitHubTarget(next.activeGitHubTarget);
      syncUrlWithGitHubTarget(next.activeGitHubTarget);
      setLoadSummary(next.loadSummary);
      setSelectedFilePath(next.selectedFilePath);
      setAutoCollapsedNotice(next.autoCollapsedNotice);
      setNoEdgesNotice(next.noEdgesNotice);
      setNodes(next.nodes);
      setEdges(next.edges);

      setError(null);
      setFocusRequest(null);
      setFocusView(null);
      setJumpHistory([]);
      setRelayoutNonce(0);
      setSkipAutoLayout(keepPositions);
      setPendingLayoutUpdate(null);
      setWorkspaceId((current) => current + 1);
    },
    [setEdges, setNodes],
  );

  const loadFiles = useCallback(
    async (
      nextFiles: FileNodeData[],
      name: string,
      summary: WorkspaceLoadSummary | null = null,
      githubTarget: GitHubRepoTarget | null = null,
      signal?: AbortSignal,
      aliasConfigs?: AliasConfigs,
    ) => {
      throwIfAborted(signal);
      clearLineHighlight();
      clearUndoBanner();
      setError(null);
      setLoadingProgress({ phase: 'parsing', current: 0, total: nextFiles.length });
      await nextFrame();
      throwIfAborted(signal);

      const graph = buildFlowGraph(nextFiles, toggleFileCollapsed, aliasConfigs);
      setLoadingProgress({
        phase: 'layout',
        current: nextFiles.length,
        total: nextFiles.length,
      });
      await nextFrame();
      throwIfAborted(signal);

      applyWorkspace({
        files: nextFiles,
        directoryName: name,
        activeGitHubTarget: githubTarget,
        loadSummary: summary,
        selectedFilePath: null,
        autoCollapsedNotice: graph.autoCollapsed,
        noEdgesNotice: nextFiles.length > 1 && graph.edges.length === 0,
        nodes: graph.nodes,
        edges: graph.edges,
      });
    },
    [applyWorkspace, clearLineHighlight, clearUndoBanner, toggleFileCollapsed],
  );

  const loadSampleData = useCallback(async (): Promise<number> => {
    return loadRunnerRef.current!.run(async ({ signal }) => {
      setLoadingSource('sample');
      try {
        await loadFiles(sampleFiles, 'Sample Project', null, null, signal);
        return sampleFiles.length;
      } catch (caughtError) {
        if (isAbortError(caughtError)) {
          return 0;
        }
        throw caughtError;
      }
    });
  }, [loadFiles]);

  const cancelLoading = useCallback(() => {
    loadRunnerRef.current?.cancel();
  }, []);

  const openFolder = useCallback(async (): Promise<
    { status: 'opened'; fileCount: number } | { status: 'cancelled' | 'fallback' }
  > => {
    if (!supportsDirectoryPicker) {
      return { status: 'fallback' };
    }

    return loadRunnerRef.current!.run(
      async ({ signal, markStarted }) => {
        try {
          const dirHandle = await window.showDirectoryPicker();
          throwIfAborted(signal);
          setError(null);
          setLoadingSource('local');
          setLoadingProgress({ phase: 'reading', current: 0, total: 0 });
          markStarted();

          const { files: loadedFiles, summary, aliasConfigs } = await readDirectory(dirHandle, {
            signal,
            onProgress: (current, total) => {
              setLoadingProgress({ phase: 'reading', current, total });
            },
          });

          await loadFiles(loadedFiles, dirHandle.name, summary, null, signal, aliasConfigs);
          return { status: 'opened' as const, fileCount: loadedFiles.length };
        } catch (caughtError) {
          if (isAbortError(caughtError)) {
            return { status: 'cancelled' as const };
          }
          setError(formatWorkspaceError(caughtError));
          return { status: 'cancelled' as const };
        }
      },
      { deferLoadingStart: true },
    );
  }, [loadFiles, supportsDirectoryPicker]);

  const openFolderFromFileList = useCallback(
    async (fileList: FileList | null): Promise<number | null> => {
      if (!fileList || fileList.length === 0) return null;

      return loadRunnerRef.current!.run(async ({ signal }) => {
        try {
          setError(null);
          setLoadingSource('local');
          setLoadingProgress({ phase: 'reading', current: 0, total: fileList.length });

          const {
            directoryName: name,
            files: loadedFiles,
            summary,
            aliasConfigs,
          } = await readFileList(fileList, {
            signal,
            onProgress: (current, total) => {
              setLoadingProgress({ phase: 'reading', current, total });
            },
          });

          await loadFiles(loadedFiles, name, summary, null, signal, aliasConfigs);
          return loadedFiles.length;
        } catch (caughtError) {
          if (!isAbortError(caughtError)) {
            setError(formatWorkspaceError(caughtError));
          }
          return null;
        }
      });
    },
    [loadFiles],
  );

  const runGitHubInspection = useCallback(
    async (
      inspect: (signal: AbortSignal) => Promise<GitHubRepoInspection>,
      options: { showGlobalError?: boolean; signal?: AbortSignal } = {},
    ): Promise<InspectGitHubOutcome> => {
      const showCanvasLoading = Boolean(options.showGlobalError);
      return loadRunnerRef.current!.run(
        async ({ signal }) => {
          if (showCanvasLoading) {
            setError(null);
            setLoadingSource('github');
            setLoadingProgress({ phase: 'reading', current: 0, total: 0 });
          }

          try {
            const inspection = await inspect(signal);
            if (
              inspection.matched.length > LARGE_REPO_THRESHOLD ||
              !isFolderListComplete(inspection, inspection.initialSubpath)
            ) {
              return { status: 'needs_narrowing' as const, inspection };
            }
            return { status: 'ready' as const, inspection };
          } catch (caughtError) {
            if (isAbortError(caughtError)) {
              return { status: 'cancelled' as const };
            }
            const formatted = formatGitHubError(caughtError);
            if (options.showGlobalError) {
              setError(formatted);
            }
            return { status: 'error' as const, error: formatted };
          }
        },
        { signal: options.signal, trackLoading: showCanvasLoading },
      );
    },
    [],
  );

  const inspectGitHubRepo = useCallback(
    (target: GitHubRepoTarget, options?: { showGlobalError?: boolean; signal?: AbortSignal }) =>
      runGitHubInspection((signal) => inspectGitHubRepository(target, { signal }), options),
    [runGitHubInspection],
  );

  const inspectGitHubRepoFolder = useCallback(
    (inspection: GitHubRepoInspection, subpath: string) =>
      runGitHubInspection((signal) => inspectGitHubFolder(inspection, subpath, { signal })),
    [runGitHubInspection],
  );

  const downloadGitHubRepo = useCallback(
    async (
      inspection: GitHubRepoInspection,
      options: { subpath?: string; maxFiles?: number; signal?: AbortSignal } = {},
    ): Promise<{ status: 'opened'; fileCount: number } | { status: 'cancelled' }> => {
      return loadRunnerRef.current!.run(
        async ({ signal }) => {
          try {
            throwIfAborted(signal);
            setError(null);
            setLoadingSource('github');
            setLoadingProgress({ phase: 'reading', current: 0, total: 0 });

            const { files: loadedFiles, summary, aliasConfigs, displayName, resolvedTarget } =
              await downloadGitHubFiles(inspection, {
                subpath: options.subpath,
                maxFiles: options.maxFiles,
                signal,
                onProgress: (current, total) => {
                  setLoadingProgress({ phase: 'reading', current, total });
                },
              });

            await loadFiles(
              loadedFiles,
              displayName,
              summary,
              resolvedTarget,
              signal,
              aliasConfigs,
            );
            return { status: 'opened' as const, fileCount: loadedFiles.length };
          } catch (caughtError) {
            if (isAbortError(caughtError)) {
              return { status: 'cancelled' as const };
            }
            setError(formatGitHubError(caughtError));
            return { status: 'cancelled' as const };
          }
        },
        { signal: options.signal },
      );
    },
    [loadFiles],
  );

  const closeWorkspace = useCallback(
    (onRestored?: (fileCount: number) => void) => {
      loadRunnerRef.current?.cancel();
      const snapshotNodes = nodes.map((node) =>
        node.data.highlightedLine !== null
          ? { ...node, data: { ...node.data, highlightedLine: null } }
          : node,
      );
      const snapshot: WorkspaceState = {
        files,
        directoryName,
        activeGitHubTarget,
        loadSummary,
        selectedFilePath,
        nodes: snapshotNodes,
        edges,
        autoCollapsedNotice,
        noEdgesNotice,
      };

      clearLineHighlight();
      applyWorkspace(EMPTY_WORKSPACE);

      if (snapshot.directoryName) {
        showUndoBanner(`Closed "${snapshot.directoryName}"`, () => {
          applyWorkspace(snapshot, true);
          onRestored?.(snapshot.files.length);
        });
      }
    },
    [
      activeGitHubTarget,
      applyWorkspace,
      autoCollapsedNotice,
      clearLineHighlight,
      directoryName,
      edges,
      files,
      loadSummary,
      noEdgesNotice,
      nodes,
      selectedFilePath,
      showUndoBanner,
    ],
  );

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  const dismissAutoCollapsedNotice = useCallback(() => {
    setAutoCollapsedNotice(false);
  }, []);

  const dismissNoEdgesNotice = useCallback(() => {
    setNoEdgesNotice(false);
  }, []);

  const areAllCollapsed = useMemo(
    () => nodes.length > 0 && nodes.every((node) => node.data.collapsed),
    [nodes],
  );

  const canExpandAll = useMemo(() => canExpandAllNodes(nodes), [nodes]);

  const applyBulkCollapse = useCallback(
    (shouldExpand: boolean) => {
      const previousPositions = new Map(nodes.map((node) => [node.id, { ...node.position }]));
      const previousCollapsed = new Map(nodes.map((node) => [node.id, node.data.collapsed]));
      const previousAutoCollapsed = autoCollapsedNotice;

      if (shouldExpand) {
        setAutoCollapsedNotice(false);
      }

      setNodes((currentNodes) => setAllNodesCollapsed(currentNodes, !shouldExpand));

      setPendingLayoutUpdate({ kind: 'all' });

      if (nodes.length > 0) {
        showUndoBanner(shouldExpand ? 'Expanded all nodes' : 'Collapsed all nodes', () => {
          setPendingLayoutUpdate({ kind: 'measure' });
          setAutoCollapsedNotice(previousAutoCollapsed);
          setNodes((currentNodes) =>
            currentNodes.map((node) => ({
              ...node,
              position: previousPositions.get(node.id) ?? node.position,
              data: {
                ...node.data,
                collapsed: previousCollapsed.get(node.id) ?? node.data.collapsed,
              },
            })),
          );
        });
      }
    },
    [autoCollapsedNotice, nodes, setNodes, showUndoBanner],
  );

  const toggleCollapseAll = useCallback(() => {
    const shouldExpand = nodes.length > 0 && nodes.every((node) => node.data.collapsed);
    applyBulkCollapse(shouldExpand);
  }, [applyBulkCollapse, nodes]);

  const expandAllNodes = useCallback(() => {
    applyBulkCollapse(true);
  }, [applyBulkCollapse]);

  const relayoutNodes = useCallback(() => {
    const previousPositions = new Map(nodes.map((node) => [node.id, { ...node.position }]));
    setNodes((currentNodes) => relayoutByMeasuredSize(currentNodes));
    setRelayoutNonce((current) => current + 1);

    if (nodes.length > 0) {
      showUndoBanner('Auto-arranged nodes', () => {
        setNodes((currentNodes) =>
          currentNodes.map((node) => ({
            ...node,
            position: previousPositions.get(node.id) ?? node.position,
          })),
        );
      });
    }
  }, [nodes, setNodes, showUndoBanner]);

  const relayoutSilently = useCallback(() => {
    setNodes((currentNodes) => relayoutByMeasuredSize(currentNodes));
  }, [setNodes]);

  const navigateToLocation = useCallback(
    (filePath: string, line?: number, recordHistory = true) => {
      if (recordHistory) {
        const currentPath = selectedPathRef.current;
        if (currentPath && currentPath !== filePath) {
          const currentNode = nodesRef.current.find((node) => node.id === currentPath);
          const currentName =
            currentNode?.data.file.name ?? currentPath.split('/').pop() ?? currentPath;
          setJumpHistory((prev) => [
            ...prev.slice(-(MAX_JUMP_HISTORY - 1)),
            { path: currentPath, name: currentName },
          ]);
        }
      }

      if (highlightTimeoutRef.current !== null) {
        window.clearTimeout(highlightTimeoutRef.current);
        highlightTimeoutRef.current = null;
      }

      const isLineJump = line !== undefined;
      highlightedPathRef.current = isLineJump ? filePath : null;

      const targetNode = nodesRef.current.find((node) => node.id === filePath);
      const willAutoExpand = Boolean(targetNode?.data.collapsed);

      setNodes((currentNodes) => applyNavigationTarget(currentNodes, filePath, line));

      if (willAutoExpand) {
        const previousHeight = targetNode?.measured?.height ?? FILE_NODE_METRICS.headerHeight;
        setPendingLayoutUpdate((current) => addHeightChange(current, filePath, previousHeight));
      }

      // A jump to a hidden file moves the focus view there.
      setFocusView((current) =>
        !current || isInFocusView(edges, current.path, filePath)
          ? current
          : { path: filePath, shouldFit: false },
      );

      setSelectedFilePath(filePath);
      focusNonceRef.current += 1;
      setFocusRequest({ path: filePath, line, nonce: focusNonceRef.current });

      if (isLineJump) {
        highlightTimeoutRef.current = window.setTimeout(() => {
          clearLineHighlight();
        }, LINE_HIGHLIGHT_DURATION_MS);
      }
    },
    [clearLineHighlight, edges, setNodes],
  );

  const jumpToLocation = useCallback(
    (filePath: string, line?: number) => {
      navigateToLocation(filePath, line, true);
    },
    [navigateToLocation],
  );

  const jumpBack = useCallback(() => {
    if (jumpHistory.length === 0) return;
    const previous = jumpHistory[jumpHistory.length - 1];
    setJumpHistory((prev) => prev.slice(0, -1));
    navigateToLocation(previous.path, undefined, false);
  }, [jumpHistory, navigateToLocation]);

  const clearSelection = useCallback(() => {
    clearLineHighlight();
    setSelectedFilePath(null);
    setNodes((currentNodes) =>
      currentNodes.map((node) => (node.selected ? { ...node, selected: false } : node)),
    );
  }, [clearLineHighlight, setNodes]);

  const handleGraphSelectionChange = useCallback(
    (filePaths: string[]) => {
      const nextSelected = filePaths[0] ?? null;
      setSelectedFilePath(nextSelected);

      if (highlightedPathRef.current !== null && nextSelected !== highlightedPathRef.current) {
        clearLineHighlight();
      }
    },
    [clearLineHighlight],
  );

  const enterFocusView = useCallback(
    (filePath: string) => {
      const hasConnections = edges.some(
        (edge) => edge.source === filePath || edge.target === filePath,
      );
      if (hasConnections) setFocusView({ path: filePath, shouldFit: true });
    },
    [edges],
  );

  const exitFocusView = useCallback(() => {
    setFocusView(null);
  }, []);

  const clearFocusRequest = useCallback(() => {
    setFocusRequest(null);
  }, []);

  const lastJumpBackName =
    jumpHistory.length > 0 ? jumpHistory[jumpHistory.length - 1].name : null;

  return {
    nodes,
    edges,
    files,
    directoryName,
    loadingSource,
    workspaceId,
    loading,
    loadingProgress,
    error,
    loadSummary,
    autoCollapsedNotice,
    noEdgesNotice,
    undoBanner,
    selectedFilePath,
    areAllCollapsed,
    canExpandAll,
    focusRequest,
    focusView,
    relayoutNonce,
    skipAutoLayout,
    pendingLayoutUpdate,
    canJumpBack: jumpHistory.length > 0,
    lastJumpBackName,
    onNodesChange,
    onEdgesChange,
    loadSampleData,
    openFolder,
    openFolderFromFileList,
    inspectGitHubRepo,
    inspectGitHubRepoFolder,
    downloadGitHubRepo,
    cancelLoading,
    closeWorkspace,
    dismissError,
    reportError: setError,
    dismissAutoCollapsedNotice,
    dismissNoEdgesNotice,
    clearUndoBanner,
    pauseUndoTimer,
    resumeUndoTimer,
    toggleCollapseAll,
    expandAllNodes,
    relayoutNodes,
    relayoutSilently,
    shiftColumnForNode,
    clearPendingLayoutUpdate,
    jumpToLocation,
    jumpBack,
    clearSelection,
    handleGraphSelectionChange,
    clearFocusRequest,
    enterFocusView,
    exitFocusView,
  };
}
