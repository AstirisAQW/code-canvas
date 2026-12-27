import { useEffect, useRef } from 'react';
import type { FileFlowNode } from '../infrastructure/reactflow/graphAdapter';

const BULK_RESIZE_SETTLE_MS = 80;
// Only for a height that never changes. A large map can need about 500 ms to draw one card.
const UNCHANGED_HEIGHT_FALLBACK_MS = 3000;

export type PendingLayoutUpdate =
  | { kind: 'cards'; previousHeights: ReadonlyMap<string, number> }
  | { kind: 'all' }
  // Renders every card so off-screen ones are measured again; keeps positions.
  | { kind: 'measure' }
  | null;

/** Adds a card that opened or closed. Cards that still wait for their new height stay in the list. */
export function addHeightChange(
  current: PendingLayoutUpdate,
  nodeId: string,
  previousHeight: number,
): PendingLayoutUpdate {
  // All cards are placed again anyway. A new object makes that wait for this card too.
  if (current?.kind === 'all') return { kind: 'all' };
  const waiting = current?.kind === 'cards' ? current.previousHeights : [];
  // For a card that is already waiting, the first height is the one the map was placed with.
  return { kind: 'cards', previousHeights: new Map([[nodeId, previousHeight], ...waiting]) };
}

export function removeHeightChange(
  current: PendingLayoutUpdate,
  nodeId: string,
): PendingLayoutUpdate {
  if (current?.kind !== 'cards') return current;
  const previousHeights = new Map(current.previousHeights);
  previousHeights.delete(nodeId);
  return previousHeights.size > 0 ? { kind: 'cards', previousHeights } : null;
}

export function useRelayoutOnMeasureChange(
  pendingUpdate: PendingLayoutUpdate,
  nodes: FileFlowNode[],
  /** Must also call `removeHeightChange` for the card. */
  onHeightChange: (nodeId: string, heightDelta: number) => void,
  onRelayoutAll: () => void,
  onComplete: () => void,
) {
  const measuredHeightsKey = nodes
    .map((node) => Math.round(node.measured?.height ?? 0))
    .join(',');
  const baselineKeyRef = useRef<string>(measuredHeightsKey);
  const trackedUpdateRef = useRef<PendingLayoutUpdate>(null);

  useEffect(() => {
    if (!pendingUpdate) {
      baselineKeyRef.current = measuredHeightsKey;
      trackedUpdateRef.current = null;
      return;
    }

    if (pendingUpdate.kind === 'cards') {
      let hasNewHeight = false;
      for (const node of nodes) {
        const previousHeight = pendingUpdate.previousHeights.get(node.id);
        const currentHeight = node.measured?.height;
        if (previousHeight === undefined || currentHeight === undefined) continue;
        if (Math.abs(currentHeight - previousHeight) < 2) continue;
        hasNewHeight = true;
        onHeightChange(node.id, currentHeight - previousHeight);
      }
      if (hasNewHeight) return;

      const fallbackId = window.setTimeout(onComplete, UNCHANGED_HEIGHT_FALLBACK_MS);
      return () => window.clearTimeout(fallbackId);
    }

    const isNewUpdate = trackedUpdateRef.current !== pendingUpdate;
    if (isNewUpdate) {
      trackedUpdateRef.current = pendingUpdate;
      baselineKeyRef.current = measuredHeightsKey;
    }

    const hasMeasuredChange = !isNewUpdate && measuredHeightsKey !== baselineKeyRef.current;
    const delayMs = hasMeasuredChange ? BULK_RESIZE_SETTLE_MS : UNCHANGED_HEIGHT_FALLBACK_MS;

    const timerId = window.setTimeout(() => {
      baselineKeyRef.current = measuredHeightsKey;
      if (pendingUpdate.kind === 'all') onRelayoutAll();
      onComplete();
    }, delayMs);

    return () => window.clearTimeout(timerId);
  }, [measuredHeightsKey, nodes, onComplete, onHeightChange, onRelayoutAll, pendingUpdate]);
}
