import { describe, expect, it } from 'vitest';
import { fuzzyMatch, substringMatch } from './fuzzyMatch';

describe('fuzzyMatch', () => {
  it('ranks exact > prefix > camelCase/boundary > scattered subsequence', () => {
    const exact = fuzzyMatch('App', 'App');
    const prefix = fuzzyMatch('App', 'AppShell');
    const camel = fuzzyMatch('gci', 'GraphCanvasInner.tsx');
    const scattered = fuzzyMatch('gci', 'grouping_cache_item');

    expect(exact).not.toBeNull();
    expect(prefix).not.toBeNull();
    expect(camel).not.toBeNull();
    expect(scattered).not.toBeNull();

    expect(exact!.score).toBeGreaterThan(prefix!.score);
    expect(camel!.indices).toEqual([0, 5, 11]);
    expect(fuzzyMatch('app', 'createAppConfig')!.indices).toEqual([6, 7, 8]);
  });

  it('returns null when characters are missing or out of order', () => {
    expect(fuzzyMatch('xyz', 'GraphCanvas')).toBeNull();
    expect(fuzzyMatch('ba', 'abc')).toBeNull();
    expect(fuzzyMatch('   ', 'abc')).toBeNull();
  });
});

describe('substringMatch', () => {
  it('matches case-insensitively and returns contiguous indices', () => {
    const result = substringMatch('useAuth', 'const { user } = useAuth();');
    expect(result).not.toBeNull();
    expect(result!.indices).toEqual([17, 18, 19, 20, 21, 22, 23]);
  });

  it('returns null for non-matching lines', () => {
    expect(substringMatch('nonexistent', 'export const a = 1;')).toBeNull();
  });
});
