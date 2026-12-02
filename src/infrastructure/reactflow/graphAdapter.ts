import { MarkerType, type Edge, type Node } from '@xyflow/react';
import { computeDependencyLayers } from '../../domain/graph/dependencyLayers';
import { parseDependencies } from '../../domain/graph/importParser';
import type { DependencyEdge, FileNodeData, NodeConnections } from '../../domain/types';
import type { GraphThemeColors } from '../../presentation/theme/graphTheme';
import { FILE_NODE_METRICS } from './nodeMetrics';

const INITIAL_X_SPACING = 700;
const INITIAL_Y_SPACING = 80;
const RELAYOUT_X_GAP = 120;
const RELAYOUT_Y_GAP = 80;
const FALLBACK_NODE_WIDTH = 700;
const FALLBACK_NODE_HEIGHT = 300;
const SAME_COLUMN_X_TOLERANCE = 260;
export const LARGE_WORKSPACE_AUTO_COLLAPSE_THRESHOLD = 25;

export interface FileNodeFlowData extends Record<string, unknown> {
  file: FileNodeData;
  connections: NodeConnections;
  importCount: number;
  importerCount: number;
  lineCount: number;
  layer: number;
  collapsed: boolean;
  dimmed: boolean;
  highlightedLine: number | null;
  onToggleCollapse: (filePath: string) => void;
  onHideFile: (filePath: string) => void;
}

export type FileFlowNode = Node<FileNodeFlowData, 'fileNode'>;

export interface DependencyFlowEdgeData extends Record<string, unknown> {
  sourceLine: number;
  targetLine: number;
}

export type DependencyFlowEdge = Edge<DependencyFlowEdgeData>;

function toFlowEdges(edges: DependencyEdge[]): DependencyFlowEdge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: `src-${edge.sourceLine}`,
    targetHandle: `tgt-${edge.targetLine}`,
    animated: false,
    data: {
      sourceLine: edge.sourceLine,
      targetLine: edge.targetLine,
    },
  }));
}

/**
 * Translates pure workspace files and domain dependency edges into positioned
 * React Flow nodes and quiet directional edges. Large workspaces start
 * collapsed so the initial canvas stays scannable.
 */
export function buildFlowGraph(
  files: FileNodeData[],
  onToggleCollapse: (filePath: string) => void,
  onHideFile: (filePath: string) => void,
): { nodes: FileFlowNode[]; edges: DependencyFlowEdge[]; autoCollapsed: boolean } {
  const { edges: domainEdges, nodeConnections } = parseDependencies(files);
  const layers = computeDependencyLayers(files, domainEdges);
  const columnNextY = new Map<number, number>();
  const autoCollapsed = files.length > LARGE_WORKSPACE_AUTO_COLLAPSE_THRESHOLD;

  const outgoingCounts = new Map<string, number>();
  const incomingCounts = new Map<string, number>();
  for (const edge of domainEdges) {
    outgoingCounts.set(edge.source, (outgoingCounts.get(edge.source) ?? 0) + 1);
    incomingCounts.set(edge.target, (incomingCounts.get(edge.target) ?? 0) + 1);
  }

  const nodes: FileFlowNode[] = files.map((file) => {
    const layerIndex = layers.get(file.path) ?? 0;
    const y = columnNextY.get(layerIndex) ?? 0;

    const lineCount = file.content.split('\n').length;
    const estimatedHeight = autoCollapsed
      ? FILE_NODE_METRICS.headerHeight + 8
      : Math.min(lineCount * FILE_NODE_METRICS.lineHeight + 100, 1500);
    columnNextY.set(layerIndex, y + estimatedHeight + INITIAL_Y_SPACING);

    return {
      id: file.path,
      position: { x: layerIndex * INITIAL_X_SPACING, y },
      data: {
        file,
        connections: nodeConnections[file.path] ?? { imports: [], exports: [] },
        importCount: outgoingCounts.get(file.path) ?? 0,
        importerCount: incomingCounts.get(file.path) ?? 0,
        lineCount,
        layer: layerIndex,
        collapsed: autoCollapsed,
        dimmed: false,
        highlightedLine: null,
        onToggleCollapse,
        onHideFile,
      },
      type: 'fileNode',
      dragHandle: '.custom-drag-handle',
    };
  });

  return { nodes, edges: toFlowEdges(domainEdges), autoCollapsed };
}

/**
 * Applies theme-aware edge colors, directional arrowheads, and focus
 * spotlighting. Outgoing imports use solid strokes; incoming importers use a
 * dashed pattern so direction is distinguishable without relying on color
 * alone. Respects `prefers-reduced-motion`.
 */
