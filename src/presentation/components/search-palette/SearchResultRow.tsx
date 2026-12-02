import { useEffect, useRef } from 'react';
import { Code2, EyeOff, FileCode2 } from 'lucide-react';
import type { SearchResult, SymbolKind } from '../../../domain/types';
import { cn } from '../../theme/cn';
import { getFileColor } from '../../theme/fileTypeColors';

interface SearchResultRowProps {
  id: string;
  result: SearchResult;
  isActive: boolean;
  isLight: boolean;
  onSelect: (result: SearchResult) => void;
  onMouseEnter: () => void;
}

const SYMBOL_BADGE: Record<SymbolKind, { label: string; darkClass: string; lightClass: string }> = {
  function: {
    label: 'fn',
    darkClass: 'bg-blue-500/20 text-blue-300',
    lightClass: 'bg-blue-100 text-blue-800',
  },
  component: {
    label: 'cmp',
    darkClass: 'bg-cyan-500/20 text-cyan-300',
    lightClass: 'bg-cyan-100 text-cyan-800',
  },
  class: {
    label: 'cls',
    darkClass: 'bg-amber-500/20 text-amber-300',
    lightClass: 'bg-amber-100 text-amber-800',
  },
  interface: {
    label: 'int',
    darkClass: 'bg-emerald-500/20 text-emerald-300',
    lightClass: 'bg-emerald-100 text-emerald-800',
  },
  type: {
    label: 'typ',
    darkClass: 'bg-teal-500/20 text-teal-300',
    lightClass: 'bg-teal-100 text-teal-800',
  },
  enum: {
    label: 'enm',
    darkClass: 'bg-orange-500/20 text-orange-300',
    lightClass: 'bg-orange-100 text-orange-800',
  },
  const: {
    label: 'val',
    darkClass: 'bg-purple-500/20 text-purple-300',
    lightClass: 'bg-purple-100 text-purple-800',
  },
  heading: {
    label: 'md',
    darkClass: 'bg-fuchsia-500/20 text-fuchsia-300',
    lightClass: 'bg-fuchsia-100 text-fuchsia-800',
  },
  selector: {
    label: 'css',
    darkClass: 'bg-sky-500/20 text-sky-300',
    lightClass: 'bg-sky-100 text-sky-800',
  },
};

function HighlightedText({
  text,
  indices,
  isLight,
}: {
  text: string;
  indices: number[];
  isLight: boolean;
}) {
  if (indices.length === 0) return <>{text}</>;

  const matchSet = new Set(indices);
  const segments: Array<{ value: string; matched: boolean }> = [];

  for (let index = 0; index < text.length; index++) {
    const matched = matchSet.has(index);
    const last = segments[segments.length - 1];
    if (last && last.matched === matched) {
      last.value += text[index];
    } else {
      segments.push({ value: text[index], matched });
    }
  }

  return (
    <>
      {segments.map((segment, idx) =>
        segment.matched ? (
          <mark
            key={idx}
            className={cn(
              'rounded-[2px] bg-transparent font-semibold',
              isLight ? 'bg-blue-100 text-blue-800' : 'bg-blue-500/25 text-blue-200',
            )}
          >
            {segment.value}
          </mark>
        ) : (
          <span key={idx}>{segment.value}</span>
        ),
      )}
    </>
  );
}

export function SearchResultRow({
  id,
  result,
  isActive,
  isLight,
  onSelect,
  onMouseEnter,
}: SearchResultRowProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isActive) {
      buttonRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [isActive]);

  const secondaryTextClass = isLight ? 'text-neutral-600' : 'text-neutral-400';

  return (
    <button
      ref={buttonRef}
      id={id}
      type="button"
      role="option"
      tabIndex={-1}
      aria-selected={isActive}
      onClick={() => onSelect(result)}
      onMouseEnter={onMouseEnter}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
        isActive
          ? isLight
            ? 'bg-blue-50 text-neutral-900'
            : 'bg-blue-500/20 text-white'
          : isLight
            ? 'text-neutral-800 hover:bg-neutral-100'
            : 'text-neutral-200 hover:bg-white/5',
        result.isHidden && 'opacity-80',
      )}
    >
      {result.kind === 'file' && (
        <FileCode2
          aria-hidden="true"
          className={cn('h-4 w-4 shrink-0', getFileColor(result.fileName, isLight))}
        />
      )}

      {result.kind === 'symbol' && (
        <span
          className={cn(
            'flex h-5 w-8 shrink-0 items-center justify-center rounded font-mono text-[11px] font-semibold uppercase',
            isLight
              ? SYMBOL_BADGE[result.symbolKind].lightClass
              : SYMBOL_BADGE[result.symbolKind].darkClass,
          )}
        >
          {SYMBOL_BADGE[result.symbolKind].label}
        </span>
      )}

      {result.kind === 'code' && (
        <Code2 aria-hidden="true" className={cn('h-4 w-4 shrink-0', secondaryTextClass)} />
      )}

      <div className="min-w-0 flex-1">
        {result.kind === 'file' && (
          <div className="flex items-baseline gap-2">
            <span className="truncate font-mono text-sm font-medium">
              <HighlightedText
                text={result.fileName}
                indices={result.nameMatchIndices}
                isLight={isLight}
              />
            </span>
            <span className={cn('truncate font-mono text-xs', secondaryTextClass)}>
              {result.directory}
            </span>
          </div>
        )}

        {result.kind === 'symbol' && (
          <div className="flex flex-col">
            <div className="flex items-baseline gap-2">
              <span className="truncate font-mono text-sm font-medium">
                <HighlightedText
                  text={result.symbolName}
                  indices={result.matchIndices}
                  isLight={isLight}
                />
              </span>
              {result.exported && (
                <span
                  className={cn(
                    'shrink-0 rounded border px-1 font-mono text-[11px] font-medium',
                    isLight
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
                  )}
                  title="Exported symbol"
                >
                  exp
                </span>
              )}
              <span className={cn('shrink-0 font-mono text-xs tabular-nums', secondaryTextClass)}>
                {result.fileName}:{result.line + 1}
              </span>
            </div>
            {result.preview && (
              <span className={cn('truncate font-mono text-xs', secondaryTextClass)}>
                {result.preview}
              </span>
            )}
          </div>
        )}

        {result.kind === 'code' && (
          <div className="flex flex-col">
            <span className="truncate font-mono text-xs">
              <HighlightedText
                text={result.lineText}
                indices={result.matchIndices}
                isLight={isLight}
              />
            </span>
            <span className={cn('truncate font-mono text-xs tabular-nums', secondaryTextClass)}>
              {result.filePath}:{result.line + 1}
            </span>
          </div>
        )}
      </div>

      {result.isHidden && (
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium',
            isLight
              ? 'border-neutral-300 bg-neutral-100 text-neutral-700'
              : 'border-neutral-700 bg-neutral-800 text-neutral-300',
          )}
          title="Selecting will unhide this file on the canvas"
        >
          <EyeOff className="h-3 w-3" aria-hidden="true" />
          Hidden
        </span>
      )}
    </button>
  );
}
