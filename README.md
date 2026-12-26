# VectorForge

**VectorForge** (v2.0.0) is a non-destructive, node-based raster image processing studio built on **Electron** (Main / Preload / Renderer), **React 19**, **TypeScript**, **Zustand**, **CSS Modules**, and the **`@google/genai`** Interactions API.

Inspired by **ComfyUI**, **Blender Compositor**, **Photoshop**, and **GIMP**, VectorForge organizes raster images into a hierarchical **Image Tree** where every spatial region owns an independent **Processing Graph** (typed DAG), blend mode, opacity, transform, optional mask, and non-destructive raster export settings.

> **Note:** Legacy v1.0.0 vectorization / SVG tracing / Vector Tree features have been removed. Opening an older v1.0.0 `.vforge` project automatically migrates it to v2.0.0, preserving image regions and raster nodes while stripping obsolete vectorization nodes.

---

## Table of Contents

1. [Installation & Setup (Linux & Windows)](#1-installation--setup-linux--windows)
2. [Debugging & Plugin Logging Guide](#2-debugging--plugin-logging-guide)
3. [How to Add Custom Plugins (JS & Python)](#3-how-to-add-custom-plugins-js--python)
4. [User Functionalities & Studio Guide](#4-user-functionalities--studio-guide)
5. [Repository Structure](#5-repository-structure)
6. [Electron Architecture, IPC & Security](#6-electron-architecture-ipc--security)
7. [CSS Token System & State Management](#7-css-token-system--state-management)
8. [Core Domain & DAG Execution Engine](#8-core-domain--dag-execution-engine)
9. [Developer Notes](#9-developer-notes)

---

## 1. Installation & Setup (Linux & Windows)

### Prerequisites
- **Node.js**: v22.x LTS or newer (`node -v`) and **npm** (`npm -v`).
- **Python 3.10+**: Required for external `python` sidecar plugins (`python3 --version`).
- **Gemini API Key** (optional): Required only for the AI assistant tools (`Detect Objects`, `Suggest Pipeline`, `Run AI Workflow`).

### Environment Variables
Create a `.env` file in the repository root (based on `.env.example`):

```env
GEMINI_API_KEY="your-gemini-api-key"
APP_URL="http://localhost:3000"
```

> **Security Note:** `GEMINI_API_KEY` is read strictly on the server (`server.ts`) or in the Electron Main process (`electron/main/aiService.ts`). Never prefix it with `VITE_` or expose it to renderer code.

---

### Setup on Linux (Ubuntu / Debian / Fedora / Arch)

1. **Install system prerequisites**:
   ```bash
   sudo apt update
   sudo apt install -y nodejs npm python3 python3-pip python3-venv
   ```
   *(If launching Electron natively on Linux, ensure Chromium desktop libraries are installed: `libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2`.)*

2. **Install Node dependencies**:
   ```bash
   npm install
   ```

3. **Run in Web / Express Preview Mode** (serves Vite + Gemini `/api/ai/*` on port `3000`):
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.
   *(Note: Web Preview cannot scan local `~/.vectorforge/plugins` folders because browser sandboxing blocks filesystem access.)*

4. **Run as a Native Electron Desktop App** (required for local disk plugin discovery and Python sidecars):
   ```bash
   npm install -D electron electron-builder
   npm run build
   npm run build:electron
   npx electron .
   ```

   To run Electron against the live Vite dev server:
   ```bash
   # Terminal 1
   npx vite --port 3000

   # Terminal 2
   npm run build:electron
   VITE_DEV_SERVER_URL=http://localhost:3000 npx electron .
   ```

---

### Setup on Windows (Windows 10 / 11 PowerShell)

1. **Install prerequisites**:
   - Install **Node.js 22 LTS** (`winget install OpenJS.NodeJS.LTS` or `https://nodejs.org`).
   - Install **Python 3.11+** from `https://python.org` (check **"Add python.exe to PATH"**).
   - **Important for Python plugins on Windows**: `electron/main/pluginHost.ts` spawns `python3`. Verify `python3 --version` works in PowerShell. If only `python` exists, enable the Windows App Execution Alias for `python3` or copy/symlink `python.exe` to `python3.exe`.

2. **Install dependencies and create `.env`**:
   ```powershell
   npm install
   Copy-Item .env.example .env
   notepad .env
   ```

3. **Run as a Native Electron Desktop App**:
   ```powershell
   npm install -D electron electron-builder
   npm run build
   npm run build:electron
   npx electron .
   ```

   Against the live Vite dev server in PowerShell:
   ```powershell
   # Terminal 1
   npx vite --port 3000

   # Terminal 2
   npm run build:electron
   $env:VITE_DEV_SERVER_URL="http://localhost:3000"
   npx electron .
   ```

### NPM Scripts Reference
| Command | Action | Notes |
| --- | --- | --- |
| `npm run dev` | `tsx server.ts` | Starts Express + Vite middleware on port `3000`. |
| `npm run build` | `vite build` | Bundles React renderer into `dist/` and copies `src/assets`. |
| `npm run build:electron` | `tsc -p electron/tsconfig.json && tsc -p electron/tsconfig.preload.json ...` | Compiles Electron Main, Preload (`dist-electron/preload/index.cjs`), and IPC contracts. |
| `npm run lint` | `tsc --noEmit && tsc -p electron/tsconfig.json --noEmit && tsc -p electron/tsconfig.preload.json --noEmit` | Type-checks renderer, Electron main, and preload targets. |
| `npm start` | `node server.ts` | Production Express server (`NODE_ENV=production`). |
| `npm run clean` | `rm -rf dist dist-electron server.js` | Cleans build artifacts. |

---

## 2. Debugging & Plugin Logging Guide

### 2.1 Type-Checking All Compilation Targets
```bash
npm run lint
```

### 2.2 `[VectorForge Plugins]` Diagnostic Logs
Both the **Electron Main process terminal** and the **Renderer DevTools console** (`F12` / `Ctrl+Shift+I`) emit structured `[VectorForge Plugins]` logs covering the full discovery and execution lifecycle:

- **Electron Startup (`electron/main/index.ts` & `windowManager.ts`)**:
  - Logs the exact evaluated plugins directory (`getUserPluginsDirectory()`, e.g., `C:\Users\<username>\.vectorforge\plugins` on Windows or `/home/<user>/.vectorforge/plugins` on Linux).
  - Logs the resolved preload script path (`isDev`, `preload=.../dist-electron/preload/index.cjs`).
- **Directory Scan (`electron/main/pluginHost.ts`)**:
  - Lists item counts in the plugins folder and warns on skipped entries (symlinks, non-directories, missing `plugin.vforge.json`, invalid JSON, schema validation errors).
  - Verifies whether declared `entrypoint` files exist and warns if a Python plugin's folder name does not match its `id`.
  - Logs `python3` availability and missing pip module checks (`numpy`, `cv2`, `PIL`, `scipy`).
  - Logs summary counts (`X loaded, Y skipped`) and IPC round-trips (`electron/main/ipcHandlers.ts`).
- **Renderer Bridge & Store (`platformBridge.ts` & `usePluginStore.ts`)**:
  - In **Electron mode**, logs the resolved `pluginsDir`, every registered plugin (`id`, `name`, `version`, `category`, `runtime`, `enabled`, `installPath`), compatibility warnings, and any legacy category/port remappings.
  - In **Web Preview mode** (`window.vectorforge` is `undefined`), clearly logs that browser security cannot resolve your OS username or scan `%USERPROFILE%\.vectorforge\plugins` (Windows) / `~/.vectorforge/plugins` (macOS/Linux).
- **Subprocess Execution**:
  - Logs `scriptPath`, `timeoutMs`, exit codes, `stderr`, invalid JSON stdout, and output image temp-file size.

### 2.3 Debugging Electron Main & Web Workers
- Attach Node inspector to Electron Main: `npx electron --inspect=5858 .` and inspect via `chrome://inspect`.
- Inspect `processingWorker.ts` in DevTools → **Sources** → **Threads**.
- Check `/api/health` on port `3000` in Web Preview mode to confirm Express and `hasGeminiKey`.

### 2.4 Testing a Python Plugin from the CLI
Write debug output to `sys.stderr`, and print **only** one JSON object to `stdout`:

- **Linux / macOS**:
  ```bash
  echo '{"protocolVersion":"2.0","pluginId":"community.my_filter","inputImagePath":null,"outputImagePath":"/tmp/out.png","inputs":{},"params":{"strength":2.0}}' \
    | python3 ~/.vectorforge/plugins/community.my_filter/node.py
  ```
- **Windows (PowerShell)**:
  ```powershell
  '{"protocolVersion":"2.0","pluginId":"community.my_filter","inputImagePath":null,"outputImagePath":"C:\\Temp\\out.png","inputs":{},"params":{"strength":2.0}}' | `
    python3 "$env:USERPROFILE\.vectorforge\plugins\community.my_filter\node.py"
  ```

---

## 3. How to Add Custom Plugins (JS & Python)

VectorForge uses a unified `PluginManifest` contract (`CORE_SDK_VERSION = "2.0.0"`) for built-in nodes, sandboxed JavaScript plugins, and Electron Python sidecar plugins.

### 3.1 Plugin Directory Layout
External desktop plugins are scanned automatically on startup from:
- **Linux / macOS**: `~/.vectorforge/plugins/<plugin-id>/`
- **Windows**: `%USERPROFILE%\.vectorforge\plugins\<plugin-id>\`

> **Naming Rule**: For Python plugins, the subdirectory name **must match** the sanitized `id` field in `plugin.vforge.json` (allowed characters: `a-z`, `A-Z`, `0-9`, `.`, `_`, `-`). `pluginHost.ts` rejects any path traversal outside the plugins root. Real subdirectories are required (symlinks are skipped with a warning in the logs).

```text
~/.vectorforge/plugins/community.my_opencv_filter/
├── plugin.vforge.json
└── node.py
```

### 3.2 Manifest Schema (`plugin.vforge.json`)
`usePluginStore` accepts `sdkVersion` major versions `1` and `2`, automatically normalizes missing `inputs`/`outputs`/`parameters` arrays, and maps legacy v1 category/port names (with console warnings).

```json
{
  "id": "community.my_opencv_filter",
  "name": "My OpenCV Filter",
  "description": "Custom Python sidecar node using temp-file binary transport.",
  "author": "Your Name",
  "category": "Filters",
  "version": "1.0.0",
  "sdkVersion": "2.0.0",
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
}
```

#### Canonical v2.0.0 Categories (`NODE_CATEGORIES`)
`Input / Output`, `Color Adjustments`, `Filters`, `Threshold / Segmentation`, `Morphology`, `Image Transforms`, `Compositing`, `Analysis`, `Utilities`.

#### Legacy v1.0.0 Compatibility Mapping
If an older plugin uses legacy categories or port types, `usePluginStore` automatically maps them and logs a warning:
- **Categories**: `Raster` → `Filters`, `Selection` → `Threshold / Segmentation`, `Utility` / `Vector` / `AI` → `Utilities` (unknown values default to `Utilities`).
- **Port Data Types**: `RasterImage` → `IMAGE`, `SelectionMask` → `MASK`, `Text` / `Prompt` → `STRING`, `Number` → `NUMBER`, `Boolean` → `BOOLEAN`, `Color` → `COLOR`.

### 3.3 Python Sidecar Protocol (`node.py`, v2.0)
Rather than embedding huge pixel arrays in JSON, `pluginHost.ts` writes the input buffer to a temporary image file and reads back the output image file:

- **`stdin` JSON**:
  ```json
  {
    "protocolVersion": "2.0",
    "pluginId": "community.my_opencv_filter",
    "inputImagePath": "/tmp/vf-py-xxx/input.png",
    "outputImagePath": "/tmp/vf-py-xxx/output.png",
    "inputs": {},
    "params": { "strength": 2.0 }
  }
  ```
- **`stdout` JSON**: `{ "outputImagePath": "/tmp/vf-py-xxx/output.png" }` (or `{}` if no image was written). If a file exists at `outputImagePath`, `pluginHost.ts` encodes it back as `imageDataUrl`.
- **`stderr`**: Logged and surfaced on the node card if exit code is non-zero (always send debug prints to `sys.stderr`, never `print()` to `stdout`).
- **Note**: `runtime: "python-spec"` is automatically normalized to `"python"`. Declared `dependencies` are verified via `importlib.util.find_spec`.

In Electron Desktop mode, open **Top Bar → Plugins** to run the managed 3-step Python environment setup (detect system Python 3.x → create shared `~/.vectorforge/.venv` / `%USERPROFILE%\.vectorforge\.venv` → install missing `dependencies` via `pip`). You can also install them manually into the active environment:
```bash
python3 -m pip install numpy opencv-python pillow
```

Complete matching `node.py`:
```python
import json
import sys
import cv2
import numpy as np


def main():
    try:
        payload = json.load(sys.stdin)
    except Exception as exc:
        sys.stderr.write(f"Invalid JSON input: {exc}\n")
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
        sys.stderr.write(f"Failed to read image: {in_path}\n")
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
        sys.stderr.write(f"Failed to write image: {out_path}\n")
        sys.exit(1)

    # Write ONLY the final JSON result to stdout
    print(json.dumps({"outputImagePath": out_path}))


if __name__ == "__main__":
    main()
```

> **Zero-Dependency Smoke Test**: To test the plugin pipeline without installing OpenCV/NumPy/Pillow, set `"dependencies": []` in `plugin.vforge.json` and pass the image straight through with Python's standard library:
> ```python
> import json, shutil, sys
> payload = json.load(sys.stdin)
> if payload.get("inputImagePath") and payload.get("outputImagePath"):
>     shutil.copyfile(payload["inputImagePath"], payload["outputImagePath"])
> print(json.dumps({"outputImagePath": payload.get("outputImagePath")}))
> ```

### 3.4 Where to Find Loaded Plugins in the UI
Custom/external plugins (`runtime !== "builtin"`) are always prioritized at the top so they are easy to spot:
1. **Node Graph → + Add Node**: Listed first under **Custom / External Plugins** (searchable by name, ID, category, or description).
2. **Top Bar → Plugins**: Sorted first in the list, with an **External** filter pill to isolate non-builtin plugins.
3. **Inspector → Plugins tab**: Sorted first with quick **+ Add to graph** and **Enable/Disable** buttons.

### 3.5 Live JavaScript Plugins
In **Top Bar → Plugins → Custom JS Plugin**, you can write and hot-install sandboxed `function process(inputs, params)` nodes with declared `DataType` ports, `capabilities` (`image:read`, `image:write`, `mask:read`, `mask:write`, `analysis:read`, `io:export`), and `dependencies`. Browser/Node/Electron globals are shadowed in the sandbox, and execution timeouts are enforced.

---

## 4. User Functionalities & Studio Guide

### 4.1 Top Bar (`TopBar`)
- **File / Help Menus**: New (`Ctrl+N`), Close (`Ctrl+W`), About (`F1` — displays version, runtime, platform, and plugins path).
- **Undo / Redo**: 40-step project history (`Ctrl+Z`, `Ctrl+Shift+Z` / `Ctrl+Y`).
- **Sample Switcher & Image Import**: Switch bundled samples or import PNG/JPEG/WebP/BMP images.
- **Open / Save `.vforge`**: Persist v2.0.0 projects (native OS dialogs in Electron; browser download/upload in Web Preview). Legacy v1.0.0 projects auto-migrate and display a dismissible migration banner.
- **Plugins / Architecture / Reset Layout / Theme**: Manage plugins, view the architecture spec, reset dockable panel layout, and toggle Dark/Light themes.
- **Export Image (`ExportModal`)**: Export `processed`, `region`, `composite`, or `final-output` as **PNG**, **JPEG**, or **WebP** with scale, quality, and transparency controls.

### 4.2 Left Panel: Image Hierarchy (`ProjectExplorer`)
- Arbitrary-depth nested region tree with visibility toggle, lock, rename, duplicate, reorder up/down, subdivide, merge into parent, delete, opacity, and blend mode (`normal`, `multiply`, `screen`, `overlay`, `difference`, `darken`, `lighten`).

### 4.3 Center Viewport: Studio Canvas (`StudioCanvas`)
- **5 View Modes**: `Original`, `Processed`, `Split Compare` (draggable vertical divider), `Composite`, and `Selected Node`.
- **3 Tools**: `Select` (pan/zoom, drag/resize region handles), `Crop Region` (drag to create nested child regions), and `Magic Wand` (click to generate a flood-fill `MASK`).
- Live hover RGB pixel probe and checkerboard transparency backing.

### 4.4 Right Panel: Inspector & AI (`PropertiesPanel`)
- **Params**: Rename node, bypass/disable, dynamic parameter controls (`slider` with reset-to-default, `number`, `select`, `boolean`, `color`, `text`), and luma histogram.
- **Inspect**: Image dimensions, DAG execution time, nodes executed, cache hits, live pixel probe readout, RGB + luma histograms, and `ImageStatisticsData`.
- **Plugins**: Installed plugins sorted external-first with runtime, capabilities, missing-dependency warnings, toggle, and quick-add.
- **AI** (requires `GEMINI_API_KEY`): **Detect Objects**, **Suggest Pipeline**, and **Run AI Workflow**.
- **History**: Undo/Redo controls, region metadata, and timestamped `OperationHistoryEntry` log.

### 4.5 Bottom Panel: Node Workspace (`NodeGraphWorkspace`)
- Typed DAG editor across 9 color-coded port types: `IMAGE`, `MASK`, `COLOR`, `NUMBER`, `BOOLEAN`, `STRING`, `ENUM`, `KERNEL`, `HISTOGRAM`.
- Supports multi-select, **Shift+drag** marquee box selection, **Alt+drag** / canvas drag pan, scroll zoom + fit-to-view, node groups (with ungroup button), double-click rename, bypass (`B`), disable, duplicate (`Ctrl+D`), copy/paste (`Ctrl+C`/`Ctrl+V`), delete (`Delete`/`Backspace`), right-click context menu, inline thumbnail previews, cycle prevention, port type validation, and execution status badges (`Cached`, `Bypass`, `Error`, timing).

---

## 5. Repository Structure

```text
/
├── index.html                                # CSP HTML mounting /src/renderer/main.tsx
├── package.json                              # Runtime deps & build/lint scripts
├── tsconfig.json                             # Renderer TS config with path aliases
├── vite.config.ts                            # Vite 8 + CSS Modules (camelCaseOnly)
├── server.ts                                 # Express + Vite middleware & /api/ai/* gateway
├── electron/
│   ├── tsconfig.json                         # Electron Main (NodeNext) TS config
│   ├── tsconfig.preload.json                 # Electron Preload CJS build config
│   ├── types/electron.d.ts                   # Ambient Electron type declarations
│   ├── shared/ipcChannels.ts                 # Typed IPC channels & VectorForgeDesktopAPI
│   ├── preload/index.ts                      # contextBridge exposing window.vectorforge
│   └── main/
│       ├── index.ts                          # App startup & plugins path log
│       ├── windowManager.ts                  # Sandboxed BrowserWindow & preload path log
│       ├── ipcHandlers.ts                    # Verified ipcMain handlers (dialogs, AI, plugins)
│       ├── aiService.ts                      # Gemini Interactions API client (gemini-4-hydrogen)
│       └── pluginHost.ts                     # Plugin scanner, dep checker, temp-file Python runner
└── src/
    ├── assets/images/                        # Bundled sample artwork
    └── renderer/
        ├── main.tsx                          # React 19 entry point
        ├── App.tsx & App.module.css          # Dockable 4-panel shell + migration banner
        ├── styles/                           # variables.css, global.css, themes/{dark,light}.css
        ├── stores/                           # useProjectStore, useWorkspaceStore, usePluginStore
        ├── shared/                           # types/vectorforge.ts, lib/platformBridge.ts, Button, DockablePanel
        ├── data/defaultProject.ts            # v2.0.0 Knight & Castle branching DAG sample
        └── features/
            ├── project/                      # TopBar, ProjectExplorer, ExportModal, AboutModal, projectPersistence
            ├── canvas/                       # StudioCanvas
            ├── raster/                       # rasterFilters.ts, rasterExport.ts, processingWorker.ts
            ├── graph/                        # NodeGraphWorkspace, graphExecutor.ts
            ├── plugins/                      # PluginManagerModal, pluginRegistry.ts
            ├── ai/                           # PropertiesPanel, aiClient.ts
            └── architecture/                 # ArchitectureModal, architectureDocs.ts
```

---

## 6. Electron Architecture, IPC & Security

- **Isolation**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`.
- **Origin Checks**: `ipcHandlers.ts` validates `event.senderFrame.url` (`file://`, `http://localhost:`, `http://127.0.0.1:`).
- **Navigation Guards**: `windowManager.ts` restricts new windows to `https://` via `shell.openExternal`.
- **Dual Runtime Bridge (`platformBridge.ts`)**: Routes dialogs, plugins, Python checks, and AI through `window.vectorforge` in Electron; falls back to browser file APIs and `/api/ai/*` in Web Preview.

### IPC Channels (`electron/shared/ipcChannels.ts`)
- Dialogs: `vf:project:open-dialog`, `vf:project:save-dialog`, `vf:import:image-dialog`, `vf:export:raster-dialog`
- Plugins: `vf:plugins:discover`, `vf:plugins:check-python-deps`, `vf:plugins:get-python-env`, `vf:plugins:setup-python-env`, `vf:plugins:run-python`
- AI: `vf:ai:detect-regions`, `vf:ai:prompt-workflow`, `vf:ai:suggest-pipeline`
- App: `vf:app:get-info`, `vf:app:close-window`

---

## 7. CSS Token System & State Management

- **CSS Modules & Themes (Zero Tailwind)**: Tokens live in `src/renderer/styles/variables.css`, `themes/dark.css`, and `themes/light.css`; toggled via `document.documentElement.dataset.theme`.
- **Zustand Stores**:
  1. `useProjectStore`: Persistent `VForgeProject` v2.0.0 document, 40-step Undo/Redo (`past`/`future`), region hierarchy, DAG operations, and migration report.
  2. `useWorkspaceStore`: Viewport mode, `splitPosition`, multi-select graph IDs, clipboard, `pixelProbe`, modal flags, and dockable panel layout (`vectorforge_workspace_layout_v2`).
  3. `usePluginStore`: Registry of built-in, custom JS, and disk-discovered desktop plugins with legacy category/port normalization and diagnostic logging.

---

## 8. Core Domain & DAG Execution Engine

- **Image Hierarchy (`imageNodes`)**: Normalized `[0..1]` root-relative bounds, per-region `transform`, `blendMode`, `opacity`, `locked`, optional `maskDataUrl`, and independent `ProcessingGraph`.
- **DAG Executor (`graphExecutor.ts`)**: Kahn topological sort, cycle prevention (`wouldCreateCycle`), port compatibility (`canConnectPorts`), per-region memoization caching (`graphCache`), lazy evaluation for `selected-node` inspection, bypass/disabled passthrough, and stale-run cancellation tokens.
- **Persistence & Migration (`projectPersistence.ts`)**: Saves under `vectorforge_active_project_v2`; automatically migrates legacy v1.0.0 projects from `vectorforge_active_project_v1` or imported `.vforge` files and surfaces a `MigrationReport`.

---

## 9. Developer Notes

- **Sample Assets**: Stored in `src/assets/images/*.jpg` and copied into `dist/` by Vite.
- **Store Access**: `useProjectStore.ts` reads `usePluginStore.getState()` and `useWorkspaceStore.getState()` inside action bodies to avoid circular dependencies.
- **Electron Type Declarations**: `electron/types/electron.d.ts` lets `npm run lint` and `npm run build:electron` succeed without requiring the full Electron binary installed.
