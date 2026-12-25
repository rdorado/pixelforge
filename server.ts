import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === "production";

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // 1. Hierarchical Region Detection & Decomposition
  app.post("/api/ai/detect-regions", async (req, res) => {
    try {
      const { imageDataUrl, parentName, existingChildren } = req.body as {
        imageDataUrl?: string;
        parentName?: string;
        existingChildren?: string[];
      };

      if (!imageDataUrl) {
        return res.status(400).json({ error: "imageDataUrl is required." });
      }
      const parsed = parseDataUrl(imageDataUrl);
      if (!parsed) {
        return res.status(400).json({ error: "Invalid base64 image data URL." });
      }

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        store: false,
        system_instruction:
          "You are an expert computer vision and image composition engine for VectorForge. " +
          "Analyze the provided image region and propose clean, logically nested rectangular child regions " +
          "that decompose the image into semantically meaningful non-destructive editing layers. " +
          "All bounding boxes MUST use normalized coordinates [0..1] relative to the supplied image: x, y, width, height.",
        input: [
          { type: "image", mime_type: parsed.mimeType, data: parsed.data },
          {
            type: "text",
            text:
              `Parent region name: "${parentName || "Original Image"}". ` +
              `Existing child regions: ${JSON.stringify(existingChildren || [])}. ` +
              "Identify 3 to 6 distinct visual subjects or layers inside this region, suggest semantic names, " +
              "and recommend an appropriate raster processing focus (e.g. denoise, color grade, sharpen, mask, blur).",
          },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              strategySummary: { type: "string" },
              regions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    category: { type: "string" },
                    x: { type: "number" },
                    y: { type: "number" },
                    width: { type: "number" },
                    height: { type: "number" },
                    suggestedFocus: { type: "string" },
                    rationale: { type: "string" },
                  },
                  required: ["name", "category", "x", "y", "width", "height", "suggestedFocus", "rationale"],
                },
              },
            },
            required: ["strategySummary", "regions"],
          },
        },
      });

      res.json(JSON.parse(interaction.output_text || "{}"));
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI region detection failed";
      console.error("[/api/ai/detect-regions]", message);
      res.status(500).json({ error: message });
    }
  });

  // 2. Natural Language Node-Based Image Processing Workflow Assistant
  app.post("/api/ai/prompt-workflow", async (req, res) => {
    try {
      const { prompt, imageDataUrl, activeNodeName, treeSummary, currentGraphNodes } = req.body as {
        prompt?: string;
        imageDataUrl?: string;
        activeNodeName?: string;
        treeSummary?: string;
        currentGraphNodes?: Array<{ id: string; pluginId: string; label: string }>;
      };

      if (!prompt || !prompt.trim()) {
        return res.status(400).json({ error: "prompt is required." });
      }

      const ai = getAiClient();
      const inputBlocks: Array<
        { type: "image"; mime_type: string; data: string } | { type: "text"; text: string }
      > = [];

      if (imageDataUrl) {
        const parsed = parseDataUrl(imageDataUrl);
        if (parsed) {
          inputBlocks.push({ type: "image", mime_type: parsed.mimeType, data: parsed.data });
        }
      }

      inputBlocks.push({
        type: "text",
        text:
          `User Request: "${prompt}"\n` +
          `Active Region Node: "${activeNodeName || "Original Image"}"\n` +
          `Current Image Tree:\n${treeSummary || "Root"}\n` +
          `Current Processing Graph Nodes: ${JSON.stringify(currentGraphNodes || [])}\n\n` +
          "Available raster node pluginIds:\n" +
          "- color.brightness (brightness [-100..100])\n" +
          "- color.contrast (contrast [-100..100])\n" +
          "- color.exposure (exposure [-3..3])\n" +
          "- color.gamma (gamma [0.2..3.0])\n" +
          "- color.levels (blackPoint [0..120], whitePoint [135..255], gamma [0.3..2.5])\n" +
          "- color.hue (degrees [-180..180])\n" +
          "- color.saturation (amount [-100..100])\n" +
          "- color.vibrance (amount [-100..100])\n" +
          "- color.white_balance (temperature [-100..100], tint [-100..100])\n" +
          "- color.invert, color.grayscale\n" +
          "- color.color_balance (shadows [-100..100], midtones [-100..100], highlights [-100..100])\n" +
          "- filter.gaussian_blur (radius [0..8]), filter.box_blur (radius [0..6]), filter.median_blur (radius [1..2])\n" +
          "- filter.bilateral (strength [0..5]), filter.unsharp_mask (amount [0..2.5], radius [1..4])\n" +
          "- filter.sharpen (amount [0..2.5]), filter.emboss, filter.high_pass (radius [1..5])\n" +
          "- filter.edge_detect (sensitivity [0.2..3.0]), filter.sobel (sensitivity [0.2..3.0]), filter.laplacian (gain [0.5..3])\n" +
          "- filter.denoise (strength [0..5]), filter.quantize (colors [2..16])\n" +
          "- seg.binary_threshold (threshold [0..255], invert [boolean]), seg.otsu_threshold, seg.bg_removal (tolerance [5..120])\n" +
          "- morph.erosion, morph.dilation, morph.opening, morph.closing, morph.gradient (radius [1..3])\n" +
          "- comp.blend (mode: normal|multiply|screen|overlay|difference|darken|lighten, opacity [0..1])\n" +
          "Return actionable graph adjustments, optional suggestedRegions, and concise notes.",
      });

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        store: false,
        system_instruction:
          "You are the embedded image processing workflow architect inside VectorForge. " +
          "Translate creative editing requests into concrete non-destructive raster processing graph adjustments and region suggestions.",
        input: inputBlocks,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              explanation: { type: "string" },
              graphAdjustments: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    pluginId: { type: "string" },
                    action: { type: "string", enum: ["configure", "add", "disable"] },
                    paramsJson: { type: "string" },
                    reason: { type: "string" },
                  },
                  required: ["pluginId", "action", "paramsJson", "reason"],
                },
              },
              suggestedRegions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    x: { type: "number" },
                    y: { type: "number" },
                    width: { type: "number" },
                    height: { type: "number" },
                  },
                  required: ["name", "x", "y", "width", "height"],
                },
              },
              notes: { type: "array", items: { type: "string" } },
            },
            required: ["explanation", "graphAdjustments", "suggestedRegions", "notes"],
          },
        },
      });

      res.json(JSON.parse(interaction.output_text || "{}"));
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI workflow prompt failed";
      console.error("[/api/ai/prompt-workflow]", message);
      res.status(500).json({ error: message });
    }
  });

  // 3. Raster Pipeline Suggestion
  app.post("/api/ai/suggest-pipeline", async (req, res) => {
    try {
      const { regionName, width, height, goal, statsSummary } = req.body as {
        regionName?: string;
        width?: number;
        height?: number;
        goal?: string;
        statsSummary?: string;
      };

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        store: false,
        system_instruction:
          "You are a digital imaging specialist recommending non-destructive node-based raster processing pipelines.",
        input:
          `Region: "${regionName || "Image"}" (${width ?? 0}x${height ?? 0}px)\n` +
          `Goal: ${goal || "Balanced clarity, clean contrast, and crisp detail"}\n` +
          `Statistics: ${statsSummary || "Unavailable"}\n` +
          "Provide exact node pluginIds and parameter JSON overrides.",
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              summary: { type: "string" },
              recommendedNodes: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    pluginId: { type: "string" },
                    paramsJson: { type: "string" },
                    reason: { type: "string" },
                  },
                  required: ["pluginId", "paramsJson", "reason"],
                },
              },
              tips: { type: "array", items: { type: "string" } },
            },
            required: ["summary", "recommendedNodes", "tips"],
          },
        },
      });

      res.json(JSON.parse(interaction.output_text || "{}"));
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI pipeline suggestion failed";
      console.error("[/api/ai/suggest-pipeline]", message);
      res.status(500).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VectorForge server listening on http://localhost:${PORT}`);
  });
}

startServer();
