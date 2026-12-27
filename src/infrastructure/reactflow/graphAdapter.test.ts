import { describe, expect, it } from 'vitest';
import { GRAPH_THEME_COLORS } from '../../presentation/theme/graphTheme';
import {
  applyNavigationTarget,
  applyNodeDimming,
  buildFlowGraph,
  buildFocusView,
  canExpandAllNodes,
  EXPAND_ALL_LINE_LIMIT,
  isInFocusView,
  LARGE_FILE_LINE_THRESHOLD,
  relayoutByMeasuredSize,
  setAllNodesCollapsed,
  shiftColumnNodesBelow,
  styleFocusEdges,
  type DependencyFlowEdge,
  type FileFlowNode,
} from './graphAdapter';

function makeNode(
  id: string,
  overrides: Partial<FileFlowNode> & { layer?: number; dimmed?: boolean } = {},
): FileFlowNode {
  const { layer = 0, dimmed = false, ...nodeOverrides } = overrides;
  return {
    id,
    type: 'fileNode',
    position: { x: layer * 700, y: 0 },
    data: {
      file: { name: id.split('/').pop() ?? id, path: id, content: 'export const x = 1;', language: 'typescript' },
      connections: { imports: [], exports: [] },
      importCount: 0,
      importerCount: 0,
      lineCount: 1,
      layer,
      collapsed: false,
      dimmed,
      highlightedLine: null,
      onToggleCollapse: () => {},
    },
    ...nodeOverrides,
  };
}

describe('focus view', () => {
  const link = (source: string, target: string): DependencyFlowEdge => ({
    id: `${source}>${target}`,
    source,
    target,
  });

  it('puts importers left, imports right, and hides the rest without moving the map', () => {
    const nodes = ['/user', '/file', '/dep', '/both', '/far'].map((id) =>
      makeNode(id, { layer: 3, measured: { width: 100, height: 50 } }),
    );
    const edges = [
      link('/user', '/file'),
      link('/file', '/dep'),
      link('/file', '/both'),
      link('/both', '/file'),
      link('/dep', '/far'),
    ];
    const before = structuredClone(nodes.map((node) => node.position));

    const view = buildFocusView(nodes, edges, '/file');
    const x = (id: string) => view.visibleNodes.find((node) => node.id === id)!.position.x;
    expect(x('/user')).toBeLessThan(x('/file'));
    expect(x('/dep')).toBeGreaterThan(x('/file'));
    expect(x('/both')).toBe(x('/dep'));
    expect(view.nodes.map((node) => Boolean(node.hidden))).toEqual([false, false, false, false, true]);
    expect(view.edges).toHaveLength(4);
    expect(nodes.map((node) => node.position)).toEqual(before);
    expect(nodes.some((node) => node.hidden)).toBe(false);

    expect(isInFocusView(edges, '/file', '/user')).toBe(true);
    expect(isInFocusView(edges, '/file', '/far')).toBe(false);
  });

  it('uses more columns for a file with many users, without overlaps', () => {
    const users = Array.from({ length: 20 }, (_, index) => `/u${index}`);
    const nodes = [...users, '/file'].map((id) =>
      makeNode(id, { measured: { width: 100, height: 50 } }),
    );
    const { visibleNodes } = buildFocusView(nodes, users.map((id) => link(id, '/file')), '/file');
    const places = visibleNodes.map(({ position }) => `${position.x},${position.y}`);
    expect(new Set(places).size).toBe(21);
    expect(new Set(visibleNodes.map((node) => node.position.x)).size).toBe(4);
    expect(Math.max(...visibleNodes.map((node) => node.position.x))).toBe(
      visibleNodes.find((node) => node.id === '/file')!.position.x,
    );
  });
});

