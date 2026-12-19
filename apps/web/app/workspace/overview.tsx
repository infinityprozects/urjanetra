import Link from "next/link";
import { ArrowRight, Calendar, ChevronDown, CircleCheck, IndianRupee, Info, Layers, TriangleAlert, TrendingUp, Zap } from "lucide-react";
import type { ReactNode } from "react";
import type { Snapshot } from "./meter-dashboard";
import type { DemoAlert } from "./demo-alert";
import DemandChart from "./demand-chart";
import WorkspaceNav from "./workspace-nav";
import picture from "./campus-reference.png";
import styles from "./overview.module.css";

const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const stamp = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" });
const time = new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" });

function kind(alert: DemoAlert) {
  return alert.kind === "rising_demand" ? "Rising operating demand" : "After-hours demand";
}

function Metrics({ totals }: { totals: Snapshot["totals"] }) {
  const metrics = [
    [Zap, "Current load", number.format(totals.power_kw) + " kW"],
    [Layers, "Energy today", number.format(totals.energy_today_kwh) + " kWh"],
    [IndianRupee, "Est. cost today", currency.format(totals.cost_today_inr)],
    [TrendingUp, "Peak today", number.format(totals.peak_today_kw) + " kW"],
  ] as const;
  return <dl className={styles.metrics}>
    {metrics.map(([Icon, label, value]) => <div key={label}>
      <dt><Icon />{label}</dt><dd>{value}</dd>
    </div>)}
  </dl>;
}

type Props = {
  sector: string;
  picker: ReactNode;
  reading?: Snapshot;
  run?: { id: string; running: boolean; speed: number; alerts?: DemoAlert[] };
  token?: string;
  owner: boolean;
  error: string;
  siteError: string;
};

