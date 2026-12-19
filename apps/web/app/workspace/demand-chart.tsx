import { useEffect, useRef, useState } from "react";
import type { Snapshot } from "./meter-dashboard";
import type { Forecast } from "./twin/forecast-twin";
import styles from "./overview.module.css";

const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const hour = 3600000;

export default function DemandChart({ data, source, token }: { data: Snapshot; source: string; token?: string }) {
  const [forecast, setForecast] = useState<Forecast>();
  const [failed, setFailed] = useState(false);
  const [{ width, height }, setSize] = useState({ width: 800, height: 224 });
  const chart = useRef<SVGSVGElement>(null);
  const now = Date.parse(data.virtual_ts);
  const localTime = now + 5.5 * hour;
  const clockHour = Math.floor(localTime / hour);
  const midnight = now + 24 * hour - localTime % (24 * hour);
  useEffect(() => {
    const element = chart.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(element);
    return () => observer.disconnect();
  }, [data.history_today.length > 0]);
  useEffect(() => {
    const controller = new AbortController();
    const endpoint = source === "site" ? "/api/site/run" : source === "session" ? "/api/demo/run" : "/api/demo/" + source;
    setForecast(undefined);
    setFailed(false);
    fetch(endpoint + "?view=room-forecast", {
      signal: controller.signal,
      headers: source === "site" && token ? { Authorization: "Bearer " + token } : undefined,
      cache: "no-store",
    }).then(async response => {
      if (!response.ok) throw Error();
      const body = await response.json();
      if (!controller.signal.aborted) setForecast(body);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [clockHour, source, token]);

  const actual = data.history_today.map(row => ({ time: Date.parse(row.start_ts), kw: row.avg_kw }));
  const last = actual.at(-1);
  const partial = (data.history_today.at(-1)?.duration_s ?? 3600) < 3600;
  const future = (forecast?.hours ?? []).slice(0, 2).filter(row => {
    const start = Date.parse(row.starts_at);
    return start >= now && start < midnight;
  }).map(row => ({ time: Date.parse(row.starts_at), kw: row.total_kw }));
  const points = [...actual, ...future];
  const max = Math.max(.1, ...points.map(p => p.kw));
  const unit = 10 ** Math.floor(Math.log10(max / 4));
  const tick = Math.ceil(max / 4 / unit) * unit;
  const left = 54;
  const step = (width - left - 25) / Math.max(1, points.length - 1);
  const x = (i: number) => left + step * i;
  const baseline = height - 42;
  const y = (kw: number) => baseline - (baseline - 34) * kw / (4 * tick);
  const line = (rows: typeof actual, start = 0) => rows.map((r,i) => x(i + start) + "," + y(r.kw)).join(" ");
  const lastX = x(actual.length - 1);
  const bandLeft = Math.max(left, lastX - step / 2);
  const bandRight = Math.min(width - 25, lastX + step / 2);
  const labelX = Math.min(width - 48, Math.max(left + 20, lastX));
  const stride = Math.max(1, Math.ceil(58 / step));

  return <div className={styles.chart}>
    <div className={styles.legend}>
      <h2>Hourly demand</h2>
      <span>Actual</span>
      {future.length > 0 && <span className={styles.dashed}>Forecast</span>}
      {last && partial && <span className={styles.partial}>In progress ({time.format(last.time)}–{time.format(last.time + hour)} IST)</span>}
    </div>
    {!last ? <p>No elapsed readings today.</p> :
      <svg ref={chart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Hourly average demand in kW. Values are available in the hourly table.">
        <defs><linearGradient id="area" x2="0" y2="1"><stop stopColor="#efa36b" stopOpacity=".48"/><stop offset="1" stopColor="#efa36b" stopOpacity=".06"/></linearGradient></defs>
        {partial && <rect x={bandLeft} y="25" width={bandRight - bandLeft} height={baseline-25} fill="#fce9d5"/>}
        {[0,1,2,3,4].map(i => <g key={i}>
          <line x1={left} x2={width - 25} y1={y(i*tick)} y2={y(i*tick)} stroke="#dfd5c7"/>
          <text x={left-7} y={y(i*tick)+4} textAnchor="end">{number.format(i*tick)}</text>
        </g>)}
        <text transform={`translate(12 ${height / 2}) rotate(-90)`} textAnchor="middle">Demand (kW)</text>
        {points.map((p,i) => i % stride === 0 && <g key={p.time}>
          <line x1={x(i)} x2={x(i)} y1="33" y2={baseline} stroke="#e3d9cc"/>
          <text x={x(i)} y={baseline+18} textAnchor="middle">{time.format(p.time)}<tspan x={x(i)} dy="15">IST</tspan></text>
        </g>)}
        <polygon points={`${left},${baseline} ${line(actual)} ${lastX},${baseline}`} fill="url(#area)"/>
        <polyline points={line(actual)} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinejoin="round"/>
        {!!future.length && <polyline points={line([last,...future],actual.length - 1)} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeDasharray="7 5"/>}
        <circle cx={lastX} cy={y(last.kw)} r="6" fill="var(--accent)" stroke="white" strokeWidth="2"/>
        <rect x={labelX-42} y={y(last.kw)-33} width="84" height="23" rx="5" fill="var(--accent)" />
        <text x={labelX} y={y(last.kw)-17} textAnchor="middle" fill="white">{number.format(last.kw)} kW</text>
        {points.map((p,i) => <circle key={p.time} cx={x(i)} cy={y(p.kw)} r="9" fill="transparent">
          <title>{time.format(p.time)} IST · {number.format(p.kw)} kW</title>
        </circle>)}
      </svg>}
    {failed && <small>Forecast unavailable. Showing actual readings.</small>}
    <details>
      <summary>Hourly readings (IST)</summary>
      <table><thead><tr><th>Hour starting</th><th>Average (kW)</th><th>Energy (kWh)</th></tr></thead>
        <tbody>{data.history_today.map(row => <tr key={row.start_ts}>
          <th scope="row">{time.format(Date.parse(row.start_ts))}{row.duration_s < 3600 && " (in progress)"}</th>
          <td>{number.format(row.avg_kw)}</td><td>{number.format(row.energy_kwh)}</td>
        </tr>)}
        {future.map(item => <tr key={item.time}><th>{time.format(item.time)} (forecast)</th><td>{number.format(item.kw)}</td><td>–</td></tr>)}</tbody>
      </table>
    </details>
  </div>;
}
