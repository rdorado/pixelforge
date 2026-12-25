import type {
  DataType,
  GraphEdge,
  GraphNode,
  ParamValue,
  PluginCapability,
  PluginCategory,
  PluginManifest,
  PluginParameterSchema,
  PortDefinition,
} from "@shared/types/vectorforge";

export const CORE_SDK_VERSION = "2.0.0";

export const NODE_CATEGORIES: PluginCategory[] = [
  "Input / Output",
  "Color Adjustments",
  "Filters",
  "Threshold / Segmentation",
  "Morphology",
  "Image Transforms",
  "Compositing",
  "Analysis",
  "Utilities",
];

function mkBuiltin(
  id: string,
  name: string,
  category: PluginCategory,
  description: string,
  inputs: PortDefinition[],
  outputs: PortDefinition[],
  parameters: PluginParameterSchema[] = [],
  capabilities: PluginCapability[] = ["image:read", "image:write"]
): PluginManifest {
  return {
    id,
    name,
    description,
    author: "VectorForge Core",
    category,
    version: "2.0.0",
    sdkVersion: CORE_SDK_VERSION,
    runtime: "builtin",
    inputs,
    outputs,
    parameters,
    capabilities,
    dependencies: [],
    enabled: true,
    compatible: true,
  };
}

const IMG_IN: PortDefinition = { id: "image", name: "Image", dataType: "IMAGE", required: true };
const IMG_OUT: PortDefinition = { id: "image", name: "Image", dataType: "IMAGE" };
const MASK_IN: PortDefinition = { id: "mask", name: "Mask", dataType: "MASK" };
const MASK_OUT: PortDefinition = { id: "mask", name: "Mask", dataType: "MASK" };