describe('graphAdapter', () => {
  it('opens a few long files collapsed when together they are over the line limit', () => {
    const makeFiles = (totalLines: number) =>
      Array.from({ length: 10 }, (_, index) => ({
        name: `f${index}.ts`,
        path: `/f${index}.ts`,
        language: 'typescript',
        content: '\n'.repeat(totalLines / 10 - 1),
      }));

    const atLimit = buildFlowGraph(makeFiles(EXPAND_ALL_LINE_LIMIT), () => {});
    expect(atLimit.autoCollapsed).toBe(false);
    expect(canExpandAllNodes(atLimit.nodes)).toBe(true);

    const overLimit = buildFlowGraph(makeFiles(EXPAND_ALL_LINE_LIMIT + 10), () => {});
    expect(overLimit.nodes.every((node) => node.data.collapsed)).toBe(true);
    expect(canExpandAllNodes(overLimit.nodes)).toBe(false);
  });

  it('styles outgoing/incoming edges distinctly and dims unrelated nodes', () => {
    const nodes = [makeNode('/a.ts'), makeNode('/b.ts'), makeNode('/c.ts'), makeNode('/d.ts')];
    const edges: DependencyFlowEdge[] = [
      { id: 'e1', source: '/a.ts', target: '/b.ts', data: { sourceLine: 0, targetLine: 0 } },
      { id: 'e2', source: '/b.ts', target: '/c.ts', data: { sourceLine: 0, targetLine: 0 } },
    ];

    const { edges: styledEdges, connectedIds } = styleFocusEdges(
      edges,
      '/b.ts',
      GRAPH_THEME_COLORS.dark,
    );

    expect(styledEdges[0].style?.stroke).toBe(GRAPH_THEME_COLORS.dark.edgeIncoming);
    expect(styledEdges[0].style?.strokeDasharray).toBe('6 4');
    expect(styledEdges[0].animated).toBe(false);
    expect(styledEdges[1].style?.stroke).toBe(GRAPH_THEME_COLORS.dark.edgeOutgoing);
    expect(styledEdges[1].style?.strokeDasharray).toBeUndefined();

    const dimmedNodes = applyNodeDimming(nodes, connectedIds);
    expect(dimmedNodes.map((n) => [n.id, n.data.dimmed])).toEqual([
      ['/a.ts', false],
      ['/b.ts', false],
      ['/c.ts', false],
      ['/d.ts', true],
    ]);

    const reset = applyNodeDimming(dimmedNodes, null);
    expect(reset.every((n) => !n.data.dimmed)).toBe(true);
    expect(applyNodeDimming(reset, null)).toBe(reset);
  });

  it('shifts only nodes below target in the same column', () => {
    const nodes = [
      makeNode('/top.ts', { position: { x: 0, y: 0 } }),
      makeNode('/above.ts', { position: { x: 20, y: -100 } }),
      makeNode('/below.ts', { position: { x: 40, y: 200 } }),
      makeNode('/other-col.ts', { position: { x: 700, y: 200 } }),
    ];

    const shifted = shiftColumnNodesBelow(nodes, '/top.ts', 150);
    expect(shifted.map((n) => [n.id, n.position.y])).toEqual([
      ['/top.ts', 0],
      ['/above.ts', -100],
      ['/below.ts', 350],
      ['/other-col.ts', 200],
    ]);
  });

  it('restacks columns by measured size', () => {
    const nodes = [
      makeNode('/l0-a.ts', { layer: 0, measured: { width: 420, height: 100 } }),
      makeNode('/l0-b.ts', { layer: 0, measured: { width: 450, height: 120 } }),
      makeNode('/l1-a.ts', { layer: 1, measured: { width: 400, height: 80 } }),
    ];

    const laidOut = relayoutByMeasuredSize(nodes);
    expect(relayoutByMeasuredSize(laidOut)).toBe(laidOut);
    expect(laidOut.map((n) => [n.id, n.position])).toEqual([
      ['/l0-a.ts', { x: 0, y: 0 }],
      ['/l0-b.ts', { x: 0, y: 180 }],
      ['/l1-a.ts', { x: 570, y: 0 }],
    ]);
  });

  it('wraps a tall layer into columns, before the next layer', () => {
    const size = { width: 400, height: 48 };
    const unlinked = Array.from({ length: 1000 }, (_, i) => makeNode(`/${i}`, { measured: size }));
    const last = makeNode('/last', { layer: 1, measured: size });
    const laidOut = relayoutByMeasuredSize([...unlinked, last]);

    const places = laidOut.map(({ position }) => `${position.x},${position.y}`);
    expect(new Set(places).size).toBe(1001);
    const lastX = laidOut.at(-1)!.position.x;
    expect(Math.max(...laidOut.slice(0, -1).map((node) => node.position.x))).toBeLessThan(lastX);
    const height = Math.max(...laidOut.map((node) => node.position.y));
    expect(lastX / height).toBeGreaterThan(1);
    expect(lastX / height).toBeLessThan(2.5);
  });

  it('opens a minified file collapsed, although it has few lines', () => {
    const file = (path: string, content: string) => ({ name: path.slice(1), path, content, language: 'javascript' });
    const { nodes } = buildFlowGraph(
      [file('/lib.min.js', 'a();'.repeat(20_000)), file('/small.js', 'a();'.repeat(200))],
      () => {},
    );
    expect(nodes.map((node) => node.data.collapsed)).toEqual([true, false]);
  });

  it('preserves untouched node references on bulk collapse and single-file navigation jumps', () => {
    const a = makeNode('/a.ts', { selected: true });
    const b = makeNode('/b.ts');
    b.data.collapsed = true;
    const c = makeNode('/c.ts');

    const expandedAll = setAllNodesCollapsed([a, b, c], false);
    expect(expandedAll[0]).toBe(a);
    expect(expandedAll[1].data.collapsed).toBe(false);
    expect(expandedAll[2]).toBe(c);
    expect(setAllNodesCollapsed(expandedAll, false)).toBe(expandedAll);

    const jumped = applyNavigationTarget([a, b, c], '/b.ts', 5);
    expect(jumped[0].selected).toBe(false);
    expect(jumped[1]).toMatchObject({
      selected: true,
      data: { collapsed: false, highlightedLine: 5 },
    });
    expect(jumped[2]).toBe(c);
  });

  it('returns the same dimmed node for the same input node', () => {
    const nodes = [makeNode('/a.ts'), makeNode('/b.ts')];
    const connected = new Set(['/a.ts']);
    expect(applyNodeDimming(nodes, connected)[1]).toBe(applyNodeDimming(nodes, connected)[1]);
  });

  it('opens only very long files collapsed in a small workspace', () => {
    const file = (path: string, lines: number) => ({
      name: path.slice(1),
      path,
      content: '\n'.repeat(lines - 1),
      language: 'json',
    });
    const { nodes, autoCollapsed } = buildFlowGraph(
      [
        file('/small.json', LARGE_FILE_LINE_THRESHOLD),
        file('/big.json', LARGE_FILE_LINE_THRESHOLD + 1),
      ],
      () => {},
    );
    expect(nodes.map((node) => node.data.collapsed)).toEqual([false, true]);
    expect(autoCollapsed).toBe(false);
  });
});
