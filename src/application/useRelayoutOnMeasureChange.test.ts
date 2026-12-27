import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileFlowNode } from '../infrastructure/reactflow/graphAdapter';
import {
  addHeightChange,
  removeHeightChange,
  useRelayoutOnMeasureChange,
  type PendingLayoutUpdate,
} from './useRelayoutOnMeasureChange';

// Runs the hook without a browser: refs are kept between renders, effects run at once.
const react = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  refIndex: 0,
  cleanup: undefined as (() => void) | void,
}));
vi.mock('react', () => ({
  useRef: (initial: unknown) => (react.refs[react.refIndex++] ??= { current: initial }),
  useEffect: (effect: () => (() => void) | void) => {
    react.cleanup?.();
    react.cleanup = effect();
  },
}));

describe('useRelayoutOnMeasureChange', () => {
  const onShift = vi.fn();
  const onRelayoutAll = vi.fn();
  const onComplete = vi.fn();

  function render(pending: PendingLayoutUpdate, height: number) {
    react.refIndex = 0;
    const nodes = [{ id: '/a.ts', measured: { width: 400, height } }] as FileFlowNode[];
    // eslint-disable-next-line react-hooks/rules-of-hooks -- React is replaced above.
    useRelayoutOnMeasureChange(pending, nodes, onShift, onRelayoutAll, onComplete);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    vi.clearAllMocks();
    react.refs = [];
    react.cleanup = undefined;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('moves the cards below when the new height arrives late', () => {
    const pending = addHeightChange(null, '/a.ts', 48);
    render(pending, 48);
    vi.advanceTimersByTime(1000);
    expect(onComplete).not.toHaveBeenCalled();

    render(pending, 900);
    expect(onShift).toHaveBeenCalledExactlyOnceWith('/a.ts', 852);
    expect(removeHeightChange(pending, '/a.ts')).toBeNull();
  });

  it('remembers every card when several open before they are measured', () => {
    const first = addHeightChange(null, '/a.ts', 48);
    const both = addHeightChange(first, '/b.ts', 60);
    render(both, 900);
    expect(onShift).toHaveBeenCalledExactlyOnceWith('/a.ts', 852);
    expect(removeHeightChange(both, '/a.ts')).toEqual(addHeightChange(null, '/b.ts', 60));

    // A second click on the same card must not replace the height the map was placed with.
    expect(addHeightChange(first, '/a.ts', 900)).toEqual(first);
    expect(addHeightChange({ kind: 'all' }, '/a.ts', 48)).toEqual({ kind: 'all' });
  });

  it('places all cards only after late heights arrive', () => {
    const pending = { kind: 'all' } as const;
    render(pending, 48);
    vi.advanceTimersByTime(1000);
    expect(onRelayoutAll).not.toHaveBeenCalled();

    render(pending, 900);
    vi.advanceTimersByTime(100);
    expect(onRelayoutAll).toHaveBeenCalledOnce();
  });

  it('stops waiting when the height never changes', () => {
    render(addHeightChange(null, '/a.ts', 48), 48);
    vi.advanceTimersByTime(3000);
    expect(onShift).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledOnce();
  });
});
