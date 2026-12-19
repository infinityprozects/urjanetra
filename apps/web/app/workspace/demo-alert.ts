export type DemoAlert = {
  id: string;
  severity?: string;
  occurrence_count?: number;
  kind?: "after_hours" | "rising_demand";
  room_name: string;
  detected_ts: string;
  observed_avg_kw: number;
  threshold_kw: number;
  duration_min: number;
  readings: { start_ts: string; duration_s: number; power_kw: number; standby_kw: number; expected_kw?: number; scheduled: boolean }[];
  investigation: {
    causes: { title: string; evidence: string; check: string }[];
    preview: {
      target_kw: number;
      observed_peak_kw: number;
      projected_peak_kw: number;
      observed_kwh: number;
      projected_kwh: number;
      estimated_avoided_kwh: number;
      estimated_avoided_inr: number;
      rate_inr_per_kwh: number;
    };
  };
};
