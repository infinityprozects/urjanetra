"use client";

import Link from "next/link";
import { useState } from "react";
import { useAccountability } from "../use-accountability";

export default function CorrectiveTask({ alertId, comparisonId }: { alertId: string; comparisonId?: string }) {
  const { tasks, error, reload } = useAccountability();
  const task = tasks?.find((item) => item.alert_id === alertId);
  const [assignee, setAssignee] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [awaitingStatus, setAwaitingStatus] = useState<string>();
  const pending = busy || Boolean(awaitingStatus && task?.status !== awaitingStatus && !error);

  async function change(action: "assign" | "start" | "complete") {
    if (pending) return;
    setBusy(true);
    setFailure("");
    try {
      const response = await fetch("/api/demo/run?view=accountability", {
        method: "POST",
        headers: { "X-Urja-Demo": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ action, alert_id: alertId, assignee: assignee.trim(), comparison_id: comparisonId }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      setAwaitingStatus(body.status);
      reload();
    } catch (problem) {
      setFailure(problem instanceof Error ? problem.message : "Could not update this task.");
      reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="corrective-task-title">
      <h3 id="corrective-task-title">Corrective task</h3>
      <p>Confirm the classroom is unoccupied and replay the window with the extra load switched off.</p>
      {error && <p role="alert">{error} <button onClick={reload}>Retry</button></p>}
      {failure && <p role="alert">{failure}</p>}
      {(!tasks && !error || pending) && <p role="status">Checking task status…</p>}
      {tasks && !task && !error && (
        <form className="forecast-limit-form" onSubmit={(event) => { event.preventDefault(); void change("assign"); }}>
          <label>Assignee name{" "}<input value={assignee} maxLength={80} required onChange={(event) => setAssignee(event.target.value)} disabled={pending} /></label>
          <button type="submit" disabled={pending || !assignee.trim()}>Assign task</button>
          <p>Assignment is a name in this demo run. It does not send a notification.</p>
        </form>
      )}
      {task && (
        <>
          <p><strong>{task.assignee}</strong> · {task.status === "in_progress" ? "In progress" : task.status === "completed" ? "Completed" : "Assigned"}</p>
          {task.status === "assigned" && <button disabled={pending || Boolean(error)} onClick={() => void change("start")}>Mark in progress</button>}
          {task.status === "in_progress" && (
            comparisonId ? <button disabled={pending || Boolean(error)} onClick={() => void change("complete")}>Link saved replay and complete</button>
              : <p>Apply the simulated correction above to create replay evidence.</p>
          )}
          {task.status === "completed" && task.evidence && (
            <p><Link href={{ pathname: "/workspace/optimization", query: { comparison: task.evidence.id } }}>Open linked replay</Link>{" · "}
              <Link href="/workspace/billing#verified-savings">View simulated savings</Link></p>
          )}
        </>
      )}
    </section>
  );
}
