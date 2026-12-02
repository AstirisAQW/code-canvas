import { describe, expect, it } from 'vitest';
import { createExclusiveLoadRunner } from './exclusiveLoad';

describe('createExclusiveLoadRunner', () => {
  it('aborts an older load when a newer load starts without clearing the newer loading state', async () => {
    let loading = false;
    const runner = createExclusiveLoadRunner({
      onLoadingStart: () => {
        loading = true;
      },
      onLoadingEnd: () => {
        loading = false;
      },
    });

    let resolveFirst!: () => void;
    let firstAborted = false;
    const first = runner.run(
      ({ signal }) =>
        new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => {
            firstAborted = true;
            resolve();
          });
          resolveFirst = resolve;
        }),
    );

    expect(loading).toBe(true);

    let resolveSecond!: (value: string) => void;
    const second = runner.run(
      () =>
        new Promise<string>((resolve) => {
          resolveSecond = resolve;
        }),
    );

    await first;
    expect(firstAborted).toBe(true);
    expect(loading).toBe(true);

    resolveSecond('done');
    expect(await second).toBe('done');
    expect(loading).toBe(false);
    expect(resolveFirst).toBeTypeOf('function');
  });

  it('cancels active load and resets loading state immediately on cancel()', async () => {
    let loading = false;
    const runner = createExclusiveLoadRunner({
      onLoadingStart: () => {
        loading = true;
      },
      onLoadingEnd: () => {
        loading = false;
      },
    });

    let aborted = false;
    const task = runner.run(
      ({ signal }) =>
        new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => {
            aborted = true;
            resolve();
          });
        }),
    );

    expect(loading).toBe(true);
    runner.cancel();
    await task;
    expect(aborted).toBe(true);
    expect(loading).toBe(false);
  });

  it('forwards external AbortSignal to the active load', async () => {
    let loading = false;
    const runner = createExclusiveLoadRunner({
      onLoadingStart: () => {
        loading = true;
      },
      onLoadingEnd: () => {
        loading = false;
      },
    });

    const external = new AbortController();
    let innerAborted = false;

    const task = runner.run(
      ({ signal }) =>
        new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => {
            innerAborted = true;
            resolve();
          });
        }),
      { signal: external.signal },
    );

    external.abort();
    await task;
    expect(innerAborted).toBe(true);
    expect(loading).toBe(false);
  });

  it('resets loading when a deferred or untracked load preempts an active tracked load', async () => {
    let loading = false;
    const runner = createExclusiveLoadRunner({
      onLoadingStart: () => {
        loading = true;
      },
      onLoadingEnd: () => {
        loading = false;
      },
    });

    const first = runner.run(
      ({ signal }) =>
        new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => resolve());
        }),
    );
    expect(loading).toBe(true);

    const deferred = runner.run(async () => 'cancelled-before-start', {
      deferLoadingStart: true,
    });

    expect(loading).toBe(false);
    await first;
    expect(await deferred).toBe('cancelled-before-start');
    expect(loading).toBe(false);
  });
});
