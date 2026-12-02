import { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import type { SearchPaletteController } from '../../../application/useSearchPalette';
import { useSyntaxTheme } from '../../../application/useSyntaxTheme';
import { MIN_CODE_QUERY_LENGTH } from '../../../domain/search/searchEngine';
import type { SearchTab } from '../../../domain/types';
import { cn } from '../../theme/cn';
import { SearchResultRow } from './SearchResultRow';

interface SearchPaletteProps {
  controller: SearchPaletteController;
}

const FILTER_TABS: ReadonlyArray<{ id: SearchTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'files', label: 'Files' },
  { id: 'symbols', label: 'Symbols' },
  { id: 'code', label: 'Code' },
];

const LISTBOX_ID = 'search-palette-listbox';

function toOptionDomId(index: number): string {
  return `search-palette-option-${index}`;
}

export function SearchPalette({ controller }: SearchPaletteProps) {
  const { themeName } = useSyntaxTheme();
  const isLight = themeName === 'light';
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const {
    isOpen,
    openNonce,
    query,
    activeTab,
    activeIndex,
    response,
    close,
    setQuery,
    setActiveTab,
    cycleTab,
    moveSelection,
    setActiveIndex,
    selectResult,
    selectActive,
  } = controller;

  useEffect(() => {
    if (!isOpen) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [isOpen, openNonce]);

  if (!isOpen) return null;

  const sectionsWithOffsets = response.sections.reduce<
    Array<{ section: (typeof response.sections)[number]; startOffset: number }>
  >((acc, section) => {
    const prev = acc[acc.length - 1];
    const startOffset = prev ? prev.startOffset + prev.section.items.length : 0;
    acc.push({ section, startOffset });
    return acc;
  }, []);

  const activeDescendantId =
    response.flatItems.length > 0 ? toOptionDomId(activeIndex) : undefined;

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      // Keep combobox input focused so pressing Enter always activates the
      // visibly highlighted result row.
      if (document.activeElement !== inputRef.current) {
        inputRef.current?.focus();
      }
      moveSelection(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }

    if (event.ctrlKey && event.key === 'Tab') {
      event.preventDefault();
      cycleTab(event.shiftKey ? -1 : 1);
      return;
    }

    if (event.key === 'Enter' && document.activeElement === inputRef.current) {
      event.preventDefault();
      selectActive();
      return;
    }

    // Strict modal Tab trap across interactive controls (result rows use
    // tabIndex={-1} so Tab never walks through or escapes via option buttons).
    if (event.key === 'Tab' && dialogRef.current) {
      const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
        'input:not([disabled]), button:not([disabled]):not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const handleTabKeyDown = (event: React.KeyboardEvent, tabIndex: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (tabIndex + delta + FILTER_TABS.length) % FILTER_TABS.length;
    setActiveTab(FILTER_TABS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[10vh] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search files, symbols, and code"
        className={cn(
          'flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border shadow-2xl',
          isLight
            ? 'border-neutral-200 bg-white text-neutral-900'
            : 'border-neutral-800 bg-[#141414] text-neutral-100',
        )}
      >
        <div
          className={cn(
            'flex items-center gap-3 border-b px-4 py-3',
            isLight ? 'border-neutral-200' : 'border-neutral-800',
          )}
        >
          <Search
            aria-hidden="true"
            className={cn('h-4 w-4 shrink-0', isLight ? 'text-neutral-500' : 'text-neutral-400')}
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={LISTBOX_ID}
            aria-activedescendant={activeDescendantId}
            aria-autocomplete="list"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search files, symbols, or code..."
            className={cn(
              'flex-1 rounded bg-transparent text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
              isLight
                ? 'text-neutral-900 placeholder:text-neutral-500'
                : 'text-neutral-100 placeholder:text-neutral-400',
            )}
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className={cn(
                'rounded p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                isLight
                  ? 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                  : 'text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100',
              )}
              title="Clear query"
              aria-label="Clear search query"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <kbd
            className={cn(
              'rounded border px-1.5 py-0.5 font-mono text-[11px]',
              isLight
                ? 'border-neutral-300 bg-neutral-50 text-neutral-600'
                : 'border-neutral-700 bg-neutral-900 text-neutral-400',
            )}
          >
            ESC
          </kbd>
        </div>

        <div
          role="tablist"
          aria-label="Filter search results"
          className={cn(
            'flex items-center gap-1.5 border-b px-4 py-2',
            isLight ? 'border-neutral-200 bg-neutral-50' : 'border-neutral-800 bg-[#111111]',
          )}
        >
          {FILTER_TABS.map((tab, tabIndex) => {
            const count = response.counts[tab.id];
            const selected = activeTab === tab.id;
            const trimmedLength = query.trim().length;
            const hideCount = tab.id === 'all' && trimmedLength === 0;
            const isInactiveCodeTab = tab.id === 'code' && trimmedLength < MIN_CODE_QUERY_LENGTH;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  tabRefs.current[tabIndex] = element;
                }}
                type="button"
                role="tab"
                tabIndex={selected ? 0 : -1}
                aria-selected={selected}
                onKeyDown={(event) => handleTabKeyDown(event, tabIndex)}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                  selected
                    ? 'bg-blue-600 text-white'
                    : isLight
                      ? 'text-neutral-700 hover:bg-neutral-200/80'
                      : 'text-neutral-300 hover:bg-neutral-800',
                )}
              >
                <span>{tab.label}</span>
                {!hideCount && (
                  <span
                    className={cn(
                      'rounded px-1 font-mono text-[11px] tabular-nums',
                      selected
                        ? 'bg-white/20 text-white'
                        : isLight
                          ? 'bg-neutral-200 text-neutral-700'
                          : 'bg-neutral-800 text-neutral-300',
                    )}
                  >
                    {isInactiveCodeTab ? '—' : count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <span className="sr-only" aria-live="polite">
          {response.flatItems.length} results shown
        </span>

        <div
          id={LISTBOX_ID}
          role="listbox"
          aria-label="Search results"
          className="custom-scrollbar max-h-[min(420px,55vh)] overflow-y-auto p-2"
        >
          {response.sections.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm">
              {activeTab === 'code' && query.trim().length < MIN_CODE_QUERY_LENGTH ? (
                <p className={isLight ? 'text-neutral-600' : 'text-neutral-300'}>
                  Type at least {MIN_CODE_QUERY_LENGTH} characters to search code lines.
                </p>
              ) : (
                <div className="space-y-1">
                  <p className={isLight ? 'text-neutral-700' : 'text-neutral-200'}>
                    No matching results for &ldquo;{query.trim()}&rdquo;
                  </p>
                  {response.codeSearchSkippedShortQuery && (
                    <p className={cn('text-xs', isLight ? 'text-neutral-600' : 'text-neutral-400')}>
                      Full-text code search activates at {MIN_CODE_QUERY_LENGTH}+ characters.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {sectionsWithOffsets.map(({ section, startOffset }) => (
                <div key={section.id}>
                  <div className="mb-1 flex items-center justify-between px-2">
                    <span
                      className={cn(
                        'text-[11px] font-semibold uppercase tracking-wider',
                        isLight ? 'text-neutral-600' : 'text-neutral-400',
                      )}
                    >
                      {section.label}
                    </span>
                    {section.overflowCount > 0 && section.targetTab && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab(section.targetTab!);
                          inputRef.current?.focus();
                        }}
                        className={cn(
                          'rounded px-1 text-xs font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                          isLight ? 'text-blue-700' : 'text-blue-400',
                        )}
                      >
                        +{section.overflowCount} more
                      </button>
                    )}
                    {section.overflowCount > 0 && !section.targetTab && (
                      <span
                        className={cn(
                          'text-xs',
                          isLight ? 'text-neutral-600' : 'text-neutral-400',
                        )}
                      >
                        +{section.overflowCount} more (refine query)
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    {section.items.map((item, localIdx) => {
                      const itemIndex = startOffset + localIdx;
                      return (
                        <SearchResultRow
                          key={item.id}
                          id={toOptionDomId(itemIndex)}
                          result={item}
                          isActive={itemIndex === activeIndex}
                          isLight={isLight}
                          onSelect={selectResult}
                          onMouseEnter={() => setActiveIndex(itemIndex)}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div
          className={cn(
            'flex items-center justify-between border-t px-4 py-2 text-xs',
            isLight
              ? 'border-neutral-200 bg-neutral-50 text-neutral-600'
              : 'border-neutral-800 bg-[#111111] text-neutral-400',
          )}
        >
          <div className="flex flex-wrap items-center gap-3">
            <span>
              <kbd className="font-mono">↑↓</kbd> Navigate
            </span>
            <span>
              <kbd className="font-mono">↵</kbd> Jump
            </span>
            <span>
              <kbd className="font-mono">Ctrl+Tab</kbd> Filters
            </span>
            <span>
              <kbd className="font-mono">Esc</kbd> Close
            </span>
          </div>
          {response.codeSearchSkippedShortQuery && query.trim().length > 0 && (
            <span>Type 2+ chars for code search</span>
          )}
        </div>
      </div>
    </div>
  );
}