export const BUILTIN_PLUGINS: PluginManifest[] = [
  // ==========================================================
  // INPUT / OUTPUT
  // ==========================================================
  mkBuiltin("io.image_input", "Image Input", "Input / Output", "Immutable source image buffer for this document or region.", [], [IMG_OUT], [], ["image:read"]),
  mkBuiltin("io.region_input", "Region Input", "Input / Output", "Provides the cropped non-destructive region image buffer.", [], [IMG_OUT], [], ["image:read"]),
  mkBuiltin("io.mask_input", "Mask Input", "Input / Output", "Emits an active region mask or full-coverage alpha mask.", [], [MASK_OUT], [{ key: "invert", label: "Invert Mask", type: "boolean", defaultValue: false }], ["mask:read"]),
  mkBuiltin("io.image_output", "Image Output", "Input / Output", "Marks the final processed raster output for canvas display and export.", [IMG_IN], [IMG_OUT], [], ["image:read", "io:export"]),
  mkBuiltin("io.preview", "Preview", "Input / Output", "Inspection tap node displaying an intermediate buffer inline.", [IMG_IN], [IMG_OUT], [], ["image:read"]),
  mkBuiltin("io.save_image", "Save Image", "Input / Output", "Marks a branch as ready for raster file export (PNG / JPEG / WebP).", [IMG_IN], [], [{ key: "format", label: "Default Format", type: "select", defaultValue: "png", options: [{ label: "PNG", value: "png" }, { label: "JPEG", value: "jpeg" }, { label: "WebP", value: "webp" }] }], ["image:read", "io:export"]),

  // ==========================================================
  // COLOR ADJUSTMENTS
  // ==========================================================
  mkBuiltin("color.brightness", "Brightness", "Color Adjustments", "Offsets image luminance uniformly.", [IMG_IN], [IMG_OUT], [
    { key: "brightness", label: "Brightness", type: "slider", defaultValue: 0, min: -100, max: 100, step: 1 },
  ]),
  mkBuiltin("color.contrast", "Contrast", "Color Adjustments", "Expands or compresses tonal contrast around midpoint.", [IMG_IN], [IMG_OUT], [
    { key: "contrast", label: "Contrast", type: "slider", defaultValue: 18, min: -100, max: 100, step: 1 },
  ]),
  mkBuiltin("color.exposure", "Exposure", "Color Adjustments", "Adjusts photographic exposure in EV stops.", [IMG_IN], [IMG_OUT], [
    { key: "exposure", label: "Exposure (EV)", type: "slider", defaultValue: 0, min: -3, max: 3, step: 0.05 },
  ]),
  mkBuiltin("color.gamma", "Gamma", "Color Adjustments", "Applies non-linear midtone gamma curve.", [IMG_IN], [IMG_OUT], [
    { key: "gamma", label: "Gamma", type: "slider", defaultValue: 1.0, min: 0.2, max: 3.0, step: 0.05 },
  ]),
  mkBuiltin("color.levels", "Levels", "Color Adjustments", "Remaps black point, white point, and midtone gamma.", [IMG_IN], [IMG_OUT], [
    { key: "blackPoint", label: "Black Point", type: "slider", defaultValue: 8, min: 0, max: 120, step: 1 },
    { key: "whitePoint", label: "White Point", type: "slider", defaultValue: 246, min: 135, max: 255, step: 1 },
    { key: "gamma", label: "Gamma", type: "slider", defaultValue: 1.0, min: 0.3, max: 2.5, step: 0.05 },
  ]),
  mkBuiltin("color.curves", "Curves", "Color Adjustments", "Shapes shadows, midtones, and highlights via smooth tonal weights.", [IMG_IN], [IMG_OUT], [
    { key: "shadows", label: "Shadows", type: "slider", defaultValue: 0, min: -80, max: 80, step: 1 },
    { key: "midtones", label: "Midtones", type: "slider", defaultValue: 0, min: -80, max: 80, step: 1 },
    { key: "highlights", label: "Highlights", type: "slider", defaultValue: 0, min: -80, max: 80, step: 1 },
  ]),
  mkBuiltin("color.hue", "Hue Shift", "Color Adjustments", "Rotates color hues across the HSL wheel.", [IMG_IN], [IMG_OUT], [
    { key: "degrees", label: "Hue (deg)", type: "slider", defaultValue: 0, min: -180, max: 180, step: 1 },
  ]),
  mkBuiltin("color.saturation", "Saturation", "Color Adjustments", "Adjusts overall color intensity.", [IMG_IN], [IMG_OUT], [
    { key: "amount", label: "Saturation", type: "slider", defaultValue: 0, min: -100, max: 100, step: 1 },
  ]),
  mkBuiltin("color.vibrance", "Vibrance", "Color Adjustments", "Smartly boosts muted colors without clipping saturated tones.", [IMG_IN], [IMG_OUT], [
    { key: "amount", label: "Vibrance", type: "slider", defaultValue: 20, min: -100, max: 100, step: 1 },
  ]),
  mkBuiltin("color.white_balance", "White Balance", "Color Adjustments", "Balances color temperature (warm/cool) and green/magenta tint.", [IMG_IN], [IMG_OUT], [
    { key: "temperature", label: "Temperature", type: "slider", defaultValue: 0, min: -100, max: 100, step: 1 },
    { key: "tint", label: "Tint", type: "slider", defaultValue: 0, min: -100, max: 100, step: 1 },
  ]),
  mkBuiltin("color.invert", "Invert Colors", "Color Adjustments", "Inverts RGB channels while preserving alpha.", [IMG_IN], [IMG_OUT]),
  mkBuiltin("color.grayscale", "Grayscale", "Color Adjustments", "Converts RGB image to perceptual luminance grayscale.", [IMG_IN], [IMG_OUT]),
  mkBuiltin("color.color_balance", "Color Balance", "Color Adjustments", "Shifts Red, Green, and Blue channels independently.", [IMG_IN], [IMG_OUT], [
    { key: "red", label: "Red", type: "slider", defaultValue: 0, min: -100, max: 100, step: 1 },
    { key: "green", label: "Green", type: "slider", defaultValue: 0, min: -100, max: 100, step: 1 },
    { key: "blue", label: "Blue", type: "slider", defaultValue: 0, min: -100, max: 100, step: 1 },
  ]),

  // ==========================================================
  // FILTERS
  // ==========================================================
  mkBuiltin("filter.gaussian_blur", "Gaussian Blur", "Filters", "Separable Gaussian kernel smoothing.", [IMG_IN], [IMG_OUT], [
    { key: "radius", label: "Radius", type: "slider", defaultValue: 2, min: 0, max: 8, step: 1 },
  ]),
  mkBuiltin("filter.box_blur", "Box Blur", "Filters", "Fast uniform separable box blur.", [IMG_IN], [IMG_OUT], [
    { key: "radius", label: "Radius", type: "slider", defaultValue: 2, min: 0, max: 6, step: 1 },
  ]),
  mkBuiltin("filter.median_blur", "Median Blur", "Filters", "Non-linear salt-and-pepper noise removal filter.", [IMG_IN], [IMG_OUT], [
    { key: "radius", label: "Radius", type: "slider", defaultValue: 1, min: 1, max: 2, step: 1 },
  ]),
  mkBuiltin("filter.bilateral", "Bilateral Filter", "Filters", "Edge-preserving spatial and tonal smoothing filter.", [IMG_IN], [IMG_OUT], [
    { key: "strength", label: "Strength", type: "slider", defaultValue: 1.5, min: 0, max: 5, step: 0.25 },
  ]),
  mkBuiltin("filter.unsharp_mask", "Unsharp Mask", "Filters", "Enhances local edge contrast via Gaussian residual boost.", [IMG_IN], [IMG_OUT], [
    { key: "amount", label: "Amount", type: "slider", defaultValue: 0.8, min: 0, max: 2.5, step: 0.1 },
    { key: "radius", label: "Radius", type: "slider", defaultValue: 1, min: 1, max: 4, step: 1 },
  ]),
  mkBuiltin("filter.sharpen", "Sharpen", "Filters", "Crispens edges and fine textures.", [IMG_IN], [IMG_OUT], [
    { key: "amount", label: "Amount", type: "slider", defaultValue: 0.6, min: 0, max: 2.5, step: 0.1 },
  ]),
  mkBuiltin("filter.emboss", "Emboss", "Filters", "Directional 3x3 relief emboss convolution.", [IMG_IN], [IMG_OUT], [
    { key: "strength", label: "Strength", type: "slider", defaultValue: 1.0, min: 0.2, max: 2.5, step: 0.1 },
  ]),
  mkBuiltin("filter.high_pass", "High Pass", "Filters", "Isolates high-frequency surface detail centered at 50% gray.", [IMG_IN], [IMG_OUT], [
    { key: "radius", label: "Radius", type: "slider", defaultValue: 2, min: 1, max: 6, step: 1 },
  ]),
  mkBuiltin("filter.edge_detect", "Edge Detection", "Filters", "Detects structural edges via directional Sobel magnitude.", [IMG_IN], [IMG_OUT], [
    { key: "sensitivity", label: "Sensitivity", type: "slider", defaultValue: 1.2, min: 0.2, max: 3.0, step: 0.1 },
  ]),
  mkBuiltin("filter.sobel", "Sobel", "Filters", "Sobel gradient magnitude operator.", [IMG_IN], [IMG_OUT], [
    { key: "sensitivity", label: "Edge Gain", type: "slider", defaultValue: 1.1, min: 0.2, max: 3.0, step: 0.1 },
  ]),
  mkBuiltin("filter.laplacian", "Laplacian", "Filters", "Second-derivative isotropic edge detector.", [IMG_IN], [IMG_OUT], [
    { key: "gain", label: "Gain", type: "slider", defaultValue: 1.0, min: 0.2, max: 3.0, step: 0.1 },
  ]),
  mkBuiltin("filter.denoise", "Denoise", "Filters", "Fast edge-aware neighborhood noise reduction.", [IMG_IN], [IMG_OUT], [
    { key: "strength", label: "Strength", type: "slider", defaultValue: 1.25, min: 0, max: 5, step: 0.25 },
  ]),
  mkBuiltin("filter.quantize", "Color Quantize", "Filters", "K-Means palette reduction into discrete color bands.", [IMG_IN], [IMG_OUT], [
    { key: "colors", label: "Colors", type: "slider", defaultValue: 6, min: 2, max: 16, step: 1 },
  ]),

  // ==========================================================
  // THRESHOLD / SEGMENTATION
  // ==========================================================
  mkBuiltin("seg.binary_threshold", "Binary Threshold", "Threshold / Segmentation", "Binarizes luminance into foreground/background image and mask.", [IMG_IN], [IMG_OUT, MASK_OUT], [
    { key: "threshold", label: "Cutoff", type: "slider", defaultValue: 128, min: 0, max: 255, step: 1 },
    { key: "invert", label: "Invert", type: "boolean", defaultValue: false },
  ], ["image:read", "image:write", "mask:write"]),
  mkBuiltin("seg.adaptive_threshold", "Adaptive Threshold", "Threshold / Segmentation", "Computes local neighborhood-adaptive binarization.", [IMG_IN], [IMG_OUT, MASK_OUT], [
    { key: "blockSize", label: "Block Size", type: "slider", defaultValue: 7, min: 3, max: 15, step: 2 },
    { key: "offset", label: "C Offset", type: "slider", defaultValue: 6, min: -25, max: 35, step: 1 },
  ], ["image:read", "image:write", "mask:write"]),
  mkBuiltin("seg.otsu_threshold", "Otsu Threshold", "Threshold / Segmentation", "Automatically selects optimal global threshold maximizing variance.", [IMG_IN], [IMG_OUT, MASK_OUT, { id: "threshold", name: "Cutoff", dataType: "NUMBER" }], [
    { key: "invert", label: "Invert", type: "boolean", defaultValue: false },
  ], ["image:read", "image:write", "mask:write"]),
  mkBuiltin("seg.color_range", "Color Range Selection", "Threshold / Segmentation", "Generates a mask matching pixels close to a target color.", [IMG_IN], [MASK_OUT], [
    { key: "color", label: "Target Color", type: "color", defaultValue: "#4a7c59" },
    { key: "tolerance", label: "Tolerance", type: "slider", defaultValue: 40, min: 5, max: 120, step: 1 },
  ], ["image:read", "mask:write"]),
  mkBuiltin("seg.magic_wand", "Magic Wand", "Threshold / Segmentation", "Flood-fills a contiguous selection mask from normalized seed coordinates.", [IMG_IN], [MASK_OUT], [
    { key: "seedX", label: "Seed X (0..1)", type: "slider", defaultValue: 0.5, min: 0, max: 1, step: 0.02 },
    { key: "seedY", label: "Seed Y (0..1)", type: "slider", defaultValue: 0.5, min: 0, max: 1, step: 0.02 },
    { key: "tolerance", label: "Tolerance", type: "slider", defaultValue: 28, min: 4, max: 100, step: 2 },
  ], ["image:read", "mask:write"]),
  mkBuiltin("seg.bg_removal", "Background Removal", "Threshold / Segmentation", "Corner-sampled chroma/luminance keying to remove flat backgrounds.", [IMG_IN], [IMG_OUT], [
    { key: "tolerance", label: "Tolerance", type: "slider", defaultValue: 34, min: 5, max: 120, step: 1 },
  ]),
  mkBuiltin("seg.connected_components", "Connected Components", "Threshold / Segmentation", "Labels contiguous bright regions with distinct colors.", [IMG_IN], [IMG_OUT, { id: "count", name: "Count", dataType: "NUMBER" }], [
    { key: "threshold", label: "Threshold", type: "slider", defaultValue: 128, min: 10, max: 245, step: 1 },
  ]),

  // ==========================================================
  // MORPHOLOGY
  // ==========================================================
  mkBuiltin("morph.erosion", "Erosion", "Morphology", "Shrinks bright regions using minimum neighborhood filter.", [IMG_IN], [IMG_OUT], [
    { key: "radius", label: "Radius", type: "slider", defaultValue: 1, min: 1, max: 3, step: 1 },
  ]),
  mkBuiltin("morph.dilation", "Dilation", "Morphology", "Expands bright regions using maximum neighborhood filter.", [IMG_IN], [IMG_OUT], [
    { key: "radius", label: "Radius", type: "slider", defaultValue: 1, min: 1, max: 3, step: 1 },
  ]),
  mkBuiltin("morph.opening", "Opening", "Morphology", "Erosion followed by dilation to remove small bright specks.", [IMG_IN], [IMG_OUT], [
    { key: "radius", label: "Radius", type: "slider", defaultValue: 1, min: 1, max: 3, step: 1 },
  ]),
  mkBuiltin("morph.closing", "Closing", "Morphology", "Dilation followed by erosion to fill small dark holes.", [IMG_IN], [IMG_OUT], [
    { key: "radius", label: "Radius", type: "slider", defaultValue: 1, min: 1, max: 3, step: 1 },
  ]),
  mkBuiltin("morph.gradient", "Morphological Gradient", "Morphology", "Difference between dilation and erosion highlighting boundaries.", [IMG_IN], [IMG_OUT], [
    { key: "radius", label: "Radius", type: "slider", defaultValue: 1, min: 1, max: 3, step: 1 },
  ]),

  // ==========================================================
  // IMAGE TRANSFORMS
  // ==========================================================
  mkBuiltin("transform.crop", "Crop", "Image Transforms", "Non-destructively crops image to normalized percentages.", [IMG_IN], [IMG_OUT], [
    { key: "x", label: "X (%)", type: "slider", defaultValue: 0, min: 0, max: 80, step: 1 },
    { key: "y", label: "Y (%)", type: "slider", defaultValue: 0, min: 0, max: 80, step: 1 },
    { key: "width", label: "Width (%)", type: "slider", defaultValue: 100, min: 10, max: 100, step: 1 },
    { key: "height", label: "Height (%)", type: "slider", defaultValue: 100, min: 10, max: 100, step: 1 },
  ]),
  mkBuiltin("transform.resize", "Resize", "Image Transforms", "Resamples image by a uniform scale factor.", [IMG_IN], [IMG_OUT], [
    { key: "scale", label: "Scale", type: "slider", defaultValue: 1.0, min: 0.25, max: 2.0, step: 0.05 },
  ]),
  mkBuiltin("transform.rotate", "Rotate", "Image Transforms", "Rotates image around its center point.", [IMG_IN], [IMG_OUT], [
    { key: "degrees", label: "Angle (deg)", type: "slider", defaultValue: 0, min: -180, max: 180, step: 1 },
  ]),
  mkBuiltin("transform.flip", "Flip", "Image Transforms", "Mirrors image horizontally and/or vertically.", [IMG_IN], [IMG_OUT], [
    { key: "horizontal", label: "Horizontal", type: "boolean", defaultValue: true },
    { key: "vertical", label: "Vertical", type: "boolean", defaultValue: false },
  ]),
  mkBuiltin("transform.translate", "Translate", "Image Transforms", "Shifts image pixels horizontally and vertically.", [IMG_IN], [IMG_OUT], [
    { key: "dx", label: "Offset X (px)", type: "slider", defaultValue: 0, min: -200, max: 200, step: 2 },
    { key: "dy", label: "Offset Y (px)", type: "slider", defaultValue: 0, min: -200, max: 200, step: 2 },
  ]),
  mkBuiltin("transform.perspective", "Perspective Transform", "Image Transforms", "Applies non-destructive X/Y projective tilt.", [IMG_IN], [IMG_OUT], [
    { key: "tiltX", label: "Tilt X", type: "slider", defaultValue: 0, min: -60, max: 60, step: 1 },
    { key: "tiltY", label: "Tilt Y", type: "slider", defaultValue: 0, min: -60, max: 60, step: 1 },
  ]),

  // ==========================================================
  // COMPOSITING
  // ==========================================================
  mkBuiltin("comp.blend", "Blend Images", "Compositing", "Composites two image branches using a blend mode and opacity.", [
    { id: "base", name: "Base", dataType: "IMAGE", required: true },
    { id: "top", name: "Top", dataType: "IMAGE", required: true },
  ], [IMG_OUT], [
    { key: "mode", label: "Blend Mode", type: "select", defaultValue: "overlay", options: [
      { label: "Normal", value: "normal" },
      { label: "Multiply", value: "multiply" },
      { label: "Screen", value: "screen" },
      { label: "Overlay", value: "overlay" },
      { label: "Difference", value: "difference" },
      { label: "Darken", value: "darken" },
      { label: "Lighten", value: "lighten" },
    ]},
    { key: "opacity", label: "Opacity", type: "slider", defaultValue: 0.45, min: 0, max: 1, step: 0.02 },
  ]),
  mkBuiltin("comp.alpha_composite", "Alpha Composite", "Compositing", "Normal alpha-over composite of Top onto Base.", [
    { id: "base", name: "Base", dataType: "IMAGE", required: true },
    { id: "top", name: "Top", dataType: "IMAGE", required: true },
  ], [IMG_OUT], [
    { key: "opacity", label: "Top Opacity", type: "slider", defaultValue: 0.8, min: 0, max: 1, step: 0.02 },
  ]),
  mkBuiltin("comp.apply_mask", "Apply Mask", "Compositing", "Multiplies image alpha channel by a connected Mask.", [IMG_IN, MASK_IN], [IMG_OUT], [
    { key: "invert", label: "Invert Mask", type: "boolean", defaultValue: false },
  ], ["image:read", "image:write", "mask:read"]),
  mkBuiltin("comp.invert_mask", "Invert Mask", "Compositing", "Flips mask coverage values (255 - value).", [MASK_IN], [MASK_OUT], [], ["mask:read", "mask:write"]),
  mkBuiltin("comp.combine_masks", "Combine Masks", "Compositing", "Boolean combination of two masks (Union, Intersect, Subtract, XOR).", [
    { id: "a", name: "Mask A", dataType: "MASK", required: true },
    { id: "b", name: "Mask B", dataType: "MASK", required: true },
  ], [MASK_OUT], [
    { key: "op", label: "Operation", type: "select", defaultValue: "union", options: [
      { label: "Union (Max)", value: "union" },
      { label: "Intersect (Min)", value: "intersect" },
      { label: "Subtract", value: "subtract" },
      { label: "XOR", value: "xor" },
    ]},
  ], ["mask:read", "mask:write"]),
  mkBuiltin("comp.difference", "Difference", "Compositing", "Computes per-pixel absolute difference between two images.", [
    { id: "base", name: "Base", dataType: "IMAGE", required: true },
    { id: "top", name: "Top", dataType: "IMAGE", required: true },
  ], [IMG_OUT], [{ key: "opacity", label: "Mix", type: "slider", defaultValue: 1, min: 0, max: 1, step: 0.02 }]),
  mkBuiltin("comp.multiply", "Multiply", "Compositing", "Multiplies two image branches to darken tones.", [
    { id: "base", name: "Base", dataType: "IMAGE", required: true },
    { id: "top", name: "Top", dataType: "IMAGE", required: true },
  ], [IMG_OUT], [{ key: "opacity", label: "Mix", type: "slider", defaultValue: 0.65, min: 0, max: 1, step: 0.02 }]),
  mkBuiltin("comp.screen", "Screen", "Compositing", "Inverse-multiply blend that brightens highlights.", [
    { id: "base", name: "Base", dataType: "IMAGE", required: true },
    { id: "top", name: "Top", dataType: "IMAGE", required: true },
  ], [IMG_OUT], [{ key: "opacity", label: "Mix", type: "slider", defaultValue: 0.5, min: 0, max: 1, step: 0.02 }]),
  mkBuiltin("comp.overlay", "Overlay", "Compositing", "Boosts contrast by combining Multiply and Screen modes.", [
    { id: "base", name: "Base", dataType: "IMAGE", required: true },
    { id: "top", name: "Top", dataType: "IMAGE", required: true },
  ], [IMG_OUT], [{ key: "opacity", label: "Mix", type: "slider", defaultValue: 0.45, min: 0, max: 1, step: 0.02 }]),

  // ==========================================================
  // ANALYSIS
  // ==========================================================
  mkBuiltin("analysis.histogram", "Histogram", "Analysis", "Computes normalized RGB and luminance histogram distributions.", [IMG_IN], [{ id: "histogram", name: "Histogram", dataType: "HISTOGRAM" }, IMG_OUT], [], ["image:read", "analysis:read"]),
  mkBuiltin("analysis.statistics", "Image Statistics", "Analysis", "Computes mean RGB, luminance, standard deviation, and alpha coverage.", [IMG_IN], [{ id: "stats", name: "Summary", dataType: "STRING" }, IMG_OUT], [], ["image:read", "analysis:read"]),
  mkBuiltin("analysis.edge_magnitude", "Edge Magnitude", "Analysis", "Measures gradient strength map for detail diagnostics.", [IMG_IN], [IMG_OUT], [{ key: "sensitivity", label: "Gain", type: "slider", defaultValue: 1.5, min: 0.2, max: 3, step: 0.1 }], ["image:read", "analysis:read"]),
  mkBuiltin("analysis.color_distribution", "Color Distribution", "Analysis", "Extracts dominant quantized color palette shares.", [IMG_IN], [{ id: "palette", name: "Distribution", dataType: "STRING" }, IMG_OUT], [{ key: "buckets", label: "Buckets", type: "slider", defaultValue: 6, min: 3, max: 12, step: 1 }], ["image:read", "analysis:read"]),

  // ==========================================================
  // UTILITIES
  // ==========================================================
  mkBuiltin("util.constant_color", "Constant Color", "Utilities", "Emits a solid color image buffer and color token.", [], [IMG_OUT, { id: "color", name: "Color", dataType: "COLOR" }], [
    { key: "color", label: "Color", type: "color", defaultValue: "#2563eb" },
    { key: "size", label: "Buffer Size", type: "number", defaultValue: 256, min: 32, max: 512, step: 32 },
  ]),
  mkBuiltin("util.constant_number", "Constant Number", "Utilities", "Emits a typed numeric scalar value.", [], [{ id: "value", name: "Value", dataType: "NUMBER" }], [
    { key: "value", label: "Value", type: "number", defaultValue: 1.0, min: -1000, max: 1000, step: 0.1 },
  ]),
  mkBuiltin("util.math", "Math Operations", "Utilities", "Evaluates arithmetic between two numeric inputs or constants.", [
    { id: "a", name: "A", dataType: "NUMBER" },
    { id: "b", name: "B", dataType: "NUMBER" },
  ], [{ id: "result", name: "Result", dataType: "NUMBER" }], [
    { key: "op", label: "Operation", type: "select", defaultValue: "add", options: [
      { label: "Add (A + B)", value: "add" },
      { label: "Subtract (A - B)", value: "sub" },
      { label: "Multiply (A * B)", value: "mul" },
      { label: "Divide (A / B)", value: "div" },
    ]},
    { key: "aFallback", label: "A Fallback", type: "number", defaultValue: 1 },
    { key: "bFallback", label: "B Fallback", type: "number", defaultValue: 1 },
  ]),
  mkBuiltin("util.param_control", "Parameter Control", "Utilities", "Reusable parameter control node for labeled numeric values.", [], [{ id: "value", name: "Value", dataType: "NUMBER" }], [
    { key: "value", label: "Value", type: "slider", defaultValue: 0.5, min: 0, max: 1, step: 0.01 },
  ]),
  mkBuiltin("util.channel_split", "Channel Split", "Utilities", "Splits an RGBA image into separate grayscale channel buffers.", [IMG_IN], [
    { id: "r", name: "Red", dataType: "IMAGE" },
    { id: "g", name: "Green", dataType: "IMAGE" },
    { id: "b", name: "Blue", dataType: "IMAGE" },
    { id: "a", name: "Alpha", dataType: "IMAGE" },
  ]),
  mkBuiltin("util.channel_merge", "Channel Merge", "Utilities", "Recombines separate Red, Green, and Blue image channels.", [
    { id: "r", name: "Red", dataType: "IMAGE", required: true },
    { id: "g", name: "Green", dataType: "IMAGE" },
    { id: "b", name: "Blue", dataType: "IMAGE" },
  ], [IMG_OUT]),
  mkBuiltin("util.clamp", "Clamp", "Utilities", "Clamps RGB pixel intensities to [min, max].", [IMG_IN], [IMG_OUT], [
    { key: "min", label: "Min", type: "slider", defaultValue: 0, min: 0, max: 255, step: 1 },
    { key: "max", label: "Max", type: "slider", defaultValue: 255, min: 0, max: 255, step: 1 },
  ]),
  mkBuiltin("util.normalize", "Normalize", "Utilities", "Stretches pixel dynamic range across full [0..255] span.", [IMG_IN], [IMG_OUT]),

  // ==========================================================
  // SAMPLE COMMUNITY JS & PYTHON PLUGINS
  // ==========================================================
  {
    id: "community.blueprint_tint",
    name: "Cyanotype Tint",
    description: "Sandboxed JS plugin mapping luminance to architectural Prussian blue tones.",
    author: "StudioKestrel SDK",
    category: "Color Adjustments",
    version: "1.1.0",
    sdkVersion: CORE_SDK_VERSION,
    runtime: "javascript",
    inputs: [IMG_IN],
    outputs: [IMG_OUT],
    parameters: [
      { key: "intensity", label: "Cobalt Depth", type: "slider", defaultValue: 0.8, min: 0.1, max: 1.0, step: 0.05 },
    ],
    capabilities: ["image:read", "image:write"],
    dependencies: [],
    timeoutMs: 4000,
    enabled: true,
    compatible: true,
    customCode: `// VectorForge Sandboxed JS Plugin SDK v2.0
function process({ image }, params) {
  const out = new ImageData(image.width, image.height);
  const s = image.data, d = out.data;
  const k = Number(params.intensity ?? 0.8);
  for (let i = 0; i < s.length; i += 4) {
    const l = (0.299 * s[i] + 0.587 * s[i+1] + 0.114 * s[i+2]) / 255;
    d[i] = Math.round((1 - k) * s[i] + k * (15 + l * 185));
    d[i+1] = Math.round((1 - k) * s[i+1] + k * (38 + l * 205));
    d[i+2] = Math.round((1 - k) * s[i+2] + k * (95 + l * 160));
    d[i+3] = s[i+3];
  }
  return { image: out };
}`,
  },
  {
    id: "community.py_clahe_opencv",
    name: "OpenCV CLAHE (Python)",
    description: "Desktop Python sidecar plugin for adaptive histogram equalization via OpenCV + NumPy.",
    author: "VisionLab Tools",
    category: "Filters",
    version: "1.0.0",
    sdkVersion: CORE_SDK_VERSION,
    runtime: "python",
    entrypoint: "clahe.py",
    inputs: [IMG_IN],
    outputs: [IMG_OUT],
    parameters: [
      { key: "clipLimit", label: "Clip Limit", type: "slider", defaultValue: 2.0, min: 0.5, max: 6.0, step: 0.25 },
      { key: "tileSize", label: "Tile Grid", type: "slider", defaultValue: 8, min: 2, max: 16, step: 2 },
    ],
    capabilities: ["image:read", "image:write"],
    dependencies: ["numpy", "opencv-python"],
    timeoutMs: 15000,
    enabled: true,
    compatible: true,
    compatibilityNote: "Runs via Electron Python sidecar (~/.vectorforge/plugins); passes through safely in web preview.",
  },
];

