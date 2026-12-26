import React, { useState } from "react";
import { CheckCircle2, Code2, Plus, ShieldAlert, Terminal, Trash2, X } from "lucide-react";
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

export const PluginManagerModal: React.FC = () => {
  const plugins = usePluginStore((s) => s.plugins);
  const togglePlugin = usePluginStore((s) => s.togglePlugin);
  const installPlugin = usePluginStore((s) => s.installPlugin);
  const removePlugin = usePluginStore((s) => s.removePlugin);

  const setShowPluginsModal = useWorkspaceStore((s) => s.setShowPluginsModal);
  const notify = useWorkspaceStore((s) => s.notify);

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
                Desktop Electron mode scans <code>~/.vectorforge/plugins/&lt;plugin-id&gt;/</code>{" "}
                for <code>plugin.vforge.json</code> manifests. Python sidecars receive binary
                image temp-file paths and parameter JSON via stdin/stdout, keeping pixel transport
                fast and safe with dependency verification and hard execution timeouts.
              </p>
              <label className={styles.fieldLabel}>plugin.vforge.json Template</label>
              <textarea
                readOnly
                rows={16}
                value={PYTHON_MANIFEST_TEMPLATE}
                className={styles.codeArea}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
