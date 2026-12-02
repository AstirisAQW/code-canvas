import { useCallback, useEffect, useMemo, type RefObject } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type OnEdgesChange,
  type OnNodesChange,
  type OnSelectionChangeParams,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  EyeOff,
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
  LoadingProgress,
  WorkspaceError,
  WorkspaceLoadSummary,
  WorkspaceSource,
} from '../../../domain/types';
import {
  applyGraphFocusStyling,
  type DependencyFlowEdge,
  type FileFlowNode,
} from '../../../infrastructure/reactflow/graphAdapter';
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
  isHidden: boolean;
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
  hiddenCount: number;
  loadSummary: WorkspaceLoadSummary | null;
  onOpenFolder: () => void;
  onOpenGitHub: () => void;
  onLoadSample: () => void;
  onCancelLoading: () => void;
  onShowAllHidden: () => void;
  onJumpToLocation: (filePath: string, line?: number) => void;
  canJumpBack: boolean;
  lastJumpBackName: string | null;
  onJumpBack: () => void;
  onClearSelection: () => void;
  focusRequest: FocusRequest | null;
  onFocusComplete: () => void;
  selectedFilePath: string | null;
  onSelectionChange: (filePaths: string[]) => void;
  relayoutNonce: number;
  pendingLayoutUpdate: PendingLayoutUpdate;
  onRelayout: () => void;
  onRelayoutSilently: () => void;
  onShiftColumnForNode: (nodeId: string, heightDelta: number) => void;
  onClearPendingLayoutUpdate: () => void;
  areAllCollapsed: boolean;
  onToggleCollapseAll: () => void;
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
  hiddenCount,
  loadSummary,
  onOpenFolder,
  onOpenGitHub,
  onLoadSample,
  onCancelLoading,
  onShowAllHidden,
  onJumpToLocation,
  canJumpBack,
  lastJumpBackName,
  onJumpBack,
  onClearSelection,
  focusRequest,
  onFocusComplete,
  selectedFilePath,
  onSelectionChange,
  relayoutNonce,
  pendingLayoutUpdate,
  onRelayout,
  onRelayoutSilently,
  onShiftColumnForNode,
  onClearPendingLayoutUpdate,
  areAllCollapsed,
  onToggleCollapseAll,
  canSearch,
  onOpenSearch,
}: GraphCanvasInnerProps) {
  const { themeName, graphColors } = useSyntaxTheme();
  const { fitView } = useReactFlow();
  const reducedMotion = useReducedMotion();
  const isLight = themeName === 'light';

  useFocusNode(focusRequest, onFocusComplete);
  useAutoLayoutOnMeasure(nodes.length, onRelayoutSilently);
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

  const { nodes: styledNodes, edges: styledEdges } = useMemo(
    () => applyGraphFocusStyling(nodes, edges, selectedFilePath, graphColors, reducedMotion),
    [edges, graphColors, nodes, reducedMotion, selectedFilePath],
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
          isHidden: Boolean(targetNode?.hidden),
        });
      } else if (edge.target === selectedFilePath) {
        const sourceNode = nodeById.get(edge.source);
        incoming.push({
          id: edge.id,
          filePath: edge.source,
          fileName: sourceNode?.data.file.name ?? edge.source,
          line: edge.data?.sourceLine ?? 0,
          isHidden: Boolean(sourceNode?.hidden),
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

  const accentLinkClass = isLight
    ? 'text-blue-700 hover:bg-blue-50'
    : 'text-blue-400 hover:bg-blue-500/15';

  const hasTopNotices = Boolean(error || undoBanner || autoCollapsedNotice || noEdgesNotice);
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
      {/* Keep a single accessible <h1> on loaded graphs (EmptyState owns <h1> when empty). */}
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
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.05}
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
          hiddenCount={hiddenCount}
          canSearch={canSearch}
          areAllCollapsed={areAllCollapsed}
          onToggleSidebar={onToggleSidebar}
          onToggleLegend={onToggleLegend}
          onCloseLegend={onCloseLegend}
          onRelayout={onRelayout}
          onToggleCollapseAll={onToggleCollapseAll}
          onOpenSearch={onOpenSearch}
          onShowAllHidden={onShowAllHidden}
        />
      </ReactFlow>

      {/* Top-center transient notices (below top-left & top-right toolbars, clear of MiniMap) */}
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
            <div
              role="status"
              aria-live="polite"
              onMouseEnter={onPauseUndoTimer}
              onMouseLeave={onResumeUndoTimer}
              onFocusCapture={onPauseUndoTimer}
              onBlurCapture={onResumeUndoTimer}
              className={cn(
                'pointer-events-auto flex items-center gap-3 rounded-lg border px-3.5 py-2 text-xs shadow-xl',
                isLight
                  ? 'border-neutral-200 bg-white text-neutral-800'
                  : 'border-neutral-700 bg-[#181818] text-neutral-100',
              )}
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
              <button
                type="button"
                onClick={onDismissUndo}
                aria-label="Dismiss notice"
                className="rounded p-1 opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {autoCollapsedNotice && (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                'pointer-events-auto flex items-center gap-3 rounded-lg border px-3.5 py-2 text-xs shadow-xl',
                isLight
                  ? 'border-neutral-200 bg-white text-neutral-800'
                  : 'border-neutral-700 bg-[#181818] text-neutral-200',
              )}
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
              <span>Opened {fileCount} files collapsed for readability.</span>
              <button
                type="button"
                onClick={onToggleCollapseAll}
                className={cn(
                  'rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                  accentLinkClass,
                )}
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={onDismissAutoCollapsed}
                aria-label="Dismiss auto-collapse notice"
                className="rounded p-1 opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {noEdgesNotice && (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                'pointer-events-auto flex items-center gap-2.5 rounded-lg border px-3.5 py-2 text-xs shadow-xl',
                isLight
                  ? 'border-neutral-200 bg-white text-neutral-700'
                  : 'border-neutral-700 bg-[#181818] text-neutral-300',
              )}
            >
              <Info className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
              <span>
                No relative ES imports found — path aliases (like <code>@/</code>) are not traced
                yet.
              </span>
              <button
                type="button"
                onClick={onDismissNoEdgesNotice}
                aria-label="Dismiss import notice"
                className="rounded p-1 opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Bottom-center Focused Trace HUD + keyboard-navigable neighbor jump drawer */}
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
              {connectedNeighbors.outgoing.length > 0 && (
                <div className={connectedNeighbors.incoming.length > 0 ? 'mb-3' : undefined}>
                  <p
                    className={cn(
                      'mb-1.5 text-[11px] font-semibold uppercase tracking-wider',
                      isLight ? 'text-blue-700' : 'text-blue-400',
                    )}
                  >
                    Imports ({connectedNeighbors.outgoing.length})
                  </p>
                  <ul role="list" className="space-y-0.5">
                    {connectedNeighbors.outgoing.map((item) => (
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
                          <span className="flex shrink-0 items-center gap-1.5">
                            {item.isHidden && (
                              <span
                                className={cn(
                                  'inline-flex items-center gap-0.5 rounded border px-1 py-0.5 font-sans text-[11px] font-medium',
                                  isLight
                                    ? 'border-neutral-300 bg-neutral-100 text-neutral-700'
                                    : 'border-neutral-700 bg-neutral-800 text-neutral-300',
                                )}
                              >
                                <EyeOff className="h-2.5 w-2.5" aria-hidden="true" />
                                Hidden
                              </span>
                            )}
                            <span
                              className={cn(
                                'tabular-nums',
                                isLight ? 'text-neutral-600' : 'text-neutral-400',
                              )}
                            >
                              :{item.line + 1}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {connectedNeighbors.incoming.length > 0 && (
                <div>
                  <p
                    className={cn(
                      'mb-1.5 text-[11px] font-semibold uppercase tracking-wider',
                      isLight ? 'text-emerald-700' : 'text-green-400',
                    )}
                  >
                    Imported By ({connectedNeighbors.incoming.length})
                  </p>
                  <ul role="list" className="space-y-0.5">
                    {connectedNeighbors.incoming.map((item) => (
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
                          <span className="flex shrink-0 items-center gap-1.5">
                            {item.isHidden && (
                              <span
                                className={cn(
                                  'inline-flex items-center gap-0.5 rounded border px-1 py-0.5 font-sans text-[11px] font-medium',
                                  isLight
                                    ? 'border-neutral-300 bg-neutral-100 text-neutral-700'
                                    : 'border-neutral-700 bg-neutral-800 text-neutral-300',
                                )}
                              >
                                <EyeOff className="h-2.5 w-2.5" aria-hidden="true" />
                                Hidden
                              </span>
                            )}
                            <span
                              className={cn(
                                'tabular-nums',
                                isLight ? 'text-neutral-600' : 'text-neutral-400',
                              )}
                            >
                              :{item.line + 1}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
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
              <kbd className="font-mono text-[11px] opacity-75">Esc</kbd>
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
        hiddenCount={hiddenCount}
        loadSummary={loadSummary}
        onOpenFolder={onOpenFolder}
        onOpenGitHub={onOpenGitHub}
        onLoadSample={onLoadSample}
        onCancelLoading={onCancelLoading}
        onShowAllHidden={onShowAllHidden}
      />
    </main>
  );
}
