import { create } from "zustand";
import type { PluginManifest } from "@shared/types/vectorforge";
import { BUILTIN_PLUGINS, validatePluginCompatibility } from "@features/plugins/services/pluginRegistry";
import { platformBridge } from "@shared/lib/platformBridge";

interface PluginStoreState {
  plugins: Record<string, PluginManifest>;
  discoverDesktopPlugins: () => Promise<void>;
  togglePlugin: (id: string) => void;
  installPlugin: (manifest: PluginManifest) => void;
  removePlugin: (id: string) => void;
}

const initialMap: Record<string, PluginManifest> = {};
for (const p of BUILTIN_PLUGINS) initialMap[p.id] = p;

const LOG_PREFIX = "[VectorForge Plugins]";

export const usePluginStore = create<PluginStoreState>((set) => ({
  plugins: initialMap,

  discoverDesktopPlugins: async () => {
    console.info(`${LOG_PREFIX} Starting discovery (${BUILTIN_PLUGINS.length} built-in plugins registered)`);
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
        const normalized: PluginManifest = {
          ...manifest,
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
            `${LOG_PREFIX} Registered plugin "${finalManifest.id}" (${finalManifest.name} v${finalManifest.version}, runtime=${finalManifest.runtime}, path=${finalManifest.installPath || "n/a"})`
          );
        } else {
          console.warn(
            `${LOG_PREFIX} Registered plugin "${finalManifest.id}" as INCOMPATIBLE: ${finalManifest.compatibilityNote}`,
            {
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
