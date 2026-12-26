import { app } from "electron";
import { spawn } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
const LOG_PREFIX = "[VectorForge Plugins]";
function logInfo(message, meta) {
    if (meta !== undefined) {
        console.info(`${LOG_PREFIX} ${message}`, meta);
    }
    else {
        console.info(`${LOG_PREFIX} ${message}`);
    }
}
function logWarn(message, meta) {
    if (meta !== undefined) {
        console.warn(`${LOG_PREFIX} ${message}`, meta);
    }
    else {
        console.warn(`${LOG_PREFIX} ${message}`);
    }
}
function logError(message, err) {
    if (err !== undefined) {
        console.error(`${LOG_PREFIX} ${message}`, err);
    }
    else {
        console.error(`${LOG_PREFIX} ${message}`);
    }
}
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
        logInfo("Checking python3 availability (no pip dependencies declared)");
        return new Promise((resolve) => {
            const child = spawn("python3", ["--version"], { stdio: "ignore", timeout: 4000 });
            child.on("error", (err) => {
                logWarn(`python3 spawn failed: ${err.message}`);
                resolve({ pythonAvailable: false, missing: [] });
            });
            child.on("close", (code) => {
                const available = code === 0;
                logInfo(`python3 availability check finished: ${available ? "available" : `unavailable (exit code ${code})`}`);
                resolve({ pythonAvailable: available, missing: [] });
            });
        });
    }
    const checkScript = `
import importlib.util, json, sys
mods = json.loads(sys.argv[1])
missing = [label for label, mod in mods if importlib.util.find_spec(mod) is None]
print(json.dumps({"missing": missing}))
`;
    const pairs = safeDeps.map((d) => [d, moduleMap[d] || d]);
    logInfo("Checking Python dependencies", { requested: deps, checkingModules: pairs });
    return new Promise((resolve) => {
        const child = spawn("python3", ["-c", checkScript, JSON.stringify(pairs)], {
            stdio: ["ignore", "pipe", "pipe"],
            timeout: 6000,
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
            logWarn(`python3 dependency check spawn failed: ${err.message}`);
            resolve({ pythonAvailable: false, missing: safeDeps });
        });
        child.on("close", (code) => {
            if (code !== 0) {
                logWarn(`python3 dependency check exited with code ${code}`, stderr.trim() || undefined);
                resolve({ pythonAvailable: false, missing: safeDeps });
                return;
            }
            try {
                const parsed = JSON.parse(stdout);
                const missing = Array.isArray(parsed.missing) ? parsed.missing : [];
                logInfo(`Python dependency check finished`, { missing });
                resolve({
                    pythonAvailable: true,
                    missing,
                });
            }
            catch (err) {
                logWarn(`Failed to parse Python dependency check JSON output: ${stdout.trim()}`, err);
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
    logInfo(`Starting plugin discovery in directory: ${dir}`);
    try {
        await fs.mkdir(dir, { recursive: true });
        const entries = await fs.readdir(dir, { withFileTypes: true });
        logInfo(`Found ${entries.length} item(s) in plugins directory: ${dir}`);
        const manifests = [];
        let skipped = 0;
        for (const entry of entries) {
            const entryPath = path.join(dir, entry.name);
            if (!entry.isDirectory()) {
                skipped++;
                if (entry.isSymbolicLink()) {
                    logWarn(`Skipping symlink "${entry.name}" (${entryPath}) — only real subdirectories are scanned`);
                }
                else {
                    logInfo(`Skipping non-directory entry "${entry.name}"`);
                }
                continue;
            }
            const manifestPath = path.join(entryPath, "plugin.vforge.json");
            logInfo(`Inspecting plugin folder "${entry.name}" -> reading ${manifestPath}`);
            try {
                const raw = await fs.readFile(manifestPath, "utf-8");
                let parsed;
                try {
                    parsed = JSON.parse(raw);
                }
                catch (parseErr) {
                    skipped++;
                    logError(`Invalid JSON in ${manifestPath}`, parseErr);
                    continue;
                }
                const check = validateManifestShape(parsed);
                if (!check.valid) {
                    skipped++;
                    logWarn(`Invalid manifest in ${manifestPath}: ${check.reason}`);
                    continue;
                }
                const runtime = String(parsed.runtime || "python");
                const deps = Array.isArray(parsed.dependencies)
                    ? parsed.dependencies.map(String)
                    : [];
                let missingDependencies = [];
                let compatibilityNote = typeof parsed.compatibilityNote === "string"
                    ? parsed.compatibilityNote
                    : undefined;
                logInfo(`Parsed manifest "${String(parsed.id)}" (${String(parsed.name)} v${String(parsed.version)}, runtime=${runtime})`);
                if (typeof parsed.entrypoint === "string" && parsed.entrypoint.trim()) {
                    const entryFile = path.resolve(entryPath, parsed.entrypoint);
                    try {
                        await fs.access(entryFile);
                        logInfo(`Verified entrypoint exists for "${String(parsed.id)}": ${entryFile}`);
                    }
                    catch {
                        logWarn(`Entrypoint file NOT found for "${String(parsed.id)}": ${entryFile}`);
                    }
                    if (entry.name !== String(parsed.id) && (runtime === "python" || runtime === "python-spec")) {
                        logWarn(`Folder name "${entry.name}" does not match plugin id "${String(parsed.id)}". Python runner resolves scripts by pluginId folder name.`);
                    }
                }
                else if (runtime === "python" || runtime === "python-spec") {
                    logWarn(`Python plugin "${String(parsed.id)}" is missing an "entrypoint" field in ${manifestPath}`);
                }
                else if (runtime === "javascript" && typeof parsed.customCode !== "string") {
                    logWarn(`JavaScript plugin "${String(parsed.id)}" has no "customCode" string in ${manifestPath}; external JS entrypoints are not auto-loaded.`);
                }
                if (runtime === "python" || runtime === "python-spec") {
                    const depStatus = await checkPythonDependencies(deps);
                    if (!depStatus.pythonAvailable) {
                        missingDependencies = deps.length ? deps : ["python3"];
                        compatibilityNote = "python3 runtime was not found on PATH.";
                        logWarn(`Plugin "${String(parsed.id)}": python3 runtime not found on PATH`);
                    }
                    else if (depStatus.missing.length > 0) {
                        missingDependencies = depStatus.missing;
                        compatibilityNote = `Missing Python dependencies: ${depStatus.missing.join(", ")}`;
                        logWarn(`Plugin "${String(parsed.id)}": ${compatibilityNote}`);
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
                    installPath: entryPath,
                });
                logInfo(`Loaded plugin manifest "${String(parsed.id)}" from ${entryPath}`);
            }
            catch (err) {
                skipped++;
                const nodeErr = err;
                if (nodeErr?.code === "ENOENT") {
                    logWarn(`Skipping "${entry.name}": missing plugin.vforge.json at ${manifestPath}`);
                }
                else {
                    logError(`Failed reading plugin folder "${entry.name}" (${manifestPath})`, err);
                }
            }
        }
        logInfo(`Plugin discovery complete: ${manifests.length} loaded, ${skipped} skipped (from ${dir})`);
        return manifests;
    }
    catch (err) {
        logError(`Failed to access plugins directory: ${dir}`, err);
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
    logInfo(`Executing Python plugin "${req.pluginId}"`, {
        pluginsDir,
        entrypoint: req.entrypoint,
        scriptPath,
        dependencies: req.dependencies,
        timeoutMs: req.timeoutMs,
    });
    if (!scriptPath.startsWith(pluginsDir + path.sep)) {
        logError(`Blocked path traversal attempt for "${req.pluginId}": ${scriptPath}`);
        throw new Error("Blocked plugin path traversal outside ~/.vectorforge/plugins");
    }
    try {
        await fs.access(scriptPath);
    }
    catch (err) {
        logError(`Python plugin entrypoint not found at ${scriptPath}`, err);
        throw new Error(`Python plugin entrypoint not found: ${scriptPath}`);
    }
    if (req.dependencies && req.dependencies.length > 0) {
        const depCheck = await checkPythonDependencies(req.dependencies);
        if (!depCheck.pythonAvailable) {
            logError(`Cannot run "${req.pluginId}": python3 runtime is unavailable`);
            throw new Error("python3 runtime is not available on this system.");
        }
        if (depCheck.missing.length > 0) {
            logError(`Cannot run "${req.pluginId}": missing dependencies`, depCheck.missing);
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
                logError(`Python plugin "${req.pluginId}" failed to spawn`, err);
                reject(new Error(`Python plugin host failed to spawn: ${err.message}`));
            });
            child.on("close", (code, signal) => {
                if (signal === "SIGTERM") {
                    logError(`Python plugin "${req.pluginId}" timed out after ${timeoutMs}ms`);
                    reject(new Error(`Python plugin timed out after ${timeoutMs}ms.`));
                    return;
                }
                if (code !== 0) {
                    logError(`Python plugin "${req.pluginId}" exited with code ${code}: ${stderr.trim()}`);
                    reject(new Error(`Python plugin exited with code ${code}: ${stderr.trim()}`));
                    return;
                }
                if (stderr.trim()) {
                    logWarn(`Python plugin "${req.pluginId}" stderr: ${stderr.trim()}`);
                }
                try {
                    const parsed = JSON.parse(stdout);
                    logInfo(`Python plugin "${req.pluginId}" completed successfully`);
                    resolve(parsed);
                }
                catch (err) {
                    logError(`Python plugin "${req.pluginId}" returned invalid JSON stdout: ${stdout.trim()}`, err);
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
                logInfo(`Loaded output image (${outBuf.length} bytes) for "${req.pluginId}" from ${declaredOutPath}`);
                return {
                    ...rawResult,
                    imageDataUrl: `data:image/png;base64,${outBuf.toString("base64")}`,
                };
            }
            catch {
                logInfo(`No output image written at ${declaredOutPath} for "${req.pluginId}" (returning JSON payload only)`);
            }
        }
        return rawResult;
    }
    finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => { });
    }
}
