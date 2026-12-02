import { useState } from 'react';
import { useSearchPalette } from './application/useSearchPalette';
import { useWorkspace } from './application/useWorkspace';
import type { UiMode } from './domain/types';
import { Sidebar } from './presentation/components/Sidebar';
import { SyntaxThemeProvider } from './presentation/components/SyntaxThemeProvider';
import { GraphCanvas } from './presentation/components/graph-canvas/GraphCanvas';
import { SearchPalette } from './presentation/components/search-palette/SearchPalette';

export default function App() {
  const [uiMode, setUiMode] = useState<UiMode>('dark');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const workspace = useWorkspace();
  const searchPalette = useSearchPalette({
    files: workspace.files,
    workspaceKey: workspace.directoryName,
    hiddenPaths: workspace.hiddenPaths,
    onJumpToLocation: workspace.jumpToLocation,
  });

  return (
    <SyntaxThemeProvider>
      <div className="flex h-screen w-full overflow-hidden font-sans">
        <Sidebar
          uiMode={uiMode}
          onUiModeChange={setUiMode}
          directoryName={workspace.directoryName}
          files={workspace.files}
          loading={workspace.loading}
          loadingProgress={workspace.loadingProgress}
          isOpen={isSidebarOpen}
          onOpenFolder={workspace.openFolder}
          onOpenSearch={searchPalette.open}
          onFileSelect={(filePath) => workspace.jumpToLocation(filePath)}
          hiddenPaths={workspace.hiddenPaths}
          onToggleFileHidden={workspace.toggleFileHidden}
          selectedFilePath={workspace.selectedFilePath}
        />
        <GraphCanvas
          key={workspace.directoryName ?? 'empty'}
          nodes={workspace.nodes}
          edges={workspace.edges}
          onNodesChange={workspace.onNodesChange}
          onEdgesChange={workspace.onEdgesChange}
          onConnect={workspace.onConnect}
          onToggleSidebar={() => setIsSidebarOpen((value) => !value)}
          showEmptyState={!workspace.directoryName && !workspace.loading}
          onLoadSample={workspace.loadSampleData}
          focusRequest={workspace.focusRequest}
          onFocusComplete={workspace.clearFocusRequest}
          onSelectionChange={workspace.handleGraphSelectionChange}
          onRelayout={workspace.relayoutNodes}
          canSearch={searchPalette.canSearch}
          onOpenSearch={searchPalette.open}
        />
        <SearchPalette controller={searchPalette} uiMode={uiMode} />
      </div>
    </SyntaxThemeProvider>
  );
}
