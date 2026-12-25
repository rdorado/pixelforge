export type DataType =
  | "IMAGE"
  | "MASK"
  | "COLOR"
  | "NUMBER"
  | "BOOLEAN"
  | "STRING"
  | "ENUM"
  | "KERNEL"
  | "HISTOGRAM";

export type PluginCategory =
  | "Input / Output"
  | "Color Adjustments"
  | "Filters"
  | "Threshold / Segmentation"
  | "Morphology"
  | "Image Transforms"
  | "Compositing"
  | "Analysis"
  | "Utilities";

export type CanvasViewMode =
  | "original"
  | "processed"
  | "split"
  | "composite"
  | "selected-node";

export type ActiveCanvasTool = "select" | "crop-region" | "magic-wand";
export type CompositionScope = "single" | "subtree" | "composite";
export type ThemeMode = "dark" | "light";

export type BlendMode =
  | "normal"
  | "multiply"
  | "screen"
  | "overlay"
  | "difference"
  | "darken"
  | "lighten";

export type RasterExportFormat = "png" | "jpeg" | "webp";
export type RasterExportTarget = "processed" | "region" | "composite" | "final-output";

export type PluginCapability =
  | "image:read"
  | "image:write"
  | "mask:read"
  | "mask:write"
  | "analysis:read"
  | "io:export";

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface RegionTransform {
  translateX: number;
  translateY: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
}

export interface HistogramData {
  r: number[];
  g: number[];
  b: number[];
  luma: number[];
}

export interface ImageStatisticsData {
  width: number;
  height: number;
  meanR: number;
  meanG: number;
  meanB: number;
  meanLuma: number;
  stdLuma: number;
  minLuma: number;
  maxLuma: number;
  transparentPercent: number;
  uniqueColorsSample: number;
}

export interface ColorDistributionEntry {
  hex: string;
  count: number;
  percent: number;
}

export interface RasterPayload {
  width: number;
  height: number;
  dataUrl: string;
  histogram?: HistogramData;
  statistics?: ImageStatisticsData;
}

export interface SelectionMaskPayload {
  width: number;
  height: number;
  data: Uint8Array;
  coveragePercent: number;
  previewDataUrl: string;
  bounds: NormalizedRect;
}

export interface PortDefinition {
  id: string;
  name: string;
  dataType: DataType;
  required?: boolean;
}

export type ParameterControlType =
  | "slider"
  | "number"
  | "select"
  | "boolean"
  | "color"
  | "text";

export type ParamValue = number | string | boolean;

export interface PluginParameterSchema {
  key: string;
  label: string;
  type: ParameterControlType;
  defaultValue: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ label: string; value: string }>;
  description?: string;
}

export interface PluginManifest {
  id: string;
  name: string;
  description: string;
  author: string;
  category: PluginCategory;
  version: string;
  sdkVersion: string;
  runtime: "builtin" | "javascript" | "python";
  inputs: PortDefinition[];
  outputs: PortDefinition[];
  parameters: PluginParameterSchema[];
  capabilities: PluginCapability[];
  dependencies: string[];
  missingDependencies?: string[];
  timeoutMs?: number;
  enabled: boolean;
  compatible: boolean;
  compatibilityNote?: string;
  customCode?: string;
  entrypoint?: string;
  installPath?: string;
}

export interface GraphNode {
  id: string;
  pluginId: string;
  label: string;
  position: Point2D;
  disabled: boolean;
  bypassed?: boolean;
  groupId?: string;
  params: Record<string, ParamValue>;
}

export interface GraphEdge {
  id: string;
  sourceNodeId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetPortId: string;
  dataType: DataType;
}

export interface GraphNodeGroup {
  id: string;
  label: string;
  color: string;
  nodeIds: string[];
}

export interface ProcessingGraph {
  id: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  groups?: GraphNodeGroup[];
}

export interface OperationHistoryEntry {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
}

export interface ImageNode {
  id: string;
  name: string;
  parentId: string | null;
  childrenIds: string[];
  bounds: NormalizedRect;
  transform: RegionTransform;
  blendMode: BlendMode;
  sourceImageUrl: string;
  maskDataUrl?: string;
  graph: ProcessingGraph;
  metadata: {
    tags: string[];
    notes: string;
    detectedCategory?: string;
    lastProcessedMs?: number;
  };
  history: OperationHistoryEntry[];
  visible: boolean;
  locked: boolean;
  opacity: number;
  expanded: boolean;
}

export interface ExportSettings {
  format: RasterExportFormat;
  target: RasterExportTarget;
  quality: number;
  scale: number;
  preserveTransparency: boolean;
}

export type NodeExecutionStatus =
  | "idle"
  | "running"
  | "cached"
  | "done"
  | "bypassed"
  | "error";

export interface NodeExecutionResult {
  nodeId: string;
  status: NodeExecutionStatus;
  cacheKey: string;
  durationMs: number;
  outputs: Record<string, unknown>;
  error?: string;
}

export interface GraphExecutionSnapshot {
  imageNodeId: string;
  executedAt: number;
  totalDurationMs: number;
  cacheHits: number;
  nodesExecuted: number;
  nodeResults: Record<string, NodeExecutionResult>;
  finalRaster?: RasterPayload;
  finalMask?: SelectionMaskPayload;
  outputNodeId?: string;
}

export interface VForgeProject {
  formatVersion: "2.0.0";
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  rootWidth: number;
  rootHeight: number;
  rootImageNodeId: string;
  imageNodes: Record<string, ImageNode>;
  pluginRefs: Array<{ id: string; version: string; enabled: boolean }>;
  exportSettings: ExportSettings;
}

export interface MigrationReport {
  migratedFrom: string;
  preservedRegions: number;
  preservedRasterNodes: number;
  removedVectorNodes: number;
  removedVectorTreeEntries: number;
  remappedPluginIds: number;
  notes: string[];
}

export const DEFAULT_REGION_TRANSFORM: RegionTransform = {
  translateX: 0,
  translateY: 0,
  scaleX: 1,
  scaleY: 1,
  rotationDeg: 0,
};

export const DATA_TYPE_COLORS: Record<DataType, string> = {
  IMAGE: "#3B82F6",
  MASK: "#F59E0B",
  COLOR: "#EC4899",
  NUMBER: "#22C55E",
  BOOLEAN: "#EF4444",
  STRING: "#38BDF8",
  ENUM: "#A855F7",
  KERNEL: "#14B8A6",
  HISTOGRAM: "#94A3B8",
};
