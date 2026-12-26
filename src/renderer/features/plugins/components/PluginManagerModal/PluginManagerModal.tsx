import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Code2,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import type {
  DataType,
  PluginCapability,
  PluginCategory,
  PluginManifest,
} from "@shared/types/vectorforge";
import {
  CORE_SDK_VERSION,
  NODE_CATEGORIES,
  validatePluginCompatibility,
} from "@features/plugins/services/pluginRegistry";
import { usePluginStore } from "@stores/usePluginStore";
import { useWorkspaceStore } from "@stores/useWorkspaceStore";
import { isElectronEnvironment } from "@shared/lib/platformBridge";
import { Button } from "@shared/components/Button/Button";
import styles from "./PluginManagerModal.module.css";

const DATA_TYPES: DataType[] = [
  "IMAGE",
  "MASK",
  "COLOR",
  "NUMBER",
  "BOOLEAN",
  "STRING",
  "ENUM",
  "KERNEL",
  "HISTOGRAM",
];

const ALL_CAPABILITIES: PluginCapability[] = [
  "image:read",
  "image:write",
  "mask:read",
  "mask:write",
  "analysis:read",
  "io:export",
];

const DEFAULT_CUSTOM_JS = `// VectorForge JavaScript Plugin SDK v${CORE_SDK_VERSION}
function process({ image }, params) {
  const out = new ImageData(image.width, image.height);
  const s = image.data, d = out.data;
  const boost = Number(params.warmth ?? 24);
  for (let i = 0; i < s.length; i += 4) {
    d[i] = Math.min(255, Math.max(0, s[i] + boost));
    d[i + 1] = s[i + 1];
    d[i + 2] = Math.min(255, Math.max(0, s[i + 2] - boost * 0.5));
    d[i + 3] = s[i + 3];
  }
  return { image: out };
}`;

const PYTHON_MANIFEST_TEMPLATE = `{
  "id": "community.my_opencv_filter",
  "name": "My OpenCV Filter",
  "description": "Custom Python sidecar node using temp-file binary transport.",
  "author": "Your Name",
  "category": "Filters",
  "version": "1.0.0",
  "sdkVersion": "${CORE_SDK_VERSION}",
  "runtime": "python",
  "entrypoint": "node.py",
  "timeoutMs": 15000,
  "capabilities": ["image:read", "image:write"],
  "dependencies": ["numpy", "cv2", "PIL"],
  "inputs": [{ "id": "image", "name": "Image", "dataType": "IMAGE", "required": true }],
  "outputs": [{ "id": "image", "name": "Image", "dataType": "IMAGE" }],
  "parameters": [
    { "key": "strength", "label": "Strength", "type": "slider", "defaultValue": 2.0, "min": 0.5, "max": 8.0, "step": 0.5 }
  ]
}`;

const PYTHON_SCRIPT_TEMPLATE = `import json
import sys
import cv2
import numpy as np


def main():
    try:
        payload = json.load(sys.stdin)
    except Exception as exc:
        sys.stderr.write(f"Invalid JSON input: {exc}\\n")
        sys.exit(1)

    in_path = payload.get("inputImagePath")
    out_path = payload.get("outputImagePath")
    params = payload.get("params") or {}
    strength = float(params.get("strength", 2.0))

    if not in_path or not out_path:
        print(json.dumps({}))
        return

    img = cv2.imread(in_path, cv2.IMREAD_UNCHANGED)
    if img is None:
        sys.stderr.write(f"Failed to read image: {in_path}\\n")
        sys.exit(1)

    # Apply CLAHE adaptive contrast on luminance (preserving alpha if present)
    has_alpha = img.ndim == 3 and img.shape[2] == 4
    alpha = img[:, :, 3] if has_alpha else None
    bgr = img[:, :, :3] if has_alpha else img

    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=max(0.1, strength), tileGridSize=(8, 8))
    l_out = clahe.apply(l_ch)
    result = cv2.cvtColor(cv2.merge((l_out, a_ch, b_ch)), cv2.COLOR_LAB2BGR)

    if alpha is not None:
        result = np.dstack((result, alpha))

    if not cv2.imwrite(out_path, result):
        sys.stderr.write(f"Failed to write image: {out_path}\\n")
        sys.exit(1)

    # Write ONLY the final JSON result to stdout (logs go to sys.stderr)
    print(json.dumps({"outputImagePath": out_path}))


if __name__ == "__main__":
    main()`;

