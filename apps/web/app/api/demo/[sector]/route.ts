import { simulationUrl } from "../../simulation-url";
export async function GET(_: Request, context: { params: Promise<{ sector: string }> }) {
  const { sector } = await context.params;
  if (!["education", "residential", "industrial", "commercial"].includes(sector)) {
    return Response.json({ message: "Unknown sector" }, { status: 404 });
  }

  try {
    const response = await fetch(simulationUrl(`/v1/demo/${sector}/snapshot`), {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      return Response.json(await response.json(), { headers: { "Cache-Control": "no-store" } });
    }
  } catch {
    return Response.json({ message: "The simulation service is unavailable." }, { status: 503 });
  }
  return Response.json({ message: "The simulation service could not return a reading." }, { status: 502 });
}
