import type { Footprint } from "../../setup/site-config";

export type TwinMode = "live" | "history" | "forecast" | "optimized";

const footprint = (floor: number, x: number, z: number, width: number, depth: number): Footprint =>
  ({ floor, x, z, width, depth });

const presets: Record<string, Record<string, Footprint>> = {
  education: {
    classroom: footprint(1, 0, 0, 8, 6),
    lab: footprint(1, 9, 0, 7, 6),
    library: footprint(1, 0, 7, 10, 5),
  },
  residential: {
    flat: footprint(2, 0, 0, 8, 7),
    services: footprint(1, 0, 0, 8, 7),
  },
  industrial: {
    line: footprint(1, 0, 0, 18, 8),
    controls: footprint(1, 0, 9, 5, 5),
    compressors: footprint(1, 6, 9, 10, 5),
  },
  commercial: {
    office: footprint(1, 0, 0, 12, 9),
    meeting: footprint(1, 13, 0, 6, 5),
    server: footprint(1, 13, 6, 5, 3),
  },
};

export function placeTwinRooms<T extends { id: string; footprint?: Footprint }>(rooms: T[], source: string) {
  const plan = presets[source === "session" ? "education" : source];
  const hasSavedLayout = rooms.some(room => room.footprint);
  return rooms.map((room, index) => ({
    ...room,
    footprint: room.footprint ?? (hasSavedLayout ? undefined :
      plan?.[room.id] ?? footprint(1 + Math.floor(index / 3), (index % 3) * 6, 0, 6, 5)),
  }));
}

export const twinThemes = {
  live: { label: "Present", legend: "Current load · Green to amber · Red outline marks an alert", hue: 145, span: 113, floor: "#bca184", edge: "#7e6148" },
  history: { label: "Past", legend: "Completed readings · Pale blue to deep indigo", hue: 205, span: -48, floor: "#98a9bf", edge: "#536987" },
  forecast: { label: "Forecast", legend: "Predicted load · Blue to violet · Violet outline marks the highest room forecast", hue: 188, span: -96, floor: "#9eadd0", edge: "#6c689c" },
  optimized: { label: "Optimized", legend: "Projected load · Teal scale · Gold outline marks changed demand", hue: 165, span: -20, floor: "#91ae9e", edge: "#4c796e" },
} as const;
