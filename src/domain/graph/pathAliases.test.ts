import { describe, expect, it } from 'vitest';
import type { AliasConfigs, FileNodeData } from '../types';
import { parseDependencies } from './importParser';
import { createAliasResolver } from './pathAliases';

const file = (path: string, content = '', language = 'typescript'): FileNodeData => ({
  name: path.split('/').pop()!,
  path,
  content,
  language,
});

const configs = (files: Record<string, unknown>, root = ''): AliasConfigs => ({
  root,
  files: Object.entries(files).map(([path, value]) => ({
    path,
    content: typeof value === 'string' ? value : JSON.stringify(value),
  })),
});

const paths = (map: Record<string, string[]>, more = {}) => ({
  compilerOptions: { paths: map, ...more },
});

describe('createAliasResolver', () => {
  it('reads a config with comments and trailing commas', () => {
    const resolve = createAliasResolver(
      configs({
        '/tsconfig.json': '{ // main\n "compilerOptions": { /* a */ "paths": { "@/*": ["./app/*"], }, }, }',
      }),
    );
    expect(resolve('/app/a.ts', '@/ui/Button')).toEqual(['/app/ui/Button']);
    expect(resolve('/app/a.ts', 'react')).toEqual([]);
  });

  it('prefers an exact pattern, then the longest prefix, and keeps the target order', () => {
    const resolve = createAliasResolver(
      configs({
        '/tsconfig.json': paths({
          '@/*': ['src/*'],
          '@/ui/*': ['ui/*', 'old-ui/*'],
          '@/ui/theme': ['theme/main'],
        }),
      }),
    );
    expect(resolve('/a.ts', '@/ui/theme')).toEqual(['/theme/main']);
    expect(resolve('/a.ts', '@/ui/Card')).toEqual(['/ui/Card', '/old-ui/Card']);
    expect(resolve('/a.ts', '@/lib')).toEqual(['/src/lib']);
  });

  it('uses baseUrl for paths and for plain imports', () => {
    const resolve = createAliasResolver(
      configs({ '/jsconfig.json': paths({ '~/*': ['lib/*'] }, { baseUrl: './src' }) }),
    );
    expect(resolve('/src/a.js', '~/x')).toEqual(['/src/lib/x', '/src/~/x']);
    expect(resolve('/src/a.js', 'components/Nav')).toEqual(['/src/components/Nav']);
  });

  it('uses the closest config with aliases, and all configs in that folder', () => {
    const resolve = createAliasResolver(
      configs({
        '/tsconfig.json': paths({ '@/*': ['src/*'] }),
        '/packages/web/tsconfig.json': { references: [{ path: './tsconfig.app.json' }] },
        '/packages/web/tsconfig.app.json': paths({ '@/*': ['app/*'] }),
        '/packages/web/tests/tsconfig.json': {},
      }),
    );
    expect(resolve('/packages/web/tests/a.ts', '@/x')).toEqual(['/packages/web/app/x']);
    expect(resolve('/packages/api/a.ts', '@/x')).toEqual(['/src/x']);
  });

  it('follows extends from the folder of the parent, and stops on a circle', () => {
    const resolve = createAliasResolver(
      configs({
        '/app/tsconfig.json': { extends: ['../config/base', '@tsconfig/node20'] },
        '/loop/tsconfig.json': { extends: './tsconfig.b.json' },
        '/loop/tsconfig.b.json': { extends: './tsconfig.json', ...paths({ '#/*': ['x/*'] }) },
      }),
      [file('/config/base.json', JSON.stringify(paths({ '@/*': ['../shared/*'] })), 'json')],
    );
    expect(resolve('/app/a.ts', '@/x')).toEqual(['/shared/x']);
    expect(resolve('/loop/a.ts', '#/y')).toContain('/loop/x/y');
  });

  it('uses a config above the opened folder and hides files outside it', () => {
    const resolve = createAliasResolver(
      configs({ '/tsconfig.json': paths({ '@/*': ['web/src/*'], 'api/*': ['api/*'] }) }, '/web/src'),
    );
    expect(resolve('/pages/a.ts', '@/ui/Card')).toEqual(['/ui/Card']);
    expect(resolve('/pages/a.ts', 'api/user')).toEqual([]);
  });

  it.each([
    ['no config', {}],
    ['a broken config', { '/tsconfig.json': '{ "compilerOptions": ' }],
    ['a config without aliases', { '/tsconfig.json': { compilerOptions: null } }],
    ['wrong value types', { '/tsconfig.json': { extends: 5, compilerOptions: { paths: { 'a/*': 3 } } } }],
  ])('guesses only the usual meaning of @/ with %s', (_label, files) => {
    const resolve = createAliasResolver(configs(files));
    expect(resolve('/a.ts', '@/x')).toEqual(['/x', '/src/x']);
    expect(resolve('/a.ts', '@scope/x')).toEqual([]);
    expect(resolve('/a.ts', 'a/b')).toEqual([]);
  });
});

describe('parseDependencies with aliases', () => {
  it('draws lines for alias imports and star re-exports, but not for packages', () => {
    const files = [
      file('/src/a.ts', "import React from 'react';\nimport { b } from '@/lib';\nimport '@/style.css';"),
      file('/src/lib/index.ts', "\nexport * from '@/lib/b';"),
      file('/src/lib/b.ts', '\n\nexport const b = 1;'),
      file('/src/style.css', '', 'css'),
    ];
    const resolve = createAliasResolver(configs({ '/tsconfig.json': paths({ '@/*': ['src/*'] }) }));
    const { edges } = parseDependencies(files, resolve);
    expect(edges.map((edge) => [edge.source, edge.sourceLine, edge.target, edge.targetLine])).toEqual([
      ['/src/a.ts', 1, '/src/lib/index.ts', 1],
      ['/src/a.ts', 2, '/src/style.css', 0],
      ['/src/lib/index.ts', 1, '/src/lib/b.ts', 0],
    ]);
  });
});
