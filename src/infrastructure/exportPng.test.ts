import { describe, expect, it } from 'vitest';
import { getExportFileName, getExportFrame, removeInvalidXmlCharacters } from './exportPng';

describe('exportPng', () => {
  it('draws small maps at double size with padding on every side', () => {
    expect(getExportFrame({ x: -100, y: 50, width: 880, height: 380 })).toEqual({
      width: 2000,
      height: 1000,
      transform: 'translate(320px, 20px) scale(2)',
    });
  });

  it.each([
    { x: 0, y: 0, width: 100_000, height: 500 },
    { x: 0, y: 0, width: 500, height: 100_000 },
    { x: 0, y: 0, width: 40_000, height: 40_000 },
  ])('keeps a $width x $height map inside the browser limits', (bounds) => {
    const { width, height } = getExportFrame(bounds);
    expect(Math.max(width, height)).toBeLessThanOrEqual(16_384);
    expect(width * height).toBeLessThanOrEqual(64_000_000);
    expect(Math.min(width, height)).toBeGreaterThan(0);
  });

  it('removes only the characters that an SVG cannot hold', () => {
    expect(removeInvalidXmlCharacters('a\u0000\u001b\f\uffff\ud83db')).toBe('ab');
    expect(removeInvalidXmlCharacters('\té\r\n漢 😀')).toBe('\té\r\n漢 😀');
  });

  it('turns workspace names into safe file names', () => {
    expect(getExportFileName('Sample Project')).toBe('Sample-Project-canvas.png');
    expect(getExportFileName('owner/repo/src')).toBe('owner-repo-src-canvas.png');
    expect(getExportFileName('///')).toBe('code-canvas.png');
  });
});
