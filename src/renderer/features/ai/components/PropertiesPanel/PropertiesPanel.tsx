import React, { useState } from "react";
import {
  Activity,
  Check,
  Clock,
  Cpu,
  History,
  Loader2,
  Puzzle,
  Redo2,
  RotateCcw,
  SkipForward,
  Sliders,
  Sparkles,
  Undo2,
  Wand2,
} from "lucide-react";
import type { ImageStatisticsData, NormalizedRect } from "@shared/types/vectorforge";
import { useProjectStore } from "@stores/useProjectStore";
import { useWorkspaceStore } from "@stores/useWorkspaceStore";
import { usePluginStore } from "@stores/usePluginStore";
import {
  aiClient,
  type AIDetectedRegion,
  type AIWorkflowPlan,
  type SuggestPipelineResponse,
} from "@features/ai/services/aiClient";
import { Button } from "@shared/components/Button/Button";
import styles from "./PropertiesPanel.module.css";

type InspectorTab = "params" | "inspector" | "plugins" | "ai" | "history";

export const PropertiesPanel: React.FC = () => {
  const [tab, setTab] = useState<InspectorTab>("params");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [detectedRegions, setDetectedRegions] = useState<AIDetectedRegion[]>([]);
  const [detectSummary, setDetectSummary] = useState<string | null>(null);
  const [promptInput, setPromptInput] = useState("");
  const [workflowPlan, setWorkflowPlan] = useState<AIWorkflowPlan | null>(null);
  const [pipelineSuggestion, setPipelineSuggestion] = useState<SuggestPipelineResponse | null>(null);

  const project = useProjectStore((s) => s.project);
  const snapshots = useProjectStore((s) => s.snapshots);
  const pastCount = useProjectStore((s) => s.past.length);
  const futureCount = useProjectStore((s) => s.future.length);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const updateGraphNodeParam = useProjectStore((s) => s.updateGraphNodeParam);
  const renameGraphNode = useProjectStore((s) => s.renameGraphNode);
  const toggleBypassGraphNode = useProjectStore((s) => s.toggleBypassGraphNode);
  const toggleDisableGraphNode = useProjectStore((s) => s.toggleDisableGraphNode);
  const addGraphNode = useProjectStore((s) => s.addGraphNode);
  const createChildRegion = useProjectStore((s) => s.createChildRegion);
  const applyAIWorkflowPlan = useProjectStore((s) => s.applyAIWorkflowPlan);

  const plugins = usePluginStore((s) => s.plugins);
  const togglePlugin = usePluginStore((s) => s.togglePlugin);
  const selectedImageNodeId = useWorkspaceStore((s) => s.selectedImageNodeId);
  const selectedGraphNodeId = useWorkspaceStore((s) => s.selectedGraphNodeId);
  const pixelProbe = useWorkspaceStore((s) => s.pixelProbe);
  const notify = useWorkspaceStore((s) => s.notify);
  const setShowPluginsModal = useWorkspaceStore((s) => s.setShowPluginsModal);

  if (!project) return null;

  const selectedImageNode =
    project.imageNodes[selectedImageNodeId] || project.imageNodes[project.rootImageNodeId];
  const selectedGraphNode =
    selectedImageNode.graph.nodes.find((n) => n.id === selectedGraphNodeId) || null;
  const activePlugin = selectedGraphNode ? plugins[selectedGraphNode.pluginId] : undefined;
  const snapshot = snapshots[selectedImageNode.id];
  const nodeResult = selectedGraphNode ? snapshot?.nodeResults[selectedGraphNode.id] : undefined;
  const histogram = snapshot?.finalRaster?.histogram;
  const stats = snapshot?.finalRaster?.statistics as ImageStatisticsData | undefined;

  const buildTreeSummary = (id = project.rootImageNodeId, depth = 0): string => {
    const n = project.imageNodes[id];
    if (!n) return "";
    const line = `${"  ".repeat(depth)}- ${n.name} (${Math.round(n.bounds.width * 100)}%x${Math.round(n.bounds.height * 100)}%)`;
    const children = n.childrenIds.map((c) => buildTreeSummary(c, depth + 1)).filter(Boolean);
    return [line, ...children].join("\n");
  };

  const handleDetectRegions = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const data = await aiClient.detectRegions({
        imageDataUrl: selectedImageNode.sourceImageUrl,
        parentName: selectedImageNode.name,
        existingChildren: selectedImageNode.childrenIds,
      });
      setDetectedRegions(data.regions || []);
      setDetectSummary(data.strategySummary || null);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Failed to contact Gemini API");
    } finally {
      setAiLoading(false);
    }
  };

  const handleRunPromptWorkflow = async (customPrompt?: string) => {
    const q = (customPrompt ?? promptInput).trim();
    if (!q) return;
    if (customPrompt) setPromptInput(customPrompt);
    setAiLoading(true);
    setAiError(null);
    try {
      const data = await aiClient.promptWorkflow({
        prompt: q,
        imageDataUrl: selectedImageNode.sourceImageUrl,
        activeNodeName: selectedImageNode.name,
        treeSummary: buildTreeSummary(),
        currentGraphNodes: selectedImageNode.graph.nodes.map((n) => ({
          id: n.id,
          pluginId: n.pluginId,
          label: n.label,
        })),
      });
      setWorkflowPlan(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI workflow request failed");
    } finally {
      setAiLoading(false);
    }
  };

  const handleSuggestPipeline = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const data = await aiClient.suggestPipeline({
        regionName: selectedImageNode.name,
        width: snapshot?.finalRaster?.width ?? project.rootWidth,
        height: snapshot?.finalRaster?.height ?? project.rootHeight,
        goal: promptInput.trim() || "Balanced clarity, denoise, and color separation",
        statsSummary: stats
          ? `meanLuma=${stats.meanLuma.toFixed(1)}, stdLuma=${stats.stdLuma.toFixed(1)}, min=${stats.minLuma}, max=${stats.maxLuma}`
          : undefined,
      });
      setPipelineSuggestion(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Pipeline suggestion failed");
    } finally {
      setAiLoading(false);
    }
  };

  const isSourceNode =
    selectedGraphNode?.pluginId === "io.image_input" ||
    selectedGraphNode?.pluginId === "io.region_input";

  return (
    <aside className={styles.panel}>
      <div className={styles.tabs}>
        {(
          [
            { id: "params", label: "Params", icon: Sliders },
            { id: "inspector", label: "Inspect", icon: Activity },
            { id: "plugins", label: "Plugins", icon: Puzzle },
            { id: "ai", label: "AI", icon: Sparkles },
            { id: "history", label: "History", icon: History },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`${styles.tabBtn} ${tab === t.id ? styles.tabBtnActive : ""}`}
            >
              <Icon size={11} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className={styles.body}>
        {tab === "params" && (
          <>
            {selectedGraphNode && activePlugin ? (
              <>
                <div className={styles.sectionHeader}>
                  <div className={styles.titleRow}>
                    <input
                      value={selectedGraphNode.label}
                      onChange={(e) =>
                        renameGraphNode(selectedImageNode.id, selectedGraphNode.id, e.target.value)
                      }
                      aria-label="Node label"
                      className={styles.selectInput}
                    />
                    <span className={styles.monoDim}>v{activePlugin.version}</span>
                  </div>
                  <p className={styles.desc}>{activePlugin.description}</p>
                  <div className={styles.metaRow}>
                    <span>{activePlugin.category}</span>
                    <span>·</span>
                    <span>{activePlugin.runtime}</span>
                    {nodeResult && (
                      <>
                        <span>·</span>
                        <span>
                          {nodeResult.status} ({nodeResult.durationMs}ms)
                        </span>
                      </>
                    )}
                  </div>
                  {!isSourceNode && (
                    <div className={styles.btnGrid} style={{ marginTop: 8 }}>
                      <Button
                        variant={selectedGraphNode.bypassed ? "vector" : "secondary"}
                        onClick={() =>
                          toggleBypassGraphNode(selectedImageNode.id, selectedGraphNode.id)
                        }
                      >
                        <SkipForward size={12} />
                        <span>{selectedGraphNode.bypassed ? "Bypassed" : "Bypass"}</span>
                      </Button>
                      <Button
                        variant={selectedGraphNode.disabled ? "vector" : "secondary"}
                        onClick={() =>
                          toggleDisableGraphNode(selectedImageNode.id, selectedGraphNode.id)
                        }
                      >
                        <span>{selectedGraphNode.disabled ? "Enable" : "Disable"}</span>
                      </Button>
                    </div>
                  )}
                </div>

                {activePlugin.parameters.length === 0 ? (
                  <p className={styles.desc}>This node has no configurable parameters.</p>
                ) : (
                  <div className={styles.paramList}>
                    {activePlugin.parameters.map((param) => {
                      const val = selectedGraphNode.params[param.key] ?? param.defaultValue;
                      const isModified = val !== param.defaultValue;
                      return (
                        <div key={param.key} className={styles.paramItem}>
                          <div className={styles.paramLabelRow}>
                            <label>{param.label}</label>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              {param.type !== "boolean" && (
                                <span className={styles.paramValue}>{String(val)}</span>
                              )}
                              {isModified && (
                                <button
                                  type="button"
                                  title={`Reset to default (${String(param.defaultValue)})`}
                                  className={styles.linkBtn}
                                  onClick={() =>
                                    updateGraphNodeParam(
                                      selectedImageNode.id,
                                      selectedGraphNode.id,
                                      param.key,
                                      param.defaultValue
                                    )
                                  }
                                >
                                  <RotateCcw size={11} />
                                </button>
                              )}
                            </div>
                          </div>

                          {param.type === "slider" && (
                            <input
                              type="range"
                              min={param.min ?? 0}
                              max={param.max ?? 100}
                              step={param.step ?? 1}
                              value={Number(val)}
                              onChange={(e) =>
                                updateGraphNodeParam(
                                  selectedImageNode.id,
                                  selectedGraphNode.id,
                                  param.key,
                                  Number(e.target.value)
                                )
                              }
                              className={styles.rangeInput}
                            />
                          )}

                          {param.type === "number" && (
                            <input
                              type="number"
                              min={param.min}
                              max={param.max}
                              step={param.step ?? 1}
                              value={Number(val)}
                              onChange={(e) =>
                                updateGraphNodeParam(
                                  selectedImageNode.id,
                                  selectedGraphNode.id,
                                  param.key,
                                  Number(e.target.value)
                                )
                              }
                              className={styles.selectInput}
                            />
                          )}

                          {param.type === "color" && (
                            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <input
                                type="color"
                                value={String(val)}
                                onChange={(e) =>
                                  updateGraphNodeParam(
                                    selectedImageNode.id,
                                    selectedGraphNode.id,
                                    param.key,
                                    e.target.value
                                  )
                                }
                              />
                              <input
                                type="text"
                                value={String(val)}
                                onChange={(e) =>
                                  updateGraphNodeParam(
                                    selectedImageNode.id,
                                    selectedGraphNode.id,
                                    param.key,
                                    e.target.value
                                  )
                                }
                                className={styles.selectInput}
                              />
                            </div>
                          )}

                          {param.type === "text" && (
                            <input
                              type="text"
                              value={String(val)}
                              onChange={(e) =>
                                updateGraphNodeParam(
                                  selectedImageNode.id,
                                  selectedGraphNode.id,
                                  param.key,
                                  e.target.value
                                )
                              }
                              className={styles.selectInput}
                            />
                          )}

                          {param.type === "select" && (
                            <select
                              value={String(val)}
                              onChange={(e) =>
                                updateGraphNodeParam(
                                  selectedImageNode.id,
                                  selectedGraphNode.id,
                                  param.key,
                                  e.target.value
                                )
                              }
                              className={styles.selectInput}
                            >
                              {param.options?.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          )}

                          {param.type === "boolean" && (
                            <label className={styles.checkboxRow}>
                              <input
                                type="checkbox"
                                checked={Boolean(val)}
                                onChange={(e) =>
                                  updateGraphNodeParam(
                                    selectedImageNode.id,
                                    selectedGraphNode.id,
                                    param.key,
                                    e.target.checked
                                  )
                                }
                              />
                              <span>Enabled</span>
                            </label>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <p className={styles.desc}>
                Select a node in the Processing Graph below to edit its parameters.
              </p>
            )}

            <div className={styles.dividerTop}>
              <div className={styles.titleRow}>
                <span className={styles.sectionTitle}>Region Luma Histogram</span>
                <span className={styles.monoDim}>
                  {snapshot ? `${snapshot.totalDurationMs}ms · ${snapshot.cacheHits} cached` : "0ms"}
                </span>
              </div>
              <div className={styles.histogramBox}>
                {histogram ? (
                  histogram.luma.map((v, idx) => (
                    <div
                      key={idx}
                      className={styles.histBar}
                      style={{ height: `${Math.max(4, Math.round(v * 100))}%` }}
                    />
                  ))
                ) : (
                  <span className={styles.desc}>Computing histogram…</span>
                )}
              </div>
            </div>
          </>
        )}

        {tab === "inspector" && (
          <>
            <div className={styles.paramItem}>
              <div className={styles.titleRow}>
                <span className={styles.sectionTitle}>Image Dimensions &amp; Cache</span>
                <span className={styles.monoDim}>
                  {snapshot?.finalRaster
                    ? `${snapshot.finalRaster.width}×${snapshot.finalRaster.height}`
                    : `${project.rootWidth}×${project.rootHeight}`}
                </span>
              </div>
              <div className={styles.cardBox}>
                <div className={styles.titleRow}>
                  <span className={styles.monoDim}>DAG Exec Time</span>
                  <span className={styles.monoDim}>{snapshot?.totalDurationMs ?? 0} ms</span>
                </div>
                <div className={styles.titleRow}>
                  <span className={styles.monoDim}>Nodes Executed</span>
                  <span className={styles.monoDim}>{snapshot?.nodesExecuted ?? 0}</span>
                </div>
                <div className={styles.titleRow}>
                  <span className={styles.monoDim}>Cache Hits</span>
                  <span className={styles.monoDim}>{snapshot?.cacheHits ?? 0}</span>
                </div>
                {nodeResult && (
                  <div className={styles.titleRow}>
                    <span className={styles.monoDim}>Selected Node</span>
                    <span className={styles.monoDim}>
                      {nodeResult.status} ({nodeResult.durationMs} ms)
                    </span>
                  </div>
                )}
              </div>
            </div>

            {pixelProbe && (
              <div className={styles.dividerTop}>
                <div className={styles.titleRow}>
                  <span className={styles.sectionTitle}>Pixel Probe</span>
                  <span
                    className={styles.colorSwatch}
                    style={{
                      backgroundColor: `rgba(${pixelProbe.r}, ${pixelProbe.g}, ${pixelProbe.b}, ${pixelProbe.a / 255})`,
                    }}
                  />
                </div>
                <div className={styles.cardBox}>
                  <div className={styles.monoDim}>
                    XY: {pixelProbe.x}, {pixelProbe.y}
                  </div>
                  <div className={styles.monoDim}>
                    RGBA: {pixelProbe.r}, {pixelProbe.g}, {pixelProbe.b}, {pixelProbe.a}
                  </div>
                </div>
              </div>
            )}

            <div className={styles.dividerTop}>
              <span className={styles.sectionTitle}>RGB &amp; Luma Channels</span>
              {(["r", "g", "b", "luma"] as const).map((ch) => (
                <div key={ch} className={styles.paramItem}>
                  <span className={styles.monoDim}>{ch.toUpperCase()}</span>
                  <div className={styles.histogramBox} style={{ height: 42 }}>
                    {histogram ? (
                      histogram[ch].map((v, idx) => (
                        <div
                          key={idx}
                          className={styles.histBar}
                          style={{
                            height: `${Math.max(3, Math.round(v * 100))}%`,
                            backgroundColor:
                              ch === "r"
                                ? "#EF4444"
                                : ch === "g"
                                  ? "#22C55E"
                                  : ch === "b"
                                    ? "#3B82F6"
                                    : undefined,
                          }}
                        />
                      ))
                    ) : (
                      <span className={styles.desc}>No data</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {stats && (
              <div className={styles.dividerTop}>
                <span className={styles.sectionTitle}>Image Statistics</span>
                <div className={styles.cardBox}>
                  <div className={styles.titleRow}>
                    <span className={styles.monoDim}>Mean RGB</span>
                    <span className={styles.monoDim}>
                      {stats.meanR.toFixed(0)}, {stats.meanG.toFixed(0)}, {stats.meanB.toFixed(0)}
                    </span>
                  </div>
                  <div className={styles.titleRow}>
                    <span className={styles.monoDim}>Mean / Std Luma</span>
                    <span className={styles.monoDim}>
                      {stats.meanLuma.toFixed(1)} / {stats.stdLuma.toFixed(1)}
                    </span>
                  </div>
                  <div className={styles.titleRow}>
                    <span className={styles.monoDim}>Range Luma</span>
                    <span className={styles.monoDim}>
                      {stats.minLuma} – {stats.maxLuma}
                    </span>
                  </div>
                  <div className={styles.titleRow}>
                    <span className={styles.monoDim}>Transparency</span>
                    <span className={styles.monoDim}>
                      {stats.transparentPercent.toFixed(1)}%
                    </span>
                  </div>
                  <div className={styles.titleRow}>
                    <span className={styles.monoDim}>Unique Colors (sample)</span>
                    <span className={styles.monoDim}>{stats.uniqueColorsSample}</span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {tab === "plugins" && (
          <>
            <div className={styles.titleRow}>
              <span className={styles.sectionTitle}>
                Installed Plugins ({Object.keys(plugins).length})
              </span>
              <Button variant="secondary" onClick={() => setShowPluginsModal(true)}>
                Manage
              </Button>
            </div>
            <div className={styles.paramList}>
              {[...Object.values(plugins)]
                .sort((a, b) => (a.runtime === "builtin" ? 1 : 0) - (b.runtime === "builtin" ? 1 : 0))
                .map((p) => (
                <div key={p.id} className={styles.cardBox}>
                  <div className={styles.titleRow}>
                    <strong>{p.name}</strong>
                    <span className={styles.monoDim}>{p.runtime}</span>
                  </div>
                  <div className={styles.monoDim}>{p.category}</div>
                  {p.capabilities.length > 0 && (
                    <div className={styles.monoDim}>
                      Caps: {p.capabilities.join(", ")}
                    </div>
                  )}
                  {p.missingDependencies && p.missingDependencies.length > 0 && (
                    <div className={styles.errorBox}>
                      Missing deps: {p.missingDependencies.join(", ")}
                    </div>
                  )}
                  <div className={styles.titleRow} style={{ marginTop: 4 }}>
                    <button
                      type="button"
                      className={styles.linkBtn}
                      onClick={() => addGraphNode(selectedImageNode.id, p.id)}
                    >
                      + Add to graph
                    </button>
                    <button
                      type="button"
                      className={styles.linkBtn}
                      onClick={() => togglePlugin(p.id)}
                    >
                      {p.enabled ? "Disable" : "Enable"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "ai" && (
          <>
            <div className={styles.paramItem}>
              <div className={styles.titleRow}>
                <h3 className={styles.sectionTitle}>AI Region &amp; Pipeline Assistant</h3>
                <Cpu size={14} />
              </div>
              <p className={styles.desc}>
                Analyze the selected raster region to detect semantic objects or recommend a
                non-destructive image processing graph.
              </p>
              <div className={styles.btnGrid}>
                <Button
                  variant="primary"
                  disabled={aiLoading}
                  onClick={() => void handleDetectRegions()}
                >
                  {aiLoading ? <Loader2 size={13} className={styles.spin} /> : <Wand2 size={13} />}
                  <span>Detect Objects</span>
                </Button>
                <Button
                  variant="secondary"
                  disabled={aiLoading}
                  onClick={() => void handleSuggestPipeline()}
                >
                  <Sparkles size={13} />
                  <span>Suggest Pipeline</span>
                </Button>
              </div>
            </div>

            <div className={styles.dividerTop}>
              <label className={styles.sectionTitle}>Workflow Command Prompt</label>
              <textarea
                rows={3}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder='e.g. "Denoise shadows and boost midtone clarity" or "Isolate foreground subject with a mask"'
                className={styles.textarea}
              />
              <Button
                variant="primary"
                fullWidth
                disabled={aiLoading || !promptInput.trim()}
                onClick={() => void handleRunPromptWorkflow()}
              >
                {aiLoading ? "Analyzing Image…" : "Run AI Workflow"}
              </Button>

              <div className={styles.presetChips}>
                {[
                  "Enhance contrast and sharpen fine detail",
                  "Denoise while preserving edges",
                  "Generate a high-contrast segmentation mask",
                  "Apply moody cinematic color balance",
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void handleRunPromptWorkflow(preset)}
                    className={styles.presetBtn}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {aiError && <div className={styles.errorBox}>{aiError}</div>}

            {detectedRegions.length > 0 && (
              <div className={styles.dividerTop}>
                <div className={styles.titleRow}>
                  <span className={styles.sectionTitle}>
                    Proposed Regions ({detectedRegions.length})
                  </span>
                  <Button
                    variant="vector"
                    onClick={async () => {
                      const pb = selectedImageNode.bounds;
                      for (const r of detectedRegions) {
                        const mappedBounds: NormalizedRect = {
                          x: Math.max(0, Math.min(0.95, pb.x + r.x * pb.width)),
                          y: Math.max(0, Math.min(0.95, pb.y + r.y * pb.height)),
                          width: Math.max(0.05, Math.min(1, r.width * pb.width)),
                          height: Math.max(0.05, Math.min(1, r.height * pb.height)),
                        };
                        await createChildRegion(selectedImageNode.id, mappedBounds, r.name);
                      }
                      notify(`Added ${detectedRegions.length} AI-detected regions`);
                      setDetectedRegions([]);
                    }}
                  >
                    <Check size={12} />
                    <span>Add to Tree</span>
                  </Button>
                </div>
                {detectSummary && <p className={styles.desc}>{detectSummary}</p>}
                {detectedRegions.map((r, i) => (
                  <div key={i} className={styles.cardBox}>
                    <div className={styles.titleRow}>
                      <strong>{r.name}</strong>
                      <span className={styles.monoDim}>{r.suggestedFocus}</span>
                    </div>
                    <p className={styles.desc}>{r.rationale}</p>
                  </div>
                ))}
              </div>
            )}

            {pipelineSuggestion && (
              <div className={styles.dividerTop}>
                <span className={styles.sectionTitle}>Suggested Pipeline</span>
                <p className={styles.desc}>{pipelineSuggestion.summary}</p>
                {pipelineSuggestion.recommendedNodes.map((n, i) => (
                  <div key={i} className={styles.cardBox}>
                    <div className={styles.titleRow}>
                      <strong>{n.pluginId}</strong>
                      <button
                        type="button"
                        className={styles.linkBtn}
                        onClick={() => addGraphNode(selectedImageNode.id, n.pluginId)}
                      >
                        + Add
                      </button>
                    </div>
                    <p className={styles.desc}>{n.reason}</p>
                  </div>
                ))}
                {pipelineSuggestion.tips.length > 0 && (
                  <ul className={styles.bulletList}>
                    {pipelineSuggestion.tips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {workflowPlan && (
              <div className={styles.dividerTop}>
                <span className={styles.sectionTitle}>AI Recommendation</span>
                <p className={styles.desc}>{workflowPlan.explanation}</p>
                {workflowPlan.notes.length > 0 && (
                  <ul className={styles.bulletList}>
                    {workflowPlan.notes.map((g, idx) => (
                      <li key={idx}>{g}</li>
                    ))}
                  </ul>
                )}
                {(workflowPlan.graphAdjustments.length > 0 ||
                  workflowPlan.suggestedRegions.length > 0) && (
                  <Button
                    variant="vector"
                    fullWidth
                    onClick={async () => {
                      await applyAIWorkflowPlan(selectedImageNode.id, workflowPlan);
                      setWorkflowPlan(null);
                    }}
                  >
                    Apply Graph &amp; Region Updates
                  </Button>
                )}
              </div>
            )}
          </>
        )}

        {tab === "history" && (
          <>
            <div className={styles.paramItem}>
              <h3 className={styles.sectionTitle}>Undo / Redo</h3>
              <div className={styles.btnGrid}>
                <Button variant="secondary" disabled={pastCount === 0} onClick={() => void undo()}>
                  <Undo2 size={12} />
                  <span>Undo ({pastCount})</span>
                </Button>
                <Button
                  variant="secondary"
                  disabled={futureCount === 0}
                  onClick={() => void redo()}
                >
                  <Redo2 size={12} />
                  <span>Redo ({futureCount})</span>
                </Button>
              </div>
            </div>

            <div className={styles.dividerTop}>
              <h3 className={styles.sectionTitle}>Region Metadata</h3>
              <div className={styles.cardBox}>
                <div className={styles.monoDim}>Node ID: {selectedImageNode.id}</div>
                <div className={styles.monoDim}>
                  Bounds: x:{Math.round(selectedImageNode.bounds.x * 100)}% y:
                  {Math.round(selectedImageNode.bounds.y * 100)}% w:
                  {Math.round(selectedImageNode.bounds.width * 100)}% h:
                  {Math.round(selectedImageNode.bounds.height * 100)}%
                </div>
                <div className={styles.monoDim}>
                  Blend: {selectedImageNode.blendMode} · Opacity:{" "}
                  {Math.round(selectedImageNode.opacity * 100)}%
                </div>
                <div className={styles.desc}>
                  Tags: {selectedImageNode.metadata.tags.join(" · ") || "none"}
                </div>
              </div>
            </div>

            <div className={styles.paramItem}>
              <h3 className={styles.sectionTitle}>Operation History</h3>
              {selectedImageNode.history.map((h) => (
                <div key={h.id} className={styles.cardBox}>
                  <div className={styles.titleRow}>
                    <strong>{h.action}</strong>
                    <span className={styles.monoDim}>
                      <Clock size={10} style={{ marginRight: 3 }} />
                      {new Date(h.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className={styles.desc}>{h.detail}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
