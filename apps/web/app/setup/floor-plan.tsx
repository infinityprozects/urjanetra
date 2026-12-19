import type { PlacedRoom } from "./site-config";

export function planBounds(rooms: PlacedRoom[]) {
  const left = Math.min(...rooms.map(r => r.footprint.x));
  const top = Math.min(...rooms.map(r => r.footprint.z));
  const width = Math.max(...rooms.map(r => r.footprint.x + r.footprint.width)) - left;
  const depth = Math.max(...rooms.map(r => r.footprint.z + r.footprint.depth)) - top;
  return { left, top, width, depth };
}

export function FloorPlan({ rooms, selected, onSelect, showScale }: {
  showScale?: boolean;
  rooms: PlacedRoom[]; selected: string; onSelect: (id: string) => void;
}) {
  if (!rooms.length) return null;
  const { left, top, width, depth } = planBounds(rooms);
  return <svg aria-label="Floor plan in metres" role="group" viewBox={`${left - 1} ${top - 1} ${width + 2} ${depth + 2}`}
    style={{ width: "100%", height: 240, background: "#102029" }}>
    {rooms.map(({ id, name, footprint: f }) => {
      const center = f.x + f.width / 2;
      const size = Math.min(showScale ? .6 : 1, f.width / (name.length * .6 + 1), f.depth * .4);
      return <g key={id} aria-label={`Select ${name} on floor plan`} role="button" tabIndex={0} aria-pressed={id === selected}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(id); }
      }} onClick={() => onSelect(id)} style={{ cursor: "pointer" }}>
      <title>{name} · {f.width} × {f.depth} m</title>
      {f.polygon ? <polygon points={f.polygon.map(([x,z])=>[f.x+x*f.width,f.z+z*f.depth].join(",")).join(" ")} fill={id === selected ? "#246451" : "#304353"} stroke="#91a7b6" strokeWidth=".1" /> : <rect x={f.x} y={f.z} width={f.width} height={f.depth} fill={id === selected ? "#246451" : "#304353"}
        stroke={id === selected ? "#8ce8bd" : "#91a7b6"} strokeWidth=".1" />}
      {showScale && !f.polygon && <path
        d={`M${f.x + .13} ${f.z + .13} h${f.width - .26} v${f.depth - .26} h-${f.width - .26} Z`}
        fill="none" stroke="#a79a8a" strokeWidth=".035" />}
      <text x={center} y={f.z + f.depth / 2 - (showScale ? size * .5 : 0)}
        textAnchor="middle" dominantBaseline="middle" fill="white" fontSize={size}>
        {name}
        {showScale && <tspan x={center} dy="1.65em" fontSize={Math.min(.45, f.width / 8, f.depth * .2)}>
          {f.width} × {f.depth} m
        </tspan>}
      </text>
    </g>;
    })}
  </svg>;
}
