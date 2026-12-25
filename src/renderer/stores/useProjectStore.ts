import { create } from "zustand";
import {
  DEFAULT_REGION_TRANSFORM,
  type BlendMode,
  type ExportSettings,
  type GraphEdge,
  type GraphExecutionSnapshot,
  type GraphNode,
  type GraphNodeGroup,
  type ImageNode,
  type MigrationReport,
  type NormalizedRect,
  type ParamValue,
  type VForgeProject,
} from "@shared/types/vectorforge";
import {
  SAMPLE_ARTWORKS,
  createBlankProject,
  createDefaultKnightProject,
  createSingleImageProject,
  createStandardProcessingGraph,
} from "@renderer/data/defaultProject";
import { clearGraphCache, executeImageNodeGraph } from "@features/graph/engine/graphExecutor";
import { canConnectPorts, wouldCreateCycle } from "@features/plugins/services/pluginRegistry";
import { extractRegionDataUrl } from "@features/raster/engine/rasterFilters";
import {
  migrateProjectIfNeeded,
  projectPersistence,
} from "@features/project/services/projectPersistence";
import { platformBridge } from "@shared/lib/platformBridge";
import { usePluginStore } from "./usePluginStore";
import { useWorkspaceStore } from "./useWorkspaceStore";
import type { AIWorkflowPlan } from "@features/ai/services/aiClient";

const MAX_HISTORY = 40;

interface ProjectStoreState {
  project: VForgeProject | null;
  snapshots: Record<string, GraphExecutionSnapshot>;
  past: VForgeProject[];
  future: VForgeProject[];
  lastMigrationReport: MigrationReport | null;

  bootProject: () => Promise<void>;
  createNewProject: () => Promise<void>;
  closeActiveProject: () => Promise<void>;
  selectSample: (sampleId: string) => Promise<void>;
  importImageFromDataUrl: (title: string, dataUrl: string) => Promise<void>;
  importProjectJson: (rawJson: string) => Promise<MigrationReport | null>;

  undo: () => Promise<void>;
  redo: () => Promise<void>;
  clearMigrationReport: () => void;

  runGraphForNode: (nodeId: string, forceRecompute?: boolean) => Promise<void>;
  createChildRegion: (parentId: string, bounds: NormalizedRect, name?: string) => Promise<void>;
  quickSubdivideNode: (parentId: string) => Promise<void>;
  duplicateImageNode: (nodeId: string) => void;
  reorderImageNode: (nodeId: string, direction: "up" | "down") => void;
  updateImageNodeBounds: (nodeId: string, bounds: NormalizedRect) => Promise<void>;
  updateImageNodeAppearance: (
    nodeId: string,
    patch: Partial<Pick<ImageNode, "opacity" | "blendMode" | "locked" | "visible">>
  ) => void;
  mergeChildIntoParent: (childId: string) => void;
  deleteImageNode: (nodeId: string) => void;
  renameImageNode: (nodeId: string, nextName: string) => void;
  toggleNodeVisibility: (nodeId: string) => void;
  toggleNodeExpand: (nodeId: string) => void;
  updateExportSettings: (patch: Partial<ExportSettings>) => void;

  updateGraphNodeParam: (
    imageNodeId: string,
    graphNodeId: string,
    key: string,
    value: ParamValue
  ) => void;
  renameGraphNode: (imageNodeId: string, graphNodeId: string, label: string) => void;
  moveGraphNode: (imageNodeId: string, graphNodeId: string, x: number, y: number) => void;
  moveGraphNodesBatch: (
    imageNodeId: string,
    moves: Array<{ id: string; x: number; y: number }>
  ) => void;
  addGraphNode: (imageNodeId: string, pluginId: string, position?: { x: number; y: number }) => void;
  toggleDisableGraphNode: (imageNodeId: string, graphNodeId: string) => void;
  toggleBypassGraphNode: (imageNodeId: string, graphNodeId: string) => void;
  duplicateGraphNode: (imageNodeId: string, graphNodeId: string) => void;
  deleteGraphNodes: (imageNodeId: string, graphNodeIds: string[]) => void;
  groupGraphNodes: (imageNodeId: string, nodeIds: string[], label?: string) => void;
  ungroupGraphNode: (imageNodeId: string, groupId: string) => void;
  pasteGraphNodes: (imageNodeId: string, nodes: GraphNode[], edges: GraphEdge[]) => void;
  connectEdge: (
    imageNodeId: string,
    edge: Omit<GraphEdge, "id">
  ) => { ok: boolean; reason?: string };
  deleteEdge: (imageNodeId: string, edgeId: string) => void;
  triggerMagicWand: (imageNodeId: string, normX: number, normY: number) => void;
  applyAIWorkflowPlan: (imageNodeId: string, plan: AIWorkflowPlan) => Promise<void>;
}

