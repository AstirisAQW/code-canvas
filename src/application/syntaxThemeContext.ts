import { createContext } from 'react';
import type { CSSProperties } from 'react';
import type { ThemeMode } from '../domain/types';
import type { GraphThemeColors } from '../presentation/theme/graphTheme';

export type PrismTheme = Record<string, CSSProperties>;

export interface SyntaxThemeContextValue {
  themeName: ThemeMode;
  setThemeName: (themeName: ThemeMode) => void;
  toggleTheme: () => void;
  syntaxTheme: PrismTheme;
  codeBackground: string;
  lineNumberColor: string;
  graphColors: GraphThemeColors;
}

export const SyntaxThemeContext = createContext<SyntaxThemeContextValue | null>(null);
