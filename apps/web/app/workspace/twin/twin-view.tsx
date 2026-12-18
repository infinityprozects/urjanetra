"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useComparisons, type Comparison } from "../use-comparisons";

const ClassroomScene = dynamic(() => import("./classroom-scene"), {
  ssr: false,
  loading: () => <p className="twin-canvas twin-fallback">Loading classroom model…</p>,
});

const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" });
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

function RoomPanel({ label, kw, threshold, angle }: { label: string; kw: number; threshold: number; angle: number }) {
  const above = kw > threshold;
  return (
    <section className="twin-panel">
      <header>
        <h3>{label}</h3>
        <span className={above ? "load-high" : "load-normal"}>{above ? "Above threshold" : "Within threshold"}</span>
      </header>
      <ClassroomScene overThreshold={above} angle={angle} />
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
          <p>Illustrative room layout · {dateTime.format(new Date(comparison.starts_at))} to {time.format(new Date(comparison.ends_at))} IST</p>
        </div>
        <div className="twin-orbit" role="group" aria-label="Rotate both classrooms">
          <button type="button" onClick={() => setAngle((value) => value - Math.PI / 8)}>Rotate left</button>
          <button type="button" onClick={() => setAngle((value) => value + Math.PI / 8)}>Rotate right</button>
        </div>
      </div>
      <div className="twin-grid">
        <RoomPanel label="Original run" kw={point.original_kw} threshold={comparison.threshold_kw} angle={angle} />
        <RoomPanel label="Corrected replay" kw={point.corrected_kw} threshold={comparison.threshold_kw} angle={angle} />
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

export default function TwinView({ comparisonId }: { comparisonId?: string }) {
  const { comparisons, error, retry } = useComparisons();
  const selected = comparisonId ? comparisons?.find((item) => item.id === comparisonId) : comparisons?.[0];
  return (
    <main id="main-content">
      <div className="page-heading">
        <div>
          <h1>3D Digital Twin</h1>
          <p>Compare the original and corrected classroom runs on one timeline.</p>
        </div>
        <Link className="button" href={{ pathname: "/workspace/optimization", query: selected ? { comparison: selected.id } : {} }}>Open Optimization</Link>
      </div>
      {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
      {!comparisons && !error && <p role="status">Loading saved comparisons…</p>}
      {comparisons && !selected && (
        <section>
          <h2>{comparisonId ? "Comparison unavailable" : "No applied corrections yet"}</h2>
          <p>{comparisonId ? "This comparison is unavailable in the current demo run." : "Apply a simulated correction from an investigation to compare the two runs here."}</p>
          {comparisonId && comparisons.length > 0
            ? <Link href="/workspace/twin">Show this run’s latest comparison</Link>
            : <Link href="/workspace/investigations">Open Investigations</Link>}
        </section>
      )}
      {selected && <Replay key={selected.id} comparison={selected} />}
    </main>
  );
}
