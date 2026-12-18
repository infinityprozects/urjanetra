"use client";

import { Shape } from "three";
import { Canvas } from "@react-three/fiber";
import { Edges, OrbitControls } from "@react-three/drei";
import { Component, type ReactNode } from "react";
import type { PlacedRoom } from "../../setup/site-config";
import { planBounds } from "../../setup/floor-plan";

const fallback = <p>3D rendering is unavailable on this device.</p>;
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? fallback : this.props.children; }
}

function outline(points:[number,number][],width:number,depth:number) {
  const shape=new Shape();
  points.forEach(([x,z],i)=>{ const px=(x-.5)*width, py=(.5-z)*depth;
    if(i===0) shape.moveTo(px,py); else shape.lineTo(px,py); });
  shape.closePath();
  return shape;
}

export default function LayoutScene({ rooms, selected, colors, angle, onSelect, markers = {} }: {
  markers?:Record<string,string>; rooms: PlacedRoom[]; selected: string; colors: Record<string, string>; angle: number; onSelect?: (id: string) => void;
}) {
  if (!rooms.length) return null;
  const { left, top, width, depth } = planBounds(rooms);
  const scale = 6 / Math.max(width, depth);
  const floors = [...new Set(rooms.map(room => room.footprint.floor))].sort((a,b) => a-b);
  const spacing = Math.min(1.1, 5 / floors.length);
  return <div className="twin-canvas"><Boundary>
    <Canvas frameloop="demand" camera={{ position: [0, 8, 9], fov: 45 }} dpr={[1, 1.5]} fallback={fallback}>
      <ambientLight intensity={1.4} /><directionalLight position={[4, 7, 3]} intensity={2} />
      <group rotation={[0, angle, 0]}>
        {rooms.map(({ id, footprint: f }) => <mesh key={id}
          rotation={f.polygon ? [-Math.PI/2,0,0] : [0,0,0]}
          position={[(f.x + f.width / 2 - left - width / 2) * scale, (f.polygon ? 0 : .15) + (floors.indexOf(f.floor) - (floors.length - 1) / 2) * spacing, (f.z + f.depth / 2 - top - depth / 2) * scale]}
          onClick={e => { e.stopPropagation(); onSelect?.(id); }}>
          {f.polygon ? <extrudeGeometry args={[outline(f.polygon,f.width*scale,f.depth*scale),{depth:.3,bevelEnabled:false}]} /> :
            <boxGeometry args={[f.width * scale, .3, f.depth * scale]} />}
          <meshStandardMaterial color={colors[id] ?? "#384854"} />
          <Edges color={markers[id] ?? (id === selected ? "#ffffff" : "#80929c")} />
        </mesh>)}
      </group>
      <OrbitControls makeDefault />
    </Canvas>
  </Boundary></div>;
}
