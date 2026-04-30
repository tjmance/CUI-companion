import {
  CreativeSectionId,
  UnmappedNode,
  WorkflowControl,
  WorkflowPreset,
  WorkflowSection,
} from "@/lib/studio-types";

type LooseNode = {
  id: string;
  type: string;
  title: string;
  fields: Record<string, unknown>;
};

const SECTION_META: Record<
  CreativeSectionId,
  Pick<WorkflowSection, "title" | "description">
> = {
  input: {
    title: "Input Media",
    description: "Reference images, masks, video frames, and input loaders.",
  },
  model: {
    title: "Model",
    description: "Checkpoint, LoRA, CLIP, and model loader controls.",
  },
  prompts: {
    title: "Prompts",
    description: "Positive and negative prompt nodes with style conditioning.",
  },
  resolution: {
    title: "Resolution",
    description: "Canvas size, latent dimensions, and sizing decisions.",
  },
  sampler: {
    title: "Sampler",
    description: "Steps, CFG, sampler name, scheduler, and seed behavior.",
  },
  denoise: {
    title: "Denoise",
    description: "Img2img strength, denoise, init image, and latent influence.",
  },
  output: {
    title: "Output",
    description: "Save image/video nodes, batches, names, and export settings.",
  },
};

function stringifyValue(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => stringifyValue(item)).join(", ");
  }

  if (value && typeof value === "object") {
    return JSON.stringify(value);
  }

  return "";
}

function nodeSection(type: string, title: string): CreativeSectionId | null {
  const target = `${type} ${title}`.toLowerCase();

  if (/(loadimage|image|video|mask|load video|reference)/.test(target)) {
    return "input";
  }

  if (/(checkpoint|lora|clip|model|vae)/.test(target)) {
    return "model";
  }

  if (/(prompt|text encode|conditioning)/.test(target)) {
    return "prompts";
  }

  if (/(latent|width|height|resolution|resize|scale)/.test(target)) {
    return "resolution";
  }

  if (/(ksampler|sampler|cfg|steps|scheduler|seed)/.test(target)) {
    return "sampler";
  }

  if (/(denoise|img2img|strength|noise)/.test(target)) {
    return "denoise";
  }

  if (/(save|export|output|preview)/.test(target)) {
    return "output";
  }

  return null;
}

function fieldsToControls(node: LooseNode): WorkflowControl[] {
  return Object.entries(node.fields)
    .filter(([, value]) => stringifyValue(value).trim().length > 0)
    .slice(0, 6)
    .map(([field, value]) => ({
      id: `${node.id}-${field}`,
      label: field,
      value: stringifyValue(value),
      nodeId: node.id,
      nodeType: node.type,
    }));
}

