import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEdgesState, useNodesState } from '@xyflow/react';
import { LARGE_REPO_THRESHOLD } from '../domain/github/githubTreeFilter';
import { buildGitHubQueryString, type GitHubRepoTarget } from '../domain/github/githubUrl';
import type {
  FileNodeData,
  FocusRequest,
  LoadingProgress,
  WorkspaceError,
  WorkspaceLoadSummary,
  WorkspaceSource,
} from '../domain/types';
import { isParentOf } from '../domain/workspace/workspaceTree';
import { readDirectory, readFileList } from '../infrastructure/fileSystem';
import {
  downloadGitHubFiles,
  GitHubLoadError,
  inspectGitHubRepository,
  type GitHubRepoInspection,
} from '../infrastructure/githubRepository';
import {
  buildFlowGraph,
  relayoutByMeasuredSize,
  shiftColumnNodesBelow,
  type DependencyFlowEdge,
  type FileFlowNode,
} from '../infrastructure/reactflow/graphAdapter';
import { FILE_NODE_METRICS } from '../infrastructure/reactflow/nodeMetrics';
import { sampleFiles } from '../infrastructure/sampleWorkspace';
import type { PendingLayoutUpdate } from './useRelayoutOnMeasureChange';

const LINE_HIGHLIGHT_DURATION_MS = 2800;
const UNDO_BANNER_DURATION_MS = 7000;
const MAX_JUMP_HISTORY = 25;

export interface UndoBanner {
  message: string;
  onUndo: () => void;
}

