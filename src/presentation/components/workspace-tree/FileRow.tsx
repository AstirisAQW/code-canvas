import { useEffect, useRef } from 'react';
import { Eye, EyeOff, FileCode2 } from 'lucide-react';
import { useReducedMotion } from '../../../application/useReducedMotion';
import type { WorkspaceTreeNode } from '../../../domain/types';
import { cn } from '../../theme/cn';
import { getFileColor } from '../../theme/fileTypeColors';

interface FileRowProps {
  node: WorkspaceTreeNode;
  depth: number;
  isLight: boolean;
  onFileSelect: (filePath: string) => void;
  hiddenPaths: Set<string>;
  onToggleFileHidden: (filePath: string) => void;
  selectedFilePath: string | null;
}

export function FileRow({
  node,
  depth,
  isLight,
  onFileSelect,
  hiddenPaths,
  onToggleFileHidden,
  selectedFilePath,
}: FileRowProps) {
  const rowRef = useRef<HTMLLIElement>(null);
  const reducedMotion = useReducedMotion();
  const isSelected = node.path === selectedFilePath;
  const isHidden = hiddenPaths.has(node.path);

  useEffect(() => {
    if (isSelected) {
      rowRef.current?.scrollIntoView({
        block: 'nearest',
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }
  }, [isSelected, reducedMotion]);

  const toggleLabel = isHidden ? `Show ${node.name} in graph` : `Hide ${node.name} from graph`;

  return (
    <li
      ref={rowRef}
      className={cn(
        'group flex w-full items-center gap-1 rounded pr-1 text-left text-sm',
        isSelected
          ? isLight
            ? 'bg-blue-50'
            : 'bg-blue-500/15'
          : isLight
            ? 'hover:bg-neutral-100'
            : 'hover:bg-white/5',
      )}
    >
      <button
        type="button"
        aria-current={isSelected ? 'true' : undefined}
        onClick={() => onFileSelect(node.path)}
        className="flex flex-1 items-center gap-2 overflow-hidden rounded py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        <FileCode2
          aria-hidden="true"
          className={cn(
            'h-3.5 w-3.5 shrink-0',
            isHidden ? 'text-neutral-500' : getFileColor(node.name, isLight),
          )}
        />
        <span
          className={cn(
            'truncate font-mono text-sm',
            isSelected
              ? isLight
                ? 'font-medium text-blue-700'
                : 'font-medium text-blue-300'
              : isHidden
                ? isLight
                  ? 'italic text-neutral-500'
                  : 'italic text-neutral-400'
                : isLight
                  ? 'text-neutral-800'
                  : 'text-neutral-200',
          )}
        >
          {node.name}
        </span>
      </button>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onToggleFileHidden(node.path);
        }}
        aria-label={toggleLabel}
        aria-pressed={isHidden}
        title={toggleLabel}
        className={cn(
          'shrink-0 rounded p-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [@media(hover:none)]:opacity-60',
          isHidden && 'opacity-100 [@media(hover:none)]:opacity-100',
          isLight
            ? 'text-neutral-600 hover:bg-neutral-200'
            : 'text-neutral-400 hover:bg-neutral-800',
        )}
      >
        {isHidden ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
    </li>
  );
}
