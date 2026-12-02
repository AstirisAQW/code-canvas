import type React from 'react';

const MODAL_FOCUSABLE_SELECTOR =
  'input:not([disabled]), button:not([disabled]):not([tabindex="-1"])';

export function trapModalTabKey(
  event: React.KeyboardEvent,
  container: HTMLElement | null,
): void {
  if (event.key !== 'Tab' || !container) return;

  const focusables = container.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE_SELECTOR);
  if (focusables.length === 0) return;

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;

  if (active === container || !container.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }

  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}
