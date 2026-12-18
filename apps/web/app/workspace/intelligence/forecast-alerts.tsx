import Link from "next/link";
import type { DemandForecast } from "../use-demand-forecast";

const time = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export default function ForecastAlerts({ forecast, fromLab = false }: { forecast: DemandForecast; fromLab?: boolean }) {
  if (forecast.alerts.length === 0) {
    return <p>No predicted hours above {number.format(forecast.limit_kw)} kW.</p>;
  }
  return (
    <ul className="forecast-alerts">
      {forecast.alerts.map((alert) => (
        <li key={alert.id}>
          <strong>Predicted demand limit breach</strong>
          <p>{time.format(new Date(alert.starts_at))} to {time.format(new Date(alert.ends_at))} IST · Up to {number.format(alert.peak_kw)} kW vs. {number.format(forecast.limit_kw)} kW limit.</p>
          {fromLab && <Link href="/workspace/intelligence?scope=campus-report#predicted-alerts">View forecast</Link>}
        </li>
      ))}
    </ul>
  );
}
