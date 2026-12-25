import {
  DEFAULT_REGION_TRANSFORM,
  type DataType,
  type GraphEdge,
  type GraphNode,
  type ImageNode,
  type MigrationReport,
  type VForgeProject,
} from "@shared/types/vectorforge";
import { BUILTIN_PLUGINS } from "@features/plugins/services/pluginRegistry";

const STORAGE_KEY = "vectorforge_active_project_v2";
const LEGACY_STORAGE_KEY = "vectorforge_active_project_v1";

const LEGACY_PLUGIN_MAP: Record<string, string> = {
  "raster.input": "io.region_input",
  "raster.contrast": "color.contrast",
  "raster.levels": "color.levels",
  "raster.sharpen": "filter.sharpen",
  "raster.blur": "filter.gaussian_blur",
  "raster.denoise": "filter.denoise",
  "raster.quantize": "filter.quantize",
  "raster.threshold": "seg.binary_threshold",
  "raster.edge_detect": "filter.sobel",
  "raster.bg_remove": "seg.bg_removal",
  "selection.magic_wand": "seg.magic_wand",
};

const LEGACY_DATATYPE_MAP: Record<string, DataType> = {
  RasterImage: "IMAGE",
  SelectionMask: "MASK",
  Metadata: "STRING",
  Text: "STRING",
  Prompt: "STRING",
  AIResult: "STRING",
  File: "STRING",
};

