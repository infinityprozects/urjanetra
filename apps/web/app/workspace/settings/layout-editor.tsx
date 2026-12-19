import BlueprintEditor, { SavedOutline } from "./blueprint-editor";
import { useAccount } from "../../auth/account";
import { useState } from "react";
import { FloorPlan } from "../../setup/floor-plan";
import type { SiteRoom, Footprint } from "../../setup/site-config";

const fields = [
  ["floor", "Floor", 1, 99], ["x", "X (m)", 0, 200], ["z", "Z (m)", 0, 200],
  ["width", "Width (m)", 1, 100], ["depth", "Depth (m)", 1, 100],
] as const;

export default function LayoutEditor({ rooms, busy, onChange, selection }: {
  selection?: { id: string; select: (id: string) => void; mode: "layout" | "blueprint" };
  rooms: SiteRoom[]; busy: boolean; onChange: (rooms: SiteRoom[]) => void;
}) {
  const {session}=useAccount();
  const [localId, setLocalId] = useState("");
  const id = selection?.id ?? localId;
  const select = selection?.select ?? setLocalId;
  const room = rooms.find(r => r.id === id) ?? rooms[0];
  if (!room) return null;
  const placed = rooms.flatMap(r => r.footprint ? [{ id: r.id, name: r.name, footprint: r.footprint }] : []);
  const current = room.footprint;
  const floor = current?.floor ?? 1;
  function position(footprint?: Footprint) {
    onChange(rooms.map(r => r.id === room.id ? { ...r, footprint } : r));
  }
  function place() {
    const onFloor = placed.filter(r => r.footprint.floor === 1);
    const edge = Math.max(0, ...onFloor.map(r => r.footprint.x + r.footprint.width));
    const nextFloor = Array.from({ length: 99 }, (_, i) => i + 1).find(level => placed.every(r => r.footprint.floor !== level)) ?? 1;
    position({ floor: edge <= 200 ? 1 : nextFloor, x: edge <= 200 ? edge : 0, z: 0, width: 6, depth: 4 });
  }
  if (selection?.mode === "blueprint") {
    return session ? <fieldset disabled={busy}><BlueprintEditor rooms={rooms} token={session.access_token}
      selectedRoom={room} change={(id, footprint) => {
        onChange(rooms.map(item => item.id === id ? { ...item, footprint } : item));
        select(id);
      }} /></fieldset> : <p>Checking sign-in…</p>;
  }
  return <fieldset id="floor-layout" disabled={busy}>
    <legend>Floor layout</legend>
    <p>Place existing rooms on a numbered floor. X and Z locate the top-left corner on a one-metre grid.</p>
    {!selection && <label>Layout room <select value={room.id} onChange={e => select(e.target.value)}>
      {rooms.map(r => <option key={r.id} value={r.id}>{r.name} · {r.footprint ? `floor ${r.footprint.floor}` : "unplaced"}</option>)}
    </select></label>}
    {current ? <div className="setup-fields">{fields.map(([key, label, min, max]) =>
      <label key={key}>{label}<input type="number" required min={min} max={max} step={1} value={Number.isFinite(current[key]) ? current[key] : ""}
        onChange={e => position({ ...current, [key]: e.target.valueAsNumber })} /></label>)}
      <button type="button" onClick={() => position(undefined)}>Remove placement</button>
    </div> : <button type="button" onClick={place}>Place room</button>}
    {current && <SavedOutline key={room.id+JSON.stringify(current)} value={current} apply={position}/>}
    {!selection && session && <BlueprintEditor rooms={rooms} token={session.access_token} change={(id,f)=>{onChange(rooms.map(r=>r.id===id?{...r,footprint:f}:r));select(id);}}/>}
    {!selection && <FloorPlan rooms={placed.filter(r => r.footprint.floor === floor && fields.every(([key,,min,max]) => Number.isInteger(r.footprint[key]) && r.footprint[key] >= min && r.footprint[key] <= max))}
      selected={room.id} onSelect={select} />}
  </fieldset>;
}
