import { describe, expect, it } from 'vitest';
import { GRAPH_THEME_COLORS } from '../../presentation/theme/graphTheme';
import {
  applyNavigationTarget,
  applyNodeDimming,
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
      onHideFile: () => {},
    },
    ...nodeOverrides,
  };
}

describe('graphAdapter', () => {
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

  it('shifts only visible nodes below target in the same column', () => {
    const nodes = [
      makeNode('/top.ts', { position: { x: 0, y: 0 } }),
      makeNode('/below.ts', { position: { x: 40, y: 200 } }),
      makeNode('/hidden.ts', { position: { x: 0, y: 300 }, hidden: true }),
      makeNode('/other-col.ts', { position: { x: 700, y: 200 } }),
    ];

    const shifted = shiftColumnNodesBelow(nodes, '/top.ts', 150);
    expect(shifted.map((n) => [n.id, n.position.y])).toEqual([
      ['/top.ts', 0],
      ['/below.ts', 350],
      ['/hidden.ts', 300],
      ['/other-col.ts', 200],
    ]);
  });

  it('restacks columns by measured size while skipping hidden nodes', () => {
    const nodes = [
      makeNode('/l0-a.ts', { layer: 0, measured: { width: 420, height: 100 } }),
      makeNode('/l0-hidden.ts', { layer: 0, hidden: true, position: { x: 0, y: 999 }, measured: { width: 420, height: 500 } }),
      makeNode('/l0-b.ts', { layer: 0, measured: { width: 450, height: 120 } }),
      makeNode('/l1-a.ts', { layer: 1, measured: { width: 400, height: 80 } }),
    ];

    const laidOut = relayoutByMeasuredSize(nodes);
    expect(laidOut.map((n) => [n.id, n.position])).toEqual([
      ['/l0-a.ts', { x: 0, y: 0 }],
      ['/l0-hidden.ts', { x: 0, y: 999 }],
      ['/l0-b.ts', { x: 0, y: 180 }],
      ['/l1-a.ts', { x: 570, y: 0 }],
    ]);
  });

  it('preserves untouched node references on bulk collapse and single-file navigation jumps', () => {
    const a = makeNode('/a.ts', { selected: true });
    const b = makeNode('/b.ts', { hidden: true });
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
      hidden: false,
      selected: true,
      data: { collapsed: false, highlightedLine: 5 },
    });
    expect(jumped[2]).toBe(c);
  });
});
