import React, { useEffect, useRef, useState } from "react";
import {
  Hand,
  Maximize2,
  MousePointer2,
  RotateCcw,
  Scissors,
  Wand2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ImageNode, NormalizedRect } from "@shared/types/vectorforge";
import { useProjectStore } from "@stores/useProjectStore";
import { useWorkspaceStore } from "@stores/useWorkspaceStore";
import styles from "./StudioCanvas.module.css";

export const StudioCanvas: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const snapshots = useProjectStore((s) => s.snapshots);
  const createChildRegion = useProjectStore((s) => s.createChildRegion);
  const updateImageNodeBounds = useProjectStore((s) => s.updateImageNodeBounds);
  const triggerMagicWand = useProjectStore((s) => s.triggerMagicWand);

  const selectedImageNodeId = useWorkspaceStore((s) => s.selectedImageNodeId);
  const setSelectedImageNodeId = useWorkspaceStore((s) => s.setSelectedImageNodeId);
  const selectedGraphNodeId = useWorkspaceStore((s) => s.selectedGraphNodeId);
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const splitPosition = useWorkspaceStore((s) => s.splitPosition);
  const setSplitPosition = useWorkspaceStore((s) => s.setSplitPosition);
  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const setActiveTool = useWorkspaceStore((s) => s.setActiveTool);
  const scope = useWorkspaceStore((s) => s.scope);
  const setPixelProbe = useWorkspaceStore((s) => s.setPixelProbe);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [draggingSplit, setDraggingSplit] = useState(false);

  const [cropDrag, setCropDrag] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);

  type RegionHandleKind = "move" | "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
  const [regionDraft, setRegionDraft] = useState<{
    nodeId: string;
    kind: RegionHandleKind;
    startClientX: number;
    startClientY: number;
    origBounds: NormalizedRect;
    draftBounds: NormalizedRect;
    moved: boolean;
  } | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const probeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ w: 720, h: 480 });
  const zoomPanRef = useRef({ zoom, pan });
  zoomPanRef.current = { zoom, pan };
  const bgClickCandidateRef = useRef<{ x: number; y: number } | null>(null);

  const zoomIn = () => setZoom((z) => Math.min(8, Math.round(z * 1.15 * 100) / 100));
  const zoomOut = () => setZoom((z) => Math.max(0.2, Math.round((z / 1.15) * 100) / 100));
  const resetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      setViewportSize({
        w: Math.max(260, el.clientWidth),
        h: Math.max(200, el.clientHeight),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.deltaY === 0) return;
      const { zoom: curZoom, pan: curPan } = zoomPanRef.current;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextZoom = Math.min(8, Math.max(0.2, Math.round(curZoom * factor * 100) / 100));
      if (nextZoom === curZoom) return;
      const rect = el.getBoundingClientRect();
      const px = e.clientX - (rect.left + rect.width / 2);
      const py = e.clientY - (rect.top + rect.height / 2);
      const ratio = nextZoom / curZoom;
      setZoom(nextZoom);
      setPan({ x: px - (px - curPan.x) * ratio, y: py - (py - curPan.y) * ratio });
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, []);

  if (!project) return null;

  const { imageNodes, rootImageNodeId, rootWidth, rootHeight } = project;
  const rootImageNode = imageNodes[rootImageNodeId];
  const selectedImageNode = imageNodes[selectedImageNodeId] || rootImageNode;
  const selectedSnapshot = snapshots[selectedImageNode.id];
  const selectedGraphNode =
    selectedImageNode.graph.nodes.find((n) => n.id === selectedGraphNodeId) || null;

  const isCompositeOrSubtree = scope !== "single";
  const displayWidth = isCompositeOrSubtree
    ? rootWidth
    : Math.max(240, Math.round(rootWidth * selectedImageNode.bounds.width));
  const displayHeight = isCompositeOrSubtree
    ? rootHeight
    : Math.max(180, Math.round(rootHeight * selectedImageNode.bounds.height));

  const availW = Math.max(240, viewportSize.w - 64);
  const availH = Math.max(180, viewportSize.h - 76);
  const fitScale = Math.min(availW / displayWidth, availH / displayHeight, 2.0);
  const stageW = Math.round(displayWidth * fitScale);
  const stageH = Math.round(displayHeight * fitScale);

  const resolveProcessedUrl = (imgNode: ImageNode): string => {
    const snap = snapshots[imgNode.id];
    return snap?.finalRaster?.dataUrl || imgNode.sourceImageUrl;
  };

  const resolveSelectedNodeUrl = (imgNode: ImageNode): string => {
    const snap = snapshots[imgNode.id];
    if (imgNode.id === selectedImageNode.id && selectedGraphNode) {
      const nodePreview = snap?.nodeResults[selectedGraphNode.id]?.outputs?.imagePreviewUrl;
      if (typeof nodePreview === "string" && nodePreview.length > 0) return nodePreview;
    }
    return resolveProcessedUrl(imgNode);
  };

  const getActiveUrlForNode = (imgNode: ImageNode): string => {
    if (viewMode === "original") return imgNode.sourceImageUrl;
    if (viewMode === "selected-node") return resolveSelectedNodeUrl(imgNode);
    return resolveProcessedUrl(imgNode);
  };

  const getStageCoords = (clientX: number, clientY: number) => {
    const el = document.getElementById("vf-canvas-stage");
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return { x: (clientX - rect.left) / zoom, y: (clientY - rect.top) / zoom };
  };

  const updateProbeFromCursor = (ptX: number, ptY: number) => {
    const nx = Math.max(0, Math.min(1, ptX / stageW));
    const ny = Math.max(0, Math.min(1, ptY / stageH));
    const imgEl = document.getElementById("vf-primary-stage-img") as HTMLImageElement | null;
    if (!imgEl || !imgEl.complete || !imgEl.naturalWidth) return;
    if (!probeCanvasRef.current) {
      probeCanvasRef.current = document.createElement("canvas");
    }
    const c = probeCanvasRef.current;
    if (c.width !== imgEl.naturalWidth || c.height !== imgEl.naturalHeight) {
      c.width = imgEl.naturalWidth;
      c.height = imgEl.naturalHeight;
      c.getContext("2d")?.drawImage(imgEl, 0, 0);
    }
    const px = Math.min(c.width - 1, Math.max(0, Math.floor(nx * c.width)));
    const py = Math.min(c.height - 1, Math.max(0, Math.floor(ny * c.height)));
    try {
      const data = c.getContext("2d")?.getImageData(px, py, 1, 1).data;
      if (data) {
        setPixelProbe({ x: px, y: py, r: data[0], g: data[1], b: data[2], a: data[3] });
      }
    } catch {
      // Ignore tainted canvas errors
    }
  };

  const handleViewportMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    bgClickCandidateRef.current = { x: e.clientX, y: e.clientY };
    if (activeTool === "select") {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    }
  };

  const handleStageMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || (activeTool === "select" && e.altKey)) {
      e.stopPropagation();
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    const pt = getStageCoords(e.clientX, e.clientY);

    if (activeTool === "crop-region") {
      e.stopPropagation();
      setCropDrag({ startX: pt.x, startY: pt.y, currX: pt.x, currY: pt.y });
      return;
    }

    if (activeTool === "magic-wand") {
      e.stopPropagation();
      triggerMagicWand(
        selectedImageNode.id,
        Math.max(0, Math.min(1, pt.x / stageW)),
        Math.max(0, Math.min(1, pt.y / stageH))
      );
      return;
    }

    if (e.button === 0) {
      e.stopPropagation();
      bgClickCandidateRef.current = { x: e.clientX, y: e.clientY };
      if (activeTool === "select") {
        setIsPanning(true);
        setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      }
    }
  };

  const handleStageMouseMove = (e: React.MouseEvent) => {
    if (draggingSplit) {
      const pt = getStageCoords(e.clientX, e.clientY);
      setSplitPosition(pt.x / stageW);
      return;
    }

    if (regionDraft) {
      const dxNorm = (e.clientX - regionDraft.startClientX) / (stageW * zoom);
      const dyNorm = (e.clientY - regionDraft.startClientY) / (stageH * zoom);
      const moved =
        regionDraft.moved ||
        Math.abs(e.clientX - regionDraft.startClientX) > 2 ||
        Math.abs(e.clientY - regionDraft.startClientY) > 2;
      const minW = Math.max(0.03, 18 / stageW);
      const minH = Math.max(0.03, 18 / stageH);
      const orig = regionDraft.origBounds;
      let next: NormalizedRect = { ...orig };

      if (regionDraft.kind === "move") {
        next.x = Math.max(0, Math.min(1 - orig.width, orig.x + dxNorm));
        next.y = Math.max(0, Math.min(1 - orig.height, orig.y + dyNorm));
      } else {
        let left = orig.x, top = orig.y, right = orig.x + orig.width, bottom = orig.y + orig.height;
        if (regionDraft.kind.includes("w")) left = Math.max(0, Math.min(right - minW, orig.x + dxNorm));
        if (regionDraft.kind.includes("e")) right = Math.min(1, Math.max(left + minW, right + dxNorm));
        if (regionDraft.kind.includes("n")) top = Math.max(0, Math.min(bottom - minH, orig.y + dyNorm));
        if (regionDraft.kind.includes("s")) bottom = Math.min(1, Math.max(top + minH, bottom + dyNorm));
        next = { x: left, y: top, width: right - left, height: bottom - top };
      }

      setRegionDraft({ ...regionDraft, draftBounds: next, moved });
      return;
    }

    if (isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
      return;
    }

    const pt = getStageCoords(e.clientX, e.clientY);
    if (cropDrag) {
      setCropDrag({ ...cropDrag, currX: pt.x, currY: pt.y });
      return;
    }

    if (pt.x >= 0 && pt.x <= stageW && pt.y >= 0 && pt.y <= stageH) {
      updateProbeFromCursor(pt.x, pt.y);
    }
  };

  const handleStageMouseUp = (e: React.MouseEvent, fromMouseLeave = false) => {
    setIsPanning(false);
    setDraggingSplit(false);

    const clickCandidate = bgClickCandidateRef.current;
    bgClickCandidateRef.current = null;

    if (regionDraft) {
      if (regionDraft.moved) void updateImageNodeBounds(regionDraft.nodeId, regionDraft.draftBounds);
      setRegionDraft(null);
      return;
    }

    if (cropDrag) {
      const x1 = Math.max(0, Math.min(cropDrag.startX, cropDrag.currX));
      const y1 = Math.max(0, Math.min(cropDrag.startY, cropDrag.currY));
      const x2 = Math.min(stageW, Math.max(cropDrag.startX, cropDrag.currX));
      const y2 = Math.min(stageH, Math.max(cropDrag.startY, cropDrag.currY));
      const w = x2 - x1, h = y2 - y1;
      if (w > 16 && h > 16) {
        const localRect: NormalizedRect = { x: x1 / stageW, y: y1 / stageH, width: w / stageW, height: h / stageH };
        const parentBounds = isCompositeOrSubtree ? { x: 0, y: 0, width: 1, height: 1 } : selectedImageNode.bounds;
        void createChildRegion(selectedImageNode.id, {
          x: Math.max(0, Math.min(0.95, parentBounds.x + localRect.x * parentBounds.width)),
          y: Math.max(0, Math.min(0.95, parentBounds.y + localRect.y * parentBounds.height)),
          width: Math.max(0.05, Math.min(1, localRect.width * parentBounds.width)),
          height: Math.max(0.05, Math.min(1, localRect.height * parentBounds.height)),
        });
      }
      setCropDrag(null);
      return;
    }

    if (!fromMouseLeave && clickCandidate) {
      const dist = Math.hypot(e.clientX - clickCandidate.x, e.clientY - clickCandidate.y);
      if (dist <= 4 && selectedImageNode.id !== rootImageNode.id) {
        setSelectedImageNodeId(rootImageNode.id);
      }
    }
  };

  const collectVisibleDescendants = (parentId: string, out: ImageNode[] = []): ImageNode[] => {
    const p = imageNodes[parentId];
    if (!p) return out;
    for (const cid of p.childrenIds) {
      const c = imageNodes[cid];
      if (!c || !c.visible) continue;
      out.push(c);
      collectVisibleDescendants(cid, out);
    }
    return out;
  };

  const cursorClass =
    activeTool === "crop-region" || activeTool === "magic-wand"
      ? styles.cursorCrosshair
      : isPanning
      ? styles.cursorGrabbing
      : activeTool === "select"
      ? styles.cursorGrab
      : "";

  return (
    <section className={styles.canvasSection}>
      <div className={styles.toolbar}>
        <div className={styles.toolGroup}>
          {(
            [
              { id: "select", label: "Pan / Select", icon: MousePointer2 },
              { id: "crop-region", label: "Add Region", icon: Scissors },
              { id: "magic-wand", label: "Magic Wand", icon: Wand2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTool(t.id)}
                className={`${styles.toolBtn} ${activeTool === t.id ? styles.toolBtnActive : ""}`}
              >
                <Icon size={13} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.modeGroup}>
          {(
            [
              { id: "original", label: "Original" },
              { id: "processed", label: "Processed" },
              { id: "split", label: "Split Compare" },
              { id: "composite", label: "Composite" },
              { id: "selected-node", label: "Selected Node" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`${styles.modeBtn} ${viewMode === m.id ? styles.modeBtnActive : ""}`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className={styles.zoomGroup}>
          <button type="button" onClick={zoomOut} className={styles.zoomBtn} title="Zoom out">
            <ZoomOut size={14} />
          </button>
          <span className={styles.zoomLabel}>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={zoomIn} className={styles.zoomBtn} title="Zoom in">
            <ZoomIn size={14} />
          </button>
          <button type="button" onClick={resetZoom} className={styles.zoomBtn} title="Reset zoom">
            <Maximize2 size={14} />
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        onMouseDown={handleViewportMouseDown}
        onMouseMove={handleStageMouseMove}
        onMouseUp={(e) => handleStageMouseUp(e, false)}
        onMouseLeave={(e) => handleStageMouseUp(e, true)}
        className={`${styles.viewport} studio-grid-bg ${cursorClass}`}
      >
        <div
          id="vf-canvas-stage"
          onMouseDown={handleStageMouseDown}
          className={`${styles.stage} checkerboard-bg`}
          style={{
            width: stageW,
            height: stageH,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {viewMode === "split" ? (
            <>
              <img
                id="vf-primary-stage-img"
                src={resolveProcessedUrl(selectedImageNode)}
                alt={`${selectedImageNode.name} processed`}
                draggable={false}
                className={styles.stageImg}
                style={{ opacity: selectedImageNode.opacity }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  overflow: "hidden",
                  width: `${splitPosition * 100}%`,
                  pointerEvents: "none",
                }}
              >
                <img
                  src={selectedImageNode.sourceImageUrl}
                  alt={`${selectedImageNode.name} original`}
                  draggable={false}
                  style={{
                    width: stageW,
                    height: stageH,
                    objectFit: "fill",
                    maxWidth: "none",
                  }}
                />
              </div>
              <div
                role="slider"
                aria-label="Before and after split divider"
                aria-valuenow={Math.round(splitPosition * 100)}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setDraggingSplit(true);
                }}
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `${splitPosition * 100}%`,
                  width: 3,
                  marginLeft: -1.5,
                  backgroundColor: "var(--vf-accent-primary-hover)",
                  cursor: "ew-resize",
                  zIndex: 8,
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%)",
                    background: "var(--vf-accent-primary)",
                    color: "#fff",
                    fontSize: 9,
                    fontWeight: 600,
                    padding: "2px 6px",
                    borderRadius: 4,
                    whiteSpace: "nowrap",
                  }}
                >
                  BEFORE | AFTER
                </span>
              </div>
            </>
          ) : viewMode === "composite" ? (
            <>
              {rootImageNode.visible && (
                <img
                  id="vf-primary-stage-img"
                  src={resolveProcessedUrl(rootImageNode)}
                  alt={rootImageNode.name}
                  draggable={false}
                  className={styles.stageImg}
                  style={{ opacity: rootImageNode.opacity }}
                />
              )}
              {collectVisibleDescendants(rootImageNode.id).map((n) => {
                const b = regionDraft?.nodeId === n.id ? regionDraft.draftBounds : n.bounds;
                return (
                  <img
                    key={n.id}
                    src={resolveProcessedUrl(n)}
                    alt={n.name}
                    draggable={false}
                    className={styles.compositeRaster}
                    style={{
                      left: b.x * stageW,
                      top: b.y * stageH,
                      width: b.width * stageW,
                      height: b.height * stageH,
                      opacity: n.opacity,
                      mixBlendMode: n.blendMode === "normal" ? undefined : n.blendMode,
                    }}
                  />
                );
              })}
            </>
          ) : isCompositeOrSubtree && selectedImageNode.id !== rootImageNode.id ? (
            <>
              <img
                src={rootImageNode.sourceImageUrl}
                alt={rootImageNode.name}
                draggable={false}
                className={styles.stageImg}
                style={{ opacity: 0.25 }}
              />
              {selectedImageNode.visible && (
                <img
                  id="vf-primary-stage-img"
                  src={getActiveUrlForNode(selectedImageNode)}
                  alt={selectedImageNode.name}
                  draggable={false}
                  className={styles.compositeRaster}
                  style={{
                    left: (regionDraft?.nodeId === selectedImageNode.id ? regionDraft.draftBounds.x : selectedImageNode.bounds.x) * stageW,
                    top: (regionDraft?.nodeId === selectedImageNode.id ? regionDraft.draftBounds.y : selectedImageNode.bounds.y) * stageH,
                    width: (regionDraft?.nodeId === selectedImageNode.id ? regionDraft.draftBounds.width : selectedImageNode.bounds.width) * stageW,
                    height: (regionDraft?.nodeId === selectedImageNode.id ? regionDraft.draftBounds.height : selectedImageNode.bounds.height) * stageH,
                    opacity: selectedImageNode.opacity,
                  }}
                />
              )}
            </>
          ) : (
            selectedImageNode.visible && (
              <img
                id="vf-primary-stage-img"
                src={getActiveUrlForNode(selectedImageNode)}
                alt={selectedImageNode.name}
                draggable={false}
                className={styles.stageImg}
                style={{ opacity: selectedImageNode.opacity }}
              />
            )
          )}

          {selectedSnapshot?.finalMask && activeTool === "magic-wand" && (
            <img
              src={selectedSnapshot.finalMask.previewDataUrl}
              alt="Selection mask"
              className={styles.maskOverlay}
            />
          )}

          {isCompositeOrSubtree &&
            viewMode !== "split" &&
            Object.values(imageNodes)
              .filter((n) => n.visible && n.id !== rootImageNode.id)
              .sort((a, b) => b.bounds.width * b.bounds.height - a.bounds.width * a.bounds.height)
              .map((n) => {
                const isSel = n.id === selectedImageNode.id;
                const isDrafting = regionDraft?.nodeId === n.id;
                const b = isDrafting && regionDraft ? regionDraft.draftBounds : n.bounds;
                const canResize = activeTool === "select" && isSel && !n.locked;

                const startRegionDrag = (kind: RegionHandleKind) => (e: React.MouseEvent) => {
                  if (activeTool !== "select" || e.button !== 0 || n.locked) return;
                  e.stopPropagation();
                  setSelectedImageNodeId(n.id);
                  setRegionDraft({
                    nodeId: n.id,
                    kind,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origBounds: b,
                    draftBounds: b,
                    moved: false,
                  });
                };

                const resizeHandles: Array<{ kind: RegionHandleKind; cls: string }> = [
                  { kind: "nw", cls: styles.handleNw },
                  { kind: "n", cls: styles.handleN },
                  { kind: "ne", cls: styles.handleNe },
                  { kind: "e", cls: styles.handleE },
                  { kind: "se", cls: styles.handleSe },
                  { kind: "s", cls: styles.handleS },
                  { kind: "sw", cls: styles.handleSw },
                  { kind: "w", cls: styles.handleW },
                ];

                return (
                  <div
                    key={n.id}
                    onMouseDown={(e) => {
                      if (activeTool !== "select" || e.button !== 0) return;
                      e.stopPropagation();
                      setSelectedImageNodeId(n.id);
                      if (!n.locked) {
                        setRegionDraft({
                          nodeId: n.id,
                          kind: "move",
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origBounds: b,
                          draftBounds: b,
                          moved: false,
                        });
                      }
                    }}
                    className={`${styles.regionBox} ${activeTool === "select" ? styles.regionBoxSelectable : ""} ${isSel ? styles.regionBoxSelected : ""} ${isDrafting ? styles.regionBoxDrafting : ""}`}
                    style={{
                      left: `${b.x * 100}%`,
                      top: `${b.y * 100}%`,
                      width: `${b.width * 100}%`,
                      height: `${b.height * 100}%`,
                    }}
                  >
                    <span className={styles.regionLabel}>{n.name}</span>
                    {canResize && (
                      <>
                        <span className={styles.regionSizeBadge}>
                          {Math.round(b.width * rootWidth)}×{Math.round(b.height * rootHeight)}
                        </span>
                        {resizeHandles.map((h) => (
                          <span
                            key={h.kind}
                            role="presentation"
                            onMouseDown={startRegionDrag(h.kind)}
                            className={`${styles.resizeHandle} ${h.cls}`}
                          />
                        ))}
                      </>
                    )}
                  </div>
                );
              })}

          {cropDrag && (
            <div
              className={styles.cropMarquee}
              style={{
                left: Math.min(cropDrag.startX, cropDrag.currX),
                top: Math.min(cropDrag.startY, cropDrag.currY),
                width: Math.abs(cropDrag.currX - cropDrag.startX),
                height: Math.abs(cropDrag.currY - cropDrag.startY),
              }}
            />
          )}
        </div>

        <div className={styles.canvasZoomHud} onMouseDown={(e) => e.stopPropagation()}>
          <button type="button" onClick={zoomOut} className={styles.canvasZoomBtn} title="Zoom out">
            <ZoomOut size={14} />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            className={`${styles.canvasZoomBtn} ${styles.canvasZoomPct}`}
            title="Reset zoom to 100%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={zoomIn} className={styles.canvasZoomBtn} title="Zoom in">
            <ZoomIn size={14} />
          </button>
          <span className={styles.canvasZoomDivider} aria-hidden="true" />
          <button type="button" onClick={resetZoom} className={styles.canvasZoomBtn} title="Reset to 100%">
            <RotateCcw size={13} />
          </button>
        </div>

        <div className={styles.hudRow}>
          <div className={`${styles.hudPill} ${styles.hudMono}`}>
            <span className={styles.hudName}>{selectedImageNode.name}</span>
            <span>·</span>
            <span>{displayWidth}×{displayHeight}px</span>
            <span>·</span>
            <span>{viewMode === "selected-node" && selectedGraphNode ? `Node: ${selectedGraphNode.label}` : viewMode}</span>
            {selectedSnapshot && (
              <>
                <span>·</span>
                <span>{selectedSnapshot.totalDurationMs}ms</span>
                <span>({selectedSnapshot.cacheHits} cached)</span>
              </>
            )}
          </div>
          <div className={styles.hudPill}>
            <Hand size={12} />
            <span>
              {activeTool === "crop-region"
                ? "Drag to create nested child region"
                : activeTool === "magic-wand"
                ? "Click a color region to generate MASK"
                : viewMode === "split"
                ? "Drag vertical divider to compare Original vs Processed"
                : "Scroll to zoom · Drag handles to resize · Drag canvas to pan"}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
