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
export function getVenvDirectory() {
    return path.join(app.getPath("home"), ".vectorforge", ".venv");
}
export function getVenvPythonPath(venvDir = getVenvDirectory()) {
    return process.platform === "win32"
        ? path.join(venvDir, "Scripts", "python.exe")
        : path.join(venvDir, "bin", "python");
}
const IMPORT_MODULE_MAP = {
    opencv: "cv2",
    "opencv-python": "cv2",
    "opencv-python-headless": "cv2",
    cv2: "cv2",
    pillow: "PIL",
    pil: "PIL",
    numpy: "numpy",
    scipy: "scipy",
};
const PIP_PACKAGE_MAP = {
    cv2: "opencv-python-headless",
    opencv: "opencv-python-headless",
    "opencv-python": "opencv-python-headless",
    "opencv-python-headless": "opencv-python-headless",
    pil: "pillow",
    pillow: "pillow",
    numpy: "numpy",
    scipy: "scipy",
};
const SAFE_PIP_SPEC_RE = /^[a-zA-Z0-9._-]+(?:(?:==|>=|<=|>|<|~=)[a-zA-Z0-9._-]+)?$/;
function stripVersionSpec(dep) {
    return dep.replace(/(==|>=|<=|>|<|~=).*$/, "").trim().toLowerCase();
}
function normalizeDepToPipSpec(dep) {
    const trimmed = String(dep).trim();
    if (!SAFE_PIP_SPEC_RE.test(trimmed))
        return null;
    const match = /^([a-zA-Z0-9._-]+)((?:==|>=|<=|>|<|~=).*)?$/.exec(trimmed);
    if (!match)
        return null;
    const baseName = match[1].toLowerCase();
    const versionConstraint = match[2] || "";
    const mappedBase = PIP_PACKAGE_MAP[baseName] || match[1];
    return `${mappedBase}${versionConstraint}`;
}
function probePythonBinary(cmd, baseArgs) {
    return new Promise((resolve) => {
        const child = spawn(cmd, [...baseArgs, "--version"], {
            stdio: ["ignore", "pipe", "pipe"],
            timeout: 5000,
            shell: false,
        });
        let output = "";
        child.stdout.on("data", (c) => {
            output += c.toString("utf-8");
        });
        child.stderr.on("data", (c) => {
            output += c.toString("utf-8");
        });
        child.on("error", () => resolve(null));
        child.on("close", (code) => {
            const trimmed = output.trim();
            if (code === 0 && /Python\s+3\.\d+/i.test(trimmed)) {
                resolve({ cmd, baseArgs, version: trimmed });
            }
            else {
                resolve(null);
            }
        });
    });
}
/**
 * Step 1: Detects a system Python 3.x interpreter cross-platform.
 */
export async function findSystemPython() {
    const candidates = process.platform === "win32"
        ? [
            { cmd: "py", baseArgs: ["-3"] },
            { cmd: "python3", baseArgs: [] },
            { cmd: "python", baseArgs: [] },
        ]
        : [
            { cmd: "python3", baseArgs: [] },
            { cmd: "python", baseArgs: [] },
        ];
    for (const c of candidates) {
        const found = await probePythonBinary(c.cmd, c.baseArgs);
        if (found) {
            logInfo(`Detected system Python: ${found.cmd} ${found.baseArgs.join(" ")} (${found.version})`);
            return found;
        }
    }
    logWarn("No system Python 3.x interpreter was found on PATH.");
    return null;
}
/**
 * Inspects system Python 3.x and shared managed venv (~/.vectorforge/.venv).
 */
export async function getPythonEnvStatus() {
    const venvDir = getVenvDirectory();
    const venvPythonPath = getVenvPythonPath(venvDir);
    const sysPy = await findSystemPython();
    let venvReady = false;
    let venvVersion;
    try {
        await fs.access(venvPythonPath);
        const probed = await probePythonBinary(venvPythonPath, []);
        if (probed) {
            venvReady = true;
            venvVersion = probed.version;
        }
    }
    catch {
        venvReady = false;
    }
    return {
        pythonAvailable: Boolean(sysPy || venvReady),
        pythonVersion: venvVersion || sysPy?.version,
        pythonCommand: sysPy ? [sysPy.cmd, ...sysPy.baseArgs].join(" ") : undefined,
        venvDir,
        venvReady,
        venvPythonPath: venvReady ? venvPythonPath : undefined,
        error: !sysPy && !venvReady ? "Python 3.x is required but was not found on PATH." : undefined,
    };
}
async function getActivePythonRunner() {
    const venvPythonPath = getVenvPythonPath();
    try {
        await fs.access(venvPythonPath);
        const probed = await probePythonBinary(venvPythonPath, []);
        if (probed) {
            return probed;
        }
    }
    catch {
        // Fall back to system Python
    }
    return findSystemPython();
}
function runCommand(cmd, args, timeoutMs) {
    return new Promise((resolve, reject) => {
        const child = spawn(cmd, args, {
            stdio: ["ignore", "pipe", "pipe"],
            timeout: timeoutMs,
            shell: false,
        });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (c) => {
            stdout += c.toString("utf-8");
        });
        child.stderr.on("data", (c) => {
            stderr += c.toString("utf-8");
        });
        child.on("error", reject);
        child.on("close", (code, signal) => resolve({ code, signal, stdout, stderr }));
    });
}
/**
 * 3-step managed Python environment setup (invoked explicitly by user action):
 *  1. Detect system Python 3.x.
 *  2. Detect or create shared venv (~/.vectorforge/.venv).
 *  3. Install validated pip requirements into the venv.
 */
