import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildSearchIndex, executeSearch } from '../domain/search/searchEngine';
import type {
  FileNodeData,
  RecentJump,
  SearchResponse,
  SearchResult,
  SearchTab,
} from '../domain/types';

const TAB_ORDER: readonly SearchTab[] = ['all', 'files', 'symbols', 'code'];
const MAX_RECENTS = 8;

interface UseSearchPaletteOptions {
  files: FileNodeData[];
  workspaceKey: string | null;
  hiddenPaths: ReadonlySet<string>;
  onJumpToLocation: (filePath: string, line?: number) => void;
}

function toRecentJump(result: SearchResult): RecentJump {
  if (result.kind === 'symbol') {
    return {
      key: `symbol:${result.filePath}:${result.line}:${result.symbolName}`,
      kind: 'symbol',
      filePath: result.filePath,
      fileName: result.fileName,
      line: result.line,
      label: result.symbolName,
      symbolKind: result.symbolKind,
      preview: result.preview,
      exported: result.exported,
    };
  }

  if (result.kind === 'code') {
    return {
      key: `code:${result.filePath}:${result.line}`,
      kind: 'code',
      filePath: result.filePath,
      fileName: result.fileName,
      line: result.line,
      label: result.lineText,
    };
  }

  return {
    key: `file:${result.filePath}`,
    kind: 'file',
    filePath: result.filePath,
    fileName: result.fileName,
    label: result.fileName,
  };
}

export interface SearchPaletteController {
  isOpen: boolean;
  openNonce: number;
  query: string;
  activeTab: SearchTab;
  activeIndex: number;
  response: SearchResponse;
  canSearch: boolean;
  open: () => void;
  close: () => void;
  setQuery: (nextQuery: string) => void;
  setActiveTab: (nextTab: SearchTab) => void;
  cycleTab: (direction?: 1 | -1) => void;
  moveSelection: (delta: 1 | -1) => void;
  setActiveIndex: (index: number) => void;
  selectResult: (result: SearchResult) => void;
  selectActive: () => void;
}

export function useSearchPalette({
  files,
  workspaceKey,
  hiddenPaths,
  onJumpToLocation,
}: UseSearchPaletteOptions): SearchPaletteController {
  const canSearch = files.length > 0;
  const searchIndex = useMemo(() => buildSearchIndex(files), [files]);

  const [isOpen, setIsOpen] = useState(false);
  const [openNonce, setOpenNonce] = useState(0);
  const [query, setQueryState] = useState('');
  const [activeTab, setActiveTabState] = useState<SearchTab>('all');
  const [activeIndex, setActiveIndexState] = useState(0);
  const [recentState, setRecentState] = useState<{
    workspaceKey: string | null;
    items: RecentJump[];
  }>({ workspaceKey: null, items: [] });

  const recentJumps = useMemo(
    () => (recentState.workspaceKey === workspaceKey ? recentState.items : []),
    [recentState, workspaceKey],
  );

  const response = useMemo(
    () =>
      executeSearch(searchIndex, {
        query,
        tab: activeTab,
        hiddenPaths,
        recentJumps,
      }),
    [searchIndex, query, activeTab, hiddenPaths, recentJumps],
  );

  const clampedActiveIndex =
    response.flatItems.length === 0
      ? 0
      : Math.min(activeIndex, response.flatItems.length - 1);

  const open = useCallback(() => {
    if (!canSearch) return;
    setIsOpen(true);
    setActiveIndexState(0);
    setOpenNonce((count) => count + 1);
  }, [canSearch]);

  const close = useCallback(() => {
    setIsOpen(false);
  }, []);

  const setQuery = useCallback((nextQuery: string) => {
    setQueryState(nextQuery);
    setActiveIndexState(0);
  }, []);

  const setActiveTab = useCallback((nextTab: SearchTab) => {
    setActiveTabState(nextTab);
    setActiveIndexState(0);
  }, []);

  const cycleTab = useCallback((direction: 1 | -1 = 1) => {
    setActiveTabState((current) => {
      const idx = TAB_ORDER.indexOf(current);
      const nextIdx = (idx + direction + TAB_ORDER.length) % TAB_ORDER.length;
      return TAB_ORDER[nextIdx];
    });
    setActiveIndexState(0);
  }, []);

  const moveSelection = useCallback(
    (delta: 1 | -1) => {
      const count = response.flatItems.length;
      if (count === 0) return;
      setActiveIndexState((current) => {
        const clamped = Math.min(current, count - 1);
        return (clamped + delta + count) % count;
      });
    },
    [response.flatItems.length],
  );

  const selectResult = useCallback(
    (result: SearchResult) => {
      const nextRecent = toRecentJump(result);
      setRecentState((current) => {
        const base = current.workspaceKey === workspaceKey ? current.items : [];
        const deduped = base.filter((item) => item.key !== nextRecent.key);
        return {
          workspaceKey,
          items: [nextRecent, ...deduped].slice(0, MAX_RECENTS),
        };
      });

      const line = result.kind === 'file' ? undefined : result.line;
      onJumpToLocation(result.filePath, line);
      setIsOpen(false);
    },
    [onJumpToLocation, workspaceKey],
  );

  const selectActive = useCallback(() => {
    const active = response.flatItems[clampedActiveIndex];
    if (active) {
      selectResult(active);
    }
  }, [clampedActiveIndex, response.flatItems, selectResult]);

  useEffect(() => {
    function handleGlobalKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (!canSearch) return;
        event.preventDefault();
        setIsOpen((currentlyOpen) => {
          if (currentlyOpen) return false;
          setActiveIndexState(0);
          setOpenNonce((count) => count + 1);
          return true;
        });
      }
    }

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [canSearch]);

  return {
    isOpen: canSearch && isOpen,
    openNonce,
    query,
    activeTab,
    activeIndex: clampedActiveIndex,
    response,
    canSearch,
    open,
    close,
    setQuery,
    setActiveTab,
    cycleTab,
    moveSelection,
    setActiveIndex: setActiveIndexState,
    selectResult,
    selectActive,
  };
}
