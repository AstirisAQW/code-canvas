import { useCallback, useEffect, useRef, useState } from 'react';

const UNDO_BANNER_DURATION_MS = 7000;

export interface UndoBanner {
  message: string;
  onUndo: () => void;
}

export function useUndoBanner() {
  const [undoBanner, setUndoBanner] = useState<UndoBanner | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const pausedRef = useRef(false);

  const scheduleDismiss = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (pausedRef.current) return;
    timeoutRef.current = window.setTimeout(() => {
      setUndoBanner(null);
      timeoutRef.current = null;
    }, UNDO_BANNER_DURATION_MS);
  }, []);

  const clearUndoBanner = useCallback(() => {
    pausedRef.current = false;
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setUndoBanner(null);
  }, []);

  const pauseUndoTimer = useCallback(() => {
    pausedRef.current = true;
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const resumeUndoTimer = useCallback(() => {
    pausedRef.current = false;
    scheduleDismiss();
  }, [scheduleDismiss]);

  const showUndoBanner = useCallback(
    (message: string, onUndo: () => void) => {
      pausedRef.current = false;
      setUndoBanner({
        message,
        onUndo: () => {
          onUndo();
          clearUndoBanner();
        },
      });
      scheduleDismiss();
    },
    [clearUndoBanner, scheduleDismiss],
  );

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  return {
    undoBanner,
    showUndoBanner,
    clearUndoBanner,
    pauseUndoTimer,
    resumeUndoTimer,
  };
}
