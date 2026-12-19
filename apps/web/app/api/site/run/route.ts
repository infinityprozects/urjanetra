import { readUpload } from "../../bounded-upload";
import { NextRequest, NextResponse } from "next/server";
import { simulationUrl } from "../../simulation-url";

const headers = { "Cache-Control": "private, no-store" };

async function proxy(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return NextResponse.json({ message: "Sign in to access your site run." }, { status: 401, headers });
  }
  if (request.method === "POST" && request.nextUrl.searchParams.get("view") === "blueprint") {
    try {
      const data=await readUpload(request,5*1024*1024);
      if(!data) return NextResponse.json({message:"Choose a plan up to 5 MB."},{status:413,headers});
      const url=simulationUrl("/v1/site/run/blueprint");url.searchParams.set("page",request.nextUrl.searchParams.get("page") ?? "1");
      const response=await fetch(url,{method:"POST",headers:{Authorization:authorization,"Content-Type":"application/octet-stream"},body:data,signal:AbortSignal.timeout(30000)});
      const result=await response.json();
      return NextResponse.json(response.ok?result:{message:typeof result.detail==="string"?result.detail:"Invalid blueprint page."},{status:response.status,headers});
    } catch { return NextResponse.json({message:"Blueprint reader unavailable. Try again."},{status:503,headers}); }
  }
  let body: string | undefined;
  if (request.method === "POST" && !["monitor-access", "technicians", "assignments", "config-edit", "cases", "supply-plan", "budget-plan", "optimized-future"].includes(request.nextUrl.searchParams.get("view") ?? "")) {
    return NextResponse.json({ message: "Unknown site action." }, { status: 400, headers });
  }
  if (request.method === "PATCH" || request.method === "POST") {
    try {
      body = JSON.stringify(await request.json());
    } catch {
      return NextResponse.json({ message: "Enter a valid site run change." }, { status: 400, headers });
    }
  }
  try {
    const replays = request.method === "GET" && request.nextUrl.searchParams.get("view") === "replays";
    const forecast = request.method === "GET" && request.nextUrl.searchParams.get("view") === "room-forecast";
    const optimized = request.method !== "PATCH" && request.nextUrl.searchParams.get("view") === "optimized-future";
    const billing = request.method === "GET" && request.nextUrl.searchParams.get("view") === "billing";
    const planner = request.method === "POST" && request.nextUrl.searchParams.get("view") === "budget-plan";
    const supply = request.method !== "PATCH" && request.nextUrl.searchParams.get("view") === "supply-plan";
    const cases = request.method !== "PATCH" && request.nextUrl.searchParams.get("view") === "cases";
    const intelligence = request.method === "GET" && request.nextUrl.searchParams.get("view") === "intelligence";
    const history = request.method === "GET" && request.nextUrl.searchParams.get("view") === "history";
    const edit = request.method === "POST" && request.nextUrl.searchParams.get("view") === "config-edit";
    const staff = request.nextUrl.searchParams.get("view");
    const url = simulationUrl(staff === "monitor-access" || (request.method === "GET" && ["monitor","scenario-source"].includes(staff ?? "")) ? "/v1/site/run/" + staff : request.method === "GET" && staff === "demand-alerts" ? "/v1/site/run/demand-alerts" : staff === "technicians" || staff === "assignments" ? "/v1/site/run/" + staff : edit ? "/v1/site/run/config-edit" : history ? "/v1/site/run/history" : intelligence ? "/v1/site/run/intelligence" : cases ? "/v1/site/run/cases" : supply ? "/v1/site/run/supply-plan" : planner ? "/v1/site/run/budget-plan" : billing ? "/v1/site/run/billing" : optimized ? "/v1/site/run/optimized-future" : forecast ? "/v1/site/run/room-forecast" : replays ? "/v1/site/run/replays" : "/v1/site/run");
    if (staff === "monitor") for (const key of ["days","first","last","owner"]) {
      const value = request.nextUrl.searchParams.get(key);
      if (value !== null) url.searchParams.set(key,value);
    }
    const allocation = request.nextUrl.searchParams.get("allocation");
    if (supply && allocation) url.searchParams.set("allocation", allocation);
    if (history) for (const key of ["start", "end", "mode"]) {
      const value = request.nextUrl.searchParams.get(key);
      if (value !== null) url.searchParams.set(key, value);
    }
    if (billing) {
      for (const key of ["as_of", "budget_paise"]) {
        const value = request.nextUrl.searchParams.get(key);
        if (value !== null) url.searchParams.set(key, value);
      }
    }
    if (intelligence && request.nextUrl.searchParams.has("room_id")) url.searchParams.set("room_id", request.nextUrl.searchParams.get("room_id")!);
    if (optimized) {
      for (const key of ["room_id", "max_delay", "objective", "target_peak_kw"]) {
        const value = request.nextUrl.searchParams.get(key);
        if (value !== null) url.searchParams.set(key, value);
      }
    }
    const alert = request.nextUrl.searchParams.get("alert");
    if (alert) url.searchParams.set("alert", alert);
    const upstream = await fetch(url, {
      method: request.method,
      headers: { Authorization: authorization, "Content-Type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(staff === "monitor" || staff === "demand-alerts" || intelligence || supply || planner ? 60000 : 14000),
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
export const POST = proxy;
