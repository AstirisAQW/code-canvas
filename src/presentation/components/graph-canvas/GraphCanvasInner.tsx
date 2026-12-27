import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type RefObject } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
  type OnEdgesChange,
  type OnNodesChange,
  type OnSelectionChangeParams,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Focus,
  Info,
  Layers,
  RotateCcw,
  X,
} from 'lucide-react';
import { useAutoLayoutOnMeasure } from '../../../application/useAutoLayoutOnMeasure';
import { useFocusNode } from '../../../application/useFocusNode';
import { useReducedMotion } from '../../../application/useReducedMotion';
import {
  useRelayoutOnMeasureChange,
  type PendingLayoutUpdate,
} from '../../../application/useRelayoutOnMeasureChange';
import { useSyntaxTheme } from '../../../application/useSyntaxTheme';
import type { UndoBanner } from '../../../application/useWorkspace';
import type {
  FocusRequest,
  FocusView,
  LoadingProgress,
  WorkspaceError,
  WorkspaceLoadSummary,
  WorkspaceSource,
} from '../../../domain/types';
import {
  applyNodeDimming,
  buildFocusView,
  styleFocusEdges,
  type DependencyFlowEdge,
  type FileFlowNode,
} from '../../../infrastructure/reactflow/graphAdapter';
import { exportMapPng } from '../../../infrastructure/exportPng';
import { cn } from '../../theme/cn';
import { getZoomActivationKey } from '../../theme/shortcuts';
import { EmptyState } from '../EmptyState';
import { FileNode } from '../file-node/FileNode';
import { CanvasToolbar } from './CanvasToolbar';

const nodeTypes = { fileNode: FileNode };

interface ConnectedJumpItem {
  id: string;
  filePath: string;
  fileName: string;
  line: number;
}

function TraceConnectionList({
  title,
  headingClass,
  items,
  isLight,
  className,
  onJumpToLocation,
}: {
  title: string;
  headingClass: string;
  items: ConnectedJumpItem[];
  isLight: boolean;
  className?: string;
  onJumpToLocation: (filePath: string, line?: number) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div className={className}>
      <p className={cn('mb-1.5 text-[11px] font-semibold uppercase tracking-wider', headingClass)}>
        {title} ({items.length})
      </p>
      <ul role="list" className="space-y-0.5">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onJumpToLocation(item.filePath, item.line)}
              className={cn(
                'flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                isLight ? 'hover:bg-neutral-100' : 'hover:bg-white/10',
              )}
            >
              <span className="truncate">{item.fileName}</span>
              <span
                className={cn(
                  'shrink-0 tabular-nums',
                  isLight ? 'text-neutral-600' : 'text-neutral-400',
                )}
              >
                :{item.line + 1}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NoticeBox({
  isLight,
  dismissLabel,
  onDismiss,
  children,
  ...boxProps
}: ComponentProps<'div'> & { isLight: boolean; dismissLabel: string; onDismiss: () => void }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'pointer-events-auto flex items-center gap-3 rounded-lg border px-3.5 py-2 text-xs shadow-xl',
        isLight
          ? 'border-neutral-200 bg-white text-neutral-800'
          : 'border-neutral-700 bg-[#181818] text-neutral-200',
      )}
      {...boxProps}
    >
      {children}
      <button
        type="button"
        onClick={onDismiss}
        aria-label={dismissLabel}
        className="rounded p-1 opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export interface GraphCanvasInnerProps {
  canvasRef: RefObject<HTMLElement | null>;
  nodes: FileFlowNode[];
  edges: DependencyFlowEdge[];
  onNodesChange: OnNodesChange<FileFlowNode>;
  onEdgesChange: OnEdgesChange<DependencyFlowEdge>;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  isLegendOpen: boolean;
  onToggleLegend: () => void;
  onCloseLegend: () => void;
  isTraceDrawerOpen: boolean;
  onToggleTraceDrawer: () => void;
  loading: boolean;
  loadingSource: WorkspaceSource | null;
  loadingProgress: LoadingProgress | null;
  error: WorkspaceError | null;
  onDismissError: () => void;
  onError: (error: WorkspaceError) => void;
  undoBanner: UndoBanner | null;
  onDismissUndo: () => void;
  onPauseUndoTimer: () => void;
  onResumeUndoTimer: () => void;
  autoCollapsedNotice: boolean;
  onDismissAutoCollapsed: () => void;
  noEdgesNotice: boolean;
  onDismissNoEdgesNotice: () => void;
  directoryName: string | null;
  fileCount: number;
  loadSummary: WorkspaceLoadSummary | null;
  onOpenFolder: () => void;
  onOpenGitHub: () => void;
  onLoadSample: () => void;
  onCancelLoading: () => void;
  onJumpToLocation: (filePath: string, line?: number) => void;
  canJumpBack: boolean;
  lastJumpBackName: string | null;
  onJumpBack: () => void;
  onClearSelection: () => void;
  focusRequest: FocusRequest | null;
  onFocusComplete: () => void;
  focusView: FocusView | null;
  onEnterFocusView: (filePath: string) => void;
  onExitFocusView: () => void;
  selectedFilePath: string | null;
  onSelectionChange: (filePaths: string[]) => void;
  relayoutNonce: number;
  skipAutoLayout: boolean;
  pendingLayoutUpdate: PendingLayoutUpdate;
  onRelayout: () => void;
  onRelayoutSilently: () => void;
  onShiftColumnForNode: (nodeId: string, heightDelta: number) => void;
  onClearPendingLayoutUpdate: () => void;
  areAllCollapsed: boolean;
  canExpandAll: boolean;
  onToggleCollapseAll: () => void;
  onExpandAll: () => void;
  canSearch: boolean;
  onOpenSearch: () => void;
}

