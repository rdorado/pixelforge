import type {
  DetectRegionsRequest,
  PromptWorkflowRequest,
  PythonPluginRunRequest,
  SuggestPipelineRequest,
  VectorForgeDesktopAPI,
} from "@electron-shared/ipcChannels";
import type { RasterExportFormat } from "@shared/types/vectorforge";

declare global {
  interface Window {
    vectorforge?: VectorForgeDesktopAPI;
  }
}

export function isElectronEnvironment(): boolean {
  return Boolean(typeof window !== "undefined" && window.vectorforge?.isElectron);
}

function triggerBrowserDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function triggerDataUrlDownload(filename: string, dataUrl: string): void {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

export const platformBridge = {
  async saveProject(suggestedName: string, jsonContent: string): Promise<string> {
    if (window.vectorforge) {
      const res = await window.vectorforge.saveProjectFile(suggestedName, jsonContent);
      return res ? `Saved to ${res.filePath}` : "Save canceled";
    }
    triggerBrowserDownload(suggestedName, jsonContent, "application/json");
    return `Downloaded ${suggestedName}`;
  },

  async saveRaster(
    suggestedName: string,
    dataUrl: string,
    format: RasterExportFormat
  ): Promise<string> {
    if (window.vectorforge) {
      const res = await window.vectorforge.saveRasterFile(suggestedName, dataUrl, format);
      return res ? `Exported to ${res.filePath}` : "Export canceled";
    }
    triggerDataUrlDownload(suggestedName, dataUrl);
    return `Exported ${suggestedName}`;
  },

  async openProjectFromNativeDialog(): Promise<{ fileName: string; content: string } | null> {
    if (window.vectorforge) {
      return window.vectorforge.openProjectFile();
    }
    return null;
  },

  async importImageFromNativeDialog(): Promise<{ fileName: string; dataUrl: string } | null> {
    if (window.vectorforge) {
      return window.vectorforge.importImageFile();
    }
    return null;
  },

  async getAppInfo(): Promise<{
    runtime: "Electron Desktop" | "Web Preview";
    version: string;
    platform: string;
    pluginsDir: string;
  }> {
    if (window.vectorforge) {
      const info = await window.vectorforge.getAppInfo();
      return { runtime: "Electron Desktop", ...info };
    }
    return {
      runtime: "Web Preview",
      version: "2.0.0",
      platform: typeof navigator !== "undefined" ? navigator.platform : "browser",
      pluginsDir: "~/.vectorforge/plugins (Electron desktop only)",
    };
  },

  async closeWindow(): Promise<boolean> {
    if (window.vectorforge) {
      await window.vectorforge.closeWindow();
      return true;
    }
    return false;
  },

  async discoverDesktopPlugins(): Promise<Array<Record<string, unknown>>> {
    if (window.vectorforge) {
      console.info("[VectorForge Plugins] Requesting plugin discovery from Electron desktop bridge…");
      const result = await window.vectorforge.discoverDesktopPlugins();
      console.info(`[VectorForge Plugins] Electron desktop bridge returned ${result.length} plugin(s)`);
      return result;
    }
    console.info(
      "[VectorForge Plugins] Running in Web Preview (no Electron bridge) — skipping local ~/.vectorforge/plugins directory scan"
    );
    return [];
  },

  async checkPythonDeps(
    deps: string[]
  ): Promise<{ pythonAvailable: boolean; missing: string[] }> {
    if (window.vectorforge) {
      return window.vectorforge.checkPythonDeps(deps);
    }
    return { pythonAvailable: false, missing: deps };
  },

  async runPythonPlugin(req: PythonPluginRunRequest): Promise<Record<string, unknown> | null> {
    if (window.vectorforge) {
      return window.vectorforge.runPythonPlugin(req);
    }
    return null;
  },

  async detectRegions(req: DetectRegionsRequest): Promise<unknown> {
    if (window.vectorforge) {
      return window.vectorforge.aiDetectRegions(req);
    }
    const res = await fetch("/api/ai/detect-regions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Region detection failed");
    return data;
  },

  async promptWorkflow(req: PromptWorkflowRequest): Promise<unknown> {
    if (window.vectorforge) {
      return window.vectorforge.aiPromptWorkflow(req);
    }
    const res = await fetch("/api/ai/prompt-workflow", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "AI workflow failed");
    return data;
  },

  async suggestPipeline(req: SuggestPipelineRequest): Promise<unknown> {
    if (window.vectorforge) {
      return window.vectorforge.aiSuggestPipeline(req);
    }
    const res = await fetch("/api/ai/suggest-pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "AI pipeline suggestion failed");
    return data;
  },
};
