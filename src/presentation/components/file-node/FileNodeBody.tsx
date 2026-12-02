import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import type { PrismTheme } from '../../../application/syntaxThemeContext';
import type { FileNodeData } from '../../../domain/types';

interface FileNodeBodyProps {
  file: FileNodeData;
  syntaxTheme: PrismTheme;
  codeBackground: string;
  lineNumberColor: string;
  paddingTop: number;
  lineHeight: number;
}

export function FileNodeBody({
  file,
  syntaxTheme,
  codeBackground,
  lineNumberColor,
  paddingTop,
  lineHeight,
}: FileNodeBodyProps) {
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
        language={file.language}
        style={syntaxTheme}
        className="custom-scrollbar"
        customStyle={{
          margin: 0,
          padding: `${paddingTop}px 1rem`,
          background: codeBackground,
          backgroundColor: codeBackground,
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          lineHeight: `${lineHeight}px`,
        }}
        codeTagProps={{
          style: {
            fontFamily: 'var(--font-mono)',
          },
        }}
        showLineNumbers
        lineNumberStyle={{
          minWidth: '3em',
          paddingRight: '1em',
          color: lineNumberColor,
          textAlign: 'right',
          fontFamily: 'var(--font-mono)',
        }}
      >
        {file.content}
      </SyntaxHighlighter>
    </div>
  );
}
