import "dotenv/config";
import { app, BrowserWindow } from "electron";
import { registerIpcHandlers } from "./ipcHandlers.js";
import { getUserPluginsDirectory } from "./pluginHost.js";
import { createMainWindow } from "./windowManager.js";
app.whenReady().then(() => {
    console.info(`[VectorForge Plugins] Resolved desktop plugins directory: ${getUserPluginsDirectory()}`);
    registerIpcHandlers();
    createMainWindow();
    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createMainWindow();
        }
    });
});
app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
        app.quit();
    }
});
