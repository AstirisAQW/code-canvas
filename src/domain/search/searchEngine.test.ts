import { describe, expect, it } from 'vitest';
import type { FileNodeData, RecentJump } from '../types';
import { buildSearchIndex, executeSearch } from './searchEngine';

function createFixtureFiles(): FileNodeData[] {
  return [
    {
      name: 'App.tsx',
      path: '/src/App.tsx',
      language: 'typescript',
      content: [
        "import { useAuth } from './hooks/useAuth';",
        'export default function App() {',
        '  const { user } = useAuth();',
        '  return <div>{user}</div>;',
        '}',
      ].join('\n'),
    },
    {
      name: 'useAuth.ts',
      path: '/src/hooks/useAuth.ts',
      language: 'typescript',
      content: [
        'export function useAuth() {',
        '  const token = "abc";',
        '  const token2 = "def";',
        '  const token3 = "ghi";',
        '  const token4 = "jkl";',
        '  const token5 = "mno";',
        '  const token6 = "pqr";',
        '  return { token, token2, token3, token4, token5, token6 };',
        '}',
      ].join('\n'),
    },
  ];
}

describe('searchEngine', () => {
  it('shows recent jumps and workspace files when query is empty', () => {
    const index = buildSearchIndex(createFixtureFiles());
    const recentJumps: RecentJump[] = [
      {
        key: 'symbol:/src/hooks/useAuth.ts:0:useAuth',
        kind: 'symbol',
        filePath: '/src/hooks/useAuth.ts',
        fileName: 'useAuth.ts',
        line: 0,
        label: 'useAuth',
        symbolKind: 'function',
        exported: true,
      },
    ];

    const response = executeSearch(index, {
      query: '',
      tab: 'all',
      hiddenPaths: new Set(['/src/App.tsx']),
      recentJumps,
    });

    expect(response.sections.map((s) => s.id)).toEqual(['recent', 'files']);
    expect(response.sections[0].items[0].kind).toBe('symbol');
    expect(response.counts.all).toBe(3);
    expect(response.sections[1].items.find((i) => i.filePath === '/src/App.tsx')?.isHidden).toBe(
      true,
    );
  });

  it('skips full-text code search for 1-character queries and enables it at >= 2 chars', () => {
    const index = buildSearchIndex(createFixtureFiles());

    const oneChar = executeSearch(index, {
      query: 't',
      tab: 'all',
      hiddenPaths: new Set(),
      recentJumps: [],
    });
    expect(oneChar.codeSearchSkippedShortQuery).toBe(true);
    expect(oneChar.counts.code).toBe(0);

    const twoChars = executeSearch(index, {
      query: 'to',
      tab: 'all',
      hiddenPaths: new Set(),
      recentJumps: [],
    });
    expect(twoChars.codeSearchSkippedShortQuery).toBe(false);
    expect(twoChars.counts.code).toBeGreaterThan(0);
  });

  it('caps code hits per file in All view and reports overflow for switching to Code tab', () => {
    const index = buildSearchIndex(createFixtureFiles());

    const allView = executeSearch(index, {
      query: 'token',
      tab: 'all',
      hiddenPaths: new Set(),
      recentJumps: [],
    });

    const codeSection = allView.sections.find((s) => s.id === 'code');
    expect(codeSection).toBeDefined();
    expect(codeSection!.items).toHaveLength(3);
    expect(codeSection!.overflowCount).toBe(4);
    expect(codeSection!.targetTab).toBe('code');

    const codeTab = executeSearch(index, {
      query: 'token',
      tab: 'code',
      hiddenPaths: new Set(),
      recentJumps: [],
    });
    const expandedCodeSection = codeTab.sections.find((s) => s.id === 'code');
    expect(expandedCodeSection!.items).toHaveLength(5);
    expect(expandedCodeSection!.overflowCount).toBe(2);
  });

  it('caps file results to 8 in All view and expands up to 50 in Files tab', () => {
    const manyFiles: FileNodeData[] = Array.from({ length: 15 }, (_, idx) => ({
      name: `item-${idx}.ts`,
      path: `/src/item-${idx}.ts`,
      language: 'typescript',
      content: `export const item${idx} = ${idx};`,
    }));
    const index = buildSearchIndex(manyFiles);

    const allView = executeSearch(index, {
      query: 'item',
      tab: 'all',
      hiddenPaths: new Set(),
      recentJumps: [],
    });
    const fileSection = allView.sections.find((s) => s.id === 'files');
    expect(fileSection!.items).toHaveLength(8);
    expect(fileSection!.overflowCount).toBe(7);

    const filesTab = executeSearch(index, {
      query: 'item',
      tab: 'files',
      hiddenPaths: new Set(),
      recentJumps: [],
    });
    expect(filesTab.sections[0].items).toHaveLength(15);
    expect(filesTab.sections[0].overflowCount).toBe(0);
  });
});
