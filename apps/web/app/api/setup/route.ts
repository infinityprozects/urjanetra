import { simulationUrl } from "../simulation-url";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };

async function forward(path: string, body?: ArrayBuffer) {
  try {
    const response = await fetch(simulationUrl(path), {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const data = await response.json();
    return NextResponse.json(response.ok ? data : {
      message: (typeof data.detail === "string" ? data.detail : data.detail?.find?.((item: { type: string }) => item.type === "value_error")?.msg) ??
        "Check the site name, location, rooms, and equipment values.",
    }, { status: response.status, headers });
  } catch {
    return NextResponse.json({ message: "The simulation service is unavailable. Try again." }, { status: 503, headers });
  }
}

export function GET() {
  return forward("/v1/setup/presets");
}

export async function POST(request: NextRequest) {
  if (Number(request.headers.get("content-length")) > 64000) {
    return NextResponse.json({ message: "The site configuration is too large." }, { status: 413, headers });
  }
  const body = await request.arrayBuffer();
  if (body.byteLength > 64000) {
    return NextResponse.json({ message: "The site configuration is too large." }, { status: 413, headers });
  }
  return forward(request.nextUrl.searchParams.get("view") === "billing" ? "/v1/setup/billing" : "/v1/setup/snapshot", body);
}