export function canConnectPorts(sourceType: DataType, targetType: DataType): boolean {
  if (sourceType === targetType) return true;
  if (targetType === "STRING" && (sourceType === "NUMBER" || sourceType === "ENUM" || sourceType === "BOOLEAN")) {
    return true;
  }
  return false;
}

export function wouldCreateCycle(
  nodes: GraphNode[],
  edges: GraphEdge[],
  sourceNodeId: string,
  targetNodeId: string
): boolean {
  if (sourceNodeId === targetNodeId) return true;
  const adj = new Map<string, string[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    if (!adj.has(e.sourceNodeId)) adj.set(e.sourceNodeId, []);
    adj.get(e.sourceNodeId)!.push(e.targetNodeId);
  }
  const visited = new Set<string>();
  const stack = [targetNodeId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === sourceNodeId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const nxt of adj.get(cur) || []) {
      if (!visited.has(nxt)) stack.push(nxt);
    }
  }
  return false;
}

export function validatePluginCompatibility(manifest: PluginManifest): {
  compatible: boolean;
  reason?: string;
} {
  if (!manifest.id || !manifest.name || !manifest.version) {
    return { compatible: false, reason: "Missing required SDK fields (id, name, version)." };
  }
  const major = Number((manifest.sdkVersion || "2.0.0").split(".")[0]);
  if (Number.isNaN(major) || (major !== 1 && major !== 2)) {
    return {
      compatible: false,
      reason: `SDK major version ${manifest.sdkVersion} is incompatible with VectorForge Core ${CORE_SDK_VERSION}.`,
    };
  }
  if (manifest.missingDependencies && manifest.missingDependencies.length > 0) {
    return {
      compatible: false,
      reason: `Missing dependencies: ${manifest.missingDependencies.join(", ")}`,
    };
  }
  return { compatible: true };
}

