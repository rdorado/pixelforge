import React, { useState } from "react";
import { Download, Loader2, X } from "lucide-react";
import type { RasterExportFormat, RasterExportTarget } from "@shared/types/vectorforge";
import { useProjectStore } from "@stores/useProjectStore";
import { useWorkspaceStore } from "@stores/useWorkspaceStore";
import { renderRasterExportDataUrl } from "@features/raster/engine/rasterExport";
import { platformBridge } from "@shared/lib/platformBridge";
import { Button } from "@shared/components/Button/Button";
import styles from "@features/plugins/components/PluginManagerModal/PluginManagerModal.module.css";

export const ExportModal: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const snapshots = useProjectStore((s) => s.snapshots);
  const updateExportSettings = useProjectStore((s) => s.updateExportSettings);

  const selectedImageNodeId = useWorkspaceStore((s) => s.selectedImageNodeId);
  const setShowExportModal = useWorkspaceStore((s) => s.setShowExportModal);
  const notify = useWorkspaceStore((s) => s.notify);

  const [exporting, setExporting] = useState(false);
  if (!project) return null;

  const settings = project.exportSettings;
  const activeNode = project.imageNodes[selectedImageNodeId] || project.imageNodes[project.rootImageNodeId];
  const baseW =
    settings.target === "region"
      ? Math.max(8, Math.round(project.rootWidth * activeNode.bounds.width))
      : project.rootWidth;
  const baseH =
    settings.target === "region"
      ? Math.max(8, Math.round(project.rootHeight * activeNode.bounds.height))
      : project.rootHeight;
  const outW = Math.max(8, Math.round(baseW * settings.scale));
  const outH = Math.max(8, Math.round(baseH * settings.scale));

  const handleExport = async () => {
    setExporting(true);
    try {
      const rendered = await renderRasterExportDataUrl({
        project,
        selectedImageNodeId,
        snapshots,
        format: settings.format,
        target: settings.target,
        scale: settings.scale,
        quality: settings.quality,
        preserveTransparency: settings.preserveTransparency,
      });
      const msg = await platformBridge.saveRaster(rendered.fileName, rendered.dataUrl, settings.format);
      notify(`${msg} (${rendered.width}×${rendered.height}px)`);
      setShowExportModal(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) setShowExportModal(false);
      }}
    >
      <div className={styles.modal} style={{ maxWidth: 480 }}>
        <div className={styles.header}>
          <div>
            <h2 className={styles.title}>Export Raster Image</h2>
            <p className={styles.subtitle}>
              Exports processed output from the active non-destructive node graph
            </p>
          </div>
          <button type="button" onClick={() => setShowExportModal(false)} className={styles.closeBtn}>
            <X size={16} />
          </button>
        </div>

        <div className={styles.body}>
          <div className={styles.form}>
            <div>
              <label className={styles.fieldLabel}>Export Target</label>
              <select
                value={settings.target}
                onChange={(e) => updateExportSettings({ target: e.target.value as RasterExportTarget })}
                className={styles.input}
              >
                <option value="processed">Processed Image (Active Node)</option>
                <option value="region">Selected Region ({activeNode.name})</option>
                <option value="composite">Full Composite (All Visible Regions)</option>
                <option value="final-output">Final Graph Output</option>
              </select>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label className={styles.fieldLabel}>Format</label>
                <select
                  value={settings.format}
                  onChange={(e) => updateExportSettings({ format: e.target.value as RasterExportFormat })}
                  className={styles.input}
                >
                  <option value="png">PNG (Lossless + Alpha)</option>
                  <option value="jpeg">JPEG (Compact)</option>
                  <option value="webp">WebP (Modern)</option>
                </select>
              </div>
              <div>
                <label className={styles.fieldLabel}>Resolution Scale</label>
                <select
                  value={String(settings.scale)}
                  onChange={(e) => updateExportSettings({ scale: Number(e.target.value) })}
                  className={styles.input}
                >
                  <option value="0.5">0.5× ({Math.round(baseW * 0.5)}×{Math.round(baseH * 0.5)})</option>
                  <option value="1">1× ({baseW}×{baseH})</option>
                  <option value="2">2× ({baseW * 2}×{baseH * 2})</option>
                </select>
              </div>
            </div>

            {settings.format !== "png" && (
              <div>
                <label className={styles.fieldLabel}>
                  Quality ({Math.round(settings.quality * 100)}%)
                </label>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.02}
                  value={settings.quality}
                  onChange={(e) => updateExportSettings({ quality: Number(e.target.value) })}
                  style={{ width: "100%", accentColor: "var(--vf-accent-primary-hover)" }}
                />
              </div>
            )}

            {settings.format !== "jpeg" && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={settings.preserveTransparency}
                  onChange={(e) => updateExportSettings({ preserveTransparency: e.target.checked })}
                />
                <span>Preserve alpha transparency</span>
              </label>
            )}

            <div
              style={{
                padding: "10px 12px",
                borderRadius: 6,
                background: "var(--vf-bg-surface-alt)",
                border: "1px solid var(--vf-border-subtle)",
                fontFamily: "var(--vf-font-mono)",
                fontSize: 12,
                color: "var(--vf-text-secondary)",
              }}
            >
              Output Dimensions: <strong>{outW} × {outH} px</strong> · {settings.format.toUpperCase()}
            </div>

            <div className={styles.formFooter} style={{ gap: 8 }}>
              <Button variant="secondary" size="md" onClick={() => setShowExportModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="md" disabled={exporting} onClick={() => void handleExport()}>
                {exporting ? <Loader2 size={14} /> : <Download size={14} />}
                <span>Export {settings.format.toUpperCase()}</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
