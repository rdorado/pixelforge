import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  Maximize2,
  Minus,
  Play,
  Plus,
  Power,
  SkipForward,
  Trash2,
  Ungroup,
  X,
} from "lucide-react";
import type { DataType, GraphNode } from "@shared/types/vectorforge";
import { DATA_TYPE_COLORS } from "@shared/types/vectorforge";
import {
  NODE_CATEGORIES,
  canConnectPorts,
  wouldCreateCycle,
} from "@features/plugins/services/pluginRegistry";
import { useProjectStore } from "@stores/useProjectStore";
import { usePluginStore } from "@stores/usePluginStore";
import { useWorkspaceStore } from "@stores/useWorkspaceStore";
import { Button } from "@shared/components/Button/Button";
import styles from "./NodeGraphWorkspace.module.css";

const NODE_WIDTH = 186;
const ESTIMATED_NODE_HEIGHT = 172;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 1.65;

interface ContextMenuState {
  x: number;
  y: number;
  nodeId: string;
}

export const NodeGraphWorkspace: React.FC = () => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 18, y: 18 });
  const [zoom, setZoom] = useState(0.95);
  const [panDrag, setPanDrag] = useState<{ startX: number; startY: number } | null>(null);
  const [nodeDrag, setNodeDrag] = useState<{
    startGx: number;
    startGy: number;
    origins: Array<{ id: string; x: number; y: number }>;
  } | null>(null);
  const [marquee, setMarquee] = useState<{
    startGx: number;
    startGy: number;
    currGx: number;
    currGy: number;
  } | null>(null);
  const [wireDrag, setWireDrag] = useState<{
    sourceNodeId: string;
    sourcePortId: string;
    dataType: DataType;
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [searchFilter, setSearchFilter] = useState("");
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const project = useProjectStore((s) => s.project);
  const snapshots = useProjectStore((s) => s.snapshots);
  const moveGraphNodesBatch = useProjectStore((s) => s.moveGraphNodesBatch);
  const addGraphNode = useProjectStore((s) => s.addGraphNode);
  const renameGraphNode = useProjectStore((s) => s.renameGraphNode);
  const toggleDisableGraphNode = useProjectStore((s) => s.toggleDisableGraphNode);
  const toggleBypassGraphNode = useProjectStore((s) => s.toggleBypassGraphNode);
  const duplicateGraphNode = useProjectStore((s) => s.duplicateGraphNode);
  const deleteGraphNodes = useProjectStore((s) => s.deleteGraphNodes);
  const groupGraphNodes = useProjectStore((s) => s.groupGraphNodes);
  const ungroupGraphNode = useProjectStore((s) => s.ungroupGraphNode);
  const pasteGraphNodes = useProjectStore((s) => s.pasteGraphNodes);
  const connectEdge = useProjectStore((s) => s.connectEdge);
  const deleteEdge = useProjectStore((s) => s.deleteEdge);
  const runGraphForNode = useProjectStore((s) => s.runGraphForNode);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);

  const plugins = usePluginStore((s) => s.plugins);
  const selectedImageNodeId = useWorkspaceStore((s) => s.selectedImageNodeId);
  const selectedGraphNodeId = useWorkspaceStore((s) => s.selectedGraphNodeId);
  const selectedGraphNodeIds = useWorkspaceStore((s) => s.selectedGraphNodeIds);
  const setSelectedGraphNodeId = useWorkspaceStore((s) => s.setSelectedGraphNodeId);
  const setSelectedGraphNodeIds = useWorkspaceStore((s) => s.setSelectedGraphNodeIds);
  const toggleGraphNodeSelection = useWorkspaceStore((s) => s.toggleGraphNodeSelection);
  const graphClipboard = useWorkspaceStore((s) => s.graphClipboard);
  const setGraphClipboard = useWorkspaceStore((s) => s.setGraphClipboard);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const notify = useWorkspaceStore((s) => s.notify);

  const clearAllDrags = useCallback(() => {
    setPanDrag(null);
    setNodeDrag(null);
    setWireDrag(null);
    setMarquee(null);
  }, []);

  const toGraphCoords = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { gx: 0, gy: 0 };
      return {
        gx: (clientX - rect.left - pan.x) / zoom,
        gy: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom]
  );

  const isDragging = panDrag !== null || nodeDrag !== null || wireDrag !== null || marquee !== null;

  useEffect(() => {
    if (!isDragging) return;
    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") clearAllDrags();
    };
    const handleWindowUp = () => {
      if (marquee && project) {
        const imgNode =
          project.imageNodes[selectedImageNodeId] || project.imageNodes[project.rootImageNodeId];
        if (imgNode) {
          const minX = Math.min(marquee.startGx, marquee.currGx);
          const maxX = Math.max(marquee.startGx, marquee.currGx);
          const minY = Math.min(marquee.startGy, marquee.currGy);
          const maxY = Math.max(marquee.startGy, marquee.currGy);
          if (maxX - minX > 8 || maxY - minY > 8) {
            const hit = imgNode.graph.nodes
              .filter((n) => {
                const nx1 = n.position.x;
                const ny1 = n.position.y;
                const nx2 = nx1 + NODE_WIDTH;
                const ny2 = ny1 + ESTIMATED_NODE_HEIGHT;
                return nx1 < maxX && nx2 > minX && ny1 < maxY && ny2 > minY;
              })
              .map((n) => n.id);
            setSelectedGraphNodeIds(hit);
          }
        }
      }
      clearAllDrags();
    };
    window.addEventListener("mouseup", handleWindowUp);
    window.addEventListener("blur", clearAllDrags);
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => {
      window.removeEventListener("mouseup", handleWindowUp);
      window.removeEventListener("blur", clearAllDrags);
      window.removeEventListener("keydown", handleWindowKeyDown);
    };
  }, [isDragging, clearAllDrags, marquee, project, selectedImageNodeId, setSelectedGraphNodeIds]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [contextMenu]);

  useEffect(() => {
    const handleShortcuts = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (inInput || !project) return;

      const imgNode =
        project.imageNodes[selectedImageNodeId] || project.imageNodes[project.rootImageNodeId];
      if (!imgNode) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === "z" && !e.shiftKey) {
        e.preventDefault();
        void undo();
        return;
      }
      if ((mod && key === "z" && e.shiftKey) || (mod && key === "y")) {
        e.preventDefault();
        void redo();
        return;
      }
      if (e.key === "Escape") {
        setShowAddMenu(false);
        setContextMenu(null);
        setEditingNodeId(null);
        setSelectedGraphNodeIds([]);
        return;
      }
      if (mod && key === "c" && selectedGraphNodeIds.length > 0) {
        const idSet = new Set(selectedGraphNodeIds);
        const nodes = imgNode.graph.nodes.filter((n) => idSet.has(n.id));
        const edges = imgNode.graph.edges.filter(
          (edge) => idSet.has(edge.sourceNodeId) && idSet.has(edge.targetNodeId)
        );
        setGraphClipboard({ nodes, edges });
        notify(`Copied ${nodes.length} node(s)`);
        return;
      }
      if (mod && key === "v" && graphClipboard && graphClipboard.nodes.length > 0) {
        e.preventDefault();
        pasteGraphNodes(imgNode.id, graphClipboard.nodes, graphClipboard.edges);
        return;
      }
      if (mod && key === "d" && selectedGraphNodeId) {
        e.preventDefault();
        duplicateGraphNode(imgNode.id, selectedGraphNodeId);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedGraphNodeIds.length > 0) {
        e.preventDefault();
        deleteGraphNodes(imgNode.id, selectedGraphNodeIds);
        setSelectedGraphNodeIds([]);
        return;
      }
      if (key === "b" && !mod && selectedGraphNodeId) {
        toggleBypassGraphNode(imgNode.id, selectedGraphNodeId);
      }
    };
    window.addEventListener("keydown", handleShortcuts);
    return () => window.removeEventListener("keydown", handleShortcuts);
  }, [
    project,
    selectedImageNodeId,
    selectedGraphNodeId,
    selectedGraphNodeIds,
    graphClipboard,
    setGraphClipboard,
    setSelectedGraphNodeIds,
    pasteGraphNodes,
    duplicateGraphNode,
    deleteGraphNodes,
    toggleBypassGraphNode,
    undo,
    redo,
    notify,
  ]);

  const groupedPlugins = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const list = Object.values(plugins).filter(
      (p) =>
        p.enabled &&
        p.compatible &&
        p.id !== "io.image_input" &&
        p.id !== "io.region_input" &&
        (!q ||
          p.name.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          String(p.category || "").toLowerCase().includes(q) ||
          String(p.description || "").toLowerCase().includes(q))
    );
    const map = new Map<string, typeof list>();
    // Show external/user-installed plugins first so they are easy to find
    const external = list.filter((p) => p.runtime !== "builtin");
    if (external.length > 0) {
      map.set("Custom / External Plugins", external);
    }
    const builtinList = list.filter((p) => p.runtime === "builtin");
    for (const cat of NODE_CATEGORIES) {
      const items = builtinList.filter((p) => p.category === cat);
      if (items.length > 0) map.set(cat, items);
    }
    const unmatched = builtinList.filter((p) => !(NODE_CATEGORIES as string[]).includes(p.category));
    if (unmatched.length > 0) {
      map.set("Other", unmatched);
    }
    return map;
  }, [plugins, searchFilter]);

  if (!project) return null;

  const imageNode =
    project.imageNodes[selectedImageNodeId] || project.imageNodes[project.rootImageNodeId];
  const graph = imageNode.graph;
  const snapshot = snapshots[imageNode.id];
  const groups = graph.groups || [];
  const selectedSet = new Set(selectedGraphNodeIds);

  const getPortCoords = (node: GraphNode, portIndex: number, isOutput: boolean) => {
    const previewOffset = snapshot?.nodeResults[node.id]?.outputs?.imagePreviewUrl ? 73 : 0;
    return {
      x: node.position.x + (isOutput ? NODE_WIDTH : 0),
      y: node.position.y + 42 + previewOffset + portIndex * 20,
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.target !== canvasRef.current) return;
    setContextMenu(null);
    if (e.button === 1 || (e.button === 0 && e.altKey) || (e.button === 0 && !e.shiftKey)) {
      setPanDrag({ startX: e.clientX - pan.x, startY: e.clientY - pan.y });
      if (e.button === 0 && !e.shiftKey && !e.altKey) {
        setSelectedGraphNodeIds([]);
      }
    } else if (e.button === 0 && e.shiftKey) {
      const { gx, gy } = toGraphCoords(e.clientX, e.clientY);
      setMarquee({ startGx: gx, startGy: gy, currGx: gx, currGy: gy });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if ((e.buttons & 1) === 0 && (e.buttons & 4) === 0 && isDragging) {
      clearAllDrags();
      return;
    }
    if (panDrag) {
      setPan({ x: e.clientX - panDrag.startX, y: e.clientY - panDrag.startY });
      return;
    }
    const { gx, gy } = toGraphCoords(e.clientX, e.clientY);
    if (marquee) {
      setMarquee({ ...marquee, currGx: gx, currGy: gy });
      return;
    }
    if (nodeDrag) {
      const dx = gx - nodeDrag.startGx;
      const dy = gy - nodeDrag.startGy;
      moveGraphNodesBatch(
        imageNode.id,
        nodeDrag.origins.map((o) => ({
          id: o.id,
          x: Math.max(0, Math.round(o.x + dx)),
          y: Math.max(0, Math.round(o.y + dy)),
        }))
      );
      return;
    }
    if (wireDrag) {
      setWireDrag({ ...wireDrag, currX: gx, currY: gy });
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) < 40) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((z + delta).toFixed(2)))));
  };

  const handleFitView = () => {
    if (graph.nodes.length === 0) return;
    const minX = Math.min(...graph.nodes.map((n) => n.position.x));
    const minY = Math.min(...graph.nodes.map((n) => n.position.y));
    const maxX = Math.max(...graph.nodes.map((n) => n.position.x + NODE_WIDTH));
    const maxY = Math.max(...graph.nodes.map((n) => n.position.y + ESTIMATED_NODE_HEIGHT));
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pad = 32;
    const fitZ = Math.min(
      MAX_ZOOM,
      Math.max(
        MIN_ZOOM,
        Math.min((rect.width - pad * 2) / Math.max(1, maxX - minX), (rect.height - pad * 2) / Math.max(1, maxY - minY))
      )
    );
    setZoom(Number(fitZ.toFixed(2)));
    setPan({ x: Math.round(pad - minX * fitZ), y: Math.round(pad - minY * fitZ) });
  };

  const isSourceProtected = (pluginId: string) =>
    pluginId === "io.image_input" || pluginId === "io.region_input";

  const commitRename = () => {
    if (editingNodeId && editingLabel.trim()) {
      renameGraphNode(imageNode.id, editingNodeId, editingLabel.trim());
    }
    setEditingNodeId(null);
  };

  const ctxNode = contextMenu
    ? graph.nodes.find((n) => n.id === contextMenu.nodeId) || null
    : null;

  return (
    <section className={styles.section}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <span className={styles.title}>Processing Graph</span>
          <span className={styles.dim}>·</span>
          <span className={styles.dim}>{imageNode.name}</span>
          <span className={styles.dim}>·</span>
          <span className={styles.monoMetrics}>
            {graph.nodes.length} nodes · {graph.edges.length} edges
            {snapshot
              ? ` · ${snapshot.totalDurationMs}ms · ${snapshot.cacheHits} cached`
              : ""}
          </span>
        </div>

        <div className={styles.headerActions}>
          {selectedGraphNodeIds.length >= 2 && (
            <Button
              variant="secondary"
              onClick={() => groupGraphNodes(imageNode.id, selectedGraphNodeIds)}
            >
              <FolderPlus size={12} />
              <span>Group ({selectedGraphNodeIds.length})</span>
            </Button>
          )}

          <div className={styles.zoomControls}>
            <button
              type="button"
              className={styles.zoomBtn}
              title="Zoom out"
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - 0.1).toFixed(2))))}
            >
              <Minus size={12} />
            </button>
            <span className={styles.zoomLabel}>{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className={styles.zoomBtn}
              title="Zoom in"
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + 0.1).toFixed(2))))}
            >
              <Plus size={12} />
            </button>
            <button
              type="button"
              className={styles.zoomBtn}
              title="Fit graph to view"
              onClick={handleFitView}
            >
              <Maximize2 size={11} />
            </button>
          </div>

          <Button variant="secondary" onClick={() => setShowAddMenu((v) => !v)}>
            <Plus size={13} />
            <span>Add Node</span>
          </Button>
          <Button variant="vector" onClick={() => void runGraphForNode(imageNode.id, true)}>
            <Play size={12} />
            <span>Run DAG</span>
          </Button>

          {showAddMenu && (
            <div className={styles.addMenu}>
              <div className={styles.addMenuHeader}>
                <input
                  autoFocus
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Search nodes across 9 categories…"
                  className={styles.searchInput}
                />
                <button
                  type="button"
                  onClick={() => setShowAddMenu(false)}
                  className={styles.nodeActionBtn}
                >
                  <X size={14} />
                </button>
              </div>
              <div className={styles.addMenuList}>
                {groupedPlugins.size === 0 ? (
                  <div className={styles.addMenuItem}>
                    <p className={styles.addMenuItemDesc}>No matching plugins found.</p>
                  </div>
                ) : (
                  Array.from(groupedPlugins.entries()).map(([cat, list]) => (
                    <div key={cat}>
                      <div className={styles.addMenuCategory}>{cat}</div>
                      {list.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            addGraphNode(imageNode.id, pl.id);
                            setShowAddMenu(false);
                            setSearchFilter("");
                          }}
                          className={styles.addMenuItem}
                        >
                          <div className={styles.addMenuItemTop}>
                            <span>{pl.name}</span>
                            <span className={styles.monoMetrics}>{pl.runtime}</span>
                          </div>
                          <p className={styles.addMenuItemDesc}>{pl.description}</p>
                        </button>
                      ))}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div
        ref={canvasRef}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleMouseMove}
        onMouseLeave={clearAllDrags}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        className={`${styles.graphViewport} studio-grid-bg`}
        title="Drag to pan · Shift+drag to box-select · Right-click node for actions · Ctrl+C/V/D · B to bypass"
      >
        <div
          className={styles.graphLayer}
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "0 0",
          }}
        >
          {/* Group frames behind edges and nodes */}
          {groups.map((grp) => {
            const members = graph.nodes.filter((n) => grp.nodeIds.includes(n.id));
            if (members.length === 0) return null;
            const minX = Math.min(...members.map((m) => m.position.x)) - 14;
            const minY = Math.min(...members.map((m) => m.position.y)) - 14;
            const maxX = Math.max(...members.map((m) => m.position.x + NODE_WIDTH)) + 14;
            const maxY = Math.max(...members.map((m) => m.position.y + ESTIMATED_NODE_HEIGHT)) + 14;
            return (
              <div
                key={grp.id}
                className={styles.groupBox}
                style={{
                  left: minX,
                  top: minY,
                  width: maxX - minX,
                  height: maxY - minY,
                  borderColor: grp.color,
                  backgroundColor: `${grp.color}14`,
                }}
              >
                <div className={styles.groupHeader} style={{ backgroundColor: grp.color }}>
                  <span>{grp.label}</span>
                  <button
                    type="button"
                    className={styles.groupUngroupBtn}
                    title="Ungroup nodes"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      ungroupGraphNode(imageNode.id, grp.id);
                    }}
                  >
                    <Ungroup size={11} />
                  </button>
                </div>
              </div>
            );
          })}

          <svg className={styles.wiresSvg}>
            {graph.edges.map((edge) => {
              const srcNode = graph.nodes.find((n) => n.id === edge.sourceNodeId);
              const dstNode = graph.nodes.find((n) => n.id === edge.targetNodeId);
              if (!srcNode || !dstNode) return null;
              const srcPlugin = plugins[srcNode.pluginId];
              const dstPlugin = plugins[dstNode.pluginId];
              const srcIdx = Math.max(
                0,
                srcPlugin?.outputs.findIndex((o) => o.id === edge.sourcePortId) ?? 0
              );
              const dstIdx = Math.max(
                0,
                dstPlugin?.inputs.findIndex((i) => i.id === edge.targetPortId) ?? 0
              );
              const p1 = getPortCoords(srcNode, srcIdx, true);
              const p2 = getPortCoords(dstNode, dstIdx, false);
              const dx = Math.max(40, Math.abs(p2.x - p1.x) * 0.5);
              const d = `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`;
              const color = DATA_TYPE_COLORS[edge.dataType] || "#64748B";
              const muted = srcNode.disabled || srcNode.bypassed;

              return (
                <g
                  key={edge.id}
                  className={styles.wireGroup}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteEdge(imageNode.id, edge.id);
                    notify("Disconnected edge");
                  }}
                >
                  <path d={d} fill="none" stroke="transparent" strokeWidth={16} />
                  <path
                    d={d}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    strokeDasharray={muted ? "5 4" : undefined}
                    strokeOpacity={muted ? 0.4 : 0.9}
                  />
                </g>
              );
            })}

            {wireDrag && (
              <path
                d={`M ${wireDrag.startX} ${wireDrag.startY} C ${wireDrag.startX + 60} ${wireDrag.startY}, ${wireDrag.currX - 60} ${wireDrag.currY}, ${wireDrag.currX} ${wireDrag.currY}`}
                fill="none"
                stroke={DATA_TYPE_COLORS[wireDrag.dataType]}
                strokeWidth={2}
                strokeDasharray="4 4"
              />
            )}
          </svg>

          {graph.nodes.map((node) => {
            const plugin = plugins[node.pluginId];
            const isSelected = selectedSet.has(node.id) || node.id === selectedGraphNodeId;
            const res = snapshot?.nodeResults[node.id];
            const previewUrl = res?.outputs?.imagePreviewUrl as string | undefined;
            const inputs = plugin?.inputs ?? [];
            const outputs = plugin?.outputs ?? [];
            const rows = Math.max(1, inputs.length, outputs.length);
            const protectedNode = isSourceProtected(node.pluginId);

            return (
              <div
                key={node.id}
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  setContextMenu(null);
                  if (e.shiftKey) {
                    toggleGraphNodeSelection(node.id);
                    return;
                  }
                  const activeIds = selectedSet.has(node.id)
                    ? selectedGraphNodeIds
                    : [node.id];
                  if (!selectedSet.has(node.id)) {
                    setSelectedGraphNodeId(node.id);
                  }
                  const { gx, gy } = toGraphCoords(e.clientX, e.clientY);
                  const origins = graph.nodes
                    .filter((n) => activeIds.includes(n.id))
                    .map((n) => ({ id: n.id, x: n.position.x, y: n.position.y }));
                  setNodeDrag({ startGx: gx, startGy: gy, origins });
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!selectedSet.has(node.id)) setSelectedGraphNodeId(node.id);
                  setContextMenu({ x: e.clientX, y: e.clientY, nodeId: node.id });
                }}
                style={{ left: node.position.x, top: node.position.y, width: NODE_WIDTH }}
                className={`${styles.nodeCard} ${isSelected ? styles.nodeCardSelected : ""} ${
                  node.disabled ? styles.nodeCardDisabled : ""
                } ${node.bypassed && !node.disabled ? styles.nodeCardBypassed : ""}`}
              >
                <div className={styles.nodeTitleBar}>
                  {editingNodeId === node.id ? (
                    <input
                      autoFocus
                      value={editingLabel}
                      onChange={(e) => setEditingLabel(e.target.value)}
                      onBlur={commitRename}
                      onMouseDown={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename();
                        if (e.key === "Escape") setEditingNodeId(null);
                      }}
                      className={styles.renameInput}
                    />
                  ) : (
                    <span
                      className={styles.nodeTitle}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingNodeId(node.id);
                        setEditingLabel(node.label);
                      }}
                      title="Double-click to rename"
                    >
                      {node.label}
                    </span>
                  )}

                  <div className={styles.nodeActions}>
                    {!protectedNode && (
                      <button
                        type="button"
                        title={node.bypassed ? "Stop bypassing (B)" : "Bypass node (B)"}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleBypassGraphNode(imageNode.id, node.id);
                        }}
                        className={`${styles.nodeActionBtn} ${node.bypassed ? styles.nodeActionBypass : ""}`}
                      >
                        <SkipForward size={11} />
                      </button>
                    )}
                    <button
                      type="button"
                      title={node.disabled ? "Enable node" : "Disable node"}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleDisableGraphNode(imageNode.id, node.id);
                      }}
                      className={`${styles.nodeActionBtn} ${node.disabled ? styles.nodeActionBypass : ""}`}
                    >
                      {node.disabled ? <EyeOff size={11} /> : <Power size={11} />}
                    </button>
                    {!protectedNode && (
                      <>
                        <button
                          type="button"
                          title="Duplicate node"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateGraphNode(imageNode.id, node.id);
                          }}
                          className={styles.nodeActionBtn}
                        >
                          <Copy size={11} />
                        </button>
                        <button
                          type="button"
                          title="Delete node"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteGraphNodes(imageNode.id, [node.id]);
                          }}
                          className={styles.nodeActionBtn}
                        >
                          <Trash2 size={11} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {previewUrl && (
                  <div className={styles.nodePreviewWrap}>
                    <img
                      src={previewUrl}
                      alt={`${node.label} preview`}
                      className={styles.nodePreviewImg}
                      draggable={false}
                    />
                  </div>
                )}

                <div className={styles.portsBody} style={{ minHeight: rows * 20 + 12 }}>
                  {inputs.map((inp) => {
                    const incomingEdge = graph.edges.find(
                      (edge) => edge.targetNodeId === node.id && edge.targetPortId === inp.id
                    );
                    const isCompatible =
                      wireDrag &&
                      wireDrag.sourceNodeId !== node.id &&
                      canConnectPorts(wireDrag.dataType, inp.dataType) &&
                      !wouldCreateCycle(graph.nodes, graph.edges, wireDrag.sourceNodeId, node.id);
                    const isIncompatible =
                      wireDrag && wireDrag.sourceNodeId !== node.id && !isCompatible;

                    return (
                      <div key={inp.id} className={styles.portRowIn}>
                        <button
                          type="button"
                          title={
                            incomingEdge
                              ? `Input: ${inp.dataType} (click to disconnect)`
                              : `Input: ${inp.dataType}`
                          }
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (e.button === 0 && incomingEdge) {
                              deleteEdge(imageNode.id, incomingEdge.id);
                            }
                          }}
                          onMouseUp={(e) => {
                            e.stopPropagation();
                            if (wireDrag && wireDrag.sourceNodeId !== node.id) {
                              const resConn = connectEdge(imageNode.id, {
                                sourceNodeId: wireDrag.sourceNodeId,
                                sourcePortId: wireDrag.sourcePortId,
                                targetNodeId: node.id,
                                targetPortId: inp.id,
                                dataType: wireDrag.dataType,
                              });
                              if (!resConn.ok && resConn.reason) {
                                notify(resConn.reason);
                              }
                            }
                            clearAllDrags();
                          }}
                          className={`${styles.socketIn} ${isCompatible ? styles.socketCompatible : ""} ${
                            isIncompatible ? styles.socketIncompatible : ""
                          }`}
                          style={{ backgroundColor: DATA_TYPE_COLORS[inp.dataType] }}
                        />
                        <span>{inp.name}</span>
                      </div>
                    );
                  })}

                  {outputs.map((out, idx) => (
                    <div
                      key={out.id}
                      className={styles.portRowOut}
                      style={{ marginTop: idx === 0 && inputs.length > 0 ? -inputs.length * 20 : 0 }}
                    >
                      <span>{out.name}</span>
                      <button
                        type="button"
                        title={`Output: ${out.dataType} (drag to connect)`}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          const coords = getPortCoords(node, idx, true);
                          setWireDrag({
                            sourceNodeId: node.id,
                            sourcePortId: out.id,
                            dataType: out.dataType,
                            startX: coords.x,
                            startY: coords.y,
                            currX: coords.x,
                            currY: coords.y,
                          });
                        }}
                        onMouseUp={(e) => {
                          e.stopPropagation();
                          clearAllDrags();
                        }}
                        className={styles.socketOut}
                        style={{ backgroundColor: DATA_TYPE_COLORS[out.dataType] }}
                      />
                    </div>
                  ))}
                </div>

                <div className={styles.nodeFooter}>
                  <span>{plugin?.category ?? "Node"}</span>
                  {res?.status === "error" || res?.error ? (
                    <span className={styles.nodeError} title={res.error}>
                      Error
                    </span>
                  ) : res?.status === "bypassed" || node.bypassed ? (
                    <span className={styles.nodeStatusBypass}>Bypass</span>
                  ) : res?.status === "cached" ? (
                    <span className={styles.nodeStatusCached}>Cached</span>
                  ) : res ? (
                    <span className={styles.nodeStatusDone}>{res.durationMs}ms</span>
                  ) : (
                    <span>Idle</span>
                  )}
                </div>
              </div>
            );
          })}

          {marquee && (
            <div
              className={styles.marqueeBox}
              style={{
                left: Math.min(marquee.startGx, marquee.currGx),
                top: Math.min(marquee.startGy, marquee.currGy),
                width: Math.abs(marquee.currGx - marquee.startGx),
                height: Math.abs(marquee.currGy - marquee.startGy),
              }}
            />
          )}
        </div>
      </div>

      {contextMenu && ctxNode && (
        <div
          className={styles.contextMenu}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={styles.contextMenuItem}
            onClick={() => {
              setSelectedGraphNodeId(ctxNode.id);
              setViewMode("selected-node");
              setContextMenu(null);
              void runGraphForNode(imageNode.id);
            }}
          >
            <Eye size={13} />
            <span>Preview in Canvas</span>
          </button>
          <button
            type="button"
            className={styles.contextMenuItem}
            onClick={() => {
              setEditingNodeId(ctxNode.id);
              setEditingLabel(ctxNode.label);
              setContextMenu(null);
            }}
          >
            <span>Rename Node</span>
          </button>
          {!isSourceProtected(ctxNode.pluginId) && (
            <button
              type="button"
              className={styles.contextMenuItem}
              onClick={() => {
                toggleBypassGraphNode(imageNode.id, ctxNode.id);
                setContextMenu(null);
              }}
            >
              <SkipForward size={13} />
              <span>{ctxNode.bypassed ? "Stop Bypass" : "Bypass Node"}</span>
            </button>
          )}
          <button
            type="button"
            className={styles.contextMenuItem}
            onClick={() => {
              toggleDisableGraphNode(imageNode.id, ctxNode.id);
              setContextMenu(null);
            }}
          >
            <Power size={13} />
            <span>{ctxNode.disabled ? "Enable Node" : "Disable Node"}</span>
          </button>
          {!isSourceProtected(ctxNode.pluginId) && (
            <button
              type="button"
              className={styles.contextMenuItem}
              onClick={() => {
                duplicateGraphNode(imageNode.id, ctxNode.id);
                setContextMenu(null);
              }}
            >
              <Copy size={13} />
              <span>Duplicate</span>
            </button>
          )}
          {selectedGraphNodeIds.length >= 2 && (
            <button
              type="button"
              className={styles.contextMenuItem}
              onClick={() => {
                groupGraphNodes(imageNode.id, selectedGraphNodeIds);
                setContextMenu(null);
              }}
            >
              <FolderPlus size={13} />
              <span>Group Selected ({selectedGraphNodeIds.length})</span>
            </button>
          )}
          {!isSourceProtected(ctxNode.pluginId) && (
            <button
              type="button"
              className={`${styles.contextMenuItem} ${styles.contextMenuDanger}`}
              onClick={() => {
                deleteGraphNodes(
                  imageNode.id,
                  selectedSet.has(ctxNode.id) ? selectedGraphNodeIds : [ctxNode.id]
                );
                setContextMenu(null);
              }}
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
};
