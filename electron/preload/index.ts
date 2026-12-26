import { contextBridge, ipcRenderer } from "electron";
import type {
  DetectRegionsRequest,
  IPC_CHANNELS as IPC_CHANNELS_TYPE,
  PromptWorkflowRequest,
  PythonEnvSetupResult,
  PythonEnvStatus,
  PythonPluginRunRequest,
  SuggestPipelineRequest,
  VectorForgeDesktopAPI,
} from "../shared/ipcChannels.js";

const CHANNELS: typeof IPC_CHANNELS_TYPE = {
  PROJECT_OPEN_DIALOG: "vf:project:open-dialog",
  PROJECT_SAVE_DIALOG: "vf:project:save-dialog",
  EXPORT_RASTER_DIALOG: "vf:export:raster-dialog",
  IMPORT_IMAGE_DIALOG: "vf:import:image-dialog",
  PLUGINS_DISCOVER: "vf:plugins:discover",
  PLUGINS_RUN_PYTHON: "vf:plugins:run-python",
  PLUGINS_CHECK_PYTHON_DEPS: "vf:plugins:check-python-deps",
  PLUGINS_GET_PYTHON_ENV: "vf:plugins:get-python-env",
  PLUGINS_SETUP_PYTHON_ENV: "vf:plugins:setup-python-env",
  AI_DETECT_REGIONS: "vf:ai:detect-regions",
  AI_PROMPT_WORKFLOW: "vf:ai:prompt-workflow",
  AI_SUGGEST_PIPELINE: "vf:ai:suggest-pipeline",
  APP_GET_INFO: "vf:app:get-info",
  APP_CLOSE_WINDOW: "vf:app:close-window",
};

const desktopApi: VectorForgeDesktopAPI = {
  isElectron: true,
  getAppInfo: () =>
    ipcRenderer.invoke(CHANNELS.APP_GET_INFO) as Promise<{
      version: string;
      platform: string;
      pluginsDir: string;
    }>,
  closeWindow: () => ipcRenderer.invoke(CHANNELS.APP_CLOSE_WINDOW) as Promise<void>,
  openProjectFile: () =>
    ipcRenderer.invoke(CHANNELS.PROJECT_OPEN_DIALOG) as Promise<{
      fileName: string;
      content: string;
    } | null>,
  saveProjectFile: (suggestedName: string, content: string) =>
    ipcRenderer.invoke(CHANNELS.PROJECT_SAVE_DIALOG, suggestedName, content) as Promise<{
      filePath: string;
    } | null>,
  saveRasterFile: (suggestedName: string, dataUrl: string, format: "png" | "jpeg" | "webp") =>
    ipcRenderer.invoke(CHANNELS.EXPORT_RASTER_DIALOG, suggestedName, dataUrl, format) as Promise<{
      filePath: string;
    } | null>,
  importImageFile: () =>
    ipcRenderer.invoke(CHANNELS.IMPORT_IMAGE_DIALOG) as Promise<{
      fileName: string;
      dataUrl: string;
    } | null>,
  discoverDesktopPlugins: () =>
    ipcRenderer.invoke(CHANNELS.PLUGINS_DISCOVER) as Promise<Array<Record<string, unknown>>>,
  checkPythonDeps: (deps: string[]) =>
    ipcRenderer.invoke(CHANNELS.PLUGINS_CHECK_PYTHON_DEPS, deps) as Promise<{
      pythonAvailable: boolean;
      missing: string[];
    }>,
  getPythonEnvStatus: () =>
    ipcRenderer.invoke(CHANNELS.PLUGINS_GET_PYTHON_ENV) as Promise<PythonEnvStatus>,
  setupPythonEnv: (deps?: string[]) =>
    ipcRenderer.invoke(CHANNELS.PLUGINS_SETUP_PYTHON_ENV, deps) as Promise<PythonEnvSetupResult>,
  runPythonPlugin: (req: PythonPluginRunRequest) =>
    ipcRenderer.invoke(CHANNELS.PLUGINS_RUN_PYTHON, req) as Promise<Record<string, unknown>>,
  aiDetectRegions: (req: DetectRegionsRequest) =>
    ipcRenderer.invoke(CHANNELS.AI_DETECT_REGIONS, req),
  aiPromptWorkflow: (req: PromptWorkflowRequest) =>
    ipcRenderer.invoke(CHANNELS.AI_PROMPT_WORKFLOW, req),
  aiSuggestPipeline: (req: SuggestPipelineRequest) =>
    ipcRenderer.invoke(CHANNELS.AI_SUGGEST_PIPELINE, req),
};

contextBridge.exposeInMainWorld("vectorforge", desktopApi);
