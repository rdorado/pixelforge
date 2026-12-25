import { create } from "zustand";
import type {
  ActiveCanvasTool,
  CanvasViewMode,
  CompositionScope,
  GraphEdge,
  GraphNode,
  ThemeMode,
} from "@shared/types/vectorforge";

export type DockablePanelId = "explorer" | "properties" | "graph";

export interface FloatingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DockablePanelState {
  docked: boolean;
  collapsed: boolean;
  dockSize: number;
  floating: FloatingRect;
}

const LAYOUT_STORAGE_KEY = "vectorforge_workspace_layout_v2";

function createDefaultPanels(): Record<DockablePanelId, DockablePanelState> {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
  const vh = typeof window !== "undefined" ? window.innerHeight : 900;
  return {
    explorer: {
      docked: true,
      collapsed: false,
      dockSize: 272,
      floating: {
        x: 20,
        y: 68,
        width: 296,
        height: Math.min(540, Math.max(300, vh - 140)),
      },
    },
    properties: {
      docked: true,
      collapsed: false,
      dockSize: 332,
      floating: {
        x: Math.max(40, vw - 364),
        y: 68,
        width: 344,
        height: Math.min(560, Math.max(320, vh - 140)),
      },
    },
    graph: {
      docked: true,
      collapsed: false,
      dockSize: 288,
      floating: {
        x: Math.max(24, Math.round((vw - Math.min(880, vw - 80)) / 2)),
        y: Math.max(80, vh - 340),
        width: Math.min(880, Math.max(440, vw - 80)),
        height: 300,
      },
    },
  };
}

function clampDockSize(id: DockablePanelId, size: number): number {
  if (id === "explorer") return Math.max(200, Math.min(520, Math.round(size)));
  if (id === "properties") return Math.max(260, Math.min(560, Math.round(size)));
  return Math.max(160, Math.min(580, Math.round(size)));
}

function clampFloatingRect(id: DockablePanelId, rect: FloatingRect): FloatingRect {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
  const vh = typeof window !== "undefined" ? window.innerHeight : 900;
  const minW = id === "graph" ? 360 : 240;
  const minH = id === "graph" ? 180 : 200;
  const width = Math.max(minW, Math.min(vw - 24, Math.round(rect.width)));
  const height = Math.max(minH, Math.min(vh - 60, Math.round(rect.height)));
  const x = Math.max(8, Math.min(vw - Math.min(width, 160), Math.round(rect.x)));
  const y = Math.max(48, Math.min(vh - 44, Math.round(rect.y)));
  return { x, y, width, height };
}

function loadSavedPanels(): Record<DockablePanelId, DockablePanelState> {
  const defaults = createDefaultPanels();
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<DockablePanelId, Partial<DockablePanelState>>>;
    const result = { ...defaults };
    for (const id of ["explorer", "properties", "graph"] as const) {
      const saved = parsed[id];
      if (!saved) continue;
      result[id] = {
        docked: typeof saved.docked === "boolean" ? saved.docked : defaults[id].docked,
        collapsed: typeof saved.collapsed === "boolean" ? saved.collapsed : defaults[id].collapsed,
        dockSize:
          typeof saved.dockSize === "number"
            ? clampDockSize(id, saved.dockSize)
            : defaults[id].dockSize,
        floating: saved.floating
          ? clampFloatingRect(id, { ...defaults[id].floating, ...saved.floating })
          : defaults[id].floating,
      };
    }
    return result;
  } catch {
    return defaults;
  }
}

function persistPanels(panels: Record<DockablePanelId, DockablePanelState>): void {
  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(panels));
  } catch {
    // Ignore storage quota errors
  }
}

interface GraphClipboard {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

interface WorkspaceStoreState {
  theme: ThemeMode;
  selectedImageNodeId: string;
  selectedGraphNodeId: string | null;
  selectedGraphNodeIds: string[];
  viewMode: CanvasViewMode;
  splitPosition: number;
  activeTool: ActiveCanvasTool;
  scope: CompositionScope;
  showPluginsModal: boolean;
  showArchitectureModal: boolean;
  showAboutModal: boolean;
  showExportModal: boolean;
  toastMsg: string | null;
  graphClipboard: GraphClipboard | null;
  pixelProbe: { x: number; y: number; r: number; g: number; b: number; a: number } | null;

  panels: Record<DockablePanelId, DockablePanelState>;
  panelZOrder: DockablePanelId[];

  toggleTheme: () => void;
  setSelectedImageNodeId: (id: string) => void;
  setSelectedGraphNodeId: (id: string | null) => void;
  setSelectedGraphNodeIds: (ids: string[]) => void;
  toggleGraphNodeSelection: (id: string) => void;
  setViewMode: (mode: CanvasViewMode) => void;
  setSplitPosition: (pos: number) => void;
  setActiveTool: (tool: ActiveCanvasTool) => void;
  setScope: (scope: CompositionScope) => void;
  setShowPluginsModal: (open: boolean) => void;
  setShowArchitectureModal: (open: boolean) => void;
  setShowAboutModal: (open: boolean) => void;
  setShowExportModal: (open: boolean) => void;
  setGraphClipboard: (clip: GraphClipboard | null) => void;
  setPixelProbe: (probe: WorkspaceStoreState["pixelProbe"]) => void;
  notify: (msg: string) => void;

