import { PanelLeftClose } from 'lucide-react';
import { useSyntaxTheme } from '../../application/useSyntaxTheme';
import { cn } from '../theme/cn';
import { formatShortcut } from '../theme/shortcuts';

interface SidebarHeaderProps {
  onCloseSidebar: () => void;
}

function BrandMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect x="1" y="3" width="6" height="5" rx="1.25" fill="currentColor" fillOpacity="0.95" />
      <rect x="11" y="10" width="6" height="5" rx="1.25" fill="currentColor" fillOpacity="0.95" />
      <path
        d="M7 5.5C9.5 5.5 8.5 12.5 11 12.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SidebarHeader({ onCloseSidebar }: SidebarHeaderProps) {
  const { themeName } = useSyntaxTheme();
  const isLight = themeName === 'light';

  return (
    <div className="mb-4 flex items-center gap-2.5">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
        <BrandMark />
      </div>
      <span
        className={cn(
          'flex-1 text-base font-semibold tracking-tight',
          isLight ? 'text-neutral-900' : 'text-neutral-100',
        )}
      >
        Code Canvas
      </span>
      <button
        type="button"
        onClick={onCloseSidebar}
        title={`Close sidebar (${formatShortcut('B')})`}
        aria-label="Close sidebar"
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
          isLight
            ? 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100'
            : 'border-neutral-800 bg-neutral-900 text-neutral-300 hover:bg-neutral-800',
        )}
      >
        <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
