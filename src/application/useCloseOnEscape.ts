import { useEffect } from 'react';

export function useCloseOnEscape(onClose: () => void, isOpen = true): void {
  useEffect(() => {
    if (!isOpen) return;
    function handleWindowKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }

    window.addEventListener('keydown', handleWindowKeyDown);
    return () => window.removeEventListener('keydown', handleWindowKeyDown);
  }, [onClose, isOpen]);
}
