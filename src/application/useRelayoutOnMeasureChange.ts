import { useEffect, useRef } from 'react';
import type { FileFlowNode } from '../infrastructure/reactflow/graphAdapter';

const BULK_RESIZE_SETTLE_MS = 80;
const UNCHANGED_HEIGHT_FALLBACK_MS = 280;

export type PendingLayoutUpdate =
  | { kind: 'single'; nodeId: string; previousHeight: number; token: number }
  | { kind: 'all'; token: number }
  | null;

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
        return;
      }

      const fallbackId = window.setTimeout(onComplete, UNCHANGED_HEIGHT_FALLBACK_MS);
      return () => window.clearTimeout(fallbackId);
    }

    const isNewToken = trackedTokenRef.current !== pendingUpdate.token;
    if (isNewToken) {
      trackedTokenRef.current = pendingUpdate.token;
      baselineKeyRef.current = measuredHeightsKey;
    }

    const hasMeasuredChange = !isNewToken && measuredHeightsKey !== baselineKeyRef.current;
    const delayMs = hasMeasuredChange ? BULK_RESIZE_SETTLE_MS : UNCHANGED_HEIGHT_FALLBACK_MS;

    const timerId = window.setTimeout(() => {
      baselineKeyRef.current = measuredHeightsKey;
      onRelayoutAll();
      onComplete();
    }, delayMs);

    return () => window.clearTimeout(timerId);
  }, [measuredHeightsKey, nodes, onComplete, onRelayoutAll, onShiftColumn, pendingUpdate]);
}
