"use client";

import Image from "next/image";
import { startTransition, useMemo, useState } from "react";
import { AppState, ImagePromptAnalysis, StoryboardShot, StudioAction, StudioTab } from "@/lib/studio-types";

type StudioShellProps = {
  initialState: AppState;
};

const tabs: Array<{ id: StudioTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "workflow", label: "Workflow" },
  { id: "storyboard", label: "Storyboard" },
  { id: "generate", label: "Generate" },
  { id: "video", label: "Video" },
  { id: "prompting", label: "Image Prompting" },
  { id: "settings", label: "Settings" },
];

export function StudioShell({ initialState }: StudioShellProps) {
  const [state, setState] = useState(initialState);
  const [activeTab, setActiveTab] = useState<StudioTab>("video");
  const [selectedShotId, setSelectedShotId] = useState(
    initialState.projects[0]?.storyboard.shots[0]?.id ?? "",
  );
  const [workflowName, setWorkflowName] = useState("Imported Workflow");
  const [workflowJson, setWorkflowJson] = useState("");
  const [busyMessage, setBusyMessage] = useState("");
  const [error, setError] = useState("");

  const project = state.projects.find((item) => item.id === state.activeProjectId) ?? state.projects[0];
  const storyboard = project.storyboard;
  const selectedShot =
    storyboard.shots.find((shot) => shot.id === selectedShotId) ?? storyboard.shots[0];
  const selectedWorkflow = state.workflowPresets.find((preset) => preset.id === storyboard.workflowPresetId) ?? state.workflowPresets[0];
  const workflowKind = workflowExecutionLabel(selectedWorkflow);
  const videoTemplateReady = isInstalledTemplateWorkflow(selectedWorkflow);

  const completedShots = storyboard.shots.filter((shot) => shot.selectedResultId).length;
  const nextRunnableShotId = useMemo(() => {
    return [...storyboard.shots]
      .sort((left, right) => left.order - right.order)
      .find((shot, index, shots) => index === 0 || Boolean(shots[index - 1].selectedResultId))
      ?.id;
  }, [storyboard.shots]);

  function applyState(nextState: AppState) {
    setState(nextState);
    setError("");
    const activeShot = nextState.projects
      .find((item) => item.id === nextState.activeProjectId)
      ?.storyboard.shots.find((shot) => shot.id === selectedShotId);

    if (!activeShot) {
      setSelectedShotId(
        nextState.projects.find((item) => item.id === nextState.activeProjectId)?.storyboard.shots[0]?.id ?? "",
      );
    }
  }

  async function performAction(action: StudioAction, pendingLabel: string) {
    setBusyMessage(pendingLabel);
    setError("");

    startTransition(async () => {
      const response = await fetch("/api/studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });

      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        setError(body.error ?? "Action failed");
        setBusyMessage("");
        return;
      }

      applyState((await response.json()) as AppState);
      setBusyMessage("");
    });
  }

  async function uploadAnalyses(files: FileList | null) {
    if (!files || files.length === 0) {
      return;
    }

    setBusyMessage("Analyzing references...");
    setError("");
    const formData = new FormData();
    Array.from(files).forEach((file) => formData.append("images", file));

    const response = await fetch("/api/analyze", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setError(body.error ?? "Upload failed");
      setBusyMessage("");
      return;
    }

    applyState((await response.json()) as AppState);
    setBusyMessage("");
    setActiveTab("prompting");
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.reload();
  }

  function shotLockMessage(shot: StoryboardShot) {
    const previous = storyboard.shots
      .filter((item) => item.order < shot.order)
      .sort((left, right) => right.order - left.order)[0];

    if (!previous || previous.selectedResultId) {
      return null;
    }

    return `Select a winner for "${previous.title}" before advancing to this shot.`;
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(255,197,128,0.18),_transparent_28%),linear-gradient(180deg,_#f5efe4_0%,_#f1e7d8_42%,_#eee7df_100%)] text-slate-900">
      <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col px-4 py-4 sm:px-6 lg:px-8">
        <header className="rounded-[2rem] border border-white/60 bg-white/75 p-4 shadow-[0_18px_50px_rgba(28,20,11,0.08)] backdrop-blur">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.34em] text-amber-700">Private ComfyUI Creator App</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <h1 className="font-serif text-3xl text-slate-950 sm:text-4xl">{project.name}</h1>
                <span className="rounded-full bg-slate-950 px-3 py-1 text-xs font-medium text-white">
                  {state.settings.backendMode === "mock" ? "Mock mode live" : "RunPod ready"}
                </span>
              </div>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{project.tagline}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: "Workflow preset", value: selectedWorkflow?.name ?? "None loaded" },
                { label: "Approved shots", value: `${completedShots}/${storyboard.shots.length}` },
                { label: "Creator profile", value: state.settings.creatorName },
              ].map((card) => (
                <div key={card.label} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <p className="text-xs uppercase tracking-[0.24em] text-slate-500">{card.label}</p>
                  <p className="mt-2 text-sm font-medium text-slate-900">{card.value}</p>
                </div>
              ))}
            </div>
          </div>
        </header>

        <div className="mt-4 grid flex-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="rounded-[2rem] border border-white/60 bg-[#17131a] p-4 text-white shadow-[0_18px_50px_rgba(28,20,11,0.18)]">
            <nav className="space-y-2">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left text-sm transition ${
                    activeTab === tab.id
                      ? "bg-[#f2b878] text-slate-950"
                      : "bg-white/5 text-white/75 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="text-xs uppercase tracking-[0.2em]">{tab.id}</span>
                </button>
              ))}
            </nav>

            <div className="mt-6 rounded-3xl border border-white/10 bg-white/5 p-4">
              <p className="text-xs uppercase tracking-[0.28em] text-amber-200/80">Quick actions</p>
              <div className="mt-4 space-y-2">
                <button
                  onClick={() => performAction({ type: "create-shot" }, "Adding shot...")}
                  className="w-full rounded-2xl bg-white px-4 py-3 text-sm font-medium text-slate-950 transition hover:bg-amber-100"
                >
                  Add storyboard shot
                </button>
                <label className="block cursor-pointer rounded-2xl border border-dashed border-white/25 px-4 py-3 text-sm text-white/80 hover:border-white/40 hover:bg-white/5">
                  Upload reference images
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(event) => uploadAnalyses(event.target.files)}
                  />
                </label>
                <button
                  onClick={logout}
                  className="w-full rounded-2xl border border-white/15 px-4 py-3 text-sm text-white/75 transition hover:bg-white/5 hover:text-white"
                >
                  Log out
                </button>
              </div>
            </div>
          </aside>

          <main className="rounded-[2rem] border border-white/60 bg-white/75 p-4 shadow-[0_18px_50px_rgba(28,20,11,0.08)] backdrop-blur sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-3xl text-slate-950">
                  {tabs.find((tab) => tab.id === activeTab)?.label}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {activeTab === "overview" && "Track the current project, storyboard progress, and the next creative move."}
                  {activeTab === "workflow" && "Import workflow JSON and keep advanced node details one click away."}
                  {activeTab === "storyboard" && "Shape prompts, references, and shot-level creative decisions."}
                  {activeTab === "generate" && "Run each shot in order and approve a winner before continuing."}
                  {activeTab === "video" && "Prepare LTX 2.3 clips from approved frames and shot motion prompts."}
                  {activeTab === "prompting" && "Turn images into detailed editable prompt packs you can send to the storyboard."}
                  {activeTab === "settings" && "Keep private runtime settings and backend preferences in one place."}
                </p>
              </div>
              {busyMessage ? (
                <span className="rounded-full bg-amber-100 px-4 py-2 text-sm text-amber-900">{busyMessage}</span>
              ) : null}
            </div>

            {error ? (
              <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            ) : null}

            {activeTab === "overview" ? (
              <section className="space-y-4">
                <div className="grid gap-4 xl:grid-cols-[1.4fr_0.6fr]">
                  <div className="rounded-[2rem] bg-[linear-gradient(135deg,_#15131e_0%,_#26212f_48%,_#4d3522_100%)] p-6 text-white">
                    <p className="text-xs uppercase tracking-[0.32em] text-amber-200/80">Storyboard focus</p>
                    <h3 className="mt-4 font-serif text-4xl">{storyboard.title}</h3>
                    <p className="mt-4 max-w-3xl text-sm leading-7 text-white/75">{storyboard.concept}</p>
                    <div className="mt-6 grid gap-3 sm:grid-cols-3">
                      {[
                        { label: "Shots", value: storyboard.shots.length },
                        { label: "Analyses", value: state.analyses.length },
                        { label: "Generated outputs", value: storyboard.shots.reduce((total, shot) => total + shot.results.length, 0) },
                      ].map((card) => (
                        <div key={card.label} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                          <p className="text-xs uppercase tracking-[0.24em] text-white/55">{card.label}</p>
                          <p className="mt-2 text-2xl font-semibold">{card.value}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-[2rem] border border-slate-200 bg-[#f7f2ea] p-6">
                    <p className="text-xs uppercase tracking-[0.3em] text-amber-700">Next action</p>
                    <h3 className="mt-4 font-serif text-2xl text-slate-950">
                      {storyboard.shots.find((shot) => shot.id === nextRunnableShotId)?.title ?? "No shot queued"}
                    </h3>
                    <p className="mt-3 text-sm leading-6 text-slate-600">
                      Move one shot at a time, pick a winning result, then continue the story with confidence.
                    </p>
                    {nextRunnableShotId ? (
                      <button
                        onClick={() => performAction({ type: "run-shot", payload: { shotId: nextRunnableShotId } }, "Running shot...")}
                        className="mt-5 w-full rounded-2xl bg-slate-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800"
                      >
                        Run next approved slot
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                    <h3 className="font-serif text-2xl">Recent storyboard shots</h3>
                    <div className="mt-4 space-y-3">
                      {storyboard.shots.slice(0, 4).map((shot) => (
                        <button
                          key={shot.id}
                          onClick={() => {
                            setSelectedShotId(shot.id);
                            setActiveTab("storyboard");
                          }}
                          className="flex w-full items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 text-left transition hover:border-slate-300 hover:bg-slate-50"
                        >
                          <div>
                            <p className="font-medium text-slate-950">{shot.title}</p>
                            <p className="mt-1 line-clamp-2 text-sm text-slate-600">{shot.prompt}</p>
                          </div>
                          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs uppercase tracking-[0.2em] text-slate-600">
                            {shot.status}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                    <h3 className="font-serif text-2xl">Prompting pipeline</h3>
                    <div className="mt-4 space-y-3">
                      {state.analyses.slice(0, 3).map((analysis) => (
                        <div key={analysis.id} className="rounded-2xl border border-slate-200 p-4">
                          <p className="text-sm font-medium text-slate-950">{analysis.imageName}</p>
                          <p className="mt-2 text-sm leading-6 text-slate-600">{analysis.promptPack.positivePrompt}</p>
                        </div>
                      ))}
                      {state.analyses.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-sm text-slate-500">
                          Upload a reference image to populate the new image prompting tab and spin it into storyboard shots.
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              </section>
            ) : null}

            {activeTab === "workflow" ? (
              <section className="space-y-4">
                <div className="grid gap-4 xl:grid-cols-[0.95fr_1.05fr]">
                  <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                    <h3 className="font-serif text-2xl">Import ComfyUI JSON</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      Paste an exported workflow JSON or API-style prompt JSON. The app maps friendly controls while keeping unmapped nodes visible in advanced mode.
                    </p>
                    <label className="mt-5 block">
                      <span className="mb-2 block text-sm font-medium text-slate-700">Preset name</span>
                      <input
                        value={workflowName}
                        onChange={(event) => setWorkflowName(event.target.value)}
                        className="w-full rounded-2xl border border-slate-300 px-4 py-3 outline-none transition focus:border-amber-500"
                      />
                    </label>
                    <label className="mt-4 block">
                      <span className="mb-2 block text-sm font-medium text-slate-700">Workflow JSON</span>
                      <textarea
                        value={workflowJson}
                        onChange={(event) => setWorkflowJson(event.target.value)}
                        className="min-h-[280px] w-full rounded-2xl border border-slate-300 px-4 py-3 font-mono text-sm outline-none transition focus:border-amber-500"
                        placeholder="Paste ComfyUI workflow JSON here"
                      />
                    </label>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        onClick={() =>
                          performAction(
                            { type: "import-workflow", payload: { name: workflowName, rawJson: workflowJson } },
                            "Importing workflow...",
                          )
                        }
                        className="rounded-2xl bg-slate-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800"
                      >
                        Import workflow
                      </button>
                      <label className="cursor-pointer rounded-2xl border border-slate-300 px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50">
                        Load JSON file
                        <input
                          type="file"
                          accept=".json,application/json"
                          className="hidden"
                          onChange={async (event) => {
                            const file = event.target.files?.[0];
                            if (!file) return;
                            setWorkflowName(file.name.replace(/\.[^.]+$/, ""));
                            setWorkflowJson(await file.text());
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-serif text-2xl">{selectedWorkflow?.name ?? "No workflow yet"}</h3>
                        <p className="mt-2 text-sm text-slate-600">
                          Friendly sections stay front and center. Advanced nodes remain available below.
                        </p>
                      </div>
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs uppercase tracking-[0.2em] text-amber-900">
                        {workflowKind}
                      </span>
                    </div>

                    <div className="mt-5 space-y-3">
                      {selectedWorkflow?.sections.map((section) => (
                        <details key={section.id} open className="rounded-2xl border border-slate-200 p-4">
                          <summary className="cursor-pointer list-none">
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <p className="font-medium text-slate-950">{section.title}</p>
                                <p className="mt-1 text-sm text-slate-600">{section.description}</p>
                              </div>
                              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs uppercase tracking-[0.2em] text-slate-600">
                                {section.controls.length} controls
                              </span>
                            </div>
                          </summary>
                          <div className="mt-4 grid gap-3 sm:grid-cols-2">
                            {section.controls.map((control) => (
                              <div key={control.id} className="rounded-2xl bg-slate-50 p-3">
                                <p className="text-xs uppercase tracking-[0.18em] text-slate-500">{control.label}</p>
                                <p className="mt-2 text-sm text-slate-900">{control.value}</p>
                                <p className="mt-2 text-xs text-slate-500">
                                  Node {control.nodeId} • {control.nodeType}
                                </p>
                              </div>
                            ))}
                          </div>
                        </details>
                      ))}
                    </div>

                    <details className="mt-4 rounded-2xl border border-slate-200 p-4">
                      <summary className="cursor-pointer list-none font-medium text-slate-950">
                        Advanced unmapped nodes
                      </summary>
                      <div className="mt-4 space-y-3">
                        {selectedWorkflow?.unmappedNodes.length ? (
                          selectedWorkflow.unmappedNodes.map((node) => (
                            <div key={node.nodeId} className="rounded-2xl bg-slate-50 p-4">
                              <p className="font-medium text-slate-950">{node.title}</p>
                              <p className="mt-1 text-sm text-slate-600">{node.summary}</p>
                              <pre className="mt-3 overflow-x-auto rounded-2xl bg-slate-900 p-3 text-xs text-slate-100">
                                {node.details}
                              </pre>
                            </div>
                          ))
                        ) : (
                          <p className="text-sm text-slate-600">Everything in this preset mapped into a friendly section.</p>
                        )}
                      </div>
                    </details>
                  </div>
                </div>
              </section>
            ) : null}

            {activeTab === "storyboard" ? (
              <section className="grid gap-4 xl:grid-cols-[0.8fr_1.2fr]">
                <div className="space-y-3">
                  {storyboard.shots
                    .slice()
                    .sort((left, right) => left.order - right.order)
                    .map((shot) => (
                      <button
                        key={shot.id}
                        onClick={() => setSelectedShotId(shot.id)}
                        className={`w-full rounded-[1.6rem] border p-4 text-left transition ${
                          selectedShot?.id === shot.id
                            ? "border-slate-950 bg-slate-950 text-white"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs uppercase tracking-[0.24em] opacity-70">Shot {shot.order}</p>
                            <p className="mt-2 text-lg font-medium">{shot.title}</p>
                          </div>
                          <span className={`rounded-full px-3 py-1 text-xs uppercase tracking-[0.18em] ${
                            selectedShot?.id === shot.id ? "bg-white/10 text-white" : "bg-slate-100 text-slate-600"
                          }`}>
                            {shot.status}
                          </span>
                        </div>
                        <p className={`mt-3 line-clamp-2 text-sm leading-6 ${
                          selectedShot?.id === shot.id ? "text-white/75" : "text-slate-600"
                        }`}>
                          {shot.prompt}
                        </p>
                      </button>
                    ))}
                </div>

                {selectedShot ? (
                  <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.3em] text-amber-700">Shot editor</p>
                        <h3 className="mt-3 font-serif text-3xl text-slate-950">{selectedShot.title}</h3>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => performAction({ type: "move-shot", payload: { shotId: selectedShot.id, direction: "up" } }, "Moving shot...")}
                          className="rounded-2xl border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                        >
                          Move up
                        </button>
                        <button
                          onClick={() => performAction({ type: "move-shot", payload: { shotId: selectedShot.id, direction: "down" } }, "Moving shot...")}
                          className="rounded-2xl border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                        >
                          Move down
                        </button>
                        <button
                          onClick={() => performAction({ type: "duplicate-shot", payload: { shotId: selectedShot.id } }, "Duplicating shot...")}
                          className="rounded-2xl border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                        >
                          Duplicate
                        </button>
                        <button
                          onClick={() => performAction({ type: "delete-shot", payload: { shotId: selectedShot.id } }, "Deleting shot...")}
                          className="rounded-2xl border border-red-200 px-3 py-2 text-sm text-red-700 hover:bg-red-50"
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    <div className="mt-5 grid gap-4 lg:grid-cols-2">
                      <label className="block lg:col-span-2">
                        <span className="mb-2 block text-sm font-medium text-slate-700">Title</span>
                        <input
                          value={selectedShot.title}
                          onChange={(event) =>
                            performAction(
                              { type: "update-shot", payload: { shotId: selectedShot.id, patch: { title: event.target.value } } },
                              "Saving title...",
                            )
                          }
                          className="w-full rounded-2xl border border-slate-300 px-4 py-3 outline-none transition focus:border-amber-500"
                        />
                      </label>

                      <label className="block lg:col-span-2">
                        <span className="mb-2 block text-sm font-medium text-slate-700">Prompt</span>
                        <textarea
                          value={selectedShot.prompt}
                          onChange={(event) =>
                            performAction(
                              { type: "update-shot", payload: { shotId: selectedShot.id, patch: { prompt: event.target.value } } },
                              "Saving prompt...",
                            )
                          }
                          className="min-h-[120px] w-full rounded-2xl border border-slate-300 px-4 py-3 outline-none transition focus:border-amber-500"
                        />
                      </label>

                      <label className="block lg:col-span-2">
                        <span className="mb-2 block text-sm font-medium text-slate-700">Negative prompt</span>
                        <textarea
                          value={selectedShot.negativePrompt}
                          onChange={(event) =>
                            performAction(
                              { type: "update-shot", payload: { shotId: selectedShot.id, patch: { negativePrompt: event.target.value } } },
                              "Saving negative prompt...",
                            )
                          }
                          className="min-h-[100px] w-full rounded-2xl border border-slate-300 px-4 py-3 outline-none transition focus:border-amber-500"
                        />
                      </label>

                      <label className="block lg:col-span-2">
                        <span className="mb-2 block text-sm font-medium text-slate-700">LTX image-to-video prompt</span>
                        <textarea
                          value={selectedShot.videoPrompt ?? ""}
                          onChange={(event) =>
                            performAction(
                              { type: "update-shot", payload: { shotId: selectedShot.id, patch: { videoPrompt: event.target.value } } },
                              "Saving video prompt...",
                            )
                          }
                          className="min-h-[120px] w-full rounded-2xl border border-slate-300 px-4 py-3 outline-none transition focus:border-amber-500"
                        />
                      </label>

                      {[
                        ["Environment", "environment"],
                        ["Composition", "composition"],
                        ["Lighting", "lighting"],
                        ["Camera", "camera"],
                        ["Mood keywords", "moodKeywords"],
                        ["Model", "model"],
                        ["Video model", "productionMode"],
                        ["Duration seconds", "durationSeconds"],
                        ["FPS", "fps"],
                        ["Motion level", "motionLevel"],
                        ["Keyframe role", "keyframeRole"],
                        ["Denoise", "denoise"],
                        ["CFG", "cfg"],
                        ["Steps", "steps"],
                        ["Seed", "seed"],
                      ].map(([label, key]) => (
                        <label key={key} className="block">
                          <span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>
                          <input
                            value={String(selectedShot[key as keyof StoryboardShot] ?? "")}
                            onChange={(event) =>
                              performAction(
                                {
                                  type: "update-shot",
                                  payload: { shotId: selectedShot.id, patch: { [key]: event.target.value } as Partial<StoryboardShot> },
                                },
                                `Saving ${label.toLowerCase()}...`,
                              )
                            }
                            className="w-full rounded-2xl border border-slate-300 px-4 py-3 outline-none transition focus:border-amber-500"
                          />
                        </label>
                      ))}

                      <label className="block lg:col-span-2">
                        <span className="mb-2 block text-sm font-medium text-slate-700">Shot notes</span>
                        <textarea
                          value={selectedShot.shotNotes}
                          onChange={(event) =>
                            performAction(
                              { type: "update-shot", payload: { shotId: selectedShot.id, patch: { shotNotes: event.target.value } } },
                              "Saving notes...",
                            )
                          }
                          className="min-h-[120px] w-full rounded-2xl border border-slate-300 px-4 py-3 outline-none transition focus:border-amber-500"
                        />
                      </label>
                    </div>

                    {selectedShot.referenceImagePaths.length ? (
                      <div className="mt-5">
                        <p className="text-sm font-medium text-slate-700">Reference images</p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-3">
                          {selectedShot.referenceImagePaths.map((imagePath) => (
                            <div key={imagePath} className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                              <Image src={imagePath} alt="Reference" width={320} height={200} className="h-40 w-full object-cover" unoptimized />
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </section>
            ) : null}

            {activeTab === "generate" ? (
              <section className="space-y-4">
                {storyboard.shots
                  .slice()
                  .sort((left, right) => left.order - right.order)
                  .map((shot) => {
                    const lockMessage = shotLockMessage(shot);
                    return (
                      <div key={shot.id} className="rounded-[2rem] border border-slate-200 bg-white p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-xs uppercase tracking-[0.24em] text-amber-700">Shot {shot.order}</p>
                            <h3 className="mt-2 font-serif text-2xl text-slate-950">{shot.title}</h3>
                            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{shot.prompt}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <span className="rounded-full bg-slate-100 px-3 py-2 text-xs uppercase tracking-[0.18em] text-slate-600">
                              {shot.status}
                            </span>
                            <button
                              disabled={Boolean(lockMessage)}
                              onClick={() => performAction({ type: "run-shot", payload: { shotId: shot.id } }, "Running shot...")}
                              className="rounded-2xl bg-slate-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                            >
                              Run shot
                            </button>
                          </div>
                        </div>
                        {lockMessage ? (
                          <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                            {lockMessage}
                          </p>
                        ) : null}
                        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                          {shot.results.map((result) => (
                            <article
                              key={result.id}
                              data-testid={`result-card-${shot.id}-${result.id}`}
                              className={`overflow-hidden rounded-[1.5rem] border text-left transition ${
                                result.isWinner
                                  ? "border-amber-500 bg-amber-50 shadow-[0_20px_50px_rgba(233,154,64,0.14)]"
                                  : "border-slate-200 bg-slate-50 hover:border-slate-300"
                              }`}
                            >
                              {result.mediaType === "video" && result.videoPath ? (
                                <video src={result.videoPath} controls className="h-72 w-full bg-black object-cover" />
                              ) : (
                                <Image src={result.imagePath} alt={result.promptSummary} width={500} height={660} className="h-72 w-full object-cover" unoptimized />
                              )}
                              <div className="p-4">
                                <div className="flex items-center justify-between gap-3">
                                  <p className="text-xs uppercase tracking-[0.24em] text-slate-500">
                                    {result.isWinner ? "Winner selected" : "Ready for approval"}
                                  </p>
                                  <button
                                    type="button"
                                    data-testid={`select-winner-${shot.id}-${result.id}`}
                                    onClick={() =>
                                      performAction(
                                        { type: "select-result", payload: { shotId: shot.id, resultId: result.id } },
                                        "Selecting winner...",
                                      )
                                    }
                                    className={`rounded-full px-4 py-2 text-xs font-medium uppercase tracking-[0.18em] transition ${
                                      result.isWinner
                                        ? "bg-emerald-600 text-white"
                                        : "bg-slate-950 text-white hover:bg-slate-800"
                                    }`}
                                  >
                                    {result.isWinner ? "Winner locked" : "Select winner"}
                                  </button>
                                </div>
                                <p className="mt-2 text-sm leading-6 text-slate-700">{result.promptSummary}</p>
                              </div>
                            </article>
                          ))}
                          {shot.results.length === 0 ? (
                            <div className="rounded-[1.5rem] border border-dashed border-slate-300 p-6 text-sm leading-6 text-slate-500">
                              Run this shot to create a preview output. In mock mode, the app generates a styled placeholder image so the full review flow works immediately.
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
              </section>
            ) : null}

            {activeTab === "video" ? (
              <section className="space-y-4">
                <div className="grid gap-4 lg:grid-cols-4">
                  {[
                    { label: "Pipeline", value: "Image to video" },
                    { label: "Template", value: videoTemplateReady ? "LTX-2.3: Image to Video" : "No template selected" },
                    { label: "Duration", value: `${state.settings.defaultVideoDuration ?? "12"}s default` },
                    { label: "Frame rate", value: `${state.settings.defaultFps ?? "25"} fps` },
                  ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <p className="text-xs uppercase tracking-[0.24em] text-slate-500">{item.label}</p>
                      <p className="mt-2 text-lg font-medium text-slate-950">{item.value}</p>
                    </div>
                  ))}
                </div>

                {!videoTemplateReady ? (
                  <div className="rounded-[2rem] border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-900">
                    <p className="font-medium">Your LTX installed-template workflow is not loaded yet.</p>
                    <p className="mt-2">
                      Go to the Workflow tab and use <span className="font-semibold">Load JSON file</span> to import your
                      ComfyUI template export (for example <span className="font-mono">video_ltx2_3_i2v.json</span>). Once
                      imported, this tab will run that template through ComfyUI&apos;s normal queue.
                    </p>
                    <button
                      onClick={() => setActiveTab("workflow")}
                      className="mt-3 rounded-2xl bg-amber-900 px-4 py-2 text-sm font-medium text-amber-50 transition hover:bg-amber-800"
                    >
                      Open Workflow tab
                    </button>
                  </div>
                ) : null}

                <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                  <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
                    <div>
                      <p className="text-xs uppercase tracking-[0.28em] text-amber-700">Current video concept</p>
                      <h3 className="mt-3 font-serif text-3xl text-slate-950">{storyboard.title}</h3>
                      <p className="mt-3 text-sm leading-6 text-slate-600">{storyboard.concept}</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {[
                        "Opening image",
                        "Reveal image",
                        "Final twist image",
                      ].map((label, index) => (
                        <div key={label} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                          <p className="text-xs uppercase tracking-[0.22em] text-slate-500">{label}</p>
                          <p className="mt-2 text-sm leading-6 text-slate-700">
                            {storyboard.shots[index]?.title ?? "Add shot"}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.28em] text-amber-700">Live test log</p>
                      <h3 className="mt-2 font-serif text-2xl text-slate-950">RunPod LTX status</h3>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-2 text-xs uppercase tracking-[0.18em] text-slate-600">
                      {state.jobs.length} events
                    </span>
                  </div>
                  <div className="mt-4 grid gap-3 lg:grid-cols-2">
                    {state.jobs.slice(0, 6).map((job) => (
                      <div key={job.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium text-slate-950">{job.backend.toUpperCase()} / {job.status}</p>
                          <p className="text-xs text-slate-500">{new Date(job.submittedAt).toLocaleTimeString()}</p>
                        </div>
                        {job.providerJobId ? (
                          <p className="mt-2 break-all text-xs text-slate-500">Prompt ID: {job.providerJobId}</p>
                        ) : null}
                        {job.error ? (
                          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm leading-6 text-red-700">
                            {job.error}
                          </p>
                        ) : (
                          <p className="mt-3 text-sm leading-6 text-slate-600">Completed without an app-visible error.</p>
                        )}
                        {job.events?.length ? (
                          <div className="mt-3 space-y-1 text-xs leading-5 text-slate-600">
                            {job.events.map((event) => (
                              <p key={event}>{event}</p>
                            ))}
                          </div>
                        ) : null}
                        {job.outputUrl ? (
                          <a
                            href={job.outputUrl}
                            target="_blank"
                            className="mt-3 block break-all text-xs font-medium text-emerald-700"
                          >
                            Open output video
                          </a>
                        ) : null}
                      </div>
                    ))}
                    {state.jobs.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 p-5 text-sm text-slate-500">
                        Test events will appear here as clips and keyframes run.
                      </div>
                    ) : null}
                  </div>
                </div>

                {storyboard.shots
                  .slice()
                  .sort((left, right) => left.order - right.order)
                  .map((shot) => {
                    const winner = shot.results.find((result) => result.id === shot.selectedResultId);
                    const videoResults = shot.results.filter((result) => result.mediaType === "video");
                    return (
                      <div key={shot.id} className="rounded-[2rem] border border-slate-200 bg-white p-5">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="max-w-3xl">
                            <p className="text-xs uppercase tracking-[0.24em] text-amber-700">
                              Shot {shot.order} / {shot.keyframeRole ?? "transition"}
                            </p>
                            <h3 className="mt-2 font-serif text-2xl text-slate-950">{shot.title}</h3>
                            <p className="mt-2 text-sm leading-6 text-slate-600">{shot.videoPrompt ?? shot.prompt}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => performAction({ type: "run-shot", payload: { shotId: shot.id } }, "Generating starting frame...")}
                              className="rounded-2xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                            >
                              Run start image
                            </button>
                            <button
                              disabled={!winner || !videoTemplateReady}
                              onClick={() => performAction({ type: "run-video", payload: { shotId: shot.id } }, "Submitting LTX video...")}
                              className="rounded-2xl bg-slate-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                            >
                              Run LTX clip
                            </button>
                          </div>
                        </div>

                        <div className="mt-4 grid gap-3 md:grid-cols-5">
                          {[
                            ["Duration", `${shot.durationSeconds ?? "12"}s`],
                            ["FPS", shot.fps ?? "25"],
                            ["Motion", shot.motionLevel ?? "low"],
                            ["Camera", shot.camera],
                            ["Source", winner ? "winner frame ready" : "needs winner frame"],
                          ].map(([label, value]) => (
                            <div key={label} className="rounded-2xl bg-slate-50 p-3">
                              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{label}</p>
                              <p className="mt-2 text-sm text-slate-800">{value}</p>
                            </div>
                          ))}
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                          <div>
                            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Audio</p>
                            <p className="mt-1 text-sm text-slate-700">
                              {(shot.audioEnabled ?? true) ? "Template audio path enabled" : "Silent clip mode"}
                            </p>
                          </div>
                          <label className="inline-flex cursor-pointer items-center gap-3 text-sm font-medium text-slate-800">
                            <input
                              type="checkbox"
                              checked={shot.audioEnabled ?? true}
                              onChange={(event) =>
                                performAction(
                                  {
                                    type: "update-shot",
                                    payload: { shotId: shot.id, patch: { audioEnabled: event.target.checked } },
                                  },
                                  "Saving audio setting...",
                                )
                              }
                              className="h-5 w-5 accent-slate-950"
                            />
                            Include audio
                          </label>
                        </div>

                        {videoResults.length ? (
                          <div className="mt-4 grid gap-4 md:grid-cols-2">
                            {videoResults.map((result) => (
                              <article key={result.id} className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-slate-50">
                                <video src={result.videoPath ?? result.imagePath} controls className="h-72 w-full bg-black object-cover" />
                                <div className="p-4 text-sm leading-6 text-slate-700">{result.promptSummary}</div>
                              </article>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
              </section>
            ) : null}

            {activeTab === "prompting" ? (
              <section className="space-y-4">
                <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-serif text-2xl">Reference image to prompt breakdown</h3>
                      <p className="mt-2 text-sm leading-6 text-slate-600">
                        Upload one or more images and the app turns them into editable prompt packs you can send straight into the storyboard.
                      </p>
                    </div>
                    <label className="cursor-pointer rounded-2xl bg-slate-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800">
                      Add image
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        className="hidden"
                        onChange={(event) => uploadAnalyses(event.target.files)}
                      />
                    </label>
                  </div>
                </div>

                {state.analyses.length === 0 ? (
                  <div className="rounded-[2rem] border border-dashed border-slate-300 bg-white p-10 text-center text-sm leading-7 text-slate-500">
                    No prompt analyses yet. Add an image and the new tab will generate full prompt details including prompts, style, composition, lighting, and suggested settings.
                  </div>
                ) : (
                  state.analyses.map((analysis) => (
                    <AnalysisCard
                      key={analysis.id}
                      analysis={analysis}
                      shots={storyboard.shots}
                      onSend={(shotId) =>
                        performAction(
                          { type: "send-analysis-to-storyboard", payload: { analysisId: analysis.id, shotId } },
                          "Sending prompt pack to storyboard...",
                        )
                      }
                    />
                  ))
                )}
              </section>
            ) : null}

            {activeTab === "settings" ? (
              <section className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
                <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                  <h3 className="font-serif text-2xl">Backend settings</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    Mock mode works instantly. Switch to RunPod when you have a reachable ComfyUI-compatible endpoint and API-style prompt JSON available.
                  </p>
                  <div className="mt-5 space-y-4">
                    <label className="block">
                      <span className="mb-2 block text-sm font-medium text-slate-700">Backend mode</span>
                      <select
                        value={state.settings.backendMode}
                        onChange={(event) =>
                          performAction(
                            { type: "update-settings", payload: { backendMode: event.target.value as AppState["settings"]["backendMode"] } },
                            "Saving backend mode...",
                          )
                        }
                        className="w-full rounded-2xl border border-slate-300 px-4 py-3 outline-none transition focus:border-amber-500"
                      >
                        <option value="mock">Mock mode</option>
                        <option value="runpod">RunPod</option>
                      </select>
                    </label>
                    {[
                      ["RunPod base URL", "runpodBaseUrl"],
                      ["Prompt API path", "promptApiPath"],
                      ["History API path", "historyApiPath"],
                      ["Media API path", "mediaApiPath"],
                      ["RunPod API token", "runpodApiToken"],
                      ["Preferred model label", "preferredModel"],
                      ["Preferred video model", "preferredVideoModel"],
                      ["Default video duration", "defaultVideoDuration"],
                      ["Default video FPS", "defaultFps"],
                      ["Creator profile name", "creatorName"],
                    ].map(([label, key]) => (
                      <label key={key} className="block">
                        <span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>
                        <input
                          value={String(state.settings[key as keyof AppState["settings"]] ?? "")}
                          onChange={(event) =>
                            performAction(
                              {
                                type: "update-settings",
                                payload: { [key]: event.target.value } as Partial<AppState["settings"]>,
                              },
                              `Saving ${label.toLowerCase()}...`,
                            )
                          }
                          className="w-full rounded-2xl border border-slate-300 px-4 py-3 outline-none transition focus:border-amber-500"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="rounded-[2rem] border border-slate-200 bg-white p-5">
                  <h3 className="font-serif text-2xl">How this build behaves</h3>
                  <div className="mt-5 space-y-4 text-sm leading-7 text-slate-600">
                    <p>
                      The app stores projects, storyboard shots, analyses, and generated previews locally under the workspace `storage` folder so it runs immediately without extra services.
                    </p>
                    <p>
                      The workflow importer accepts both exported graph JSON and API-style prompt JSON. Friendly sections are extracted automatically and unmapped nodes remain available in advanced mode.
                    </p>
                    <p>
                      Image Prompting currently uses a local analysis adapter so the full workflow is usable right away. The server structure is ready for a real vision-model adapter when you want to connect one.
                    </p>
                    <p>
                      Live RunPod mode is exposed in settings now. For best results, pair it with API-style prompt JSON or extend the workflow-to-prompt conversion layer for the exact node graphs you use most.
                    </p>
                  </div>
                </div>
              </section>
            ) : null}
          </main>
        </div>
      </div>
    </div>
  );
}

function isInstalledTemplateWorkflow(workflow: AppState["workflowPresets"][number] | undefined) {
  if (!workflow) {
    return false;
  }

  if (workflow.executionMode === "installed-template" || workflow.sourceType === "comfy-template-json") {
    return true;
  }

  try {
    const parsed = JSON.parse(workflow.rawJson) as { definitions?: { subgraphs?: unknown[] } };
    return Boolean(parsed.definitions?.subgraphs?.length);
  } catch {
    return false;
  }
}

function workflowExecutionLabel(workflow: AppState["workflowPresets"][number] | undefined) {
  if (!workflow) {
    return "No source";
  }

  if (isInstalledTemplateWorkflow(workflow)) {
    return "Installed Template";
  }

  if (workflow.executionMode === "prompt-api" || workflow.sourceType === "comfy-api-json") {
    return "API Prompt";
  }

  return workflow.sourceType;
}

function AnalysisCard({
  analysis,
  shots,
  onSend,
}: {
  analysis: ImagePromptAnalysis;
  shots: StoryboardShot[];
  onSend: (shotId?: string) => void;
}) {
  const [selectedTarget, setSelectedTarget] = useState<string>("new");
  const pack = analysis.promptPack;

  return (
    <div className="grid gap-4 rounded-[2rem] border border-slate-200 bg-white p-5 xl:grid-cols-[0.48fr_0.52fr]">
      <div>
        <div className="overflow-hidden rounded-[1.6rem] border border-slate-200 bg-slate-100">
          <Image src={analysis.imagePath} alt={analysis.imageName} width={720} height={720} className="h-full max-h-[440px] w-full object-cover" unoptimized />
        </div>
        <div className="mt-4 rounded-2xl bg-slate-50 p-4">
          <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Strong observations</p>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
            {pack.strongSignals.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="mt-5 text-xs uppercase tracking-[0.24em] text-slate-500">Inferred suggestions</p>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
            {pack.inferredSuggestions.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>

      <div>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["Positive prompt", pack.positivePrompt],
            ["Negative prompt", pack.negativePrompt],
            ["Subject", pack.subject],
            ["Environment", pack.environment],
            ["Wardrobe / props", pack.wardrobeProps],
            ["Composition", pack.composition],
            ["Camera", pack.camera],
            ["Lighting", pack.lighting],
            ["Mood / style", pack.moodStyle],
            ["Suggested settings", pack.suggestedSettings],
          ].map(([label, value]) => (
            <div key={label} className={`rounded-2xl border border-slate-200 p-4 ${label === "Positive prompt" || label === "Negative prompt" ? "sm:col-span-2" : ""}`}>
              <p className="text-xs uppercase tracking-[0.22em] text-slate-500">{label}</p>
              <p className="mt-3 text-sm leading-6 text-slate-700">{value}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 rounded-2xl border border-slate-200 p-4">
          <p className="text-sm font-medium text-slate-900">Send to storyboard</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <select
              value={selectedTarget}
              onChange={(event) => setSelectedTarget(event.target.value)}
              className="min-w-[220px] rounded-2xl border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-amber-500"
            >
              <option value="new">Create a new shot</option>
              {shots.map((shot) => (
                <option key={shot.id} value={shot.id}>
                  Update {shot.title}
                </option>
              ))}
            </select>
            <button
              onClick={() => onSend(selectedTarget === "new" ? undefined : selectedTarget)}
              className="rounded-2xl bg-slate-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800"
            >
              Send prompt pack
            </button>
          </div>
          {analysis.linkedShotId ? (
            <p className="mt-3 text-sm text-emerald-700">
              Linked to storyboard shot {shots.find((shot) => shot.id === analysis.linkedShotId)?.title ?? analysis.linkedShotId}.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
