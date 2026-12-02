import { Panel } from '@xyflow/react';
import { LayoutGrid, LayoutTemplate, Search } from 'lucide-react';
import { cn } from '../../theme/cn';
import type { GraphThemeColors } from '../../theme/graphTheme';

interface CanvasToolbarProps {
  graphColors: GraphThemeColors;
  canSearch: boolean;
  onToggleSidebar: () => void;
  onRelayout: () => void;
  onOpenSearch: () => void;
}

export function CanvasToolbar({
  graphColors,
  canSearch,
  onToggleSidebar,
  onRelayout,
  onOpenSearch,
}: CanvasToolbarProps) {
  const buttonStyle = {
    backgroundColor: graphColors.controlsBackground,
    borderColor: graphColors.controlsBorder,
    color: graphColors.controlsIcon,
  };

  return (
    <Panel position="top-left" className="m-4 flex gap-2">
      <button
        type="button"
        onClick={onToggleSidebar}
        className="rounded-lg border p-2.5 shadow-xl transition-all"
        style={buttonStyle}
        title="Toggle Sidebar"
      >
        <LayoutTemplate className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={onRelayout}
        className="rounded-lg border p-2.5 shadow-xl transition-all"
        style={buttonStyle}
        title="Auto-arrange nodes by their current size"
      >
        <LayoutGrid className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={onOpenSearch}
        disabled={!canSearch}
        className={cn(
          'rounded-lg border p-2.5 shadow-xl transition-all',
          !canSearch && 'cursor-not-allowed opacity-40',
        )}
        style={buttonStyle}
        title={canSearch ? 'Search files, symbols, and code (Ctrl+K)' : 'Load a project to search'}
        aria-label="Search files, symbols, and code"
      >
        <Search className="h-5 w-5" />
      </button>
    </Panel>
  );
}
