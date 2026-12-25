import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useWorkspaceStore } from "@stores/useWorkspaceStore";
import { platformBridge } from "@shared/lib/platformBridge";
import { Button } from "@shared/components/Button/Button";
import styles from "./AboutModal.module.css";

interface AppRuntimeInfo {
  runtime: "Electron Desktop" | "Web Preview";
  version: string;
  platform: string;
  pluginsDir: string;
}

export const AboutModal: React.FC = () => {
  const setShowAboutModal = useWorkspaceStore((s) => s.setShowAboutModal);
  const [info, setInfo] = useState<AppRuntimeInfo>({
    runtime: "Web Preview",
    version: "2.0.0",
    platform: typeof navigator !== "undefined" ? navigator.platform : "unknown",
    pluginsDir: "~/.vectorforge/plugins",
  });

  useEffect(() => {
    let active = true;
    void platformBridge.getAppInfo().then((res) => {
      if (active) setInfo(res);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAboutModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setShowAboutModal]);

  return (
    <div
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) setShowAboutModal(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="vf-about-title"
    >
      <div className={styles.modal}>
        <div className={styles.header}>
          <div>
            <div className={styles.brandRow}>
              <h2 id="vf-about-title" className={styles.title}>
                VectorForge
              </h2>
              <span className={styles.badge}>v{info.version}</span>
            </div>
            <p className={styles.subtitle}>
              Non-Destructive Node-Based Image Processing Studio
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAboutModal(false)}
            className={styles.closeBtn}
            aria-label="Close About dialog"
          >
            <X size={16} />
          </button>
        </div>

        <div className={styles.body}>
          <p className={styles.description}>
            VectorForge is a non-destructive raster image processing studio combining a
            hierarchical Image Tree, ComfyUI-style typed DAG node graphs, cached pixel pipelines,
            sandboxed JavaScript and Python sidecar plugins, and raster export.
          </p>

          <div className={styles.infoGrid}>
            <span className={styles.infoLabel}>Runtime</span>
            <span className={styles.infoValue}>{info.runtime}</span>

            <span className={styles.infoLabel}>Platform</span>
            <span className={styles.infoValue}>{info.platform}</span>

            <span className={styles.infoLabel}>Plugins Folder</span>
            <span className={styles.infoValue}>{info.pluginsDir}</span>
          </div>

          <ul className={styles.featureList}>
            <li>Hierarchical image regions with independent opacity, blend modes, and DAGs</li>
            <li>Typed DAG processing engine with memoization caching, bypass, and node groups</li>
            <li>Real pixel filters across 9 categories plus Magic Wand &amp; region masks</li>
            <li>PNG, JPEG, and WebP raster export with automatic v1.0.0 project migration</li>
          </ul>
        </div>

        <div className={styles.footer}>
          <Button variant="primary" size="md" onClick={() => setShowAboutModal(false)}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
};
