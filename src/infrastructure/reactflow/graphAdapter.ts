import type { Edge, Node } from '@xyflow/react';
import { computeDependencyLayers } from '../../domain/graph/dependencyLayers';
import { parseDependencies } from '../../domain/graph/importParser';
import type { DependencyEdge, FileNodeData, NodeConnections } from '../../domain/types';
import { FILE_NODE_METRICS } from './nodeMetrics';

const IMPORT_EDGE_STYLE = { stroke: '#3b82f6', strokeWidth: 2, opacity: 0.8 };
const INITIAL_X_SPACING = 700;
const INITIAL_Y_SPACING = 80;
const RELAYOUT_X_GAP = 120;
const RELAYOUT_Y_GAP = 80;
const FALLBACK_NODE_WIDTH = 700;
const FALLBACK_NODE_HEIGHT = 300;

export interface FileNodeFlowData extends Record<string, unknown> {
  file: FileNodeData;
  connections: NodeConnections;
  layer: number;
  collapsed: boolean;
  highlightedLine: number | null;
  onToggleCollapse: (filePath: string) => void;
}

export type FileFlowNode = Node<FileNodeFlowData, 'fileNode'>;

function toFlowEdges(edges: DependencyEdge[]): Edge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: `src-${edge.sourceLine}`,
    targetHandle: `tgt-${edge.targetLine}`,
    animated: true,
    style: IMPORT_EDGE_STYLE,
  }));
}

/**
 * Translates pure workspace files and domain dependency edges into positioned
 * React Flow nodes and styled edges. Initial heights are estimated from line
 * count until React Flow measures the rendered nodes.
 */
export function buildFlowGraph(
  files: FileNodeData[],
  onToggleCollapse: (filePath: string) => void,
): { nodes: FileFlowNode[]; edges: Edge[] } {
  const { edges: domainEdges, nodeConnections } = parseDependencies(files);
  const layers = computeDependencyLayers(files, domainEdges);
  const columnNextY = new Map<number, number>();

  const nodes: FileFlowNode[] = files.map((file) => {
    const layerIndex = layers.get(file.path) ?? 0;
    const y = columnNextY.get(layerIndex) ?? 0;

    const lineCount = file.content.split('\n').length;
    const estimatedHeight = Math.min(lineCount * FILE_NODE_METRICS.lineHeight + 100, 1500);
    columnNextY.set(layerIndex, y + estimatedHeight + INITIAL_Y_SPACING);

    return {
      id: file.path,
      position: { x: layerIndex * INITIAL_X_SPACING, y },
      data: {
        file,
        connections: nodeConnections[file.path] ?? { imports: [], exports: [] },
        layer: layerIndex,
        collapsed: false,
        highlightedLine: null,
        onToggleCollapse,
      },
      type: 'fileNode',
      dragHandle: '.custom-drag-handle',
    };
  });

  return { nodes, edges: toFlowEdges(domainEdges) };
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
