import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  EyeOff,
  FileCode2,
} from 'lucide-react';
import type { FileNodeData } from '../../../domain/types';
import { cn } from '../../theme/cn';
import { getFileColor } from '../../theme/fileTypeColors';
import type { GraphThemeColors } from '../../theme/graphTheme';

interface FileNodeHeaderProps {
  file: FileNodeData;
  importCount: number;
  importerCount: number;
  lineCount: number;
  selected: boolean;
  isLight: boolean;
  graphColors: GraphThemeColors;
  copyState: 'idle' | 'copied' | 'error';
  collapsed: boolean;
  onCopy: (event: React.MouseEvent) => void;
  onHide: (event: React.MouseEvent) => void;
  onToggleCollapse: (event: React.MouseEvent) => void;
}

function formatCompactDirectory(filePath: string): string {
  const lastSlash = filePath.lastIndexOf('/');
  if (lastSlash <= 0) return '/';
  const dir = filePath.slice(0, lastSlash);
  const segments = dir.split('/').filter(Boolean);
  if (segments.length <= 2) return dir;
  return `…/${segments.slice(-2).join('/')}`;
}

export function FileNodeHeader({
  file,
  importCount,
  importerCount,
  lineCount,
  selected,
  isLight,
  graphColors,
  copyState,
  collapsed,
  onCopy,
  onHide,
  onToggleCollapse,
}: FileNodeHeaderProps) {
  const compactDirectory = formatCompactDirectory(file.path);
  const copyLabel =
    copyState === 'copied'
      ? `Copied ${file.name}`
      : copyState === 'error'
        ? `Clipboard access blocked for ${file.name}`
        : `Copy ${file.name} source code`;
  const collapseLabel = collapsed ? `Expand ${file.name}` : `Collapse ${file.name}`;
  const hideLabel = `Hide ${file.name} from graph`;
  const metricsSummary = `${importCount} outgoing imports, ${importerCount} incoming importers, ${lineCount} lines`;

  const actionButtonClass = cn(
    'shrink-0 rounded p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
    isLight ? 'hover:bg-neutral-200' : 'hover:bg-neutral-800',
  );

  return (
    <div
      onDoubleClick={onToggleCollapse}
      className={cn(
        'custom-drag-handle flex cursor-grab items-center justify-between gap-3 rounded-t-xl px-4 py-2.5 active:cursor-grabbing',
        collapsed ? 'rounded-b-xl' : 'border-b',
      )}
      style={{
        backgroundColor: graphColors.nodeHeaderBackground,
        borderColor: graphColors.nodeBorder,
      }}
    >
      <div className="flex min-w-0 items-center gap-2 overflow-hidden">
        <FileCode2
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 ${getFileColor(file.name, isLight)}`}
        />
        <span
          className="truncate font-mono text-sm font-medium"
          style={{ color: graphColors.nodeTitleText }}
        >
          {file.name}
        </span>
        <span
          className="truncate px-1 font-mono text-xs"
          style={{ color: graphColors.nodePathText }}
          title={file.path}
        >
          {compactDirectory}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span className="sr-only">{metricsSummary}</span>
        <div
          aria-hidden="true"
          className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums"
          style={{ color: graphColors.nodePathText }}
          title={metricsSummary}
        >
          {importCount > 0 && (
            <span className={isLight ? 'text-blue-700' : 'text-blue-400'}>→{importCount}</span>
          )}
          {importerCount > 0 && (
            <span className={isLight ? 'text-emerald-700' : 'text-green-400'}>←{importerCount}</span>
          )}
          <span>{lineCount}L</span>
        </div>

        <span className="sr-only" aria-live="polite">
          {copyState === 'copied'
            ? `${file.name} copied to clipboard`
            : copyState === 'error'
              ? `Clipboard access blocked for ${file.name}`
              : ''}
        </span>

        {copyState === 'error' && (
          <span
            className={cn(
              'rounded px-1.5 py-0.5 text-[11px] font-medium',
              isLight ? 'bg-red-100 text-red-800' : 'bg-red-950 text-red-200',
            )}
          >
            Copy blocked
          </span>
        )}

        <div
          className="flex items-center gap-1"
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            tabIndex={selected ? 0 : -1}
            onClick={onCopy}
            aria-label={copyLabel}
            title={copyLabel}
            className={actionButtonClass}
            style={{ color: graphColors.nodeIconText }}
          >
            {copyState === 'copied' ? (
              <Check className="h-3.5 w-3.5 text-green-600" aria-hidden="true" />
            ) : copyState === 'error' ? (
              <AlertCircle className="h-3.5 w-3.5 text-red-500" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            tabIndex={selected ? 0 : -1}
            onClick={onHide}
            aria-label={hideLabel}
            title={hideLabel}
            className={actionButtonClass}
            style={{ color: graphColors.nodeIconText }}
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            tabIndex={selected ? 0 : -1}
            onClick={onToggleCollapse}
            aria-label={collapseLabel}
            aria-expanded={!collapsed}
            title={`${collapseLabel} (or double-click header)`}
            className={actionButtonClass}
            style={{ color: graphColors.nodeIconText }}
          >
            {collapsed ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