export function migrateProjectIfNeeded(raw: unknown): {
  project: VForgeProject;
  report: MigrationReport | null;
} {
  const parsed = raw as Record<string, unknown>;
  if (!parsed || typeof parsed !== "object" || !parsed.imageNodes || !parsed.rootImageNodeId) {
    throw new Error("Invalid .vforge project structure: missing imageNodes or rootImageNodeId.");
  }

  if (parsed.formatVersion === "2.0.0") {
    return { project: parsed as unknown as VForgeProject, report: null };
  }

  // Legacy v1.0.0 migration: preserve raster sources, hierarchy, and compatible raster nodes;
  // strip vectorNodes, vector.trace_svg, simplify, smooth, cleanup, offset, utility.export.
  const rawImgNodes = parsed.imageNodes as Record<string, Record<string, unknown>>;
  const rawVecNodes = (parsed.vectorNodes || {}) as Record<string, unknown>;
  const removedVectorTreeEntries = Object.keys(rawVecNodes).length;

  let preservedRasterNodes = 0;
  let removedVectorNodes = 0;
  let remappedPluginIds = 0;
  const migratedImageNodes: Record<string, ImageNode> = {};

  for (const [id, oldNode] of Object.entries(rawImgNodes)) {
    const oldGraph = (oldNode.graph || { id: `graph-${id}`, nodes: [], edges: [] }) as {
      id: string;
      nodes: Array<Record<string, unknown>>;
      edges: Array<Record<string, unknown>>;
    };

    const keptNodes: GraphNode[] = [];
    const keptIds = new Set<string>();

    for (const gn of oldGraph.nodes || []) {
      const oldPlugin = String(gn.pluginId || "");
      if (oldPlugin.startsWith("vector.") || oldPlugin === "utility.export") {
        removedVectorNodes++;
        continue;
      }
      const mappedPlugin = LEGACY_PLUGIN_MAP[oldPlugin] || oldPlugin;
      if (mappedPlugin !== oldPlugin) remappedPluginIds++;
      const exists = BUILTIN_PLUGINS.some((p) => p.id === mappedPlugin);
      if (!exists && oldPlugin.startsWith("vector.")) {
        removedVectorNodes++;
        continue;
      }

      keptIds.add(String(gn.id));
      keptNodes.push({
        id: String(gn.id),
        pluginId: mappedPlugin,
        label: String(gn.label || mappedPlugin),
        position: (gn.position as { x: number; y: number }) || { x: 0, y: 0 },
        disabled: Boolean(gn.disabled),
        bypassed: Boolean(gn.bypassed),
        params: (gn.params as Record<string, number | string | boolean>) || {},
      });
      preservedRasterNodes++;
    }

    const keptEdges: GraphEdge[] = [];
    for (const e of oldGraph.edges || []) {
      const src = String(e.sourceNodeId);
      const dst = String(e.targetNodeId);
      if (!keptIds.has(src) || !keptIds.has(dst)) continue;
      const dtRaw = String(e.dataType || "IMAGE");
      if (dtRaw === "VectorDocument" || dtRaw === "VectorPath") continue;
      keptEdges.push({
        id: String(e.id),
        sourceNodeId: src,
        sourcePortId: String(e.sourcePortId || "image"),
        targetNodeId: dst,
        targetPortId: String(e.targetPortId || "image"),
        dataType: LEGACY_DATATYPE_MAP[dtRaw] || (dtRaw as DataType),
      });
    }

    // Ensure every migrated region ends with an Image Output node connected to its last raster node
    const hasOutput = keptNodes.some((n) => n.pluginId === "io.image_output");
    if (!hasOutput && keptNodes.length > 0) {
      const tail = keptNodes[keptNodes.length - 1];
      const outId = `${id}-out`;
      keptNodes.push({
        id: outId,
        pluginId: "io.image_output",
        label: "Image Output",
        position: { x: tail.position.x + 210, y: tail.position.y },
        disabled: false,
        params: {},
      });
      keptEdges.push({
        id: `${id}-e-out`,
        sourceNodeId: tail.id,
        sourcePortId: "image",
        targetNodeId: outId,
        targetPortId: "image",
        dataType: "IMAGE",
      });
    }

    migratedImageNodes[id] = {
      id,
      name: String(oldNode.name || "Region"),
      parentId: (oldNode.parentId as string | null) ?? null,
      childrenIds: Array.isArray(oldNode.childrenIds) ? (oldNode.childrenIds as string[]) : [],
      bounds: (oldNode.bounds as ImageNode["bounds"]) || { x: 0, y: 0, width: 1, height: 1 },
      transform: { ...DEFAULT_REGION_TRANSFORM },
      blendMode: "normal",
      sourceImageUrl: String(oldNode.sourceImageUrl || ""),
      graph: {
        id: oldGraph.id || `graph-${id}`,
        nodes: keptNodes,
        edges: keptEdges,
        groups: [],
      },
      metadata: (oldNode.metadata as ImageNode["metadata"]) || { tags: [], notes: "" },
      history: [
        {
          id: `hist-migrate-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: "Migrated from v1.0",
          detail: "Converted compatible raster graph nodes and removed legacy vector data.",
        },
        ...(Array.isArray(oldNode.history) ? (oldNode.history as ImageNode["history"]) : []),
      ],
      visible: oldNode.visible !== false,
      locked: Boolean(oldNode.locked),
      opacity: typeof oldNode.opacity === "number" ? oldNode.opacity : 1,
      expanded: oldNode.expanded !== false,
    };
  }

  const migratedProject: VForgeProject = {
    formatVersion: "2.0.0",
    id: String(parsed.id || `proj-${Date.now()}`),
    name: String(parsed.name || "Migrated Project"),
    createdAt: String(parsed.createdAt || new Date().toISOString()),
    updatedAt: new Date().toISOString(),
    rootWidth: Number(parsed.rootWidth || 720),
    rootHeight: Number(parsed.rootHeight || 480),
    rootImageNodeId: String(parsed.rootImageNodeId),
    imageNodes: migratedImageNodes,
    pluginRefs: BUILTIN_PLUGINS.map((p) => ({ id: p.id, version: p.version, enabled: p.enabled })),
    exportSettings: {
      format: "png",
      target: "processed",
      quality: 0.92,
      scale: 1,
      preserveTransparency: true,
    },
  };

  return {
    project: migratedProject,
    report: {
      migratedFrom: String(parsed.formatVersion || "1.0.0"),
      preservedRegions: Object.keys(migratedImageNodes).length,
      preservedRasterNodes,
      removedVectorNodes,
      removedVectorTreeEntries,
      remappedPluginIds,
      notes: [
        removedVectorTreeEntries > 0
          ? `Removed ${removedVectorTreeEntries} legacy Vector Tree entries.`
          : "No legacy Vector Tree entries present.",
        removedVectorNodes > 0
          ? `Removed ${removedVectorNodes} obsolete vectorization graph nodes.`
          : "No obsolete vectorization graph nodes present.",
        `Preserved ${Object.keys(migratedImageNodes).length} image regions and ${preservedRasterNodes} raster processing nodes.`,
      ],
    },
  };
}

export const projectPersistence = {
  loadLocalProject(): { project: VForgeProject; report: MigrationReport | null } | null {
    try {
      const savedV2 = localStorage.getItem(STORAGE_KEY);
      if (savedV2) {
        return migrateProjectIfNeeded(JSON.parse(savedV2));
      }
      const savedLegacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (savedLegacy) {
        const res = migrateProjectIfNeeded(JSON.parse(savedLegacy));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(res.project));
        return res;
      }
      return null;
    } catch {
      return null;
    }
  },

  saveLocalProject(project: VForgeProject): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    } catch {
      // Ignore quota exceeded for large embedded rasters
    }
  },
};
