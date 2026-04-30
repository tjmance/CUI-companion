import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { createMockAnalysis, readState, saveUploadedFile, writeState } from "@/lib/studio-store";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await request.formData();
  const files = formData
    .getAll("images")
    .filter((value): value is File => value instanceof File && value.size > 0);

  if (files.length === 0) {
    return NextResponse.json({ error: "No images uploaded" }, { status: 400 });
  }

  const state = await readState();
  const analyses = [...state.analyses];

  for (const file of files) {
    const saved = await saveUploadedFile(file);
    analyses.unshift(createMockAnalysis(saved.publicUrl, file.name));
  }

  const nextState = {
    ...state,
    analyses,
  };

  await writeState(nextState);
  return NextResponse.json(nextState);
}
