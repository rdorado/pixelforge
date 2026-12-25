import {
  DEFAULT_REGION_TRANSFORM,
  type BlendMode,
  type GraphEdge,
  type GraphNode,
  type ImageNode,
  type NormalizedRect,
  type ProcessingGraph,
  type VForgeProject,
} from "@shared/types/vectorforge";
import { BUILTIN_PLUGINS } from "@features/plugins/services/pluginRegistry";
import { extractRegionDataUrl } from "@features/raster/engine/rasterFilters";

import knightCastleUrl from "../../assets/images/knight_castle_illustration_1797351108212.jpg";
import mechanicalEmblemUrl from "../../assets/images/mechanical_emblem_badge_1797351109516.jpg";

export const SAMPLE_ARTWORKS = [
  {
    id: "knight-castle",
    label: "Knight & Castle Scene",
    url: knightCastleUrl,
    description: "Hierarchical image decomposition with branching Compositor & Filter DAGs",
  },
  {
    id: "summit-emblem",
    label: "Summit Dynamics Emblem",
    url: mechanicalEmblemUrl,
    description: "Crisp geometric emblem for edge detection, thresholding, and color grading",
  },
];

/**
 * Branching DAG demonstrating ComfyUI / Blender Compositor-style parallel branches
 * merged via Blend Images before final Sharpen & Output.
 */
export function createBranchingProcessingGraph(prefix: string): ProcessingGraph {
  const nodes: GraphNode[] = [
    { id: `${prefix}-n1`, pluginId: "io.image_input", label: "Image Input", position: { x: 24, y: 88 }, disabled: false, params: {} },
    { id: `${prefix}-n2`, pluginId: "color.contrast", label: "Contrast", position: { x: 248, y: 20 }, disabled: false, params: { contrast: 14 } },
    { id: `${prefix}-n3`, pluginId: "filter.gaussian_blur", label: "Gaussian Blur", position: { x: 472, y: 20 }, disabled: false, params: { radius: 1 } },
    { id: `${prefix}-n4`, pluginId: "filter.sobel", label: "Sobel Edges", position: { x: 248, y: 162 }, disabled: false, params: { sensitivity: 0.9 } },
    { id: `${prefix}-n5`, pluginId: "comp.blend", label: "Blend (Overlay)", position: { x: 696, y: 88 }, disabled: false, params: { mode: "overlay", opacity: 0.22 } },
    { id: `${prefix}-n6`, pluginId: "filter.sharpen", label: "Sharpen", position: { x: 920, y: 88 }, disabled: false, params: { amount: 0.35 } },
    { id: `${prefix}-n7`, pluginId: "io.image_output", label: "Image Output", position: { x: 1144, y: 88 }, disabled: false, params: {} },
  ];

  const edges: GraphEdge[] = [
    { id: `${prefix}-e1`, sourceNodeId: `${prefix}-n1`, sourcePortId: "image", targetNodeId: `${prefix}-n2`, targetPortId: "image", dataType: "IMAGE" },
    { id: `${prefix}-e2`, sourceNodeId: `${prefix}-n2`, sourcePortId: "image", targetNodeId: `${prefix}-n3`, targetPortId: "image", dataType: "IMAGE" },
    { id: `${prefix}-e3`, sourceNodeId: `${prefix}-n1`, sourcePortId: "image", targetNodeId: `${prefix}-n4`, targetPortId: "image", dataType: "IMAGE" },
    { id: `${prefix}-e4`, sourceNodeId: `${prefix}-n3`, sourcePortId: "image", targetNodeId: `${prefix}-n5`, targetPortId: "base", dataType: "IMAGE" },
    { id: `${prefix}-e5`, sourceNodeId: `${prefix}-n4`, sourcePortId: "image", targetNodeId: `${prefix}-n5`, targetPortId: "top", dataType: "IMAGE" },
    { id: `${prefix}-e6`, sourceNodeId: `${prefix}-n5`, sourcePortId: "image", targetNodeId: `${prefix}-n6`, targetPortId: "image", dataType: "IMAGE" },
    { id: `${prefix}-e7`, sourceNodeId: `${prefix}-n6`, sourcePortId: "image", targetNodeId: `${prefix}-n7`, targetPortId: "image", dataType: "IMAGE" },
  ];

  return {
    id: `graph-${prefix}`,
    nodes,
    edges,
    groups: [
      {
        id: `${prefix}-grp-detail`,
        label: "Clarity Branch",
        color: "#3B82F6",
        nodeIds: [`${prefix}-n2`, `${prefix}-n3`],
      },
    ],
  };
}

