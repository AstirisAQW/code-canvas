import { useEffect, useRef } from 'react';
import { FileCode2 } from 'lucide-react';
import type { WorkspaceTreeNode } from '../../../domain/types';
import { cn } from '../../theme/cn';
import { getFileColor } from '../../theme/fileTypeColors';

interface FileRowProps {
  node: WorkspaceTreeNode;
  depth: number;
  isLight: boolean;
  reducedMotion: boolean;
  onFileSelect: (filePath: string) => void;
  selectedFilePath: string | null;
}

export function FileRow({
  node,
  depth,
  isLight,
  reducedMotion,
  onFileSelect,
  selectedFilePath,
}: FileRowProps) {
  const rowRef = useRef<HTMLLIElement>(null);
  const isSelected = node.path === selectedFilePath;

  useEffect(() => {
    if (isSelected) {
      rowRef.current?.scrollIntoView({
        block: 'nearest',
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }
  }, [isSelected, reducedMotion]);

  return (
    <li
      ref={rowRef}
      className={cn(
        'flex w-full items-center rounded text-left text-sm',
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
        className="flex flex-1 items-center gap-2 overflow-hidden rounded py-1.5 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        <FileCode2
          aria-hidden="true"
          className={cn('h-3.5 w-3.5 shrink-0', getFileColor(node.name, isLight))}
        />
        <span
          className={cn(
            'truncate font-mono text-sm',
            isSelected
              ? isLight
                ? 'font-medium text-blue-700'
                : 'font-medium text-blue-300'
              : isLight
                ? 'text-neutral-800'
                : 'text-neutral-200',
          )}
        >
          {node.name}
        </span>
      </button>
    </li>
  );
}
