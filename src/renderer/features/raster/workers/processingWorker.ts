/**
 * Dedicated Web Worker entry for off-main-thread raster pixel passes.
 * Isolates heavy ImageData buffer transforms from React UI rendering.
 */
import {
  applyBackgroundRemoval,
  applyBilateralFilter,
  applyBoxBlur,
  applyBrightness,
  applyColorQuantization,
  applyContrast,
  applyDenoise,
  applyEmboss,
  applyExposure,
  applyGaussianBlur,
  applyGrayscale,
  applyHighPass,
  applyHueShift,
  applyInvert,
  applyLaplacian,
  applyLevelsGamma,
  applyMedianBlur,
  applyMorphology,
  applyNormalize,
  applySaturation,
  applySharpen,
  applySobelEdgeDetect,
  applyThreshold,
  applyVibrance,
  applyWhiteBalance,
} from "../engine/rasterFilters";

export interface WorkerFilterMessage {
  id: string;
  op: string;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  params: Record<string, number | string | boolean>;
}

self.onmessage = (event: MessageEvent<WorkerFilterMessage>) => {
  const { id, op, width, height, buffer, params } = event.data;
  const src = new ImageData(new Uint8ClampedArray(buffer), width, height);
  let out: ImageData = src;

  switch (op) {
    case "color.brightness": out = applyBrightness(src, Number(params.brightness ?? 0)); break;
    case "color.contrast": out = applyContrast(src, Number(params.contrast ?? 0)); break;
    case "color.exposure": out = applyExposure(src, Number(params.exposure ?? 0)); break;
    case "color.levels": out = applyLevelsGamma(src, Number(params.blackPoint ?? 0), Number(params.whitePoint ?? 255), Number(params.gamma ?? 1)); break;
    case "color.hue": out = applyHueShift(src, Number(params.degrees ?? 0)); break;
    case "color.saturation": out = applySaturation(src, Number(params.amount ?? 0)); break;
    case "color.vibrance": out = applyVibrance(src, Number(params.amount ?? 0)); break;
    case "color.white_balance": out = applyWhiteBalance(src, Number(params.temperature ?? 0), Number(params.tint ?? 0)); break;
    case "color.invert": out = applyInvert(src); break;
    case "color.grayscale": out = applyGrayscale(src); break;
    case "filter.gaussian_blur": out = applyGaussianBlur(src, Number(params.radius ?? 2)); break;
    case "filter.box_blur": out = applyBoxBlur(src, Number(params.radius ?? 1)); break;
    case "filter.median_blur": out = applyMedianBlur(src, Number(params.radius ?? 1)); break;
    case "filter.bilateral": out = applyBilateralFilter(src, Number(params.strength ?? 1.5)); break;
    case "filter.sharpen": out = applySharpen(src, Number(params.amount ?? 0.6)); break;
    case "filter.emboss": out = applyEmboss(src, Number(params.strength ?? 1)); break;
    case "filter.high_pass": out = applyHighPass(src, Number(params.radius ?? 2)); break;
    case "filter.edge_detect":
    case "filter.sobel": out = applySobelEdgeDetect(src, Number(params.sensitivity ?? 1.2)); break;
    case "filter.laplacian": out = applyLaplacian(src, Number(params.gain ?? 1)); break;
    case "filter.denoise": out = applyDenoise(src, Number(params.strength ?? 1.2)); break;
    case "filter.quantize": out = applyColorQuantization(src, Number(params.colors ?? 6)); break;
    case "seg.binary_threshold": out = applyThreshold(src, Number(params.threshold ?? 128), Boolean(params.invert ?? false)); break;
    case "seg.bg_removal": out = applyBackgroundRemoval(src, Number(params.tolerance ?? 34)); break;
    case "morph.erosion": out = applyMorphology(src, "erosion", Number(params.radius ?? 1)); break;
    case "morph.dilation": out = applyMorphology(src, "dilation", Number(params.radius ?? 1)); break;
    case "morph.opening": out = applyMorphology(src, "opening", Number(params.radius ?? 1)); break;
    case "morph.closing": out = applyMorphology(src, "closing", Number(params.radius ?? 1)); break;
    case "morph.gradient": out = applyMorphology(src, "gradient", Number(params.radius ?? 1)); break;
    case "util.normalize": out = applyNormalize(src); break;
    default: out = src;
  }

  const outBuf = out.data.buffer;
  (self as unknown as { postMessage: (msg: unknown, transfer: Transferable[]) => void }).postMessage(
    { id, width: out.width, height: out.height, buffer: outBuf },
    [outBuf]
  );
};
