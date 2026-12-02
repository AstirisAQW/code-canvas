import { memo, useEffect, useRef, useState } from 'react';
import { useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { useSyntaxTheme } from '../../../application/useSyntaxTheme';
import type { FileFlowNode } from '../../../infrastructure/reactflow/graphAdapter';
import { FILE_NODE_METRICS } from '../../../infrastructure/reactflow/nodeMetrics';
import { FileNodeBody } from './FileNodeBody';
import { FileNodeConnectionHandles } from './FileNodeConnectionHandles';
import { FileNodeHeader } from './FileNodeHeader';

export const FileNode = memo(function FileNode({ id, data, selected }: NodeProps<FileFlowNode>) {
  const {
    file,
    connections = { imports: [], exports: [] },
    importCount,
    importerCount,
    lineCount,
    collapsed,
    dimmed,
    highlightedLine,
    onToggleCollapse,
    onHideFile,
  } = data;
  const { syntaxTheme, codeBackground, lineNumberColor, themeName, graphColors } = useSyntaxTheme();
  const isLight = themeName === 'light';
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const copyTimerRef = useRef<number | null>(null);
  const updateNodeInternals = useUpdateNodeInternals();

  useEffect(() => {
    updateNodeInternals(id);
  }, [collapsed, id, updateNodeInternals]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }

    try {
      await navigator.clipboard.writeText(file.content);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }

    copyTimerRef.current = window.setTimeout(() => {
      setCopyState('idle');
      copyTimerRef.current = null;
    }, 2000);
  };

  const handleToggleCollapse = (event: React.MouseEvent) => {
    event.stopPropagation();
    onToggleCollapse(file.path);
  };

  const handleHide = (event: React.MouseEvent) => {
    event.stopPropagation();
    onHideFile(file.path);
  };

  return (
    <div
      className="group relative flex min-w-100 max-w-200 flex-col rounded-xl border shadow-sm transition-opacity duration-200"
      style={{
        backgroundColor: graphColors.nodeBackground,
        borderColor: selected ? graphColors.nodeSelectedBorder : graphColors.nodeBorder,
        opacity: dimmed ? 0.32 : 1,
        boxShadow: selected ? '0 8px 20px -4px rgba(59, 130, 246, 0.25)' : undefined,
      }}
    >
      <FileNodeHeader
        file={file}
        importCount={importCount}
        importerCount={importerCount}
        lineCount={lineCount}
        selected={Boolean(selected)}
        isLight={isLight}
        graphColors={graphColors}
        copyState={copyState}
        collapsed={collapsed}
        onCopy={handleCopy}
        onHide={handleHide}
        onToggleCollapse={handleToggleCollapse}
      />

      <div
        className={`relative nodrag cursor-text select-text **:select-text ${
          collapsed ? 'h-0' : 'h-auto'
        }`}
      >
        <FileNodeConnectionHandles
          connections={connections}
          collapsed={collapsed}
          nodeBackground={graphColors.nodeBackground}
          importHandleColor={graphColors.handleImport}
          exportHandleColor={graphColors.handleExport}
          headerHeight={FILE_NODE_METRICS.headerHeight}
          paddingTop={FILE_NODE_METRICS.paddingTop}
          lineHeight={FILE_NODE_METRICS.lineHeight}
        />

        {!collapsed && (
          <div className="relative overflow-hidden rounded-b-xl">
            {highlightedLine !== null && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 left-0 z-10 bg-blue-500/20 ring-1 ring-inset ring-blue-500/40 transition-opacity duration-300"
                style={{
                  top:
                    FILE_NODE_METRICS.paddingTop + highlightedLine * FILE_NODE_METRICS.lineHeight,
                  height: FILE_NODE_METRICS.lineHeight,
                }}
              />
            )}

            <FileNodeBody
              file={file}
              syntaxTheme={syntaxTheme}
              codeBackground={codeBackground}
              lineNumberColor={lineNumberColor}
              paddingTop={FILE_NODE_METRICS.paddingTop}
              lineHeight={FILE_NODE_METRICS.lineHeight}
            />
          </div>
        )}
      </div>
    </div>
  );
});
