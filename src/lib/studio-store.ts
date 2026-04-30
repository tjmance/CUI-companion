import fs from "node:fs/promises";
import path from "node:path";
import { AppState, GeneratedResult, ImagePromptAnalysis, Project, StoryboardShot } from "@/lib/studio-types";

const STORAGE_ROOT = path.resolve(process.env.APP_STORAGE_ROOT?.trim() || path.join(process.cwd(), "storage"));
const STATE_FILE = path.join(STORAGE_ROOT, "app-state.json");
const ASSET_ROOT = path.join(STORAGE_ROOT, "assets");

function nowIso() {
  return new Date().toISOString();
}

function sampleShot(id: string, order: number, title: string, prompt: string): StoryboardShot {
  return {
    id,
    title,
    order,
    prompt,
    negativePrompt: "muddy details, extra limbs, clutter, low contrast, deformed anatomy",
    shotNotes: "Keep the frame premium and creator-friendly with obvious focal hierarchy.",
    moodKeywords: "cinematic, polished, premium, storytelling",
    environment: order === 1 ? "Neon studio with reflective floor" : "Rooftop at blue hour with city haze",
    composition: order === 1 ? "Medium-wide establishing shot" : "Three-quarter portrait with negative space",
    lighting: order === 1 ? "Soft top light with practical accents" : "Rim light and soft key from camera left",
    camera: order === 1 ? "35mm lens feel, subtle parallax" : "50mm portrait framing, shallow depth of field",
    videoPrompt: "Slow cinematic movement with restrained subject motion, realistic light falloff, vertical 9:16.",
    durationSeconds: "8",
    fps: "24",
    motionLevel: "low",
    productionMode: "quality",
    keyframeRole: order === 1 ? "opening" : "reveal",
    audioEnabled: true,
    denoise: order === 1 ? "0.45" : "0.38",
    cfg: order === 1 ? "6.5" : "7.0",
    steps: order === 1 ? "28" : "32",
    seed: String(1000 + order),
    model: "Flux / cinematic realism",
    referenceImagePaths: [],
    status: "ready",
    results: [],
  };
}

function createSeedState(): AppState {
  const projectId = crypto.randomUUID();
  const workflowId = crypto.randomUUID();
  const shotOne = sampleShot(crypto.randomUUID(), 1, "Hook frame", "A confident creator walking into a glowing studio, editorial fashion energy, cinematic mood.");
  const shotTwo = sampleShot(crypto.randomUUID(), 2, "Hero close-up", "Close portrait of the creator holding a camera rig, premium commercial lighting, subtle city bokeh.");

  const project: Project = {
    id: projectId,
    name: "Midnight Launch Storyboard",
    tagline: "Image-first creator pipeline with premium editorial polish.",
    format: "Social content sequence",
    createdAt: nowIso(),
    storyboard: {
      id: crypto.randomUUID(),
      title: "Launch Sequence",
      concept: "A creator-focused sequence that escalates from mood and setup into clean hero outputs.",
      workflowPresetId: workflowId,
      shots: [shotOne, shotTwo],
    },
  };

  return {
    version: 1,
    activeProjectId: projectId,
    settings: {
      backendMode: "mock",
      runpodBaseUrl: "",
      runpodApiToken: "",
      promptApiPath: "/prompt",
      historyApiPath: "/history",
      mediaApiPath: "/view",
      preferredModel: "Premium creator realism",
      preferredVideoModel: "LTX 2.3 image-to-video",
      defaultVideoDuration: "8",
      defaultFps: "24",
      creatorName: "Arwa Studio",
    },
    projects: [project],
    workflowPresets: [
      {
        id: workflowId,
        name: "Starter Creator Workflow",
        createdAt: nowIso(),
        sourceType: "comfy-workflow-json",
        executionMode: "canvas-only",
        rawJson: JSON.stringify(
          {
            nodes: [
              {
                id: 1,
                type: "LoadImage",
                title: "Reference Image",
                inputs: { image: "creator-ref.png" },
              },
              {
                id: 2,
                type: "CheckpointLoaderSimple",
                title: "Model Loader",
                widgets_values: ["cinematicModel.safetensors"],
              },
              {
                id: 3,
                type: "CLIPTextEncode",
                title: "Positive Prompt",
                inputs: { text: "premium creator portrait with cinematic polish" },
              },
              {
                id: 4,
                type: "KSampler",
                title: "Main Sampler",
                inputs: { steps: 28, cfg: 6.5, sampler_name: "dpmpp_2m", seed: 1001, denoise: 0.45 },
              },
              {
                id: 5,
                type: "SaveImage",
                title: "Output",
                inputs: { filename_prefix: "creator_launch" },
              },
            ],
          },
          null,
          2,
        ),
        sections: [
          {
            id: "input",
            title: "Input Media",
            description: "Reference image and starting media nodes.",
            controls: [
              { id: "1-image", label: "image", value: "creator-ref.png", nodeId: "1", nodeType: "LoadImage" },
            ],
          },
          {
            id: "model",
            title: "Model",
            description: "Model loader controls.",
            controls: [
              { id: "2-model", label: "widget_1", value: "cinematicModel.safetensors", nodeId: "2", nodeType: "CheckpointLoaderSimple" },
            ],
          },
          {
            id: "prompts",
            title: "Prompts",
            description: "Prompt conditioning.",
            controls: [
              { id: "3-text", label: "text", value: "premium creator portrait with cinematic polish", nodeId: "3", nodeType: "CLIPTextEncode" },
            ],
          },
          {
            id: "sampler",
            title: "Sampler",
            description: "Core sampler controls.",
            controls: [
              { id: "4-steps", label: "steps", value: "28", nodeId: "4", nodeType: "KSampler" },
              { id: "4-cfg", label: "cfg", value: "6.5", nodeId: "4", nodeType: "KSampler" },
              { id: "4-denoise", label: "denoise", value: "0.45", nodeId: "4", nodeType: "KSampler" },
            ],
          },
          {
            id: "output",
            title: "Output",
            description: "Output nodes and naming.",
            controls: [
              { id: "5-filename", label: "filename_prefix", value: "creator_launch", nodeId: "5", nodeType: "SaveImage" },
            ],
          },
        ],
        unmappedNodes: [],
        supportedSections: ["input", "model", "prompts", "sampler", "output"],
        notes: [
          "This starter preset is seeded so the interface has useful content from first launch.",
        ],
      },
    ],
    analyses: [],
    jobs: [],
  };
}

