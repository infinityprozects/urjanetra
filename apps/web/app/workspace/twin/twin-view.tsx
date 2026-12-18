"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../../auth/account";
import { useComparisons, type Comparison } from "../use-comparisons";

const ClassroomScene = dynamic(() => import("./classroom-scene"), {
  ssr: false,
  loading: () => <p className="twin-canvas twin-fallback">Loading room model…</p>,
});

const LayoutScene = dynamic(() => import("./layout-scene"), { ssr: false });

const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" });
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

function RoomPanel({ label, kw, threshold, angle, furnished, comparison }: { comparison: Comparison; furnished: boolean; label: string; kw: number; threshold: number; angle: number }) {
  const above = kw > threshold;
  return (
    <section className="twin-panel">
      <header>
        <h3>{label}</h3>
        <span className={above ? "load-high" : "load-normal"}>{above ? "Above threshold" : "Within threshold"}</span>
      </header>
      {comparison.room_id && comparison.floor_rooms?.length
        ? <LayoutScene rooms={comparison.floor_rooms} selected={comparison.room_id} angle={angle}
            colors={{ [comparison.room_id]: above ? "#bd6b26" : "#21856a" }} />
        : <ClassroomScene furnished={furnished} overThreshold={above} angle={angle} />}
      <p className="twin-load">{number.format(kw)} <small>kW</small></p>
    </section>
  );
}

function Replay({ comparison }: { comparison: Comparison }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [angle, setAngle] = useState(Math.PI / 5);
  const readings = comparison.readings;
  const lastIndex = readings.length - 1;
  const point = readings[index];
  const end = readings[index + 1]?.starts_at ?? comparison.ends_at;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (index === lastIndex) setPlaying(false);
      else setIndex(index + 1);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [index, lastIndex, playing]);

  if (!point) return <p>No matched meter intervals are available for this comparison.</p>;

  function togglePlayback() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (index === lastIndex) setIndex(0);
    setPlaying(true);
  }

  return (
    <section className="twin-replay" aria-labelledby="classroom-title">
      <div className="page-heading">
        <div>
          <h2 id="classroom-title">{comparison.room_name}</h2>
          <p>{comparison.floor_rooms?.length ? `Recorded floor ${comparison.floor_rooms[0].footprint.floor} layout · Gray rooms have no replay readings` : "Illustrative room layout"} · {dateTime.format(new Date(comparison.starts_at))} to {time.format(new Date(comparison.ends_at))} IST</p>
        </div>
        <div className="twin-orbit" role="group" aria-label="Rotate both rooms">
          <button type="button" onClick={() => setAngle((value) => value - Math.PI / 8)}>Rotate left</button>
          <button type="button" onClick={() => setAngle((value) => value + Math.PI / 8)}>Rotate right</button>
        </div>
      </div>
      <div className="twin-grid">
        <RoomPanel comparison={comparison} furnished={!comparison.tariff} label="Original run" kw={point.original_kw} threshold={comparison.threshold_kw} angle={angle} />
        <RoomPanel comparison={comparison} furnished={!comparison.tariff} label="Corrected replay" kw={point.corrected_kw} threshold={comparison.threshold_kw} angle={angle} />
      </div>
      <p className="twin-legend">Amber means above the {number.format(comparison.threshold_kw)} kW alert threshold. Green means at or below it.</p>
      <div className="twin-timeline">
        <button type="button" disabled={lastIndex <= 0} onClick={togglePlayback}>{playing ? "Pause timeline" : "Play timeline"}</button>
        <div className="twin-scrub">
          <label htmlFor="twin-clock">Shared timeline</label>
          <input id="twin-clock" type="range" min={0} max={lastIndex} value={index} disabled={lastIndex <= 0}
            aria-valuetext={`Interval ${index + 1} of ${readings.length}, ${time.format(new Date(point.starts_at))} IST`}
            onChange={(event) => { setPlaying(false); setIndex(event.target.valueAsNumber); }} />
          <p>Interval {index + 1} of {readings.length} · {time.format(new Date(point.starts_at))}–{time.format(new Date(end))} IST</p>
        </div>
      </div>
      <details>
        <summary>View all meter readings</summary>
        <table>
          <caption>Matched meter intervals</caption>
          <thead><tr><th scope="col">Interval start (IST)</th><th scope="col">Original (kW)</th><th scope="col">Corrected (kW)</th></tr></thead>
          <tbody>{readings.map((reading) => (
            <tr key={reading.starts_at}><th scope="row">{time.format(new Date(reading.starts_at))}</th><td>{number.format(reading.original_kw)}</td><td>{number.format(reading.corrected_kw)}</td></tr>
          ))}</tbody>
        </table>
      </details>
    </section>
  );
}

export default function TwinView({ comparisonId, scope }: { comparisonId?: string; scope: "demo" | "site" }) {
  const { session, error } = useAccount();
  if (scope === "site" && !session) {
    return <main id="main-content"><h1>3D Digital Twin</h1>{session === undefined && !error
      ? <p role="status">Checking sign-in…</p>
      : <Link href="/auth">Sign in to open site replays</Link>}</main>;
  }
  const identity = scope === "site" ? session : null;
  return <SavedTwin key={identity?.user.id ?? "demo"} comparisonId={comparisonId} accessToken={identity?.access_token} />;
}

function SavedTwin({ comparisonId, accessToken }: { comparisonId?: string; accessToken?: string }) {
  const scope = accessToken ? "site" : "demo";
  const { comparisons, error, retry } = useComparisons(accessToken, comparisonId);
  const selected = comparisonId ? comparisons?.find((item) => item.id === comparisonId) : comparisons?.[0];
  return (
    <main id="main-content">
      <div className="page-heading">
        <div>
          <h1>3D Digital Twin</h1>
          <p>Compare the original and corrected room readings on one timeline.</p>
        </div>
        <Link className="button" href={{ pathname: "/workspace/optimization", query: selected ? { scope, comparison: selected.id } : { scope } }}>Open Optimization</Link>
      </div>
      {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
      {!comparisons && !error && <p role="status">Loading saved comparisons…</p>}
      {comparisons && !selected && (
        <section>
          <h2>{comparisonId ? "Comparison unavailable" : "No applied corrections yet"}</h2>
          <p>{comparisonId ? "This comparison is unavailable in the current run." : "Apply a simulated correction from an investigation to compare the two runs here."}</p>
          {comparisonId && comparisons.length > 0
            ? <Link href={`/workspace/twin?view=replay&scope=${scope}`}>Show this run’s latest comparison</Link>
            : <Link href={`/workspace/investigations?scope=${scope}`}>Open Investigations</Link>}
        </section>
      )}
      {selected && <Replay key={selected.id} comparison={selected} />}
    </main>
  );
}
