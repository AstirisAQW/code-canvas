import { describe, expect, it } from 'vitest';
import type { FileNodeData } from '../types';
import { getLanguageForExtension, isAllowedFile } from '../workspace/filePolicy';
import { computeDependencyLayers } from './dependencyLayers';
import { parseDependencies } from './importParser';

describe('graph domain', () => {
  it('resolves relative imports to export lines and assigns dependency layers left-to-right', () => {
    const files: FileNodeData[] = [
      {
        name: 'App.tsx',
        path: '/src/App.tsx',
        language: 'typescript',
        content: [
          "import { useAuth } from './hooks/useAuth';",
          'export default function App() { return useAuth(); }',
        ].join('\n'),
      },
      {
        name: 'useAuth.ts',
        path: '/src/hooks/useAuth.ts',
        language: 'typescript',
        content: [
          "import { fetchUser } from '../api/auth';",
          'export function useAuth() { return fetchUser(); }',
        ].join('\n'),
      },
      {
        name: 'auth.ts',
        path: '/src/api/auth.ts',
        language: 'typescript',
        content: ['// api', 'export async function fetchUser() { return null; }'].join('\n'),
      },
    ];

    const { edges, nodeConnections } = parseDependencies(files);
    expect(edges).toHaveLength(2);
    expect(nodeConnections['/src/App.tsx'].imports).toEqual([0]);
    expect(nodeConnections['/src/hooks/useAuth.ts'].exports).toEqual([1]);
    expect(nodeConnections['/src/api/auth.ts'].exports).toEqual([1]);

    const layers = computeDependencyLayers(files, edges);
    expect(layers.get('/src/App.tsx')).toBe(0);
    expect(layers.get('/src/hooks/useAuth.ts')).toBe(1);
    expect(layers.get('/src/api/auth.ts')).toBe(2);
  });

  it('resolves side-effect imports such as CSS stylesheets', () => {
    const files: FileNodeData[] = [
      {
        name: 'main.tsx',
        path: '/src/main.tsx',
        language: 'typescript',
        content: ["import './index.css';", 'console.log("boot");'].join('\n'),
      },
      {
        name: 'index.css',
        path: '/src/index.css',
        language: 'css',
        content: '.app { color: white; }',
      },
    ];

    const { edges, nodeConnections } = parseDependencies(files);
    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe('/src/main.tsx');
    expect(edges[0].target).toBe('/src/index.css');
    expect(nodeConnections['/src/main.tsx'].imports).toEqual([0]);
    expect(nodeConnections['/src/index.css'].exports).toEqual([0]);
  });

  it('resolves multi-line Prettier imports and barrel re-exports while ignoring commented imports', () => {
    const files: FileNodeData[] = [
      {
        name: 'Consumer.tsx',
        path: '/src/Consumer.tsx',
        language: 'typescript',
        content: [
          "// import { Ghost } from './barrel';",
          '/* import {',
          "  Fake,",
          "} from './utils'; */",
          'import {',
          '  type HelperConfig,',
          '  formatLabel as fmt,',
          "} from './barrel';",
        ].join('\n'),
      },
      {
        name: 'barrel.ts',
        path: '/src/barrel.ts',
        language: 'typescript',
        content: [
          'export {',
          '  formatLabel,',
          '  type HelperConfig,',
          "} from './utils';",
          "export * from './constants';",
        ].join('\n'),
      },
      {
        name: 'utils.ts',
        path: '/src/utils.ts',
        language: 'typescript',
        content: [
          'export interface HelperConfig { id: string }',
          'export function formatLabel(v: string) { return v; }',
        ].join('\n'),
      },
      {
        name: 'constants.ts',
        path: '/src/constants.ts',
        language: 'typescript',
        content: 'export const VERSION = 1;',
      },
    ];

    const { edges, nodeConnections } = parseDependencies(files);
    expect(edges.map((e) => [e.source, e.sourceLine, e.target, e.targetLine])).toEqual([
      ['/src/Consumer.tsx', 4, '/src/barrel.ts', 0],
      ['/src/barrel.ts', 0, '/src/utils.ts', 0],
      ['/src/barrel.ts', 4, '/src/constants.ts', 0],
    ]);
    expect(nodeConnections['/src/Consumer.tsx'].imports).toEqual([4]);
    expect(nodeConnections['/src/barrel.ts'].imports).toEqual([0, 4]);
  });

  it('wires named imports to named exports instead of an earlier export default', () => {
    const files: FileNodeData[] = [
      {
        name: 'NamedConsumer.tsx',
        path: '/src/NamedConsumer.tsx',
        language: 'typescript',
        content: "import { helper } from './mixed';\nexport const x = helper();",
      },
      {
        name: 'DefaultConsumer.tsx',
        path: '/src/DefaultConsumer.tsx',
        language: 'typescript',
        content: "import Main from './mixed';\nexport const y = Main();",
      },
      {
        name: 'mixed.ts',
        path: '/src/mixed.ts',
        language: 'typescript',
        content: [
          'export default function Main() { return 1; }',
          '',
          'export function helper() { return 2; }',
        ].join('\n'),
      },
    ];

    const { edges } = parseDependencies(files);
    expect(edges.map((e) => [e.source, e.target, e.targetLine])).toEqual([
      ['/src/NamedConsumer.tsx', '/src/mixed.ts', 2],
      ['/src/DefaultConsumer.tsx', '/src/mixed.ts', 0],
    ]);
  });

  it('resolves TypeScript ESM .js specifiers and avoids export symbol prefix collisions', () => {
    const files: FileNodeData[] = [
      {
        name: 'App.tsx',
        path: '/src/App.tsx',
        language: 'tsx',
        content: "import { useAuth } from './auth.js';\nexport const x = useAuth();",
      },
      {
        name: 'auth.ts',
        path: '/src/auth.ts',
        language: 'typescript',
        content: [
          'export const useAuthConfig = { enabled: true };',
          'export function useAuth() { return useAuthConfig; }',
        ].join('\n'),
      },
    ];

    const { edges } = parseDependencies(files);
    expect(edges.map((e) => [e.source, e.target, e.targetLine])).toEqual([
      ['/src/App.tsx', '/src/auth.ts', 1],
    ]);
  });

  it('places files imported by a cycle to the right of the cycle', () => {
    const files: FileNodeData[] = [
      { name: 'App.tsx', path: '/src/App.tsx', language: 'tsx', content: "import './a';" },
      { name: 'a.ts', path: '/src/a.ts', language: 'typescript', content: "import './b';\nimport './c';" },
      { name: 'b.ts', path: '/src/b.ts', language: 'typescript', content: "import './a';" },
      { name: 'c.ts', path: '/src/c.ts', language: 'typescript', content: 'export const C = 1;' },
    ];

    const { edges } = parseDependencies(files);
    const layers = computeDependencyLayers(files, edges);
    expect(layers.get('/src/App.tsx')).toBe(0);
    expect(layers.get('/src/a.ts')).toBe(1);
    expect(layers.get('/src/b.ts')).toBe(2);
    expect(layers.get('/src/c.ts')).toBe(2);
  });

  it('handles uppercase file extensions consistently in filePolicy', () => {
    expect(isAllowedFile('App.TSX')).toBe(true);
    expect(isAllowedFile('Notes.MD')).toBe(true);
    expect(getLanguageForExtension('.TSX')).toBe('tsx');
    expect(getLanguageForExtension('.MD')).toBe('markdown');
  });

  it('keeps side-effect imports separate from following imports and resolves .tsx over .css and trailing slashes', () => {
    const files: FileNodeData[] = [
      {
        name: 'main.tsx',
        path: '/src/main.tsx',
        language: 'tsx',
        content: [
          "import './index.css'",
          "import App from './App.tsx'",
          "import { Button } from './Button'",
          "import { helper } from './utils/'",
        ].join('\n'),
      },
      {
        name: 'index.css',
        path: '/src/index.css',
        language: 'css',
        content: 'body { margin: 0; }',
      },
      {
        name: 'App.tsx',
        path: '/src/App.tsx',
        language: 'tsx',
        content: ['// app', 'export default function App() { return null; }'].join('\n'),
      },
      {
        name: 'Button.css',
        path: '/src/Button.css',
        language: 'css',
        content: '.btn { color: red; }',
      },
      {
        name: 'Button.tsx',
        path: '/src/Button.tsx',
        language: 'tsx',
        content: 'export function Button() { return null; }',
      },
      {
        name: 'index.ts',
        path: '/src/utils/index.ts',
        language: 'typescript',
        content: 'export const helper = () => 1;',
      },
    ];

    const { edges } = parseDependencies(files);
    expect(edges.map((e) => [e.sourceLine, e.target, e.targetLine])).toEqual([
      [0, '/src/index.css', 0],
      [1, '/src/App.tsx', 1],
      [2, '/src/Button.tsx', 0],
      [3, '/src/utils/index.ts', 0],
    ]);
  });

  it('does not cross local export braces into later re-exports and ignores commented exports or template fixtures', () => {
    const files: FileNodeData[] = [
      {
        name: 'barrel.ts',
        path: '/src/barrel.ts',
        language: 'typescript',
        content: [
          'const local = 1;',
          'export { local };',
          "const fixture = `import { fake } from './helper';`;",
          "export { helper } from './helper';",
        ].join('\n'),
      },
      {
        name: 'helper.ts',
        path: '/src/helper.ts',
        language: 'typescript',
        content: [
          '// export function helper() {}',
          'export function helper() { return 42; }',
        ].join('\n'),
      },
    ];

    const { edges } = parseDependencies(files);
    expect(edges.map((e) => [e.sourceLine, e.target, e.targetLine])).toEqual([
      [3, '/src/helper.ts', 1],
    ]);
  });
});
