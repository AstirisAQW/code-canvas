import { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import type { SearchPaletteController } from '../../../application/useSearchPalette';
import { MIN_CODE_QUERY_LENGTH } from '../../../domain/search/searchEngine';
import type { SearchTab, UiMode } from '../../../domain/types';
import { cn } from '../../theme/cn';
import { SearchResultRow } from './SearchResultRow';

interface SearchPaletteProps {
  controller: SearchPaletteController;
  uiMode: UiMode;
}

const FILTER_TABS: ReadonlyArray<{ id: SearchTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'files', label: 'Files' },
  { id: 'symbols', label: 'Symbols' },
  { id: 'code', label: 'Code' },
];

export function SearchPalette({ controller, uiMode }: SearchPaletteProps) {
  const isLight = uiMode === 'light';
  const inputRef = useRef<HTMLInputElement>(null);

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

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveSelection(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveSelection(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      selectActive();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      cycleTab(event.shiftKey ? -1 : 1);
    }
  };

  const sectionsWithOffsets = response.sections.reduce<
    Array<{ section: (typeof response.sections)[number]; startOffset: number }>
  >((acc, section) => {
    const prev = acc[acc.length - 1];
    const startOffset = prev ? prev.startOffset + prev.section.items.length : 0;
    acc.push({ section, startOffset });
    return acc;
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <div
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
        {/* Search Input Row */}
        <div
          className={cn(
            'flex items-center gap-3 border-b px-4 py-3',
            isLight ? 'border-neutral-200' : 'border-neutral-800',
          )}
        >
          <Search
            className={cn('h-4 w-4 shrink-0', isLight ? 'text-neutral-400' : 'text-neutral-500')}
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search files, symbols, or code..."
            className={cn(
              'flex-1 bg-transparent text-sm outline-none',
              isLight
                ? 'text-neutral-900 placeholder:text-neutral-400'
                : 'text-neutral-100 placeholder:text-neutral-500',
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
                'rounded p-1 transition-colors',
                isLight
                  ? 'text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700'
                  : 'text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200',
              )}
              title="Clear query"
              aria-label="Clear search query"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd
            className={cn(
              'rounded border px-1.5 py-0.5 font-mono text-[10px]',
              isLight
                ? 'border-neutral-200 bg-neutral-50 text-neutral-500'
                : 'border-neutral-800 bg-neutral-900 text-neutral-500',
            )}
          >
            ESC
          </kbd>
        </div>

        {/* Filter Pills */}
        <div
          className={cn(
            'flex items-center gap-1.5 border-b px-4 py-2',
            isLight ? 'border-neutral-100 bg-neutral-50/70' : 'border-neutral-800/80 bg-[#111111]',
          )}
        >
          {FILTER_TABS.map((tab) => {
            const count = response.counts[tab.id];
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  inputRef.current?.focus();
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  selected
                    ? isLight
                      ? 'bg-blue-600 text-white'
                      : 'bg-blue-600 text-white'
                    : isLight
                      ? 'text-neutral-600 hover:bg-neutral-200/70'
                      : 'text-neutral-400 hover:bg-neutral-800',
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    'rounded px-1 font-mono text-[10px]',
                    selected
                      ? 'bg-white/20 text-white'
                      : isLight
                        ? 'bg-neutral-200/80 text-neutral-600'
                        : 'bg-neutral-800 text-neutral-400',
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Results Body */}
        <div
          role="listbox"
          className="custom-scrollbar max-h-[420px] overflow-y-auto p-2"
        >
          {response.sections.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm">
              {activeTab === 'code' && query.trim().length < MIN_CODE_QUERY_LENGTH ? (
                <p className={isLight ? 'text-neutral-500' : 'text-neutral-400'}>
                  Type at least {MIN_CODE_QUERY_LENGTH} characters to search code lines.
                </p>
              ) : (
                <div className="space-y-1">
                  <p className={isLight ? 'text-neutral-600' : 'text-neutral-300'}>
                    No matching results for &ldquo;{query.trim()}&rdquo;
                  </p>
                  {response.codeSearchSkippedShortQuery && (
                    <p className={cn('text-xs', isLight ? 'text-neutral-400' : 'text-neutral-500')}>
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
                        isLight ? 'text-neutral-400' : 'text-neutral-500',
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
                        className="text-xs font-medium text-blue-500 hover:underline"
                      >
                        +{section.overflowCount} more
                      </button>
                    )}
                    {section.overflowCount > 0 && !section.targetTab && (
                      <span
                        className={cn(
                          'text-[11px]',
                          isLight ? 'text-neutral-400' : 'text-neutral-500',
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

        {/* Footer Hints */}
        <div
          className={cn(
            'flex items-center justify-between border-t px-4 py-2 text-[11px]',
            isLight
              ? 'border-neutral-200 bg-neutral-50 text-neutral-500'
              : 'border-neutral-800 bg-[#111111] text-neutral-500',
          )}
        >
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono">↑↓</kbd> Navigate
            </span>
            <span>
              <kbd className="font-mono">↵</kbd> Jump
            </span>
            <span>
              <kbd className="font-mono">Tab</kbd> Filter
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