interface JumpHistoryEntry {
  path: string;
  name: string;
  line?: number;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function formatWorkspaceError(caughtError: unknown): WorkspaceError {
  if (caughtError instanceof DOMException) {
    if (caughtError.name === 'NotAllowedError' || caughtError.name === 'SecurityError') {
      return {
        title: 'Folder access was blocked',
        message: 'Your browser did not grant read permission for the selected folder.',
        recoveryHint: 'Retry and allow folder access, or load the Sample Project instead.',
      };
    }
    if (caughtError.name === 'NotFoundError') {
      return {
        title: 'Folder could not be found',
        message: 'The selected folder may have been moved or removed.',
        recoveryHint: 'Choose another folder or load the Sample Project.',
      };
    }
  }

  return {
    title: 'Could not open folder',
    message: 'An unexpected error prevented reading files from this folder.',
    recoveryHint: 'Try choosing another folder or load the Sample Project.',
  };
}

function syncUrlWithGitHubTarget(target: GitHubRepoTarget | null): void {
  try {
    const url = new URL(window.location.href);
    if (target) {
      const query = buildGitHubQueryString(target);
      window.history.replaceState(null, '', `${url.pathname}${query}${url.hash}`);
    } else if (
      url.searchParams.has('repo') ||
      url.searchParams.has('branch') ||
      url.searchParams.has('path')
    ) {
      url.searchParams.delete('repo');
      url.searchParams.delete('branch');
      url.searchParams.delete('path');
      const remaining = url.searchParams.toString();
      window.history.replaceState(
        null,
        '',
        `${url.pathname}${remaining ? `?${remaining}` : ''}${url.hash}`,
      );
    }
  } catch {
    // Ignore history API errors in restricted environments.
  }
}

function formatGitHubError(caughtError: unknown): WorkspaceError {
  if (caughtError instanceof GitHubLoadError) {
    if (caughtError.code === 'not_found') {
      return {
        title: 'Repository not found',
        message: caughtError.message,
        recoveryHint: 'Double-check the owner/repo spelling and ensure the repository is public.',
      };
    }
    if (caughtError.code === 'rate_limited') {
      const resetNote = caughtError.resetAt
        ? ` Rate limit resets around ${new Date(caughtError.resetAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
        : '';
      return {
        title: 'GitHub rate limit reached',
        message: `Unauthenticated GitHub API requests are limited to 60 per hour.${resetNote}`,
        recoveryHint: 'Wait for the limit to reset, or open a local folder instead.',
      };
    }
    if (caughtError.code === 'invalid_branch') {
      return {
        title: 'Branch not found',
        message: caughtError.message,
        recoveryHint: 'Leave the branch field blank to use the repository default branch.',
      };
    }
    if (caughtError.code === 'empty_repo') {
      return {
        title: 'Repository is empty',
        message: caughtError.message,
        recoveryHint: 'Choose a public repository that contains source files.',
      };
    }
    return {
      title: 'Could not reach GitHub',
      message: caughtError.message,
      recoveryHint: 'Check your network connection and try again.',
    };
  }

  return {
    title: 'Could not load GitHub repository',
    message: 'An unexpected error prevented reading files from GitHub.',
    recoveryHint: 'Try again or open a local folder instead.',
  };
}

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
  const [workspaceSource, setWorkspaceSource] = useState<WorkspaceSource | null>(null);
  const [loadingSource, setLoadingSource] = useState<WorkspaceSource | null>(null);
  const [activeGitHubTarget, setActiveGitHubTarget] = useState<GitHubRepoTarget | null>(null);
  const [workspaceId, setWorkspaceId] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState<LoadingProgress | null>(null);
  const [error, setError] = useState<WorkspaceError | null>(null);
  const [loadSummary, setLoadSummary] = useState<WorkspaceLoadSummary | null>(null);
  const [autoCollapsedNotice, setAutoCollapsedNotice] = useState(false);
  const [noEdgesNotice, setNoEdgesNotice] = useState(false);
  const [undoBanner, setUndoBanner] = useState<UndoBanner | null>(null);
  const [hiddenPaths, setHiddenPaths] = useState<Set<string>>(new Set());
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [relayoutNonce, setRelayoutNonce] = useState(0);
  const [pendingLayoutUpdate, setPendingLayoutUpdate] = useState<PendingLayoutUpdate>(null);
  const [jumpHistory, setJumpHistory] = useState<JumpHistoryEntry[]>([]);

  const focusNonceRef = useRef(0);
  const layoutTokenRef = useRef(0);
  const highlightedPathRef = useRef<string | null>(null);
  const highlightTimeoutRef = useRef<number | null>(null);
  const undoTimeoutRef = useRef<number | null>(null);
  const undoPausedRef = useRef(false);
  const loadAbortRef = useRef<AbortController | null>(null);
  const selectedPathRef = useRef<string | null>(null);
  const nodesRef = useRef<FileFlowNode[]>(nodes);

  useEffect(() => {
    selectedPathRef.current = selectedFilePath;
  }, [selectedFilePath]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  const supportsDirectoryPicker =
    typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  const scheduleUndoDismiss = useCallback(() => {
    if (undoTimeoutRef.current !== null) {
      window.clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = null;
    }
    if (undoPausedRef.current) return;
    undoTimeoutRef.current = window.setTimeout(() => {
      setUndoBanner(null);
      undoTimeoutRef.current = null;
    }, UNDO_BANNER_DURATION_MS);
  }, []);

  const clearUndoBanner = useCallback(() => {
    undoPausedRef.current = false;
    if (undoTimeoutRef.current !== null) {
      window.clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = null;
    }
    setUndoBanner(null);
  }, []);

  const pauseUndoTimer = useCallback(() => {
    undoPausedRef.current = true;
    if (undoTimeoutRef.current !== null) {
      window.clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = null;
    }
  }, []);

  const resumeUndoTimer = useCallback(() => {
    undoPausedRef.current = false;
    scheduleUndoDismiss();
  }, [scheduleUndoDismiss]);

  const showUndoBanner = useCallback(
    (message: string, onUndo: () => void) => {
      undoPausedRef.current = false;
      setUndoBanner({
        message,
        onUndo: () => {
          onUndo();
          clearUndoBanner();
        },
      });
      scheduleUndoDismiss();
    },
    [clearUndoBanner, scheduleUndoDismiss],
  );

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
    return () => {
      loadAbortRef.current?.abort();
      if (highlightTimeoutRef.current !== null) {
        window.clearTimeout(highlightTimeoutRef.current);
      }
      if (undoTimeoutRef.current !== null) {
        window.clearTimeout(undoTimeoutRef.current);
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

      layoutTokenRef.current += 1;
      setPendingLayoutUpdate({
        kind: 'single',
        nodeId: filePath,
        previousHeight,
        token: layoutTokenRef.current,
      });
    },
    [setNodes],
  );

  const hideFileFromCard = useCallback(
    (filePath: string) => {
      const targetNode = nodesRef.current.find((node) => node.id === filePath);
      const fileName = targetNode?.data.file.name ?? filePath.split('/').pop() ?? filePath;
      const wasSelected = selectedPathRef.current === filePath;

      setHiddenPaths((current) => {
        const next = new Set(current);
        next.add(filePath);
        return next;
      });
      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          node.id === filePath ? { ...node, hidden: true, selected: false } : node,
        ),
      );
      if (wasSelected) {
        setSelectedFilePath(null);
      }

      showUndoBanner(`Hid "${fileName}"`, () => {
        setHiddenPaths((current) => {
          const next = new Set(current);
          next.delete(filePath);
          return next;
        });
        setNodes((currentNodes) =>
          currentNodes.map((node) =>
            node.id === filePath
              ? { ...node, hidden: false, selected: wasSelected ? true : node.selected }
              : node,
          ),
        );
        if (wasSelected) {
          setSelectedFilePath(filePath);
        }
      });
    },
    [setNodes, showUndoBanner],
  );

  const clearPendingLayoutUpdate = useCallback(() => {
    setPendingLayoutUpdate(null);
  }, []);

  const shiftColumnForNode = useCallback(
    (nodeId: string, heightDelta: number) => {
      setNodes((currentNodes) => shiftColumnNodesBelow(currentNodes, nodeId, heightDelta));
    },
    [setNodes],
  );

  const loadFiles = useCallback(
    async (
      nextFiles: FileNodeData[],
      name: string,
      summary: WorkspaceLoadSummary | null = null,
      source: WorkspaceSource = 'local',
      githubTarget: GitHubRepoTarget | null = null,
    ) => {
      clearLineHighlight();
      clearUndoBanner();
      setError(null);
      setLoadingProgress({ phase: 'parsing', current: 0, total: nextFiles.length });
      await nextFrame();

      const graph = buildFlowGraph(nextFiles, toggleFileCollapsed, hideFileFromCard);
      setLoadingProgress({
        phase: 'layout',
        current: nextFiles.length,
        total: nextFiles.length,
      });
      await nextFrame();

      setFiles(nextFiles);
      setDirectoryName(name);
      setWorkspaceSource(source);
      setActiveGitHubTarget(githubTarget);
      syncUrlWithGitHubTarget(githubTarget);
      setLoadSummary(summary);
      setAutoCollapsedNotice(graph.autoCollapsed);
      setNoEdgesNotice(nextFiles.length > 1 && graph.edges.length === 0);
      setWorkspaceId((current) => current + 1);
      setHiddenPaths(new Set());
      setSelectedFilePath(null);
      setFocusRequest(null);
      setJumpHistory([]);
      setPendingLayoutUpdate(null);
      setNodes(graph.nodes);
      setEdges(graph.edges);
    },
    [clearLineHighlight, clearUndoBanner, hideFileFromCard, setEdges, setNodes, toggleFileCollapsed],
  );

  const loadSampleData = useCallback(async (): Promise<number> => {
    setLoadingSource('sample');
    setLoading(true);
    try {
      await loadFiles(sampleFiles, 'Sample Project', null, 'sample', null);
      return sampleFiles.length;
    } finally {
      setLoading(false);
      setLoadingSource(null);
      setLoadingProgress(null);
    }
  }, [loadFiles]);

  const cancelLoading = useCallback(() => {
    loadAbortRef.current?.abort();
  }, []);

  const openFolder = useCallback(async (): Promise<
    { status: 'opened'; fileCount: number } | { status: 'cancelled' | 'fallback' }
  > => {
    if (!supportsDirectoryPicker) {
      return { status: 'fallback' };
    }

    const controller = new AbortController();
    loadAbortRef.current?.abort();
    loadAbortRef.current = controller;

    try {
      const dirHandle = await window.showDirectoryPicker();
      setError(null);
      setLoadingSource('local');
      setLoading(true);
      setLoadingProgress({ phase: 'reading', current: 0, total: 0 });

      const { files: loadedFiles, summary } = await readDirectory(dirHandle, {
        signal: controller.signal,
        onProgress: (current, total) => {
          setLoadingProgress({ phase: 'reading', current, total });
        },
      });

      await loadFiles(loadedFiles, dirHandle.name, summary, 'local', null);
      return { status: 'opened', fileCount: loadedFiles.length };
    } catch (caughtError) {
      if (isAbortError(caughtError)) {
        return { status: 'cancelled' };
      }
      setError(formatWorkspaceError(caughtError));
      return { status: 'cancelled' };
    } finally {
      if (loadAbortRef.current === controller) {
        loadAbortRef.current = null;
      }
      setLoading(false);
      setLoadingSource(null);
      setLoadingProgress(null);
    }
  }, [loadFiles, supportsDirectoryPicker]);

  const openFolderFromFileList = useCallback(
    async (fileList: FileList | null): Promise<number | null> => {
      if (!fileList || fileList.length === 0) return null;

      const controller = new AbortController();
      loadAbortRef.current?.abort();
      loadAbortRef.current = controller;

      try {
        setError(null);
        setLoadingSource('local');
        setLoading(true);
        setLoadingProgress({ phase: 'reading', current: 0, total: fileList.length });

        const { directoryName: name, files: loadedFiles, summary } = await readFileList(fileList, {
          signal: controller.signal,
          onProgress: (current, total) => {
            setLoadingProgress({ phase: 'reading', current, total });
          },
        });

        await loadFiles(loadedFiles, name, summary, 'local', null);
        return loadedFiles.length;
      } catch (caughtError) {
        if (!isAbortError(caughtError)) {
          setError(formatWorkspaceError(caughtError));
        }
        return null;
      } finally {
        if (loadAbortRef.current === controller) {
          loadAbortRef.current = null;
        }
        setLoading(false);
        setLoadingSource(null);
        setLoadingProgress(null);
      }
    },
    [loadFiles],
  );

  const inspectGitHubRepo = useCallback(
    async (
      target: GitHubRepoTarget,
      options: { showGlobalError?: boolean } = {},
    ): Promise<InspectGitHubOutcome> => {
      const controller = new AbortController();
      loadAbortRef.current?.abort();
      loadAbortRef.current = controller;

      try {
        const inspection = await inspectGitHubRepository(target, { signal: controller.signal });
        if (inspection.matched.length > LARGE_REPO_THRESHOLD || inspection.truncated) {
          return { status: 'needs_narrowing', inspection };
        }
        return { status: 'ready', inspection };
      } catch (caughtError) {
        if (isAbortError(caughtError)) {
          return { status: 'cancelled' };
        }
        const formatted = formatGitHubError(caughtError);
        if (options.showGlobalError) {
          setError(formatted);
        }
        return { status: 'error', error: formatted };
      } finally {
        if (loadAbortRef.current === controller) {
          loadAbortRef.current = null;
        }
      }
    },
    [],
  );

  const downloadGitHubRepo = useCallback(
    async (
      inspection: GitHubRepoInspection,
      options: { subpath?: string; maxFiles?: number } = {},
    ): Promise<{ status: 'opened'; fileCount: number } | { status: 'cancelled' }> => {
      const controller = new AbortController();
      loadAbortRef.current?.abort();
      loadAbortRef.current = controller;

      try {
        setError(null);
        setLoadingSource('github');
        setLoading(true);
        setLoadingProgress({ phase: 'reading', current: 0, total: 0 });

        const { files: loadedFiles, summary, displayName, resolvedTarget } =
          await downloadGitHubFiles(inspection, {
            subpath: options.subpath,
            maxFiles: options.maxFiles,
            signal: controller.signal,
            onProgress: (current, total) => {
              setLoadingProgress({ phase: 'reading', current, total });
            },
          });

        await loadFiles(loadedFiles, displayName, summary, 'github', resolvedTarget);
        return { status: 'opened', fileCount: loadedFiles.length };
      } catch (caughtError) {
        if (isAbortError(caughtError)) {
          return { status: 'cancelled' };
        }
        setError(formatGitHubError(caughtError));
        return { status: 'cancelled' };
      } finally {
        if (loadAbortRef.current === controller) {
          loadAbortRef.current = null;
        }
        setLoading(false);
        setLoadingSource(null);
        setLoadingProgress(null);
      }
    },
    [loadFiles],
  );

  const closeWorkspace = useCallback(
    (onRestored?: (fileCount: number) => void) => {
      const snapshot = {
        files,
        directoryName,
        workspaceSource,
        activeGitHubTarget,
        loadSummary,
        hiddenPaths: new Set(hiddenPaths),
        selectedFilePath,
        nodes,
        edges,
        autoCollapsedNotice,
        noEdgesNotice,
      };

      clearLineHighlight();
      setFiles([]);
      setDirectoryName(null);
      setWorkspaceSource(null);
      setActiveGitHubTarget(null);
      syncUrlWithGitHubTarget(null);
      setLoadSummary(null);
      setAutoCollapsedNotice(false);
      setNoEdgesNotice(false);
      setError(null);
      setHiddenPaths(new Set());
      setSelectedFilePath(null);
      setFocusRequest(null);
      setJumpHistory([]);
      setPendingLayoutUpdate(null);
      setNodes([]);
      setEdges([]);
      setWorkspaceId((current) => current + 1);

      if (snapshot.directoryName) {
        showUndoBanner(`Closed "${snapshot.directoryName}"`, () => {
          setFiles(snapshot.files);
          setDirectoryName(snapshot.directoryName);
          setWorkspaceSource(snapshot.workspaceSource);
          setActiveGitHubTarget(snapshot.activeGitHubTarget);
          syncUrlWithGitHubTarget(snapshot.activeGitHubTarget);
          setLoadSummary(snapshot.loadSummary);
          setHiddenPaths(snapshot.hiddenPaths);
          setSelectedFilePath(snapshot.selectedFilePath);
          setAutoCollapsedNotice(snapshot.autoCollapsedNotice);
          setNoEdgesNotice(snapshot.noEdgesNotice);
          setNodes(snapshot.nodes);
          setEdges(snapshot.edges);
          setWorkspaceId((current) => current + 1);
          onRestored?.(snapshot.files.length);
        });
      }
    },
    [
      activeGitHubTarget,
      autoCollapsedNotice,
      clearLineHighlight,
      directoryName,
      edges,
      files,
      hiddenPaths,
      loadSummary,
      noEdgesNotice,
      nodes,
      selectedFilePath,
      setEdges,
      setNodes,
      showUndoBanner,
      workspaceSource,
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

  const toggleFileHidden = useCallback(
    (filePath: string) => {
      const willHide = !hiddenPaths.has(filePath);
      const targetNode = nodesRef.current.find((node) => node.id === filePath);
      const fileName = targetNode?.data.file.name ?? filePath.split('/').pop() ?? filePath;
      const wasSelected = selectedPathRef.current === filePath;

      setHiddenPaths((current) => {
        const next = new Set(current);
        if (next.has(filePath)) {
          next.delete(filePath);
        } else {
          next.add(filePath);
        }
        return next;
      });

      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          node.id === filePath
            ? { ...node, hidden: willHide, selected: willHide ? false : node.selected }
            : node,
        ),
      );

      if (willHide && wasSelected) {
        setSelectedFilePath(null);
      }

      if (willHide) {
        showUndoBanner(`Hid "${fileName}"`, () => {
          setHiddenPaths((current) => {
            const next = new Set(current);
            next.delete(filePath);
            return next;
          });
          setNodes((currentNodes) =>
            currentNodes.map((node) =>
              node.id === filePath
                ? { ...node, hidden: false, selected: wasSelected ? true : node.selected }
                : node,
            ),
          );
          if (wasSelected) {
            setSelectedFilePath(filePath);
          }
        });
      }
    },
    [hiddenPaths, setNodes, showUndoBanner],
  );

  const toggleFolderHidden = useCallback(
    (folderPath: string) => {
      const folderFiles = files
        .filter((file) => isParentOf(folderPath, file.path))
        .map((file) => file.path);
      if (folderFiles.length === 0) return;

      const allCurrentlyHidden = folderFiles.every((path) => hiddenPaths.has(path));
      const targetHidden = !allCurrentlyHidden;
      const previousHidden = new Set(hiddenPaths);
      const previousSelected = selectedPathRef.current;

      setHiddenPaths((current) => {
        const next = new Set(current);
        for (const path of folderFiles) {
          if (targetHidden) next.add(path);
          else next.delete(path);
        }
        return next;
      });

      const targetSet = new Set(folderFiles);
      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          targetSet.has(node.id)
            ? { ...node, hidden: targetHidden, selected: targetHidden ? false : node.selected }
            : node,
        ),
      );

      const clearedSelection = Boolean(
        targetHidden && previousSelected && targetSet.has(previousSelected),
      );
      if (clearedSelection) {
        setSelectedFilePath(null);
      }

      if (targetHidden) {
        const folderName = folderPath.split('/').filter(Boolean).pop() ?? folderPath;
        showUndoBanner(`Hid folder "${folderName}"`, () => {
          setHiddenPaths((current) => {
            const next = new Set(current);
            for (const path of folderFiles) {
              if (previousHidden.has(path)) next.add(path);
              else next.delete(path);
            }
            return next;
          });
          setNodes((currentNodes) =>
            currentNodes.map((node) =>
              targetSet.has(node.id)
                ? {
                    ...node,
                    hidden: previousHidden.has(node.id),
                    selected:
                      clearedSelection && node.id === previousSelected ? true : node.selected,
                  }
                : node,
            ),
          );
          if (clearedSelection && previousSelected) {
            setSelectedFilePath(previousSelected);
          }
        });
      }
    },
    [files, hiddenPaths, setNodes, showUndoBanner],
  );

  const showAllHidden = useCallback(() => {
    setHiddenPaths(new Set());
    setNodes((currentNodes) =>
      currentNodes.map((node) => (node.hidden ? { ...node, hidden: false } : node)),
    );
  }, [setNodes]);

  const areAllCollapsed = useMemo(
    () => nodes.length > 0 && nodes.every((node) => node.data.collapsed),
    [nodes],
  );

  const toggleCollapseAll = useCallback(() => {
    const shouldExpand = nodes.length > 0 && nodes.every((node) => node.data.collapsed);
    const previousPositions = new Map(nodes.map((node) => [node.id, { ...node.position }]));
    const previousCollapsed = new Map(nodes.map((node) => [node.id, node.data.collapsed]));
    const previousAutoCollapsed = autoCollapsedNotice;

    if (shouldExpand) {
      setAutoCollapsedNotice(false);
    }

    setNodes((currentNodes) =>
      currentNodes.map((node) => ({
        ...node,
        data: { ...node.data, collapsed: !shouldExpand },
      })),
    );

    layoutTokenRef.current += 1;
    setPendingLayoutUpdate({ kind: 'all', token: layoutTokenRef.current });

    if (nodes.length > 0) {
      showUndoBanner(shouldExpand ? 'Expanded all nodes' : 'Collapsed all nodes', () => {
        setPendingLayoutUpdate(null);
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
  }, [autoCollapsedNotice, nodes, setNodes, showUndoBanner]);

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
          const currentName = currentNode?.data.file.name ?? currentPath.split('/').pop() ?? currentPath;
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

      setHiddenPaths((current) => {
        if (!current.has(filePath)) return current;
        const next = new Set(current);
        next.delete(filePath);
        return next;
      });

      const isLineJump = line !== undefined;
      highlightedPathRef.current = isLineJump ? filePath : null;

      const targetNode = nodesRef.current.find((node) => node.id === filePath);
      const willAutoExpand = Boolean(targetNode?.data.collapsed);

      setNodes((currentNodes) =>
        currentNodes.map((node) => {
          const isTarget = node.id === filePath;
          const nextHighlightedLine = isTarget && isLineJump ? line : null;
          const nextCollapsed = isTarget ? false : node.data.collapsed;
          const nextHidden = isTarget ? false : node.hidden;

          return {
            ...node,
            hidden: nextHidden,
            selected: isTarget,
            data: {
              ...node.data,
              collapsed: nextCollapsed,
              highlightedLine: nextHighlightedLine,
            },
          };
        }),
      );

      if (willAutoExpand) {
        layoutTokenRef.current += 1;
        setPendingLayoutUpdate({
          kind: 'single',
          nodeId: filePath,
          previousHeight: targetNode?.measured?.height ?? FILE_NODE_METRICS.headerHeight,
          token: layoutTokenRef.current,
        });
      }

      setSelectedFilePath(filePath);
      focusNonceRef.current += 1;
      setFocusRequest({ path: filePath, line, nonce: focusNonceRef.current });

      if (isLineJump) {
        highlightTimeoutRef.current = window.setTimeout(() => {
          clearLineHighlight();
        }, LINE_HIGHLIGHT_DURATION_MS);
      }
    },
    [clearLineHighlight, setNodes],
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
    navigateToLocation(previous.path, previous.line, false);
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
    workspaceSource,
    loadingSource,
    workspaceId,
    loading,
    loadingProgress,
    error,
    loadSummary,
    autoCollapsedNotice,
    noEdgesNotice,
    undoBanner,
    supportsDirectoryPicker,
    hiddenPaths,
    selectedFilePath,
    areAllCollapsed,
    focusRequest,
    relayoutNonce,
    pendingLayoutUpdate,
    canJumpBack: jumpHistory.length > 0,
    lastJumpBackName,
    onNodesChange,
    onEdgesChange,
    loadSampleData,
    openFolder,
    openFolderFromFileList,
    inspectGitHubRepo,
    downloadGitHubRepo,
    cancelLoading,
    closeWorkspace,
    dismissError,
    dismissAutoCollapsedNotice,
    dismissNoEdgesNotice,
    clearUndoBanner,
    pauseUndoTimer,
    resumeUndoTimer,
    toggleFileHidden,
    toggleFolderHidden,
    showAllHidden,
    toggleCollapseAll,
    relayoutNodes,
    relayoutSilently,
    shiftColumnForNode,
    clearPendingLayoutUpdate,
    jumpToLocation,
    jumpBack,
    clearSelection,
    handleGraphSelectionChange,
    clearFocusRequest,
  };
}