export default function Overview({ sector, picker, reading, run, token, owner, error, siteError }: Props) {
  const site = sector === "site";
  const source = sector === "session" && !run ? "education" : sector;
  const scope = site ? "site" : "demo";
  const lab = "/workspace/lab?scope=" + scope;
  const twin = "/workspace/twin?view=live&source=" + source;
  const investigations = "/workspace/investigations?scope=" + scope;
  const alerts = [...(run?.alerts ?? [])].sort((a,b) => Date.parse(b.detected_ts) - Date.parse(a.detected_ts));
  const latest = alerts[0];
  const action = latest ? investigations + "&alert=" + encodeURIComponent(latest.id) : run ? twin : lab;
  const description = site ? "Simulated site" : run ? "Campus demo" : "Public preset";
  const scheduled = reading?.approved_schedules ?? [];
  const capacity = reading?.supply_allocations ?? [];
  const changes = scheduled.length + capacity.length;
  return <div className={`earth ${styles.workspace}`}>
    <WorkspaceNav source={source} owner={owner} signedIn={!!token} />
    <main id="main-content" className={styles.overview}>
      <header className={styles.context}>
        {picker}
        {reading && <>
          <span>{reading.name} · {description}</span>
          <time dateTime={reading.virtual_ts}>{stamp.format(Date.parse(reading.virtual_ts))} IST</time>
          <span className={styles.status} data-active={!error && run?.running !== false}>
            {error ? "Last reading" : run?.running === false ? "Paused" : "Live"}{run && ` · ${run.speed}×`}
          </span>
        </>}
      </header>
      <div className={styles.title}>
        <h1>Overview</h1>
        {reading && <details className={styles.period}>
          <summary><Calendar size={20} />Today<ChevronDown size={18}/></summary>
          <div>
            <Link href={`/workspace/twin?view=history&source=${source}`}>Explore history</Link>
            <Link href={`/workspace/twin?view=forecast&source=${source}`}>Next 24 hours</Link>
          </div>
        </details>}
      </div>
      {siteError && <p role="alert">Could not load your account site. {siteError}</p>}
      {error && <p role="alert">{error} Retrying automatically. {reading && "Showing the last reading."}</p>}
      {!reading && !error && <p role="status">Loading simulated readings…</p>}
      {reading && <>
        <div className={styles.banner} data-alert={!!latest}>
          {latest ? <TriangleAlert /> : run ? <CircleCheck /> : <Info />}
          <span>{latest ? <><strong>{latest.room_name}</strong> · {kind(latest)}</> : run ?
            "No recent meter alerts." : sector === "session" ? "Showing the campus preset. Start a run to simulate events." : `${reading.name} · Public simulation preset`}</span>
          <Link className="action primary" href={action}>{latest ? "Investigate" : run ? "Live twin" : "Open lab"}<ArrowRight size={18}/></Link>
        </div>
        <Metrics totals={reading.totals} />
        <div className={styles.evidence}>
          <DemandChart key={source + (run?.id ?? "")} data={reading} source={source} token={token} />
          <div className={styles.alerts}>
            <h2>Recent alerts</h2>
            {alerts.length ? alerts.slice(0, 5).map(alert =>
              <Link key={alert.id} href={investigations + "&alert=" + encodeURIComponent(alert.id)}>
                <TriangleAlert size={22}/>
                <strong>{alert.room_name}</strong><time>{time.format(Date.parse(alert.detected_ts))} IST</time>
                <small>{kind(alert)}{(alert.occurrence_count ?? 0) > 1 && ` · ${alert.occurrence_count} occurrences`} · {number.format(alert.observed_avg_kw)} kW over {alert.duration_min} min</small>
              </Link>) : <p>{run ? "No alerts detected in this run." : "Meter alerts are available during a site or campus run."}</p>}
            {run && <Link href={investigations}>View investigations <ArrowRight size={16}/></Link>}
          </div>
        </div>
        <div className={styles.lower}>
          <Link className={styles.illustration} href={twin} aria-label="Open live room twin">
            <img src={picture.src} alt="" />
          </Link>
          <div className={styles.readings}>
            <h2>Room readings</h2>
            <table>
              <thead><tr><th>Room</th><th>Load (kW)</th><th>Today (kWh)</th></tr></thead>
              <tbody>{reading.rooms.map(room => <tr key={room.id}>
                <th scope="row">{room.name}</th>
                <td>{number.format(room.power_kw)}</td><td>{number.format(room.energy_today_kwh)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className={styles.plans}>
            <h2>Approved changes</h2>
            {!changes && <p>No approved changes for this {run ? "run" : "preset"}.</p>}
            {scheduled.map(item => <div key={item.id}>
              <strong><CircleCheck size={19}/> {item.room_name}{item.destination_name && " → " + item.destination_name} · {item.status}</strong>
              <small>{stamp.format(item.start * 1000)} – {stamp.format(item.end * 1000)} moved to {stamp.format((item.start + item.delay) * 1000)} – {stamp.format((item.end + item.delay) * 1000)} IST</small>
            </div>)}
            {capacity.map(plan => <div key={plan.id}>
              <strong><CircleCheck size={19}/> Capacity limit · {number.format(plan.capacity_kw)} kW</strong>
              <small>{stamp.format(plan.start * 1000)} – {stamp.format(plan.end * 1000)} IST · planned peak {number.format(plan.peak_kw)} kW · {plan.work_minutes} flexible activity-minutes</small>
            </div>)}
            <div className={styles.next}>
              <strong>Next action</strong>
              <Link href={latest ? action : site ? "/workspace/optimization" : owner ? "/workspace/settings" : "/setup"}>
                {latest ? `Review ${latest.room_name} demand` : site ? "Review optimization options" : owner ? "Edit site settings" : "Set up your site"} <ArrowRight size={16}/>
              </Link>
            </div>
          </div>
        </div>
        <footer className={styles.footer}>
          <span>Demo tariff <b>₹{number.format(reading.rate_inr_per_kwh)}/kWh</b></span>
          <details>
            <summary>Simulated data <Info size={16}/></summary>
            <p>{reading.location && reading.location + " · "}{description}{run && " · Run " + run.id}</p>
            <Link href={owner ? "/workspace/settings" : "/setup"}>{owner ? "Edit site settings" : "Set up your site"}</Link>
          </details>
        </footer>
      </>}
    </main>
  </div>;
}
