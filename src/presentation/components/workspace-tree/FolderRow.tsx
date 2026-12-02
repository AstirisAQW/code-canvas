import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff, Folder, FolderOpen } from 'lucide-react';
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
  hiddenPaths: Set<string>;
  onToggleFileHidden: (filePath: string) => void;
  onToggleFolderHidden: (folderPath: string) => void;
  selectedFilePath: string | null;
}

function collectDescendantFiles(node: WorkspaceTreeNode): string[] {
  if (node.isFile) return [node.path];
  return node.children.flatMap(collectDescendantFiles);
}

export function FolderRow({
  node,
  depth,
  isLight,
  reducedMotion,
  onFileSelect,
  hiddenPaths,
  onToggleFileHidden,
  onToggleFolderHidden,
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

  const descendantFiles = useMemo(() => collectDescendantFiles(node), [node]);
  const allHidden =
    descendantFiles.length > 0 && descendantFiles.every((filePath) => hiddenPaths.has(filePath));

  const toggleFolderLabel = allHidden
    ? `Show all files in ${node.name}`
    : `Hide all files in ${node.name}`;

  return (
    <li>
      <div
        className={cn(
          'group flex w-full items-center gap-1 rounded pr-1 text-left text-sm',
          isLight ? 'hover:bg-neutral-100' : 'hover:bg-white/5',
        )}
      >
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() =>
            setManualToggle({ expanded: !expanded, selectionSnapshot: selectedFilePath })
          }
          className="flex flex-1 items-center gap-1.5 overflow-hidden rounded py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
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
              allHidden
                ? isLight
                  ? 'italic text-neutral-500'
                  : 'italic text-neutral-400'
                : isLight
                  ? 'text-neutral-700'
                  : 'text-neutral-300',
            )}
          >
            {node.name}
          </span>
        </button>

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleFolderHidden(node.path);
          }}
          aria-label={toggleFolderLabel}
          aria-pressed={allHidden}
          title={toggleFolderLabel}
          className={cn(
            'shrink-0 rounded p-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [@media(hover:none)]:opacity-60',
            allHidden && 'opacity-100 [@media(hover:none)]:opacity-100',
            isLight
              ? 'text-neutral-600 hover:bg-neutral-200'
              : 'text-neutral-400 hover:bg-neutral-800',
          )}
        >
          {allHidden ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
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
                reducedMotion={reducedMotion}
                onFileSelect={onFileSelect}
                hiddenPaths={hiddenPaths}
                onToggleFileHidden={onToggleFileHidden}
                onToggleFolderHidden={onToggleFolderHidden}
                selectedFilePath={selectedFilePath}
              />
            ),
          )}
        </ul>
      )}
    </li>
  );
}
