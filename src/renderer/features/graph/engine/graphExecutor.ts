import type {
  BlendMode,
  GraphEdge,
  GraphExecutionSnapshot,
  GraphNode,
  ImageNode,
  NodeExecutionResult,
  PluginManifest,
  RasterPayload,
  SelectionMaskPayload,
} from "@shared/types/vectorforge";
import { platformBridge } from "@shared/lib/platformBridge";
import {
  applyAdaptiveThreshold,
  applyBackgroundRemoval,
  applyBilateralFilter,
  applyBlendImages,
  applyBoxBlur,
  applyBrightness,
  applyClamp,
  applyColorBalance,
  applyColorQuantization,
  applyColorRangeMask,
  applyConnectedComponents,
  applyContrast,
  applyCrop,
  applyCurves,
  applyDenoise,
  applyEmboss,
  applyExposure,
  applyFlip,
  applyGamma,
  applyGaussianBlur,
  applyGrayscale,
  applyHighPass,
  applyHueShift,
  applyInvert,
  applyLevelsGamma,
  applyLaplacian,
  applyMaskToImage,
  applyMedianBlur,
  applyMorphology,
  applyNormalize,
  applyOtsuThreshold,
  applyPerspectiveShear,
  applyResize,
  applyRotate,
  applySaturation,
  applySharpen,
  applySobelEdgeDetect,
  applyThreshold,
  applyTranslate,
  applyUnsharpMask,
  applyVibrance,
  applyWhiteBalance,
  buildMaskPayload,
  combineMasksPayload,
  computeColorDistribution,
  computeHistogram,
  computeImageStatistics,
  createConstantColorImage,
  createSelectionMaskFromMagicWand,
  dataUrlToImageData,
  extractChannel,
  imageDataToDataUrl,
  invertMaskPayload,
  mergeChannels,
} from "@features/raster/engine/rasterFilters";
import { executeCustomJsPlugin } from "@features/plugins/services/pluginRegistry";

// Persistent per-region node memoization cache so unchanged branches stay cached
interface CachedNodeEntry {
  cacheKey: string;
  rawOutputs: Record<string, unknown>;
  previewOutputs: Record<string, unknown>;
  durationMs: number;
}

const graphCache = new Map<string, Map<string, CachedNodeEntry>>();
const latestRunTokens = new Map<string, number>();

export function clearGraphCache(imageNodeId?: string): void {
  if (imageNodeId) {
    graphCache.delete(imageNodeId);
  } else {
    graphCache.clear();
  }
}

function stableStringify(obj: Record<string, unknown>): string {
  const keys = Object.keys(obj).sort();
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = obj[k];
  return JSON.stringify(out);
}

function hashSourceUrl(url: string): string {
  return `${url.length}:${url.slice(0, 24)}:${url.slice(-24)}`;
}

function topologicalSort(nodes: GraphNode[], edges: GraphEdge[]): GraphNode[] {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  const nodeMap = new Map<string, GraphNode>();

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
    nodeMap.set(n.id, n);
  }
  for (const e of edges) {
    if (nodeMap.has(e.sourceNodeId) && nodeMap.has(e.targetNodeId)) {
      adj.get(e.sourceNodeId)!.push(e.targetNodeId);
      inDegree.set(e.targetNodeId, (inDegree.get(e.targetNodeId) || 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const ordered: GraphNode[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const node = nodeMap.get(id);
    if (node) ordered.push(node);
    for (const nxt of adj.get(id) || []) {
      const nextDeg = (inDegree.get(nxt) || 0) - 1;
      inDegree.set(nxt, nextDeg);
      if (nextDeg === 0) queue.push(nxt);
    }
  }

  for (const n of nodes) {
    if (!ordered.some((o) => o.id === n.id)) ordered.push(n);
  }
  return ordered;
}

function collectRequiredNodeIds(
  nodes: GraphNode[],
  edges: GraphEdge[],
  targetIds?: string[]
): Set<string> {
  if (!targetIds || targetIds.length === 0) {
    return new Set(nodes.map((n) => n.id));
  }
  const revAdj = new Map<string, string[]>();
  for (const n of nodes) revAdj.set(n.id, []);
  for (const e of edges) {
    if (revAdj.has(e.targetNodeId)) revAdj.get(e.targetNodeId)!.push(e.sourceNodeId);
  }
  const required = new Set<string>();
  const stack = [...targetIds];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (required.has(cur)) continue;
    required.add(cur);
    for (const src of revAdj.get(cur) || []) {
      if (!required.has(src)) stack.push(src);
    }
  }
  return required;
}

function makePreviewOutputs(raw: Record<string, unknown>): Record<string, unknown> {
  const preview: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v instanceof ImageData) {
      if (!preview.imagePreviewUrl) {
        preview.imagePreviewUrl = imageDataToDataUrl(v);
      }
      preview[`${k}Size`] = `${v.width}×${v.height}`;
    } else if (v && typeof v === "object" && "previewDataUrl" in (v as Record<string, unknown>)) {
      const m = v as SelectionMaskPayload;
      preview.maskPreviewUrl = m.previewDataUrl;
      preview.coveragePercent = m.coveragePercent;
      if (!preview.imagePreviewUrl) preview.imagePreviewUrl = m.previewDataUrl;
    } else {
      preview[k] = v;
    }
  }
  return preview;
}

