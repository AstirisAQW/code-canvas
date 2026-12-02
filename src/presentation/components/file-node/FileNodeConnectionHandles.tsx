import { Handle, Position } from '@xyflow/react';
import type { NodeConnections } from '../../../domain/types';

interface FileNodeConnectionHandlesProps {
  connections: NodeConnections;
  collapsed: boolean;
  nodeBackground: string;
  importHandleColor: string;
  exportHandleColor: string;
  headerHeight: number;
  paddingTop: number;
  lineHeight: number;
}

export function FileNodeConnectionHandles({
  connections,
  collapsed,
  nodeBackground,
  importHandleColor,
  exportHandleColor,
  headerHeight,
  paddingTop,
  lineHeight,
}: FileNodeConnectionHandlesProps) {
  const collapsedTop = -headerHeight / 2;

  return (
    <>
      {connections.imports.map((lineIndex) => (
        <Handle
          key={`src-${lineIndex}`}
          id={`src-${lineIndex}`}
          type="source"
          position={Position.Right}
          style={{
            top: collapsed ? collapsedTop : paddingTop + lineIndex * lineHeight + lineHeight / 2,
            borderColor: nodeBackground,
            backgroundColor: importHandleColor,
            opacity: collapsed ? 0 : 1,
          }}
          className="h-2! w-2! border-2!"
        />
      ))}

      {connections.exports.map((lineIndex) => (
        <Handle
          key={`tgt-${lineIndex}`}
          id={`tgt-${lineIndex}`}
          type="target"
          position={Position.Left}
          style={{
            top: collapsed ? collapsedTop : paddingTop + lineIndex * lineHeight + lineHeight / 2,
            borderColor: nodeBackground,
            backgroundColor: exportHandleColor,
            opacity: collapsed ? 0 : 1,
          }}
          className="h-2! w-2! border-2!"
        />
      ))}
    </>
  );
}
