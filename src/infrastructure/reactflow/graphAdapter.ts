import { MarkerType, type Edge, type Node } from '@xyflow/react';
import { computeDependencyLayers } from '../../domain/graph/dependencyLayers';
import { parseDependencies } from '../../domain/graph/importParser';
import { createAliasResolver } from '../../domain/graph/pathAliases';
import type {
  AliasConfigs,
  DependencyEdge,
  FileNodeData,
  NodeConnections,
} from '../../domain/types';
import { isDenseCode } from '../../domain/workspace/filePolicy';
import type { GraphThemeColors } from '../../presentation/theme/graphTheme';
import { FILE_NODE_METRICS } from './nodeMetrics';

const INITIAL_X_SPACING = 700;
const INITIAL_Y_SPACING = 80;
const RELAYOUT_X_GAP = 120;
const RELAYOUT_Y_GAP = 80;
const FALLBACK_NODE_WIDTH = 700;
const FALLBACK_NODE_HEIGHT = 300;
const SAME_COLUMN_X_TOLERANCE = 260;
// A column wraps when it is taller than this and than a map with the shape of a screen.
const MIN_COLUMN_HEIGHT = 1200;
const MAP_ASPECT_RATIO = 1.6;
export const LARGE_WORKSPACE_AUTO_COLLAPSE_THRESHOLD = 25;
// A longer open card is taller than the screen at a readable zoom and hides the other cards.
export const LARGE_FILE_LINE_THRESHOLD = 500;
// Colouring this many lines at once takes a few seconds. Far more can freeze the tab.
export const EXPAND_ALL_LINE_LIMIT = 15_000;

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

export function buildFlowGraph(
  files: FileNodeData[],
  onToggleCollapse: (filePath: string) => void,
  aliasConfigs?: AliasConfigs,
): { nodes: FileFlowNode[]; edges: DependencyFlowEdge[]; autoCollapsed: boolean } {
  const { edges: domainEdges, nodeConnections } = parseDependencies(
    files,
    createAliasResolver(aliasConfigs, files),
  );
  const layers = computeDependencyLayers(files, domainEdges);
  const columnNextY = new Map<number, number>();
  const lineCounts = files.map((file) => file.content.split('\n').length);
  const autoCollapsed =
    files.length > LARGE_WORKSPACE_AUTO_COLLAPSE_THRESHOLD ||
    lineCounts.reduce((total, count) => total + count, 0) > EXPAND_ALL_LINE_LIMIT;

  const outgoingCounts = new Map<string, number>();
  const incomingCounts = new Map<string, number>();
  for (const edge of domainEdges) {
    outgoingCounts.set(edge.source, (outgoingCounts.get(edge.source) ?? 0) + 1);
    incomingCounts.set(edge.target, (incomingCounts.get(edge.target) ?? 0) + 1);
  }

  const nodes: FileFlowNode[] = files.map((file, fileIndex) => {
    const layerIndex = layers.get(file.path) ?? 0;
    const y = columnNextY.get(layerIndex) ?? 0;

    const lineCount = lineCounts[fileIndex];
    const collapsed = 
      autoCollapsed || lineCount > LARGE_FILE_LINE_THRESHOLD || isDenseCode(file.content);
    const estimatedHeight = collapsed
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
        collapsed,
        dimmed: false,
        highlightedLine: null,
        onToggleCollapse,
      },
      type: 'fileNode',
      dragHandle: '.custom-drag-handle',
    };
  });

  return { nodes, edges: toFlowEdges(domainEdges), autoCollapsed };
}

