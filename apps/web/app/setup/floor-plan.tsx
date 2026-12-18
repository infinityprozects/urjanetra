import type { PlacedRoom } from "./site-config";

export function planBounds(rooms: PlacedRoom[]) {
  const left = Math.min(...rooms.map(r => r.footprint.x));
  const top = Math.min(...rooms.map(r => r.footprint.z));
  const width = Math.max(...rooms.map(r => r.footprint.x + r.footprint.width)) - left;
  const depth = Math.max(...rooms.map(r => r.footprint.z + r.footprint.depth)) - top;
  return { left, top, width, depth };
}

export function FloorPlan({ rooms, selected, onSelect }: {
  rooms: PlacedRoom[]; selected: string; onSelect: (id: string) => void;
}) {
  if (!rooms.length) return null;
  const { left, top, width, depth } = planBounds(rooms);
  return <svg aria-label="Floor plan in metres" role="img" viewBox={`${left - 1} ${top - 1} ${width + 2} ${depth + 2}`}
    style={{ width: "100%", height: 240, background: "#102029" }}>
    {rooms.map(({ id, name, footprint: f }) => <g key={id} onClick={() => onSelect(id)} style={{ cursor: "pointer" }}>
      <title>{name} · {f.width} × {f.depth} m</title>
      {f.polygon ? <polygon points={f.polygon.map(([x,z])=>[f.x+x*f.width,f.z+z*f.depth].join(",")).join(" ")} fill={id === selected ? "#246451" : "#304353"} stroke="#91a7b6" strokeWidth=".1" /> : <rect x={f.x} y={f.z} width={f.width} height={f.depth} fill={id === selected ? "#246451" : "#304353"}
        stroke={id === selected ? "#8ce8bd" : "#91a7b6"} strokeWidth=".1" />}
      <text x={f.x + f.width / 2} y={f.z + f.depth / 2} textAnchor="middle" dominantBaseline="middle"
        fill="white" fontSize={Math.min(1, f.width / (name.length * .6 + 1), f.depth * .45)}>{name}</text>
    </g>)}
  </svg>;
}