  togglePanelDock: (id: DockablePanelId) => void;
  togglePanelCollapse: (id: DockablePanelId) => void;
  setPanelDockSize: (id: DockablePanelId, size: number) => void;
  setPanelFloatingRect: (id: DockablePanelId, patch: Partial<FloatingRect>) => void;
  bringPanelToFront: (id: DockablePanelId) => void;
  resetWorkspaceLayout: () => void;
}

let toastTimer: number | undefined;

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => ({
  theme: "dark",
  selectedImageNodeId: "img-root",
  selectedGraphNodeId: null,
  selectedGraphNodeIds: [],
  viewMode: "processed",
  splitPosition: 0.5,
  activeTool: "select",
  scope: "composite",
  showPluginsModal: false,
  showArchitectureModal: false,
  showAboutModal: false,
  showExportModal: false,
  toastMsg: null,
  graphClipboard: null,
  pixelProbe: null,

  panels: loadSavedPanels(),
  panelZOrder: ["explorer", "properties", "graph"],

  toggleTheme: () =>
    set((state) => {
      const nextTheme: ThemeMode = state.theme === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", nextTheme);
      return { theme: nextTheme };
    }),

  setSelectedImageNodeId: (id) => set({ selectedImageNodeId: id }),
  setSelectedGraphNodeId: (id) =>
    set({ selectedGraphNodeId: id, selectedGraphNodeIds: id ? [id] : [] }),
  setSelectedGraphNodeIds: (ids) =>
    set({ selectedGraphNodeIds: ids, selectedGraphNodeId: ids[0] || null }),
  toggleGraphNodeSelection: (id) =>
    set((state) => {
      const exists = state.selectedGraphNodeIds.includes(id);
      const next = exists
        ? state.selectedGraphNodeIds.filter((x) => x !== id)
        : [...state.selectedGraphNodeIds, id];
      return { selectedGraphNodeIds: next, selectedGraphNodeId: next[next.length - 1] || null };
    }),
  setViewMode: (viewMode) => set({ viewMode }),
  setSplitPosition: (pos) => set({ splitPosition: Math.max(0.05, Math.min(0.95, pos)) }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setScope: (scope) => set({ scope }),
  setShowPluginsModal: (showPluginsModal) => set({ showPluginsModal }),
  setShowArchitectureModal: (showArchitectureModal) => set({ showArchitectureModal }),
  setShowAboutModal: (showAboutModal) => set({ showAboutModal }),
  setShowExportModal: (showExportModal) => set({ showExportModal }),
  setGraphClipboard: (graphClipboard) => set({ graphClipboard }),
  setPixelProbe: (pixelProbe) => set({ pixelProbe }),

  notify: (msg) => {
    if (toastTimer) window.clearTimeout(toastTimer);
    set({ toastMsg: msg });
    toastTimer = window.setTimeout(() => {
      set((s) => (s.toastMsg === msg ? { toastMsg: null } : s));
    }, 3400);
  },

  togglePanelDock: (id) =>
    set((state) => {
      const cur = state.panels[id];
      const nextDocked = !cur.docked;
      const nextFloating = nextDocked ? cur.floating : clampFloatingRect(id, cur.floating);
      const nextPanels = {
        ...state.panels,
        [id]: { ...cur, docked: nextDocked, collapsed: false, floating: nextFloating },
      };
      persistPanels(nextPanels);
      return {
        panels: nextPanels,
        panelZOrder: [...state.panelZOrder.filter((p) => p !== id), id],
      };
    }),

  togglePanelCollapse: (id) =>
    set((state) => {
      const cur = state.panels[id];
      const nextPanels = {
        ...state.panels,
        [id]: { ...cur, collapsed: !cur.collapsed },
      };
      persistPanels(nextPanels);
      return { panels: nextPanels };
    }),

  setPanelDockSize: (id, size) =>
    set((state) => {
      const cur = state.panels[id];
      const nextSize = clampDockSize(id, size);
      if (cur.dockSize === nextSize) return state;
      const nextPanels = {
        ...state.panels,
        [id]: { ...cur, dockSize: nextSize },
      };
      persistPanels(nextPanels);
      return { panels: nextPanels };
    }),

  setPanelFloatingRect: (id, patch) =>
    set((state) => {
      const cur = state.panels[id];
      const nextFloating = clampFloatingRect(id, { ...cur.floating, ...patch });
      const nextPanels = {
        ...state.panels,
        [id]: { ...cur, floating: nextFloating },
      };
      persistPanels(nextPanels);
      return { panels: nextPanels };
    }),

  bringPanelToFront: (id) =>
    set((state) => {
      if (state.panelZOrder[state.panelZOrder.length - 1] === id) return state;
      return { panelZOrder: [...state.panelZOrder.filter((p) => p !== id), id] };
    }),

  resetWorkspaceLayout: () => {
    const defaults = createDefaultPanels();
    persistPanels(defaults);
    set({ panels: defaults, panelZOrder: ["explorer", "properties", "graph"] });
    get().notify("Reset workspace layout");
  },
}));
