export interface ExclusiveLoadCallbacks {
  onLoadingStart: () => void;
  onLoadingEnd: () => void;
}

export interface ExclusiveLoadOptions {
  signal?: AbortSignal;
  trackLoading?: boolean;
  deferLoadingStart?: boolean;
}

export function createExclusiveLoadRunner(callbacks: ExclusiveLoadCallbacks) {
  let activeController: AbortController | null = null;
  let activeTracksLoading = false;

  const cancel = () => {
    const controller = activeController;
    const wasTracking = activeTracksLoading;
    activeController = null;
    activeTracksLoading = false;
    controller?.abort();
    if (wasTracking) {
      callbacks.onLoadingEnd();
    }
  };

  const run = async <T>(
    task: (context: { signal: AbortSignal; markStarted: () => void }) => Promise<T>,
    options: ExclusiveLoadOptions = {},
  ): Promise<T> => {
    const { signal: externalSignal, trackLoading = true, deferLoadingStart = false } = options;

    const previous = activeController;
    const previousWasTracking = activeTracksLoading;
    const controller = new AbortController();
    activeController = controller;
    activeTracksLoading = trackLoading && !deferLoadingStart;
    previous?.abort();
    if (previousWasTracking && !activeTracksLoading) {
      callbacks.onLoadingEnd();
    }

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    const markStarted = () => {
      if (activeController === controller && trackLoading) {
        activeTracksLoading = true;
        callbacks.onLoadingStart();
      }
    };

    if (trackLoading && !deferLoadingStart) {
      callbacks.onLoadingStart();
    }

    try {
      return await task({ signal: controller.signal, markStarted });
    } finally {
      externalSignal?.removeEventListener('abort', onExternalAbort);
      if (activeController === controller) {
        const shouldEnd = activeTracksLoading;
        activeController = null;
        activeTracksLoading = false;
        if (shouldEnd) {
          callbacks.onLoadingEnd();
        }
      }
    }
  };

  return { run, cancel };
}
