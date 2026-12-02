import { useCallback, useEffect, useRef, useState } from 'react';
import { addEdge, useEdgesState, useNodesState, type Connection, type Edge } from '@xyflow/react';
import type { FileNodeData, FocusRequest, LoadingProgress } from '../domain/types';
import { readDirectory } from '../infrastructure/fileSystem';
import {
  buildFlowGraph,
  relayoutByMeasuredSize,
  type FileFlowNode,
} from '../infrastructure/reactflow/graphAdapter';
import { sampleFiles } from '../infrastructure/sampleWorkspace';

const LINE_HIGHLIGHT_DURATION_MS = 2800;

export function useWorkspace() {
  const [nodes, setNodes, onNodesChange] = useNodesState<FileFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [files, setFiles] = useState<FileNodeData[]>([]);
  const [directoryName, setDirectoryName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState<LoadingProgress | null>(null);
  const [hiddenPaths, setHiddenPaths] = useState<Set<string>>(new Set());
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);

  const focusNonceRef = useRef(0);
  const highlightedPathRef = useRef<string | null>(null);
  const highlightTimeoutRef = useRef<number | null>(null);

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
      if (highlightTimeoutRef.current !== null) {
        window.clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, []);

  const toggleFileCollapsed = useCallback(
    (filePath: string) => {
      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          node.id === filePath
            ? { ...node, data: { ...node.data, collapsed: !node.data.collapsed } }
            : node,
        ),
      );
    },
    [setNodes],
  );

  const loadFiles = useCallback(
    (nextFiles: FileNodeData[], name: string) => {
      clearLineHighlight();
      setLoadingProgress({ phase: 'parsing', current: 0, total: nextFiles.length });
      const graph = buildFlowGraph(nextFiles, toggleFileCollapsed);
      setLoadingProgress({ phase: 'layout', current: nextFiles.length, total: nextFiles.length });
      setFiles(nextFiles);
      setDirectoryName(name);
      setHiddenPaths(new Set());
      setSelectedFilePath(null);
      setFocusRequest(null);
      setNodes(graph.nodes);
      setEdges(graph.edges);
    },
    [clearLineHighlight, setEdges, setNodes, toggleFileCollapsed],
  );

  const loadSampleData = useCallback(() => {
    loadFiles(sampleFiles, 'Sample Project');
  }, [loadFiles]);

  const openFolder = useCallback(async () => {
    if (!('showDirectoryPicker' in window)) {
      alert(
        "Your browser doesn't support the File System Access API. Please use a recent desktop browser like Chrome or Edge.",
      );
      return;
    }

    try {
      const dirHandle = await window.showDirectoryPicker();
      setLoading(true);
      setLoadingProgress({ phase: 'reading', current: 0, total: 0 });

      const loadedFiles = await readDirectory(dirHandle, {
        onProgress: (current, total) => {
          setLoadingProgress({ phase: 'reading', current, total });
        },
      });

      loadFiles(loadedFiles, dirHandle.name);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
      setLoadingProgress(null);
    }
  }, [loadFiles]);

  const toggleFileHidden = useCallback(
    (filePath: string) => {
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
          node.id === filePath ? { ...node, hidden: !(node.hidden ?? false) } : node,
        ),
      );
    },
    [setNodes],
  );

  const relayoutNodes = useCallback(() => {
    setNodes((currentNodes) => relayoutByMeasuredSize(currentNodes));
  }, [setNodes]);

  /**
   * Navigates to a file (and optionally an exact zero-based line). Auto-unhides
   * hidden files, auto-expands collapsed nodes when jumping to a line, selects
   * the node, and highlights the target line briefly.
   */
  const jumpToLocation = useCallback(
    (filePath: string, line?: number) => {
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

      setNodes((currentNodes) =>
        currentNodes.map((node) => {
          const isTarget = node.id === filePath;
          const nextHighlightedLine = isTarget && isLineJump ? line : null;
          const nextCollapsed = isTarget && isLineJump ? false : node.data.collapsed;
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

  const handleConnect = useCallback(
    (connection: Edge | Connection) => {
      setEdges((currentEdges) => addEdge(connection, currentEdges));
    },
    [setEdges],
  );

  const clearFocusRequest = useCallback(() => {
    setFocusRequest(null);
  }, []);

  return {
    nodes,
    edges,
    files,
    directoryName,
    loading,
    loadingProgress,
    hiddenPaths,
    selectedFilePath,
    focusRequest,
    onNodesChange,
    onEdgesChange,
    onConnect: handleConnect,
    loadSampleData,
    openFolder,
    toggleFileHidden,
    relayoutNodes,
    jumpToLocation,
    handleGraphSelectionChange,
    clearFocusRequest,
  };
}
