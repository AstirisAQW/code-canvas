import { useContext } from 'react';
import { SyntaxThemeContext, type SyntaxThemeContextValue } from './syntaxThemeContext';

export function useSyntaxTheme(): SyntaxThemeContextValue {
  const context = useContext(SyntaxThemeContext);
  if (!context) {
    throw new Error('useSyntaxTheme must be used within SyntaxThemeProvider');
  }
  return context;
}
