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
  onFileSelect: (filePath: string) => void;
  hiddenPaths: Set<string>;
  onToggleFileHidden: (filePath: string) => void;
  selectedFilePath: string | null;
}

export function FolderRow({
  node,
  depth,
  isLight,
  onFileSelect,
  hiddenPaths,
  onToggleFileHidden,
  selectedFilePath,
}: FolderRowProps) {
  // Tie a manual collapse override to the selection active when the user
  // clicked, so selecting a new file inside this folder automatically reopens it
  // without needing a setState-in-effect synchronization.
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
    <div>
      <button
        type="button"
        onClick={() =>
          setManualToggle({ expanded: !expanded, selectionSnapshot: selectedFilePath })
        }
        className={cn(
          'flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-sm',
          isLight ? 'hover:bg-neutral-100' : 'hover:bg-white/5',
        )}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
        )}
        {expanded ? (
          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-400" />
        ) : (
          <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400" />
        )}
        <span className={cn('truncate font-mono', isLight ? 'text-neutral-600' : 'text-neutral-400')}>
          {node.name}
        </span>
      </button>
      {expanded &&
        node.children.map((child) =>
          child.isFile ? (
            <FileRow
              key={child.path}
              node={child}
              depth={depth + 1}
              isLight={isLight}
              onFileSelect={onFileSelect}
              hiddenPaths={hiddenPaths}
              onToggleFileHidden={onToggleFileHidden}
              selectedFilePath={selectedFilePath}
            />
          ) : (
            <FolderRow
              key={child.path}
              node={child}
              depth={depth + 1}
              isLight={isLight}
              onFileSelect={onFileSelect}
              hiddenPaths={hiddenPaths}
              onToggleFileHidden={onToggleFileHidden}
              selectedFilePath={selectedFilePath}
            />
          ),
        )}
    </div>
  );
}
