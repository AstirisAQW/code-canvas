import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { vscDarkPlus, materialLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { SyntaxThemeContext, type PrismTheme } from '../../application/syntaxThemeContext';
import type { ThemeMode } from '../../domain/types';
import { GRAPH_THEME_COLORS } from '../theme/graphTheme';

const THEME_STORAGE_KEY = 'code-map:theme';

const SYNTAX_THEME_STYLES: Record<ThemeMode, PrismTheme> = {
  dark: vscDarkPlus,
  light: materialLight,
};

function readInitialTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return 'dark';
}

function getCodeBackground(theme: PrismTheme): string {
  const preStyle = theme['pre[class*="language-"]'] ?? theme['code[class*="language-"]'];
  return preStyle?.background?.toString() ?? '#1e1e1e';
}

function getLineNumberColor(theme: PrismTheme, mode: ThemeMode): string {
  if (mode === 'light') {
    return '#52525b';
  }
  const lineStyle = theme['.linenumber'] ?? theme['.token.comment'];
  return lineStyle?.color?.toString() ?? '#858585';
}

export function SyntaxThemeProvider({ children }: { children: ReactNode }) {
  const [themeName, setThemeNameState] = useState<ThemeMode>(readInitialTheme);

  const setThemeName = useCallback((nextTheme: ThemeMode) => {
    setThemeNameState(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage persistence errors.
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeNameState((current) => {
      const next: ThemeMode = current === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage persistence errors.
      }
      return next;
    });
  }, []);

  const value = useMemo(() => {
    const syntaxTheme = SYNTAX_THEME_STYLES[themeName];
    return {
      themeName,
      setThemeName,
      toggleTheme,
      syntaxTheme,
      codeBackground: getCodeBackground(syntaxTheme),
      lineNumberColor: getLineNumberColor(syntaxTheme, themeName),
      graphColors: GRAPH_THEME_COLORS[themeName],
    };
  }, [setThemeName, themeName, toggleTheme]);

  return <SyntaxThemeContext.Provider value={value}>{children}</SyntaxThemeContext.Provider>;
}
