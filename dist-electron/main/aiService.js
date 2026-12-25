import { GoogleGenAI } from "@google/genai";
function getAiClient() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not configured in the environment.");
    }
    return new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
}
function parseDataUrl(dataUrl) {
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
    if (!match)
        return null;
    return { mimeType: match[1], data: match[2] };
}
export async function detectRegionsWithGemini(req) {
    const parsed = parseDataUrl(req.imageDataUrl);
    if (!parsed) {
        throw new Error("Invalid base64 image data URL.");
    }
    const ai = getAiClient();
    const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        store: false,
        system_instruction: "You are an expert computer vision and image composition engine for VectorForge. " +
            "Analyze the provided image region and propose clean, logically nested rectangular child regions " +
            "that decompose the image into semantically meaningful non-destructive editing layers. " +
            "All bounding boxes MUST use normalized coordinates [0..1] relative to the supplied image: x, y, width, height.",
        input: [
            { type: "image", mime_type: parsed.mimeType, data: parsed.data },
            {
                type: "text",
                text: `Parent region name: "${req.parentName || "Original Image"}". ` +
                    `Existing child regions: ${JSON.stringify(req.existingChildren || [])}. ` +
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
    return JSON.parse(interaction.output_text || "{}");
}
export async function runPromptWorkflowWithGemini(req) {
    const ai = getAiClient();
    const inputBlocks = [];
    if (req.imageDataUrl) {
        const parsed = parseDataUrl(req.imageDataUrl);
        if (parsed) {
            inputBlocks.push({ type: "image", mime_type: parsed.mimeType, data: parsed.data });
        }
    }
    inputBlocks.push({
        type: "text",
        text: `User Request: "${req.prompt}"\n` +
            `Active Region Node: "${req.activeNodeName || "Original Image"}"\n` +
            `Current Image Tree:\n${req.treeSummary || "Root"}\n` +
            `Current Processing Graph Nodes: ${JSON.stringify(req.currentGraphNodes || [])}\n\n` +
            "Available raster node pluginIds:\n" +
            "- color.brightness, color.contrast, color.exposure, color.gamma, color.levels, color.hue, color.saturation, color.vibrance, color.white_balance, color.invert, color.grayscale, color.color_balance\n" +
            "- filter.gaussian_blur, filter.box_blur, filter.median_blur, filter.bilateral, filter.unsharp_mask, filter.sharpen, filter.emboss, filter.high_pass, filter.edge_detect, filter.sobel, filter.laplacian, filter.denoise, filter.quantize\n" +
            "- seg.binary_threshold, seg.otsu_threshold, seg.adaptive_threshold, seg.bg_removal\n" +
            "- morph.erosion, morph.dilation, morph.opening, morph.closing, morph.gradient\n" +
            "- comp.blend (mode: normal|multiply|screen|overlay|difference, opacity: 0..1)\n" +
            "Return concrete node adjustments (configure, add, or disable) with valid JSON parameter overrides, optional suggestedRegions, and concise notes.",
    });
    const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        store: false,
        system_instruction: "You are the embedded image processing workflow architect inside VectorForge. " +
            "Translate creative editing requests (cinematic grade, sharpening, edge styling, noise cleanup, subject isolation, duotone, blueprint look) " +
            "into concrete non-destructive raster node graph adjustments.",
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
    return JSON.parse(interaction.output_text || "{}");
}
export async function suggestPipelineWithGemini(req) {
    const ai = getAiClient();
    const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        store: false,
        system_instruction: "You are a digital imaging specialist recommending non-destructive node-based raster processing pipelines.",
        input: `Region: "${req.regionName || "Image"}" (${req.width ?? 0}x${req.height ?? 0}px)\n` +
            `Goal: ${req.goal || "Balanced clarity and tonal depth"}\n` +
            `Statistics: ${req.statsSummary || "Unavailable"}\n` +
            "Suggest exact node pluginIds and parameter JSON overrides to improve the image.",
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
    return JSON.parse(interaction.output_text || "{}");
}
