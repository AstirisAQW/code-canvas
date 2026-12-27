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

  it.each([
    ['a multi-line export list', "import { foo } from './b';", ['const foo = 1;', 'export {', '  foo,', '};'], 1],
    ['an "as default" export', "import foo from './b';", ['const foo = 1;', 'export { foo as default };'], 1],
    ['a renamed export', "import { foo } from './b';", ['export { foo as bar };', 'export { baz as foo };'], 1],
    [
      'an export after a nested template literal',
      "import { foo } from './b';",
      ["const t = `${x ? `it's` : ''}", 'more`;', 'export const foo = 1;'],
      2,
    ],
    ['a destructured export', "import { dec } from './b';", ['const s = 1;', 'export const {', '  inc,', '  x: dec = 1,', '} = s;'], 1],
    ['a second declarator', "import { b } from './b';", ['const s = 1;', 'export const a = 1, b = 2;'], 1],
    ['a namespace re-export', "import { ns } from './b';", ['const s = 1;', "export * as ns from './z';"], 1],
    ['a generator', "import { foo } from './b';", ['const x = 1;', 'export function *foo() {}'], 1],
  ])('finds the export line of %s', (_label, importLine, targetLines, expectedLine) => {
    const { edges } = parseDependencies([
      { name: 'a.ts', path: '/a.ts', language: 'typescript', content: importLine },
      { name: 'b.ts', path: '/b.ts', language: 'typescript', content: targetLines.join('\n') },
    ]);
    expect(edges.map((edge) => edge.targetLine)).toEqual([expectedLine]);
  });

  const file = (path: string, content: string, language = 'typescript') => ({
    name: path.split('/').pop()!,
    path,
    language,
    content,
  });

  it('points at the star re-export that provides the name', () => {
    const { edges } = parseDependencies([
      file('/a.ts', "import { b } from './index';"),
      file('/index.ts', "export * from './x';\nexport * from './y';"),
      file('/x.ts', "export * from './index';\nexport const a = 1;"),
      file('/y.ts', "export * from './z';"),
      file('/z.ts', 'export const b = 1;'),
    ]);
    expect(edges.find((edge) => edge.source === '/a.ts')?.targetLine).toBe(1);
  });

  it('links to declaration files, but prefers the real code', () => {
    const { edges } = parseDependencies([
      file('/a.ts', "import { b } from './types';\nimport { c } from './both';"),
      file('/types.d.ts', '\nexport declare const b: 1;'),
      file('/both.d.ts', 'export declare const c: 1;'),
      file('/both.js', 'export const c = 1;'),
    ]);
    expect(edges.map((edge) => [edge.target, edge.targetLine])).toEqual([
      ['/types.d.ts', 1],
      ['/both.js', 0],
    ]);
  });

  it('ignores example imports in documents', () => {
    const { edges } = parseDependencies([
      file('/r.md', "Example:\n\n    import { b } from './b';\n", 'markdown'),
      file('/b.ts', 'export const b = 1;'),
    ]);
    expect(edges).toEqual([]);
  });

  it('connects files that are imported on demand', () => {
    const { edges } = parseDependencies([
      file(
        '/app.tsx',
        [
          "const Home = lazy(() => import('./home'));",
          "const load = () => import(/* chunk */ './home');",
          "const text = \"import('./home')\";",
          "loader.import('./home');",
        ].join('\n'),
      ),
      file('/home.tsx', 'const Home = () => null;\nexport default Home;'),
    ]);
    expect(edges.map((edge) => [edge.sourceLine, edge.targetLine])).toEqual([
      [0, 1],
      [1, 1],
    ]);
  });

  it('joins an on-demand import to the named export that it uses', () => {
    const page = file('/page.tsx', 'const x = 1;\nexport default x;\nexport function Page() {}');
    const targetLine = (code: string) =>
      parseDependencies([file('/app.tsx', code), page]).edges[0].targetLine;

    expect(targetLine("lazy(() => import('./page').then((m) => ({ default: m.Page })));")).toBe(2);
    expect(targetLine("import('./page')\n  .then(m => m.Page);")).toBe(2);
    expect(targetLine("const { Page: P = null } = await import('./page');")).toBe(2);
    expect(targetLine("const { default: P } = await import('./page');")).toBe(1);
    expect(targetLine("import('./page').then((m) => m.default);")).toBe(1);
  });

  it('reads the code after an arrow function that returns a regular expression', () => {
    const { edges } = parseDependencies([
      file('/a.ts', "import { after } from './b';"),
      file('/b.ts', 'const hasTick = (s: string) => /`/.test(s);\nexport const after = 1;'),
    ]);
    expect(edges[0].targetLine).toBe(1);
  });

  it.each([
    ['on-demand imports', "{ a import('./x').then( ".repeat(20_000)],
    ['spaces after import', 'import' + ' '.repeat(200_000)],
    ['spaces inside an import', 'import a' + ' '.repeat(200_000) + 'b'],
    ['imports without a source', '\nimport a'.repeat(50_000)],
    ['open export braces', '\nexport { a'.repeat(40_000)],
    ['open destructured exports', 'export const { a '.repeat(30_000)],
    ['destructured types', 'export const {' + '}:a'.repeat(150_000)],
    ['long export lists', 'export const q = 1, '.repeat(25_000)],
    ['types in an export list', 'export const q = 1' + ',zz:a'.repeat(100_000)],
    ['open regular expressions', '(/['.repeat(150_000)],
  ])('reads a hostile file quickly: %s', (_name, content) => {
    const start = performance.now();
    parseDependencies([
      file('/hostile.ts', content),
      file('/user.ts', "import { zz } from './hostile';"),
    ]);
    // Normal time is far below one second. Without the limits it is many seconds.
    expect(performance.now() - start).toBeLessThan(4000);
  });
});
