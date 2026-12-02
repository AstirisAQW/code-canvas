import { useMemo, useState, type ReactNode } from 'react';
import { vscDarkPlus, materialLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import {
  SyntaxThemeContext,
  type PrismTheme,
} from '../../application/syntaxThemeContext';
import type { SyntaxThemeName } from '../../domain/types';
import { GRAPH_THEME_COLORS } from '../theme/graphTheme';

const SYNTAX_THEME_STYLES: Record<SyntaxThemeName, PrismTheme> = {
  dark: vscDarkPlus,
  light: materialLight,
};

function getCodeBackground(theme: PrismTheme): string {
  const preStyle = theme['pre[class*="language-"]'] ?? theme['code[class*="language-"]'];
  return preStyle?.background?.toString() ?? '#1e1e1e';
}

function getLineNumberColor(theme: PrismTheme): string {
  const lineStyle = theme['.linenumber'] ?? theme['.token.comment'];
  return lineStyle?.color?.toString() ?? '#6e7681';
}

export function SyntaxThemeProvider({ children }: { children: ReactNode }) {
  const [themeName, setThemeName] = useState<SyntaxThemeName>('dark');

  const value = useMemo(() => {
    const syntaxTheme = SYNTAX_THEME_STYLES[themeName];
    return {
      themeName,
      setThemeName,
      syntaxTheme,
      codeBackground: getCodeBackground(syntaxTheme),
      lineNumberColor: getLineNumberColor(syntaxTheme),
      graphColors: GRAPH_THEME_COLORS[themeName],
    };
  }, [themeName]);

  return <SyntaxThemeContext.Provider value={value}>{children}</SyntaxThemeContext.Provider>;
}
