import { NextRequest, NextResponse } from "next/server";
import { simulationUrl } from "../../simulation-url";

const headers = { "Cache-Control": "private, no-store" };

async function proxy(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return NextResponse.json({ message: "Sign in to access your site run." }, { status: 401, headers });
  }
  let body: string | undefined;
  if (request.method === "PATCH") {
    try {
      body = JSON.stringify(await request.json());
    } catch {
      return NextResponse.json({ message: "Enter a valid site run change." }, { status: 400, headers });
    }
  }
  try {
    const replays = request.method === "GET" && request.nextUrl.searchParams.get("view") === "replays";
    const url = simulationUrl(replays ? "/v1/site/run/replays" : "/v1/site/run");
    const alert = request.nextUrl.searchParams.get("alert");
    if (alert) url.searchParams.set("alert", alert);
    const upstream = await fetch(url, {
      method: request.method,
      headers: { Authorization: authorization, "Content-Type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(14000),
    });
    const result = await upstream.json();
    return NextResponse.json(upstream.ok ? result : {
      message: typeof result.detail === "string" ? result.detail : "Enter a valid site run change.",
    }, { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ message: "The site simulation is unavailable. Try again." }, { status: 503, headers });
  }
}

export const GET = proxy;
export const PATCH = proxy;
