import { app, BrowserWindow, dialog, ipcMain } from "electron";
import fs from "fs/promises";
import path from "path";
import { IPC_CHANNELS, } from "../shared/ipcChannels.js";
import { detectRegionsWithGemini, runPromptWorkflowWithGemini, suggestPipelineWithGemini, } from "./aiService.js";
import { checkPythonDependencies, discoverDesktopPlugins, executePythonPluginSubprocess, getPythonEnvStatus, getUserPluginsDirectory, setupPythonEnvironment, } from "./pluginHost.js";
function assertTrustedSender(event) {
    const url = event.senderFrame?.url || "";
    const isAllowed = url.startsWith("file://") ||
        url.startsWith("http://localhost:") ||
        url.startsWith("http://127.0.0.1:");
    if (!isAllowed) {
        throw new Error(`Untrusted IPC sender origin blocked: ${url}`);
    }
}
export function registerIpcHandlers() {
    ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, async (event) => {
        assertTrustedSender(event);
        return {
            version: "2.0.0",
            platform: process.platform,
            pluginsDir: getUserPluginsDirectory(),
        };
    });
    ipcMain.handle(IPC_CHANNELS.APP_CLOSE_WINDOW, async (event) => {
        assertTrustedSender(event);
        const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getAllWindows()[0];
        win?.close();
    });
    ipcMain.handle(IPC_CHANNELS.PROJECT_OPEN_DIALOG, async (event) => {
        assertTrustedSender(event);
        const win = BrowserWindow.getAllWindows()[0];
        const res = await dialog.showOpenDialog(win, {
            title: "Open VectorForge Project",
            filters: [{ name: "VectorForge Project", extensions: ["vforge", "json"] }],
            properties: ["openFile"],
        });
        if (res.canceled || res.filePaths.length === 0)
            return null;
        const filePath = res.filePaths[0];
        const content = await fs.readFile(filePath, "utf-8");
        return { fileName: path.basename(filePath), content };
    });
    ipcMain.handle(IPC_CHANNELS.PROJECT_SAVE_DIALOG, async (event, suggestedName, content) => {
        assertTrustedSender(event);
        const win = BrowserWindow.getAllWindows()[0];
        const res = await dialog.showSaveDialog(win, {
            title: "Save VectorForge Project",
            defaultPath: String(suggestedName || "project.vforge"),
            filters: [{ name: "VectorForge Project", extensions: ["vforge"] }],
        });
        if (res.canceled || !res.filePath)
            return null;
        await fs.writeFile(res.filePath, String(content), "utf-8");
        return { filePath: res.filePath };
    });
    ipcMain.handle(IPC_CHANNELS.EXPORT_RASTER_DIALOG, async (event, suggestedName, dataUrl, format) => {
        assertTrustedSender(event);
        const fmt = format === "jpeg" || format === "webp" ? format : "png";
        const label = fmt === "jpeg" ? "JPEG Image" : fmt === "webp" ? "WebP Image" : "PNG Image";
        const exts = fmt === "jpeg" ? ["jpg", "jpeg"] : [fmt];
        const win = BrowserWindow.getAllWindows()[0];
        const res = await dialog.showSaveDialog(win, {
            title: `Export ${label}`,
            defaultPath: String(suggestedName || `export.${fmt === "jpeg" ? "jpg" : fmt}`),
            filters: [{ name: label, extensions: exts }],
        });
        if (res.canceled || !res.filePath)
            return null;
        const raw = String(dataUrl || "");
        const match = /^data:image\/[^;]+;base64,(.+)$/.exec(raw);
        if (!match) {
            throw new Error("Invalid raster image data URL.");
        }
        await fs.writeFile(res.filePath, Buffer.from(match[1], "base64"));
        return { filePath: res.filePath };
    });
    ipcMain.handle(IPC_CHANNELS.IMPORT_IMAGE_DIALOG, async (event) => {
        assertTrustedSender(event);
        const win = BrowserWindow.getAllWindows()[0];
        const res = await dialog.showOpenDialog(win, {
            title: "Import Raster Image",
            filters: [{ name: "Raster Images", extensions: ["png", "jpg", "jpeg", "webp", "bmp"] }],
            properties: ["openFile"],
        });
        if (res.canceled || res.filePaths.length === 0)
            return null;
        const filePath = res.filePaths[0];
        const buf = await fs.readFile(filePath);
        const ext = path.extname(filePath).toLowerCase().replace(".", "") || "png";
        const mime = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
        return {
            fileName: path.basename(filePath),
            dataUrl: `data:${mime};base64,${buf.toString("base64")}`,
        };
    });
    ipcMain.handle(IPC_CHANNELS.PLUGINS_DISCOVER, async (event) => {
        assertTrustedSender(event);
        console.info("[VectorForge Plugins] IPC plugins:discover invoked");
        const plugins = await discoverDesktopPlugins();
        console.info(`[VectorForge Plugins] IPC plugins:discover returning ${plugins.length} plugin(s)`);
        return plugins;
    });
    ipcMain.handle(IPC_CHANNELS.PLUGINS_CHECK_PYTHON_DEPS, async (event, deps) => {
        assertTrustedSender(event);
        const list = Array.isArray(deps) ? deps.map(String) : [];
        console.info("[VectorForge Plugins] IPC plugins:check-python-deps invoked", list);
        return checkPythonDependencies(list);
    });
    ipcMain.handle(IPC_CHANNELS.PLUGINS_GET_PYTHON_ENV, async (event) => {
        assertTrustedSender(event);
        console.info("[VectorForge Plugins] IPC plugins:get-python-env invoked");
        return getPythonEnvStatus();
    });
    ipcMain.handle(IPC_CHANNELS.PLUGINS_SETUP_PYTHON_ENV, async (event, deps) => {
        assertTrustedSender(event);
        const list = Array.isArray(deps) ? deps.map(String) : [];
        console.info("[VectorForge Plugins] IPC plugins:setup-python-env invoked", list);
        return setupPythonEnvironment(list);
    });
    ipcMain.handle(IPC_CHANNELS.PLUGINS_RUN_PYTHON, async (event, req) => {
        assertTrustedSender(event);
        const typedReq = req;
        console.info(`[VectorForge Plugins] IPC plugins:run-python invoked for "${typedReq?.pluginId}"`);
        return executePythonPluginSubprocess(typedReq);
    });
    ipcMain.handle(IPC_CHANNELS.AI_DETECT_REGIONS, async (event, req) => {
        assertTrustedSender(event);
        return detectRegionsWithGemini(req);
    });
    ipcMain.handle(IPC_CHANNELS.AI_PROMPT_WORKFLOW, async (event, req) => {
        assertTrustedSender(event);
        return runPromptWorkflowWithGemini(req);
    });
    ipcMain.handle(IPC_CHANNELS.AI_SUGGEST_PIPELINE, async (event, req) => {
        assertTrustedSender(event);
        return suggestPipelineWithGemini(req);
    });
    app.on("web-contents-created", (_e, contents) => {
        const wc = contents;
        wc.on("will-navigate", (ev, url) => {
            if (!url.startsWith("file://") && !url.startsWith("http://localhost:")) {
                ev.preventDefault();
            }
        });
    });
}
