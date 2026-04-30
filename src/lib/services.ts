import { normalizeWorkflow } from "@/lib/workflow";
import {
  AppState,
  GeneratedResult,
  GenerationJob,
  PromptPack,
  StoryboardShot,
  WorkflowPreset,
} from "@/lib/studio-types";
import {
  activeProject,
  activeStoryboard,
  createGeneratedResult,
  replaceStoryboardShot,
  saveGeneratedSvg,
} from "@/lib/studio-store";

type RunpodPromptResponse = {
  prompt_id: string;
  number?: number;
  node_errors?: Record<string, unknown>;
};

type RunpodHistoryRecord = {
  outputs?: Record<
    string,
    {
      images?: Array<{
        filename: string;
        subfolder: string;
        type: string;
      }>;
      videos?: Array<{
        filename: string;
        subfolder: string;
        type: string;
      }>;
      gifs?: Array<{
        filename: string;
        subfolder: string;
        type: string;
      }>;
    }
  >;
  status?: {
    completed?: boolean;
    status_str?: string;
  };
};

type RunpodObjectInfo = Record<
  string,
  {
    input?: {
      required?: Record<string, unknown>;
      optional?: Record<string, unknown>;
    };
    input_order?: {
      required?: string[];
      optional?: string[];
    };
  }
>;

type ComfyPromptNode = {
  class_type: string;
  inputs: Record<string, unknown>;
  _meta?: {
    title?: string;
  };
};

type ComfyPrompt = Record<string, ComfyPromptNode>;

type TemplateNodeInput = {
  name: string;
  type?: string;
  link?: number | null;
  widget?: {
    name?: string;
  };
};

type TemplateNodeOutput = {
  links?: number[] | null;
};

type TemplateNode = {
  id: number;
  type: string;
  title?: string;
  inputs?: TemplateNodeInput[];
  outputs?: TemplateNodeOutput[];
  widgets_values?: unknown[];
};

type TemplateLink = {
  id: number;
  origin_id: number;
  origin_slot: number;
  target_id: number;
  target_slot: number;
  type?: string;
};

type TemplateSubgraph = {
  id: string;
  name?: string;
  inputs?: Array<{
    name: string;
    label?: string;
    type?: string;
    linkIds?: number[];
  }>;
  outputs?: Array<{
    name: string;
    type?: string;
    linkIds?: number[];
  }>;
  nodes?: TemplateNode[];
  links?: TemplateLink[];
};

type TemplateWorkflowJson = {
  definitions?: {
    subgraphs?: TemplateSubgraph[];
  };
  nodes?: Array<{
    id: number;
    type: string;
    inputs?: TemplateNodeInput[];
    outputs?: TemplateNodeOutput[];
    widgets_values?: unknown[];
  }>;
};

const BLOCKED_PROVIDER_NODE_PATTERN = /^LtxvApi/i;

