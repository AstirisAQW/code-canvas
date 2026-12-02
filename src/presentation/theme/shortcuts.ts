export const IS_MAC =
  typeof navigator !== 'undefined' &&
  /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);

export function formatShortcut(key: string): string {
  return IS_MAC ? `⌘${key}` : `Ctrl ${key}`;
}

export function getZoomKeyLabel(): string {
  return IS_MAC ? '⌘ + Scroll' : 'Ctrl + Scroll';
}

export function getZoomActivationKey(): 'Meta' | 'Control' {
  return IS_MAC ? 'Meta' : 'Control';
}