export const PluginManagerModal: React.FC = () => {
  const plugins = usePluginStore((s) => s.plugins);
  const pythonEnv = usePluginStore((s) => s.pythonEnv);
  const pythonSetupBusy = usePluginStore((s) => s.pythonSetupBusy);
  const lastPythonSetupResult = usePluginStore((s) => s.lastPythonSetupResult);
  const refreshPythonEnv = usePluginStore((s) => s.refreshPythonEnv);
  const setupPythonEnv = usePluginStore((s) => s.setupPythonEnv);
  const togglePlugin = usePluginStore((s) => s.togglePlugin);
  const installPlugin = usePluginStore((s) => s.installPlugin);
  const removePlugin = usePluginStore((s) => s.removePlugin);

  const setShowPluginsModal = useWorkspaceStore((s) => s.setShowPluginsModal);
  const notify = useWorkspaceStore((s) => s.notify);
  const isElectron = isElectronEnvironment();

  useEffect(() => {
    void refreshPythonEnv();
  }, [refreshPythonEnv]);

  const allMissingPythonDeps = useMemo(() => {
    const seen = new Set<string>();
    for (const p of Object.values(plugins)) {
      if (p.runtime !== "python" || !p.missingDependencies) continue;
      for (const dep of p.missingDependencies) {
        const lower = dep.toLowerCase();
        if (lower === "python3" || lower === "python") continue;
        seen.add(dep);
      }
    }
    return Array.from(seen);
  }, [plugins]);

  const handleRunPythonSetup = async (deps: string[]) => {
    const res = await setupPythonEnv(deps);
    if (res.ok) {
      notify(
        res.installedPackages.length > 0
          ? `Installed ${res.installedPackages.join(", ")} into .venv`
          : "Python environment ready"
      );
    } else {
      notify(res.error || "Python environment setup failed");
    }
  };

  const [categoryFilter, setCategoryFilter] = useState("All");
  const [tab, setTab] = useState<"installed" | "sdk" | "python">("installed");

  const [name, setName] = useState("Warm Sepia Ink");
  const [author, setAuthor] = useState("Custom Developer");
  const [category, setCategory] = useState<PluginCategory>("Color Adjustments");
  const [inputType, setInputType] = useState<DataType>("IMAGE");
  const [outputType, setOutputType] = useState<DataType>("IMAGE");
  const [paramKey, setParamKey] = useState("warmth");
  const [paramLabel, setParamLabel] = useState("Warmth Offset");
  const [dependenciesRaw, setDependenciesRaw] = useState("");
  const [capabilities, setCapabilities] = useState<PluginCapability[]>([
    "image:read",
    "image:write",
  ]);
  const [code, setCode] = useState(DEFAULT_CUSTOM_JS);
  const [installError, setInstallError] = useState<string | null>(null);

  const pluginList = Object.values(plugins)
    .filter(
      (p) =>
        categoryFilter === "All" ||
        (categoryFilter === "External" ? p.runtime !== "builtin" : p.category === categoryFilter)
    )
    .sort((a, b) => {
      const aExt = a.runtime === "builtin" ? 1 : 0;
      const bExt = b.runtime === "builtin" ? 1 : 0;
      return aExt - bExt;
    });

  const toggleCapability = (cap: PluginCapability) => {
    setCapabilities((prev) =>
      prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap]
    );
  };

  const handleInstallCustom = (e: React.FormEvent) => {
    e.preventDefault();
    setInstallError(null);
    const id = `custom.${name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`;
    const dependencies = dependenciesRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const manifest: PluginManifest = {
      id,
      name: name.trim(),
      description: `Custom JavaScript SDK node (${inputType} -> ${outputType})`,
      author: author.trim() || "Developer",
      category,
      version: "1.0.0",
      sdkVersion: CORE_SDK_VERSION,
      runtime: "javascript",
      inputs: [{ id: "image", name: inputType, dataType: inputType, required: true }],
      outputs: [{ id: "image", name: outputType, dataType: outputType }],
      parameters: [
        {
          key: paramKey || "warmth",
          label: paramLabel || "Warmth",
          type: "slider",
          defaultValue: 24,
          min: -60,
          max: 80,
          step: 2,
        },
      ],
      capabilities,
      dependencies,
      enabled: true,
      compatible: true,
      customCode: code,
    };

    const check = validatePluginCompatibility(manifest);
    if (!check.compatible) {
      setInstallError(check.reason || "Incompatible plugin manifest");
      return;
    }

    installPlugin(manifest);
    notify(`Installed plugin "${manifest.name}"`);
    setTab("installed");
  };

  return (
    <div className={styles.backdrop}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <div>
            <h2 className={styles.title}>Plugin Manager &amp; SDK Runtime</h2>
            <p className={styles.subtitle}>
              Core SDK v{CORE_SDK_VERSION} · Automatic discovery across built-in, sandboxed
              JavaScript, and Python sidecar nodes
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPluginsModal(false)}
            className={styles.closeBtn}
          >
            <X size={16} />
          </button>
        </div>

        <div className={styles.subHeader} style={{ flexWrap: "wrap" }}>
          <div className={styles.tabGroup}>
            <button
              type="button"
              onClick={() => setTab("installed")}
              className={`${styles.tabBtn} ${tab === "installed" ? styles.tabBtnActive : ""}`}
            >
              Installed ({Object.keys(plugins).length})
            </button>
            <button
              type="button"
              onClick={() => setTab("sdk")}
              className={`${styles.tabBtn} ${tab === "sdk" ? styles.tabBtnActive : ""}`}
            >
              <Code2 size={14} />
              <span>Custom JS Plugin</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("python")}
              className={`${styles.tabBtn} ${tab === "python" ? styles.tabBtnActive : ""}`}
            >
              <Terminal size={14} />
              <span>Python Sidecar Spec</span>
            </button>
          </div>

          {tab === "installed" && (
            <div className={styles.tabGroup} style={{ flexWrap: "wrap" }}>
              {["All", "External", ...NODE_CATEGORIES].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategoryFilter(c)}
                  className={`${styles.filterBtn} ${categoryFilter === c ? styles.filterBtnActive : ""}`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={styles.body}>
          {tab === "installed" && (
            <>
              <div className={styles.envBanner}>
                <div className={styles.envRow}>
                  <div className={styles.envInfo}>
                    <div className={styles.envTitle}>
                      <Terminal size={14} />
                      <span>Managed Python Environment</span>
                      {!isElectron && (
                        <span className={styles.monoMeta}>(Desktop Electron only)</span>
                      )}
                    </div>
                    <div className={styles.envSteps}>
                      <span
                        className={
                          pythonEnv?.pythonAvailable ? styles.envStepOk : styles.envStepWarn
                        }
                      >
                        {pythonEnv?.pythonAvailable ? (
                          <CheckCircle2 size={12} />
                        ) : (
                          <ShieldAlert size={12} />
                        )}
                        <span>
                          1. Python 3:{" "}
                          {pythonEnv?.pythonAvailable
                            ? pythonEnv.pythonVersion || "Detected"
                            : "Not found"}
                        </span>
                      </span>
                      <span
                        className={pythonEnv?.venvReady ? styles.envStepOk : styles.envStepWarn}
                      >
                        {pythonEnv?.venvReady ? (
                          <CheckCircle2 size={12} />
                        ) : (
                          <ShieldAlert size={12} />
                        )}
                        <span>2. Venv: {pythonEnv?.venvReady ? "Ready" : "Not created"}</span>
                      </span>
                      <span
                        className={
                          allMissingPythonDeps.length === 0 ? styles.envStepOk : styles.envStepWarn
                        }
                      >
                        {allMissingPythonDeps.length === 0 ? (
                          <CheckCircle2 size={12} />
                        ) : (
                          <ShieldAlert size={12} />
                        )}
                        <span>
                          3. Missing deps:{" "}
                          {allMissingPythonDeps.length > 0
                            ? allMissingPythonDeps.join(", ")
                            : "None"}
                        </span>
                      </span>
                    </div>
                    {pythonEnv?.venvDir && (
                      <div className={styles.monoMeta}>Venv path: {pythonEnv.venvDir}</div>
                    )}
                    {!pythonEnv?.pythonAvailable && pythonEnv?.error && (
                      <div className={styles.error}>{pythonEnv.error}</div>
                    )}
                  </div>

                  <div className={styles.envActions}>
                    <Button
                      variant="secondary"
                      disabled={pythonSetupBusy}
                      onClick={() => void refreshPythonEnv()}
                      title="Re-check Python 3 and .venv status"
                    >
                      <RefreshCw size={13} />
                      <span>Refresh</span>
                    </Button>
                    <Button
                      variant="primary"
                      disabled={pythonSetupBusy || !isElectron}
                      onClick={() => void handleRunPythonSetup(allMissingPythonDeps)}
                    >
                      {pythonSetupBusy ? (
                        <Loader2 size={13} className={styles.spin} />
                      ) : (
                        <Download size={13} />
                      )}
                      <span>
                        {pythonSetupBusy
                          ? "Setting up…"
                          : allMissingPythonDeps.length > 0
                            ? `Install Missing Deps (${allMissingPythonDeps.length})`
                            : !pythonEnv?.venvReady
                              ? "Create Venv"
                              : "Verify Env"}
                      </span>
                    </Button>
                  </div>
                </div>

                {lastPythonSetupResult && (
                  <>
                    {!lastPythonSetupResult.ok && lastPythonSetupResult.error && (
                      <div className={styles.error}>
                        Step "{lastPythonSetupResult.step}": {lastPythonSetupResult.error}
                      </div>
                    )}
                    {lastPythonSetupResult.logs.length > 0 && (
                      <pre className={styles.envLogs}>{lastPythonSetupResult.logs.join("\n")}</pre>
                    )}
                  </>
                )}
              </div>

              <div className={styles.list}>
              {pluginList.map((p) => (
                <div key={p.id} className={styles.item}>
                  <div className={styles.itemMain}>
                    <div className={styles.itemHeader}>
                      <span className={styles.itemName}>{p.name}</span>
                      <span className={styles.monoMeta}>v{p.version}</span>
                      <span className={styles.monoMeta}>·</span>
                      <span className={styles.monoMeta}>{p.category}</span>
                      <span className={styles.monoMeta}>·</span>
                      <span className={styles.monoMeta}>{p.runtime}</span>
                    </div>
                    <p className={styles.itemDesc}>{p.description}</p>
                    <div className={styles.monoMeta}>
                      Author: {p.author} · In:{" "}
                      {p.inputs.map((i) => i.dataType).join(", ") || "None"} · Out:{" "}
                      {p.outputs.map((o) => o.dataType).join(", ") || "None"}
                    </div>
                    {(p.capabilities.length > 0 || p.dependencies.length > 0) && (
                      <div className={styles.monoMeta}>
                        Caps: {p.capabilities.join(", ") || "none"} · Deps:{" "}
                        {p.dependencies.join(", ") || "none"}
                      </div>
                    )}
                    {p.missingDependencies && p.missingDependencies.length > 0 && (
                      <div className={styles.error}>
                        Missing Python dependencies: {p.missingDependencies.join(", ")}
                      </div>
                    )}
                    {!p.compatible && p.compatibilityNote && (
                      <div className={styles.error}>{p.compatibilityNote}</div>
                    )}
                  </div>

                  <div className={styles.itemActions}>
                    <span className={p.compatible ? styles.compatOk : styles.compatWarn}>
                      {p.compatible ? <CheckCircle2 size={14} /> : <ShieldAlert size={14} />}
                      <span>{p.compatible ? "Compatible" : "Incompatible"}</span>
                    </span>

                    {p.runtime === "python" &&
                      p.missingDependencies &&
                      p.missingDependencies.length > 0 && (
                        <Button
                          variant="primary"
                          disabled={pythonSetupBusy || !isElectron}
                          onClick={() => {
                            const filtered = (p.missingDependencies || []).filter((d) => {
                              const lower = d.toLowerCase();
                              return lower !== "python3" && lower !== "python";
                            });
                            void handleRunPythonSetup(
                              filtered.length > 0 ? filtered : p.dependencies
                            );
                          }}
                        >
                          {pythonSetupBusy ? (
                            <Loader2 size={13} className={styles.spin} />
                          ) : (
                            <Download size={13} />
                          )}
                          <span>Install Deps</span>
                        </Button>
                      )}

                    <Button
                      variant={p.enabled ? "vector" : "secondary"}
                      onClick={() => togglePlugin(p.id)}
                    >
                      {p.enabled ? "Enabled" : "Disabled"}
                    </Button>

                    {p.runtime !== "builtin" && (
                      <button
                        type="button"
                        onClick={() => {
                          removePlugin(p.id);
                          notify("Removed custom plugin");
                        }}
                        className={styles.closeBtn}
                        title="Remove plugin"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              </div>
            </>
          )}

          {tab === "sdk" && (
            <form onSubmit={handleInstallCustom} className={styles.form}>
              <div className={styles.grid3}>
                <div>
                  <label className={styles.fieldLabel}>Plugin Name</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className={styles.input}
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Author</label>
                  <input
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    className={styles.input}
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PluginCategory)}
                    className={styles.input}
                  >
                    {NODE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={styles.grid4}>
                <div>
                  <label className={styles.fieldLabel}>Input Port Type</label>
                  <select
                    value={inputType}
                    onChange={(e) => setInputType(e.target.value as DataType)}
                    className={styles.input}
                  >
                    {DATA_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={styles.fieldLabel}>Output Port Type</label>
                  <select
                    value={outputType}
                    onChange={(e) => setOutputType(e.target.value as DataType)}
                    className={styles.input}
                  >
                    {DATA_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={styles.fieldLabel}>Slider Param Key</label>
                  <input
                    value={paramKey}
                    onChange={(e) => setParamKey(e.target.value)}
                    className={styles.input}
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Slider Label</label>
                  <input
                    value={paramLabel}
                    onChange={(e) => setParamLabel(e.target.value)}
                    className={styles.input}
                  />
                </div>
              </div>

              <div className={styles.grid3}>
                <div>
                  <label className={styles.fieldLabel}>Dependencies (comma-separated)</label>
                  <input
                    value={dependenciesRaw}
                    onChange={(e) => setDependenciesRaw(e.target.value)}
                    placeholder="e.g. none"
                    className={styles.input}
                  />
                </div>
                <div style={{ gridColumn: "span 2" }}>
                  <label className={styles.fieldLabel}>Capabilities</label>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, paddingTop: 4 }}>
                    {ALL_CAPABILITIES.map((cap) => (
                      <label
                        key={cap}
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11 }}
                      >
                        <input
                          type="checkbox"
                          checked={capabilities.includes(cap)}
                          onChange={() => toggleCapability(cap)}
                        />
                        <span>{cap}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className={styles.fieldLabel}>
                  Sandboxed JavaScript SDK Entrypoint (zero-recompile hot load)
                </label>
                <textarea
                  rows={10}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className={styles.codeArea}
                />
              </div>

              {installError && <div className={styles.error}>{installError}</div>}

              <div className={styles.formFooter}>
                <Button type="submit" variant="primary" size="md">
                  <Plus size={14} />
                  <span>Validate &amp; Install Plugin</span>
                </Button>
              </div>
            </form>
          )}

          {tab === "python" && (
            <div className={styles.form}>
              <p className={styles.itemDesc}>
                Desktop Electron mode scans{" "}
                <code>~/.vectorforge/plugins/&lt;plugin-id&gt;/</code> (Windows:{" "}
                <code>%USERPROFILE%\.vectorforge\plugins\&lt;plugin-id&gt;\</code>) for{" "}
                <code>plugin.vforge.json</code> manifests. Python sidecars receive binary image
                temp-file paths and parameter JSON via stdin/stdout. In Electron Desktop mode,
                VectorForge detects Python 3.x, creates a shared virtual environment at{" "}
                <code>~/.vectorforge/.venv</code> (Windows:{" "}
                <code>%USERPROFILE%\.vectorforge\.venv</code>), and installs declared{" "}
                <code>dependencies</code> when you click <strong>Create Venv</strong> or{" "}
                <strong>Install Missing Deps</strong> in the Installed tab.
              </p>
              <label className={styles.fieldLabel}>plugin.vforge.json</label>
              <textarea
                readOnly
                rows={14}
                value={PYTHON_MANIFEST_TEMPLATE}
                className={styles.codeArea}
              />
              <label className={styles.fieldLabel}>node.py (Matching v2.0 Sidecar Script)</label>
              <textarea
                readOnly
                rows={18}
                value={PYTHON_SCRIPT_TEMPLATE}
                className={styles.codeArea}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