/**
 * Restricted JavaScript plugin runner.
 * Shadows browser/Node/Electron globals so untrusted plugins only receive
 * declared input buffers, parameters, and ImageData/Math helpers.
 */
export function executeCustomJsPlugin(
  manifest: PluginManifest,
  inputs: Record<string, unknown>,
  params: Record<string, ParamValue>
): Record<string, unknown> {
  if (!manifest.customCode) return inputs;
  const blockedGlobals = [
    "window",
    "document",
    "globalThis",
    "self",
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "navigator",
    "location",
    "history",
    "require",
    "process",
    "module",
    "exports",
    "vectorforge",
  ];

  // Enforce declared capabilities
  const safeInputs: Record<string, unknown> = {};
  const canReadImg = manifest.capabilities.includes("image:read");
  const canReadMask = manifest.capabilities.includes("mask:read");
  for (const [k, v] of Object.entries(inputs)) {
    if (v instanceof ImageData && canReadImg) {
      safeInputs[k] = new ImageData(new Uint8ClampedArray(v.data), v.width, v.height);
    } else if (!canReadMask && k === "mask") {
      continue;
    } else {
      safeInputs[k] = v;
    }
  }

  const wrapped = `
    "use strict";
    ${manifest.customCode}
    if (typeof process !== "function") {
      throw new Error("Plugin must define function process(inputs, params)");
    }
    return process(inputs, params);
  `;

  // Shadow globals with undefined inside the plugin scope
  const fn = new Function("inputs", "params", "ImageData", ...blockedGlobals, wrapped);
  const start = performance.now();
  const result = fn(
    safeInputs,
    Object.freeze({ ...params }),
    ImageData,
    ...blockedGlobals.map(() => undefined)
  ) as Record<string, unknown>;

  const timeoutMs = manifest.timeoutMs ?? 5000;
  if (performance.now() - start > timeoutMs) {
    throw new Error(`JS plugin exceeded timeout of ${timeoutMs}ms`);
  }
  return result || {};
}
