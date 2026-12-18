"use client";

import { useEffect, useState } from "react";

export default function HourPlayer({ index, select, label, time, count = 24 }: {
  index: number; select: (i: number) => void; label: string; time: string; count?: number;
}) {
  const [playing, play] = useState(false);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!playing) return;
    if (index + 1 >= count) { play(false); return; }
    const timer = window.setTimeout(() => select(index + 1), 1000 / speed);
    return () => window.clearTimeout(timer);
  }, [count, index, playing, select, speed]);
  return <p><label>{label} <input type="range" min={0} max={count-1} value={index} aria-valuetext={time}
    onChange={e => { play(false); select(e.target.valueAsNumber); }} /></label>{" "}
    <button disabled={count < 2} onClick={() => { if (index === count-1) select(0); play(!playing); }}>{playing ? "Pause" : "Play"}</button>{" "}
    <label>Playback speed <select value={speed} onChange={e => setSpeed(Number(e.target.value))}>
      {[1,2,4].map(s => <option key={s} value={s}>{s}×</option>)}</select></label></p>;
}