export function createStandardProcessingGraph(prefix: string): ProcessingGraph {
  const nodes: GraphNode[] = [
    { id: `${prefix}-n1`, pluginId: "io.region_input", label: "Region Input", position: { x: 24, y: 74 }, disabled: false, params: {} },
    { id: `${prefix}-n2`, pluginId: "color.levels", label: "Levels", position: { x: 248, y: 74 }, disabled: false, params: { blackPoint: 6, whitePoint: 248, gamma: 1.0 } },
    { id: `${prefix}-n3`, pluginId: "color.vibrance", label: "Vibrance", position: { x: 472, y: 74 }, disabled: false, params: { amount: 18 } },
    { id: `${prefix}-n4`, pluginId: "filter.denoise", label: "Denoise", position: { x: 696, y: 74 }, disabled: false, params: { strength: 0.75 } },
    { id: `${prefix}-n5`, pluginId: "io.image_output", label: "Image Output", position: { x: 920, y: 74 }, disabled: false, params: {} },
  ];

  const edges: GraphEdge[] = [
    { id: `${prefix}-e1`, sourceNodeId: `${prefix}-n1`, sourcePortId: "image", targetNodeId: `${prefix}-n2`, targetPortId: "image", dataType: "IMAGE" },
    { id: `${prefix}-e2`, sourceNodeId: `${prefix}-n2`, sourcePortId: "image", targetNodeId: `${prefix}-n3`, targetPortId: "image", dataType: "IMAGE" },
    { id: `${prefix}-e3`, sourceNodeId: `${prefix}-n3`, sourcePortId: "image", targetNodeId: `${prefix}-n4`, targetPortId: "image", dataType: "IMAGE" },
    { id: `${prefix}-e4`, sourceNodeId: `${prefix}-n4`, sourcePortId: "image", targetNodeId: `${prefix}-n5`, targetPortId: "image", dataType: "IMAGE" },
  ];

  return { id: `graph-${prefix}`, nodes, edges, groups: [] };
}

export async function createDefaultKnightProject(): Promise<VForgeProject> {
  const rootUrl = SAMPLE_ARTWORKS[0].url;
  const specs: Array<{
    id: string;
    name: string;
    parentId: string | null;
    childrenIds: string[];
    bounds: NormalizedRect;
    tags: string[];
    blendMode?: BlendMode;
    branching?: boolean;
  }> = [
    { id: "img-root", name: "Original Image", parentId: null, childrenIds: ["img-char", "img-bg"], bounds: { x: 0, y: 0, width: 1, height: 1 }, tags: ["master", "composite"], branching: true },
    { id: "img-char", name: "Character", parentId: "img-root", childrenIds: ["img-head", "img-sword", "img-body"], bounds: { x: 0.06, y: 0.05, width: 0.48, height: 0.88 }, tags: ["foreground", "hero"] },
    { id: "img-head", name: "Helmet & Plume", parentId: "img-char", childrenIds: [], bounds: { x: 0.17, y: 0.11, width: 0.17, height: 0.21 }, tags: ["head", "detail"] },
    { id: "img-sword", name: "Sword", parentId: "img-char", childrenIds: [], bounds: { x: 0.26, y: 0.05, width: 0.17, height: 0.86 }, tags: ["weapon", "hard-edge"] },
    { id: "img-body", name: "Armor & Cloak", parentId: "img-char", childrenIds: [], bounds: { x: 0.07, y: 0.28, width: 0.45, height: 0.62 }, tags: ["armor", "cape"] },
    { id: "img-bg", name: "Background", parentId: "img-root", childrenIds: ["img-castle", "img-trees"], bounds: { x: 0.52, y: 0.04, width: 0.47, height: 0.94 }, tags: ["environment"] },
    { id: "img-castle", name: "Castle", parentId: "img-bg", childrenIds: [], bounds: { x: 0.61, y: 0.05, width: 0.34, height: 0.66 }, tags: ["architecture"] },
    { id: "img-trees", name: "Trees", parentId: "img-bg", childrenIds: [], bounds: { x: 0.53, y: 0.46, width: 0.46, height: 0.52 }, tags: ["foliage"] },
  ];

  const imageNodes: Record<string, ImageNode> = {};
  const extracted = await Promise.all(
    specs.map(async (s) => {
      const res = await extractRegionDataUrl(rootUrl, s.bounds, s.id === "img-root" ? 720 : 480);
      return { spec: s, res };
    })
  );

  for (const { spec, res } of extracted) {
    imageNodes[spec.id] = {
      id: spec.id,
      name: spec.name,
      parentId: spec.parentId,
      childrenIds: spec.childrenIds,
      bounds: spec.bounds,
      transform: { ...DEFAULT_REGION_TRANSFORM },
      blendMode: spec.blendMode || "normal",
      sourceImageUrl: res.dataUrl,
      graph: spec.branching
        ? createBranchingProcessingGraph(spec.id)
        : createStandardProcessingGraph(spec.id),
      metadata: {
        tags: spec.tags,
        notes: `${spec.name} region (${res.width}×${res.height}px)`,
        detectedCategory: spec.tags[0],
      },
      history: [
        {
          id: `hist-${spec.id}-init`,
          timestamp: new Date().toISOString(),
          action: "Region Initialized",
          detail: `Created non-destructive bounds (${Math.round(spec.bounds.width * 100)}% × ${Math.round(spec.bounds.height * 100)}%)`,
        },
      ],
      visible: true,
      locked: false,
      opacity: 1,
      expanded: true,
    };
  }

  return {
    formatVersion: "2.0.0",
    id: "proj-knight-castle",
    name: "Knight & Castle Composition",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    rootWidth: extracted[0].res.width,
    rootHeight: extracted[0].res.height,
    rootImageNodeId: "img-root",
    imageNodes,
    pluginRefs: BUILTIN_PLUGINS.map((p) => ({ id: p.id, version: p.version, enabled: p.enabled })),
    exportSettings: {
      format: "png",
      target: "processed",
      quality: 0.92,
      scale: 1,
      preserveTransparency: true,
    },
  };
}