export async function setupPythonEnvironment(deps = []) {
    const logs = [];
    const pushLog = (line, level = "info") => {
        logs.push(line);
        if (level === "error")
            logError(line);
        else if (level === "warn")
            logWarn(line);
        else
            logInfo(line);
    };
    const venvDir = getVenvDirectory();
    const venvPythonPath = getVenvPythonPath(venvDir);
    // Step 1: Detect Python 3.x
    pushLog("Step 1/3: Detecting Python 3.x…");
    const sysPy = await findSystemPython();
    let venvReady = false;
    try {
        await fs.access(venvPythonPath);
        venvReady = Boolean(await probePythonBinary(venvPythonPath, []));
    }
    catch {
        venvReady = false;
    }
    if (!sysPy && !venvReady) {
        const err = "Python 3.x is required but was not found on PATH. Install Python 3.10+ and retry.";
        pushLog(err, "error");
        return {
            ok: false,
            step: "detect-python",
            status: await getPythonEnvStatus(),
            installedPackages: [],
            failedPackages: [],
            logs,
            error: err,
        };
    }
    pushLog(sysPy
        ? `Found ${sysPy.version} (${[sysPy.cmd, ...sysPy.baseArgs].join(" ")})`
        : `Using existing virtual environment Python at ${venvPythonPath}`);
    // Step 2: Detect or create shared venv
    pushLog(`Step 2/3: Checking virtual environment at ${venvDir}…`);
    if (venvReady) {
        pushLog(`Existing virtual environment ready: ${venvPythonPath}`);
    }
    else if (sysPy) {
        pushLog(`Creating virtual environment at ${venvDir}…`);
        await fs.mkdir(path.dirname(venvDir), { recursive: true });
        try {
            const res = await runCommand(sysPy.cmd, [...sysPy.baseArgs, "-m", "venv", venvDir], 120000);
            if (res.signal === "SIGTERM") {
                throw new Error("Timed out creating Python virtual environment.");
            }
            if (res.code !== 0) {
                const detail = (res.stderr || res.stdout).trim();
                await fs.rm(venvDir, { recursive: true, force: true }).catch(() => { });
                const isDebianVenvMissing = /ensurepip|python3-venv|No module named venv/i.test(detail);
                const friendly = isDebianVenvMissing
                    ? "Python 'venv' module is unavailable. On Debian/Ubuntu run: sudo apt install python3-venv"
                    : `Failed to create virtual environment (exit ${res.code}): ${detail}`;
                pushLog(friendly, "error");
                return {
                    ok: false,
                    step: "create-venv",
                    status: await getPythonEnvStatus(),
                    installedPackages: [],
                    failedPackages: [],
                    logs,
                    error: friendly,
                };
            }
            venvReady = Boolean(await probePythonBinary(venvPythonPath, []));
            if (!venvReady) {
                throw new Error(`Virtual environment created, but ${venvPythonPath} failed to execute.`);
            }
            pushLog(`Created virtual environment successfully: ${venvPythonPath}`);
        }
        catch (err) {
            await fs.rm(venvDir, { recursive: true, force: true }).catch(() => { });
            const message = err instanceof Error ? err.message : String(err);
            pushLog(message, "error");
            return {
                ok: false,
                step: "create-venv",
                status: await getPythonEnvStatus(),
                installedPackages: [],
                failedPackages: [],
                logs,
                error: message,
            };
        }
    }
    // Step 3: Install declared requirements (if any)
    const uniqueSpecs = Array.from(new Set(deps
        .map((d) => normalizeDepToPipSpec(d))
        .filter((spec) => Boolean(spec))));
    const rejectedSpecs = deps
        .map((d) => String(d).trim())
        .filter((d) => d && !SAFE_PIP_SPEC_RE.test(d));
    if (rejectedSpecs.length > 0) {
        pushLog(`Rejected unsafe/invalid dependency spec(s): ${rejectedSpecs.join(", ")}`, "warn");
    }
    if (uniqueSpecs.length === 0) {
        pushLog("Step 3/3: No additional pip dependencies requested. Environment is ready.");
        return {
            ok: true,
            step: "done",
            status: await getPythonEnvStatus(),
            installedPackages: [],
            failedPackages: rejectedSpecs,
            logs,
        };
    }
    pushLog(`Step 3/3: Installing ${uniqueSpecs.join(", ")} into ${venvDir}…`);
    try {
        const pipRes = await runCommand(venvPythonPath, ["-m", "pip", "install", "--no-input", "--disable-pip-version-check", ...uniqueSpecs], 180000);
        if (pipRes.stdout.trim()) {
            for (const line of pipRes.stdout.trim().split(/\r?\n/).slice(-8)) {
                pushLog(`pip: ${line}`);
            }
        }
        if (pipRes.signal === "SIGTERM") {
            throw new Error("Timed out installing Python dependencies via pip.");
        }
        if (pipRes.code !== 0) {
            const detail = (pipRes.stderr || pipRes.stdout).trim();
            const err = `pip install failed (exit ${pipRes.code}): ${detail}`;
            pushLog(err, "error");
            return {
                ok: false,
                step: "install-deps",
                status: await getPythonEnvStatus(),
                installedPackages: [],
                failedPackages: uniqueSpecs,
                logs,
                error: err,
            };
        }
        // Record marker file for visibility
        const markerPath = path.join(venvDir, ".vf-installed-deps.json");
        let existingMarker = [];
        try {
            const raw = await fs.readFile(markerPath, "utf-8");
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.packages))
                existingMarker = parsed.packages;
        }
        catch {
            // ignore missing marker
        }
        const merged = Array.from(new Set([...existingMarker, ...uniqueSpecs]));
        await fs.writeFile(markerPath, JSON.stringify({ updatedAt: new Date().toISOString(), packages: merged }, null, 2), "utf-8");
        pushLog(`Installed dependencies successfully: ${uniqueSpecs.join(", ")}`);
        return {
            ok: true,
            step: "done",
            status: await getPythonEnvStatus(),
            installedPackages: uniqueSpecs,
            failedPackages: rejectedSpecs,
            logs,
        };
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        pushLog(message, "error");
        return {
            ok: false,
            step: "install-deps",
            status: await getPythonEnvStatus(),
            installedPackages: [],
            failedPackages: uniqueSpecs,
            logs,
            error: message,
        };
    }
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
 * Checks whether Python 3.x is available (preferring ~/.vectorforge/.venv)
 * and which declared pip modules are missing.
 */