async function ensureStorage() {
  await fs.mkdir(ASSET_ROOT, { recursive: true });
}

function migrateWorkflowPreset(preset: AppState["workflowPresets"][number]) {
  // Older saves may have misclassified template JSON as a normal workflow export.
  try {
    const parsed = JSON.parse(preset.rawJson) as { definitions?: { subgraphs?: unknown[] }; nodes?: unknown; prompt?: unknown };
    const isTemplate =
      Array.isArray(parsed.definitions?.subgraphs) && parsed.definitions?.subgraphs.length > 0;
    const isWorkflow = Array.isArray(parsed.nodes);

    const sourceType: AppState["workflowPresets"][number]["sourceType"] = isTemplate
      ? "comfy-template-json"
      : isWorkflow
        ? "comfy-workflow-json"
        : "comfy-api-json";
    const executionMode: NonNullable<AppState["workflowPresets"][number]["executionMode"]> = isTemplate
      ? "installed-template"
      : isWorkflow
        ? "canvas-only"
        : "prompt-api";

    return {
      ...preset,
      sourceType,
      executionMode,
    };
  } catch {
    return {
      ...preset,
      sourceType: preset.sourceType ?? "comfy-api-json",
      executionMode: preset.executionMode ?? "prompt-api",
    };
  }
}

export async function readState(): Promise<AppState> {
  await ensureStorage();

  try {
    const contents = await fs.readFile(STATE_FILE, "utf-8");
    const state = JSON.parse(contents) as AppState;
    return {
      ...state,
      workflowPresets: (state.workflowPresets ?? []).map(migrateWorkflowPreset),
    };
  } catch {
    const seed = createSeedState();
    await writeState(seed);
    return seed;
  }
}

export async function writeState(state: AppState) {
  await ensureStorage();
  await fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2), "utf-8");
}

export async function updateState(mutator: (state: AppState) => Promise<AppState> | AppState) {
  const state = await readState();
  const nextState = await mutator(state);
  await writeState(nextState);
  return nextState;
}