export function applyGraphFocusStyling(
  nodes: FileFlowNode[],
  edges: DependencyFlowEdge[],
  activeNodeId: string | null,
  graphColors: GraphThemeColors,
  reducedMotion: boolean,
): { nodes: FileFlowNode[]; edges: DependencyFlowEdge[] } {
  const quietStyle = {
    stroke: graphColors.edgeQuiet,
    strokeWidth: 1.5,
    opacity: graphColors.edgeQuietOpacity,
    cursor: 'pointer',
  };
  const quietMarker = {
    type: MarkerType.ArrowClosed,
    width: 14,
    height: 14,
    color: graphColors.edgeQuiet,
  };

  if (!activeNodeId) {
    const resetNodes = nodes.map((node) =>
      node.data.dimmed ? { ...node, data: { ...node.data, dimmed: false } } : node,
    );
    const quietEdges = edges.map((edge) => ({
      ...edge,
      animated: false,
      style: quietStyle,
      markerEnd: quietMarker,
    }));
    return { nodes: resetNodes, edges: quietEdges };
  }

  const outgoingStyle = {
    stroke: graphColors.edgeOutgoing,
    strokeWidth: 2.25,
    opacity: 0.96,
    cursor: 'pointer',
  };
  const incomingStyle = {
    stroke: graphColors.edgeIncoming,
    strokeWidth: 2.25,
    strokeDasharray: '6 4',
    opacity: 0.96,
    cursor: 'pointer',
  };
  const dimmedStyle = {
    stroke: graphColors.edgeQuiet,
    strokeWidth: 1.25,
    opacity: graphColors.edgeDimmedOpacity,
    cursor: 'pointer',
  };
  const outgoingMarker = {
    type: MarkerType.ArrowClosed,
    width: 14,
    height: 14,
    color: graphColors.edgeOutgoing,
  };
  const incomingMarker = {
    type: MarkerType.ArrowClosed,
    width: 14,
    height: 14,
    color: graphColors.edgeIncoming,
  };

  const connectedIds = new Set<string>([activeNodeId]);
  const styledEdges = edges.map((edge) => {
    if (edge.source === activeNodeId) {
      connectedIds.add(edge.target);
      return {
        ...edge,
        animated: !reducedMotion,
        style: outgoingStyle,
        markerEnd: outgoingMarker,
      };
    }
    if (edge.target === activeNodeId) {
      connectedIds.add(edge.source);
      return {
        ...edge,
        animated: !reducedMotion,
        style: incomingStyle,
        markerEnd: incomingMarker,
      };
    }
    return {
      ...edge,
      animated: false,
      style: dimmedStyle,
      markerEnd: quietMarker,
    };
  });

  const styledNodes = nodes.map((node) => {
    const shouldDim = !connectedIds.has(node.id);
    if (node.data.dimmed === shouldDim) return node;
    return { ...node, data: { ...node.data, dimmed: shouldDim } };
  });

  return { nodes: styledNodes, edges: styledEdges };
}

/**
 * Shifts only visible nodes positioned below `changedNodeId` in the same visual
 * column by `heightDelta`, preserving all user-dragged clusters elsewhere on
 * the canvas when toggling a single card's collapse state.
 */
export function shiftColumnNodesBelow(
  nodes: FileFlowNode[],
  changedNodeId: string,
  heightDelta: number,
): FileFlowNode[] {
  if (Math.abs(heightDelta) < 1) return nodes;
  const target = nodes.find((node) => node.id === changedNodeId);
  if (!target) return nodes;

  return nodes.map((node) => {
    if (node.id === changedNodeId || node.hidden) return node;
    const sameColumn = Math.abs(node.position.x - target.position.x) <= SAME_COLUMN_X_TOLERANCE;
    if (!sameColumn || node.position.y <= target.position.y) return node;

    return {
      ...node,
      position: {
        x: node.position.x,
        y: node.position.y + heightDelta,
      },
    };
  });
}

/**
 * Re-arranges nodes column by column using actual rendered sizes reported by
 * React Flow's ResizeObserver. Hidden nodes are skipped when stacking so hiding
 * a file closes the gap it left behind.
 */
export function relayoutByMeasuredSize(nodes: FileFlowNode[]): FileFlowNode[] {
  const layerGroups = new Map<number, FileFlowNode[]>();

  for (const node of nodes) {
    const layer = node.data.layer ?? 0;
    if (!layerGroups.has(layer)) layerGroups.set(layer, []);
    layerGroups.get(layer)!.push(node);
  }

  const positions = new Map<string, { x: number; y: number }>();
  const sortedLayers = [...layerGroups.keys()].sort((a, b) => a - b);
  let xOffset = 0;

  for (const layerKey of sortedLayers) {
    const group = layerGroups.get(layerKey)!;
    let y = 0;
    let maxWidth = 0;

    for (const node of group) {
      if (node.hidden) {
        positions.set(node.id, node.position);
        continue;
      }

      const width = node.measured?.width ?? FALLBACK_NODE_WIDTH;
      const height = node.measured?.height ?? FALLBACK_NODE_HEIGHT;
      maxWidth = Math.max(maxWidth, width);
      positions.set(node.id, { x: xOffset, y });
      y += height + RELAYOUT_Y_GAP;
    }

    xOffset += maxWidth + RELAYOUT_X_GAP;
  }

  return nodes.map((node) => ({
    ...node,
    position: positions.get(node.id) ?? node.position,
  }));
}
