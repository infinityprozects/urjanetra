import { BookOpen, ChevronRight, DoorOpen, FlaskConical, GraduationCap, Pencil, Plus, Upload } from "lucide-react";
import { useState } from "react";
import LayoutEditor from "../workspace/settings/layout-editor";
import { FloorPlan } from "./floor-plan";
import { newRoom, RoomFields } from "./site-fields";
import type { Site, SiteRoom, Presets } from "./site-config";
import styles from "./setup.module.css";

function roomIcon(name: string) {
  if (/lab/i.test(name)) return FlaskConical;
  if (/class/i.test(name)) return GraduationCap;
  if (/library/i.test(name)) return BookOpen;
  return DoorOpen;
}

export default function Rooms({ site, presets, busy, onChange }: {
  site: Site; presets: Presets; busy: boolean; onChange: (rooms: SiteRoom[]) => void;
}) {
  const [id, setId] = useState(site.rooms[0].id);
  const [editor, setEditor] = useState<"layout" | "blueprint" | null>(null);
  const room = site.rooms.find(item => item.id === id) ?? site.rooms[0];
  const floor = room.footprint?.floor ?? 1;
  const unplaced = site.rooms.every(item => !item.footprint);
  const columns = Math.ceil(Math.sqrt(site.rooms.length));
  const preview = site.rooms.flatMap((item, index) => {
    const footprint = unplaced ? {
      floor: 1, x: (index % columns) * 7, z: Math.floor(index / columns) * 5, width: 7, depth: 5,
    } : item.footprint;
    if (!footprint || footprint.floor !== floor || ![footprint.x, footprint.z, footprint.width, footprint.depth].every(Number.isFinite) ||
        footprint.width < 1 || footprint.depth < 1) return [];
    return [{ id: item.id, name: item.name || `Room ${index + 1}`, footprint }];
  });

  function addRoom() {
    const added = newRoom();
    onChange([...site.rooms, added]);
    setId(added.id);
  }

  return <div className={styles.rooms}>
    <div className={styles.list}>
      <h2>Rooms</h2>
      <select aria-label="Selected room" value={room.id} onChange={e => setId(e.target.value)} disabled={busy}>
        {site.rooms.map((item, i) => <option key={item.id} value={item.id}>{item.name || `Room ${i + 1}`}</option>)}
      </select>
      <div className={styles.choices}>
        {site.rooms.map((item, i) => {
          const Icon = roomIcon(item.name);
          return <button type="button" key={item.id} disabled={busy} aria-pressed={room.id === item.id}
            className={room.id === item.id ? "primary" : ""} onClick={() => setId(item.id)}>
            <Icon /><span>{item.name || `Room ${i + 1}`}</span><ChevronRight size={19}/>
          </button>;
        })}
      </div>
      <button type="button" className="outline" disabled={busy || site.rooms.length >= 16} onClick={addRoom}><Plus />Add room</button>
    </div>
    <RoomFields site={site} selected={room.id} presets={presets} busy={busy} onChange={onChange} />
    <div className={styles.preview}>
      <div className={styles.previewTitle}>
        <h2>Floor preview <span>(Floor {Number.isFinite(floor) ? floor : "–"})</span></h2>
        <small>{unplaced ? "Suggested layout" : "Live preview"}</small>
      </div>
      <FloorPlan showScale rooms={preview} selected={room.id} onSelect={setId} />
      {unplaced ? <button className={styles.usePlan} type="button" disabled={busy} onClick={() =>
        onChange(site.rooms.map((item, i) => ({ ...item, footprint: preview[i].footprint })))}>
        Use suggested layout
      </button> : !room.footprint && <p>This room has no placement yet.</p>}
      <div className={styles.tools}>
        <button type="button" className="outline" disabled={busy} aria-expanded={editor === "layout"}
          onClick={() => setEditor(editor === "layout" ? null : "layout")}><Pencil size={18}/>Edit floor layout</button>
        <button type="button" className="outline" disabled={busy} aria-expanded={editor === "blueprint"}
          onClick={() => setEditor(editor === "blueprint" ? null : "blueprint")}><Upload size={18}/>Upload blueprint</button>
      </div>
      {editor && <LayoutEditor rooms={site.rooms} busy={busy} onChange={onChange}
        selection={{ id: room.id, select: setId, mode: editor }} />}
    </div>
  </div>;
}
