import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "comfyui-easy-side-kick",
    timestamp: new Date().toISOString(),
  });
}
