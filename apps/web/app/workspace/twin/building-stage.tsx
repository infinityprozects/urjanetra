"use client";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Edges } from "@react-three/drei";
import { twinThemes, type TwinMode } from "./twin-layout";
import { Shape } from "three";
import { Component,type ReactNode,useRef } from "react";
import type { OrbitControls as Controls } from "three-stdlib";
import type { PlacedRoom } from "../../setup/site-config";
import { planBounds } from "../../setup/floor-plan";
import type { LucideIcon } from "lucide-react";
import { RotateCcw, Plus, Minus, Maximize } from "lucide-react";

class Boundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<p>3D rendering unavailable. Use the room selector for readings.</p>:this.props.children;}
}
function Block({at,size,color}:{at:[number,number,number];size:[number,number,number];color:string}){
  return <mesh position={at} castShadow receiveShadow><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={.84}/></mesh>;
}
export default function BuildingStage({rooms,selected,choose,mode="live",scaleKw,markers={},colors}:{colors?:Record<string,string>;mode?:TwinMode;scaleKw?:number;markers?:Record<string,string>;rooms:(PlacedRoom & {kw:number})[];selected:string;choose:(id:string)=>void}){
  const controls=useRef<Controls>(null),stage=useRef<HTMLDivElement>(null);
  if(!rooms.length)return <p>No rooms placed on this floor.</p>;
  const bounds=planBounds(rooms), floors=[...new Set(rooms.map(r=>r.footprint.floor))].sort((a,b)=>a-b);
  const theme=twinThemes[mode];
  const scale=8/Math.max(bounds.width,bounds.depth),height=Math.min(1.5,5/floors.length),peak=Math.max(.001,scaleKw??Math.max(...rooms.map(r=>r.kw)));
  function zoom(amount:number){const c=controls.current;if(c){c.object.position.sub(c.target).multiplyScalar(amount).add(c.target);c.update();}}
  const tools: [LucideIcon,string,()=>void][]=[
    [RotateCcw,"Reset view",()=>controls.current?.reset()],
    [Plus,"Zoom in",()=>zoom(.82)], [Minus,"Zoom out",()=>zoom(1.22)],
    [Maximize,"Full screen",()=>{if(document.fullscreenElement)void document.exitFullscreen();else void stage.current?.requestFullscreen();}],
  ];
  return <div className="building-stage" data-mode={mode} ref={stage}><Boundary><Canvas shadows frameloop="demand" camera={{position:[4,5.6,13],fov:39}} dpr={[1,1.6]}>
    <ambientLight intensity={1.7}/><directionalLight position={[-4,9,6]} intensity={3} castShadow shadow-mapSize={[1024,1024]}/>
    <group position={[0,-floors.length*height/2,0]}>
      <Block at={[0,-.16,0]} size={[bounds.width*scale+.55,.32,bounds.depth*scale+.55]} color={theme.floor}/>
      {rooms.map(({id,footprint:f,kw})=>{
        const w=f.width*scale,d=f.depth*scale,h=height*.92, hot=id===selected;
        const share = Math.max(0, Math.min(1, kw / peak));
        const tint = colors?.[id] ?? `hsl(${theme.hue - theme.span * share}, 62%, ${68 - 29 * share}%)`;
        const border = markers[id] ?? (hot ? "#b45220" : theme.edge);
        const pts=f.polygon??[[0,0],[1,0],[1,1],[0,1]];
        const shape=new Shape( );pts.forEach(([a,b],i)=>i?shape.lineTo(a*w,-b*d):shape.moveTo(a*w,-b*d));shape.closePath();
        return <group key={id} position={[(f.x-bounds.left-bounds.width/2)*scale,floors.indexOf(f.floor)*height,(f.z-bounds.top-bounds.depth/2)*scale]} onClick={e=>{e.stopPropagation();choose(id);}}>
          <mesh rotation={[-Math.PI/2,0,0]} receiveShadow><extrudeGeometry args={[shape,{depth:.09,bevelEnabled:false}]}/><meshStandardMaterial color={tint}/><Edges color={border}/></mesh>
          {pts.map(([a,b],i)=>{const [c,e]=pts[(i+1)%pts.length],dx=(c-a)*w,dz=(e-b)*d,len=Math.hypot(dx,dz);
            return <group key={i} position={[(a+c)*w/2,0,(b+e)*d/2]} rotation={[0,-Math.atan2(dz,dx),0]}>
              <Block at={[0,h,0]} size={[len,.12,.11]} color={markers[id] ?? (hot ? "#da7534" : "#deceba")}/>
              <Block at={[-len/2,h/2,0]} size={[.1,h,.1]} color="#cbb89b"/>
              <Block at={[0,h/2,0]} size={[.045,h,.045]} color="#73644e"/>
              <mesh position={[0,h/2,0]}><boxGeometry args={[len,h,.018]}/><meshStandardMaterial color={tint} transparent opacity={.19} depthWrite={false}/></mesh>
            </group>;})}
          {!f.polygon && [0.27,.73].map(a=><group key={a} position={[w*a,0,d*.5]}>
            <Block at={[0,h*.28,0]} size={[w*.31,h*.06,d*.25]} color="#906d47"/>
            <Block at={[0,h*.14,0]} size={[w*.1,h*.25,d*.09]} color="#48483d"/>
            <Block at={[0,h*.16,d*.22]} size={[w*.15,h*.23,d*.13]} color="#646846"/>
          </group>)}
        </group>;
      })}
    </group><OrbitControls ref={controls} makeDefault minDistance={3} maxDistance={26} maxPolarAngle={Math.PI*.47}/>
  </Canvas></Boundary><div className="scene-tools">{tools.map(([Icon,label,click])=><button key={label} aria-label={label} title={label} onClick={click}><Icon size={18}/></button>)}</div></div>;
}
