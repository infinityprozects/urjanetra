"use client";

import Link from "next/link";
import { useAccountability } from "../use-accountability";

const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" });

export default function VerifiedSavings() {
  const { tasks, error, reload } = useAccountability();
  return (
    <section id="verified-savings" aria-labelledby="savings-title">
      <h2 id="savings-title">Verified savings &amp; accountability</h2>
      <p>Savings compare matched simulated readings. They use the tariff saved with each replay and are shown separately from the monthly bill.</p>
      {error && <p role="alert">{error} <button onClick={reload}>Retry</button></p>}
      {!tasks && !error && <p role="status">Loading corrective tasks…</p>}
      {tasks?.length === 0 && <p>No corrective tasks on this run. <Link href="/workspace/investigations">Open Investigations</Link> to assign one.</p>}
      {tasks && tasks.length > 0 && (
        <table>
          <caption>Classroom corrective tasks and simulated savings</caption>
          <thead><tr><th scope="col">Assignee and status</th><th scope="col">Comparison window</th><th scope="col">Energy avoided</th><th scope="col">Cost avoided</th><th scope="col">Evidence</th></tr></thead>
          <tbody>{tasks.map((task) => {
            const evidence = task.evidence;
            return (
              <tr key={task.id}>
                <th scope="row">{task.assignee}<br /><small>{task.status === "in_progress" ? "In progress" : task.status === "completed" ? "Completed" : "Assigned"}</small></th>
                {evidence ? (
                  <>
                    <td>{dateTime.format(new Date(evidence.starts_at))}–{time.format(new Date(evidence.ends_at))} IST</td>
                    <td>{number.format(evidence.avoided_kwh)} kWh</td>
                    <td>₹{number.format(evidence.avoided_inr)}<br /><small>₹{number.format(evidence.rate_inr_per_kwh)}/kWh</small></td>
                    <td><Link href={{ pathname: "/workspace/optimization", query: { comparison: evidence.id } }}>Matched replay</Link></td>
                  </>
                ) : <td colSpan={4}><Link href={{ pathname: "/workspace/investigations", query: { alert: task.alert_id } }}>Open investigation</Link> · Replay evidence pending</td>}
              </tr>
            );
          })}</tbody>
        </table>
      )}
    </section>
  );
}