export async function checkPythonDependencies(deps) {
    const safeDeps = deps
        .map((d) => stripVersionSpec(String(d)))
        .filter((d) => /^[a-z0-9_.-]+$/.test(d));
    const runner = await getActivePythonRunner();
    if (!runner) {
        logWarn("No Python 3.x interpreter available for dependency check.");
        return { pythonAvailable: false, missing: safeDeps };
    }
    if (safeDeps.length === 0) {
        logInfo(`Python ready (${runner.cmd}, no pip dependencies declared)`);
        return { pythonAvailable: true, missing: [] };
    }
    const checkScript = `
import importlib.util, json, sys
mods = json.loads(sys.argv[1])
missing = [label for label, mod in mods if importlib.util.find_spec(mod) is None]
print(json.dumps({"missing": missing}))
`;
    const pairs = safeDeps.map((d) => [d, IMPORT_MODULE_MAP[d] || d]);
    logInfo(`Checking Python dependencies using ${runner.cmd}`, {
        requested: deps,
        checkingModules: pairs,
    });
    try {
        const res = await runCommand(runner.cmd, [...runner.baseArgs, "-c", checkScript, JSON.stringify(pairs)], 6000);
        if (res.code !== 0) {
            logWarn(`Python dependency check exited with code ${res.code}`, res.stderr.trim() || undefined);
            return { pythonAvailable: false, missing: safeDeps };
        }
        const parsed = JSON.parse(res.stdout);
        const missing = Array.isArray(parsed.missing) ? parsed.missing : [];
        logInfo("Python dependency check finished", { missing });
        return { pythonAvailable: true, missing };
    }
    catch (err) {
        logWarn("Failed running Python dependency check", err);
        return { pythonAvailable: true, missing: safeDeps };
    }
}
/**
 * Scans ~/.vectorforge/plugins for plugin.vforge.json manifests without
 * executing untrusted plugin code or installing packages during discovery.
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
                        compatibilityNote = "Python 3.x runtime was not found on PATH.";
                        logWarn(`Plugin "${String(parsed.id)}": ${compatibilityNote}`);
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
 * Isolated subprocess runner for Python sidecar plugins (prefers ~/.vectorforge/.venv).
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
    const runner = await getActivePythonRunner();
    if (!runner) {
        logError(`Cannot run "${req.pluginId}": Python 3.x runtime is unavailable`);
        throw new Error("Python 3.x runtime is not available on this system.");
    }
    if (req.dependencies && req.dependencies.length > 0) {
        const depCheck = await checkPythonDependencies(req.dependencies);
        if (!depCheck.pythonAvailable) {
            logError(`Cannot run "${req.pluginId}": Python 3.x runtime is unavailable`);
            throw new Error("Python 3.x runtime is not available on this system.");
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
            const child = spawn(runner.cmd, [...runner.baseArgs, scriptPath], {
                stdio: ["pipe", "pipe", "pipe"],
                timeout: timeoutMs,
                shell: false,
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
