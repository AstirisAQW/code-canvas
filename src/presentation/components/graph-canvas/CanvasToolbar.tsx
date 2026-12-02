import { Panel } from '@xyflow/react';
import {
  ChevronsDownUp,
  ChevronsUpDown,
  Focus,
  HelpCircle,
  LayoutGrid,
  Moon,
  PanelLeft,
  Search,
  Sun,
} from 'lucide-react';
import { useCloseOnOutsideClick } from '../../../application/useCloseOnOutsideClick';
import { useSyntaxTheme } from '../../../application/useSyntaxTheme';
import { cn } from '../../theme/cn';
import type { GraphThemeColors } from '../../theme/graphTheme';
import { formatShortcut, getZoomKeyLabel } from '../../theme/shortcuts';

interface CanvasToolbarProps {
  graphColors: GraphThemeColors;
  isLight: boolean;
  isSidebarOpen: boolean;
  isLegendOpen: boolean;
  directoryName: string | null;
  fileCount: number;
  hiddenCount: number;
  canSearch: boolean;
  areAllCollapsed: boolean;
  hoverFocusEnabled: boolean;
  onToggleSidebar: () => void;
  onToggleLegend: () => void;
  onCloseLegend: () => void;
  onRelayout: () => void;
  onToggleCollapseAll: () => void;
  onToggleHoverFocus: () => void;
  onOpenSearch: () => void;
  onShowAllHidden: () => void;
}

