import { simulationUrl } from "../../simulation-url";
export async function GET(request: Request, context: { params: Promise<{ sector: string }> }) {
  const { sector } = await context.params;
  if (!["education", "residential", "industrial", "commercial"].includes(sector)) {
    return Response.json({ message: "Unknown sector" }, { status: 404 });
  }

  try {
    const query = new URL(request.url).searchParams;
    const requested = query.get("view");
    const view = requested === "history" || requested === "room-forecast" ? requested : "snapshot";
    const url = simulationUrl(`/v1/demo/${sector}/${view}`);
    if (view === "history") for (const key of ["start","end","regular_paise","reduced_paise","reduced_start_min","reduced_end_min","reduced_enabled"]) {
      if (query.has(key)) url.searchParams.set(key, query.get(key)!);
    }
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      return Response.json(await response.json(), { headers: { "Cache-Control": "no-store" } });
    }
    const error = await response.json();
    return Response.json({message: error.detail}, {status: response.status});
  } catch {
    return Response.json({ message: "The simulation service is unavailable." }, { status: 503 });
  }
  return Response.json({ message: "The simulation service could not return a reading." }, { status: 502 });
}
