import { memo, useMemo } from 'react';
import type {} from 'react-syntax-highlighter';
import SyntaxHighlighter from 'react-syntax-highlighter/dist/esm/prism-light';
import css from 'react-syntax-highlighter/dist/esm/languages/prism/css';
import javascript from 'react-syntax-highlighter/dist/esm/languages/prism/javascript';
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json';
import jsx from 'react-syntax-highlighter/dist/esm/languages/prism/jsx';
import markdown from 'react-syntax-highlighter/dist/esm/languages/prism/markdown';
import markup from 'react-syntax-highlighter/dist/esm/languages/prism/markup';
import tsx from 'react-syntax-highlighter/dist/esm/languages/prism/tsx';
import typescript from 'react-syntax-highlighter/dist/esm/languages/prism/typescript';
import type { PrismTheme } from '../../../application/syntaxThemeContext';
import type { FileNodeData } from '../../../domain/types';
import { isDenseCode } from '../../../domain/workspace/filePolicy';

SyntaxHighlighter.registerLanguage('typescript', typescript);
SyntaxHighlighter.registerLanguage('tsx', tsx);
SyntaxHighlighter.registerLanguage('javascript', javascript);
SyntaxHighlighter.registerLanguage('jsx', jsx);
SyntaxHighlighter.registerLanguage('css', css);
SyntaxHighlighter.registerLanguage('html', markup);
SyntaxHighlighter.registerLanguage('markup', markup);
SyntaxHighlighter.registerLanguage('json', json);
SyntaxHighlighter.registerLanguage('markdown', markdown);

const CODE_TAG_PROPS = {
  style: {
    fontFamily: 'var(--font-mono)',
  },
} as const;

interface FileNodeBodyProps {
  file: FileNodeData;
  syntaxTheme: PrismTheme;
  codeBackground: string;
  lineNumberColor: string;
  paddingTop: number;
  lineHeight: number;
}

export const FileNodeBody = memo(function FileNodeBody({
  file,
  syntaxTheme,
  codeBackground,
  lineNumberColor,
  paddingTop,
  lineHeight,
}: FileNodeBodyProps) {
  const customStyle = useMemo(
    () => ({
      margin: 0,
      padding: `${paddingTop}px 1rem`,
      background: codeBackground,
      backgroundColor: codeBackground,
      fontFamily: 'var(--font-mono)',
      fontSize: '12px',
      lineHeight: `${lineHeight}px`,
    }),
    [codeBackground, lineHeight, paddingTop],
  );

  const lineNumberStyle = useMemo(
    () => ({
      minWidth: '3em',
      paddingRight: '1em',
      color: lineNumberColor,
      textAlign: 'right' as const,
      fontFamily: 'var(--font-mono)',
    }),
    [lineNumberColor],
  );

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const isHorizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey;
    if (!isHorizontal) return;
    const pre = event.currentTarget.querySelector('pre');
    if (pre && pre.scrollWidth > pre.clientWidth) {
      event.stopPropagation();
    }
  };

  return (
    <div onWheel={handleWheel}>
      <SyntaxHighlighter
        language={isDenseCode(file.content) ? 'text' : file.language}
        style={syntaxTheme}
        className="custom-scrollbar"
        customStyle={customStyle}
        codeTagProps={CODE_TAG_PROPS}
        showLineNumbers
        lineNumberStyle={lineNumberStyle}
      >
        {file.content}
      </SyntaxHighlighter>
    </div>
  );
});
