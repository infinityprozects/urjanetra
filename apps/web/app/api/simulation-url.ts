export function simulationUrl(path: string): URL {
  const api = process.env.API_URL;
  if (process.env.VERCEL && !api) {
    throw new Error("API_URL is required on Vercel.");
  }
  return new URL(path, api || "http://127.0.0.1:8000");
}