export interface ExecuteGraphOptions {
  targetNodeId?: string;
  forceRecompute?: boolean;
  maxPreviewDim?: number;
}

export async function executeImageNodeGraph(
  imageNode: ImageNode,
  plugins: Record<string, PluginManifest>,
  options: ExecuteGraphOptions = {}
): Promise<GraphExecutionSnapshot | null> {
  const token = (latestRunTokens.get(imageNode.id) || 0) + 1;
  latestRunTokens.set(imageNode.id, token);

  const startedAt = performance.now();
  const baseImgData = await dataUrlToImageData(
    imageNode.sourceImageUrl,
    options.maxPreviewDim ?? 420
  );

  // Abort if a newer run superseded this one during image decode
  if (latestRunTokens.get(imageNode.id) !== token) return null;

  const sourceHash = hashSourceUrl(imageNode.sourceImageUrl);
  let regionCache = graphCache.get(imageNode.id);
  if (!regionCache || options.forceRecompute) {
    regionCache = new Map();
    graphCache.set(imageNode.id, regionCache);
  }

  const orderedNodes = topologicalSort(imageNode.graph.nodes, imageNode.graph.edges);
  const sinkNodes = imageNode.graph.nodes.filter(
    (n) =>
      n.pluginId === "io.image_output" ||
      n.pluginId === "io.preview" ||
      n.pluginId === "io.save_image"
  );
  const evalTargets = options.targetNodeId
    ? [options.targetNodeId, ...sinkNodes.map((s) => s.id)]
    : undefined;
  const requiredIds = collectRequiredNodeIds(
    imageNode.graph.nodes,
    imageNode.graph.edges,
    evalTargets
  );

  const nodeResults: Record<string, NodeExecutionResult> = {};
  const portOutputs = new Map<string, Record<string, unknown>>();
  const nodeCacheKeys = new Map<string, string>();

  let cacheHits = 0;
  let nodesExecuted = 0;
  let lastRaster: ImageData = baseImgData;
  let lastMask: SelectionMaskPayload | undefined;
  let explicitOutputImage: ImageData | undefined;
  let outputNodeId: string | undefined;

  for (const gNode of orderedNodes) {
    if (latestRunTokens.get(imageNode.id) !== token) return null;

    if (!requiredIds.has(gNode.id)) {
      const prev = regionCache.get(gNode.id);
      if (prev) {
        portOutputs.set(gNode.id, prev.rawOutputs);
        nodeCacheKeys.set(gNode.id, prev.cacheKey);
        nodeResults[gNode.id] = {
          nodeId: gNode.id,
          status: "cached",
          cacheKey: prev.cacheKey,
          durationMs: 0,
          outputs: prev.previewOutputs,
        };
      }
      continue;
    }

    const plugin = plugins[gNode.pluginId];
    const incomingEdges = imageNode.graph.edges.filter((e) => e.targetNodeId === gNode.id);
    const inputs: Record<string, unknown> = {};
    const depKeys: string[] = [];

    for (const edge of incomingEdges.sort((a, b) => a.targetPortId.localeCompare(b.targetPortId))) {
      const srcOut = portOutputs.get(edge.sourceNodeId);
      if (srcOut && edge.sourcePortId in srcOut) {
        inputs[edge.targetPortId] = srcOut[edge.sourcePortId];
      }
      depKeys.push(`${edge.targetPortId}<${nodeCacheKeys.get(edge.sourceNodeId) || "none"}:${edge.sourcePortId}`);
    }

    const isSource =
      gNode.pluginId === "io.image_input" ||
      gNode.pluginId === "io.region_input" ||
      gNode.pluginId === "io.mask_input";

    const cacheKey = [
      gNode.pluginId,
      plugin?.version || "0",
      gNode.disabled || gNode.bypassed || (plugin && !plugin.enabled) ? "bypass" : "active",
      isSource ? sourceHash : "",
      stableStringify(gNode.params),
      depKeys.join("|"),
    ].join("::");

    nodeCacheKeys.set(gNode.id, cacheKey);

    // Check cache hit
    const cached = regionCache.get(gNode.id);
    if (cached && cached.cacheKey === cacheKey && !options.forceRecompute) {
      cacheHits++;
      portOutputs.set(gNode.id, cached.rawOutputs);
      if (cached.rawOutputs.image instanceof ImageData) {
        lastRaster = cached.rawOutputs.image;
        if (gNode.pluginId === "io.image_output") {
          explicitOutputImage = cached.rawOutputs.image;
          outputNodeId = gNode.id;
        }
      }
      if (cached.rawOutputs.mask && typeof cached.rawOutputs.mask === "object") {
        lastMask = cached.rawOutputs.mask as SelectionMaskPayload;
      }
      nodeResults[gNode.id] = {
        nodeId: gNode.id,
        status: "cached",
        cacheKey,
        durationMs: 0,
        outputs: cached.previewOutputs,
      };
      continue;
    }

    const t0 = performance.now();
    const bypassed = Boolean(gNode.disabled || gNode.bypassed || (plugin && !plugin.enabled));

    if (bypassed) {
      const passImg =
        (inputs.image as ImageData | undefined) ||
        (inputs.base as ImageData | undefined) ||
        (inputs.r as ImageData | undefined) ||
        lastRaster;
      const passMask = (inputs.mask as SelectionMaskPayload | undefined) || lastMask;
      const passthrough: Record<string, unknown> = {};
      if (passImg) passthrough.image = passImg;
      if (passMask) passthrough.mask = passMask;
      const preview = makePreviewOutputs(passthrough);
      portOutputs.set(gNode.id, passthrough);
      regionCache.set(gNode.id, { cacheKey, rawOutputs: passthrough, previewOutputs: preview, durationMs: 0 });
      nodeResults[gNode.id] = {
        nodeId: gNode.id,
        status: "bypassed",
        cacheKey,
        durationMs: 0,
        outputs: preview,
      };
      continue;
    }

    try {
      nodesExecuted++;
      let outputs: Record<string, unknown> = {};
      const p = gNode.params;
      const inImg =
        (inputs.image as ImageData | undefined) ||
        (inputs.base as ImageData | undefined) ||
        lastRaster;
      const topImg = (inputs.top as ImageData | undefined) || inImg;
      const inMask = (inputs.mask as SelectionMaskPayload | undefined) || lastMask;

      if (plugin?.runtime === "javascript" && plugin.customCode) {
        outputs = executeCustomJsPlugin(plugin, { image: inImg, mask: inMask, ...inputs }, p);
        if (outputs.image instanceof ImageData) lastRaster = outputs.image;
      } else if (plugin?.runtime === "python" && plugin.entrypoint) {
        const pyRes = await platformBridge.runPythonPlugin({
          pluginId: plugin.id,
          entrypoint: plugin.entrypoint,
          timeoutMs: plugin.timeoutMs,
          dependencies: plugin.dependencies,
          inputImageDataUrl: inImg ? imageDataToDataUrl(inImg) : undefined,
          inputs: {},
          params: p,
        });
        if (pyRes && typeof pyRes.imageDataUrl === "string") {
          const outImg = await dataUrlToImageData(pyRes.imageDataUrl, options.maxPreviewDim ?? 420);
          outputs = { image: outImg };
          lastRaster = outImg;
        } else {
          outputs = { image: inImg };
        }
      } else {
        switch (gNode.pluginId) {
          // Input / Output
          case "io.image_input":
          case "io.region_input":
            outputs = { image: baseImgData };
            lastRaster = baseImgData;
            break;
          case "io.mask_input": {
            const full = new Uint8Array(baseImgData.width * baseImgData.height);
            full.fill(p.invert ? 0 : 255);
            const m = buildMaskPayload(full, baseImgData.width, baseImgData.height, baseImgData);
            outputs = { mask: m };
            lastMask = m;
            break;
          }
          case "io.image_output":
            outputs = { image: inImg };
            lastRaster = inImg;
            explicitOutputImage = inImg;
            outputNodeId = gNode.id;
            break;
          case "io.preview":
          case "io.save_image":
            outputs = { image: inImg };
            lastRaster = inImg;
            break;

          // Color Adjustments
          case "color.brightness": outputs = { image: applyBrightness(inImg, Number(p.brightness ?? 0)) }; break;
          case "color.contrast": outputs = { image: applyContrast(inImg, Number(p.contrast ?? 0)) }; break;
          case "color.exposure": outputs = { image: applyExposure(inImg, Number(p.exposure ?? 0)) }; break;
          case "color.gamma": outputs = { image: applyGamma(inImg, Number(p.gamma ?? 1)) }; break;
          case "color.levels": outputs = { image: applyLevelsGamma(inImg, Number(p.blackPoint ?? 0), Number(p.whitePoint ?? 255), Number(p.gamma ?? 1)) }; break;
          case "color.curves": outputs = { image: applyCurves(inImg, Number(p.shadows ?? 0), Number(p.midtones ?? 0), Number(p.highlights ?? 0)) }; break;
          case "color.hue": outputs = { image: applyHueShift(inImg, Number(p.degrees ?? 0)) }; break;
          case "color.saturation": outputs = { image: applySaturation(inImg, Number(p.amount ?? 0)) }; break;
          case "color.vibrance": outputs = { image: applyVibrance(inImg, Number(p.amount ?? 0)) }; break;
          case "color.white_balance": outputs = { image: applyWhiteBalance(inImg, Number(p.temperature ?? 0), Number(p.tint ?? 0)) }; break;
          case "color.invert": outputs = { image: applyInvert(inImg) }; break;
          case "color.grayscale": outputs = { image: applyGrayscale(inImg) }; break;
          case "color.color_balance": outputs = { image: applyColorBalance(inImg, Number(p.red ?? 0), Number(p.green ?? 0), Number(p.blue ?? 0)) }; break;

          // Filters
          case "filter.gaussian_blur": outputs = { image: applyGaussianBlur(inImg, Number(p.radius ?? 2)) }; break;
          case "filter.box_blur": outputs = { image: applyBoxBlur(inImg, Number(p.radius ?? 2)) }; break;
          case "filter.median_blur": outputs = { image: applyMedianBlur(inImg, Number(p.radius ?? 1)) }; break;
          case "filter.bilateral": outputs = { image: applyBilateralFilter(inImg, Number(p.strength ?? 1.5)) }; break;
          case "filter.unsharp_mask": outputs = { image: applyUnsharpMask(inImg, Number(p.amount ?? 0.8), Number(p.radius ?? 1)) }; break;
          case "filter.sharpen": outputs = { image: applySharpen(inImg, Number(p.amount ?? 0.6)) }; break;
          case "filter.emboss": outputs = { image: applyEmboss(inImg, Number(p.strength ?? 1)) }; break;
          case "filter.high_pass": outputs = { image: applyHighPass(inImg, Number(p.radius ?? 2)) }; break;
          case "filter.edge_detect":
          case "filter.sobel": outputs = { image: applySobelEdgeDetect(inImg, Number(p.sensitivity ?? 1.2)) }; break;
          case "filter.laplacian": outputs = { image: applyLaplacian(inImg, Number(p.gain ?? 1)) }; break;
          case "filter.denoise": outputs = { image: applyDenoise(inImg, Number(p.strength ?? 1.25)) }; break;
          case "filter.quantize": outputs = { image: applyColorQuantization(inImg, Number(p.colors ?? 6)) }; break;

          // Threshold / Segmentation
          case "seg.binary_threshold": {
            const img = applyThreshold(inImg, Number(p.threshold ?? 128), Boolean(p.invert ?? false));
            const mData = new Uint8Array(img.width * img.height);
            for (let i = 0; i < mData.length; i++) mData[i] = img.data[i * 4];
            const mask = buildMaskPayload(mData, img.width, img.height, inImg);
            outputs = { image: img, mask };
            break;
          }
          case "seg.adaptive_threshold": {
            const img = applyAdaptiveThreshold(inImg, Number(p.blockSize ?? 7), Number(p.offset ?? 6));
            const mData = new Uint8Array(img.width * img.height);
            for (let i = 0; i < mData.length; i++) mData[i] = img.data[i * 4];
            const mask = buildMaskPayload(mData, img.width, img.height, inImg);
            outputs = { image: img, mask };
            break;
          }
          case "seg.otsu_threshold": {
            const res = applyOtsuThreshold(inImg, Boolean(p.invert ?? false));
            const mData = new Uint8Array(res.image.width * res.image.height);
            for (let i = 0; i < mData.length; i++) mData[i] = res.image.data[i * 4];
            outputs = {
              image: res.image,
              mask: buildMaskPayload(mData, res.image.width, res.image.height, inImg),
              threshold: res.threshold,
            };
            break;
          }
          case "seg.color_range":
            outputs = { mask: applyColorRangeMask(inImg, String(p.color ?? "#4a7c59"), Number(p.tolerance ?? 40)) };
            break;
          case "seg.magic_wand":
            outputs = { mask: createSelectionMaskFromMagicWand(inImg, Number(p.seedX ?? 0.5), Number(p.seedY ?? 0.5), Number(p.tolerance ?? 28)) };
            break;
          case "seg.bg_removal":
            outputs = { image: applyBackgroundRemoval(inImg, Number(p.tolerance ?? 34)) };
            break;
          case "seg.connected_components": {
            const cc = applyConnectedComponents(inImg, Number(p.threshold ?? 128));
            outputs = { image: cc.image, count: cc.count };
            break;
          }

          // Morphology
          case "morph.erosion": outputs = { image: applyMorphology(inImg, "erosion", Number(p.radius ?? 1)) }; break;
          case "morph.dilation": outputs = { image: applyMorphology(inImg, "dilation", Number(p.radius ?? 1)) }; break;
          case "morph.opening": outputs = { image: applyMorphology(inImg, "opening", Number(p.radius ?? 1)) }; break;
          case "morph.closing": outputs = { image: applyMorphology(inImg, "closing", Number(p.radius ?? 1)) }; break;
          case "morph.gradient": outputs = { image: applyMorphology(inImg, "gradient", Number(p.radius ?? 1)) }; break;

          // Transforms
          case "transform.crop": outputs = { image: applyCrop(inImg, Number(p.x ?? 0), Number(p.y ?? 0), Number(p.width ?? 100), Number(p.height ?? 100)) }; break;
          case "transform.resize": outputs = { image: applyResize(inImg, Number(p.scale ?? 1)) }; break;
          case "transform.rotate": outputs = { image: applyRotate(inImg, Number(p.degrees ?? 0)) }; break;
          case "transform.flip": outputs = { image: applyFlip(inImg, Boolean(p.horizontal ?? true), Boolean(p.vertical ?? false)) }; break;
          case "transform.translate": outputs = { image: applyTranslate(inImg, Number(p.dx ?? 0), Number(p.dy ?? 0)) }; break;
          case "transform.perspective": outputs = { image: applyPerspectiveShear(inImg, Number(p.tiltX ?? 0), Number(p.tiltY ?? 0)) }; break;

          // Compositing
          case "comp.blend":
            outputs = { image: applyBlendImages(inImg, topImg, (p.mode as BlendMode) || "overlay", Number(p.opacity ?? 0.45)) };
            break;
          case "comp.alpha_composite":
            outputs = { image: applyBlendImages(inImg, topImg, "normal", Number(p.opacity ?? 0.8)) };
            break;
          case "comp.apply_mask":
            outputs = { image: inMask ? applyMaskToImage(inImg, inMask, Boolean(p.invert ?? false)) : inImg };
            break;
          case "comp.invert_mask":
            if (inMask) outputs = { mask: invertMaskPayload(inMask) };
            break;
          case "comp.combine_masks": {
            const ma = inputs.a as SelectionMaskPayload | undefined;
            const mb = inputs.b as SelectionMaskPayload | undefined;
            if (ma && mb) {
              outputs = { mask: combineMasksPayload(ma, mb, (p.op as "union" | "intersect" | "subtract" | "xor") || "union") };
            } else if (ma || mb) {
              outputs = { mask: ma || mb };
            }
            break;
          }
          case "comp.difference":
            outputs = { image: applyBlendImages(inImg, topImg, "difference", Number(p.opacity ?? 1)) };
            break;
          case "comp.multiply":
            outputs = { image: applyBlendImages(inImg, topImg, "multiply", Number(p.opacity ?? 0.65)) };
            break;
          case "comp.screen":
            outputs = { image: applyBlendImages(inImg, topImg, "screen", Number(p.opacity ?? 0.5)) };
            break;
          case "comp.overlay":
            outputs = { image: applyBlendImages(inImg, topImg, "overlay", Number(p.opacity ?? 0.45)) };
            break;

          // Analysis
          case "analysis.histogram":
            outputs = { histogram: computeHistogram(inImg), image: inImg };
            break;
          case "analysis.statistics": {
            const st = computeImageStatistics(inImg);
            outputs = {
              stats: `${st.width}×${st.height} | μL:${st.meanLuma} σL:${st.stdLuma} | RGB(${st.meanR},${st.meanG},${st.meanB})`,
              image: inImg,
            };
            break;
          }
          case "analysis.edge_magnitude":
            outputs = { image: applySobelEdgeDetect(inImg, Number(p.sensitivity ?? 1.5)) };
            break;
          case "analysis.color_distribution": {
            const dist = computeColorDistribution(inImg, Number(p.buckets ?? 6));
            outputs = {
              palette: dist.map((c) => `${c.hex} (${c.percent}%)`).join(", "),
              image: inImg,
            };
            break;
          }

          // Utilities
          case "util.constant_color": {
            const sz = Math.max(32, Math.min(512, Number(p.size ?? 256)));
            outputs = { image: createConstantColorImage(String(p.color ?? "#2563eb"), sz, sz), color: String(p.color ?? "#2563eb") };
            break;
          }
          case "util.constant_number":
          case "util.param_control":
            outputs = { value: Number(p.value ?? 0) };
            break;
          case "util.math": {
            const a = Number(inputs.a ?? p.aFallback ?? 1);
            const b = Number(inputs.b ?? p.bFallback ?? 1);
            const op = String(p.op ?? "add");
            const res = op === "sub" ? a - b : op === "mul" ? a * b : op === "div" ? (b === 0 ? 0 : a / b) : a + b;
            outputs = { result: Math.round(res * 1000) / 1000 };
            break;
          }
          case "util.channel_split":
            outputs = {
              r: extractChannel(inImg, "r"),
              g: extractChannel(inImg, "g"),
              b: extractChannel(inImg, "b"),
              a: extractChannel(inImg, "a"),
            };
            break;
          case "util.channel_merge":
            outputs = {
              image: mergeChannels(
                (inputs.r as ImageData | undefined) || inImg,
                inputs.g as ImageData | undefined,
                inputs.b as ImageData | undefined
              ),
            };
            break;
          case "util.clamp":
            outputs = { image: applyClamp(inImg, Number(p.min ?? 0), Number(p.max ?? 255)) };
            break;
          case "util.normalize":
            outputs = { image: applyNormalize(inImg) };
            break;

          default:
            outputs = inputs.image ? { image: inputs.image } : { image: inImg };
            break;
        }
      }

      if (outputs.image instanceof ImageData) lastRaster = outputs.image;
      if (outputs.mask && typeof outputs.mask === "object") lastMask = outputs.mask as SelectionMaskPayload;

      const durationMs = Math.round((performance.now() - t0) * 10) / 10;
      const previewOutputs = makePreviewOutputs(outputs);

      portOutputs.set(gNode.id, outputs);
      regionCache.set(gNode.id, { cacheKey, rawOutputs: outputs, previewOutputs, durationMs });
      nodeResults[gNode.id] = {
        nodeId: gNode.id,
        status: "done",
        cacheKey,
        durationMs,
        outputs: previewOutputs,
      };
    } catch (err) {
      nodeResults[gNode.id] = {
        nodeId: gNode.id,
        status: "error",
        cacheKey,
        durationMs: Math.round((performance.now() - t0) * 10) / 10,
        outputs: {},
        error: err instanceof Error ? err.message : "Node execution failed",
      };
    }
  }

  const finalImage = explicitOutputImage || lastRaster;
  const finalRaster: RasterPayload = {
    width: finalImage.width,
    height: finalImage.height,
    dataUrl: imageDataToDataUrl(finalImage),
    histogram: computeHistogram(finalImage),
    statistics: computeImageStatistics(finalImage),
  };

  return {
    imageNodeId: imageNode.id,
    executedAt: Date.now(),
    totalDurationMs: Math.round((performance.now() - startedAt) * 10) / 10,
    cacheHits,
    nodesExecuted,
    nodeResults,
    finalRaster,
    finalMask: lastMask,
    outputNodeId,
  };
}
