import React, { useEffect } from "react";
import { TopBar } from "@features/project/components/TopBar/TopBar";
import { ProjectExplorer } from "@features/project/components/ProjectExplorer/ProjectExplorer";
import { StudioCanvas } from "@features/canvas/components/StudioCanvas/StudioCanvas";
import { PropertiesPanel } from "@features/ai/components/PropertiesPanel/PropertiesPanel";
import { NodeGraphWorkspace } from "@features/graph/components/NodeGraphWorkspace/NodeGraphWorkspace";
import { PluginManagerModal } from "@features/plugins/components/PluginManagerModal/PluginManagerModal";
import { ArchitectureModal } from "@features/architecture/components/ArchitectureModal/ArchitectureModal";
import { AboutModal } from "@features/project/components/AboutModal/AboutModal";
import { ExportModal } from "@features/project/components/ExportModal/ExportModal";
import { DockablePanel } from "@shared/components/DockablePanel/DockablePanel";
import { useProjectStore } from "@stores/useProjectStore";
import { useWorkspaceStore } from "@stores/useWorkspaceStore";
import styles from "./App.module.css";

export default function App() {
  const project = useProjectStore((s) => s.project);
  const bootProject = useProjectStore((s) => s.bootProject);
  const lastMigrationReport = useProjectStore((s) => s.lastMigrationReport);
  const clearMigrationReport = useProjectStore((s) => s.clearMigrationReport);

  const selectedImageNodeId = useWorkspaceStore((s) => s.selectedImageNodeId);
  const selectedGraphNodeId = useWorkspaceStore((s) => s.selectedGraphNodeId);
  const setSelectedGraphNodeId = useWorkspaceStore((s) => s.setSelectedGraphNodeId);
  const showPluginsModal = useWorkspaceStore((s) => s.showPluginsModal);
  const showArchitectureModal = useWorkspaceStore((s) => s.showArchitectureModal);
  const showAboutModal = useWorkspaceStore((s) => s.showAboutModal);
  const showExportModal = useWorkspaceStore((s) => s.showExportModal);
  const toastMsg = useWorkspaceStore((s) => s.toastMsg);

  useEffect(() => {
    void bootProject();
  }, [bootProject]);

  useEffect(() => {
    if (!project) return;
    const imgNode = project.imageNodes[selectedImageNodeId];
    if (!imgNode) return;
    const exists = imgNode.graph.nodes.some((n) => n.id === selectedGraphNodeId);
    if (!exists) {
      const preferred =
        imgNode.graph.nodes.find((n) => n.pluginId === "comp.blend") ||
        imgNode.graph.nodes.find((n) => n.pluginId === "io.image_output") ||
        imgNode.graph.nodes[0];
      setSelectedGraphNodeId(preferred?.id || null);
    }
  }, [selectedImageNodeId, project, selectedGraphNodeId, setSelectedGraphNodeId]);

  if (!project) {
    return <div className={styles.loading}>Initializing VectorForge Image Studio…</div>;
  }

  return (
    <div className={styles.shell}>
      <TopBar />
      {lastMigrationReport && (
        <div className={styles.migrationBanner} role="status">
          <span>
            Migrated legacy project from v{lastMigrationReport.migratedFrom}: preserved{" "}
            {lastMigrationReport.preservedRegions} region(s) and{" "}
            {lastMigrationReport.preservedRasterNodes} raster node(s); removed{" "}
            {lastMigrationReport.removedVectorNodes} obsolete vector node(s).
          </span>
          <button
            type="button"
            className={styles.migrationDismiss}
            onClick={clearMigrationReport}
          >
            Dismiss
          </button>
        </div>
      )}
      <main className={styles.mainGrid}>
        <DockablePanel
          id="explorer"
          title="Image Hierarchy"
          dockEdge="left"
          defaultDockSize={272}
        >
          <ProjectExplorer />
        </DockablePanel>
        <StudioCanvas />
        <DockablePanel
          id="properties"
          title="Inspector & AI"
          dockEdge="right"
          defaultDockSize={332}
        >
          <PropertiesPanel />
        </DockablePanel>
      </main>
      <DockablePanel
        id="graph"
        title="Node Workspace"
        dockEdge="bottom"
        defaultDockSize={288}
      >
        <NodeGraphWorkspace />
      </DockablePanel>

      {showPluginsModal && <PluginManagerModal />}
      {showArchitectureModal && <ArchitectureModal />}
      {showAboutModal && <AboutModal />}
      {showExportModal && <ExportModal />}
      {toastMsg && <div className={styles.toast}>{toastMsg}</div>}
    </div>
  );
}