export function CanvasToolbar({
  graphColors,
  isLight,
  isSidebarOpen,
  isLegendOpen,
  directoryName,
  fileCount,
  hiddenCount,
  canSearch,
  areAllCollapsed,
  hoverFocusEnabled,
  onToggleSidebar,
  onToggleLegend,
  onCloseLegend,
  onRelayout,
  onToggleCollapseAll,
  onToggleHoverFocus,
  onOpenSearch,
  onShowAllHidden,
}: CanvasToolbarProps) {
  const { toggleTheme } = useSyntaxTheme();
  const legendRef = useCloseOnOutsideClick(onCloseLegend);

  const groupStyle = {
    backgroundColor: graphColors.controlsBackground,
    borderColor: graphColors.controlsBorder,
    color: graphColors.controlsIcon,
  };

  const buttonClass = cn(
    'flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500',
    isLight ? 'hover:bg-neutral-100' : 'hover:bg-neutral-800',
  );

  const collapseLabel = areAllCollapsed ? 'Expand all file nodes' : 'Collapse all file nodes';
  const hoverFocusLabel = hoverFocusEnabled
    ? 'Disable focus on node hover'
    : 'Enable focus on node hover';
  const hoverFocusTitle = hoverFocusEnabled
    ? 'Hover focus: On — click to trace on click only'
    : 'Hover focus: Off — click to focus nodes on hover';
  const nextThemeLabel = isLight ? 'Switch to dark theme' : 'Switch to light theme';

  return (
    <>
      <Panel position="top-left" className="m-4 flex flex-wrap items-center gap-2">
        {/* Group 1: Sidebar open + Search (only when workspace is loaded and sidebar is closed) */}
        {!isSidebarOpen && directoryName && (
          <div
            className="flex divide-x overflow-hidden rounded-lg border shadow-md"
            style={groupStyle}
          >
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Show sidebar"
              aria-expanded={false}
              className={buttonClass}
              title={`Show Sidebar (${formatShortcut('B')})`}
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            {canSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                className={cn(buttonClass, 'px-3')}
                style={{ borderColor: graphColors.controlsBorder }}
                title={`Search files, symbols, and code (${formatShortcut('K')})`}
                aria-label="Search files, symbols, and code"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Search</span>
                <kbd
                  className={cn(
                    'hidden rounded border px-1.5 py-0.5 font-mono text-[11px] sm:inline',
                    isLight
                      ? 'border-neutral-300 bg-neutral-50 text-neutral-600'
                      : 'border-neutral-700 bg-neutral-800 text-neutral-300',
                  )}
                >
                  {formatShortcut('K')}
                </kbd>
              </button>
            )}
          </div>
        )}

        {/* Group 2: Cohesive graph actions with concise desktop labels */}
        {canSearch && (
          <div
            className="flex divide-x overflow-hidden rounded-lg border shadow-md"
            style={groupStyle}
          >
            <button
              type="button"
              onClick={onRelayout}
              aria-label="Auto-arrange nodes and fit view"
              className={buttonClass}
              title="Auto-arrange nodes and fit view"
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Arrange</span>
            </button>

            <button
              type="button"
              onClick={onToggleCollapseAll}
              aria-label={collapseLabel}
              className={buttonClass}
              style={{ borderColor: graphColors.controlsBorder }}
              title={collapseLabel}
            >
              {areAllCollapsed ? (
                <ChevronsUpDown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronsDownUp className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{areAllCollapsed ? 'Expand' : 'Collapse'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleHoverFocus}
              aria-pressed={hoverFocusEnabled}
              aria-label={hoverFocusLabel}
              className={cn(
                buttonClass,
                hoverFocusEnabled
                  ? isLight
                    ? 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                    : 'bg-blue-500/15 text-blue-300 hover:bg-blue-500/25'
                  : isLight
                    ? 'text-neutral-600'
                    : 'text-neutral-400',
              )}
              style={{ borderColor: graphColors.controlsBorder }}
              title={hoverFocusTitle}
            >
              <Focus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Hover focus</span>
            </button>
          </div>
        )}

        {/* Compact Orientation HUD when sidebar is closed (hidden-files trigger stays visible on mobile too) */}
        {!isSidebarOpen && directoryName && fileCount > 0 && (
          <div
            className={cn(
              'items-center gap-2 rounded-lg border px-3 py-1.5 text-xs shadow-md tabular-nums',
              hiddenCount > 0 ? 'flex' : 'hidden md:flex',
            )}
            style={groupStyle}
          >
            <span
              className={cn(
                'hidden max-w-36 truncate font-semibold md:inline',
                isLight ? 'text-neutral-900' : 'text-neutral-100',
              )}
              title={directoryName}
            >
              {directoryName}
            </span>
            <span className={cn('hidden md:inline', isLight ? 'text-neutral-600' : 'text-neutral-400')}>
              {fileCount} {fileCount === 1 ? 'file' : 'files'}
            </span>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={onShowAllHidden}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                  isLight
                    ? 'bg-blue-100 text-blue-800 hover:bg-blue-200'
                    : 'bg-blue-500/20 text-blue-300 hover:bg-blue-500/30',
                )}
              >
                Show {hiddenCount} hidden
              </button>
            )}
          </div>
        )}
      </Panel>

      {/* Permanent top-right utility anchor: Theme toggle + Legend (?) */}
      <Panel position="top-right" className="m-4">
        <div className="relative" ref={legendRef}>
          <div
            className="flex divide-x overflow-hidden rounded-lg border shadow-md"
            style={groupStyle}
          >
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={nextThemeLabel}
              className={buttonClass}
              title={nextThemeLabel}
            >
              {isLight ? (
                <Moon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleLegend}
              aria-label="Canvas controls and legend"
              aria-expanded={isLegendOpen}
              className={buttonClass}
              style={{ borderColor: graphColors.controlsBorder }}
              title="Canvas controls and legend (?)"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {isLegendOpen && (
            <div
              role="region"
              aria-label="Canvas legend and shortcuts"
              className={cn(
                'custom-scrollbar absolute right-0 top-full z-30 mt-2 max-h-[calc(100vh-5.5rem)] w-76 overflow-y-auto rounded-lg border p-3.5 text-xs shadow-xl max-sm:fixed max-sm:top-18 max-sm:right-4 max-sm:left-4 max-sm:mt-0 max-sm:w-auto',
                isLight
                  ? 'border-neutral-200 bg-white text-neutral-700'
                  : 'border-neutral-800 bg-[#141414] text-neutral-300',
              )}
            >
              <p
                className={cn(
                  'mb-2 font-semibold',
                  isLight ? 'text-neutral-900' : 'text-neutral-100',
                )}
              >
                Graph Legend
              </p>
              <ul className="mb-3 space-y-1.5">
                <li className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: graphColors.handleImport }}
                    aria-hidden="true"
                  />
                  <span>Outgoing import (solid wire · → count)</span>
                </li>
                <li className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: graphColors.handleExport }}
                    aria-hidden="true"
                  />
                  <span>Incoming importer (dashed wire · ← count)</span>
                </li>
                <li className={isLight ? 'text-neutral-600' : 'text-neutral-400'}>
                  Click a card to lock its trace, click a wire (or the bottom trace bar) to jump to
                  connected files, double-click a card header to collapse it, or toggle Hover focus
                  in the toolbar for click-only tracing.
                </li>
              </ul>

              <p
                className={cn(
                  'mb-2 border-t pt-2.5 font-semibold',
                  isLight
                    ? 'border-neutral-200 text-neutral-900'
                    : 'border-neutral-800 text-neutral-100',
                )}
              >
                Navigation &amp; Scope
              </p>
              <dl className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <dt>Pan canvas</dt>
                  <dd className="font-mono">Scroll / Drag</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt>Zoom canvas</dt>
                  <dd className="font-mono">{getZoomKeyLabel()}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt>Search</dt>
                  <dd className="font-mono">{formatShortcut('K')}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt>Toggle sidebar</dt>
                  <dd className="font-mono">{formatShortcut('B')}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt>Trace drawer</dt>
                  <dd className="font-mono">T</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt>Jump back</dt>
                  <dd className="font-mono">Alt+←</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt>Undo action</dt>
                  <dd className="font-mono">{formatShortcut('Z')}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt>Toggle legend</dt>
                  <dd className="font-mono">?</dd>
                </div>
              </dl>
              <p
                className={cn(
                  'mt-2.5 border-t pt-2 text-[11px] leading-relaxed',
                  isLight
                    ? 'border-neutral-200 text-neutral-600'
                    : 'border-neutral-800 text-neutral-400',
                )}
              >
                Traces relative ES imports &amp; re-exports. Hide files from card headers or the
                sidebar. Repos over 25 files open collapsed.
              </p>
            </div>
          )}
        </div>
      </Panel>
    </>
  );
}
