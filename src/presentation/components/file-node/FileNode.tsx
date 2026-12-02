import { useEffect, useState } from 'react';
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { useSyntaxTheme } from '../../../application/useSyntaxTheme';
import type { FileFlowNode } from '../../../infrastructure/reactflow/graphAdapter';
import { FILE_NODE_METRICS } from '../../../infrastructure/reactflow/nodeMetrics';
import { FileNodeBody } from './FileNodeBody';
import { FileNodeConnectionHandles } from './FileNodeConnectionHandles';
import { FileNodeHeader } from './FileNodeHeader';

export function FileNode({ id, data, selected }: NodeProps<FileFlowNode>) {
  const {
    file,
    connections = { imports: [], exports: [] },
    collapsed,
    highlightedLine,
    onToggleCollapse,
  } = data;
  const { syntaxTheme, codeBackground, lineNumberColor, themeName, graphColors } = useSyntaxTheme();
  const isLight = themeName === 'light';
  const [copied, setCopied] = useState(false);
  const updateNodeInternals = useUpdateNodeInternals();

  useEffect(() => {
    updateNodeInternals(id);
  }, [collapsed, id, updateNodeInternals]);

  const handleCopy = (event: React.MouseEvent) => {
    event.stopPropagation();
    navigator.clipboard.writeText(file.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleToggleCollapse = (event: React.MouseEvent) => {
    event.stopPropagation();
    onToggleCollapse(file.path);
  };

  return (
    <div
      className="group relative flex min-w-100 max-w-200 flex-col overflow-hidden rounded-xl border shadow-2xl transition-colors duration-200"
      style={{
        backgroundColor: graphColors.nodeBackground,
        borderColor: selected ? graphColors.nodeSelectedBorder : graphColors.nodeBorder,
        boxShadow: selected ? '0 0 15px rgba(59, 130, 246, 0.3)' : undefined,
      }}
    >
      <Handle type="target" position={Position.Top} className="h-3! w-3! opacity-0" />

      <FileNodeHeader
        file={file}
        isLight={isLight}
        graphColors={graphColors}
        copied={copied}
        collapsed={collapsed}
        onCopy={handleCopy}
        onToggleCollapse={handleToggleCollapse}
      />

      <div
        className={`relative nodrag cursor-text select-text transition-all duration-300 **:select-text ${
          collapsed ? 'h-0 overflow-hidden' : 'h-auto'
        }`}
      >
        <FileNodeConnectionHandles
          connections={connections}
          collapsed={collapsed}
          nodeBackground={graphColors.nodeBackground}
          paddingTop={FILE_NODE_METRICS.paddingTop}
          lineHeight={FILE_NODE_METRICS.lineHeight}
        />

        {!collapsed && highlightedLine !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 left-0 z-10 border-l-2 border-blue-500 bg-blue-500/20 transition-opacity duration-300"
            style={{
              top: FILE_NODE_METRICS.paddingTop + highlightedLine * FILE_NODE_METRICS.lineHeight,
              height: FILE_NODE_METRICS.lineHeight,
            }}
          />
        )}

        {!collapsed && (
          <FileNodeBody
            file={file}
            syntaxTheme={syntaxTheme}
            codeBackground={codeBackground}
            lineNumberColor={lineNumberColor}
            themeName={themeName}
            paddingTop={FILE_NODE_METRICS.paddingTop}
            lineHeight={FILE_NODE_METRICS.lineHeight}
          />
        )}
      </div>

      <Handle type="source" position={Position.Bottom} className="h-3! w-3! opacity-0" />
    </div>
  );
}