export async function createSingleImageProject(
  title: string,
  sourceUrl: string
): Promise<VForgeProject> {
  const rootRes = await extractRegionDataUrl(sourceUrl, { x: 0, y: 0, width: 1, height: 1 }, 720);
  const rootId = "img-root";

  return {
    formatVersion: "2.0.0",
    id: `proj-${Date.now()}`,
    name: title,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    rootWidth: rootRes.width,
    rootHeight: rootRes.height,
    rootImageNodeId: rootId,
    imageNodes: {
      [rootId]: {
        id: rootId,
        name: "Original Image",
        parentId: null,
        childrenIds: [],
        bounds: { x: 0, y: 0, width: 1, height: 1 },
        transform: { ...DEFAULT_REGION_TRANSFORM },
        blendMode: "normal",
        sourceImageUrl: rootRes.dataUrl,
        graph: createBranchingProcessingGraph(rootId),
        metadata: {
          tags: ["root", "imported"],
          notes: `Imported raster (${rootRes.width}×${rootRes.height}px)`,
        },
        history: [
          {
            id: `hist-${Date.now()}`,
            timestamp: new Date().toISOString(),
            action: "Imported Raster",
            detail: `Loaded ${title} (${rootRes.width}×${rootRes.height}px)`,
          },
        ],
        visible: true,
        locked: false,
        opacity: 1,
        expanded: true,
      },
    },
    pluginRefs: BUILTIN_PLUGINS.map((p) => ({ id: p.id, version: p.version, enabled: p.enabled })),
    exportSettings: {
      format: "png",
      target: "processed",
      quality: 0.92,
      scale: 1,
      preserveTransparency: true,
    },
  };
}

export function createBlankProject(
  title = "Untitled Composition",
  width = 720,
  height = 480
): VForgeProject {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#1e293b");
    grad.addColorStop(1, "#0f172a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(148,163,184,0.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, width - 48, height - 48);
  }
  const blankDataUrl = canvas.toDataURL("image/png");
  const rootId = "img-root";

  return {
    formatVersion: "2.0.0",
    id: `proj-new-${Date.now()}`,
    name: title,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    rootWidth: width,
    rootHeight: height,
    rootImageNodeId: rootId,
    imageNodes: {
      [rootId]: {
        id: rootId,
        name: "Base Canvas",
        parentId: null,
        childrenIds: [],
        bounds: { x: 0, y: 0, width: 1, height: 1 },
        transform: { ...DEFAULT_REGION_TRANSFORM },
        blendMode: "normal",
        sourceImageUrl: blankDataUrl,
        graph: createBranchingProcessingGraph(rootId),
        metadata: { tags: ["blank", "new"], notes: `Blank studio canvas (${width}×${height}px)` },
        history: [
          {
            id: `hist-${Date.now()}`,
            timestamp: new Date().toISOString(),
            action: "New Project Created",
            detail: `Initialized blank ${width}×${height}px workspace`,
          },
        ],
        visible: true,
        locked: false,
        opacity: 1,
        expanded: true,
      },
    },
    pluginRefs: BUILTIN_PLUGINS.map((p) => ({ id: p.id, version: p.version, enabled: p.enabled })),
    exportSettings: {
      format: "png",
      target: "processed",
      quality: 0.92,
      scale: 1,
      preserveTransparency: true,
    },
  };
}