export function styleFocusEdges(
  edges: DependencyFlowEdge[],
  activeNodeId: string | null,
  graphColors: GraphThemeColors,
): { edges: DependencyFlowEdge[]; connectedIds: Set<string> | null } {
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
    const quietEdges = edges.map((edge) => ({
      ...edge,
      animated: false,
      style: quietStyle,
      markerEnd: quietMarker,
    }));
    return { edges: quietEdges, connectedIds: null };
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
        animated: false,
        style: outgoingStyle,
        markerEnd: outgoingMarker,
      };
    }
    if (edge.target === activeNodeId) {
      connectedIds.add(edge.source);
      return {
        ...edge,
        animated: false,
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

  return { edges: styledEdges, connectedIds };
}

// Reuses each dimmed copy, so dragging one card does not re-render all the others.
const dimmedCopies = new WeakMap<FileFlowNode, FileFlowNode>();

export function applyNodeDimming(
  nodes: FileFlowNode[],
  connectedIds: Set<string> | null,
): FileFlowNode[] {
  if (!connectedIds) {
    let anyChanged = false;
    const reset = nodes.map((node) => {
      if (!node.data.dimmed) return node;
      anyChanged = true;
      return { ...node, data: { ...node.data, dimmed: false } };
    });
    return anyChanged ? reset : nodes;
  }

  let anyChanged = false;
  const dimmedNodes = nodes.map((node) => {
    const shouldDim = !connectedIds.has(node.id);
    if (node.data.dimmed === shouldDim) return node;
    anyChanged = true;
    let copy = dimmedCopies.get(node);
    if (!copy) {
      copy = { ...node, data: { ...node.data, dimmed: shouldDim } };
      dimmedCopies.set(node, copy);
    }
    return copy;
  });
  return anyChanged ? dimmedNodes : nodes;
}

export function shiftColumnNodesBelow(
  nodes: FileFlowNode[],
  changedNodeId: string,
  heightDelta: number,
): FileFlowNode[] {
  if (Math.abs(heightDelta) < 1) return nodes;
  const target = nodes.find((node) => node.id === changedNodeId);
  if (!target) return nodes;

  return nodes.map((node) => {
    if (node.id === changedNodeId) return node;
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

function getCardSize(node: FileFlowNode): { width: number; height: number } {
  return {
    width: node.measured?.width ?? FALLBACK_NODE_WIDTH,
    height: node.measured?.height ?? FALLBACK_NODE_HEIGHT,
  };
}

/** Places each layer to the right of the one before. A layer that is too tall uses more columns. */
export function relayoutByMeasuredSize(
  nodes: FileFlowNode[],
  getLayer: (node: FileFlowNode) => number = (node) => node.data.layer ?? 0,
): FileFlowNode[] {
  const layerGroups = new Map<number, FileFlowNode[]>();

  for (const node of nodes) {
    const layer = getLayer(node);
    if (!layerGroups.has(layer)) layerGroups.set(layer, []);
    layerGroups.get(layer)!.push(node);
  }

  const positions = new Map<string, { x: number; y: number }>();
  const sortedLayers = [...layerGroups.keys()].sort((a, b) => a - b);
  const mapArea = nodes.reduce((total, node) => {
    const { width, height } = getCardSize(node);
    return total + (width + RELAYOUT_X_GAP) * (height + RELAYOUT_Y_GAP);
  }, 0);
  const maxColumnHeight = Math.max(MIN_COLUMN_HEIGHT, Math.sqrt(mapArea / MAP_ASPECT_RATIO));
  let xOffset = 0;

  for (const layerKey of sortedLayers) {
    const group = layerGroups.get(layerKey)!;
    let y = 0;
    let maxWidth = 0;

    for (const node of group) {
      const { width, height } = getCardSize(node);
      if (y > 0 && y + height > maxColumnHeight) {
        xOffset += maxWidth + RELAYOUT_X_GAP;
        y = 0;
        maxWidth = 0;
      }
      maxWidth = Math.max(maxWidth, width);
      positions.set(node.id, { x: xOffset, y });
      y += height + RELAYOUT_Y_GAP;
    }

    xOffset += maxWidth + RELAYOUT_X_GAP;
  }

  let anyChanged = false;
  const nextNodes = nodes.map((node) => {
    const position = positions.get(node.id);
    if (!position || (position.x === node.position.x && position.y === node.position.y)) return node;
    anyChanged = true;
    return { ...node, position };
  });
  return anyChanged ? nextNodes : nodes;
}

export function isInFocusView(
  edges: DependencyFlowEdge[],
  focusPath: string,
  filePath: string,
): boolean {
  return (
    filePath === focusPath ||
    edges.some(
      ({ source, target }) =>
        (source === focusPath && target === filePath) ||
        (source === filePath && target === focusPath),
    )
  );
}

/**
 * Places the files that import the focused file on its left and the files it imports on its right.
 * Other cards are hidden, not removed, so React Flow does not have to measure them again.
 */
export function buildFocusView(
  nodes: FileFlowNode[],
  edges: DependencyFlowEdge[],
  focusPath: string,
): { nodes: FileFlowNode[]; edges: DependencyFlowEdge[]; visibleNodes: FileFlowNode[] } {
  const visibleEdges = edges.filter(
    (edge) => edge.source === focusPath || edge.target === focusPath,
  );
  const imported = new Set(visibleEdges.map((edge) => edge.target));
  const importers = new Set(visibleEdges.map((edge) => edge.source));

  const visibleNodes = relayoutByMeasuredSize(
    nodes.filter(({ id }) => id === focusPath || imported.has(id) || importers.has(id)),
    ({ id }) => {
      if (id === focusPath) return 0;
      // A file that is on both sides goes to the right.
      return imported.has(id) ? 1 : -1;
    },
  );
  const visibleById = new Map(visibleNodes.map((node) => [node.id, node]));
  return {
    nodes: nodes.map((node) => visibleById.get(node.id) ?? { ...node, hidden: true }),
    edges: visibleEdges,
    visibleNodes,
  };
}

export function canExpandAllNodes(nodes: FileFlowNode[]): boolean {
  return nodes.reduce((total, node) => total + node.data.lineCount, 0) <= EXPAND_ALL_LINE_LIMIT;
}

export function setAllNodesCollapsed(nodes: FileFlowNode[], collapsed: boolean): FileFlowNode[] {
  let anyChanged = false;
  const nextNodes = nodes.map((node) => {
    if (node.data.collapsed === collapsed) return node;
    anyChanged = true;
    return { ...node, data: { ...node.data, collapsed } };
  });
  return anyChanged ? nextNodes : nodes;
}

export function applyNavigationTarget(
  nodes: FileFlowNode[],
  filePath: string,
  line?: number,
): FileFlowNode[] {
  const isLineJump = line !== undefined;
  let anyChanged = false;

  const nextNodes = nodes.map((node) => {
    const isTarget = node.id === filePath;
    const nextHighlightedLine = isTarget && isLineJump ? line : null;
    const nextCollapsed = isTarget ? false : node.data.collapsed;
    const currentSelected = Boolean(node.selected);

    if (
      currentSelected === isTarget &&
      node.data.collapsed === nextCollapsed &&
      node.data.highlightedLine === nextHighlightedLine
    ) {
      return node;
    }

    anyChanged = true;
    return {
      ...node,
      selected: isTarget,
      data: {
        ...node.data,
        collapsed: nextCollapsed,
        highlightedLine: nextHighlightedLine,
      },
    };
  });

  return anyChanged ? nextNodes : nodes;
}
