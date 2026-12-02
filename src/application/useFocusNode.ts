import { useEffect, useRef } from 'react';
import { useReactFlow } from '@xyflow/react';
import type { FocusRequest } from '../domain/types';
import { getLineCenterOffsetY } from '../infrastructure/reactflow/nodeMetrics';
import { useReducedMotion } from './useReducedMotion';

const WHOLE_NODE_ZOOM = 0.8;
const LINE_FOCUS_ZOOM = 1.0;

/**
 * Centers the React Flow viewport on a requested file node or exact source line.
 * Defers by one animation frame so simultaneous unhide/expand node updates have
 * committed before reading node coordinates and dimensions.
 */
export function useFocusNode(
  focusRequest: FocusRequest | null,
  onFocusComplete: () => void,
) {
  const { setCenter, getNode } = useReactFlow();
  const reducedMotion = useReducedMotion();
  const lastHandledNonce = useRef<number>(0);

  useEffect(() => {
    if (!focusRequest || focusRequest.nonce === lastHandledNonce.current) return;
    lastHandledNonce.current = focusRequest.nonce;

    const frameId = window.requestAnimationFrame(() => {
      const node = getNode(focusRequest.path);
      if (!node) {
        onFocusComplete();
        return;
      }

      const width = node.measured?.width ?? 400;
      const height = node.measured?.height ?? 200;
      const centerX = node.position.x + width / 2;
      const duration = reducedMotion ? 0 : 400;

      if (focusRequest.line !== undefined) {
        const centerY = node.position.y + getLineCenterOffsetY(focusRequest.line);
        setCenter(centerX, centerY, { zoom: LINE_FOCUS_ZOOM, duration });
      } else {
        const centerY = node.position.y + height / 2;
        setCenter(centerX, centerY, { zoom: WHOLE_NODE_ZOOM, duration });
      }

      onFocusComplete();
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [focusRequest, getNode, onFocusComplete, reducedMotion, setCenter]);
}
