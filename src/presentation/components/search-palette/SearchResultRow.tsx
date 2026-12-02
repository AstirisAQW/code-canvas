import { useEffect, useRef } from 'react';
import { Code2, EyeOff, FileCode2 } from 'lucide-react';
import type { SearchResult, SymbolKind } from '../../../domain/types';
import { cn } from '../../theme/cn';
import { getFileColor } from '../../theme/fileTypeColors';

interface SearchResultRowProps {
  result: SearchResult;
  isActive: boolean;
  isLight: boolean;
  onSelect: (result: SearchResult) => void;
  onMouseEnter: () => void;
}

const SYMBOL_BADGE: Record<SymbolKind, { label: string; darkClass: string; lightClass: string }> = {
  function: {
    label: 'fn',
    darkClass: 'bg-blue-500/15 text-blue-400',
    lightClass: 'bg-blue-100 text-blue-700',
  },
  component: {
    label: 'cmp',
    darkClass: 'bg-cyan-500/15 text-cyan-300',
    lightClass: 'bg-cyan-100 text-cyan-700',
  },
  class: {
    label: 'cls',
    darkClass: 'bg-amber-500/15 text-amber-400',
    lightClass: 'bg-amber-100 text-amber-700',
  },
  interface: {
    label: 'int',
    darkClass: 'bg-emerald-500/15 text-emerald-400',
    lightClass: 'bg-emerald-100 text-emerald-700',
  },
  type: {
    label: 'typ',
    darkClass: 'bg-teal-500/15 text-teal-400',
    lightClass: 'bg-teal-100 text-teal-700',
  },
  enum: {
    label: 'enm',
    darkClass: 'bg-orange-500/15 text-orange-400',
    lightClass: 'bg-orange-100 text-orange-700',
  },
  const: {
    label: 'val',
    darkClass: 'bg-purple-500/15 text-purple-400',
    lightClass: 'bg-purple-100 text-purple-700',
  },
  heading: {
    label: 'md',
    darkClass: 'bg-fuchsia-500/15 text-fuchsia-400',
    lightClass: 'bg-fuchsia-100 text-fuchsia-700',
  },
  selector: {
    label: 'css',
    darkClass: 'bg-sky-500/15 text-sky-400',
    lightClass: 'bg-sky-100 text-sky-700',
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
              isLight ? 'bg-blue-100 text-blue-700' : 'bg-blue-500/25 text-blue-300',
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

  return (
    <button
      ref={buttonRef}
      type="button"
      role="option"
      aria-selected={isActive}
      onClick={() => onSelect(result)}
      onMouseEnter={onMouseEnter}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors',
        isActive
          ? isLight
            ? 'bg-blue-50 text-neutral-900'
            : 'bg-blue-500/15 text-white'
          : isLight
            ? 'text-neutral-700 hover:bg-neutral-100'
            : 'text-neutral-300 hover:bg-white/5',
        result.isHidden && 'opacity-70',
      )}
    >
      {result.kind === 'file' && (
        <FileCode2 className={cn('h-4 w-4 shrink-0', getFileColor(result.fileName))} />
      )}

      {result.kind === 'symbol' && (
        <span
          className={cn(
            'flex h-5 w-8 shrink-0 items-center justify-center rounded font-mono text-[10px] font-semibold uppercase',
            isLight
              ? SYMBOL_BADGE[result.symbolKind].lightClass
              : SYMBOL_BADGE[result.symbolKind].darkClass,
          )}
        >
          {SYMBOL_BADGE[result.symbolKind].label}
        </span>
      )}

      {result.kind === 'code' && (
        <Code2
          className={cn(
            'h-4 w-4 shrink-0',
            isLight ? 'text-neutral-400' : 'text-neutral-500',
          )}
        />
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
            <span
              className={cn(
                'truncate font-mono text-xs',
                isLight ? 'text-neutral-400' : 'text-neutral-500',
              )}
            >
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
              <span
                className={cn(
                  'shrink-0 font-mono text-xs',
                  isLight ? 'text-neutral-400' : 'text-neutral-500',
                )}
              >
                {result.fileName}:{result.line + 1}
              </span>
            </div>
            {result.preview && (
              <span
                className={cn(
                  'truncate font-mono text-[11px]',
                  isLight ? 'text-neutral-500' : 'text-neutral-500',
                )}
              >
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
            <span
              className={cn(
                'truncate font-mono text-[11px]',
                isLight ? 'text-neutral-400' : 'text-neutral-500',
              )}
            >
              {result.filePath}:{result.line + 1}
            </span>
          </div>
        )}
      </div>

      {result.isHidden && (
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium',
            isLight
              ? 'border-neutral-200 bg-neutral-100 text-neutral-500'
              : 'border-neutral-700 bg-neutral-800/80 text-neutral-400',
          )}
          title="Selecting will unhide this file on the canvas"
        >
          <EyeOff className="h-2.5 w-2.5" />
          Hidden
        </span>
      )}
    </button>
  );
}
