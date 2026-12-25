import type {
  GraphExecutionSnapshot,
  ImageNode,
  RasterExportFormat,
  RasterExportTarget,
  VForgeProject,
} from "@shared/types/vectorforge";
import { loadHtmlImage } from "./rasterFilters";

export interface RasterExportOptions {
  project: VForgeProject;
  selectedImageNodeId: string;
  snapshots: Record<string, GraphExecutionSnapshot>;
  format: RasterExportFormat;
  target: RasterExportTarget;
  scale: number;
  quality: number;
  preserveTransparency: boolean;
}

export async function renderRasterExportDataUrl(
  opts: RasterExportOptions
): Promise<{ dataUrl: string; width: number; height: number; fileName: string }> {
  const { project, selectedImageNodeId, snapshots, format, target, scale, quality, preserveTransparency } = opts;
  const rootNode = project.imageNodes[project.rootImageNodeId];
  const selectedNode = project.imageNodes[selectedImageNodeId] || rootNode;

  const baseW = target === "region" ? Math.max(8, Math.round(project.rootWidth * selectedNode.bounds.width)) : project.rootWidth;
  const baseH = target === "region" ? Math.max(8, Math.round(project.rootHeight * selectedNode.bounds.height)) : project.rootHeight;
  const outW = Math.max(8, Math.round(baseW * scale));
  const outH = Math.max(8, Math.round(baseH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d")!;

  if (format === "jpeg" || !preserveTransparency) {
    ctx.fillStyle = "#0f1115";
    ctx.fillRect(0, 0, outW, outH);
  }

  const drawNode = async (node: ImageNode, fullFrame: boolean) => {
    const snap = snapshots[node.id];
    const url = snap?.finalRaster?.dataUrl || node.sourceImageUrl;
    const img = await loadHtmlImage(url);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, node.opacity));
    const blend = node.blendMode === "normal" ? "source-over" : node.blendMode;
    ctx.globalCompositeOperation = blend as GlobalCompositeOperation;
    if (fullFrame) {
      ctx.drawImage(img, 0, 0, outW, outH);
    } else {
      ctx.drawImage(
        img,
        node.bounds.x * outW,
        node.bounds.y * outH,
        node.bounds.width * outW,
        node.bounds.height * outH
      );
    }
    ctx.restore();
  };

  if (target === "composite") {
    if (rootNode.visible) await drawNode(rootNode, true);
    const drawChildren = async (parentId: string) => {
      const parent = project.imageNodes[parentId];
      if (!parent) return;
      for (const cid of parent.childrenIds) {
        const child = project.imageNodes[cid];
        if (!child || !child.visible) continue;
        await drawNode(child, false);
        await drawChildren(cid);
      }
    };
    await drawChildren(rootNode.id);
  } else if (target === "region") {
    await drawNode(selectedNode, true);
  } else {
    // processed / final-output
    await drawNode(selectedNode, true);
  }

  const mime =
    format === "jpeg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
  const ext = format === "jpeg" ? "jpg" : format;
  const slug = selectedNode.name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  return {
    dataUrl: canvas.toDataURL(mime, format === "png" ? undefined : quality),
    width: outW,
    height: outH,
    fileName: `${slug}_${target}.${ext}`,
  };
}
