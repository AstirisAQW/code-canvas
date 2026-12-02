import { useEffect, useRef } from 'react';
import type { FileFlowNode } from '../infrastructure/reactflow/graphAdapter';

export type PendingLayoutUpdate =
  | { kind: 'single'; nodeId: string; previousHeight: number; token: number }
  | { kind: 'all'; token: number }
  | null;

/**
 * Reactively applies column-local vertical shifting (for single-card toggles)
 * or full column restacking (for bulk Collapse/Expand All) as soon as React
 * Flow's ResizeObserver reports updated `measured.height` values.
 */
export function useRelayoutOnMeasureChange(
  pendingUpdate: PendingLayoutUpdate,
  nodes: FileFlowNode[],
  onShiftColumn: (nodeId: string, heightDelta: number) => void,
  onRelayoutAll: () => void,
  onComplete: () => void,
) {
  const measuredHeightsKey = nodes
    .map((node) => (node.hidden ? '' : Math.round(node.measured?.height ?? 0)))
    .join(',');
  const baselineKeyRef = useRef<string>(measuredHeightsKey);
  const trackedTokenRef = useRef<number>(0);

  useEffect(() => {
    if (!pendingUpdate) {
      baselineKeyRef.current = measuredHeightsKey;
      trackedTokenRef.current = 0;
      return;
    }

    if (pendingUpdate.kind === 'single') {
      const target = nodes.find((node) => node.id === pendingUpdate.nodeId);
      const currentHeight = target?.measured?.height;
      if (
        currentHeight !== undefined &&
        Math.abs(currentHeight - pendingUpdate.previousHeight) >= 2
      ) {
        onShiftColumn(pendingUpdate.nodeId, currentHeight - pendingUpdate.previousHeight);
        onComplete();
      }
      return;
    }

    if (trackedTokenRef.current !== pendingUpdate.token) {
      trackedTokenRef.current = pendingUpdate.token;
      baselineKeyRef.current = measuredHeightsKey;
      return;
    }

    if (measuredHeightsKey !== baselineKeyRef.current) {
      baselineKeyRef.current = measuredHeightsKey;
      onRelayoutAll();
      onComplete();
    }
  }, [measuredHeightsKey, nodes, onComplete, onRelayoutAll, onShiftColumn, pendingUpdate]);
}
