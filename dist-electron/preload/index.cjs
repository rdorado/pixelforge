"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const CHANNELS = {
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
const desktopApi = {
    isElectron: true,
    getAppInfo: () => electron_1.ipcRenderer.invoke(CHANNELS.APP_GET_INFO),
    closeWindow: () => electron_1.ipcRenderer.invoke(CHANNELS.APP_CLOSE_WINDOW),
    openProjectFile: () => electron_1.ipcRenderer.invoke(CHANNELS.PROJECT_OPEN_DIALOG),
    saveProjectFile: (suggestedName, content) => electron_1.ipcRenderer.invoke(CHANNELS.PROJECT_SAVE_DIALOG, suggestedName, content),
    saveRasterFile: (suggestedName, dataUrl, format) => electron_1.ipcRenderer.invoke(CHANNELS.EXPORT_RASTER_DIALOG, suggestedName, dataUrl, format),
    importImageFile: () => electron_1.ipcRenderer.invoke(CHANNELS.IMPORT_IMAGE_DIALOG),
    discoverDesktopPlugins: () => electron_1.ipcRenderer.invoke(CHANNELS.PLUGINS_DISCOVER),
    checkPythonDeps: (deps) => electron_1.ipcRenderer.invoke(CHANNELS.PLUGINS_CHECK_PYTHON_DEPS, deps),
    getPythonEnvStatus: () => electron_1.ipcRenderer.invoke(CHANNELS.PLUGINS_GET_PYTHON_ENV),
    setupPythonEnv: (deps) => electron_1.ipcRenderer.invoke(CHANNELS.PLUGINS_SETUP_PYTHON_ENV, deps),
    runPythonPlugin: (req) => electron_1.ipcRenderer.invoke(CHANNELS.PLUGINS_RUN_PYTHON, req),
    aiDetectRegions: (req) => electron_1.ipcRenderer.invoke(CHANNELS.AI_DETECT_REGIONS, req),
    aiPromptWorkflow: (req) => electron_1.ipcRenderer.invoke(CHANNELS.AI_PROMPT_WORKFLOW, req),
    aiSuggestPipeline: (req) => electron_1.ipcRenderer.invoke(CHANNELS.AI_SUGGEST_PIPELINE, req),
};
electron_1.contextBridge.exposeInMainWorld("vectorforge", desktopApi);
