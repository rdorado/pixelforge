import { app } from "electron";
import { spawn } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
export function getUserPluginsDirectory() {
    return path.join(app.getPath("home"), ".vectorforge", "plugins");
}
function validateManifestShape(parsed) {
    if (typeof parsed.id !== "string" || !parsed.id.trim()) {
        return { valid: false, reason: "Missing string field: id" };
    }
    if (typeof parsed.name !== "string" || !parsed.name.trim()) {
        return { valid: false, reason: "Missing string field: name" };
    }
    if (typeof parsed.version !== "string" || !parsed.version.trim()) {
        return { valid: false, reason: "Missing string field: version" };
    }
    return { valid: true };
}
/**
 * Checks whether python3 is available and which declared pip modules are missing.
 */
export async function checkPythonDependencies(deps) {
    const safeDeps = deps
        .map((d) => String(d).trim().toLowerCase())
        .filter((d) => /^[a-z0-9_.-]+$/.test(d));
    const moduleMap = {
        opencv: "cv2",
        "opencv-python": "cv2",
        pillow: "PIL",
        pil: "PIL",
        numpy: "numpy",
        scipy: "scipy",
    };
    if (safeDeps.length === 0) {
        return new Promise((resolve) => {
            const child = spawn("python3", ["--version"], { stdio: "ignore", timeout: 4000 });
            child.on("error", () => resolve({ pythonAvailable: false, missing: [] }));
            child.on("close", (code) => resolve({ pythonAvailable: code === 0, missing: [] }));
        });
    }
    const checkScript = `
import importlib.util, json, sys
mods = json.loads(sys.argv[1])
missing = [label for label, mod in mods if importlib.util.find_spec(mod) is None]
print(json.dumps({"missing": missing}))
`;
    const pairs = safeDeps.map((d) => [d, moduleMap[d] || d]);
    return new Promise((resolve) => {
        const child = spawn("python3", ["-c", checkScript, JSON.stringify(pairs)], {
            stdio: ["ignore", "pipe", "ignore"],
            timeout: 6000,
        });
        let stdout = "";
        child.stdout.on("data", (chunk) => {
            stdout += chunk.toString("utf-8");
        });
        child.on("error", () => resolve({ pythonAvailable: false, missing: safeDeps }));
        child.on("close", (code) => {
            if (code !== 0) {
                resolve({ pythonAvailable: false, missing: safeDeps });
                return;
            }
            try {
                const parsed = JSON.parse(stdout);
                resolve({
                    pythonAvailable: true,
                    missing: Array.isArray(parsed.missing) ? parsed.missing : [],
                });
            }
            catch {
                resolve({ pythonAvailable: true, missing: safeDeps });
            }
        });
    });
}
/**
 * Scans ~/.vectorforge/plugins for plugin.vforge.json manifests without
 * executing untrusted plugin code during discovery. Checks Python deps.
 */
export async function discoverDesktopPlugins() {
    const dir = getUserPluginsDirectory();
    try {
        await fs.mkdir(dir, { recursive: true });
        const entries = await fs.readdir(dir, { withFileTypes: true });
        const manifests = [];
        for (const entry of entries) {
            if (!entry.isDirectory())
                continue;
            const manifestPath = path.join(dir, entry.name, "plugin.vforge.json");
            try {
                const raw = await fs.readFile(manifestPath, "utf-8");
                const parsed = JSON.parse(raw);
                const check = validateManifestShape(parsed);
                if (!check.valid)
                    continue;
                const runtime = String(parsed.runtime || "python");
                const deps = Array.isArray(parsed.dependencies)
                    ? parsed.dependencies.map(String)
                    : [];
                let missingDependencies = [];
                let compatibilityNote = typeof parsed.compatibilityNote === "string"
                    ? parsed.compatibilityNote
                    : undefined;
                if (runtime === "python" || runtime === "python-spec") {
                    const depStatus = await checkPythonDependencies(deps);
                    if (!depStatus.pythonAvailable) {
                        missingDependencies = deps.length ? deps : ["python3"];
                        compatibilityNote = "python3 runtime was not found on PATH.";
                    }
                    else if (depStatus.missing.length > 0) {
                        missingDependencies = depStatus.missing;
                        compatibilityNote = `Missing Python dependencies: ${depStatus.missing.join(", ")}`;
                    }
                }
                manifests.push({
                    ...parsed,
                    runtime: runtime === "python-spec" ? "python" : runtime,
                    dependencies: deps,
                    missingDependencies,
                    compatibilityNote,
                    capabilities: Array.isArray(parsed.capabilities)
                        ? parsed.capabilities
                        : ["image:read", "image:write"],
                    installPath: path.join(dir, entry.name),
                });
            }
            catch {
                // Skip folders missing a valid manifest
            }
        }
        return manifests;
    }
    catch {
        return [];
    }
}
function parseImageDataUrl(dataUrl) {
    const m = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/.exec(dataUrl);
    if (!m)
        return null;
    return {
        ext: m[1] === "jpg" ? "jpeg" : m[1],
        buffer: Buffer.from(m[2], "base64"),
    };
}
/**
 * Isolated subprocess runner for Python sidecar plugins (NumPy / OpenCV / Pillow / SciPy).
 * Transfers large raster buffers via temporary files rather than JSON pixel arrays,
 * enforces path-traversal guards, and applies a hard execution timeout.
 */
