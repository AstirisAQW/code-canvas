import { useReducedMotion } from '../../../application/useReducedMotion';
import type { WorkspaceTreeNode } from '../../../domain/types';
import { cn } from '../../theme/cn';
import { FileRow } from './FileRow';
import { FolderRow } from './FolderRow';

interface WorkspaceTreeProps {
  tree: WorkspaceTreeNode[];
  isLight: boolean;
  onFileSelect: (filePath: string) => void;
  selectedFilePath: string | null;
}

export function WorkspaceTree({
  tree,
  isLight,
  onFileSelect,
  selectedFilePath,
}: WorkspaceTreeProps) {
  const reducedMotion = useReducedMotion();

  if (tree.length === 0) {
    return (
      <p className={cn('text-sm', isLight ? 'text-neutral-600' : 'text-neutral-400')}>
        No supported source files found in this folder.
      </p>
    );
  }

  return (
    <nav aria-label="Workspace files" className="custom-scrollbar -mr-2 h-full overflow-y-auto pr-2">
      <ul role="list" className="space-y-0.5">
        {tree.map((node) =>
          node.isFile ? (
            <FileRow
              key={node.path}
              node={node}
              depth={0}
              isLight={isLight}
              reducedMotion={reducedMotion}
              onFileSelect={onFileSelect}
              selectedFilePath={selectedFilePath}
            />
          ) : (
            <FolderRow
              key={node.path}
              node={node}
              depth={0}
              isLight={isLight}
              reducedMotion={reducedMotion}
              onFileSelect={onFileSelect}
              selectedFilePath={selectedFilePath}
            />
          ),
        )}
      </ul>
    </nav>
  );
}
