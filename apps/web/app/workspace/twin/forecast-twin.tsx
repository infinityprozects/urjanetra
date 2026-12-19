"use client";

import ModeNav from "./mode-nav";
import HourPlayer from "./hour-player";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../../auth/account";
import type { Footprint } from "../../setup/site-config";

const RoomMap = dynamic(() => import("./room-map"), { ssr: false });
const timestamp = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
type Hour = { starts_at: string; ends_at: string; total_kw: number; rooms_kw: Record<string, number> };
export type Forecast = {
  site_name: string; virtual_ts: string; hours: Hour[]; test_hours: number;
  rooms: { id: string; name: string; footprint?: Footprint; mae_kw: number; baseline_mae_kw: number }[];
};

export default function ForecastTwin({ source }: { source: string }) {
  const { session, error } = useAccount();
  if (source === "site" && !session) {
    return <main id="main-content"><h1>Room demand forecast</h1>{error ? <p role="alert">{error}</p>
      : session === undefined ? <p>Checking sign-in…</p> : <Link href="/auth">Sign in to open your site forecast</Link>}</main>;
  }
  return <ForecastView key={source === "site" ? session?.user.id : source} source={source}
    token={source === "site" ? session?.access_token : undefined} />;
}

function ForecastView({ source, token }: { source: string; token?: string }) {
  const [data, setData] = useState<Forecast>();
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      setError("");
      setData(undefined);
      const endpoint = source === "site" ? "/api/site/run" : source === "session" ? "/api/demo/run" : `/api/demo/${source}`;
      try {
        const response = await fetch(endpoint + "?view=room-forecast", {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined, signal: abort.signal, cache: "no-store",
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message ?? "Could not load room forecasts.");
        if (!abort.signal.aborted) { setIndex(0); setData(body); }
      } catch (failure) {
        if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : "Forecast unavailable.");
      }
    }
    void load();
    return () => abort.abort();
  }, [source, token, refresh]);
  const hour = data?.hours[index];
  const peak = data ? data.hours.reduce((best, h) => h.total_kw > best.total_kw ? h : best) : undefined;
  const hotspot = hour && data?.rooms.reduce<string | undefined>((best, room) =>
    !best || hour.rooms_kw[room.id] > hour.rooms_kw[best] ? room.id : best, undefined);
  const label = (h: Hour) => timestamp.format(new Date(h.starts_at)) + " IST";
  return <main id="main-content">
    <h1>Room demand forecast</h1>
    <ModeNav mode="forecast" source={source}/>
    {error && <p role="alert">{error} <button onClick={() => setRefresh(refresh + 1)}>Retry</button></p>}
    {!data && !error && <p role="status">Calculating the next 24 full hours…</p>}
    {data && hour && peak && <section>
      <h2>{data.site_name}</h2>
      {source === "site" && <Link className="button" href="/workspace/twin?view=optimized">Compare a proposed schedule</Link>}
      <p>Forecast from {timestamp.format(new Date(data.virtual_ts))} IST. Based on synthetic room history reconstructed with the current equipment and schedules. Assumes normal operation throughout.</p>
      <button onClick={() => setRefresh(refresh + 1)}>Update from current clock</button>
      <p>Expected site peak: {number.format(peak.total_kw)} kW at {label(peak)}.{" "}
        <button onClick={() => setIndex(data.hours.indexOf(peak))}>Show peak hour</button></p>
      <HourPlayer label="Forecast hour" count={data.hours.length} index={index} select={setIndex} time={label(hour)} />
      <p>{label(hour)} · Hour {index + 1} of {data.hours.length} · Site average {number.format(hour.total_kw)} kW</p>
      <RoomMap mode="forecast" source={source} markers={hotspot ? { [hotspot]: "#803bd1" } : undefined} scaleKw={Math.max(...data.hours.flatMap(h => Object.values(h.rooms_kw)))}
        rooms={data.rooms.map(room => ({ ...room, power_kw: hour.rooms_kw[room.id] }))} />
      <table><caption>Selected hour and forecast accuracy on {data.test_hours} held-out synthetic hours</caption>
        <thead><tr><th scope="col">Room</th><th scope="col">Forecast (kW)</th><th scope="col">Mean absolute error (kW)</th><th scope="col">Same hour last week error (kW)</th></tr></thead>
        <tbody>{data.rooms.map(r => <tr key={r.id}><th scope="row">{r.name}</th><td>{number.format(hour.rooms_kw[r.id])}</td>
          <td>{number.format(r.mae_kw)}</td><td>{number.format(r.baseline_mae_kw)}</td></tr>)}</tbody>
      </table>
    </section>}
  </main>;
}
