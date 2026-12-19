"use client";

import { useState } from "react";
import BuildingStage from "./building-stage";
import { placeTwinRooms, twinThemes, type TwinMode } from "./twin-layout";
import type { Footprint } from "../../setup/site-config";

type MeterRoom = { footprint?: Footprint; id: string; name: string; power_kw: number };
const format = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export default function RoomMap({ rooms, mode, source, scaleKw, inspected, onInspect, building, onBuilding, markers }: {
  rooms: MeterRoom[];
  mode: Exclude<TwinMode, "live">;
  source: string;
  scaleKw: number;
  inspected?: string;
  onInspect?: (id: string) => void;
  building?: boolean;
  onBuilding?: (value: boolean) => void;
  markers?: Record<string, string>;
}) {
  const [localId, setLocalId] = useState("");
  const [localBuilding, setLocalBuilding] = useState(true);
  const placed = placeTwinRooms(rooms, source);
  const whole = building ?? localBuilding;
  const selected = placed.find(room => room.id === (inspected ?? localId)) ?? placed[0];
  const select = onInspect ?? setLocalId;
  if (!selected) return <p>No rooms in this snapshot.</p>;
  const visible = placed.flatMap(room => room.footprint && (whole || room.footprint.floor === selected.footprint?.floor)
    ? [{ ...room, footprint: room.footprint, kw: room.power_kw }] : []);
  return <section className="twin-mode-map" aria-label={twinThemes[mode].label + " room demand map"}>
    <p className="twin-legend">{twinThemes[mode].legend}</p>
    <div className="twin-map-controls">
      <label>Map level <select value={whole ? "building" : "floor"} onChange={e => (onBuilding ?? setLocalBuilding)(e.target.value === "building")}>
        <option value="building">Whole building</option><option value="floor">Selected floor</option>
      </select></label>
      <label>Inspect room <select value={selected.id} onChange={e => select(e.target.value)}>
        {placed.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
      </select></label>
    </div>
    <BuildingStage rooms={visible} selected={selected.id} choose={select} mode={mode} scaleKw={scaleKw} markers={markers} />
    <p>{selected.name} · {format.format(selected.power_kw)} kW {mode === "history" ? "at selected interval" : "projected hourly average"}</p>
    {!selected.footprint && <p>This room has no saved placement.</p>}
  </section>;
}
