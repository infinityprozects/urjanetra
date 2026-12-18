import type { Equipment, Presets, Site, SiteRoom } from "./site-config";

const newDevice = (): Equipment => ({ name: "", standby_kw: 0, additional_kw: 0 });

export function SiteDetails({ site, onChange, disabled }: {
  site: Site; onChange: (update: Partial<Site>) => void; disabled?: boolean;
}) {
  return (
    <div className="setup-fields">
      <label>Site name<input required maxLength={80} disabled={disabled} value={site.name} onChange={(event) => onChange({ name: event.target.value })} /></label>
      <label>Location<input required maxLength={80} disabled={disabled} value={site.location} onChange={(event) => onChange({ location: event.target.value })} /></label>
    </div>
  );
}

export function RoomFields({ site, presets, busy, onChange }: {
  site: Site; presets: Presets; busy: boolean; onChange: (rooms: SiteRoom[]) => void;
}) {
  function changeRoom(index: number, update: Partial<SiteRoom>) {
    onChange(site.rooms.map((room, i) => i === index ? { ...room, ...update } : room));
  }

  return (
    <>
      {site.rooms.map((room, index) => {
        const schedule = presets[site.sector].rooms.find((item) => item.schedule_from === room.schedule_from);
        return (
          <fieldset className="setup-room" key={room.id} disabled={busy}>
            <legend>{room.name.trim() || `Room ${index + 1}`}</legend>
            <div className="setup-fields">
              <label>Room name<input required maxLength={80} value={room.name} onChange={(event) => changeRoom(index, { name: event.target.value })} /></label>
              <label>Operating schedule<select value={room.operating_windows ? "custom" : room.schedule_from ?? ""} onChange={(event) => {
                const choice = event.target.value;
                changeRoom(index, choice === "custom" ? { operating_windows: [["09:00", "17:00"]] } : { schedule_from: choice || null, operating_windows: null });
              }}>
                <option value="">Combined sector hours</option>
                <option value="custom">Custom hours (IST)</option>
                {presets[site.sector].rooms.map((item) => <option key={item.schedule_from} value={item.schedule_from ?? ""}>{item.name} · {item.schedule_label}</option>)}
              </select></label>
            </div>
            {room.operating_windows && (
              <div>
                <p>Use five-minute IST boundaries. Use 24:00 for the end of a day.</p>
                {room.operating_windows.map(([start, end], row) => (
                  <div className="setup-equipment" key={row}>
                    <label>Start (HH:MM)<input required size={6} maxLength={5} value={start} onChange={(event) => changeRoom(index, {
                      operating_windows: room.operating_windows?.map((window, i) => i === row ? [event.target.value, end] : window),
                    })} /></label>
                    <label>End (HH:MM)<input required size={6} maxLength={5} value={end} onChange={(event) => changeRoom(index, {
                      operating_windows: room.operating_windows?.map((window, i) => i === row ? [start, event.target.value] : window),
                    })} /></label>
                    <button type="button" onClick={() => changeRoom(index, { operating_windows: room.operating_windows?.filter((_, i) => i !== row) })}>Remove window</button>
                  </div>
                ))}
                <button type="button" disabled={room.operating_windows.length >= 8} onClick={() => changeRoom(index, {
                  operating_windows: [...(room.operating_windows ?? []), ["09:00", "17:00"]],
                })}>Add time window</button>
              </div>
            )}
            {room.equipment.map((device, i) => (
              <div className="setup-equipment" key={i}>
                <label>Equipment group<input required maxLength={80} value={device.name} onChange={(event) => {
                  const name = event.target.value;
                  changeRoom(index, { equipment: room.equipment.map((item, d) => d === i ? { ...item, name } : item) });
                }} /></label>
                {(["standby_kw", "additional_kw"] as const).map((field) => (
                  <label key={field}>{field === "standby_kw" ? "Standby (kW)" : "Additional (kW)"}
                    <input type="number" min="0" max={field === "additional_kw" && !room.operating_windows && schedule?.schedule_label === "Standby only" ? 0 : 1000} step="0.001" required value={device[field]}
                      onChange={(event) => { const value = Number(event.target.value); changeRoom(index, { equipment: room.equipment.map((item, d) => d === i ? { ...item, [field]: value } : item) }); }} />
                  </label>
                ))}
                <button type="button" aria-label={`Remove equipment ${device.name || i + 1} from ${room.name}`} onClick={() => changeRoom(index, { equipment: room.equipment.filter((_, d) => d !== i) })}>Remove</button>
              </div>
            ))}
            <div className="twin-orbit">
              <button type="button" disabled={room.equipment.length >= 16} onClick={() => changeRoom(index, { equipment: [...room.equipment, newDevice()] })}>Add equipment</button>
              <button type="button" disabled={site.rooms.length <= 1} onClick={() => onChange(site.rooms.filter((_, i) => i !== index))}>Remove room</button>
            </div>
          </fieldset>
        );
      })}
      <button type="button" disabled={busy || site.rooms.length >= 16} onClick={() => onChange([...site.rooms, {
        id: crypto.randomUUID(), name: "", schedule_from: null, equipment: [newDevice()],
      }])}>Add room</button>
    </>
  );
}
