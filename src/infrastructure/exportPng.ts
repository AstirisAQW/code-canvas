import { nextFrame } from './concurrency';

const XHTML = 'http://www.w3.org/1999/xhtml';
const PADDING = 60;
const MAX_SCALE = 2;
// Browsers return an empty image above a size limit, and memory use is 4 bytes per pixel.
const MAX_SIDE_PX = 16_384;
const MAX_AREA_PX = 64_000_000;
const RENDER_TIMEOUT_MS = 30_000;

export interface MapBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function getExportFrame(bounds: MapBounds): {
  width: number;
  height: number;
  transform: string;
} {
  const fullWidth = bounds.width + PADDING * 2;
  const fullHeight = bounds.height + PADDING * 2;
  const scale = Math.min(
    MAX_SCALE,
    MAX_SIDE_PX / Math.max(fullWidth, fullHeight),
    Math.sqrt(MAX_AREA_PX / (fullWidth * fullHeight)),
  );

  return {
    width: Math.floor(fullWidth * scale),
    height: Math.floor(fullHeight * scale),
    transform: `translate(${(PADDING - bounds.x) * scale}px, ${(PADDING - bounds.y) * scale}px) scale(${scale})`,
  };
}

export function getExportFileName(workspaceName: string): string {
  const safeName = workspaceName.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[-.]+|-+$/g, '');
  return `${safeName || 'code'}-canvas.png`;
}

/** SVG does not allow control characters or broken emoji halves. One of them stops the export. */
export function removeInvalidXmlCharacters(text: string): string {
  return text.replace(/[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu, '');
}

async function waitForAllCards(viewport: HTMLElement, cardCount: number): Promise<void> {
  const deadline = performance.now() + RENDER_TIMEOUT_MS;
  while (viewport.querySelectorAll('.react-flow__node').length < cardCount) {
    if (performance.now() > deadline) throw new Error('Not every card was drawn in time.');
    await nextFrame();
  }
  // Lines are drawn after their cards.
  await nextFrame();
}

async function toDataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** An SVG image cannot load files, so web fonts are placed inside the CSS. */
async function fetchFontCss(href: string): Promise<string> {
  try {
    const css = await (await fetch(href)).text();
    const urls = [...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map((match) => match[1]))];
    const dataUrls = new Map(
      await Promise.all(urls.map(async (url) => [url, await toDataUrl(url)] as const)),
    );
    return css.replace(/url\((https:[^)]+)\)/g, (_match, url: string) => `url(${dataUrls.get(url)})`);
  } catch {
    // Offline: the image uses the fallback fonts.
    return '';
  }
}

async function collectPageCss(): Promise<string> {
  const parts = await Promise.all(
    Array.from(document.styleSheets, (sheet) => {
      if (sheet.href && new URL(sheet.href).origin !== window.location.origin) {
        return fetchFontCss(sheet.href);
      }
      return Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
    }),
  );
  return parts.join('\n');
}

/**
 * Wraps a copy of the map and one copy of the page's CSS in an SVG. Image libraries copy the
 * computed styles of every element instead, which takes minutes on a large expanded map.
 */
function buildMapSvg(
  viewport: HTMLElement,
  css: string,
  { width, height, transform }: ReturnType<typeof getExportFrame>,
): string {
  const style = document.createElementNS(XHTML, 'style');
  style.textContent = css;

  // The CSS needs the theme attribute and the React Flow class above the map.
  const themeRoot = document.createElement('div');
  themeRoot.dataset.theme = viewport.closest<HTMLElement>('[data-theme]')?.dataset.theme;
  const flowRoot = document.createElement('div');
  flowRoot.className = viewport.closest('.react-flow')?.className ?? '';
  const { fontFamily, fontSize, lineHeight, color } = window.getComputedStyle(viewport);
  Object.assign(flowRoot.style, { fontFamily, fontSize, lineHeight, color });
  flowRoot.style.width = `${width}px`;
  flowRoot.style.height = `${height}px`;

  const map = viewport.cloneNode(true) as HTMLElement;
  map.style.transform = transform;
  flowRoot.append(map);
  themeRoot.append(style, flowRoot);

  const content = removeInvalidXmlCharacters(new XMLSerializer().serializeToString(themeRoot));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${content}</foreignObject></svg>`;
}

/** Saves the whole map. Off-screen cards must already be set to render. */
export async function exportMapPng(
  canvasElement: HTMLElement,
  options: { bounds: MapBounds; cardCount: number; background: string; workspaceName: string },
): Promise<void> {
  const viewport = canvasElement.querySelector<HTMLElement>('.react-flow__viewport');
  if (!viewport) throw new Error('The map is not on the page.');
  const css = await collectPageCss();
  await waitForAllCards(viewport, options.cardCount);

  const frame = getExportFrame(options.bounds);
  const image = new Image();
  // A blob URL would make the canvas unreadable in some browsers; a data URL does not.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildMapSvg(viewport, css, frame))}`;
  await image.decode();

  const output = document.createElement('canvas');
  output.width = frame.width;
  output.height = frame.height;
  const context = output.getContext('2d');
  if (!context) throw new Error('The browser could not create the image.');
  context.fillStyle = options.background;
  context.fillRect(0, 0, frame.width, frame.height);
  context.drawImage(image, 0, 0);

  const blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The browser could not create the image.');

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = getExportFileName(options.workspaceName);
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
