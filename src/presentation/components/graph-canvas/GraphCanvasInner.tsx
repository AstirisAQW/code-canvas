import { useCallback } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  type Connection,
  type Edge,
  type OnEdgesChange,
  type OnNodesChange,
  type OnSelectionChangeParams,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useAutoLayoutOnMeasure } from '../../../application/useAutoLayoutOnMeasure';
import { useFocusNode } from '../../../application/useFocusNode';
import { useSyntaxTheme } from '../../../application/useSyntaxTheme';
import type { FocusRequest } from '../../../domain/types';
import type { FileFlowNode } from '../../../infrastructure/reactflow/graphAdapter';
import { EmptyState } from '../EmptyState';
import { FileNode } from '../file-node/FileNode';
import { CanvasToolbar } from './CanvasToolbar';

const nodeTypes = { fileNode: FileNode };

export interface GraphCanvasInnerProps {
  nodes: FileFlowNode[];
  edges: Edge[];
  onNodesChange: OnNodesChange<FileFlowNode>;
  onEdgesChange: OnEdgesChange;
  onConnect: (connection: Edge | Connection) => void;
  onToggleSidebar: () => void;
  showEmptyState: boolean;
  onLoadSample: () => void;
  focusRequest: FocusRequest | null;
  onFocusComplete: () => void;
  onSelectionChange: (filePaths: string[]) => void;
  onRelayout: () => void;
  canSearch: boolean;
  onOpenSearch: () => void;
}

export function GraphCanvasInner({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onToggleSidebar,
  showEmptyState,
  onLoadSample,
  focusRequest,
  onFocusComplete,
  onSelectionChange,
  onRelayout,
  canSearch,
  onOpenSearch,
}: GraphCanvasInnerProps) {
  const { themeName, graphColors } = useSyntaxTheme();

  useFocusNode(focusRequest, onFocusComplete);
  useAutoLayoutOnMeasure(nodes.length, onRelayout);

  const handleSelectionChange = useCallback(
    ({ nodes: selectedNodes }: OnSelectionChangeParams) => {
      onSelectionChange(selectedNodes.map((node) => node.id));
    },
    [onSelectionChange],
  );

  return (
    <div className="relative flex-1" style={{ backgroundColor: graphColors.canvasBackground }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onSelectionChange={handleSelectionChange}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.05}
        maxZoom={2}
        defaultViewport={{ x: 0, y: 0, zoom: 0.5 }}
        colorMode={themeName}
        panOnScroll
        zoomActivationKeyCode="Control"
        style={{ backgroundColor: graphColors.canvasBackground }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={2}
          color={graphColors.dotColor}
        />

        <Controls
          showInteractive={false}
          className="border"
          style={{
            backgroundColor: graphColors.controlsBackground,
            borderColor: graphColors.controlsBorder,
            fill: graphColors.controlsIcon,
          }}
        />

        <MiniMap
          nodeColor={graphColors.minimapNode}
          maskColor={graphColors.minimapMask}
          className="overflow-hidden rounded-lg border shadow-xl"
          style={{
            backgroundColor: graphColors.controlsBackground,
            borderColor: graphColors.controlsBorder,
          }}
        />

        <CanvasToolbar
          graphColors={graphColors}
          canSearch={canSearch}
          onToggleSidebar={onToggleSidebar}
          onRelayout={onRelayout}
          onOpenSearch={onOpenSearch}
        />
      </ReactFlow>

      {showEmptyState && <EmptyState onLoadSample={onLoadSample} />}
    </div>
  );
}
