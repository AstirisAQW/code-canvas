import { useState } from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen } from 'lucide-react';
import type { WorkspaceTreeNode } from '../../../domain/types';
import { isParentOf } from '../../../domain/workspace/workspaceTree';
import { cn } from '../../theme/cn';
import { FileRow } from './FileRow';

interface FolderRowProps {
  node: WorkspaceTreeNode;
  depth: number;
  isLight: boolean;
  reducedMotion: boolean;
  onFileSelect: (filePath: string) => void;
  selectedFilePath: string | null;
}

export function FolderRow({
  node,
  depth,
  isLight,
  reducedMotion,
  onFileSelect,
  selectedFilePath,
}: FolderRowProps) {
  const [manualToggle, setManualToggle] = useState<{
    expanded: boolean;
    selectionSnapshot: string | null;
  } | null>(null);

  const containsSelection = selectedFilePath !== null && isParentOf(node.path, selectedFilePath);
  const manualOverrideApplies =
    manualToggle !== null &&
    (!containsSelection || manualToggle.selectionSnapshot === selectedFilePath);

  const expanded = manualOverrideApplies
    ? manualToggle.expanded
    : depth < 2 || containsSelection;

  return (
    <li>
      <div
        className={cn(
          'flex w-full items-center rounded text-left text-sm',
          isLight ? 'hover:bg-neutral-100' : 'hover:bg-white/5',
        )}
      >
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() =>
            setManualToggle({ expanded: !expanded, selectionSnapshot: selectedFilePath })
          }
          className="flex flex-1 items-center gap-1.5 overflow-hidden rounded py-1.5 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
          )}
          {expanded ? (
            <FolderOpen
              className={cn('h-3.5 w-3.5 shrink-0', isLight ? 'text-amber-600' : 'text-amber-400')}
              aria-hidden="true"
            />
          ) : (
            <Folder
              className={cn('h-3.5 w-3.5 shrink-0', isLight ? 'text-amber-600' : 'text-amber-400')}
              aria-hidden="true"
            />
          )}
          <span
            className={cn(
              'truncate font-mono',
              isLight ? 'text-neutral-700' : 'text-neutral-300',
            )}
          >
            {node.name}
          </span>
        </button>
      </div>

      {expanded && (
        <ul role="list" className="space-y-0.5">
          {node.children.map((child) =>
            child.isFile ? (
              <FileRow
                key={child.path}
                node={child}
                depth={depth + 1}
                isLight={isLight}
                reducedMotion={reducedMotion}
                onFileSelect={onFileSelect}
                selectedFilePath={selectedFilePath}
              />
            ) : (
              <FolderRow
                key={child.path}
                node={child}
                depth={depth + 1}
                isLight={isLight}
                reducedMotion={reducedMotion}
                onFileSelect={onFileSelect}
                selectedFilePath={selectedFilePath}
              />
            ),
          )}
        </ul>
      )}
    </li>
  );
}