function hashHue(input: string) {
  let total = 0;
  for (const char of input) {
    total = (total + char.charCodeAt(0) * 13) % 360;
  }
  return total;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildShotPromptSummary(shot: StoryboardShot) {
  return `${shot.prompt} | ${shot.moodKeywords} | ${shot.lighting}`;
}

function buildMockSvg(shot: StoryboardShot) {
  const hue = hashHue(shot.prompt);
  const title = escapeHtml(shot.title);
  const prompt = escapeHtml(shot.prompt);
  const style = escapeHtml(shot.moodKeywords || "cinematic, polished");
  const lighting = escapeHtml(shot.lighting || "soft key lighting");

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600" viewBox="0 0 1200 1600">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="hsl(${hue} 72% 58%)" />
          <stop offset="55%" stop-color="hsl(${(hue + 45) % 360} 68% 30%)" />
          <stop offset="100%" stop-color="hsl(${(hue + 110) % 360} 75% 16%)" />
        </linearGradient>
      </defs>
      <rect width="1200" height="1600" fill="url(#bg)" />
      <circle cx="900" cy="280" r="220" fill="rgba(255,255,255,0.1)" />
      <circle cx="260" cy="1340" r="180" fill="rgba(255,255,255,0.08)" />
      <rect x="88" y="88" width="1024" height="1424" rx="44" fill="rgba(8,8,14,0.22)" stroke="rgba(255,255,255,0.18)" />
      <text x="140" y="220" fill="white" font-size="42" font-family="Georgia, serif" letter-spacing="2">COMFY CREATOR PREVIEW</text>
      <text x="140" y="310" fill="white" font-size="84" font-weight="700" font-family="Arial, sans-serif">${title}</text>
      <foreignObject x="140" y="390" width="920" height="320">
        <div xmlns="http://www.w3.org/1999/xhtml" style="font-family:Arial,sans-serif;color:white;font-size:34px;line-height:1.35;">
          ${prompt}
        </div>
      </foreignObject>
      <text x="140" y="860" fill="rgba(255,255,255,0.9)" font-size="28" font-family="Arial, sans-serif">Style</text>
      <text x="140" y="904" fill="white" font-size="38" font-family="Arial, sans-serif">${style}</text>
      <text x="140" y="1010" fill="rgba(255,255,255,0.9)" font-size="28" font-family="Arial, sans-serif">Lighting</text>
      <text x="140" y="1054" fill="white" font-size="38" font-family="Arial, sans-serif">${lighting}</text>
      <text x="140" y="1170" fill="rgba(255,255,255,0.9)" font-size="28" font-family="Arial, sans-serif">Settings</text>
      <text x="140" y="1214" fill="white" font-size="38" font-family="Arial, sans-serif">Steps ${escapeHtml(shot.steps)} • CFG ${escapeHtml(shot.cfg)} • Denoise ${escapeHtml(shot.denoise)}</text>
    </svg>
  `.trim();
}

async function runMockGeneration(state: AppState, shotId: string) {
  const storyboard = activeStoryboard(state);
  const shot = storyboard.shots.find((item) => item.id === shotId);

  if (!shot) {
    throw new Error("Shot not found");
  }

  const generated = await saveGeneratedSvg(shot.title, buildMockSvg(shot));
  const result = createGeneratedResult(generated.publicUrl, buildShotPromptSummary(shot), "mock");
  const job: GenerationJob = {
    id: crypto.randomUUID(),
    shotId,
    storyboardId: storyboard.id,
    backend: "mock",
    status: "completed",
    submittedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    outputIds: [result.id],
  };

  const nextState = replaceStoryboardShot(state, shotId, (existingShot) => ({
    ...existingShot,
    status: "completed",
    lastRunAt: new Date().toISOString(),
    results: [result, ...existingShot.results],
  }));

  return {
    ...nextState,
    jobs: [job, ...nextState.jobs],
  };
}

async function tryRunpodGeneration(state: AppState, shotId: string) {
  const { runpodBaseUrl, runpodApiToken, promptApiPath, historyApiPath, mediaApiPath } = state.settings;
  const storyboard = activeStoryboard(state);
  const shot = storyboard.shots.find((item) => item.id === shotId);

  if (!shot) {
    throw new Error("Shot not found");
  }

  const project = activeProject(state);
  const preset = state.workflowPresets.find((item) => item.id === project.storyboard.workflowPresetId);
  if (!preset) {
    throw new Error("No workflow preset selected for this storyboard");
  }

  const promptPayload = await buildRunpodPromptPayload(runpodBaseUrl, preset, shot);
  const extraPnginfoWorkflow = buildExtraPnginfoWorkflow(preset.rawJson);

  const promptResponse = await fetch(new URL(promptApiPath, runpodBaseUrl).toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(runpodApiToken ? { Authorization: `Bearer ${runpodApiToken}` } : {}),
    },
    body: JSON.stringify({
      prompt: promptPayload,
      client_id: "comfy-creator-console",
      extra_data: {
        shotPrompt: shot.prompt,
        shotNegativePrompt: shot.negativePrompt,
        // Some installed ComfyUI extensions (ex: focus_nodes) expect this to exist.
        extra_pnginfo: {
          workflow: extraPnginfoWorkflow,
        },
      },
    }),
  });

  if (!promptResponse.ok) {
    const message = await promptResponse.text();
    throw new Error(`RunPod prompt request failed: ${message}`);
  }

  const submitted = (await promptResponse.json()) as RunpodPromptResponse;
  if (!submitted.prompt_id) {
    throw new Error("RunPod prompt request did not return a prompt_id");
  }

  const historyRecord = await waitForRunpodHistory(
    runpodBaseUrl,
    historyApiPath,
    submitted.prompt_id,
    runpodApiToken,
  );
  const imageOutput = extractRunpodImage(historyRecord);
  const imageUrl = buildRunpodMediaUrl(runpodBaseUrl, mediaApiPath, imageOutput);
  const result = createGeneratedResult(imageUrl, buildShotPromptSummary(shot), "runpod");
  const job: GenerationJob = {
    id: crypto.randomUUID(),
    shotId,
    storyboardId: storyboard.id,
    backend: "runpod",
    status: "completed",
    submittedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    providerJobId: submitted.prompt_id,
    outputIds: [result.id],
  };

  const nextState = replaceStoryboardShot(state, shotId, (existingShot) => ({
    ...existingShot,
    status: "completed",
    lastRunAt: new Date().toISOString(),
    results: [result, ...existingShot.results],
  }));

  return {
    ...nextState,
    jobs: [job, ...nextState.jobs],
  };
}

export async function runShotGeneration(state: AppState, shotId: string) {
  const project = activeProject(state);
  const shots = project.storyboard.shots;
  const shot = shots.find((item) => item.id === shotId);

  if (!shot) {
    throw new Error("Shot not found");
  }

  const previousShot = shots
    .filter((item) => item.order < shot.order)
    .sort((left, right) => right.order - left.order)[0];

  if (previousShot && !previousShot.selectedResultId) {
    throw new Error("Select a winner on the previous shot before advancing.");
  }

  const primedState = replaceStoryboardShot(state, shotId, (existingShot) => ({
    ...existingShot,
    status: "running",
  }));

  if (state.settings.backendMode === "runpod" && state.settings.runpodBaseUrl.trim()) {
    try {
      return await tryRunpodGeneration(primedState, shotId);
    } catch (error) {
      return replaceStoryboardShot(
        {
          ...primedState,
          jobs: [
            {
              id: crypto.randomUUID(),
              shotId,
              storyboardId: project.storyboard.id,
              backend: "runpod",
              status: "failed",
              submittedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
              outputIds: [],
              error: error instanceof Error ? error.message : "RunPod request failed",
            },
            ...primedState.jobs,
          ],
        },
        shotId,
        (existingShot) => ({
          ...existingShot,
          status: "failed",
        }),
      );
    }
  }

  return runMockGeneration(primedState, shotId);
}

export async function runShotVideoGeneration(state: AppState, shotId: string) {
  const storyboard = activeStoryboard(state);
  const shot = storyboard.shots.find((item) => item.id === shotId);

  if (!shot) {
    throw new Error("Shot not found");
  }

  if (state.settings.backendMode !== "runpod" || !state.settings.runpodBaseUrl.trim()) {
    throw new Error("Switch the backend to RunPod before running LTX video.");
  }

  const submittedAt = new Date().toISOString();
  const primedState = replaceStoryboardShot(state, shotId, (existingShot) => ({
    ...existingShot,
    status: "running",
  }));

  try {
    const { promptPayload, events, extraPnginfoWorkflow } = await createLtxInstalledTemplatePrompt(state, shot);
    const promptResponse = await fetch(new URL(state.settings.promptApiPath, state.settings.runpodBaseUrl).toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(state.settings.runpodApiToken ? { Authorization: `Bearer ${state.settings.runpodApiToken}` } : {}),
      },
      body: JSON.stringify({
        prompt: promptPayload,
        client_id: "comfy-creator-ltx-template-console",
        extra_data: {
          shotPrompt: shot.prompt,
          shotVideoPrompt: shot.videoPrompt,
          sourceTemplate: "LTX-2.3: Image to Video",
          extra_pnginfo: {
            workflow: extraPnginfoWorkflow,
          },
        },
      }),
    });

    if (!promptResponse.ok) {
      const message = await promptResponse.text();
      throw new Error(`LTX template prompt request failed: ${message}`);
    }

    const submitted = (await promptResponse.json()) as RunpodPromptResponse;
    if (!submitted.prompt_id) {
      throw new Error("LTX template prompt request did not return a prompt_id");
    }

    const historyRecord = await waitForRunpodHistory(
      state.settings.runpodBaseUrl,
      state.settings.historyApiPath,
      submitted.prompt_id,
      state.settings.runpodApiToken,
      600,
    );
    const videoOutput = extractRunpodVideo(historyRecord);
    const videoUrl = buildRunpodMediaUrl(state.settings.runpodBaseUrl, state.settings.mediaApiPath, videoOutput);
    const result = createGeneratedResult(
      videoUrl,
      `${shot.videoPrompt ?? shot.prompt} | ${clampVideoDuration(shot.durationSeconds ?? "12")}s | ${resolveVideoFps(shot)}fps`,
      "ltx",
      "video",
      videoUrl,
    );
    const job: GenerationJob = {
      id: crypto.randomUUID(),
      shotId,
      storyboardId: storyboard.id,
      backend: "runpod",
      status: "completed",
      submittedAt,
      completedAt: new Date().toISOString(),
      providerJobId: submitted.prompt_id,
      outputIds: [result.id],
      outputUrl: videoUrl,
      events: [
        ...events,
        `Prompt submitted: ${submitted.prompt_id}`,
        `Output video: ${videoUrl}`,
      ],
    };

    const nextState = replaceStoryboardShot(primedState, shotId, (existingShot) => ({
      ...existingShot,
      status: "completed",
      lastRunAt: new Date().toISOString(),
      results: [result, ...existingShot.results],
    }));

    return {
      ...nextState,
      jobs: [job, ...nextState.jobs],
    };
  } catch (error) {
    const failedJob: GenerationJob = {
      id: crypto.randomUUID(),
      shotId,
      storyboardId: storyboard.id,
      backend: "runpod",
      status: "failed",
      submittedAt,
      completedAt: new Date().toISOString(),
      outputIds: [],
      error: error instanceof Error ? error.message : "LTX template generation failed",
      events: [
        "Installed template run failed before a retrievable video was produced.",
      ],
    };

    return replaceStoryboardShot(
      {
        ...primedState,
        jobs: [failedJob, ...primedState.jobs],
      },
      shotId,
      (existingShot) => ({
        ...existingShot,
        status: "failed",
      }),
    );
  }
}

export function workflowFromImport(name: string, rawJson: string): WorkflowPreset {
  return normalizeWorkflow(name, rawJson);
}

export function applyAnalysisToShot(promptPack: PromptPack, shot: StoryboardShot): StoryboardShot {
  return {
    ...shot,
    prompt: promptPack.positivePrompt,
    negativePrompt: promptPack.negativePrompt,
    moodKeywords: promptPack.moodStyle,
    environment: promptPack.environment,
    composition: promptPack.composition,
    camera: promptPack.camera,
    lighting: promptPack.lighting,
    videoPrompt: `${promptPack.environment} ${promptPack.composition} ${promptPack.camera} ${promptPack.lighting} Slow controlled motion, vertical 9:16.`,
    durationSeconds: shot.durationSeconds || "8",
    fps: shot.fps || "24",
    motionLevel: shot.motionLevel || "low",
    productionMode: shot.productionMode || "quality",
    keyframeRole: shot.keyframeRole || "opening",
    audioEnabled: shot.audioEnabled ?? true,
    shotNotes: `${promptPack.subject}\n\n${promptPack.wardrobeProps}`,
    denoise: shot.denoise || "0.4",
    cfg: shot.cfg || "6.8",
    steps: shot.steps || "30",
    status: "ready",
  };
}

export function markWinner(results: GeneratedResult[], resultId: string) {
  return results.map((result) => ({
    ...result,
    isWinner: result.id === resultId,
  }));
}

async function buildRunpodPromptPayload(
  runpodBaseUrl: string,
  preset: WorkflowPreset,
  shot: StoryboardShot,
) {
  const parsed = JSON.parse(preset.rawJson) as Record<string, unknown>;
  if (typeof parsed.prompt === "object" && parsed.prompt) {
    return parsed.prompt as Record<string, unknown>;
  }

  const checkpointName = await resolveRunpodCheckpoint(runpodBaseUrl);
  return createFallbackTxt2ImgPrompt(shot, checkpointName);
}

async function resolveRunpodCheckpoint(runpodBaseUrl: string) {
  const response = await fetch(new URL("/object_info", runpodBaseUrl).toString(), {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Unable to inspect available checkpoints from RunPod");
  }

  const objectInfo = (await response.json()) as Record<string, unknown>;
  const checkpointOptions =
    ((((objectInfo.CheckpointLoaderSimple as { input?: { required?: { ckpt_name?: unknown[] } } } | undefined)
      ?.input?.required?.ckpt_name?.[0] as string[] | undefined) ?? []) as string[])
      .filter((entry) => entry !== "__folder__path__checkpoints");

  if (checkpointOptions.length === 0) {
    throw new Error("No checkpoints available on the RunPod ComfyUI instance");
  }

  const preferences = [
    "dreamshaper_v8.safetensors",
    "juggernautXL_version2.safetensors",
    "RealVisXL_V4.0.safetensors",
    "RealVisXL_V3.0.safetensors",
    "v1-5-pruned-emaonly.safetensors",
    "model.safetensors",
    "flux1-dev.safetensors",
  ];

  return preferences.find((option) => checkpointOptions.includes(option)) ?? checkpointOptions[0];
}

function createFallbackTxt2ImgPrompt(shot: StoryboardShot, checkpointName: string) {
  return {
    "3": {
      class_type: "CheckpointLoaderSimple",
      inputs: {
        ckpt_name: checkpointName,
      },
    },
    "4": {
      class_type: "CLIPTextEncode",
      inputs: {
        text: shot.prompt,
        clip: ["3", 1],
      },
    },
    "5": {
      class_type: "CLIPTextEncode",
      inputs: {
        text: shot.negativePrompt,
        clip: ["3", 1],
      },
    },
    "6": {
      class_type: "EmptyLatentImage",
      inputs: {
        width: 768,
        height: 1024,
        batch_size: 1,
      },
    },
    "7": {
      class_type: "KSampler",
      inputs: {
        model: ["3", 0],
        seed: Number.parseInt(shot.seed, 10) || Math.floor(Math.random() * 1000000000),
        steps: Number.parseInt(shot.steps, 10) || 24,
        cfg: Number.parseFloat(shot.cfg) || 7,
        sampler_name: "euler",
        scheduler: "normal",
        positive: ["4", 0],
        negative: ["5", 0],
        latent_image: ["6", 0],
        denoise: 1,
      },
    },
    "8": {
      class_type: "VAEDecode",
      inputs: {
        samples: ["7", 0],
        vae: ["3", 2],
      },
    },
    "9": {
      class_type: "SaveImage",
      inputs: {
        images: ["8", 0],
        filename_prefix: `creator_app_${slugify(shot.title)}`,
      },
    },
  };
}

async function waitForRunpodHistory(
  runpodBaseUrl: string,
  historyApiPath: string,
  promptId: string,
  runpodApiToken: string,
  maxAttempts = 60,
) {
  const headers = runpodApiToken ? { Authorization: `Bearer ${runpodApiToken}` } : undefined;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const response = await fetch(
      new URL(`${historyApiPath.replace(/\/$/, "")}/${promptId}`, runpodBaseUrl).toString(),
      {
        headers,
        cache: "no-store",
      },
    );

    if (!response.ok) {
      throw new Error("RunPod history lookup failed");
    }

    const history = (await response.json()) as Record<string, RunpodHistoryRecord>;
    const record = history[promptId];
    if (record?.status?.completed && record.status.status_str === "success") {
      return record;
    }

    // Only fail once ComfyUI marks the job completed; some builds may expose a non-success
    // status string while still running.
    if (record?.status?.completed && record.status.status_str && record.status.status_str !== "success") {
      throw new Error(historyErrorMessage(record));
    }

    await wait(2000);
  }

  throw new Error("Timed out waiting for RunPod generation to finish");
}

function buildExtraPnginfoWorkflow(rawJson: string) {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.nodes)) {
        // ComfyUI exports store the canvas workflow at the root (nodes/links/...)
        return parsed;
      }
      const workflow = parsed.workflow;
      if (workflow && typeof workflow === "object") {
        return workflow as Record<string, unknown>;
      }
    }
  } catch {
    // Fall through to minimal payload.
  }

  return {
    nodes: [],
    links: [],
  };
}

function historyErrorMessage(record: RunpodHistoryRecord) {
  const status = record.status?.status_str ?? "unknown";
  const messages = (record.status as { messages?: unknown[] } | undefined)?.messages ?? [];
  const executionError = messages.find((message) =>
    Array.isArray(message) && message[0] === "execution_error",
  );

  if (Array.isArray(executionError) && executionError[1] && typeof executionError[1] === "object") {
    const payload = executionError[1] as { node_type?: string; exception_message?: string };
    return `RunPod generation failed at ${payload.node_type ?? "ComfyUI"}: ${payload.exception_message ?? status}`;
  }

  return `RunPod generation ended with status ${status}`;
}

function extractRunpodImage(record: RunpodHistoryRecord) {
  const outputs = Object.values(record.outputs ?? {});
  for (const output of outputs) {
    const image = output.images?.[0];
    if (image) {
      return image;
    }
  }

  throw new Error("RunPod generation completed without a retrievable image output");
}

function extractRunpodVideo(record: RunpodHistoryRecord) {
  const outputs = Object.values(record.outputs ?? {});
  for (const output of outputs) {
    const video = output.videos?.[0] ?? output.gifs?.[0];
    if (video) {
      return video;
    }
  }

  throw new Error("LTX generation completed without a retrievable video output");
}

async function createLtxInstalledTemplatePrompt(state: AppState, shot: StoryboardShot) {
  const templateRawJson = await resolveInstalledTemplateRawJson(state);
  const extraPnginfoWorkflow = buildExtraPnginfoWorkflow(templateRawJson);
  const template = JSON.parse(templateRawJson) as TemplateWorkflowJson;
  const subgraph = findLtxTemplateSubgraph(template);
  const objectInfo = await fetchRunpodObjectInfo(state.settings.runpodBaseUrl, state.settings.runpodApiToken);
  const winner = selectedWinnerResult(shot);
  const firstFrame = extractRunpodImageReference(winner);
  const fps = resolveVideoFps(shot);
  const duration = clampVideoDuration(shot.durationSeconds ?? state.settings.defaultVideoDuration ?? "12");
  const frameLength = durationToLtxFrameLength(duration, fps);
  const promptPayload = expandInstalledTemplateSubgraph({
    subgraph,
    objectInfo,
    firstFrame,
    shot,
    fps,
    frameLength,
  });

  assertNoProviderApiNodes(promptPayload);
  assertSupportedRunpodNodes(promptPayload, objectInfo);

  return {
    promptPayload,
    extraPnginfoWorkflow,
    events: [
      `Installed template expanded: ${subgraph.name ?? "Video Generation (LTX-2.3)"}`,
      `First frame: ${firstFrame}`,
      `Duration mapped: ${duration}s -> ${frameLength} LTX frames at ${fps}fps`,
      "Provider API node guard passed.",
    ],
  };
}

async function resolveInstalledTemplateRawJson(state: AppState) {
  const project = activeProject(state);
  const preset = state.workflowPresets.find((item) => item.id === project.storyboard.workflowPresetId);

  if (preset && hasInstalledTemplateSubgraph(preset.rawJson)) {
    return preset.rawJson;
  }

  throw new Error("Select or import the LTX-2.3 Image to Video installed-template JSON before running a clip.");
}

function hasInstalledTemplateSubgraph(rawJson: string) {
  try {
    const parsed = JSON.parse(rawJson) as TemplateWorkflowJson;
    return Boolean(parsed.definitions?.subgraphs?.length);
  } catch {
    return false;
  }
}

function findLtxTemplateSubgraph(template: TemplateWorkflowJson) {
  const subgraphs = template.definitions?.subgraphs ?? [];
  const ltxSubgraph =
    subgraphs.find((item) => /ltx|video generation/i.test(`${item.name ?? ""} ${item.id}`)) ??
    subgraphs[0];

  if (!ltxSubgraph?.nodes?.length || !ltxSubgraph.links?.length) {
    throw new Error("The selected template JSON does not contain a runnable LTX subgraph.");
  }

  return ltxSubgraph;
}

async function fetchRunpodObjectInfo(runpodBaseUrl: string, runpodApiToken: string) {
  const response = await fetch(new URL("/object_info", runpodBaseUrl).toString(), {
    headers: runpodApiToken ? { Authorization: `Bearer ${runpodApiToken}` } : undefined,
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Unable to inspect installed ComfyUI nodes from RunPod.");
  }

  return (await response.json()) as RunpodObjectInfo;
}

function selectedWinnerResult(shot: StoryboardShot) {
  const winner = shot.results.find((result) => result.id === shot.selectedResultId);
  if (!winner) {
    throw new Error("Select a winning start image before running the LTX image-to-video template.");
  }

  if (winner.mediaType === "video") {
    throw new Error("The LTX image-to-video template needs an image winner, not a video result.");
  }

  return winner;
}

function extractRunpodImageReference(result: GeneratedResult) {
  try {
    const url = new URL(result.imagePath);
    const filename = url.searchParams.get("filename");
    const subfolder = url.searchParams.get("subfolder");
    if (filename) {
      return subfolder ? `${subfolder}/${filename}` : filename;
    }
  } catch {
    // Fall through to the clearer error below.
  }

  throw new Error("The selected start image must be a RunPod/ComfyUI output URL so the template can load it.");
}

function expandInstalledTemplateSubgraph({
  subgraph,
  objectInfo,
  firstFrame,
  shot,
  fps,
  frameLength,
}: {
  subgraph: TemplateSubgraph;
  objectInfo: RunpodObjectInfo;
  firstFrame: string;
  shot: StoryboardShot;
  fps: number;
  frameLength: number;
}) {
  const nodes = subgraph.nodes ?? [];
  const links = subgraph.links ?? [];
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const linkById = new Map(links.map((link) => [link.id, link]));
  const maxNodeId = Math.max(0, ...nodes.map((node) => node.id));
  const loadImageNodeId = String(maxNodeId + 1);
  const saveVideoNodeId = String(maxNodeId + 2);
  const prompt = buildVideoTemplatePrompt(shot);
  const width = 768;
  const height = 1280;
  const externalValues = buildExternalTemplateValues(subgraph, {
    loadImageNodeId,
    prompt,
    width,
    height,
    fps,
    frameLength,
  });
  const promptNodes: ComfyPrompt = {
    [loadImageNodeId]: {
      class_type: "LoadImage",
      inputs: {
        image: firstFrame,
      },
      _meta: {
        title: "Creator selected first frame",
      },
    },
  };

  function resolveInputLink(linkId: number): unknown {
    const link = linkById.get(linkId);
    if (!link) {
      return externalValues.get(linkId);
    }

    if (link.origin_id < 0) {
      return externalValues.get(link.id);
    }

    const originNode = nodeById.get(link.origin_id);
    if (originNode?.type === "Reroute") {
      const rerouteInputLink = originNode.inputs?.find((input) => typeof input.link === "number")?.link;
      if (typeof rerouteInputLink === "number") {
        return resolveInputLink(rerouteInputLink);
      }
    }

    return [String(link.origin_id), link.origin_slot];
  }

  for (const node of nodes) {
    if (node.type === "Reroute") {
      continue;
    }

    const nodeInfo = objectInfo[node.type];
    const classType = node.type;
    const inputs = buildTemplateNodeInputs(node, nodeInfo, resolveInputLink);

    promptNodes[String(node.id)] = {
      class_type: classType,
      inputs,
      _meta: {
        title: node.title ?? classType,
      },
    };
  }

  applyShotTemplateOverrides(promptNodes, shot, {
    fps,
    frameLength,
    width,
    height,
  });

  const createVideoNode = findTemplateCreateVideoNode(subgraph);
  if (shot.audioEnabled === false) {
    delete promptNodes[String(createVideoNode.id)]?.inputs.audio;
  }

  promptNodes[saveVideoNodeId] = {
    class_type: "SaveVideo",
    inputs: {
      video: [String(createVideoNode.id), 0],
      filename_prefix: `creator_ltx_${slugify(shot.title)}`,
      format: "mp4",
      codec: "h264",
    },
    _meta: {
      title: "Save LTX template video",
    },
  };

  return prunePromptToOutput(promptNodes, saveVideoNodeId);
}

function buildExternalTemplateValues(
  subgraph: TemplateSubgraph,
  values: {
    loadImageNodeId: string;
    prompt: string;
    width: number;
    height: number;
    fps: number;
    frameLength: number;
  },
) {
  const externalValues = new Map<number, unknown>();

  for (const input of subgraph.inputs ?? []) {
    const key = `${input.name} ${input.label ?? ""}`.toLowerCase();
    let value: unknown;

    if (input.type?.includes("IMAGE") || /first_frame|input/.test(key)) {
      value = [values.loadImageNodeId, 0];
    } else if (input.name === "value") {
      value = values.prompt;
    } else if (/disable_i2v|value_1/.test(key)) {
      value = false;
    } else if (/width|value_2/.test(key)) {
      value = values.width;
    } else if (/height|value_3/.test(key)) {
      value = values.height;
    } else if (/length|value_4/.test(key)) {
      value = values.frameLength;
    } else if (/fps|value_5/.test(key)) {
      value = values.fps;
    }

    if (value !== undefined) {
      for (const linkId of input.linkIds ?? []) {
        externalValues.set(linkId, value);
      }
    }
  }

  return externalValues;
}

function buildTemplateNodeInputs(
  node: TemplateNode,
  nodeInfo: RunpodObjectInfo[string] | undefined,
  resolveInputLink: (linkId: number) => unknown,
) {
  const inputs: Record<string, unknown> = {};
  const inputByName = new Map((node.inputs ?? []).map((input) => [input.name, input]));
  const widgetValues = [...(node.widgets_values ?? [])];
  let widgetIndex = 0;
  const consumedInputs = new Set<string>();
  const inputOrder = [
    ...(nodeInfo?.input_order?.required ?? Object.keys(nodeInfo?.input?.required ?? {})),
    ...(nodeInfo?.input_order?.optional ?? Object.keys(nodeInfo?.input?.optional ?? {})),
  ];

  function consumeWidget() {
    if (widgetIndex >= widgetValues.length) {
      return undefined;
    }

    const value = widgetValues[widgetIndex];
    widgetIndex += 1;
    return value;
  }

  function setLinkedInput(input: TemplateNodeInput) {
    if (typeof input.link !== "number") {
      return false;
    }

    const resolved = resolveInputLink(input.link);
    if (resolved === undefined) {
      return false;
    }

    inputs[input.name] = resolved;
    consumedInputs.add(input.name);
    if (input.widget) {
      consumeWidget();
    }
    return true;
  }

  for (const fieldName of inputOrder) {
    const linkedInput = inputByName.get(fieldName);
    if (linkedInput && setLinkedInput(linkedInput)) {
      addDynamicComboInputs(fieldName, inputs[fieldName], nodeInfo, consumeWidget, inputs);
      continue;
    }

    const value = consumeWidget() ?? defaultInputValue(nodeInfo, fieldName);
    if (value !== undefined) {
      inputs[fieldName] = value;
      addDynamicComboInputs(fieldName, value, nodeInfo, consumeWidget, inputs);
    }
  }

  for (const input of node.inputs ?? []) {
    if (consumedInputs.has(input.name)) {
      continue;
    }

    setLinkedInput(input);
  }

  return inputs;
}

function addDynamicComboInputs(
  fieldName: string,
  value: unknown,
  nodeInfo: RunpodObjectInfo[string] | undefined,
  consumeWidget: () => unknown,
  inputs: Record<string, unknown>,
) {
  const fieldDefinition =
    nodeInfo?.input?.required?.[fieldName] ?? nodeInfo?.input?.optional?.[fieldName];
  if (!Array.isArray(fieldDefinition)) {
    return;
  }

  const fieldConfig = fieldDefinition[1];
  if (!fieldConfig || typeof fieldConfig !== "object") {
    return;
  }

  const options = (fieldConfig as { options?: Array<{ key?: string; inputs?: { required?: Record<string, unknown> } }> }).options;
  const selectedOption = options?.find((option) => option.key === value);
  const dynamicInputs = Object.keys(selectedOption?.inputs?.required ?? {});

  for (const dynamicInput of dynamicInputs) {
    const dynamicValue = consumeWidget();
    if (dynamicValue !== undefined) {
      inputs[`${fieldName}.${dynamicInput}`] = dynamicValue;
    }
  }
}

function defaultInputValue(nodeInfo: RunpodObjectInfo[string] | undefined, fieldName: string) {
  const fieldDefinition =
    nodeInfo?.input?.required?.[fieldName] ?? nodeInfo?.input?.optional?.[fieldName];
  if (!Array.isArray(fieldDefinition)) {
    return undefined;
  }

  const fieldConfig = fieldDefinition[1];
  if (!fieldConfig || typeof fieldConfig !== "object") {
    return undefined;
  }

  return (fieldConfig as { default?: unknown }).default;
}

function applyShotTemplateOverrides(
  prompt: ComfyPrompt,
  shot: StoryboardShot,
  values: {
    fps: number;
    frameLength: number;
    width: number;
    height: number;
  },
) {
  const seed = Number.parseInt(shot.seed, 10);

  for (const node of Object.values(prompt)) {
    if (node.class_type === "PrimitiveStringMultiline" && /prompt/i.test(node._meta?.title ?? "")) {
      node.inputs.value = buildVideoTemplatePrompt(shot);
    }

    if (node.class_type === "PrimitiveInt") {
      const title = node._meta?.title?.toLowerCase() ?? "";
      if (title.includes("width")) {
        node.inputs.value = values.width;
      }
      if (title.includes("height")) {
        node.inputs.value = values.height;
      }
      if (title.includes("length")) {
        node.inputs.value = values.frameLength;
      }
      if (title.includes("frame rate")) {
        node.inputs.value = values.fps;
      }
    }

    if (node.class_type === "FloatConstant" && /frame/i.test(node._meta?.title ?? "")) {
      node.inputs.value = values.fps;
    }

    if (node.class_type === "RandomNoise" && Number.isFinite(seed)) {
      node.inputs.noise_seed = seed;
    }

    if (node.class_type === "CLIPTextEncode" && typeof node.inputs.text === "string") {
      const text = node.inputs.text.toLowerCase();
      if (shot.negativePrompt.trim() && /(blurry|cartoon|low quality|watermark|subtitles)/.test(text)) {
        node.inputs.text = shot.negativePrompt;
      }
    }
  }
}

function findTemplateCreateVideoNode(subgraph: TemplateSubgraph) {
  const createVideoNode = subgraph.nodes?.find((node) => node.type === "CreateVideo");
  if (!createVideoNode) {
    throw new Error("The LTX template does not expose a CreateVideo output node.");
  }

  return createVideoNode;
}

function prunePromptToOutput(prompt: ComfyPrompt, outputNodeId: string) {
  const used = new Set<string>();

  function visit(nodeId: string) {
    if (used.has(nodeId)) {
      return;
    }

    const node = prompt[nodeId];
    if (!node) {
      return;
    }

    used.add(nodeId);
    for (const value of Object.values(node.inputs)) {
      if (Array.isArray(value) && typeof value[0] === "string" && typeof value[1] === "number") {
        visit(value[0]);
      }
    }
  }

  visit(outputNodeId);

  return Object.fromEntries(
    Object.entries(prompt).filter(([nodeId]) => used.has(nodeId)),
  ) as ComfyPrompt;
}

function assertNoProviderApiNodes(prompt: ComfyPrompt) {
  const blockedNodes = Object.values(prompt)
    .map((node) => node.class_type)
    .filter((classType) => BLOCKED_PROVIDER_NODE_PATTERN.test(classType));

  if (blockedNodes.length > 0) {
    throw new Error(`Provider API nodes are not allowed in this LTX path: ${blockedNodes.join(", ")}`);
  }
}

function assertSupportedRunpodNodes(prompt: ComfyPrompt, objectInfo: RunpodObjectInfo) {
  const missingNodes = Array.from(new Set(
    Object.values(prompt)
      .map((node) => node.class_type)
      .filter((classType) => !objectInfo[classType]),
  ));

  if (missingNodes.length > 0) {
    throw new Error(`RunPod is missing required installed-template nodes: ${missingNodes.join(", ")}`);
  }
}

function buildVideoTemplatePrompt(shot: StoryboardShot) {
  return [
    shot.videoPrompt || shot.prompt,
    shot.camera,
    shot.lighting,
    `${shot.motionLevel ?? "low"} motion`,
    "vertical 9:16 horror short, realistic film tension",
  ]
    .filter(Boolean)
    .join(". ");
}

function resolveVideoFps(shot: StoryboardShot) {
  const parsed = Number.parseInt(shot.fps ?? "25", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 25;
}

function clampVideoDuration(value: string) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    return 12;
  }

  return Math.min(24, Math.max(12, parsed));
}

function durationToLtxFrameLength(durationSeconds: number, fps: number) {
  const targetFrames = durationSeconds * fps;
  const nearestMultiple = Math.max(1, Math.round((targetFrames - 1) / 8));
  return nearestMultiple * 8 + 1;
}

function buildRunpodMediaUrl(
  runpodBaseUrl: string,
  mediaApiPath: string,
  image: { filename: string; subfolder: string; type: string },
) {
  const url = new URL(mediaApiPath, runpodBaseUrl);
  url.searchParams.set("filename", image.filename);
  url.searchParams.set("subfolder", image.subfolder ?? "");
  url.searchParams.set("type", image.type);
  return url.toString();
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "shot";
}

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
