"use client";

import { Component, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { Edges, OrbitControls } from "@react-three/drei";

import LayoutScene from "./layout-scene";
import type { Equipment, Footprint } from "../../setup/site-config";

type MeterRoom = { scheduled?: boolean; equipment?: Equipment[]; footprint?: Footprint; id: string; name: string; power_kw: number; energy_today_kwh?: number };
const format = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const fallback = <p>3D rendering is unavailable. Select a room below to inspect its meter.</p>;

class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? fallback : this.props.children; }
}

export default function RoomMap({ rooms, forecast = false, interval = false, scaleKw, inspected, onInspect, building, onBuilding, markers = {} }: { markers?: Record<string,string>; building?: boolean; onBuilding?: (value: boolean) => void; interval?: boolean; inspected?: string; onInspect?: (id: string) => void; rooms: MeterRoom[]; forecast?: boolean; scaleKw?: number }) {
  const [localId, setLocalId] = useState("");
  const [localBuilding, setLocalBuilding] = useState(false);
  const whole = building ?? localBuilding;
  const selectedId = inspected ?? localId;
  const setSelectedId = onInspect ?? setLocalId;
  const [angle, setAngle] = useState(Math.PI / 5);
  const selected = rooms.find(room => room.id === selectedId) ?? rooms[0];
  if (!selected) return <p>No rooms in this snapshot.</p>;
  const columns = Math.ceil(Math.sqrt(rooms.length));
  const rows = Math.ceil(rooms.length / columns);
  const peak = scaleKw ?? Math.max(...rooms.map(room => room.power_kw));
  const distance = columns * 4;
  const placed = rooms.flatMap(r => r.footprint ? [{ id: r.id, name: r.name, footprint: r.footprint }] : []);
  const colors = Object.fromEntries(rooms.map(r => [r.id, `hsl(${155 - 130 * (peak ? r.power_kw / peak : 0)}, 66%, 43%)`]));
  return (
    <section aria-label="Room demand map">
      {placed.length ? <>
        <label>Map level <select value={whole ? "building" : "floor"} onChange={e => (onBuilding ?? setLocalBuilding)(e.target.value === "building")}><option value="floor">Selected floor</option><option value="building">Whole building</option></select></label>
        {selected.footprint || whole ? <>
          <p>{whole ? "Whole building" : `Floor ${selected.footprint?.floor}`} · Saved room layout. Warmer colors indicate higher relative demand.</p>
          <LayoutScene rooms={whole ? placed : placed.filter(r => r.footprint.floor === selected.footprint?.floor)} selected={selected.id} colors={colors} markers={markers} angle={angle} onSelect={setSelectedId} />
          <button onClick={() => setAngle(angle - Math.PI / 8)}>Rotate left</button>{" "}
          <button onClick={() => setAngle(angle + Math.PI / 8)}>Rotate right</button>
        </> : <p>This room has no saved placement.</p>}
      </> : <>
      <p>Schematic layout. Taller, warmer blocks indicate higher demand relative to {interval ? "the largest room load across both schedules" : forecast ? "the largest room forecast across all 24 hours" : "the busiest room at this timestamp"}.</p>
      <div className="twin-canvas">
        <MapBoundary>
          <Canvas key={columns} camera={{ position: [distance, distance, distance], fov: 40 }} frameloop="demand" dpr={[1, 1.5]} fallback={fallback}>
            <ambientLight intensity={1.5} />
            <directionalLight position={[5, 10, 6]} intensity={2} />
            {rooms.map((room, index) => {
              const share = peak > 0 ? room.power_kw / peak : 0;
              const height = 0.25 + 1.8 * share;
              const x = (index % columns - (columns - 1) / 2) * 3;
              const z = (Math.floor(index / columns) - (rows - 1) / 2) * 3;
              return (
                <mesh key={room.id} position={[x, height / 2, z]} onClick={event => { event.stopPropagation(); setSelectedId(room.id); }}>
                  <boxGeometry args={[2.7, height, 2.7]} />
                  <meshStandardMaterial color={`hsl(${155 - 130 * share}, 66%, 43%)`} />
                  <Edges color={markers[room.id] ?? (room.id === selected.id ? "white" : "#263847")} />
                </mesh>
              );
            })}
            <OrbitControls makeDefault target={[0, 0.5, 0]} maxPolarAngle={Math.PI / 2} />
          </Canvas>
        </MapBoundary>
      </div>
      </>}
      <label>Inspect room <select value={selected.id} onChange={event => setSelectedId(event.target.value)}>
        {rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
      </select></label>
      <p>{selected.name} · {format.format(selected.power_kw)} kW {interval ? "simulated at selected interval" : forecast ? "forecast hourly average" : <>now · {format.format(selected.energy_today_kwh ?? 0)} kWh today</>}</p>
      {selected.scheduled !== undefined && <p>{selected.scheduled ? "Scheduled operating window" : "Outside scheduled operating hours"}</p>}
      {!interval && selected.equipment?.length ? <details><summary>{selected.name} equipment</summary><ul>{selected.equipment.map((e,i) => <li key={i}>{e.name} · {e.standby_kw} kW standby + {e.additional_kw} kW operating load</li>)}</ul></details> : null}
    </section>
  );
}