function persist(proj: VForgeProject) {
  projectPersistence.saveLocalProject(proj);
}

function pushHistory(
  state: ProjectStoreState,
  nextProj: VForgeProject
): Pick<ProjectStoreState, "project" | "past" | "future"> {
  const past = state.project ? [...state.past.slice(-(MAX_HISTORY - 1)), state.project] : state.past;
  persist(nextProj);
  return { project: nextProj, past, future: [] };
}

export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  project: null,
  snapshots: {},
  past: [],
  future: [],
  lastMigrationReport: null,

  clearMigrationReport: () => set({ lastMigrationReport: null }),

  runGraphForNode: async (nodeId, forceRecompute = false) => {
    const proj = get().project;
    if (!proj) return;
    const node = proj.imageNodes[nodeId];
    if (!node) return;
    const plugins = usePluginStore.getState().plugins;
    const targetNodeId = useWorkspaceStore.getState().selectedGraphNodeId || undefined;
    const snap = await executeImageNodeGraph(node, plugins, {
      forceRecompute,
      targetNodeId:
        useWorkspaceStore.getState().viewMode === "selected-node" ? targetNodeId : undefined,
    });
    if (!snap) return; // Aborted / superseded by newer run
    set((state) => ({ snapshots: { ...state.snapshots, [nodeId]: snap } }));
  },

  undo: async () => {
    const { past, project, future } = get();
    if (!past.length || !project) return;
    const prev = past[past.length - 1];
    persist(prev);
    set({
      project: prev,
      past: past.slice(0, -1),
      future: [project, ...future.slice(0, MAX_HISTORY - 1)],
    });
    const activeId = useWorkspaceStore.getState().selectedImageNodeId;
    await get().runGraphForNode(prev.imageNodes[activeId] ? activeId : prev.rootImageNodeId);
    useWorkspaceStore.getState().notify("Undo");
  },

  redo: async () => {
    const { past, project, future } = get();
    if (!future.length || !project) return;
    const next = future[0];
    persist(next);
    set({
      project: next,
      past: [...past.slice(-(MAX_HISTORY - 1)), project],
      future: future.slice(1),
    });
    const activeId = useWorkspaceStore.getState().selectedImageNodeId;
    await get().runGraphForNode(next.imageNodes[activeId] ? activeId : next.rootImageNodeId);
    useWorkspaceStore.getState().notify("Redo");
  },

  bootProject: async () => {
    try {
      await usePluginStore.getState().discoverDesktopPlugins();
    } catch (err) {
      console.warn("Plugin discovery skipped during boot:", err);
    }

    let initial: VForgeProject;
    let report: MigrationReport | null = null;
    let recovered = false;
    try {
      const saved = projectPersistence.loadLocalProject();
      if (saved) {
        initial = saved.project;
        report = saved.report;
      } else {
        initial = await createDefaultKnightProject();
      }
    } catch (err) {
      console.warn("Default sample load failed, booting blank workspace:", err);
      initial = createBlankProject("Untitled Composition");
      recovered = true;
    }

    clearGraphCache();
    set({ project: initial, snapshots: {}, past: [], future: [], lastMigrationReport: report });

    const ws = useWorkspaceStore.getState();
    ws.setSelectedImageNodeId(initial.rootImageNodeId);
    const rootNodes = initial.imageNodes[initial.rootImageNodeId]?.graph.nodes || [];
    ws.setSelectedGraphNodeId(rootNodes[4]?.id || rootNodes[0]?.id || null);

    for (const id of Object.keys(initial.imageNodes)) {
      try {
        await get().runGraphForNode(id, true);
      } catch (err) {
        console.warn(`Initial graph execution failed for ${id}:`, err);
      }
    }

    if (report) {
      ws.notify(`Migrated legacy project (${report.removedVectorNodes} vector nodes removed)`);
    } else if (recovered) {
      ws.notify("Opened blank workspace (sample assets could not be preloaded)");
    }
  },

  createNewProject: async () => {
    clearGraphCache();
    const blank = createBlankProject("Untitled Composition");
    set({ snapshots: {}, project: blank, past: [], future: [], lastMigrationReport: null });
    persist(blank);
    const ws = useWorkspaceStore.getState();
    ws.setSelectedImageNodeId(blank.rootImageNodeId);
    const rootNodes = blank.imageNodes[blank.rootImageNodeId]?.graph.nodes || [];
    ws.setSelectedGraphNodeId(rootNodes[0]?.id || null);
    await get().runGraphForNode(blank.rootImageNodeId, true);
    ws.notify("Created new composition");
  },

  closeActiveProject: async () => {
    const closedNative = await platformBridge.closeWindow();
    if (closedNative) return;
    await get().createNewProject();
  },

  selectSample: async (sampleId) => {
    clearGraphCache();
    set({ snapshots: {}, past: [], future: [], lastMigrationReport: null });
    const nextProj =
      sampleId === "knight-castle"
        ? await createDefaultKnightProject()
        : await createSingleImageProject(
            (SAMPLE_ARTWORKS.find((s) => s.id === sampleId) || SAMPLE_ARTWORKS[1]).label,
            (SAMPLE_ARTWORKS.find((s) => s.id === sampleId) || SAMPLE_ARTWORKS[1]).url
          );
    persist(nextProj);
    set({ project: nextProj });
    const ws = useWorkspaceStore.getState();
    ws.setSelectedImageNodeId(nextProj.rootImageNodeId);
    const firstNodes = nextProj.imageNodes[nextProj.rootImageNodeId]?.graph.nodes || [];
    ws.setSelectedGraphNodeId(firstNodes[4]?.id || firstNodes[0]?.id || null);
    for (const id of Object.keys(nextProj.imageNodes)) {
      await get().runGraphForNode(id, true);
    }
    ws.notify(`Loaded sample: ${nextProj.name}`);
  },

  importImageFromDataUrl: async (title, dataUrl) => {
    clearGraphCache();
    set({ snapshots: {}, past: [], future: [], lastMigrationReport: null });
    const nextProj = await createSingleImageProject(title, dataUrl);
    persist(nextProj);
    set({ project: nextProj });
    const ws = useWorkspaceStore.getState();
    ws.setSelectedImageNodeId(nextProj.rootImageNodeId);
    await get().runGraphForNode(nextProj.rootImageNodeId, true);
    ws.notify(`Imported ${title}`);
  },

  importProjectJson: async (rawJson) => {
    const parsed = JSON.parse(rawJson) as unknown;
    const { project: migrated, report } = migrateProjectIfNeeded(parsed);
    clearGraphCache();
    set({ snapshots: {}, project: migrated, past: [], future: [], lastMigrationReport: report });
    persist(migrated);
    useWorkspaceStore.getState().setSelectedImageNodeId(migrated.rootImageNodeId);
    for (const id of Object.keys(migrated.imageNodes)) {
      await get().runGraphForNode(id, true);
    }
    useWorkspaceStore
      .getState()
      .notify(
        report
          ? `Opened & migrated ${migrated.name} (${report.removedVectorNodes} vector nodes stripped)`
          : `Opened ${migrated.name}`
      );
    return report;
  },

  createChildRegion: async (parentId, bounds, name) => {
    const proj = get().project;
    if (!proj) return;
    const parent = proj.imageNodes[parentId];
    const rootNode = proj.imageNodes[proj.rootImageNodeId];
    if (!parent || !rootNode) return;

    const extracted = await extractRegionDataUrl(rootNode.sourceImageUrl, bounds, 480);
    const suffix = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 4)}`;
    const imgId = `img-${suffix}`;
    const regionName = name || `${parent.name} Sub ${parent.childrenIds.length + 1}`;

    const newImgNode: ImageNode = {
      id: imgId,
      name: regionName,
      parentId,
      childrenIds: [],
      bounds,
      transform: { ...DEFAULT_REGION_TRANSFORM },
      blendMode: "normal",
      sourceImageUrl: extracted.dataUrl,
      graph: createStandardProcessingGraph(imgId),
      metadata: { tags: ["subregion"], notes: `Subdivided from ${parent.name}` },
      history: [
        {
          id: `h-${suffix}`,
          timestamp: new Date().toISOString(),
          action: "Region Created",
          detail: `Subdivided from ${parent.name}`,
        },
      ],
      visible: true,
      locked: false,
      opacity: 1,
      expanded: true,
    };

    set((state) => {
      if (!state.project) return state;
      const pImg = state.project.imageNodes[parentId];
      const nextProj: VForgeProject = {
        ...state.project,
        updatedAt: new Date().toISOString(),
        imageNodes: {
          ...state.project.imageNodes,
          [parentId]: { ...pImg, expanded: true, childrenIds: [...pImg.childrenIds, imgId] },
          [imgId]: newImgNode,
        },
      };
      return pushHistory(state, nextProj);
    });

    await get().runGraphForNode(imgId, true);
    const ws = useWorkspaceStore.getState();
    ws.setSelectedImageNodeId(imgId);
    ws.setActiveTool("select");
    ws.notify(`Created child region "${regionName}"`);
  },

  quickSubdivideNode: async (parentId) => {
    const parent = get().project?.imageNodes[parentId];
    if (!parent) return;
    await get().createChildRegion(parentId, {
      x: parent.bounds.x + parent.bounds.width * 0.15,
      y: parent.bounds.y + parent.bounds.height * 0.15,
      width: Math.max(0.1, parent.bounds.width * 0.7),
      height: Math.max(0.1, parent.bounds.height * 0.7),
    });
  },

  duplicateImageNode: (nodeId) => {
    const proj = get().project;
    if (!proj) return;
    const target = proj.imageNodes[nodeId];
    if (!target || !target.parentId) return;
    const parentId = target.parentId;
    const suffix = Date.now().toString(36).slice(-4);
    const dupId = `img-dup-${suffix}`;

    const idMap = new Map<string, string>();
    const dupNodes: GraphNode[] = target.graph.nodes.map((n) => {
      const nid = `${dupId}-${n.id.split("-").pop() || Math.random().toString(36).slice(2, 5)}`;
      idMap.set(n.id, nid);
      return { ...n, id: nid, params: { ...n.params } };
    });
    const dupEdges: GraphEdge[] = target.graph.edges
      .filter((e) => idMap.has(e.sourceNodeId) && idMap.has(e.targetNodeId))
      .map((e, i) => ({
        ...e,
        id: `${dupId}-e-${i}`,
        sourceNodeId: idMap.get(e.sourceNodeId)!,
        targetNodeId: idMap.get(e.targetNodeId)!,
      }));

    const dup: ImageNode = {
      ...target,
      id: dupId,
      name: `${target.name} Copy`,
      childrenIds: [],
      graph: { id: `graph-${dupId}`, nodes: dupNodes, edges: dupEdges, groups: [] },
      history: [
        {
          id: `h-dup-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: "Region Duplicated",
          detail: `Duplicated from "${target.name}"`,
        },
        ...target.history,
      ],
    };

    set((state) => {
      if (!state.project) return state;
      const parent = state.project.imageNodes[parentId];
      if (!parent) return state;
      const nextProj: VForgeProject = {
        ...state.project,
        updatedAt: new Date().toISOString(),
        imageNodes: {
          ...state.project.imageNodes,
          [parentId]: { ...parent, childrenIds: [...parent.childrenIds, dupId] },
          [dupId]: dup,
        },
      };
      return pushHistory(state, nextProj);
    });
    useWorkspaceStore.getState().setSelectedImageNodeId(dupId);
    void get().runGraphForNode(dupId, true);
    useWorkspaceStore.getState().notify(`Duplicated "${target.name}"`);
  },

  reorderImageNode: (nodeId, direction) =>
    set((state) => {
      if (!state.project) return state;
      const target = state.project.imageNodes[nodeId];
      if (!target || !target.parentId) return state;
      const parent = state.project.imageNodes[target.parentId];
      if (!parent) return state;
      const list = [...parent.childrenIds];
      const idx = list.indexOf(nodeId);
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (idx === -1 || swapIdx < 0 || swapIdx >= list.length) return state;
      [list[idx], list[swapIdx]] = [list[swapIdx], list[idx]];
      const nextProj: VForgeProject = {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [parent.id]: { ...parent, childrenIds: list },
        },
      };
      return pushHistory(state, nextProj);
    }),

  updateImageNodeBounds: async (nodeId, bounds) => {
    const proj = get().project;
    if (!proj) return;
    const target = proj.imageNodes[nodeId];
    const rootNode = proj.imageNodes[proj.rootImageNodeId];
    if (!target || !rootNode || target.id === rootNode.id || target.locked) return;

    const clamped: NormalizedRect = {
      x: Math.max(0, Math.min(0.97, bounds.x)),
      y: Math.max(0, Math.min(0.97, bounds.y)),
      width: Math.max(0.03, Math.min(1 - Math.max(0, bounds.x), bounds.width)),
      height: Math.max(0.03, Math.min(1 - Math.max(0, bounds.y), bounds.height)),
    };
    const extracted = await extractRegionDataUrl(rootNode.sourceImageUrl, clamped, 480);

    set((state) => {
      if (!state.project || !state.project.imageNodes[nodeId]) return state;
      const cur = state.project.imageNodes[nodeId];
      const nextProj: VForgeProject = {
        ...state.project,
        updatedAt: new Date().toISOString(),
        imageNodes: {
          ...state.project.imageNodes,
          [nodeId]: {
            ...cur,
            bounds: clamped,
            sourceImageUrl: extracted.dataUrl,
            metadata: {
              ...cur.metadata,
              notes: `${cur.name} region (${extracted.width}×${extracted.height}px)`,
            },
            history: [
              {
                id: `h-resize-${Date.now()}`,
                timestamp: new Date().toISOString(),
                action: "Region Resized",
                detail: `Adjusted bounds (${Math.round(clamped.width * 100)}% × ${Math.round(clamped.height * 100)}%)`,
              },
              ...cur.history,
            ],
          },
        },
      };
      return pushHistory(state, nextProj);
    });

    await get().runGraphForNode(nodeId, true);
  },

  updateImageNodeAppearance: (nodeId, patch) =>
    set((state) => {
      if (!state.project || !state.project.imageNodes[nodeId]) return state;
      const cur = state.project.imageNodes[nodeId];
      const nextProj: VForgeProject = {
        ...state.project,
        updatedAt: new Date().toISOString(),
        imageNodes: {
          ...state.project.imageNodes,
          [nodeId]: { ...cur, ...patch },
        },
      };
      return pushHistory(state, nextProj);
    }),

  mergeChildIntoParent: (childId) => {
    const proj = get().project;
    if (!proj) return;
    const child = proj.imageNodes[childId];
    if (!child || !child.parentId) return;
    const parent = proj.imageNodes[child.parentId];
    if (!parent) return;

    set((state) => {
      if (!state.project) return state;
      const nextImg = { ...state.project.imageNodes };
      for (const gcid of child.childrenIds) {
        if (nextImg[gcid]) nextImg[gcid] = { ...nextImg[gcid], parentId: parent.id };
      }
      nextImg[parent.id] = {
        ...parent,
        childrenIds: [...parent.childrenIds.filter((id) => id !== childId), ...child.childrenIds],
        history: [
          {
            id: `h-merge-${Date.now()}`,
            timestamp: new Date().toISOString(),
            action: "Merged Child Region",
            detail: `Collapsed "${child.name}" back into "${parent.name}"`,
          },
          ...parent.history,
        ],
      };
      delete nextImg[childId];
      const nextProj: VForgeProject = { ...state.project, imageNodes: nextImg };
      return pushHistory(state, nextProj);
    });
    clearGraphCache(childId);
    useWorkspaceStore.getState().setSelectedImageNodeId(parent.id);
    useWorkspaceStore.getState().notify(`Merged "${child.name}" into "${parent.name}"`);
  },

  deleteImageNode: (nodeId) => {
    const proj = get().project;
    if (!proj) return;
    const target = proj.imageNodes[nodeId];
    if (!target || !target.parentId) return;
    const parentId = target.parentId;

    set((state) => {
      if (!state.project) return state;
      const nextImg = { ...state.project.imageNodes };
      const removeRec = (id: string) => {
        const n = nextImg[id];
        if (!n) return;
        for (const cid of n.childrenIds) removeRec(cid);
        clearGraphCache(id);
        delete nextImg[id];
      };
      removeRec(nodeId);
      if (nextImg[parentId]) {
        nextImg[parentId] = {
          ...nextImg[parentId],
          childrenIds: nextImg[parentId].childrenIds.filter((id) => id !== nodeId),
        };
      }
      return pushHistory(state, { ...state.project, imageNodes: nextImg });
    });

    const ws = useWorkspaceStore.getState();
    if (ws.selectedImageNodeId === nodeId) ws.setSelectedImageNodeId(parentId);
    ws.notify(`Removed region "${target.name}"`);
  },

  renameImageNode: (nodeId, nextName) =>
    set((state) => {
      if (!state.project || !state.project.imageNodes[nodeId]) return state;
      const node = state.project.imageNodes[nodeId];
      return pushHistory(state, {
        ...state.project,
        imageNodes: { ...state.project.imageNodes, [nodeId]: { ...node, name: nextName } },
      });
    }),

  toggleNodeVisibility: (nodeId) =>
    set((state) => {
      if (!state.project || !state.project.imageNodes[nodeId]) return state;
      const node = state.project.imageNodes[nodeId];
      return pushHistory(state, {
        ...state.project,
        imageNodes: { ...state.project.imageNodes, [nodeId]: { ...node, visible: !node.visible } },
      });
    }),

  toggleNodeExpand: (nodeId) =>
    set((state) => {
      if (!state.project || !state.project.imageNodes[nodeId]) return state;
      const node = state.project.imageNodes[nodeId];
      return {
        project: {
          ...state.project,
          imageNodes: { ...state.project.imageNodes, [nodeId]: { ...node, expanded: !node.expanded } },
        },
      };
    }),

  updateExportSettings: (patch) =>
    set((state) => {
      if (!state.project) return state;
      const nextProj = {
        ...state.project,
        exportSettings: { ...state.project.exportSettings, ...patch },
      };
      persist(nextProj);
      return { project: nextProj };
    }),

  updateGraphNodeParam: (imageNodeId, graphNodeId, key, value) => {
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      const nextProj = {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: {
              ...node.graph,
              nodes: node.graph.nodes.map((gn) =>
                gn.id === graphNodeId ? { ...gn, params: { ...gn.params, [key]: value } } : gn
              ),
            },
          },
        },
      };
      persist(nextProj);
      return { project: nextProj };
    });
    void get().runGraphForNode(imageNodeId);
  },

  renameGraphNode: (imageNodeId, graphNodeId, label) =>
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: {
              ...node.graph,
              nodes: node.graph.nodes.map((gn) =>
                gn.id === graphNodeId ? { ...gn, label: label.trim() || gn.label } : gn
              ),
            },
          },
        },
      });
    }),

  moveGraphNode: (imageNodeId, graphNodeId, x, y) =>
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      return {
        project: {
          ...state.project,
          imageNodes: {
            ...state.project.imageNodes,
            [imageNodeId]: {
              ...node,
              graph: {
                ...node.graph,
                nodes: node.graph.nodes.map((gn) =>
                  gn.id === graphNodeId ? { ...gn, position: { x, y } } : gn
                ),
              },
            },
          },
        },
      };
    }),

  moveGraphNodesBatch: (imageNodeId, moves) =>
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const moveMap = new Map(moves.map((m) => [m.id, m]));
      const node = state.project.imageNodes[imageNodeId];
      return {
        project: {
          ...state.project,
          imageNodes: {
            ...state.project.imageNodes,
            [imageNodeId]: {
              ...node,
              graph: {
                ...node.graph,
                nodes: node.graph.nodes.map((gn) => {
                  const mv = moveMap.get(gn.id);
                  return mv ? { ...gn, position: { x: mv.x, y: mv.y } } : gn;
                }),
              },
            },
          },
        },
      };
    }),

  addGraphNode: (imageNodeId, pluginId, explicitPos) => {
    const allPlugins = usePluginStore.getState().plugins;
    const plugin = allPlugins[pluginId];
    if (!plugin) return;
    const params: Record<string, ParamValue> = {};
    for (const pr of plugin.parameters) params[pr.key] = pr.defaultValue;
    const suffix = `${Date.now().toString(36).slice(-4)}-${Math.random().toString(36).slice(2, 5)}`;
    const newId = `${imageNodeId}-gn-${suffix}`;

    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      const existingNodes = node.graph.nodes;
      const maxX = existingNodes.reduce((m, n) => Math.max(m, n.position.x), 24);
      const insertPos = explicitPos || { x: maxX + 180, y: 88 };

      const newNode: GraphNode = {
        id: newId,
        pluginId,
        label: plugin.name,
        position: insertPos,
        disabled: false,
        bypassed: false,
        params,
      };

      const nextProj: VForgeProject = {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: { ...node.graph, nodes: [...existingNodes, newNode] },
            history: [
              {
                id: `h-${Date.now()}`,
                timestamp: new Date().toISOString(),
                action: "Added Node",
                detail: `Added ${plugin.name} (${plugin.category})`,
              },
              ...node.history,
            ],
          },
        },
      };
      return pushHistory(state, nextProj);
    });

    useWorkspaceStore.getState().setSelectedGraphNodeId(newId);
    void get().runGraphForNode(imageNodeId);
  },

  toggleDisableGraphNode: (imageNodeId, graphNodeId) => {
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: {
              ...node.graph,
              nodes: node.graph.nodes.map((gn) =>
                gn.id === graphNodeId ? { ...gn, disabled: !gn.disabled } : gn
              ),
            },
          },
        },
      });
    });
    void get().runGraphForNode(imageNodeId);
  },

  toggleBypassGraphNode: (imageNodeId, graphNodeId) => {
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: {
              ...node.graph,
              nodes: node.graph.nodes.map((gn) =>
                gn.id === graphNodeId ? { ...gn, bypassed: !gn.bypassed } : gn
              ),
            },
          },
        },
      });
    });
    void get().runGraphForNode(imageNodeId);
  },

  duplicateGraphNode: (imageNodeId, graphNodeId) => {
    let dupId = "";
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      const orig = node.graph.nodes.find((n) => n.id === graphNodeId);
      if (!orig) return state;
      dupId = `${graphNodeId}-dup-${Date.now().toString(36).slice(-3)}`;
      const dup: GraphNode = {
        ...orig,
        id: dupId,
        label: `${orig.label} Copy`,
        position: { x: orig.position.x + 34, y: orig.position.y + 44 },
        params: { ...orig.params },
      };
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: { ...node, graph: { ...node.graph, nodes: [...node.graph.nodes, dup] } },
        },
      });
    });
    if (dupId) useWorkspaceStore.getState().setSelectedGraphNodeId(dupId);
    void get().runGraphForNode(imageNodeId);
  },

  deleteGraphNodes: (imageNodeId, graphNodeIds) => {
    const idSet = new Set(graphNodeIds);
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      const keptNodes = node.graph.nodes.filter(
        (gn) => !idSet.has(gn.id) || gn.pluginId === "io.image_input" || gn.pluginId === "io.region_input"
      );
      const keptIds = new Set(keptNodes.map((n) => n.id));
      const keptEdges = node.graph.edges.filter(
        (e) => keptIds.has(e.sourceNodeId) && keptIds.has(e.targetNodeId)
      );
      const keptGroups = (node.graph.groups || [])
        .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => keptIds.has(id)) }))
        .filter((g) => g.nodeIds.length > 0);
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: { ...node.graph, nodes: keptNodes, edges: keptEdges, groups: keptGroups },
          },
        },
      });
    });
    void get().runGraphForNode(imageNodeId);
  },

  groupGraphNodes: (imageNodeId, nodeIds, label = "Node Group") => {
    if (nodeIds.length < 1) return;
    const palette = ["#3B82F6", "#10B981", "#8B5CF6", "#F59E0B", "#EC4899"];
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      const existing = node.graph.groups || [];
      const newGroup: GraphNodeGroup = {
        id: `grp-${Date.now().toString(36)}`,
        label,
        color: palette[existing.length % palette.length],
        nodeIds: [...new Set(nodeIds)],
      };
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: { ...node.graph, groups: [...existing, newGroup] },
          },
        },
      });
    });
    useWorkspaceStore.getState().notify(`Grouped ${nodeIds.length} nodes`);
  },

  ungroupGraphNode: (imageNodeId, groupId) =>
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: {
              ...node.graph,
              groups: (node.graph.groups || []).filter((g) => g.id !== groupId),
            },
          },
        },
      });
    }),

  pasteGraphNodes: (imageNodeId, clipNodes, clipEdges) => {
    if (!clipNodes.length) return;
    const idMap = new Map<string, string>();
    const suffix = Date.now().toString(36).slice(-4);
    const newNodes: GraphNode[] = clipNodes.map((n, i) => {
      const nid = `${imageNodeId}-p-${suffix}-${i}`;
      idMap.set(n.id, nid);
      return {
        ...n,
        id: nid,
        position: { x: n.position.x + 40, y: n.position.y + 40 },
        params: { ...n.params },
      };
    });
    const newEdges: GraphEdge[] = clipEdges
      .filter((e) => idMap.has(e.sourceNodeId) && idMap.has(e.targetNodeId))
      .map((e, i) => ({
        ...e,
        id: `e-p-${suffix}-${i}`,
        sourceNodeId: idMap.get(e.sourceNodeId)!,
        targetNodeId: idMap.get(e.targetNodeId)!,
      }));

    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: {
              ...node.graph,
              nodes: [...node.graph.nodes, ...newNodes],
              edges: [...node.graph.edges, ...newEdges],
            },
          },
        },
      });
    });
    useWorkspaceStore.getState().setSelectedGraphNodeIds(newNodes.map((n) => n.id));
    void get().runGraphForNode(imageNodeId);
    useWorkspaceStore.getState().notify(`Pasted ${newNodes.length} node(s)`);
  },

  connectEdge: (imageNodeId, edge) => {
    const proj = get().project;
    if (!proj || !proj.imageNodes[imageNodeId]) return { ok: false, reason: "Region missing" };
    const graph = proj.imageNodes[imageNodeId].graph;
    const plugins = usePluginStore.getState().plugins;
    const srcNode = graph.nodes.find((n) => n.id === edge.sourceNodeId);
    const dstNode = graph.nodes.find((n) => n.id === edge.targetNodeId);
    if (!srcNode || !dstNode) return { ok: false, reason: "Invalid node endpoints" };

    const srcPort = plugins[srcNode.pluginId]?.outputs.find((o) => o.id === edge.sourcePortId);
    const dstPort = plugins[dstNode.pluginId]?.inputs.find((i) => i.id === edge.targetPortId);
    if (!srcPort || !dstPort) return { ok: false, reason: "Port definition missing" };

    if (!canConnectPorts(srcPort.dataType, dstPort.dataType)) {
      return {
        ok: false,
        reason: `Incompatible types: ${srcPort.dataType} cannot connect to ${dstPort.dataType}`,
      };
    }

    if (wouldCreateCycle(graph.nodes, graph.edges, edge.sourceNodeId, edge.targetNodeId)) {
      return { ok: false, reason: "Connection rejected: would create a cycle in the DAG" };
    }

    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: {
              ...node.graph,
              edges: [
                ...node.graph.edges.filter(
                  (e) =>
                    !(e.targetNodeId === edge.targetNodeId && e.targetPortId === edge.targetPortId)
                ),
                { ...edge, dataType: srcPort.dataType, id: `edge-${Date.now().toString(36)}` },
              ],
            },
          },
        },
      });
    });
    void get().runGraphForNode(imageNodeId);
    return { ok: true };
  },

  deleteEdge: (imageNodeId, edgeId) => {
    set((state) => {
      if (!state.project || !state.project.imageNodes[imageNodeId]) return state;
      const node = state.project.imageNodes[imageNodeId];
      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: { ...node.graph, edges: node.graph.edges.filter((e) => e.id !== edgeId) },
          },
        },
      });
    });
    void get().runGraphForNode(imageNodeId);
  },

  triggerMagicWand: (imageNodeId, normX, normY) => {
    const targetNode = get().project?.imageNodes[imageNodeId];
    if (!targetNode) return;
    const existing = targetNode.graph.nodes.find((n) => n.pluginId === "seg.magic_wand");

    if (!existing) {
      const id = `${imageNodeId}-wand-${Date.now().toString(36).slice(-3)}`;
      const wandNode: GraphNode = {
        id,
        pluginId: "seg.magic_wand",
        label: "Magic Wand",
        position: { x: 260, y: 260 },
        disabled: false,
        params: { seedX: normX, seedY: normY, tolerance: 28 },
      };
      const inputNode = targetNode.graph.nodes.find(
        (n) => n.pluginId === "io.image_input" || n.pluginId === "io.region_input"
      );
      set((state) => {
        if (!state.project) return state;
        const n = state.project.imageNodes[imageNodeId];
        return pushHistory(state, {
          ...state.project,
          imageNodes: {
            ...state.project.imageNodes,
            [imageNodeId]: {
              ...n,
              graph: {
                ...n.graph,
                nodes: [...n.graph.nodes, wandNode],
                edges: inputNode
                  ? [
                      ...n.graph.edges,
                      {
                        id: `e-wand-${Date.now()}`,
                        sourceNodeId: inputNode.id,
                        sourcePortId: "image",
                        targetNodeId: id,
                        targetPortId: "image",
                        dataType: "IMAGE",
                      },
                    ]
                  : n.graph.edges,
              },
            },
          },
        });
      });
      useWorkspaceStore.getState().setSelectedGraphNodeId(id);
    } else {
      get().updateGraphNodeParam(imageNodeId, existing.id, "seedX", normX);
      get().updateGraphNodeParam(imageNodeId, existing.id, "seedY", normY);
    }
    void get().runGraphForNode(imageNodeId);
    useWorkspaceStore.getState().notify("Generated Magic Wand MASK");
  },

  applyAIWorkflowPlan: async (imageNodeId, plan) => {
    const proj = get().project;
    if (!proj || !proj.imageNodes[imageNodeId]) return;
    const allPlugins = usePluginStore.getState().plugins;

    set((state) => {
      if (!state.project) return state;
      const node = state.project.imageNodes[imageNodeId];
      let nextNodes = [...node.graph.nodes];

      for (const adj of plan.graphAdjustments) {
        let parsedParams: Record<string, ParamValue> = {};
        try {
          parsedParams = JSON.parse(adj.paramsJson) as Record<string, ParamValue>;
        } catch {
          parsedParams = {};
        }

        const existingIdx = nextNodes.findIndex((gn) => gn.pluginId === adj.pluginId);
        if (existingIdx >= 0) {
          const cur = nextNodes[existingIdx];
          nextNodes[existingIdx] = {
            ...cur,
            disabled: adj.action === "disable",
            params: { ...cur.params, ...parsedParams },
          };
        } else if (adj.action === "add" && allPlugins[adj.pluginId]) {
          const plugin = allPlugins[adj.pluginId];
          const defaults: Record<string, ParamValue> = {};
          for (const pr of plugin.parameters) defaults[pr.key] = pr.defaultValue;
          nextNodes.push({
            id: `${imageNodeId}-ai-${Date.now().toString(36).slice(-4)}-${nextNodes.length}`,
            pluginId: adj.pluginId,
            label: plugin.name,
            position: { x: 240 + nextNodes.length * 40, y: 240 },
            disabled: false,
            params: { ...defaults, ...parsedParams },
          });
        }
      }

      return pushHistory(state, {
        ...state.project,
        imageNodes: {
          ...state.project.imageNodes,
          [imageNodeId]: {
            ...node,
            graph: { ...node.graph, nodes: nextNodes },
            history: [
              {
                id: `h-ai-${Date.now()}`,
                timestamp: new Date().toISOString(),
                action: "AI Workflow Applied",
                detail: plan.explanation,
              },
              ...node.history,
            ],
          },
        },
      });
    });

    await get().runGraphForNode(imageNodeId);

    const pb = proj.imageNodes[imageNodeId].bounds;
    for (const sr of plan.suggestedRegions) {
      await get().createChildRegion(
        imageNodeId,
        {
          x: Math.max(0, Math.min(0.95, pb.x + sr.x * pb.width)),
          y: Math.max(0, Math.min(0.95, pb.y + sr.y * pb.height)),
          width: Math.max(0.05, Math.min(1, sr.width * pb.width)),
          height: Math.max(0.05, Math.min(1, sr.height * pb.height)),
        },
        sr.name
      );
    }

    useWorkspaceStore.getState().notify("Applied AI image processing plan");
  },
}));
