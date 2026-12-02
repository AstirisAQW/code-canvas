export const FILE_NODE_METRICS = {
  headerHeight: 47,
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
