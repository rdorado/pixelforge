import React, { useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GripHorizontal,
  Maximize2,
  Minus,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PictureInPicture2,
} from "lucide-react";
import { useWorkspaceStore, type DockablePanelId } from "@stores/useWorkspaceStore";
import styles from "./DockablePanel.module.css";

interface DockablePanelProps {
  id: DockablePanelId;
  title: string;
  dockEdge: "left" | "right" | "bottom";
  defaultDockSize: number;
  children: React.ReactNode;
}

type FloatResizeDir = "n" | "s" | "e" | "w" | "nw" | "ne" | "se" | "sw";

export const DockablePanel: React.FC<DockablePanelProps> = ({
  id,
  title,
  dockEdge,
  defaultDockSize,
  children,
}) => {
  const panel = useWorkspaceStore((s) => s.panels[id]);
  const panelZOrder = useWorkspaceStore((s) => s.panelZOrder);
  const togglePanelDock = useWorkspaceStore((s) => s.togglePanelDock);
  const togglePanelCollapse = useWorkspaceStore((s) => s.togglePanelCollapse);
  const setPanelDockSize = useWorkspaceStore((s) => s.setPanelDockSize);
  const setPanelFloatingRect = useWorkspaceStore((s) => s.setPanelFloatingRect);
  const bringPanelToFront = useWorkspaceStore((s) => s.bringPanelToFront);

  const [isResizingDock, setIsResizingDock] = useState(false);

  const startDockResize = (e: React.MouseEvent) => {
    if (e.button !== 0 || panel.collapsed) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startSize = panel.dockSize;
    setIsResizingDock(true);
    document.body.style.userSelect = "none";

    const onMove = (ev: MouseEvent) => {
      if (dockEdge === "left") {
        setPanelDockSize(id, startSize + (ev.clientX - startX));
      } else if (dockEdge === "right") {
        setPanelDockSize(id, startSize - (ev.clientX - startX));
      } else {
        setPanelDockSize(id, startSize - (ev.clientY - startY));
      }
    };

    const onUp = () => {
      setIsResizingDock(false);
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startFloatDrag = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    bringPanelToFront(id);
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = panel.floating;
    document.body.style.userSelect = "none";

    const onMove = (ev: MouseEvent) => {
      setPanelFloatingRect(id, {
        x: orig.x + (ev.clientX - startX),
        y: orig.y + (ev.clientY - startY),
      });
    };

    const onUp = () => {
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startFloatResize = (dir: FloatResizeDir) => (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    bringPanelToFront(id);
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = panel.floating;
    document.body.style.userSelect = "none";

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let { x, y, width, height } = orig;

      if (dir.includes("e")) width = orig.width + dx;
      if (dir.includes("s")) height = orig.height + dy;
      if (dir.includes("w")) {
        const nextW = orig.width - dx;
        const clampedW = Math.max(id === "graph" ? 360 : 240, nextW);
        x = orig.x + (orig.width - clampedW);
        width = clampedW;
      }
      if (dir.includes("n")) {
        const nextH = orig.height - dy;
        const clampedH = Math.max(id === "graph" ? 180 : 200, nextH);
        y = orig.y + (orig.height - clampedH);
        height = clampedH;
      }

      setPanelFloatingRect(id, { x, y, width, height });
    };

    const onUp = () => {
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const DockEdgeIcon =
    dockEdge === "left" ? PanelLeft : dockEdge === "right" ? PanelRight : PanelBottom;

  if (panel.docked) {
    const isHorizontalEdge = dockEdge === "left" || dockEdge === "right";
    const dockStyle: React.CSSProperties = isHorizontalEdge
      ? { width: panel.collapsed ? 34 : panel.dockSize }
      : { height: panel.collapsed ? 29 : panel.dockSize };

    const dockEdgeClass =
      dockEdge === "left"
        ? styles.dockedLeft
        : dockEdge === "right"
        ? styles.dockedRight
        : styles.dockedBottom;

    const splitterClass =
      dockEdge === "left"
        ? styles.splitterRight
        : dockEdge === "right"
        ? styles.splitterLeft
        : styles.splitterTop;

    const CollapseIcon =
      dockEdge === "left"
        ? panel.collapsed
          ? ChevronRight
          : ChevronLeft
        : dockEdge === "right"
        ? panel.collapsed
          ? ChevronLeft
          : ChevronRight
        : panel.collapsed
        ? ChevronUp
        : ChevronDown;

    return (
      <div className={`${styles.dockedShell} ${dockEdgeClass}`} style={dockStyle}>
        {panel.collapsed && isHorizontalEdge ? (
          <div className={styles.collapsedRail}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => togglePanelCollapse(id)}
              title={`Expand ${title}`}
              aria-label={`Expand ${title}`}
            >
              <CollapseIcon size={14} />
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => togglePanelDock(id)}
              title={`Undock ${title}`}
              aria-label={`Undock ${title}`}
            >
              <PictureInPicture2 size={13} />
            </button>
            <span className={styles.collapsedLabelVertical}>{title}</span>
          </div>
        ) : (
          <>
            <div className={styles.titleBar}>
              <div className={styles.titleLeft}>
                <span className={styles.titleText}>{title}</span>
              </div>
              <div className={styles.titleActions}>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => togglePanelDock(id)}
                  title={`Undock ${title}`}
                  aria-label={`Undock ${title}`}
                >
                  <PictureInPicture2 size={13} />
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => togglePanelCollapse(id)}
                  title={panel.collapsed ? `Expand ${title}` : `Collapse ${title}`}
                  aria-label={panel.collapsed ? `Expand ${title}` : `Collapse ${title}`}
                >
                  <CollapseIcon size={14} />
                </button>
              </div>
            </div>

            {!panel.collapsed && <div className={styles.content}>{children}</div>}
          </>
        )}

        {!panel.collapsed && (
          <div
            role="separator"
            aria-orientation={isHorizontalEdge ? "vertical" : "horizontal"}
            title="Drag to resize · Double-click to reset"
            onMouseDown={startDockResize}
            onDoubleClick={() => setPanelDockSize(id, defaultDockSize)}
            className={`${styles.splitter} ${splitterClass} ${isResizingDock ? styles.splitterActive : ""}`}
          />
        )}
      </div>
    );
  }

  // Floating (Undocked) mode (above canvas HUD z=10, below dropdown popovers z=30 and modals z=50)
  const zIndex = 22 + Math.max(0, panelZOrder.indexOf(id));
  const floatStyle: React.CSSProperties = {
    left: panel.floating.x,
    top: panel.floating.y,
    width: panel.floating.width,
    height: panel.collapsed ? 30 : panel.floating.height,
    zIndex,
  };

  const floatHandles: Array<{ dir: FloatResizeDir; cls: string }> = [
    { dir: "n", cls: styles.floatN },
    { dir: "s", cls: styles.floatS },
    { dir: "e", cls: styles.floatE },
    { dir: "w", cls: styles.floatW },
    { dir: "nw", cls: styles.floatNw },
    { dir: "ne", cls: styles.floatNe },
    { dir: "se", cls: styles.floatSe },
    { dir: "sw", cls: styles.floatSw },
  ];

  return (
    <div
      className={styles.floatingShell}
      style={floatStyle}
      onMouseDown={() => bringPanelToFront(id)}
    >
      <div
        className={`${styles.titleBar} ${styles.titleBarDraggable}`}
        onMouseDown={startFloatDrag}
        onDoubleClick={() => togglePanelCollapse(id)}
        title="Drag to move · Double-click to minimize"
      >
        <div className={styles.titleLeft}>
          <GripHorizontal size={13} className={styles.gripIcon} />
          <span className={styles.titleText}>{title}</span>
        </div>
        <div
          className={styles.titleActions}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => togglePanelCollapse(id)}
            title={panel.collapsed ? `Expand ${title}` : `Minimize ${title}`}
            aria-label={panel.collapsed ? `Expand ${title}` : `Minimize ${title}`}
          >
            {panel.collapsed ? <Maximize2 size={12} /> : <Minus size={13} />}
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => togglePanelDock(id)}
            title={`Dock ${title}`}
            aria-label={`Dock ${title}`}
          >
            <DockEdgeIcon size={13} />
          </button>
        </div>
      </div>

      {!panel.collapsed && (
        <>
          <div className={styles.content}>{children}</div>
          {floatHandles.map((h) => (
            <div
              key={h.dir}
              role="presentation"
              onMouseDown={startFloatResize(h.dir)}
              className={`${styles.floatHandle} ${h.cls}`}
            />
          ))}
        </>
      )}
    </div>
  );
};
