import { create } from "zustand";
import type {
  DataType,
  PluginCategory,
  PluginManifest,
  PortDefinition,
} from "@shared/types/vectorforge";
import {
  BUILTIN_PLUGINS,
  NODE_CATEGORIES,
  validatePluginCompatibility,
} from "@features/plugins/services/pluginRegistry";
import { platformBridge } from "@shared/lib/platformBridge";
import type { PythonEnvSetupResult, PythonEnvStatus } from "@electron-shared/ipcChannels";

interface PluginStoreState {
  plugins: Record<string, PluginManifest>;
  pythonEnv: PythonEnvStatus | null;
  pythonSetupBusy: boolean;
  lastPythonSetupResult: PythonEnvSetupResult | null;
  discoverDesktopPlugins: () => Promise<void>;
  refreshPythonEnv: () => Promise<PythonEnvStatus>;
  setupPythonEnv: (deps?: string[]) => Promise<PythonEnvSetupResult>;
  togglePlugin: (id: string) => void;
  installPlugin: (manifest: PluginManifest) => void;
  removePlugin: (id: string) => void;
}

const initialMap: Record<string, PluginManifest> = {};
for (const p of BUILTIN_PLUGINS) initialMap[p.id] = p;

const LOG_PREFIX = "[VectorForge Plugins]";

const LEGACY_CATEGORY_MAP: Record<string, PluginCategory> = {
  raster: "Filters",
  color: "Color Adjustments",
  "color adjustments": "Color Adjustments",
  filters: "Filters",
  filter: "Filters",
  selection: "Threshold / Segmentation",
  segmentation: "Threshold / Segmentation",
  threshold: "Threshold / Segmentation",
  morphology: "Morphology",
  transform: "Image Transforms",
  transforms: "Image Transforms",
  "image transforms": "Image Transforms",
  compositing: "Compositing",
  composite: "Compositing",
  analysis: "Analysis",
  io: "Input / Output",
  "input / output": "Input / Output",
  utility: "Utilities",
  utilities: "Utilities",
  vector: "Utilities",
  ai: "Utilities",
};

const LEGACY_DATATYPE_MAP: Record<string, DataType> = {
  RasterImage: "IMAGE",
  SelectionMask: "MASK",
  Text: "STRING",
  Prompt: "STRING",
  Number: "NUMBER",
  Boolean: "BOOLEAN",
  Color: "COLOR",
};

function normalizeCategory(rawCategory: unknown, pluginId: string): PluginCategory {
  const raw = String(rawCategory || "").trim();
  if ((NODE_CATEGORIES as string[]).includes(raw)) {
    return raw as PluginCategory;
  }
  const mapped = LEGACY_CATEGORY_MAP[raw.toLowerCase()];
  if (mapped) {
    console.warn(
      `${LOG_PREFIX} Plugin "${pluginId}" uses legacy/non-standard category "${raw}" — mapped to "${mapped}"`
    );
    return mapped;
  }
  console.warn(
    `${LOG_PREFIX} Plugin "${pluginId}" has unknown category "${raw || "(empty)"}" — defaulting to "Utilities"`
  );
  return "Utilities";
}

function normalizePorts(rawPorts: unknown, pluginId: string, direction: "in" | "out"): PortDefinition[] {
  if (!Array.isArray(rawPorts)) return [];
  return rawPorts
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry, idx) => {
      const rawType = String(entry.dataType || "IMAGE");
      const dataType = (LEGACY_DATATYPE_MAP[rawType] || rawType) as DataType;
      if (LEGACY_DATATYPE_MAP[rawType]) {
        console.warn(
          `${LOG_PREFIX} Plugin "${pluginId}" ${direction}put port "${String(entry.id || idx)}" uses legacy dataType "${rawType}" — mapped to "${dataType}"`
        );
      }
      return {
        id: String(entry.id || `${direction}_${idx}`),
        name: String(entry.name || entry.id || `Port ${idx + 1}`),
        dataType,
        required: typeof entry.required === "boolean" ? entry.required : undefined,
      };
    });
}

