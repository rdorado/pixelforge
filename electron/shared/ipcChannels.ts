export const IPC_CHANNELS = {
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
} as const;

export interface PythonEnvStatus {
  pythonAvailable: boolean;
  pythonVersion?: string;
  pythonCommand?: string;
  venvDir: string;
  venvReady: boolean;
  venvPythonPath?: string;
  error?: string;
}

export interface PythonEnvSetupResult {
  ok: boolean;
  step: "detect-python" | "create-venv" | "install-deps" | "done";
  status: PythonEnvStatus;
  installedPackages: string[];
  failedPackages: string[];
  logs: string[];
  error?: string;
}

export interface DetectRegionsRequest {
  imageDataUrl: string;
  parentName?: string;
  existingChildren?: string[];
}

export interface PromptWorkflowRequest {
  prompt: string;
  imageDataUrl?: string;
  activeNodeName?: string;
  treeSummary?: string;
  currentGraphNodes?: Array<{ id: string; pluginId: string; label: string }>;
}

export interface SuggestPipelineRequest {
  regionName?: string;
  width?: number;
  height?: number;
  goal?: string;
  statsSummary?: string;
}

export interface PythonPluginRunRequest {
  pluginId: string;
  entrypoint: string;
  timeoutMs?: number;
  inputs: Record<string, unknown>;
  inputImageDataUrl?: string;
  params: Record<string, number | string | boolean>;
  dependencies?: string[];
}

export interface VectorForgeDesktopAPI {
  isElectron: true;
  getAppInfo: () => Promise<{ version: string; platform: string; pluginsDir: string }>;
  closeWindow: () => Promise<void>;
  openProjectFile: () => Promise<{ fileName: string; content: string } | null>;
  saveProjectFile: (suggestedName: string, content: string) => Promise<{ filePath: string } | null>;
  saveRasterFile: (
    suggestedName: string,
    dataUrl: string,
    format: "png" | "jpeg" | "webp"
  ) => Promise<{ filePath: string } | null>;
  importImageFile: () => Promise<{ fileName: string; dataUrl: string } | null>;
  discoverDesktopPlugins: () => Promise<Array<Record<string, unknown>>>;
  checkPythonDeps: (deps: string[]) => Promise<{ pythonAvailable: boolean; missing: string[] }>;
  getPythonEnvStatus: () => Promise<PythonEnvStatus>;
  setupPythonEnv: (deps?: string[]) => Promise<PythonEnvSetupResult>;
  runPythonPlugin: (req: PythonPluginRunRequest) => Promise<Record<string, unknown>>;
  aiDetectRegions: (req: DetectRegionsRequest) => Promise<unknown>;
  aiPromptWorkflow: (req: PromptWorkflowRequest) => Promise<unknown>;
  aiSuggestPipeline: (req: SuggestPipelineRequest) => Promise<unknown>;
}
