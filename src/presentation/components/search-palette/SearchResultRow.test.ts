import { expect, it, vi } from 'vitest';
import { SearchResultRow } from './SearchResultRow';

vi.mock('react', async (importActual) => ({
  ...(await importActual<typeof import('react')>()),
  useRef: () => ({ current: null }),
  useEffect: () => {},
}));

it('selects a row only when the mouse really moves', () => {
  const onMouseMove = vi.fn();
  const row = SearchResultRow({
    id: 'row',
    result: {
      kind: 'file',
      id: 'file:/a.ts',
      filePath: '/a.ts',
      fileName: 'a.ts',
      directory: '/',
      score: 0,
      nameMatchIndices: [],
    },
    isActive: false,
    isLight: false,
    onSelect: () => {},
    onMouseMove,
  });

  row.props.onMouseMove({ movementX: 0, movementY: 0 });
  expect(onMouseMove).not.toHaveBeenCalled();
  row.props.onMouseMove({ movementX: 0, movementY: 3 });
  expect(onMouseMove).toHaveBeenCalledOnce();
});
