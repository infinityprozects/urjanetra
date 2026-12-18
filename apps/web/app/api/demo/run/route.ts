import { simulationUrl } from "../../simulation-url";
import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const cookieName = "urja_demo_session";
const noCache = { "Cache-Control": "private, no-store" };
const maxBillBytes = 5 * 1024 * 1024;

async function readBill(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) return new ArrayBuffer(0);
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBillBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result.buffer;
}

async function proxy(request: NextRequest) {
  const method = request.method;
  const query = request.nextUrl.searchParams;
  const view = query.get("view");
  const billAction = method === "POST" && (view === "bill-extract" || view === "bill-reconcile");
  const taskAction = view === "accountability" && (method === "GET" || method === "POST");
  if (method !== "GET" && request.headers.get("x-urja-demo") !== "1") {
    return NextResponse.json({ message: "Invalid demo request." }, { status: 403, headers: noCache });
  }

  let token = request.cookies.get(cookieName)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    if (method !== "POST" || billAction || taskAction) {
      return NextResponse.json({ message: "No demo run for this session." }, { status: 404, headers: noCache });
    }
    token = randomBytes(32).toString("hex");
  }

  let response: NextResponse;
  try {
    const path = method === "GET" && query.get("comparisons") === "1"
      ? "/v1/demo/run?comparisons=true" : "/v1/demo/run";
    const url = simulationUrl(path);
    if (method === "GET" && query.get("view") === "forecast") {
      url.pathname = "/v1/demo/run/forecast";
      url.search = "";
      const limit = query.get("limit_kw");
      if (limit !== null) url.searchParams.set("limit_kw", limit);
    }
    if (method === "GET" && query.get("view") === "submetering") {
      url.pathname = "/v1/demo/run/submetering";
      url.search = "";
    }
    if (method === "GET" && query.get("view") === "rationing") {
      url.pathname = "/v1/demo/run/rationing";
      url.search = "";
      const cutId = query.get("cut");
      if (cutId) url.searchParams.set("cut_id", cutId);
    }
    if (method === "GET" && (view === "budget" || view === "billing")) {
      url.pathname = `/v1/demo/run/${view}`;
      url.search = "";
      for (const key of ["budget_paise", "as_of", "regular_paise", "reduced_paise", "reduced_start_min", "reduced_end_min", "reduced_enabled"]) {
        const value = query.get(key);
        if (value !== null) url.searchParams.set(key, value);
      }
    }
    const extracting = billAction && view === "bill-extract";
    let body: ArrayBuffer | string | undefined;
    if (billAction) {
      url.pathname = extracting ? "/v1/demo/run/bill/extract" : "/v1/demo/run/bill/reconcile";
      url.search = "";
    }
    if (taskAction) {
      url.pathname = "/v1/demo/run/accountability";
      url.search = "";
    }
    if (extracting) {
      const upload = await readBill(request);
      if (upload === null) {
        return NextResponse.json({ message: "Upload a bill up to 5 MB." }, { status: 413, headers: noCache });
      }
      body = upload;
    } else if (method === "PATCH" || billAction || (taskAction && method === "POST")) body = JSON.stringify(await request.json());
    const upstream = await fetch(url, {
      method,
      headers: { "X-Demo-Session": token, "Content-Type": extracting ? "application/octet-stream" : "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(extracting ? 36000 : 14000),
    });
    const payload = await upstream.json();
    response = NextResponse.json(
      upstream.ok ? payload : { message: typeof payload.detail === "string" ? payload.detail : billAction ? "Review the entered bill fields." : "Invalid demo request." },
      { status: upstream.status, headers: noCache },
    );
  } catch {
    response = NextResponse.json({ message: "The simulation service is unavailable." }, { status: 503, headers: noCache });
  }
  if (method === "POST" && !billAction && !taskAction) {
    response.cookies.set(cookieName, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https",
      path: "/api/demo/run",
      maxAge: 7 * 24 * 60 * 60,
    });
  }
  return response;
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
