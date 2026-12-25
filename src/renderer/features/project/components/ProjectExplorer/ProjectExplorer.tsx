import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Combine,
  Copy,
  Eye,
  EyeOff,
  FolderTree,
  Lock,
  Plus,
  Scissors,
  Trash2,
  Unlock,
} from "lucide-react";
import type { BlendMode } from "@shared/types/vectorforge";
import { useProjectStore } from "@stores/useProjectStore";
import { useWorkspaceStore } from "@stores/useWorkspaceStore";
import { Button } from "@shared/components/Button/Button";
import styles from "./ProjectExplorer.module.css";

const BLEND_MODES: BlendMode[] = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "difference",
  "darken",
  "lighten",
];

export const ProjectExplorer: React.FC = () => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");

  const project = useProjectStore((s) => s.project);
  const toggleNodeExpand = useProjectStore((s) => s.toggleNodeExpand);
  const toggleNodeVisibility = useProjectStore((s) => s.toggleNodeVisibility);
  const quickSubdivideNode = useProjectStore((s) => s.quickSubdivideNode);
  const duplicateImageNode = useProjectStore((s) => s.duplicateImageNode);
  const reorderImageNode = useProjectStore((s) => s.reorderImageNode);
  const mergeChildIntoParent = useProjectStore((s) => s.mergeChildIntoParent);
  const deleteImageNode = useProjectStore((s) => s.deleteImageNode);
  const renameImageNode = useProjectStore((s) => s.renameImageNode);
  const updateImageNodeAppearance = useProjectStore((s) => s.updateImageNodeAppearance);

  const selectedImageNodeId = useWorkspaceStore((s) => s.selectedImageNodeId);
  const setSelectedImageNodeId = useWorkspaceStore((s) => s.setSelectedImageNodeId);
  const scope = useWorkspaceStore((s) => s.scope);
  const setScope = useWorkspaceStore((s) => s.setScope);

  if (!project) return null;

  const { rootImageNodeId, imageNodes } = project;
  const activeNode = imageNodes[selectedImageNodeId] || imageNodes[rootImageNodeId];

  const renderImageBranch = (nodeId: string, depth: number) => {
    const node = imageNodes[nodeId];
    if (!node) return null;
    const hasChildren = node.childrenIds.length > 0;
    const isSelected = node.id === selectedImageNodeId;
    const nodeCount = node.graph.nodes.length;

    return (
      <div key={node.id}>
        <div
          onClick={() => setSelectedImageNodeId(node.id)}
          className={`${styles.row} ${isSelected ? styles.rowSelected : ""}`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (hasChildren) toggleNodeExpand(node.id);
            }}
            className={styles.expandBtn}
            aria-label={node.expanded ? "Collapse" : "Expand"}
          >
            {hasChildren ? (
              node.expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />
            ) : (
              <span className={styles.leafDot} />
            )}
          </button>

          {editingId === node.id ? (
            <input
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={() => {
                if (draftName.trim()) renameImageNode(node.id, draftName.trim());
                setEditingId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (draftName.trim()) renameImageNode(node.id, draftName.trim());
                  setEditingId(null);
                } else if (e.key === "Escape") {
                  setEditingId(null);
                }
              }}
              onClick={(e) => e.stopPropagation()}
              className={styles.renameInput}
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingId(node.id);
                setDraftName(node.name);
              }}
              className={styles.rowName}
              title="Double-click to rename"
            >
              {node.name}
            </span>
          )}

          <span className={styles.metric}>{nodeCount}n</span>

          <div className={styles.rowActions}>
            <button
              type="button"
              title="Add child region"
              onClick={(e) => {
                e.stopPropagation();
                void quickSubdivideNode(node.id);
              }}
              className={styles.iconBtn}
            >
              <Plus size={12} />
            </button>
            {node.parentId && (
              <>
                <button
                  type="button"
                  title="Move up"
                  onClick={(e) => {
                    e.stopPropagation();
                    reorderImageNode(node.id, "up");
                  }}
                  className={styles.iconBtn}
                >
                  <ArrowUp size={11} />
                </button>
                <button
                  type="button"
                  title="Move down"
                  onClick={(e) => {
                    e.stopPropagation();
                    reorderImageNode(node.id, "down");
                  }}
                  className={styles.iconBtn}
                >
                  <ArrowDown size={11} />
                </button>
                <button
                  type="button"
                  title="Duplicate region"
                  onClick={(e) => {
                    e.stopPropagation();
                    duplicateImageNode(node.id);
                  }}
                  className={styles.iconBtn}
                >
                  <Copy size={11} />
                </button>
                <button
                  type="button"
                  title="Merge back into parent"
                  onClick={(e) => {
                    e.stopPropagation();
                    mergeChildIntoParent(node.id);
                  }}
                  className={styles.iconBtn}
                >
                  <Combine size={11} />
                </button>
                <button
                  type="button"
                  title="Delete region"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteImageNode(node.id);
                  }}
                  className={`${styles.iconBtn} ${styles.iconDanger}`}
                >
                  <Trash2 size={11} />
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            title={node.locked ? "Unlock region" : "Lock region"}
            onClick={(e) => {
              e.stopPropagation();
              updateImageNodeAppearance(node.id, { locked: !node.locked });
            }}
            className={styles.iconBtn}
          >
            {node.locked ? <Lock size={11} /> : <Unlock size={11} />}
          </button>

          <button
            type="button"
            title={node.visible ? "Hide region" : "Show region"}
            onClick={(e) => {
              e.stopPropagation();
              toggleNodeVisibility(node.id);
            }}
            className={styles.iconBtn}
          >
            {node.visible ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
        </div>

        {node.expanded && node.childrenIds.map((cid) => renderImageBranch(cid, depth + 1))}
      </div>
    );
  };

  return (
    <aside className={styles.sidebar}>
      <div className={styles.header}>
        <div className={styles.scopeRow}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
            <FolderTree size={13} />
            Image Hierarchy
          </span>
          <span className={styles.metric}>{Object.keys(imageNodes).length} regions</span>
        </div>

        <div className={styles.scopeRow}>
          <span>Scope</span>
          <div className={styles.scopeGroup}>
            {(
              [
                { id: "single", label: "Region" },
                { id: "subtree", label: "Subtree" },
                { id: "composite", label: "All" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScope(s.id)}
                className={`${styles.scopeBtn} ${scope === s.id ? styles.scopeBtnActive : ""}`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.treeBody}>{renderImageBranch(rootImageNodeId, 0)}</div>

      {activeNode && (
        <div
          style={{
            padding: "8px 10px",
            borderTop: "1px solid var(--vf-border-default)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            fontSize: "var(--vf-text-xs)",
          }}
        >
          <div className={styles.scopeRow}>
            <span>Blend Mode</span>
            <select
              value={activeNode.blendMode}
              onChange={(e) =>
                updateImageNodeAppearance(activeNode.id, { blendMode: e.target.value as BlendMode })
              }
              style={{
                background: "var(--vf-bg-surface-alt)",
                border: "1px solid var(--vf-border-default)",
                borderRadius: "var(--vf-radius-xs)",
                padding: "2px 6px",
                fontSize: "var(--vf-text-xs)",
              }}
            >
              {BLEND_MODES.map((m) => (
                <option key={m} value={m}>
                  {m.charAt(0).toUpperCase() + m.slice(1)}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.scopeRow}>
            <span>Opacity</span>
            <span className={styles.metric}>{Math.round(activeNode.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={activeNode.opacity}
            onChange={(e) =>
              updateImageNodeAppearance(activeNode.id, { opacity: Number(e.target.value) })
            }
            style={{ width: "100%", accentColor: "var(--vf-accent-primary-hover)" }}
          />
        </div>
      )}

      <div className={styles.footer}>
        <Button fullWidth onClick={() => void quickSubdivideNode(selectedImageNodeId)}>
          <Scissors size={13} />
          <span>Add Child Region</span>
        </Button>
      </div>
    </aside>
  );
};