export const usePluginStore = create<PluginStoreState>((set, get) => ({
  plugins: initialMap,
  pythonEnv: null,
  pythonSetupBusy: false,
  lastPythonSetupResult: null,

  refreshPythonEnv: async () => {
    const status = await platformBridge.getPythonEnvStatus();
    set({ pythonEnv: status });
    return status;
  },

  setupPythonEnv: async (deps = []) => {
    set({ pythonSetupBusy: true });
    try {
      const result = await platformBridge.setupPythonEnv(deps);
      set({
        pythonEnv: result.status,
        lastPythonSetupResult: result,
        pythonSetupBusy: false,
      });
      if (result.ok) {
        await get().discoverDesktopPlugins();
      }
      return result;
    } catch (err) {
      const fallbackStatus = await platformBridge.getPythonEnvStatus();
      const message = err instanceof Error ? err.message : String(err);
      const result: PythonEnvSetupResult = {
        ok: false,
        step: "detect-python",
        status: fallbackStatus,
        installedPackages: [],
        failedPackages: deps,
        logs: [message],
        error: message,
      };
      set({ pythonEnv: fallbackStatus, lastPythonSetupResult: result, pythonSetupBusy: false });
      return result;
    }
  },

  discoverDesktopPlugins: async () => {
    console.info(`${LOG_PREFIX} Starting discovery (${BUILTIN_PLUGINS.length} built-in plugins registered)`);
    void get().refreshPythonEnv().catch(() => {});
    let discovered: Array<Record<string, unknown>>;
    try {
      discovered = await platformBridge.discoverDesktopPlugins();
    } catch (err) {
      console.error(`${LOG_PREFIX} Discovery failed:`, err);
      throw err;
    }
    if (!discovered.length) {
      console.info(`${LOG_PREFIX} No external desktop plugins discovered`);
      return;
    }
    set((state) => {
      const next = { ...state.plugins };
      for (const raw of discovered) {
        const manifest = raw as unknown as PluginManifest;
        const category = normalizeCategory(manifest.category, manifest.id);
        const inputs = normalizePorts(manifest.inputs, manifest.id, "in");
        const outputs = normalizePorts(manifest.outputs, manifest.id, "out");
        const normalized: PluginManifest = {
          ...manifest,
          description: typeof manifest.description === "string" ? manifest.description : "",
          author: typeof manifest.author === "string" ? manifest.author : "Unknown",
          category,
          sdkVersion: typeof manifest.sdkVersion === "string" ? manifest.sdkVersion : "2.0.0",
          inputs,
          outputs,
          parameters: Array.isArray(manifest.parameters) ? manifest.parameters : [],
          capabilities: Array.isArray(manifest.capabilities)
            ? manifest.capabilities
            : ["image:read", "image:write"],
          dependencies: Array.isArray(manifest.dependencies) ? manifest.dependencies : [],
          enabled: manifest.enabled ?? true,
          compatible: true,
        };
        const check = validatePluginCompatibility(normalized);
        const finalManifest: PluginManifest = {
          ...normalized,
          compatible: check.compatible,
          compatibilityNote: check.reason || normalized.compatibilityNote,
        };
        if (check.compatible) {
          console.info(
            `${LOG_PREFIX} Registered plugin "${finalManifest.id}" (${finalManifest.name} v${finalManifest.version}, category="${finalManifest.category}", runtime=${finalManifest.runtime}, enabled=${finalManifest.enabled}, path=${finalManifest.installPath || "n/a"})`
          );
        } else {
          console.warn(
            `${LOG_PREFIX} Registered plugin "${finalManifest.id}" as INCOMPATIBLE: ${finalManifest.compatibilityNote}`,
            {
              category: finalManifest.category,
              runtime: finalManifest.runtime,
              sdkVersion: finalManifest.sdkVersion,
              installPath: finalManifest.installPath,
              missingDependencies: finalManifest.missingDependencies,
            }
          );
        }
        next[finalManifest.id] = finalManifest;
      }
      console.info(`${LOG_PREFIX} Total plugins now registered: ${Object.keys(next).length}`);
      return { plugins: next };
    });
  },

  togglePlugin: (id) =>
    set((state) => {
      const nextEnabled = !state.plugins[id].enabled;
      console.info(`${LOG_PREFIX} Toggled plugin "${id}" -> enabled=${nextEnabled}`);
      return {
        plugins: {
          ...state.plugins,
          [id]: { ...state.plugins[id], enabled: nextEnabled },
        },
      };
    }),

  installPlugin: (manifest) =>
    set((state) => {
      console.info(
        `${LOG_PREFIX} Installed custom plugin "${manifest.id}" (${manifest.name} v${manifest.version}, runtime=${manifest.runtime})`
      );
      return {
        plugins: { ...state.plugins, [manifest.id]: manifest },
      };
    }),

  removePlugin: (id) =>
    set((state) => {
      console.info(`${LOG_PREFIX} Removed plugin "${id}"`);
      const next = { ...state.plugins };
      delete next[id];
      return { plugins: next };
    }),
}));
