import { describe, expect, it } from 'vitest';
import type { FileNodeData } from '../types';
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
});
