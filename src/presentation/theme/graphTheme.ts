export interface GraphThemeColors {
  canvasBackground: string;
  dotColor: string;
  controlsBackground: string;
  controlsBorder: string;
  controlsIcon: string;
  minimapNode: string;
  minimapMask: string;
  nodeBackground: string;
  nodeBorder: string;
  nodeHeaderBackground: string;
  nodeSelectedBorder: string;
  nodeTitleText: string;
  nodePathText: string;
  nodeIconText: string;
  edgeQuiet: string;
  edgeQuietOpacity: number;
  edgeOutgoing: string;
  edgeIncoming: string;
  edgeDimmedOpacity: number;
  handleImport: string;
  handleExport: string;
  emptyCardBg: string;
  emptyCardBorder: string;
  emptyHeadingText: string;
  emptyBodyText: string;
  emptyMutedText: string;
}

export const GRAPH_THEME_COLORS: Record<'dark' | 'light', GraphThemeColors> = {
  dark: {
    canvasBackground: '#0E0E0E',
    dotColor: '#262626',
    controlsBackground: '#171717',
    controlsBorder: '#2a2a2a',
    controlsIcon: '#d4d4d4',
    minimapNode: '#3b3b3b',
    minimapMask: 'rgba(0, 0, 0, 0.72)',
    nodeBackground: '#1e1e1e',
    nodeBorder: '#2e2e2e',
    nodeHeaderBackground: '#181818',
    nodeSelectedBorder: '#3b82f6',
    nodeTitleText: '#f5f5f5',
    nodePathText: '#a3a3a3',
    nodeIconText: '#d4d4d4',
    edgeQuiet: '#60a5fa',
    edgeQuietOpacity: 0.36,
    edgeOutgoing: '#3b82f6',
    edgeIncoming: '#22c55e',
    edgeDimmedOpacity: 0.12,
    handleImport: '#60a5fa',
    handleExport: '#4ade80',
    emptyCardBg: '#141414',
    emptyCardBorder: '#262626',
    emptyHeadingText: '#f5f5f5',
    emptyBodyText: '#a3a3a3',
    emptyMutedText: '#a3a3a3',
  },
  light: {
    canvasBackground: '#F4F4F5',
    dotColor: '#D4D4D8',
    controlsBackground: '#FFFFFF',
    controlsBorder: '#D4D4D8',
    controlsIcon: '#3F3F46',
    minimapNode: '#A1A1AA',
    minimapMask: 'rgba(255, 255, 255, 0.75)',
    nodeBackground: '#FFFFFF',
    nodeBorder: '#D4D4D8',
    nodeHeaderBackground: '#F4F4F5',
    nodeSelectedBorder: '#1D4ED8',
    nodeTitleText: '#18181B',
    nodePathText: '#52525B',
    nodeIconText: '#52525B',
    edgeQuiet: '#2563EB',
    edgeQuietOpacity: 0.5,
    edgeOutgoing: '#1D4ED8',
    edgeIncoming: '#15803D',
    edgeDimmedOpacity: 0.16,
    handleImport: '#1D4ED8',
    handleExport: '#15803D',
    emptyCardBg: '#FFFFFF',
    emptyCardBorder: '#E4E4E7',
    emptyHeadingText: '#18181B',
    emptyBodyText: '#52525B',
    emptyMutedText: '#52525B',
  },
};
