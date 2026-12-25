import { platformBridge } from "@shared/lib/platformBridge";

export interface AIDetectedRegion {
  name: string;
  category: string;
  x: number;
  y: number;
  width: number;
  height: number;
  suggestedFocus: string;
  rationale: string;
}

export interface DetectRegionsResponse {
  strategySummary?: string;
  regions: AIDetectedRegion[];
}

export interface AIWorkflowPlan {
  explanation: string;
  graphAdjustments: Array<{
    pluginId: string;
    action: "configure" | "add" | "disable";
    paramsJson: string;
    reason: string;
  }>;
  suggestedRegions: Array<{
    name: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  notes: string[];
}

export interface SuggestPipelineResponse {
  summary: string;
  recommendedNodes: Array<{
    pluginId: string;
    paramsJson: string;
    reason: string;
  }>;
  tips: string[];
}

export const aiClient = {
  detectRegions(payload: {
    imageDataUrl: string;
    parentName?: string;
    existingChildren?: string[];
  }): Promise<DetectRegionsResponse> {
    return platformBridge.detectRegions(payload) as Promise<DetectRegionsResponse>;
  },

  promptWorkflow(payload: {
    prompt: string;
    imageDataUrl?: string;
    activeNodeName?: string;
    treeSummary?: string;
    currentGraphNodes?: Array<{ id: string; pluginId: string; label: string }>;
  }): Promise<AIWorkflowPlan> {
    return platformBridge.promptWorkflow(payload) as Promise<AIWorkflowPlan>;
  },

  suggestPipeline(payload: {
    regionName?: string;
    width?: number;
    height?: number;
    goal?: string;
    statsSummary?: string;
  }): Promise<SuggestPipelineResponse> {
    return platformBridge.suggestPipeline(payload) as Promise<SuggestPipelineResponse>;
  },
};