function extractGraphNodes(payload: unknown): LooseNode[] {
  if (!payload || typeof payload !== "object") {
    return [];
  }

  const graph = payload as Record<string, unknown>;
  const subgraphs = (graph.definitions as { subgraphs?: unknown[] } | undefined)?.subgraphs;

  if (Array.isArray(subgraphs) && subgraphs.length > 0) {
    return subgraphs.flatMap((subgraph) => {
      if (!subgraph || typeof subgraph !== "object") {
        return [];
      }

      const typedSubgraph = subgraph as { nodes?: unknown[]; name?: unknown; id?: unknown };
      return (typedSubgraph.nodes ?? [])
        .filter((node): node is Record<string, unknown> => Boolean(node && typeof node === "object"))
        .map((node) => ({
          id: String(node.id ?? crypto.randomUUID()),
          type: String(node.type ?? node.class_type ?? "Unknown"),
          title: String(node.title ?? node.type ?? typedSubgraph.name ?? node.class_type ?? "Unknown"),
          fields: {
            subgraph: String(typedSubgraph.name ?? typedSubgraph.id ?? "Installed template"),
            ...(typeof node.inputs === "object" && node.inputs ? (node.inputs as Record<string, unknown>) : {}),
            ...(Array.isArray(node.widgets_values)
              ? Object.fromEntries(
                  node.widgets_values.map((value, index) => [`widget_${index + 1}`, value]),
                )
              : {}),
            ...(typeof node.properties === "object" && node.properties
              ? (node.properties as Record<string, unknown>)
              : {}),
          },
        }));
    });
  }

  if (Array.isArray(graph.nodes)) {
    return graph.nodes
      .filter((node): node is Record<string, unknown> => Boolean(node && typeof node === "object"))
      .map((node) => ({
        id: String(node.id ?? crypto.randomUUID()),
        type: String(node.type ?? node.class_type ?? "Unknown"),
        title: String(node.title ?? node.type ?? node.class_type ?? "Unknown"),
        fields: {
          ...(typeof node.inputs === "object" && node.inputs ? (node.inputs as Record<string, unknown>) : {}),
          ...(Array.isArray(node.widgets_values)
            ? Object.fromEntries(
                node.widgets_values.map((value, index) => [`widget_${index + 1}`, value]),
              )
            : {}),
          ...(typeof node.properties === "object" && node.properties
            ? (node.properties as Record<string, unknown>)
            : {}),
        },
      }));
  }

  const maybePrompt =
    typeof graph.prompt === "object" && graph.prompt
      ? (graph.prompt as Record<string, unknown>)
      : graph;

  return Object.entries(maybePrompt)
    .filter(([, node]) => Boolean(node && typeof node === "object"))
    .map(([id, node]) => {
      const typedNode = node as Record<string, unknown>;
      return {
        id,
        type: String(typedNode.class_type ?? typedNode.type ?? "Unknown"),
        title: String(typedNode._meta && typeof typedNode._meta === "object"
          ? ((typedNode._meta as Record<string, unknown>).title ?? typedNode.class_type ?? "Unknown")
          : typedNode.class_type ?? "Unknown"),
        fields: {
          ...(typeof typedNode.inputs === "object" && typedNode.inputs
            ? (typedNode.inputs as Record<string, unknown>)
            : {}),
        },
      };
    });
}

export function normalizeWorkflow(name: string, rawJson: string): WorkflowPreset {
  const parsed = JSON.parse(rawJson) as unknown;
  const isTemplateWorkflow =
    Array.isArray((parsed as { definitions?: { subgraphs?: unknown[] } }).definitions?.subgraphs) &&
    Boolean((parsed as { definitions?: { subgraphs?: unknown[] } }).definitions?.subgraphs?.length);
  const nodes = extractGraphNodes(parsed);
  const grouped = new Map<CreativeSectionId, WorkflowControl[]>();
  const unmapped: UnmappedNode[] = [];

  nodes.forEach((node) => {
    const section = nodeSection(node.type, node.title);
    const controls = fieldsToControls(node);

    if (section) {
      const bucket = grouped.get(section) ?? [];
      bucket.push(...controls);
      grouped.set(section, bucket);
      return;
    }

    unmapped.push({
      nodeId: node.id,
      nodeType: node.type,
      title: node.title,
      summary: controls.slice(0, 2).map((control) => `${control.label}: ${control.value}`).join(" • ") || "No mapped controls",
      details: JSON.stringify(node.fields, null, 2),
    });
  });

  const sections = Object.entries(SECTION_META)
    .map(([id, meta]) => ({
      id: id as CreativeSectionId,
      title: meta.title,
      description: meta.description,
      controls: grouped.get(id as CreativeSectionId) ?? [],
    }))
    .filter((section) => section.controls.length > 0);

  return {
    id: crypto.randomUUID(),
    name,
    createdAt: new Date().toISOString(),
    sourceType: isTemplateWorkflow
      ? "comfy-template-json"
      : Array.isArray((parsed as { nodes?: unknown }).nodes)
        ? "comfy-workflow-json"
        : "comfy-api-json",
    executionMode: isTemplateWorkflow
      ? "installed-template"
      : Array.isArray((parsed as { nodes?: unknown }).nodes)
        ? "canvas-only"
        : "prompt-api",
    rawJson,
    sections,
    unmappedNodes: unmapped,
    supportedSections: sections.map((section) => section.id),
    notes: [
      "Friendly controls are derived from detected node types.",
      "Unmapped nodes remain available in advanced mode so imports never break.",
    ],
  };
}