export async function executePythonPluginSubprocess(req) {
    const pluginsDir = getUserPluginsDirectory();
    const safePluginId = req.pluginId.replace(/[^a-zA-Z0-9._-]/g, "");
    const scriptPath = path.resolve(pluginsDir, safePluginId, req.entrypoint);
    if (!scriptPath.startsWith(pluginsDir + path.sep)) {
        throw new Error("Blocked plugin path traversal outside ~/.vectorforge/plugins");
    }
    if (req.dependencies && req.dependencies.length > 0) {
        const depCheck = await checkPythonDependencies(req.dependencies);
        if (!depCheck.pythonAvailable) {
            throw new Error("python3 runtime is not available on this system.");
        }
        if (depCheck.missing.length > 0) {
            throw new Error(`Missing Python plugin dependencies: ${depCheck.missing.join(", ")}`);
        }
    }
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "vf-py-"));
    let inputImagePath = null;
    const outputImagePath = path.join(tmpDir, "output.png");
    try {
        if (req.inputImageDataUrl) {
            const parsed = parseImageDataUrl(req.inputImageDataUrl);
            if (parsed) {
                inputImagePath = path.join(tmpDir, `input.${parsed.ext}`);
                await fs.writeFile(inputImagePath, parsed.buffer);
            }
        }
        const timeoutMs = Math.max(1000, Math.min(60000, Number(req.timeoutMs ?? 15000)));
        const payload = {
            protocolVersion: "2.0",
            pluginId: req.pluginId,
            inputImagePath,
            outputImagePath,
            inputs: req.inputs,
            params: req.params,
        };
        const rawResult = await new Promise((resolve, reject) => {
            const child = spawn("python3", [scriptPath], {
                stdio: ["pipe", "pipe", "pipe"],
                timeout: timeoutMs,
            });
            let stdout = "";
            let stderr = "";
            child.stdout.on("data", (chunk) => {
                stdout += chunk.toString("utf-8");
            });
            child.stderr.on("data", (chunk) => {
                stderr += chunk.toString("utf-8");
            });
            child.on("error", (err) => {
                reject(new Error(`Python plugin host failed to spawn: ${err.message}`));
            });
            child.on("close", (code, signal) => {
                if (signal === "SIGTERM") {
                    reject(new Error(`Python plugin timed out after ${timeoutMs}ms.`));
                    return;
                }
                if (code !== 0) {
                    reject(new Error(`Python plugin exited with code ${code}: ${stderr.trim()}`));
                    return;
                }
                try {
                    resolve(JSON.parse(stdout));
                }
                catch {
                    reject(new Error("Python plugin returned invalid JSON response."));
                }
            });
            child.stdin.write(JSON.stringify(payload));
            child.stdin.end();
        });
        // If plugin wrote binary output image to outputImagePath, load and return as data URL
        const declaredOutPath = typeof rawResult.outputImagePath === "string" ? rawResult.outputImagePath : outputImagePath;
        if (declaredOutPath.startsWith(tmpDir + path.sep)) {
            try {
                const outBuf = await fs.readFile(declaredOutPath);
                return {
                    ...rawResult,
                    imageDataUrl: `data:image/png;base64,${outBuf.toString("base64")}`,
                };
            }
            catch {
                // Plugin may return metadata/analysis only without writing an image file
            }
        }
        return rawResult;
    }
    finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => { });
    }
}
