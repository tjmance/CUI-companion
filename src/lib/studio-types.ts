export type StudioTab =
  | "overview"
  | "workflow"
  | "storyboard"
  | "generate"
  | "video"
  | "prompting"
  | "settings";

export type CreativeSectionId =
  | "input"
  | "model"
  | "prompts"
  | "resolution"
  | "sampler"
  | "denoise"
  | "output";

export type WorkflowControl = {
  id: string;
  label: string;
  value: string;
  nodeId: string;
  nodeType: string;
  hint?: string;
};

export type WorkflowSection = {
  id: CreativeSectionId;
  title: string;
  description: string;
  controls: WorkflowControl[];
};

export type UnmappedNode = {
  nodeId: string;
  nodeType: string;
  title: string;
  summary: string;
  details: string;
};

export type WorkflowPreset = {
  id: string;
  name: string;
  createdAt: string;
  sourceType: "comfy-workflow-json" | "comfy-api-json" | "comfy-template-json";
  executionMode?: "prompt-api" | "installed-template" | "canvas-only";
  rawJson: string;
  sections: WorkflowSection[];
  unmappedNodes: UnmappedNode[];
  supportedSections: CreativeSectionId[];
  notes: string[];
};

export type GeneratedResult = {
  id: string;
  imagePath: string;
  videoPath?: string;
  mediaType?: "image" | "video";
  promptSummary: string;
  createdAt: string;
  isWinner: boolean;
  source: "mock" | "runpod" | "ltx";
};

export type ShotStatus =
  | "draft"
  | "ready"
  | "queued"
  | "running"
  | "completed"
  | "failed";

export type StoryboardShot = {
  id: string;
  title: string;
  order: number;
  prompt: string;
  negativePrompt: string;
  shotNotes: string;
  moodKeywords: string;
  environment: string;
  composition: string;
  lighting: string;
  camera: string;
  videoPrompt?: string;
  durationSeconds?: string;
  fps?: string;
  motionLevel?: "low" | "medium" | "high";
  productionMode?: "fast" | "quality";
  keyframeRole?: "opening" | "reveal" | "twist" | "transition";
  audioEnabled?: boolean;
  denoise: string;
  cfg: string;
  steps: string;
  seed: string;
  model: string;
  referenceImagePaths: string[];
  status: ShotStatus;
  selectedResultId?: string;
  lastRunAt?: string;
  results: GeneratedResult[];
};

export type Storyboard = {
  id: string;
  title: string;
  concept: string;
  workflowPresetId?: string;
  shots: StoryboardShot[];
};

export type Project = {
  id: string;
  name: string;
  tagline: string;
  format: string;
  createdAt: string;
  storyboard: Storyboard;
};

export type PromptPack = {
  positivePrompt: string;
  negativePrompt: string;
  subject: string;
  environment: string;
  wardrobeProps: string;
  composition: string;
  camera: string;
  lighting: string;
  moodStyle: string;
  suggestedSettings: string;
  strongSignals: string[];
  inferredSuggestions: string[];
};

export type ImagePromptAnalysis = {
  id: string;
  imagePath: string;
  imageName: string;
  createdAt: string;
  promptPack: PromptPack;
  rawResponse: string;
  linkedShotId?: string;
};

export type GenerationJob = {
  id: string;
  shotId: string;
  storyboardId: string;
  backend: "mock" | "runpod";
  status: ShotStatus;
  submittedAt: string;
  completedAt?: string;
  providerJobId?: string;
  outputIds: string[];
  error?: string;
  events?: string[];
  outputUrl?: string;
};

export type AppSettings = {
  backendMode: "mock" | "runpod";
  runpodBaseUrl: string;
  runpodApiToken: string;
  promptApiPath: string;
  historyApiPath: string;
  mediaApiPath: string;
  preferredModel: string;
  preferredVideoModel?: string;
  defaultVideoDuration?: string;
  defaultFps?: string;
  creatorName: string;
};

export type AppState = {
  version: number;
  activeProjectId: string;
  settings: AppSettings;
  projects: Project[];
  workflowPresets: WorkflowPreset[];
  analyses: ImagePromptAnalysis[];
  jobs: GenerationJob[];
};

export type StudioAction =
  | { type: "update-settings"; payload: Partial<AppSettings> }
  | { type: "import-workflow"; payload: { name: string; rawJson: string } }
  | { type: "create-shot"; payload?: { afterShotId?: string } }
  | { type: "update-shot"; payload: { shotId: string; patch: Partial<StoryboardShot> } }
  | { type: "duplicate-shot"; payload: { shotId: string } }
  | { type: "delete-shot"; payload: { shotId: string } }
  | { type: "move-shot"; payload: { shotId: string; direction: "up" | "down" } }
  | { type: "run-shot"; payload: { shotId: string } }
  | { type: "run-video"; payload: { shotId: string } }
  | { type: "select-result"; payload: { shotId: string; resultId: string } }
  | { type: "send-analysis-to-storyboard"; payload: { analysisId: string; shotId?: string } };
