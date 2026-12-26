export interface ArchitectureSection {
  number: number;
  title: string;
  category: "Product & Domain" | "Core Platform" | "Data & Interfaces" | "Roadmap & Security";
  summary: string;
  markdown: string;
}

export const ARCHITECTURE_DELIVERABLES: ArchitectureSection[] = [
  {
    number: 1,
    title: "Product Overview & Requirements",
    category: "Product & Domain",
    summary: "Vision, personas, and non-destructive node-based image processing workflows.",
    markdown: `### 1.1 Product Vision
VectorForge v2.0.0 is a non-destructive, node-based image processing studio inspired by ComfyUI, Blender Compositor, Photoshop, and GIMP. It decomposes raster imagery into an arbitrary-depth **Image Tree** where every region owns an independent **Processing Graph** DAG, blend mode, opacity, and optional selection mask.

### 1.2 Core Capabilities
1. **Hierarchical Image Regions**: Crop, duplicate, reorder, lock, toggle visibility, blend, and merge nested regions non-destructively.
2. **Typed DAG Processing Engine**: Branching, merging, cycle prevention, port type validation, memoization caching, lazy evaluation, bypass, disable, and grouping.
3. **9-Category Pixel Engine**: Input/Output, Color Adjustments, Filters, Threshold/Segmentation, Morphology, Image Transforms, Compositing, Analysis, and Utilities.
4. **Extensible Plugin Runtime**: Built-in manifests, sandboxed JavaScript SDK nodes, and Electron Python sidecar nodes using temp-file binary image transport.
5. **Multi-Mode Canvas**: Original, Processed, Split Compare (draggable divider), Composite, and Selected Node preview modes with live pixel probing.
6. **Raster Export**: Non-destructive PNG, JPEG, and WebP export with scaling, quality, transparency, and target selection.`,
  },
  {
    number: 2,
    title: "Domain Model (v2.0.0)",
    category: "Product & Domain",
    summary: "Aggregate roots, value objects, and typed DAG data-flow primitives.",
    markdown: `### 2.1 Core Aggregates
- **VForgeProject (\`formatVersion: "2.0.0"\`)**: Owns canonical dimensions, \`imageNodes\`, \`pluginRefs\`, and raster \`exportSettings\`.
- **ImageNode**: Normalized root-relative bounds (\`NormalizedRect\`), \`transform\`, \`blendMode\`, \`opacity\`, \`locked\`, \`sourceImageUrl\`, optional \`maskDataUrl\`, local \`ProcessingGraph\`, and \`OperationHistoryEntry[]\`.
- **ProcessingGraph**: Arbitrary Directed Acyclic Graph (\`GraphNode[]\`, \`GraphEdge[]\`, \`GraphNodeGroup[]\`) executed topologically with per-region output caching.
- **PluginManifest**: Declarative SDK v2.0.0 schema defining ports, UI parameters, capabilities, dependencies, runtime, and compatibility diagnostics.

### 2.2 Typed Socket System
All connections enforce strict port compatibility across 9 canonical types:
\`IMAGE\`, \`MASK\`, \`COLOR\`, \`NUMBER\`, \`BOOLEAN\`, \`STRING\`, \`ENUM\`, \`KERNEL\`, \`HISTOGRAM\`.`,
  },
  {
    number: 3,
    title: "Desktop & Web Architecture",
    category: "Product & Domain",
    summary: "Electron Main/Preload/Renderer separation with transparent Express/Vite web preview.",
    markdown: `### 3.1 Process Boundaries
- **Electron Main (\`electron/main/\`)**: Native dialogs (\`.vforge\`, PNG/JPEG/WebP export), plugin discovery (\`~/.vectorforge/plugins/\`), Python dependency checking, temp-file Python sidecar execution, and server-side Gemini AI handlers.
- **Preload Bridge (\`electron/preload/index.ts\`)**: Minimal typed \`window.vectorforge\` contract via \`contextBridge\` with \`contextIsolation: true\`, \`nodeIntegration: false\`, and \`sandbox: true\`.
- **Renderer (\`src/renderer/\`)**: React 19 + TypeScript + Zustand + CSS Modules with Light/Dark theme tokens and Web Worker filter support.`,
  },
  {
    number: 4,
    title: "Plugin System & Sandboxing",
    category: "Core Platform",
    summary: "Built-in, sandboxed JavaScript, and Python sidecar plugin runtimes.",
    markdown: `### 4.1 Unified Manifest Contract
All built-in image operations and third-party add-ons share the exact same \`PluginManifest\` structure (\`CORE_SDK_VERSION = "2.0.0"\`).

### 4.2 Security & Isolation
- **JavaScript Sandbox**: Shadows browser/Node/Electron globals, checks declared \`capabilities\` (\`image:read\`, \`mask:read\`, etc.), and enforces execution timeouts.
- **Python Sidecar (\`electron/main/pluginHost.ts\`)**: Validates manifest shape, probes \`numpy/cv2/PIL/scipy\` availability via \`importlib.util.find_spec\`, guards against path traversal, transports binary images through temp files (never huge JSON pixel arrays), enforces hard process timeouts, and requires the folder name to match the sanitized \`pluginId\`.

### 4.3 Discovery Logging & Legacy Compatibility
- Emits structured \`[VectorForge Plugins]\` logs across Electron startup (resolved plugins dir and preload path), IPC handlers, directory scans (skipped entries, symlinks, invalid JSON, missing entrypoints, folder-name mismatches, Python stderr/exit codes), and renderer registration.
- In Web Preview (no \`window.vectorforge\` bridge), logs explain that local \`%USERPROFILE%\\.vectorforge\\plugins\` (Windows) / \`~/.vectorforge/plugins\` (macOS/Linux) scanning requires Electron Desktop mode.
- \`usePluginStore\` maps legacy v1.0.0 categories and port \`dataType\` names (with console warnings) and normalizes missing arrays; external plugins appear first in the Add Node menu (**Custom / External Plugins**), Plugin Manager (**External** filter), and Inspector **Plugins** tab.`,
  },
  {
    number: 5,
    title: "DAG Execution Engine",
    category: "Core Platform",
    summary: "Kahn topological sort, cycle prevention, memoization caching, and lazy evaluation.",
    markdown: `### 5.1 Execution Pipeline
- **Cycle Prevention**: \`wouldCreateCycle()\` blocks cyclic edges before committing to state.
- **Memoization Cache**: Per-region cache keys hash node plugin ID, version, bypass/disabled state, params, and upstream keys so downstream tweaks never re-run unchanged upstream branches.
- **Lazy Evaluation**: When inspecting a selected node, only upstream dependencies required by that node are evaluated.
- **Stale-Run Cancellation**: Monotonic run tokens discard superseded async executions during rapid slider drags.`,
  },
  {
    number: 6,
    title: "Persistence & v1.0.0 Migration",
    category: "Data & Interfaces",
    summary: "Versioned .vforge v2.0.0 storage with automatic legacy vector-node stripping.",
    markdown: `### 6.1 Migration Engine
Opening a legacy v1.0.0 \`.vforge\` file or loading old \`localStorage\` state runs \`migrateProjectIfNeeded()\`, which preserves every image region and raster processing node, remaps compatible legacy plugin IDs, strips obsolete vectorization nodes and Vector Tree entries, and surfaces a \`MigrationReport\` banner in the workspace.`,
  },
  {
    number: 7,
    title: "IPC, API & State Architecture",
    category: "Data & Interfaces",
    summary: "Electron IPC channels, Express AI routes, and decoupled Zustand stores.",
    markdown: `### 7.1 Channels & AI Endpoints
- Dialogs: \`dialog:open-project\`, \`dialog:save-project\`, \`dialog:open-image\`, \`dialog:export-raster\`
- Plugins: \`plugins:discover-local\`, \`plugins:check-python-deps\`, \`plugins:run-python\`
- AI: \`/api/ai/detect-regions\`, \`/api/ai/prompt-workflow\`, \`/api/ai/suggest-pipeline\`

### 7.2 Zustand Stores
- **\`useProjectStore\`**: Persistent document, 40-step Undo/Redo stack, region tree, and DAG graph operations.
- **\`useWorkspaceStore\`**: High-frequency viewport state, multi-selection, clipboard, split divider, pixel probe, and docking layout.
- **\`usePluginStore\`**: Normalized registry of built-in, custom JS, and discovered Python plugins.`,
  },
  {
    number: 8,
    title: "Raster Export Pipeline",
    category: "Roadmap & Security",
    summary: "Multi-format PNG, JPEG, and WebP rendering with compositing and scale controls.",
    markdown: `### 8.1 Export Targets
\`src/renderer/features/raster/engine/rasterExport.ts\` composites visible regions (with opacity and blend modes) or isolated region/node outputs to PNG, JPEG, or WebP with configurable scale, quality, and transparency handling.`,
  },
];
