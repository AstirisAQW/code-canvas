import { useCallback, useMemo, useState, type ReactNode } from 'react';
import a11yOneLight from 'react-syntax-highlighter/dist/esm/styles/prism/a11y-one-light';
import vscDarkPlus from 'react-syntax-highlighter/dist/esm/styles/prism/vsc-dark-plus';
import { SyntaxThemeContext, type PrismTheme } from '../../application/syntaxThemeContext';
import type { ThemeMode } from '../../domain/types';
import { GRAPH_THEME_COLORS } from '../theme/graphTheme';

const THEME_STORAGE_KEY = 'code-canvas:theme';
const LIGHT_LINE_NUMBER_COLOR = '#52525b';

const SYNTAX_THEME_STYLES: Record<ThemeMode, PrismTheme> = {
  dark: vscDarkPlus,
  // Most light themes are too pale to read. In this one every colour has a contrast above 4.5:1.
  // Line numbers are styled as comments, which are italic here.
  light: { ...a11yOneLight, linenumber: { color: LIGHT_LINE_NUMBER_COLOR, fontStyle: 'normal' } },
};

function readInitialTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    return 'dark';
  }
  return 'dark';
}

function getCodeBackground(theme: PrismTheme): string {
  const preStyle = theme['pre[class*="language-"]'] ?? theme['code[class*="language-"]'];
  return preStyle?.background?.toString() ?? '#1e1e1e';
}

function getLineNumberColor(theme: PrismTheme, mode: ThemeMode): string {
  if (mode === 'light') {
    return LIGHT_LINE_NUMBER_COLOR;
  }
  const lineStyle = theme['.linenumber'] ?? theme['.token.comment'];
  return lineStyle?.color?.toString() ?? '#858585';
}

export function SyntaxThemeProvider({ children }: { children: ReactNode }) {
  const [themeName, setThemeNameState] = useState<ThemeMode>(readInitialTheme);

  const toggleTheme = useCallback(() => {
    setThemeNameState((current) => {
      const next: ThemeMode = current === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        return next;
      }
      return next;
    });
  }, []);

  const value = useMemo(() => {
    const syntaxTheme = SYNTAX_THEME_STYLES[themeName];
    return {
      themeName,
      toggleTheme,
      syntaxTheme,
      codeBackground: getCodeBackground(syntaxTheme),
      lineNumberColor: getLineNumberColor(syntaxTheme, themeName),
      graphColors: GRAPH_THEME_COLORS[themeName],
    };
  }, [themeName, toggleTheme]);

  return <SyntaxThemeContext.Provider value={value}>{children}</SyntaxThemeContext.Provider>;
}