export function GraphCanvasInner({
  canvasRef,
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  isSidebarOpen,
  onToggleSidebar,
  isLegendOpen,
  onToggleLegend,
  onCloseLegend,
  isTraceDrawerOpen,
  onToggleTraceDrawer,
  loading,
  loadingSource,
  loadingProgress,
  error,
  onDismissError,
  onError,
  undoBanner,
  onDismissUndo,
  onPauseUndoTimer,
  onResumeUndoTimer,
  autoCollapsedNotice,
  onDismissAutoCollapsed,
  noEdgesNotice,
  onDismissNoEdgesNotice,
  directoryName,
  fileCount,
  loadSummary,
  onOpenFolder,
  onOpenGitHub,
  onLoadSample,
  onCancelLoading,
  onJumpToLocation,
  canJumpBack,
  lastJumpBackName,
  onJumpBack,
  onClearSelection,
  focusRequest,
  onFocusComplete,
  focusView: requestedFocusView,
  onEnterFocusView,
  onExitFocusView,
  selectedFilePath,
  onSelectionChange,
  relayoutNonce,
  skipAutoLayout,
  pendingLayoutUpdate,
  onRelayout,
  onRelayoutSilently,
  onShiftColumnForNode,
  onClearPendingLayoutUpdate,
  areAllCollapsed,
  canExpandAll,
  onToggleCollapseAll,
  onExpandAll,
  canSearch,
  onOpenSearch,
}: GraphCanvasInnerProps) {
  const { themeName, graphColors } = useSyntaxTheme();
  const { fitView, getNodesBounds, getViewport, setViewport } = useReactFlow();
  const viewportBeforeFocus = useRef<Viewport | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  // The focus view hides cards, so it must wait until all cards are measured and placed once.
  const [isMapPlaced, setIsMapPlaced] = useState(skipAutoLayout);
  const focusView = isMapPlaced ? requestedFocusView : null;
  const nodesInitialized = useNodesInitialized();
  const reducedMotion = useReducedMotion();
  const isLight = themeName === 'light';

  useFocusNode(focusRequest, onFocusComplete);
  const layoutAndFit = useCallback(() => {
    onRelayoutSilently();
    window.requestAnimationFrame(() => {
      void fitView({ padding: 0.15 });
      window.requestAnimationFrame(() => setIsMapPlaced(true));
    });
  }, [fitView, onRelayoutSilently]);
  useAutoLayoutOnMeasure(nodes.length, layoutAndFit, skipAutoLayout);
  useRelayoutOnMeasureChange(
    pendingLayoutUpdate,
    nodes,
    onShiftColumnForNode,
    onRelayoutSilently,
    onClearPendingLayoutUpdate,
  );

  useEffect(() => {
    if (relayoutNonce === 0) return;
    const frameId = window.requestAnimationFrame(() => {
      fitView({ duration: reducedMotion ? 0 : 300, padding: 0.15 });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [fitView, reducedMotion, relayoutNonce]);

  useEffect(() => {
    if (!focusView) {
      if (viewportBeforeFocus.current) void setViewport(viewportBeforeFocus.current);
      viewportBeforeFocus.current = null;
      return;
    }
    viewportBeforeFocus.current ??= getViewport();
    // No animation: the cards have new places, so the old view shows an empty area.
    if (focusView.shouldFit) void fitView({ padding: 0.15, maxZoom: 1 });
  }, [fitView, focusView, getViewport, setViewport]);

  const focusPath = focusView?.path ?? null;
  const visibleMap = useMemo(
    () =>
      focusPath ? buildFocusView(nodes, edges, focusPath) : { nodes, edges, visibleNodes: nodes },
    [edges, focusPath, nodes],
  );
  const { edges: styledEdges, connectedIds } = useMemo(
    () => styleFocusEdges(visibleMap.edges, focusPath ?? selectedFilePath, graphColors),
    [focusPath, graphColors, selectedFilePath, visibleMap.edges],
  );
  const styledNodes = useMemo(
    () => (focusPath ? visibleMap.nodes : applyNodeDimming(visibleMap.nodes, connectedIds)),
    [connectedIds, focusPath, visibleMap.nodes],
  );

  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );

  const selectedNode = useMemo(
    () => (selectedFilePath ? nodeById.get(selectedFilePath) ?? null : null),
    [nodeById, selectedFilePath],
  );

  const connectedNeighbors = useMemo<{
    outgoing: ConnectedJumpItem[];
    incoming: ConnectedJumpItem[];
  }>(() => {
    if (!selectedFilePath) return { outgoing: [], incoming: [] };
    const outgoing: ConnectedJumpItem[] = [];
    const incoming: ConnectedJumpItem[] = [];

    for (const edge of edges) {
      if (edge.source === selectedFilePath) {
        const targetNode = nodeById.get(edge.target);
        outgoing.push({
          id: edge.id,
          filePath: edge.target,
          fileName: targetNode?.data.file.name ?? edge.target,
          line: edge.data?.targetLine ?? 0,
        });
      } else if (edge.target === selectedFilePath) {
        const sourceNode = nodeById.get(edge.source);
        incoming.push({
          id: edge.id,
          filePath: edge.source,
          fileName: sourceNode?.data.file.name ?? edge.source,
          line: edge.data?.sourceLine ?? 0,
        });
      }
    }

    return { outgoing, incoming };
  }, [edges, nodeById, selectedFilePath]);

  const handleSelectionChange = useCallback(
    ({ nodes: selectedNodes }: OnSelectionChangeParams) => {
      onSelectionChange(selectedNodes.map((node) => node.id));
    },
    [onSelectionChange],
  );

  // While cards are being placed, the map size is not final and the image would be cut off.
  const isLayoutSettled = nodesInitialized && pendingLayoutUpdate === null;

  const handleExport = async () => {
    if (!canvasRef.current || !directoryName) return;
    setIsExporting(true);
    try {
      await exportMapPng(canvasRef.current, {
        bounds: getNodesBounds(visibleMap.visibleNodes),
        cardCount: visibleMap.visibleNodes.length,
        background: graphColors.canvasBackground,
        workspaceName: focusPath
          ? `${directoryName}-${focusPath.split('/').pop()}`
          : directoryName,
      });
    } catch {
      onError({
        title: 'Could not export the map',
        message: 'The browser could not turn this map into an image.',
        recoveryHint: 'Collapse the cards and try again. Smaller maps need less memory.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const accentLinkClass = isLight
    ? 'text-blue-700 hover:bg-blue-50'
    : 'text-blue-400 hover:bg-blue-500/15';

  // "Expand all" would also change the hidden cards.
  const showAutoCollapsedNotice = autoCollapsedNotice && !focusView;
  const hasTopNotices = Boolean(error || undoBanner || showAutoCollapsedNotice || noEdgesNotice);
  const totalConnections =
    connectedNeighbors.outgoing.length + connectedNeighbors.incoming.length;

  return (
    <main
      ref={canvasRef}
      tabIndex={-1}
      aria-label="Code dependency graph canvas"
      className="relative min-w-0 flex-1 overflow-hidden focus:outline-none"
      style={{ backgroundColor: graphColors.canvasBackground }}
    >
      {directoryName && fileCount > 0 && (
        <h1 className="sr-only">Code Canvas — {directoryName}</h1>
      )}

      <ReactFlow
        nodes={styledNodes}
        edges={styledEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onSelectionChange={handleSelectionChange}
        onEdgeClick={(_, edge) => {
          if (selectedFilePath === edge.target) {
            onJumpToLocation(edge.source, edge.data?.sourceLine);
          } else {
            onJumpToLocation(edge.target, edge.data?.targetLine);
          }
        }}
        nodesConnectable={false}
        // Enter does nothing on a line. The trace drawer lists the same lines for the keyboard.
        edgesFocusable={false}
        nodesDraggable={!focusView}
        deleteKeyCode={null}
        onlyRenderVisibleElements={isLayoutSettled && !isExporting}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.02}
        maxZoom={2}
        defaultViewport={{ x: 0, y: 0, zoom: 0.5 }}
        colorMode={themeName}
        panOnScroll
        zoomActivationKeyCode={getZoomActivationKey()}
        style={{ backgroundColor: graphColors.canvasBackground }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={2}
          color={graphColors.dotColor}
        />

        <Controls
          showInteractive={false}
          className="border"
          style={{
            borderColor: graphColors.controlsBorder,
          }}
        />

        <MiniMap
          nodeColor={graphColors.minimapNode}
          maskColor={graphColors.minimapMask}
          className="hidden overflow-hidden rounded-lg border shadow-lg lg:block"
          style={{
            backgroundColor: graphColors.controlsBackground,
            borderColor: graphColors.controlsBorder,
          }}
        />

        <CanvasToolbar
          graphColors={graphColors}
          isLight={isLight}
          isSidebarOpen={isSidebarOpen}
          isLegendOpen={isLegendOpen}
          directoryName={directoryName}
          fileCount={fileCount}
          canSearch={canSearch}
          areAllCollapsed={areAllCollapsed}
          canExpandAll={canExpandAll}
          isFocusView={focusView !== null}
          isExporting={isExporting}
          canExport={isLayoutSettled && !isExporting}
          onToggleSidebar={onToggleSidebar}
          onToggleLegend={onToggleLegend}
          onCloseLegend={onCloseLegend}
          onRelayout={onRelayout}
          onToggleCollapseAll={onToggleCollapseAll}
          onExitFocusView={onExitFocusView}
          onExport={() => {
            void handleExport();
          }}
          onOpenSearch={onOpenSearch}
        />
      </ReactFlow>

      {hasTopNotices && (
        <div className="pointer-events-none absolute top-18 right-4 left-4 z-20 flex flex-col items-center gap-2">
          {error && (
            <div
              role="alert"
              className={cn(
                'pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-lg border px-4 py-3 text-xs shadow-xl',
                isLight
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-red-900/70 bg-[#1f1212] text-red-100',
              )}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{error.title}</p>
                <p className="mt-0.5 leading-relaxed opacity-90">{error.message}</p>
                {error.recoveryHint && <p className="mt-1 opacity-80">{error.recoveryHint}</p>}
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenFolder}
                    className={cn(
                      'rounded border px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                      isLight
                        ? 'border-red-300 bg-white text-red-900 hover:bg-red-100'
                        : 'border-red-800 bg-red-950/60 text-red-100 hover:bg-red-900/60',
                    )}
                  >
                    Open Folder
                  </button>
                  <button
                    type="button"
                    onClick={onOpenGitHub}
                    className={cn(
                      'rounded border px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                      isLight
                        ? 'border-red-300 bg-white text-red-900 hover:bg-red-100'
                        : 'border-red-800 bg-red-950/60 text-red-100 hover:bg-red-900/60',
                    )}
                  >
                    Open GitHub
                  </button>
                  <button
                    type="button"
                    onClick={onLoadSample}
                    className={cn(
                      'rounded px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                      accentLinkClass,
                    )}
                  >
                    Load Sample
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error"
                className="rounded p-1 opacity-75 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {undoBanner && (
            <NoticeBox
              isLight={isLight}
              dismissLabel="Dismiss notice"
              onDismiss={onDismissUndo}
              onMouseEnter={onPauseUndoTimer}
              onMouseLeave={onResumeUndoTimer}
              onFocusCapture={onPauseUndoTimer}
              onBlurCapture={onResumeUndoTimer}
            >
              <span>{undoBanner.message}</span>
              <button
                type="button"
                onClick={undoBanner.onUndo}
                className={cn(
                  'inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                  accentLinkClass,
                )}
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Undo
              </button>
            </NoticeBox>
          )}

          {showAutoCollapsedNotice && (
            <NoticeBox
              isLight={isLight}
              dismissLabel="Dismiss auto-collapse notice"
              onDismiss={onDismissAutoCollapsed}
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
              <span>
                Opened {fileCount} files collapsed for readability.
                {!canExpandAll && ' There is too much code to expand at once.'}
              </span>
              {canExpandAll && (
                <button
                  type="button"
                  onClick={onExpandAll}
                  className={cn(
                    'rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                    accentLinkClass,
                  )}
                >
                  Expand all
                </button>
              )}
            </NoticeBox>
          )}

          {noEdgesNotice && (
            <NoticeBox
              isLight={isLight}
              dismissLabel="Dismiss import notice"
              onDismiss={onDismissNoEdgesNotice}
            >
              <Info className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
              <span>
                No imports between these files were found. Packages are not traced.
              </span>
            </NoticeBox>
          )}
        </div>
      )}

      {selectedNode && (
        <div className="pointer-events-none absolute right-14 bottom-4 left-14 z-20 flex flex-col items-center gap-2 lg:right-56 lg:left-20">
          {isTraceDrawerOpen && totalConnections > 0 && (
            <div
              role="region"
              aria-label={`Connections for ${selectedNode.data.file.name}`}
              className={cn(
                'pointer-events-auto custom-scrollbar max-h-60 w-full max-w-md overflow-y-auto rounded-lg border p-3 text-xs shadow-2xl',
                isLight
                  ? 'border-neutral-200 bg-white text-neutral-800'
                  : 'border-neutral-700 bg-[#181818] text-neutral-100',
              )}
            >
              <TraceConnectionList
                title="Imports"
                headingClass={isLight ? 'text-blue-700' : 'text-blue-400'}
                items={connectedNeighbors.outgoing}
                isLight={isLight}
                className={connectedNeighbors.incoming.length > 0 ? 'mb-3' : undefined}
                onJumpToLocation={onJumpToLocation}
              />
              <TraceConnectionList
                title="Imported By"
                headingClass={isLight ? 'text-emerald-700' : 'text-green-400'}
                items={connectedNeighbors.incoming}
                isLight={isLight}
                onJumpToLocation={onJumpToLocation}
              />
            </div>
          )}

          <span className="sr-only" aria-live="polite">
            {`Focused ${selectedNode.data.file.name}: ${connectedNeighbors.outgoing.length} outgoing imports, ${connectedNeighbors.incoming.length} incoming importers`}
          </span>

          <div
            role="region"
            aria-label="Focused file trace"
            className={cn(
              'pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-lg border px-3 py-1.5 text-xs shadow-xl tabular-nums',
              isLight
                ? 'border-neutral-200 bg-white text-neutral-800'
                : 'border-neutral-700 bg-[#181818] text-neutral-100',
            )}
          >
            <span className="max-w-40 truncate font-mono font-medium">
              {selectedNode.data.file.name}
            </span>

            {totalConnections > 0 ? (
              <button
                type="button"
                onClick={onToggleTraceDrawer}
                aria-expanded={isTraceDrawerOpen}
                className={cn(
                  'inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                  accentLinkClass,
                )}
              >
                <span>
                  {connectedNeighbors.outgoing.length} out · {connectedNeighbors.incoming.length} in
                </span>
                {isTraceDrawerOpen ? (
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
            ) : (
              <span className={isLight ? 'text-neutral-600' : 'text-neutral-400'}>
                No links
              </span>
            )}

            {totalConnections > 0 && focusPath !== selectedNode.id && (
              <button
                type="button"
                onClick={() => onEnterFocusView(selectedNode.id)}
                title="Show only this file and its connections (F)"
                className={cn(
                  'inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                  accentLinkClass,
                )}
              >
                <Focus className="h-3 w-3" aria-hidden="true" />
                Focus
              </button>
            )}

            {canJumpBack && (
              <button
                type="button"
                onClick={onJumpBack}
                title={lastJumpBackName ? `Back to ${lastJumpBackName}` : 'Back to previous file'}
                className={cn(
                  'inline-flex max-w-36 items-center gap-1 rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                  accentLinkClass,
                )}
              >
                <ArrowLeft className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {lastJumpBackName ? `Back to ${lastJumpBackName}` : 'Back'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onClearSelection}
              className={cn(
                'inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                isLight
                  ? 'text-neutral-700 hover:bg-neutral-100'
                  : 'text-neutral-300 hover:bg-neutral-800',
              )}
            >
              Clear
              {!focusView && <kbd className="font-mono text-[11px] opacity-75">Esc</kbd>}
            </button>
          </div>
        </div>
      )}

      <EmptyState
        loading={loading}
        loadingSource={loadingSource}
        loadingProgress={loadingProgress}
        directoryName={directoryName}
        fileCount={fileCount}
        loadSummary={loadSummary}
        onOpenFolder={onOpenFolder}
        onOpenGitHub={onOpenGitHub}
        onLoadSample={onLoadSample}
        onCancelLoading={onCancelLoading}
      />
    </main>
  );
}