export async function saveUploadedFile(file: File) {
  await ensureStorage();
  const buffer = Buffer.from(await file.arrayBuffer());
  const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.\-_]/g, "-")}`;
  const relativePath = path.join("uploads", safeName);
  const fullPath = path.join(ASSET_ROOT, relativePath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
  return {
    relativePath,
    publicUrl: `/api/assets/${relativePath.replaceAll("\\", "/")}`,
  };
}

export async function saveGeneratedSvg(name: string, svg: string) {
  await ensureStorage();
  const safeName = `${Date.now()}-${name.replace(/[^a-zA-Z0-9.\-_]/g, "-")}.svg`;
  const relativePath = path.join("generated", safeName);
  const fullPath = path.join(ASSET_ROOT, relativePath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, svg, "utf-8");
  return {
    relativePath,
    publicUrl: `/api/assets/${relativePath.replaceAll("\\", "/")}`,
  };
}

export async function resolveAssetPath(assetPath: string[]) {
  const target = path.join(ASSET_ROOT, ...assetPath);
  const normalized = path.normalize(target);

  if (!normalized.startsWith(path.normalize(ASSET_ROOT))) {
    throw new Error("Invalid asset path");
  }

  return normalized;
}

export function activeProject(state: AppState) {
  return state.projects.find((project) => project.id === state.activeProjectId) ?? state.projects[0];
}

export function activeStoryboard(state: AppState) {
  return activeProject(state).storyboard;
}

export function replaceStoryboardShot(
  state: AppState,
  shotId: string,
  updater: (shot: StoryboardShot, storyboard: Project["storyboard"]) => StoryboardShot,
) {
  return {
    ...state,
    projects: state.projects.map((project) => {
      if (project.id !== state.activeProjectId) {
        return project;
      }

      const storyboard = project.storyboard;
      return {
        ...project,
        storyboard: {
          ...storyboard,
          shots: storyboard.shots.map((shot) =>
            shot.id === shotId ? updater(shot, storyboard) : shot,
          ),
        },
      };
    }),
  };
}

export function createMockAnalysis(
  publicUrl: string,
  imageName: string,
): ImagePromptAnalysis {
  const cleaned = imageName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
  const base = cleaned.length > 0 ? cleaned : "editorial creator reference";

  return {
    id: crypto.randomUUID(),
    imagePath: publicUrl,
    imageName,
    createdAt: nowIso(),
    rawResponse: JSON.stringify(
      {
        mode: "mock-analysis",
        note: "Generated locally so the app works immediately without external AI setup.",
      },
      null,
      2,
    ),
    promptPack: {
      positivePrompt: `${base}, premium content creator portrait, cinematic realism, rich detail, flattering skin texture, controlled highlights, polished commercial finish`,
      negativePrompt: "blurry, duplicate features, low detail, noisy shadows, warped hands, text artifacts, oversaturated skin",
      subject: `Primary subject appears to center on ${base} with a polished creator-forward presentation.`,
      environment: "Styled production environment with clean depth separation and premium background atmosphere.",
      wardrobeProps: "Useful props may include camera gear, phone rig, headphones, desk accents, or branded styling details if visible.",
      composition: "Lead with a clear focal subject, medium or portrait framing, negative space for captions, and clean visual hierarchy.",
      camera: "35mm to 50mm lens feel, shallow depth of field, crisp subject separation, subtle editorial framing.",
      lighting: "Soft key light, controlled rim separation, practical highlights, and contrast shaped for social-ready content.",
      moodStyle: "editorial, premium, creator-led, cinematic, polished, social campaign energy",
      suggestedSettings: "Suggested starting point: 28 to 34 steps, CFG 6.5 to 7.5, denoise 0.35 to 0.5, moderate prompt adherence.",
      strongSignals: [
        "Human-centered composition is likely the main read.",
        "The image benefits from preserving premium polish and clean subject hierarchy.",
      ],
      inferredSuggestions: [
        "Lean into editorial commercial styling for stronger output consistency.",
        "Keep captions and branding space in the frame if this becomes a social asset.",
      ],
    },
  };
}

export function createGeneratedResult(
  imagePath: string,
  promptSummary: string,
  source: GeneratedResult["source"],
  mediaType: GeneratedResult["mediaType"] = "image",
  videoPath?: string,
): GeneratedResult {
  return {
    id: crypto.randomUUID(),
    imagePath,
    videoPath,
    mediaType,
    promptSummary,
    createdAt: nowIso(),
    isWinner: false,
    source,
  };
}
