/**
 * Shared geometry for FileNode rendering, edge-handle alignment, and line-level
 * viewport centering. Keeping these values in one place ensures search jumps
 * land on the exact pixel row rendered by SyntaxHighlighter.
 */
export const FILE_NODE_METRICS = {
  headerHeight: 45,
  paddingTop: 16,
  lineHeight: 18,
} as const;

export function getLineCenterOffsetY(lineIndex: number): number {
  return (
    FILE_NODE_METRICS.headerHeight +
    FILE_NODE_METRICS.paddingTop +
    lineIndex * FILE_NODE_METRICS.lineHeight +
    FILE_NODE_METRICS.lineHeight / 2
  );
}
