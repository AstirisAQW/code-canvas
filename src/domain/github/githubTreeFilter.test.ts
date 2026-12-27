import { describe, expect, it } from 'vitest';
import { MAX_FILE_SIZE_BYTES } from '../workspace/filePolicy';
import { filterGitHubTree, summarizeSubfolders, type GitHubTreeEntry } from './githubTreeFilter';

describe('githubTreeFilter domain', () => {
  const sampleTree: GitHubTreeEntry[] = [
    { path: 'package.json', type: 'blob', size: 1200 },
    { path: 'README.md', type: 'blob', size: 800 },
    { path: 'node_modules/pkg/index.js', type: 'blob', size: 500 },
    { path: 'dist/bundle.js', type: 'blob', size: 500 },
    { path: 'assets/logo.png', type: 'blob', size: 4000 },
    { path: 'src/huge.ts', type: 'blob', size: MAX_FILE_SIZE_BYTES + 10 },
    { path: 'src/App.tsx', type: 'blob', size: 420 },
    { path: 'src/utils/format.ts', type: 'blob', size: 210 },
    { path: 'packages/core/index.ts', type: 'blob', size: 150 },
    { path: 'packages/core/types.ts', type: 'blob', size: 180 },
    { path: 'packages/ui/Button.tsx', type: 'blob', size: 300 },
    { path: 'src', type: 'tree' },
  ];

  it('filters entries using filePolicy and tracks skipped counts', () => {
    const { matched, summary } = filterGitHubTree(sampleTree);

    expect(matched.map((file) => file.workspacePath)).toEqual([
      '/packages/core/index.ts',
      '/packages/core/types.ts',
      '/packages/ui/Button.tsx',
      '/src/App.tsx',
      '/src/utils/format.ts',
    ]);
    expect(summary).toEqual({
      skippedLarge: 1,
      skippedUnsupported: 3,
      readErrors: 0,
    });
  });

  it('hides folders whose name starts with a dot, unless one is opened directly', () => {
    const tree: GitHubTreeEntry[] = [
      { path: '.vscode', type: 'tree' },
      { path: '.github/guide.md', type: 'blob', size: 10 },
      { path: 'src/.storybook/main.ts', type: 'blob', size: 10 },
      { path: 'src/a.ts', type: 'blob', size: 10 },
    ];
    expect(filterGitHubTree(tree).matched.map((file) => file.repoPath)).toEqual(['src/a.ts']);
    expect(summarizeSubfolders(tree).folders.map((folder) => folder.name)).toEqual(['src']);
    expect(filterGitHubTree(tree, '.github').matched).toHaveLength(1);
  });

  it('scopes entries to a subpath and normalizes workspace paths relative to it', () => {
    const { matched } = filterGitHubTree(sampleTree, 'packages/core');
    expect(matched.map((file) => [file.repoPath, file.workspacePath])).toEqual([
      ['packages/core/index.ts', '/index.ts'],
      ['packages/core/types.ts', '/types.ts'],
    ]);
  });

  it('summarizes immediate subfolders sorted by supported file count', () => {
    const rootSummary = summarizeSubfolders(sampleTree);
    expect(rootSummary).toEqual({
      totalFiles: 5,
      rootFileCount: 0,
      folders: [
        { name: 'packages', subpath: 'packages', fileCount: 3 },
        { name: 'src', subpath: 'src', fileCount: 2 },
      ],
    });

    const packagesSummary = summarizeSubfolders(sampleTree, 'packages');
    expect(packagesSummary).toEqual({
      totalFiles: 3,
      rootFileCount: 0,
      folders: [
        { name: 'core', subpath: 'packages/core', fileCount: 2 },
        { name: 'ui', subpath: 'packages/ui', fileCount: 1 },
      ],
    });
  });
});
