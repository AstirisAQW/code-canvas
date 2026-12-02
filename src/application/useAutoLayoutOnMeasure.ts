import { useEffect, useRef } from 'react';
import { useNodesInitialized } from '@xyflow/react';

export function useAutoLayoutOnMeasure(
  nodeCount: number,
  onRelayout: () => void,
  skipAutoLayout = false,
) {
  const nodesInitialized = useNodesInitialized();
  const hasAutoLaidOut = useRef(skipAutoLayout);

  useEffect(() => {
    if (nodesInitialized && nodeCount > 0 && !hasAutoLaidOut.current) {
      hasAutoLaidOut.current = true;
      onRelayout();
    }
  }, [nodesInitialized, nodeCount, onRelayout]);
}
