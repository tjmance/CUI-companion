import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { StoryboardShot, StudioAction } from "@/lib/studio-types";
import { applyAnalysisToShot, markWinner, runShotGeneration, runShotVideoGeneration, workflowFromImport } from "@/lib/services";
import { activeStoryboard, readState, updateState } from "@/lib/studio-store";

function updatedShotOrder(shots: StoryboardShot[]) {
  return shots.map((shot, index) => ({
    ...shot,
    order: index + 1,
  }));
}

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json(await readState());
}

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const action = (await request.json()) as StudioAction;

  try {
    const state = await updateState(async (currentState) => {
      switch (action.type) {
        case "update-settings":
          return {
            ...currentState,
            settings: {
              ...currentState.settings,
              ...action.payload,
            },
          };

        case "import-workflow": {
          const preset = workflowFromImport(action.payload.name, action.payload.rawJson);
          const activeId = currentState.activeProjectId;
          return {
            ...currentState,
            workflowPresets: [preset, ...currentState.workflowPresets],
            projects: currentState.projects.map((project) =>
              project.id === activeId
                ? {
                    ...project,
                    storyboard: {
                      ...project.storyboard,
                      workflowPresetId: preset.id,
                    },
                  }
                : project,
            ),
          };
        }

        case "create-shot": {
          const storyboard = activeStoryboard(currentState);
          const index = action.payload?.afterShotId
            ? storyboard.shots.findIndex((shot) => shot.id === action.payload?.afterShotId) + 1
            : storyboard.shots.length;
          const newShot: StoryboardShot = {
            id: crypto.randomUUID(),
            title: `Shot ${storyboard.shots.length + 1}`,
            order: 0,
            prompt: "Premium creator-focused scene with a clear hero subject and story momentum.",
            negativePrompt: "blur, clutter, extra limbs, low contrast, distorted anatomy",
            shotNotes: "Add any story beat, prop notes, or direction here.",
            moodKeywords: "cinematic, polished, premium",
            environment: "Modern studio or elevated lifestyle setting",
            composition: "Clear focal subject with breathing room for copy",
            lighting: "Soft key plus practical accents",
            camera: "35mm editorial framing",
            videoPrompt: "Slow push-in, restrained motion, realistic horror tension, vertical 9:16.",
            durationSeconds: currentState.settings.defaultVideoDuration ?? "8",
            fps: currentState.settings.defaultFps ?? "24",
            motionLevel: "low",
            productionMode: "quality",
            keyframeRole: "transition",
            audioEnabled: true,
            denoise: "0.4",
            cfg: "6.8",
            steps: "30",
            seed: String(Math.floor(Math.random() * 900000) + 100000),
            model: currentState.settings.preferredModel,
            referenceImagePaths: [],
            status: "draft",
            results: [],
          };

          return {
            ...currentState,
            projects: currentState.projects.map((project) =>
              project.id === currentState.activeProjectId
                ? {
                    ...project,
                    storyboard: {
                      ...project.storyboard,
                      shots: updatedShotOrder([
                        ...project.storyboard.shots.slice(0, index),
                        newShot,
                        ...project.storyboard.shots.slice(index),
                      ]),
                    },
                  }
                : project,
            ),
          };
        }

        case "update-shot":
          return {
            ...currentState,
            projects: currentState.projects.map((project) =>
              project.id === currentState.activeProjectId
                ? {
                    ...project,
                    storyboard: {
                      ...project.storyboard,
                      shots: project.storyboard.shots.map((shot) =>
                        shot.id === action.payload.shotId
                          ? {
                              ...shot,
                              ...action.payload.patch,
                            }
                          : shot,
                      ),
                    },
                  }
                : project,
            ),
          };

        case "duplicate-shot":
          return {
            ...currentState,
            projects: currentState.projects.map((project) => {
              if (project.id !== currentState.activeProjectId) {
                return project;
              }

              const target = project.storyboard.shots.find((shot) => shot.id === action.payload.shotId);
              if (!target) {
                return project;
              }

              const clone: StoryboardShot = {
                ...target,
                id: crypto.randomUUID(),
                title: `${target.title} Copy`,
                status: "draft",
                selectedResultId: undefined,
                lastRunAt: undefined,
                results: [],
              };
              const insertIndex = project.storyboard.shots.findIndex((shot) => shot.id === target.id) + 1;

              return {
                ...project,
                storyboard: {
                  ...project.storyboard,
                  shots: updatedShotOrder([
                    ...project.storyboard.shots.slice(0, insertIndex),
                    clone,
                    ...project.storyboard.shots.slice(insertIndex),
                  ]),
                },
              };
            }),
          };

        case "delete-shot":
          return {
            ...currentState,
            projects: currentState.projects.map((project) =>
              project.id === currentState.activeProjectId
                ? {
                    ...project,
                    storyboard: {
                      ...project.storyboard,
                      shots: updatedShotOrder(
                        project.storyboard.shots.filter((shot) => shot.id !== action.payload.shotId),
                      ),
                    },
                  }
                : project,
            ),
          };

        case "move-shot":
          return {
            ...currentState,
            projects: currentState.projects.map((project) => {
              if (project.id !== currentState.activeProjectId) {
                return project;
              }

              const shots = [...project.storyboard.shots];
              const index = shots.findIndex((shot) => shot.id === action.payload.shotId);
              if (index === -1) {
                return project;
              }

              const swapWith = action.payload.direction === "up" ? index - 1 : index + 1;
              if (swapWith < 0 || swapWith >= shots.length) {
                return project;
              }

              [shots[index], shots[swapWith]] = [shots[swapWith], shots[index]];

              return {
                ...project,
                storyboard: {
                  ...project.storyboard,
                  shots: updatedShotOrder(shots),
                },
              };
            }),
          };

        case "run-shot":
          return runShotGeneration(currentState, action.payload.shotId);

        case "run-video":
          return runShotVideoGeneration(currentState, action.payload.shotId);

        case "select-result":
          return {
            ...currentState,
            projects: currentState.projects.map((project) =>
              project.id === currentState.activeProjectId
                ? {
                    ...project,
                    storyboard: {
                      ...project.storyboard,
                      shots: project.storyboard.shots.map((shot) =>
                        shot.id === action.payload.shotId
                          ? {
                              ...shot,
                              selectedResultId: action.payload.resultId,
                              results: markWinner(shot.results, action.payload.resultId),
                              status: "completed",
                            }
                          : shot,
                      ),
                    },
                  }
                : project,
            ),
          };

        case "send-analysis-to-storyboard": {
          const analysis = currentState.analyses.find((item) => item.id === action.payload.analysisId);
          if (!analysis) {
            throw new Error("Analysis not found");
          }

          if (action.payload.shotId) {
            return {
              ...currentState,
              analyses: currentState.analyses.map((item) =>
                item.id === analysis.id ? { ...item, linkedShotId: action.payload.shotId } : item,
              ),
              projects: currentState.projects.map((project) =>
                project.id === currentState.activeProjectId
                  ? {
                      ...project,
                      storyboard: {
                        ...project.storyboard,
                        shots: project.storyboard.shots.map((shot) =>
                          shot.id === action.payload.shotId
                            ? applyAnalysisToShot(analysis.promptPack, {
                                ...shot,
                                referenceImagePaths: Array.from(new Set([analysis.imagePath, ...shot.referenceImagePaths])),
                              })
                            : shot,
                        ),
                      },
                    }
                  : project,
              ),
            };
          }

          const storyboard = activeStoryboard(currentState);
          const nextShot: StoryboardShot = applyAnalysisToShot(analysis.promptPack, {
            id: crypto.randomUUID(),
            title: `Shot ${storyboard.shots.length + 1}`,
            order: 0,
            prompt: "",
            negativePrompt: "",
            shotNotes: "",
            moodKeywords: "",
            environment: "",
            composition: "",
            lighting: "",
            camera: "",
            videoPrompt: "Slow push-in, restrained motion, cinematic continuity from the reference image, vertical 9:16.",
            durationSeconds: currentState.settings.defaultVideoDuration ?? "8",
            fps: currentState.settings.defaultFps ?? "24",
            motionLevel: "low",
            productionMode: "quality",
            keyframeRole: "opening",
            audioEnabled: true,
            denoise: "0.4",
            cfg: "6.8",
            steps: "30",
            seed: String(Math.floor(Math.random() * 900000) + 100000),
            model: currentState.settings.preferredModel,
            referenceImagePaths: [analysis.imagePath],
            status: "ready",
            results: [],
          });

          return {
            ...currentState,
            analyses: currentState.analyses.map((item) =>
              item.id === analysis.id ? { ...item, linkedShotId: nextShot.id } : item,
            ),
            projects: currentState.projects.map((project) =>
              project.id === currentState.activeProjectId
                ? {
                    ...project,
                    storyboard: {
                      ...project.storyboard,
                      shots: updatedShotOrder([...project.storyboard.shots, nextShot]),
                    },
                  }
                : project,
            ),
          };
        }
      }
    });

    return NextResponse.json(state);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Something went wrong" },
      { status: 400 },
    );
  }
}
